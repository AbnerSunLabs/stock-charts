'use client';

import { useMemo, useRef, useState } from 'react';
import {
  App,
  Button,
  Card,
  DatePicker,
  Empty,
  Form,
  Input,
  InputNumber,
  Dropdown,
  Modal,
  Select,
  Space,
  Switch,
  Tooltip,
} from 'antd';
import dayjs, { type Dayjs } from '@/lib/antd-dayjs';
import { describeError } from '@/lib/describe-error';
import { HelpTooltip } from '@/components/shared/help-tooltip';
import type { FamilyFinanceRepository } from '@/lib/supabase/family-finance-repository';
import {
  buildMentalGoalOverview,
  compareMentalAccountPace,
  computeMentalAccountProgress,
  computeMentalAccountTimeProgress,
  groupMentalAccountsByPriority,
  listSelectableMentalLedgerItems,
  type MentalPaceStatus,
} from '@/lib/family-finance/mental-account';
import { formatCompactCny } from '@/lib/family-finance/format';
import type {
  FamilyLedgerItem,
  FamilyMember,
  FamilyMentalAccount,
  MentalAccountPriority,
} from '@/types/family-finance';
import { MENTAL_ACCOUNT_PRIORITIES } from '@/types/family-finance';
import { isStructureFourPot } from '@/lib/family-finance/aggregates';
import { useConfirmDiscard } from '@/hooks/use-confirm-discard';
import { useKeyedInFlight } from '@/hooks/use-keyed-in-flight';
import { useLocalToday } from '@/hooks/use-local-today';
import { useFamilyAmountVisibility } from '@/components/family/family-amount-visibility';
import { FamilyMentalAccountLiquid } from '@/components/family/family-mental-account-liquid';
import { FamilyMentalGoalsRingsChart } from '@/components/family/family-mental-goals-rings-chart';
import { FamilyChartAmountFade } from '@/components/family/family-chart-amount-fade';
import Link from 'next/link';
import { MoreHorizontalIcon, PencilIcon } from '@/components/icons/line-icon';

interface FamilyMentalAccountsPanelProps {
  repo: FamilyFinanceRepository;
  loading: boolean;
  items: FamilyLedgerItem[];
  members: FamilyMember[];
  accounts: FamilyMentalAccount[];
  /** 增改后刷新；删除成功时带上已删账户 ID，父级先本地移除它再刷新 */
  onChanged: (removedAccountId?: string) => Promise<void>;
}

interface MentalAccountFormValues {
  name: string;
  targetAmount: number;
  priority: MentalAccountPriority;
  startDate: Dayjs;
  targetDate: Dayjs;
  ledgerItemIds: string[];
  showLinkedAccounts: boolean;
}

const PRIORITY_OPTIONS = MENTAL_ACCOUNT_PRIORITIES.map(value => ({
  value,
  label: value,
}));

/** 鼓励文案按进度对比态区分色；状态切换时颜色/描边走 small 档过渡（Tailwind 任意值引用 motion token）。 */
const PACE_MESSAGE_CLASS: Record<MentalPaceStatus, string> = {
  ahead:
    'bg-[var(--success-soft)] text-[var(--success)] ring-1 ring-[color-mix(in_srgb,var(--success)_28%,transparent)]',
  behind:
    'bg-[var(--gold-soft)] text-[color-mix(in_srgb,var(--gold)_82%,#9a3412)] ring-1 ring-[color-mix(in_srgb,var(--gold)_35%,transparent)]',
  on_track:
    'bg-[var(--accent-soft)] text-[var(--text-accent)] ring-1 ring-[color-mix(in_srgb,var(--accent)_28%,transparent)]',
};

/** 状态切换（领先/同步/落后迁移）时的统一过渡：只动背景/文字/描边色，small 档。 */
const PACE_TRANSITION_CLASS =
  'transition-[background-color,color,box-shadow] duration-[var(--motion-duration-small)] ease-[var(--motion-ease-out)]';

/** 鼓励文案展示逻辑说明（问号 Tooltip）。 */
const PACE_LOGIC_HELP = (
  <div className="max-w-[260px] space-y-1.5 text-xs leading-relaxed">
    <p className="m-0 font-medium">按存款进度与时间进度对比（百分比保留两位小数）：</p>
    <ul className="m-0 list-disc space-y-0.5 pl-4">
      <li>存款 &gt; 时间 → 领先于计划</li>
      <li>存款 &lt; 时间 → 落后于计划</li>
      <li>相等 → 与计划同步</li>
    </ul>
    <p className="m-0 text-[var(--text-secondary)]">
      时间进度 =（今天 − 开始日期）÷（预期达成 − 开始日期），范围限制在 0%～100%；存款进度为当前金额占目标金额的比例（最高 100%）。
    </p>
  </div>
);

/**
 * 总览心理账户区：顶部刊物风同心防线总览 + 下方分组水滴明细 + 添加/编辑弹窗。
 */
export function FamilyMentalAccountsPanel({
  repo,
  loading,
  items,
  members,
  accounts,
  onChanged,
}: FamilyMentalAccountsPanelProps) {
  const { message, modal } = App.useApp();
  const amountsVisible = useFamilyAmountVisibility();
  const todayDate = useLocalToday();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<FamilyMentalAccount | null>(null);
  const [saving, setSaving] = useState(false);
  const [selectedPriority, setSelectedPriority] = useState<MentalAccountPriority | null>(null);
  const savingRef = useRef(false);
  const [form] = Form.useForm<MentalAccountFormValues>();

  const selectable = useMemo(
    () =>
      listSelectableMentalLedgerItems({
        items,
        members,
        allAccounts: accounts,
        editingAccountId: editing?.id ?? null,
        amountsVisible,
      }),
    [items, members, accounts, editing, amountsVisible]
  );

  const priorityGroups = useMemo(
    () => groupMentalAccountsByPriority(accounts),
    [accounts]
  );

  const goalOverview = useMemo(
    () => buildMentalGoalOverview(accounts, items, todayDate),
    [accounts, items, todayDate]
  );

  // 若当前筛选的优先级在删改后变空，自动回退为显示全部，避免落入空视图
  const effectiveSelectedPriority =
    selectedPriority && priorityGroups.some(g => g.priority === selectedPriority)
      ? selectedPriority
      : null;

  const visibleGroups = useMemo(
    () =>
      effectiveSelectedPriority
        ? priorityGroups.filter(g => g.priority === effectiveSelectedPriority)
        : priorityGroups,
    [priorityGroups, effectiveSelectedPriority]
  );

  const tierByPriority = useMemo(
    () => new Map(goalOverview.tiers.map(t => [t.priority, t])),
    [goalOverview.tiers]
  );

  const openCreate = () => {
    setEditing(null);
    form.resetFields();
    form.setFieldsValue({
      priority: 'P1',
      startDate: dayjs(),
      ledgerItemIds: [],
      showLinkedAccounts: true,
    });
    setOpen(true);
  };

  const openEdit = (account: FamilyMentalAccount) => {
    setEditing(account);
    const options = listSelectableMentalLedgerItems({
      items,
      members,
      allAccounts: accounts,
      editingAccountId: account.id,
    });
    const validIds = new Set(options.map(o => o.id));
    form.setFieldsValue({
      name: account.name,
      targetAmount: account.targetAmount,
      priority: account.priority,
      startDate: dayjs(account.startDate),
      targetDate: dayjs(account.targetDate),
      ledgerItemIds: account.ledgerItemIds.filter(id => validIds.has(id)),
      showLinkedAccounts: account.showLinkedAccounts,
    });
    setOpen(true);
  };

  const save = async () => {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      const values = await form.validateFields();
      await repo.upsertMentalAccount({
        id: editing?.id,
        name: values.name,
        targetAmount: values.targetAmount,
        priority: values.priority,
        startDate: values.startDate.format('YYYY-MM-DD'),
        targetDate: values.targetDate.format('YYYY-MM-DD'),
        ledgerItemIds: values.ledgerItemIds,
        showLinkedAccounts: values.showLinkedAccounts ?? true,
      });
      message.success(editing ? '已更新心理账户' : '已添加心理账户');
      setOpen(false);
      await onChanged();
    } catch (e) {
      if (e && typeof e === 'object' && 'errorFields' in e) return;
      message.error(describeError(e, '保存失败，请稍后重试'));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const runInFlight = useKeyedInFlight();
  const requestDiscardClose = useConfirmDiscard();

  const closeAccountModal = () => {
    if (savingRef.current) return;
    requestDiscardClose({
      isDirty: () => form.isFieldsTouched(),
      onDiscard: () => setOpen(false),
    });
  };

  const remove = (account: FamilyMentalAccount) => {
    // 消费 confirm 返回的 thenable：onOk 抛错保留弹窗可重试，且不冒泡 unhandledrejection
    void modal.confirm({
      title: `删除心理账户「${account.name}」？`,
      content: '已关联的资产账目会保留，不会被删除。',
      icon: null,
      okText: '删除',
      cancelText: '取消',
      onOk: () =>
        // 按 ID 在途去重：取消后再确认同一账户，不并发第二个删除请求
        runInFlight(account.id, async () => {
          try {
            await repo.deleteMentalAccount(account.id);
          } catch (e) {
            message.error(describeError(e, '删除失败，请重试'));
            throw e; // 保留确认框，便于直接重试
          }
          // 请求一落地就提示并移除：请求在途时用户取消的话，没有弹窗会再收场，
          // 不能把收尾寄托在弹窗关闭上
          message.success('已删除该心理账户');
          // 父级先本地移除该账户再刷新，刷新失败时已删账户不残留
          void onChanged(account.id);
        }),
    }).then(() => undefined, () => undefined);
  };

  return (
    <>
      <div className="family-mental-accounts-layout">
        <Card
          className="family-finance-section-card family-mental-accounts-card"
          title={
            <div className="flex items-center gap-1.5">
              <h2 className="family-finance-section__title">心理账户</h2>
              <HelpTooltip title={PACE_LOGIC_HELP} variant="rich" maxWidth={280} />
            </div>
          }
          loading={loading}
          extra={
            <Button
              type="primary"
              className="family-finance-primary-action family-finance-action--primary"
              onClick={openCreate}
            >
              + 添加心理账户
            </Button>
          }
        >
          {accounts.length === 0 ? (
            <Empty description="还没有设立心理账户，点击「添加心理账户」开始规划目标" />
          ) : (
            <div className="family-mental-accounts-body">
              {/* 状态变化：金额显隐切换——总览金额与其它图表共用统一淡切节奏 */}
              <section className="family-mental-overview-section" aria-label="目标总览">
                <FamilyChartAmountFade>
                  <FamilyMentalGoalsRingsChart
                    overview={goalOverview}
                    selectedPriority={effectiveSelectedPriority}
                    onSelectPriority={setSelectedPriority}
                  />
                </FamilyChartAmountFade>
              </section>

              <div className="family-mental-accounts-divider" aria-hidden="true" />

              {effectiveSelectedPriority ? (
                <div className="family-mental-filter-bar">
                  <span>正在筛选 {effectiveSelectedPriority} 心理账户</span>
                  <Button
                    size="small"
                    className="family-finance-secondary-action family-finance-action--secondary"
                    onClick={() => setSelectedPriority(null)}
                  >
                    显示全部
                  </Button>
                </div>
              ) : null}

              <div className="family-mental-accounts-groups">
                {visibleGroups.map(group => {
                  const tier = tierByPriority.get(group.priority);
                  return (
                    <section
                      key={group.priority}
                      className="family-mental-accounts-group"
                      aria-label={`${group.priority} 心理账户`}
                    >
                      <header className="family-mental-accounts-group__header">
                        <div className="family-mental-accounts-group__heading">
                          <span className="family-mental-accounts-group__title">
                            {group.priority}
                          </span>
                          <span className="family-mental-accounts-group__count">
                            {group.accounts.length} 个
                          </span>
                        </div>
                        {tier ? (
                          <span className="family-mental-accounts-group__subtotal">
                            已攒{' '}
                            {amountsVisible
                              ? `¥${formatCompactCny(tier.currentSum, { visible: true })}`
                              : formatCompactCny(tier.currentSum, { visible: false })}{' '}
                            /{' '}
                            {amountsVisible
                              ? `¥${formatCompactCny(tier.targetSum, { visible: true })}`
                              : formatCompactCny(tier.targetSum, { visible: false })}{' '}
                            · {(tier.depositRatio * 100).toFixed(2)}%
                          </span>
                        ) : null}
                      </header>
                      <div className="family-mental-accounts-waterfall">
                        {group.accounts.map(account => {
                          const progress = computeMentalAccountProgress(account, items);
                          const linkedAccountNames = account.ledgerItemIds.flatMap(id => {
                            const item = items.find(i => i.id === id);
                            if (
                              !item ||
                              item.side !== 'asset' ||
                              !isStructureFourPot(item.fourPot)
                            ) {
                              return [];
                            }
                            return [item.name];
                          });
                          const hasValidLink = linkedAccountNames.length > 0;
                          const pace = compareMentalAccountPace(
                            progress.chartPercent,
                            computeMentalAccountTimeProgress(
                              account.startDate,
                              account.targetDate,
                              todayDate
                            )
                          );
                          return (
                            <div key={account.id} className="family-mental-account-item">
                              <div className="mb-2 flex items-center justify-between gap-2">
                                <div className="flex min-w-0 flex-1 items-center">
                                  <Tooltip title={account.name}>
                                    <div className="min-w-0 truncate font-medium">
                                      {account.name}
                                    </div>
                                  </Tooltip>
                                  <span
                                    className={`ml-[10px] inline-block shrink-0 truncate rounded-md px-1.5 py-0.5 text-xs font-semibold ${PACE_MESSAGE_CLASS[pace.status]} ${PACE_TRANSITION_CLASS}`}
                                  >
                                    {pace.message}
                                  </span>
                                </div>
                                <Space size="small">
                                  <Button
                                    type="text"
                                    size="small"
                                    icon={<PencilIcon />}
                                    aria-label="编辑"
                                    onClick={() => openEdit(account)}
                                  />
                                  {/* 叉号会被当成关闭，删除收进「更多」并放在最后 */}
                                  <Dropdown
                                    trigger={['click']}
                                    menu={{
                                      items: [
                                        {
                                          key: 'delete',
                                          danger: true,
                                          label: '删除',
                                          onClick: () => remove(account),
                                        },
                                      ],
                                    }}
                                  >
                                    <Button
                                      type="text"
                                      size="small"
                                      icon={<MoreHorizontalIcon />}
                                      aria-label="更多"
                                    />
                                  </Dropdown>
                                </Space>
                              </div>
                              {!hasValidLink ? (
                                <div className="space-y-2">
                                  <dl className="m-0 space-y-1.5 text-[13px] tabular-nums">
                                    <div className="flex items-baseline justify-between gap-2">
                                      <dt className="shrink-0 text-[var(--text-muted)]">开始日期</dt>
                                      <dd className="m-0 whitespace-nowrap text-[var(--text)]">{account.startDate}</dd>
                                    </div>
                                    <div className="flex items-baseline justify-between gap-2">
                                      <dt className="shrink-0 text-[var(--text-muted)]">预期达成</dt>
                                      <dd className="m-0 whitespace-nowrap text-[var(--text)]">{account.targetDate}</dd>
                                    </div>
                                  </dl>
                                  <Empty
                                    image={Empty.PRESENTED_IMAGE_SIMPLE}
                                    description="关联账目已失效，请重新关联"
                                  />
                                </div>
                              ) : (
                                <FamilyMentalAccountLiquid
                                  progress={progress}
                                  targetAmount={account.targetAmount}
                                  startDate={account.startDate}
                                  targetDate={account.targetDate}
                                  linkedAccountNames={linkedAccountNames}
                                  showLinkedAccounts={account.showLinkedAccounts}
                                />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </section>
                  );
                })}
              </div>
            </div>
          )}
        </Card>
      </div>

      <Modal
        title={editing ? '编辑心理账户' : '添加心理账户'}
        open={open}
        onCancel={closeAccountModal}
        onOk={() => save()}
        confirmLoading={saving}
        okButtonProps={{ disabled: saving || selectable.length === 0 }}
        okText={saving ? '保存中…' : '保存'}
        destroyOnHidden
      >
        <Form form={form} layout="vertical" className="mt-2">
          <Form.Item
            name="name"
            label="名称"
            rules={[
              { required: true, message: '请填写名称' },
              {
                validator: async (_, value: string) => {
                  const trimmed = (value ?? '').trim();
                  if (!trimmed) throw new Error('请填写名称');
                  if (trimmed.length > 32) throw new Error('名称不超过 32 字');
                },
              },
            ]}
          >
            <Input placeholder="如：应急金、旅游基金" maxLength={32} />
          </Form.Item>
          <Form.Item label="目标金额" required>
            <Space.Compact block>
              <Form.Item
                name="targetAmount"
                noStyle
                rules={[
                  { required: true, message: '请填写目标金额' },
                  {
                    type: 'number',
                    min: 0.01,
                    message: '目标金额必须大于 0',
                  },
                ]}
              >
                <InputNumber
                  min={0.01}
                  precision={2}
                  className="w-full"
                  style={{ width: '100%' }}
                  placeholder="50000.00"
                />
              </Form.Item>
              <Input
                readOnly
                tabIndex={-1}
                value="元"
                aria-hidden
                className="w-12 text-center pointer-events-none"
                style={{ width: 48, flex: 'none' }}
              />
            </Space.Compact>
          </Form.Item>
          <Form.Item
            name="priority"
            label="优先级"
            rules={[{ required: true, message: '请选择优先级' }]}
          >
            <Select options={PRIORITY_OPTIONS} placeholder="选择 P0 / P1 / P2" />
          </Form.Item>
          <Form.Item
            name="startDate"
            label="开始日期"
            dependencies={['targetDate']}
            rules={[
              { required: true, message: '请选择开始日期' },
              {
                validator: async (_, value: Dayjs | null) => {
                  if (!value) return;
                  const targetDate = form.getFieldValue('targetDate') as Dayjs | undefined;
                  if (targetDate && value.isAfter(targetDate, 'day')) {
                    throw new Error('开始日期不能晚于预期达成日期');
                  }
                },
              },
            ]}
          >
            <DatePicker className="w-full" placeholder="选择开始日期" />
          </Form.Item>
          <Form.Item
            name="targetDate"
            label="预期达成日期"
            dependencies={['startDate']}
            rules={[
              { required: true, message: '请选择预期达成日期' },
              {
                validator: async (_, value: Dayjs | null) => {
                  if (!value) return;
                  if (!editing && value.isBefore(dayjs().startOf('day'))) {
                    throw new Error('预期达成日期不能早于今天');
                  }
                  const startDate = form.getFieldValue('startDate') as Dayjs | undefined;
                  if (startDate && startDate.isAfter(value, 'day')) {
                    throw new Error('开始日期不能晚于预期达成日期');
                  }
                },
              },
            ]}
          >
            <DatePicker
              className="w-full"
              placeholder="选择日期"
              disabledDate={
                editing
                  ? undefined
                  : current =>
                      Boolean(current && current.isBefore(dayjs().startOf('day')))
              }
            />
          </Form.Item>
          <Form.Item
            name="showLinkedAccounts"
            label="显示关联账目"
            valuePropName="checked"
            initialValue={true}
            layout="horizontal"
            colon={false}
            className="mb-4 [&_.ant-form-item-row]:flex [&_.ant-form-item-row]:items-center [&_.ant-form-item-row]:justify-between [&_.ant-form-item-label]:pb-0 [&_.ant-form-item-control]:w-auto [&_.ant-form-item-control]:grow-0"
          >
            <Switch />
          </Form.Item>
          <Form.Item
            name="ledgerItemIds"
            label="关联账目"
            required
            rules={[{ type: 'array', min: 1, message: '请至少选择一笔账目' }]}
            extra={
              selectable.length === 0 ? (
                <span>
                  请先在「
                  <Link href="/view/family/ledger">资产记账</Link>
                  」中添加并标注活钱、稳钱或长钱
                </span>
              ) : undefined
            }
          >
            <Select
              mode="multiple"
              placeholder="选择一到多笔账目（活钱 / 稳钱 / 长钱）"
              disabled={selectable.length === 0}
              options={selectable.map(s => ({ value: s.id, label: s.label }))}
              optionFilterProp="label"
            />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
