'use client';

import { useMemo, useRef, useState } from 'react';
import {
  App,
  Button,
  Card,
  Col,
  DatePicker,
  Empty,
  Form,
  Input,
  InputNumber,
  Modal,
  Row,
  Select,
  Space,
  Switch,
  Tooltip,
} from 'antd';
import dayjs, { type Dayjs } from '@/lib/antd-dayjs';
import type { FamilyFinanceRepository } from '@/lib/supabase/family-finance-repository';
import {
  aggregateMentalGoalsByPriority,
  compareMentalAccountPace,
  computeMentalAccountProgress,
  computeMentalAccountTimeProgress,
  groupMentalAccountsByPriority,
  hasEligibleMentalLedgerItems,
  listSelectableMentalLedgerItems,
  MENTAL_PRIORITY_LABELS,
  type MentalPaceStatus,
} from '@/lib/family-finance/mental-account';
import type {
  FamilyLedgerItem,
  FamilyMember,
  FamilyMentalAccount,
  MentalAccountPriority,
} from '@/types/family-finance';
import { MENTAL_ACCOUNT_PRIORITIES } from '@/types/family-finance';
import { isStructureFourPot } from '@/lib/family-finance/aggregates';
import { describeError } from '@/lib/describe-error';
import { useFamilyAmountVisibility } from '@/components/family/family-amount-visibility';
import { FamilyMentalAccountLiquid } from '@/components/family/family-mental-account-liquid';
import { FamilyMentalGoalsBarChart } from '@/components/family/family-mental-goals-bar-chart';
import { FamilyChartAmountFade } from '@/components/family/family-chart-amount-fade';
import { HelpTooltip } from '@/components/shared/help-tooltip';
import Link from 'next/link';
import { EditOutlined, QuestionCircleOutlined } from '@ant-design/icons';

interface FamilyMentalAccountsPanelProps {
  repo: FamilyFinanceRepository;
  loading: boolean;
  items: FamilyLedgerItem[];
  members: FamilyMember[];
  accounts: FamilyMentalAccount[];
  onChanged: () => Promise<void>;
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
  label: MENTAL_PRIORITY_LABELS[value],
}));

/** 「优先级」字段说明（问号 Tooltip）：三档语义与在分组/目标图中的作用。 */
const PRIORITY_HELP = (
  <div className="max-w-[240px] space-y-1.5 text-xs leading-relaxed">
    <p className="m-0 font-medium">优先级：目标的重要程度，决定左侧分组与目标总览的排序：</p>
    <ul className="m-0 list-disc space-y-0.5 pl-4">
      <li>P0 · 最高：刚性目标，优先保障（如应急金）</li>
      <li>P1 · 中：重要但可适度调整</li>
      <li>P2 · 低：弹性目标（如旅游基金）</li>
    </ul>
  </div>
);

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
    <p className="m-0 font-medium">按存款进度与时间进度对比（百分号保留两位）：</p>
    <ul className="m-0 list-disc space-y-0.5 pl-4">
      <li>存款 &gt; 时间 → 领先于计划</li>
      <li>存款 &lt; 时间 → 落后于计划</li>
      <li>相等 → 与计划同步</li>
    </ul>
    <p className="m-0 text-white/80">
      时间进度 = (今天 − 开始日) ÷ (预期达成 − 开始日)，夹在 0%～100%；存款进度为当前金额相对目标的完成比例（不超过
      100%）。
    </p>
  </div>
);

/**
 * 总览心理账户区：左分组瀑布流 + 右目标柱状图 + 添加/编辑弹窗。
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
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<FamilyMentalAccount | null>(null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [form] = Form.useForm<MentalAccountFormValues>();
  const amountsVisible = useFamilyAmountVisibility();

  const selectable = useMemo(
    () =>
      listSelectableMentalLedgerItems({
        items,
        members,
        allAccounts: accounts,
        editingAccountId: editing?.id ?? null,
        // 金额隐藏时下拉选项金额同步打码，防止「关联账目」明文击穿显隐开关
        visible: amountsVisible,
      }),
    [items, members, accounts, editing, amountsVisible]
  );

  const priorityGroups = useMemo(
    () => groupMentalAccountsByPriority(accounts),
    [accounts]
  );

  const goalAggregates = useMemo(
    () => aggregateMentalGoalsByPriority(accounts, items),
    [accounts, items]
  );

  /** 加载完成后仍无可关联账目：新增入口前置拦截（避免打开一张永远无法提交的表单）。 */
  const createGated = !loading && selectable.length === 0;
  /** 区分禁用成因：有活/稳/长钱资产但全被占用 ≠ 还没有任何可关联资产。 */
  const allEligibleOccupied = createGated && hasEligibleMentalLedgerItems(items);
  const gateHint = allEligibleOccupied
    ? '活钱 / 稳钱 / 长钱资产都已关联其他心理账户；可编辑现有账户调整关联'
    : '先在资产记账中添加资产并标注活钱 / 稳钱 / 长钱，才能添加心理账户';

  /** 取消/关闭前的脏检查：表单已改动未保存时二次确认，避免误触丢失已填内容。 */
  const requestClose = () => {
    if (savingRef.current) return;
    if (form.isFieldsTouched()) {
      modal.confirm({
        title: '放弃已填内容？',
        content: '心理账户表单已有未保存的修改，关闭后将丢失。',
        okText: '放弃',
        okButtonProps: { danger: true },
        cancelText: '继续编辑',
        onOk: () => setOpen(false),
      });
      return;
    }
    setOpen(false);
  };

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
    const values = await form.validateFields();
    savingRef.current = true;
    setSaving(true);
    try {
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
      // 保存失败：中文兜底提示 + rethrow 让 Modal 保持打开便于重试
      message.error(describeError(e, '保存失败，请重试'));
      throw e;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const remove = (account: FamilyMentalAccount) => {
    let deleted = false;
    modal.confirm({
      title: `删除心理账户「${account.name}」？`,
      content: '不会删除关联的活账条目。',
      okText: '删除',
      okButtonProps: { danger: true },
      cancelText: '取消',
      onOk: async () => {
        try {
          await repo.deleteMentalAccount(account.id);
          deleted = true;
        } catch (e) {
          // 删除失败：提示原因并保持确认框打开便于重试
          message.error(describeError(e, '删除失败，请重试'));
          throw e;
        }
      },
      afterClose: () => {
        if (!deleted) return;
        message.success('已删除');
        void onChanged();
      },
    });
  };

  return (
    <>
      <Row gutter={[16, 16]} className="family-mental-accounts-layout">
        <Col xs={24} lg={16}>
          <Card
            className="family-finance-section-card family-mental-accounts-card"
            title={<h2 className="family-finance-section__title">心理账户</h2>}
            loading={loading}
            extra={
              /* 前置条件不满足时禁用入口并说明原因（Tooltip 包 span：禁用按钮不响应鼠标事件） */
              <Tooltip title={createGated ? gateHint : ''}>
                <span>
                  <Button type="primary" size="small" disabled={createGated} onClick={openCreate}>
                    添加心理账户
                  </Button>
                </span>
              </Tooltip>
            }
          >
            {accounts.length === 0 ? (
              <Empty
                description={
                  createGated
                    ? allEligibleOccupied
                      ? '活钱 / 稳钱 / 长钱资产都已关联其他心理账户；可编辑现有账户调整关联'
                      : '还没有设立心理账户；先在资产记账中添加并标注活钱 / 稳钱 / 长钱，再来创建第一个心理账户'
                    : '还没有设立心理账户，点「添加心理账户」把目标存到这里'
                }
              />
            ) : (
              <div className="family-mental-accounts-groups">
                {priorityGroups.map(group => (
                  <section
                    key={group.priority}
                    className="family-mental-accounts-group"
                    aria-label={`${MENTAL_PRIORITY_LABELS[group.priority]}心理账户`}
                  >
                    <header className="family-mental-accounts-group__header">
                      <span className="family-mental-accounts-group__title">
                        {MENTAL_PRIORITY_LABELS[group.priority]}
                      </span>
                      <span className="family-mental-accounts-group__count">
                        {group.accounts.length} 个
                      </span>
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
                          computeMentalAccountTimeProgress(account.startDate, account.targetDate)
                        );
                        return (
                          <div key={account.id} className="family-mental-account-item">
                            <div className="mb-2">
                              <div className="flex items-start justify-between gap-2">
                                <Tooltip title={account.name}>
                                  <div className="min-w-0 flex-1 truncate font-medium">
                                    {account.name}
                                  </div>
                                </Tooltip>
                                <Space size="small">
                                  <Button
                                    type="text"
                                    size="small"
                                    icon={<EditOutlined />}
                                    aria-label="编辑"
                                    onClick={() => openEdit(account)}
                                  />
                                  {/* 明确的「删除」入口：X 图标易被理解为「收起/关闭」，换成动作词按钮 */}
                                  <Button
                                    type="link"
                                    size="small"
                                    danger
                                    onClick={() => remove(account)}
                                  >
                                    删除
                                  </Button>
                                </Space>
                              </div>
                              <div className="mt-1 flex min-w-0 items-center gap-1.5">
                                <span
                                  className={`inline-block max-w-full truncate rounded-md px-1.5 py-0.5 text-xs font-semibold ${PACE_MESSAGE_CLASS[pace.status]} ${PACE_TRANSITION_CLASS}`}
                                >
                                  {pace.message}
                                </span>
                                <Tooltip title={PACE_LOGIC_HELP}>
                                  <QuestionCircleOutlined
                                    className="shrink-0 cursor-help text-[var(--text-muted)]"
                                    aria-label="进度对比说明"
                                  />
                                </Tooltip>
                              </div>
                            </div>
                            {!hasValidLink ? (
                              <div className="space-y-2">
                                <dl className="space-y-1.5 text-sm m-0">
                                  <div className="flex justify-between gap-3">
                                    <dt className="shrink-0 text-[var(--text-muted)]">开始日期</dt>
                                    <dd className="m-0 text-[var(--text)]">{account.startDate}</dd>
                                  </div>
                                  <div className="flex justify-between gap-3">
                                    <dt className="shrink-0 text-[var(--text-muted)]">预期达成</dt>
                                    <dd className="m-0 text-[var(--text)]">{account.targetDate}</dd>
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
                ))}
              </div>
            )}
          </Card>
        </Col>
        <Col xs={24} lg={8}>
          <Card
            className="family-finance-section-card family-mental-goals-card"
            title={<h2 className="family-finance-section__title">目标总览</h2>}
            loading={loading}
          >
            {accounts.length === 0 ? (
              /* 零账户空态：不渲染全 0 空壳柱状图（与左侧卡片同条件的 Empty 口径一致） */
              <Empty description="还没有心理账户，左侧添加后这里按优先级汇总目标与达成" />
            ) : (
              <div className="family-mental-goals-chart-wrap">
                {/* 状态变化：金额显隐切换——Y 轴/提示金额与其它图表共用统一淡切节奏 */}
                <FamilyChartAmountFade>
                  <FamilyMentalGoalsBarChart aggregates={goalAggregates} />
                </FamilyChartAmountFade>
              </div>
            )}
          </Card>
        </Col>
      </Row>

      <Modal
        title={editing ? '编辑心理账户' : '添加心理账户'}
        open={open}
        /* 长表单防误触：禁遮罩点击与 ESC 关闭，关闭只走「取消」并做脏检查 */
        maskClosable={false}
        keyboard={false}
        onCancel={requestClose}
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
          <Form.Item label="预期目标" required>
            <Space.Compact block>
              <Form.Item
                name="targetAmount"
                noStyle
                rules={[
                  { required: true, message: '请填写预期目标' },
                  {
                    type: 'number',
                    min: 0.01,
                    message: '预期目标必须大于 0',
                  },
                ]}
              >
                <InputNumber
                  min={0.01}
                  precision={2}
                  className="w-full"
                  placeholder="50000.00"
                />
              </Form.Item>
              <Input
                readOnly
                tabIndex={-1}
                value="元"
                aria-hidden
                className="w-12 text-center pointer-events-none"
              />
            </Space.Compact>
          </Form.Item>
          <Form.Item
            name="priority"
            label={
              <span className="inline-flex items-center gap-1">
                优先级
                <HelpTooltip title={PRIORITY_HELP} />
              </span>
            }
            rules={[{ required: true, message: '请选择优先级' }]}
          >
            <Select options={PRIORITY_OPTIONS} placeholder="选择优先级" />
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
            label="显示关联账户"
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
            rules={[{ type: 'array', min: 1, message: '请至少选择一笔账目' }]}
            extra={
              selectable.length === 0 ? (
                <span>
                  暂无可用账目，请先在
                  <Link href="/view/family/ledger"> 资产记账 </Link>
                  中添加并标注活钱 / 稳钱 / 长钱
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
