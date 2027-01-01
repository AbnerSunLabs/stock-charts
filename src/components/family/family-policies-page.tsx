'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  App,
  Button,
  Card,
  Form,
  Input,
  InputNumber,
  Modal,
  Select,
  Space,
  Table,
  Tag,
} from 'antd';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { describeError } from '@/lib/describe-error';
import { useConfirmDiscard } from '@/hooks/use-confirm-discard';
import { useKeyedInFlight } from '@/hooks/use-keyed-in-flight';
import { FamilyFinanceRepository } from '@/lib/supabase/family-finance-repository';
import {
  FamilyAmountVisibilityProvider,
  useFamilyAmountVisibility,
} from '@/components/family/family-amount-visibility';
import { FamilyAmountVisibilityButton } from '@/components/family/family-amount-visibility-toggle';
import {
  POLICY_TYPE_LABELS,
  COVERAGE_POLICY_TYPES,
  type FamilyMember,
  type InsurancePolicy,
  type PolicyStatus,
  type PolicyType,
} from '@/types/family-finance';
import { computePolicyCoverage } from '@/lib/family-finance/aggregates';
import { FamilyAmountText } from '@/components/family/family-amount-text';
import {
  FamilyMotionStyles,
  useFamilyRowFadeRemoval,
} from '@/components/family/family-motion';

/** 保单状态枚举 → 中文文案与 Tag 色（禁止把 lapsed/pending 直接暴露给用户）。 */
const POLICY_STATUS_META: Record<PolicyStatus, { label: string; color: string }> = {
  active: { label: '有效', color: 'green' },
  lapsed: { label: '已失效', color: 'default' },
  pending: { label: '待生效', color: 'gold' },
};

/** 状态翻转（如无→有保障）时 Tag 颜色/边框的统一过渡：small 档、只动颜色类属性。 */
const TAG_TRANSITION_CLASS =
  'transition-[color,border-color,background-color] duration-[var(--motion-duration-small)] ease-[var(--motion-ease-out)]';

/**
 * 保单管理页面；可作为家庭财务总览内嵌面板复用。
 * 内嵌时可透传父页已拉取的 members，避免重复调用 ensureSelfMember / listMembers 并实时同步成员变更。
 */
export function FamilyPoliciesPage({
  embedded = false,
  sharedMembers,
}: {
  embedded?: boolean;
  sharedMembers?: FamilyMember[];
}) {
  const { message, modal } = App.useApp();
  const repo = useMemo(() => new FamilyFinanceRepository(createBrowserSupabaseClient()), []);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [ownMembers, setOwnMembers] = useState<FamilyMember[]>([]);
  const members = sharedMembers ?? ownMembers;
  const [policies, setPolicies] = useState<InsurancePolicy[]>([]);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<InsurancePolicy | null>(null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  /** 首屏加载完成后，后续增删改一律静默刷新（不再整表骨架闪一遍） */
  const loadedOnceRef = useRef(false);
  const { removingIds, fadeOutRow, settleRemovals } = useFamilyRowFadeRemoval();
  const [form] = Form.useForm();
  const requestDiscardClose = useConfirmDiscard();
  const usesSharedMembers = sharedMembers !== undefined;

  const reload = useCallback(async () => {
    // 状态变化：首屏加载 → 表格骨架；保单增删改 → 静默刷新（弹窗按钮自有 confirmLoading）
    const silent = loadedOnceRef.current;
    if (!silent) setLoading(true);
    setLoadError(null);
    try {
      if (usesSharedMembers) {
        const p = await repo.listPolicies();
        setPolicies(p);
      } else {
        await repo.ensureSelfMember();
        const [m, p] = await Promise.all([repo.listMembers(), repo.listPolicies()]);
        setOwnMembers(m);
        setPolicies(p);
      }
      loadedOnceRef.current = true;
    } catch (e) {
      const reason = describeError(e, '保单加载失败，请重试');
      setLoadError(reason);
      // 静默刷新失败：保留旧数据（回滚提示），明确告知当前展示的是最近一次数据
      message.error(silent ? `刷新失败，当前仍显示上次数据（${reason}）` : reason);
    } finally {
      if (!silent) setLoading(false);
      // 刷新落定后清算删除淡出标记：失败时旧数据仍在的行恢复可见，杜绝幽灵行
      settleRemovals();
    }
  }, [repo, message, settleRemovals, usesSharedMembers]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const runInFlight = useKeyedInFlight();

  /** 删除单张保单：按 ID 在途去重；成功后先本地移除再刷新，刷新失败不残留已删保单 */
  const removePolicy = useCallback(
    (id: string) =>
      runInFlight(id, async () => {
        try {
          await repo.deletePolicy(id);
        } catch (e) {
          // 抛回确认框保持打开便于重试，避免"看着关了其实没删掉"；此时行未被标记淡出，不存在幽灵行
          message.error(describeError(e, '删除失败，请重试'));
          throw e;
        }
        message.success('已删除保单');
        // 状态变化：删除确认成功 → 该行先淡出（exit-small）再静默刷新数据
        await fadeOutRow(id);
        setPolicies(prev => prev.filter(p => p.id !== id));
        await reload();
      }),
    [repo, message, fadeOutRow, reload, runInFlight]
  );

  const coverage = useMemo(() => computePolicyCoverage(policies), [policies]);
  const memberName = useMemo(() => new Map(members.map(m => [m.id, m.name])), [members]);
  const policyTypeOptions = useMemo(() => {
    const base = COVERAGE_POLICY_TYPES.map(t => ({
      value: t,
      label: POLICY_TYPE_LABELS[t],
    }));
    // 编辑历史财产/其他保单时临时并入选项，避免 Select 空白
    if (
      editing &&
      !COVERAGE_POLICY_TYPES.includes(editing.policyType)
    ) {
      return [
        ...base,
        {
          value: editing.policyType,
          label: POLICY_TYPE_LABELS[editing.policyType],
        },
      ];
    }
    return base;
  }, [editing]);

  const openCreate = () => {
    setEditing(null);
    form.resetFields();
    form.setFieldsValue({
      policyType: 'life',
      status: 'active',
      coverageAmount: 0,
      annualPremium: 0,
      memberId: members.find(m => m.role === 'self')?.id,
    });
    setOpen(true);
  };

  const save = async () => {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      const values = await form.validateFields();
      await repo.upsertPolicy({
        id: editing?.id,
        memberId: values.memberId,
        policyType: values.policyType,
        name: values.name,
        insurer: values.insurer,
        coverageAmount: values.coverageAmount,
        annualPremium: values.annualPremium,
        status: values.status,
        note: values.note,
        startDate: editing?.startDate,
        endDate: editing?.endDate,
      });
      message.success(editing ? '已更新保单' : '已添加保单');
      setOpen(false);
      await reload();
    } catch (e) {
      if (e && typeof e === 'object' && 'errorFields' in e) return;
      message.error(describeError(e, '保单保存失败，请重试'));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  // 独立打开时默认隐藏金额（与总览/记账一致）；内嵌总览时透传外层开关
  const inheritedVisible = useFamilyAmountVisibility();
  const [standaloneVisible, setStandaloneVisible] = useState(false);
  const effectiveVisible = embedded ? inheritedVisible : standaloneVisible;

  return (
    /* 内嵌总览时继承上级金额显隐，独立路由自治（origin/main 0d43b57 语义）；
       独立页面首次进入 —— 根容器统一 motion-enter，内嵌总览时不重复入场 */
    <FamilyAmountVisibilityProvider value={effectiveVisible}>
      <div className={embedded ? 'space-y-4' : 'family-finance-page family-policies-page space-y-4'}>
      {!embedded ? <FamilyMotionStyles /> : null}
      {embedded ? (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="font-[var(--font-display)] text-base font-semibold m-0 mb-2">
              家庭保单
            </h2>
            <Space wrap size="small">
              <span className="text-sm text-[var(--text-muted)]">保障覆盖：</span>
              {loading && policies.length === 0 ? (
                COVERAGE_POLICY_TYPES.map(type => (
                  <span
                    key={type}
                    className="motion-skeleton inline-block h-[22px] w-12 rounded"
                    aria-hidden
                  />
                ))
              ) : (
                /* 状态变化：保单增删后 ✓/○ 与配色翻转 —— Tag 颜色过渡（small 档），状态翻转有交代 */
                coverage.map(c => (
                  <Tag
                    key={c.policyType}
                    color={c.covered ? 'success' : 'default'}
                    className={TAG_TRANSITION_CLASS}
                  >
                    {POLICY_TYPE_LABELS[c.policyType]}
                    {c.covered ? '✓' : '○'}
                  </Tag>
                ))
              )}
            </Space>
          </div>
          <Space>
            <Button
              type="primary"
              className="family-finance-primary-action family-finance-action--primary"
              onClick={openCreate}
            >
              + 添加保单
            </Button>
          </Space>
        </div>
      ) : (
        <header className="family-finance-header">
          <div>
            <div className="family-finance-header__title-row">
              <h1>保单管理</h1>
              <FamilyAmountVisibilityButton
                onToggle={() => setStandaloneVisible(v => !v)}
              />
            </div>
            <p>维护家庭成员保障保单，集中核对寿险、重疾、医疗与意外覆盖情况。</p>
            <Space wrap size="small" className="mt-3">
              <span className="text-xs text-[var(--text-muted)]">保障覆盖：</span>
              {loading && policies.length === 0 ? (
                COVERAGE_POLICY_TYPES.map(type => (
                  <span
                    key={type}
                    className="motion-skeleton inline-block h-[22px] w-12 rounded"
                    aria-hidden
                  />
                ))
              ) : (
                coverage.map(c => (
                  <Tag
                    key={c.policyType}
                    color={c.covered ? 'success' : 'default'}
                    className={TAG_TRANSITION_CLASS}
                  >
                    {POLICY_TYPE_LABELS[c.policyType]}
                    {c.covered ? '✓' : '○'}
                  </Tag>
                ))
              )}
            </Space>
          </div>
          <div className="family-finance-header__actions">
            <Button
              type="primary"
              className="family-finance-primary-action family-finance-action--primary"
              onClick={openCreate}
            >
              + 添加保单
            </Button>
          </div>
        </header>
      )}

      {loadError ? (
        <Alert
          type="error"
          showIcon
          message={policies.length > 0 ? '保单刷新失败，当前展示上次结果' : '保单数据加载失败'}
          description={loadError}
          action={
            <Button size="small" onClick={() => void reload()}>
              重新加载
            </Button>
          }
        />
      ) : null}

      {(() => {
        const policyTable = (
      <Table
        loading={loading}
        rowKey="id"
        dataSource={policies}
        pagination={{ pageSize: 10, hideOnSinglePage: true }}
        scroll={{ x: 'max-content' }}
        locale={{
          emptyText: loading
            ? ' '
            : loadError && policies.length === 0
              ? '保单加载失败'
              : '暂无保单记录，点击「添加保单」录入家庭保障',
        }}
        /* 状态变化：删除确认成功 → 该行先淡出（exit-small）再静默刷新数据 */
        rowClassName={record => (removingIds.has(record.id) ? 'family-row-removing' : '')}
        columns={[
          {
            title: '名称',
            dataIndex: 'name',
            fixed: 'left',
            width: 150,
            ellipsis: true,
          },
          {
            title: '类型',
            dataIndex: 'policyType',
            width: 64,
            onHeaderCell: () => ({ style: { whiteSpace: 'nowrap' } }),
            onCell: () => ({ style: { whiteSpace: 'nowrap' } }),
            render: (t: PolicyType) => POLICY_TYPE_LABELS[t],
          },
          {
            title: '保险公司',
            dataIndex: 'insurer',
            width: 112,
            ellipsis: true,
            render: (v?: string | null) => v?.trim() || '—',
          },
          {
            title: '被保人',
            dataIndex: 'memberId',
            width: 88,
            onHeaderCell: () => ({ style: { whiteSpace: 'nowrap' } }),
            onCell: () => ({ style: { whiteSpace: 'nowrap' } }),
            render: (id: string) => memberName.get(id) ?? '—',
          },
          {
            title: '保额',
            dataIndex: 'coverageAmount',
            align: 'right',
            width: 120,
            /* 状态变化：金额显隐切换——同宽掩码 + blur/opacity 淡切，列宽不抖 */
            render: (v: number) => (
              <FamilyAmountText amount={v} className="family-finance-monetary-value" />
            ),
          },
          {
            title: '年缴',
            dataIndex: 'annualPremium',
            align: 'right',
            width: 120,
            render: (v: number) => (
              <FamilyAmountText amount={v} className="family-finance-monetary-value" />
            ),
          },
          {
            title: '状态',
            dataIndex: 'status',
            width: 80,
            /* 状态变化：有效/已失效/待生效翻转 —— 中文枚举 + Tag 颜色过渡 */
            render: (s: PolicyStatus) => (
              <Tag color={POLICY_STATUS_META[s].color} className={TAG_TRANSITION_CLASS}>
                {POLICY_STATUS_META[s].label}
              </Tag>
            ),
          },
          {
            title: '备注',
            dataIndex: 'note',
            width: 180,
            ellipsis: true,
            render: (v?: string | null) => v?.trim() || '—',
          },
          {
            title: '操作',
            width: 120,
            onHeaderCell: () => ({ style: { whiteSpace: 'nowrap' } }),
            onCell: () => ({ style: { whiteSpace: 'nowrap' } }),
            render: (_, row) => (
              <Space size={0}>
                <Button
                  type="link"
                  size="small"
                  onClick={() => {
                    setEditing(row);
                    form.setFieldsValue({
                      memberId: row.memberId,
                      policyType: row.policyType,
                      name: row.name,
                      insurer: row.insurer,
                      coverageAmount: row.coverageAmount,
                      annualPremium: row.annualPremium,
                      status: row.status,
                      note: row.note,
                    });
                    setOpen(true);
                  }}
                >
                  编辑
                </Button>
                <Button
                  type="link"
                  size="small"
                  danger
                  onClick={() => {
                    // 消费 confirm 返回的 thenable：antd 据此切换为静默模式，
                    // onOk 抛错保留弹窗可重试的同时不再冒泡 unhandledrejection
                    void modal.confirm({
                      title: `删除保单「${row.name}」？`,
                      content: '该保单将从列表和保障覆盖中移除。',
                      icon: null,
                      okText: '删除',
                      cancelText: '取消',
                      onOk: () => removePolicy(row.id),
                    }).then(() => undefined, () => undefined);
                  }}
                >
                  删除
                </Button>
              </Space>
            ),
          },
        ]}
      />
        );
        return embedded ? (
          policyTable
        ) : (
          <Card className="family-finance-section-card" styles={{ body: { padding: 0 } }}>
            {policyTable}
          </Card>
        );
      })()}

      <Modal
        title={editing ? '编辑保单' : '添加保单'}
        open={open}
        onCancel={() => {
          if (savingRef.current) return;
          requestDiscardClose({
            isDirty: () => form.isFieldsTouched(),
            onDiscard: () => setOpen(false),
          });
        }}
        onOk={() => save()}
        confirmLoading={saving}
        okButtonProps={{ disabled: saving }}
        okText={saving ? '保存中…' : '保存'}
        destroyOnHidden
      >
        <Form form={form} layout="vertical" className="mt-2">
          <Form.Item name="name" label="名称" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item name="policyType" label="类型" rules={[{ required: true }]}>
            <Select options={policyTypeOptions} />
          </Form.Item>
          <Form.Item name="memberId" label="被保人" rules={[{ required: true }]}>
            <Select options={members.map(m => ({ value: m.id, label: m.name }))} />
          </Form.Item>
          <Form.Item name="insurer" label="保险公司">
            <Input />
          </Form.Item>
          <Form.Item name="coverageAmount" label="保额（元）" rules={[{ required: true }]}>
            <InputNumber min={0} precision={2} className="w-full" style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="annualPremium" label="年缴保费（元）" rules={[{ required: true }]}>
            <InputNumber min={0} precision={2} className="w-full" style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="status" label="状态" rules={[{ required: true }]}>
            <Select
              options={[
                { value: 'active', label: '有效' },
                { value: 'lapsed', label: '已失效' },
                { value: 'pending', label: '待生效' },
              ]}
            />
          </Form.Item>
          <Form.Item name="note" label="备注">
            <Input.TextArea rows={2} />
          </Form.Item>
        </Form>
      </Modal>
      </div>
    </FamilyAmountVisibilityProvider>
  );
}
