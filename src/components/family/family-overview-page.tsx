'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import Link from 'next/link';
import {
  App,
  Button,
  Card,
  Col,
  Drawer,
  Empty,
  Form,
  Input,
  Row,
  Select,
  Space,
  Table,
} from 'antd';
import { ResourceLoadNotice } from '@/components/shared/resource-load-notice';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { describeError } from '@/lib/describe-error';
import { useConfirmDiscard } from '@/hooks/use-confirm-discard';
import { resolveResourceView } from '@/lib/resource-view';
import { useKeyedInFlight } from '@/hooks/use-keyed-in-flight';
import { FamilyFinanceRepository } from '@/lib/supabase/family-finance-repository';
import {
  MEMBER_ROLE_LABELS,
  type FamilyBalanceSnapshot,
  type FamilyLedgerItem,
  type FamilyMember,
  type FamilyMemberRole,
  type FamilyMentalAccount,
} from '@/types/family-finance';
import { computeLedgerTotals } from '@/lib/family-finance/aggregates';
import { resolveMortgageLedgerBindings } from '@/lib/family-finance/mortgage-ledger-sync';
import { useLocalToday } from '@/hooks/use-local-today';
import type { FamilyMortgagePlan } from '@/types/family-mortgage';
import { FamilyAmountVisibilityProvider } from '@/components/family/family-amount-visibility';
import { FamilyAmountVisibilityButton } from '@/components/family/family-amount-visibility-toggle';
import { FamilyChartAmountFade } from '@/components/family/family-chart-amount-fade';
import { FamilyMotionStyles, useFamilyRowFadeRemoval } from '@/components/family/family-motion';
import { FamilyAssetSankey } from '@/components/family/family-asset-sankey';
import { FamilyBalanceTrendChart } from '@/components/family/family-balance-trend-chart';
import { FamilyMentalAccountsPanel } from '@/components/family/family-mental-accounts-panel';
import { FamilyFinanceMetricCard } from '@/components/family/family-finance-metric-card';
import { FamilyPoliciesPage } from '@/components/family/family-policies-page';

/**
 * 家庭财务总览（直接读活账合计）。
 */
export function FamilyOverviewPage() {
  const { message, modal } = App.useApp();
  const repo = useMemo(() => new FamilyFinanceRepository(createBrowserSupabaseClient()), []);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  /** 成功过一次才算。失败保持 false，空账本不能冒充「还没有资产」。 */
  const [fetched, setFetched] = useState(false);
  const [items, setItems] = useState<FamilyLedgerItem[]>([]);
  const [members, setMembers] = useState<FamilyMember[]>([]);
  const [mentalAccounts, setMentalAccounts] = useState<FamilyMentalAccount[]>([]);
  const [balanceSnapshots, setBalanceSnapshots] = useState<FamilyBalanceSnapshot[]>(
    []
  );
  const [mortgagePlan, setMortgagePlan] = useState<FamilyMortgagePlan | null>(
    null
  );
  const todayDate = useLocalToday();
  const [memberDrawer, setMemberDrawer] = useState(false);
  /** 成员添加提交中（按钮原位 loading + 「添加中…」文案，防连点） */
  const [memberSaving, setMemberSaving] = useState(false);
  /** 金额默认隐藏；每次进入页面重置，不持久化。 */
  const [amountsVisible, setAmountsVisible] = useState(false);
  const [memberForm] = Form.useForm();
  const requestDiscardClose = useConfirmDiscard();
  /** 首屏加载完成后，后续增删改一律静默刷新（不再整页骨架闪一遍） */
  const loadedOnceRef = useRef(false);
  const { removingIds, fadeOutRow, settleRemovals } = useFamilyRowFadeRemoval();

  const reload = useCallback(async () => {
    // 状态变化：首屏加载 → 全页骨架；后续增删改 → 静默刷新（操作按钮自有 confirmLoading）
    const silent = loadedOnceRef.current;
    if (!silent) setLoading(true);
    setLoadError(null);
    try {
      await repo.ensureSelfMember();
      const [ledgerItems, m, mental, snapshots, plan] = await Promise.all([
        repo.listLedgerItems(),
        repo.listMembers(),
        repo.listMentalAccounts(),
        repo.listBalanceSnapshots(),
        repo.getMortgagePlan().catch(() => null),
      ]);
      setItems(ledgerItems);
      setMembers(m);
      setMentalAccounts(mental);
      setBalanceSnapshots(snapshots);
      setMortgagePlan(plan);
      loadedOnceRef.current = true;
      setFetched(true);
    } catch (e) {
      // 失败留在区块里，直到用户点「重新加载」。自动消失的 message 读不完。
      // 同步提交：调用方（删除确认）要在请求结束时就能看到这条错误。
      const reason = describeError(e, '请稍后重新加载');
      flushSync(() => {
        setLoadError(reason);
      });
    } finally {
      if (!silent) setLoading(false);
      // 刷新落定后清算删除淡出标记：失败时旧数据仍在的行恢复可见，杜绝幽灵行
      settleRemovals();
    }
  }, [repo, settleRemovals]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const runInFlight = useKeyedInFlight();

  /** 删除成员：按 ID 在途去重；成功后先本地移除该行再刷新，刷新失败不残留已删成员 */
  const removeMember = useCallback(
    (id: string) =>
      runInFlight(id, async () => {
        try {
          await repo.deleteMember(id);
        } catch (e) {
          // 抛回确认框保持打开便于重试，避免"看着关了其实没删掉"；此时行未被标记淡出，不存在幽灵行
          message.error(describeError(e, '删除失败，请重试'));
          throw e;
        }
        message.success('已删除成员');
        // 状态变化：成员删除确认成功 → 该行先淡出（exit-small）再静默刷新数据
        await fadeOutRow(id);
        setMembers(prev => prev.filter(m => m.id !== id));
        await reload();
      }),
    [repo, message, fadeOutRow, reload, runInFlight]
  );

  /** 心理账户增改后刷新；删除后先本地移除该账户，刷新失败时已删账户不残留 */
  const handleMentalAccountsChanged = useCallback(
    async (removedAccountId?: string) => {
      if (removedAccountId) {
        setMentalAccounts(prev => prev.filter(a => a.id !== removedAccountId));
      }
      await reload();
    },
    [reload]
  );

  const ledgerSync = useMemo(
    () => resolveMortgageLedgerBindings(items, mortgagePlan, todayDate),
    [items, mortgagePlan, todayDate]
  );
  const syncedItems = ledgerSync.items;
  const totals = useMemo(() => computeLedgerTotals(syncedItems), [syncedItems]);
  const hasLedger = items.length > 0;
  const overviewView = resolveResourceView({
    fetched,
    loading,
    error: loadError,
    isEmpty: !hasLedger,
  });
  const overviewNotice =
    overviewView.phase === 'error' ? (
      <ResourceLoadNotice
        message="家庭财务数据加载失败"
        description={loadError || '请稍后重新加载'}
        onReload={() => {
          void reload();
        }}
      />
    ) : overviewView.staleError ? (
      <ResourceLoadNotice
        message="家庭财务数据刷新失败"
        description="当前显示上次结果"
        onReload={() => {
          void reload();
        }}
      />
    ) : null;

  const headerActions = (
    <Space wrap className="family-finance-header__actions" align="center">
      <Button
        className="family-finance-secondary-action family-finance-action--secondary"
        onClick={() => setMemberDrawer(true)}
      >
        成员管理
      </Button>
      <Link href="/view/family/ledger">
        <Button
          type="primary"
          className="family-finance-primary-action family-finance-action--primary"
        >
          {hasLedger ? '更新资产' : '前往资产记账'}
        </Button>
      </Link>
    </Space>
  );

  const pageHeader = (
    <header className="family-finance-header">
      <div>
        <div className="family-finance-eyebrow">家庭财务</div>
        <div className="family-finance-header__title-row">
          <h1>家庭财务总览</h1>
          {/* 状态变化：金额显隐切换——图标叠层 crossfade，四类图表与文本金额统一淡切 */}
          <FamilyAmountVisibilityButton onToggle={() => setAmountsVisible(v => !v)} />
        </div>
        <p>把家庭当作一家小公司，在同一张财务视图里看清资产、负债与保障。</p>
      </div>
      {headerActions}
    </header>
  );

  const memberDrawerNode = (
    <Drawer
      title="家庭成员"
      open={memberDrawer}
      onClose={() => {
        requestDiscardClose({
          isDirty: () => memberForm.isFieldsTouched(),
          onDiscard: () => {
            memberForm.resetFields();
            setMemberDrawer(false);
          },
        });
      }}
      width={360}
    >
      <Table
        size="small"
        rowKey="id"
        pagination={false}
        dataSource={members}
        /* 状态变化：成员删除确认成功 → 该行先淡出（exit-small）再静默刷新数据 */
        rowClassName={record => (removingIds.has(record.id) ? 'family-row-removing' : '')}
        columns={[
          { title: '姓名', dataIndex: 'name' },
          {
            title: '角色',
            dataIndex: 'role',
            render: (r: FamilyMemberRole) => MEMBER_ROLE_LABELS[r],
          },
          {
            title: '操作',
            render: (_, row) => (
              <Space size="small">
                <Button
                  type="link"
                  size="small"
                  onClick={() => {
                    // 改名提交：失败时提示并抛回，确认弹窗保持打开；回车与确认共用同一条路径
                    const submitRename = async (name: string) => {
                      if (!name.trim()) {
                        message.error('姓名不能为空');
                        throw new Error('姓名不能为空');
                      }
                      try {
                        await repo.renameMember(row.id, name.trim());
                        message.success('已更新姓名');
                        await reload();
                      } catch (e) {
                        message.error(describeError(e, '改名失败，请重试'));
                        throw e;
                      }
                    };
                    // 消费 confirm 返回的 thenable：onOk 抛错保留弹窗的同时不冒泡 unhandledrejection
                    void modal.confirm({
                      title: `修改成员「${row.name}」的姓名`,
                      icon: null,
                      okText: '保存',
                      cancelText: '取消',
                      // 给保存按钮一个固定的 id，输入框回车时触发它
                      okButtonProps: { id: 'rename-member-submit' },
                      content: (
                        <Input
                          defaultValue={row.name}
                          id="rename-member-input"
                          onPressEnter={e => {
                            // 中文输入法里按回车是「上屏」，不是提交。
                            // Safari 会先结束输入组合再派发这次按键（isComposing 为假），只能靠 keyCode 229 认出来
                            if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                            // 回车等同点「保存」：成功关闭、失败保留并提示，走的是同一条路径
                            document.getElementById('rename-member-submit')?.click();
                          }}
                        />
                      ),
                      onOk: () => {
                        const el = document.getElementById(
                          'rename-member-input'
                        ) as HTMLInputElement | null;
                        return submitRename(el?.value ?? '');
                      },
                    }).then(() => undefined, () => undefined);
                  }}
                >
                  改名
                </Button>
                {row.role !== 'self' && (
                  <Button
                    type="link"
                    size="small"
                    danger
                    onClick={() => {
                      // 消费 confirm 返回的 thenable：antd 据此切换为静默模式，
                      // onOk 抛错保留弹窗可重试的同时不再冒泡 unhandledrejection
                      void modal.confirm({
                        title: `删除成员「${row.name}」？`,
                        icon: null,
                        okText: '删除',
                        cancelText: '取消',
                        onOk: () => removeMember(row.id),
                      }).then(() => undefined, () => undefined);
                    }}
                  >
                    删除
                  </Button>
                )}
              </Space>
            ),
          },
        ]}
      />
      <Form
        form={memberForm}
        layout="vertical"
        className="mt-4"
        onFinish={async values => {
          // 状态变化：提交添加成员 → 按钮原位 loading + 「添加中…」，完成后静默刷新列表
          setMemberSaving(true);
          try {
            await repo.createMember({
              name: values.name,
              role: values.role,
            });
            memberForm.resetFields();
            message.success('已添加成员');
            await reload();
          } catch (e) {
            message.error(describeError(e, '添加成员失败，请稍后重试'));
          } finally {
            setMemberSaving(false);
          }
        }}
      >
        <Form.Item name="name" label="新成员姓名" rules={[{ required: true }]}>
          <Input />
        </Form.Item>
        <Form.Item name="role" label="角色" initialValue="spouse" rules={[{ required: true }]}>
          <Select
            options={[
              { value: 'spouse', label: '配偶' },
              { value: 'child', label: '子女' },
              { value: 'other', label: '其他' },
            ]}
          />
        </Form.Item>
        <Button type="dashed" htmlType="submit" block loading={memberSaving}>
          {memberSaving ? '添加中…' : '+ 添加成员'}
        </Button>
      </Form>
    </Drawer>
  );

  if (overviewView.phase === 'error') {
    return (
      <FamilyAmountVisibilityProvider value={amountsVisible}>
        <div className="family-finance-page family-overview-page space-y-6 motion-enter">
          <FamilyMotionStyles />
          {pageHeader}
          <Card className="family-finance-section-card">{overviewNotice}</Card>
          {memberDrawerNode}
        </div>
      </FamilyAmountVisibilityProvider>
    );
  }

  if (overviewView.phase === 'empty') {
    return (
      <FamilyAmountVisibilityProvider value={amountsVisible}>
        {/* 状态变化：页面首次进入 —— 根容器统一 motion-enter（规范 token） */}
        <div className="family-finance-page family-overview-page space-y-6 motion-enter">
          <FamilyMotionStyles />
          {pageHeader}
          {overviewNotice}
          <Card className="family-finance-section-card family-finance-empty-card">
            <Empty description="还没有资产条目，前往资产记账添加后，总览会即时展示">
              <Link href="/view/family/ledger">
                <Button
                  type="primary"
                  className="family-finance-primary-action family-finance-action--primary"
                >
                  前往资产记账
                </Button>
              </Link>
            </Empty>
          </Card>
          {mentalAccounts.length > 0 ? (
            <FamilyMentalAccountsPanel
              repo={repo}
              loading={false}
              items={items}
              members={members}
              accounts={mentalAccounts}
              onChanged={handleMentalAccountsChanged}
            />
          ) : null}
          <Card className="family-finance-section-card family-overview-policies-card">
            <FamilyPoliciesPage embedded sharedMembers={members} />
          </Card>
          {memberDrawerNode}
        </div>
      </FamilyAmountVisibilityProvider>
    );
  }

  return (
    <FamilyAmountVisibilityProvider value={amountsVisible}>
      {/* 状态变化：页面首次进入 —— 根容器统一 motion-enter（规范 token） */}
      <div className="family-finance-page family-overview-page space-y-6 motion-enter">
        <FamilyMotionStyles />
        {pageHeader}
        {overviewNotice}

        <Row gutter={[16, 16]} className="family-overview-kpi-trend-row">
          <Col xs={24} lg={8} xxl={6}>
            <div className="family-overview-kpi-stack">
              {/* KPI 三卡首屏 stagger（--motion-stagger-card × 序号，仅入场播放一次） */}
              <FamilyFinanceMetricCard
                label="总资产"
                value={totals.totalAssets}
                tone="primary"
                loading={overviewView.phase === 'loading'}
                hint="家庭当前资产合计"
                stagger={0}
              />
              <FamilyFinanceMetricCard
                label="总负债"
                value={totals.totalLiabilities}
                tone="neutral"
                loading={overviewView.phase === 'loading'}
                hint="家庭共同负债合计"
                stagger={1}
              />
              <FamilyFinanceMetricCard
                label="净资产"
                value={totals.netWorth}
                tone={totals.netWorth < 0 ? 'negative' : 'positive'}
                loading={overviewView.phase === 'loading'}
                hint="总资产扣除总负债"
                stagger={2}
              />
            </div>
          </Col>
          <Col xs={24} lg={16} xxl={18}>
            <FamilyBalanceTrendChart
              points={balanceSnapshots}
              loading={overviewView.phase === 'loading'}
              liveTotals={totals}
            />
          </Col>
        </Row>

        <div className="family-overview-structure-and-panels flex flex-col gap-8">
          <Card
            className="family-finance-section-card family-overview-structure-card"
            loading={overviewView.phase === 'loading'}
            title={
              <div>
                <h2 className="family-finance-section__title">资产结构</h2>
                <p className="family-finance-section__description">
                  从家庭总资产到成员与四笔钱，查看资金分布与负债关系。
                </p>
              </div>
            }
          >
            {/* 金额显隐：桑基节点文案（含金额）延迟到淡出到底后原地更新 */}
            <FamilyChartAmountFade>
              <FamilyAssetSankey
                items={syncedItems}
                members={members}
                mortgageBindings={ledgerSync.bindingsByLedgerId}
              />
            </FamilyChartAmountFade>
          </Card>

          <Row gutter={[16, 16]} className="family-overview-panels-row">
            <Col xs={24}>
              <div className="family-overview-mental-panel">
                <FamilyMentalAccountsPanel
                  repo={repo}
                  loading={overviewView.phase === 'loading'}
                  items={items}
                  members={members}
                  accounts={mentalAccounts}
                  onChanged={handleMentalAccountsChanged}
                />
              </div>
            </Col>
            <Col xs={24}>
              <Card className="family-finance-section-card family-overview-policies-card">
                <FamilyPoliciesPage embedded sharedMembers={members} />
              </Card>
            </Col>
          </Row>
        </div>

        {memberDrawerNode}
      </div>
    </FamilyAmountVisibilityProvider>
  );
}
