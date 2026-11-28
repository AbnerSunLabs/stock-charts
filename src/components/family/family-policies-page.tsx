'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { EyeFilled, EyeInvisibleFilled } from '@ant-design/icons';
import {
  App,
  Button,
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
import { FamilyFinanceRepository } from '@/lib/supabase/family-finance-repository';
import {
  FamilyAmountVisibilityProvider,
  useFamilyAmountVisibility,
  useFamilyAmountVisibilityState,
} from '@/components/family/family-amount-visibility';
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
import { HelpTooltip } from '@/components/shared/help-tooltip';

/** 保单状态枚举 → 中文文案与 Tag 色（禁止把 lapsed/pending 直接暴露给用户）。 */
const POLICY_STATUS_META: Record<PolicyStatus, { label: string; color: string }> = {
  active: { label: '有效', color: 'green' },
  lapsed: { label: '已失效', color: 'default' },
  pending: { label: '待生效', color: 'gold' },
};

/** 状态翻转（如无→有保障）时 Tag 颜色/边框的统一过渡：small 档、只动颜色类属性。 */
const TAG_TRANSITION_CLASS =
  'transition-[color,border-color,background-color] duration-[var(--motion-duration-small)] ease-[var(--motion-ease-out)]';

interface FamilyPoliciesPageProps {
  /** 作为家庭财务总览的内嵌面板复用（标题降级、继承金额显隐）。 */
  embedded?: boolean;
  /**
   * 外部下发的成员列表（总览内嵌时传入）：
   * 提供时「被保人」下拉与表格成员名直接使用，总览增删改成员后即时同步；
   * 独立路由不传，走自身加载。
   */
  members?: FamilyMember[];
}

/**
 * 保单管理页面；可作为家庭财务总览内嵌面板复用。
 */
export function FamilyPoliciesPage({ embedded = false, members: externalMembers }: FamilyPoliciesPageProps) {
  const { message, modal } = App.useApp();
  const repo = useMemo(() => new FamilyFinanceRepository(createBrowserSupabaseClient()), []);

  const [loading, setLoading] = useState(true);
  const [members, setMembers] = useState<FamilyMember[]>([]);
  const [policies, setPolicies] = useState<InsurancePolicy[]>([]);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<InsurancePolicy | null>(null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  /** 首屏加载完成后，后续增删改一律静默刷新（不再整表骨架闪一遍） */
  const loadedOnceRef = useRef(false);
  const { removingIds, fadeOutRow, settleRemovals } = useFamilyRowFadeRemoval();
  const [form] = Form.useForm();

  // 内嵌成员经 ref 读取：externalMembers 引用随总览加载变化，
  // 不应触发保单重复拉取（保单列表本身与成员无关，仅渲染取名字）
  const externalMembersRef = useRef(externalMembers);
  useEffect(() => {
    externalMembersRef.current = externalMembers;
  }, [externalMembers]);

  const reload = useCallback(async () => {
    // 状态变化：首屏加载 → 表格骨架；保单增删改 → 静默刷新（弹窗按钮自有 confirmLoading）
    const silent = loadedOnceRef.current;
    if (!silent) setLoading(true);
    try {
      if (externalMembersRef.current) {
        // 总览内嵌：成员由外部下发（总览加载时已 ensureSelfMember），
        // 不再重复请求成员列表，只刷新保单
        setPolicies(await repo.listPolicies());
      } else {
        await repo.ensureSelfMember();
        const [m, p] = await Promise.all([repo.listMembers(), repo.listPolicies()]);
        setMembers(m);
        setPolicies(p);
      }
    } catch (e) {
      // 纯英文技术报错替换为可行动的中文兜底（describeError），与台账页统一口径
      const reason = describeError(e, '保单加载失败，请重试');
      // 静默刷新失败：保留旧数据（回滚提示），明确告知当前展示的是最近一次数据
      message.error(silent ? `数据刷新失败，当前展示的是最近一次数据（${reason}）` : reason);
    } finally {
      loadedOnceRef.current = true;
      if (!silent) setLoading(false);
      // 刷新落定后清算删除淡出标记：失败时旧数据仍在的行恢复可见，杜绝幽灵行
      settleRemovals();
    }
  }, [repo, message, settleRemovals]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const coverage = useMemo(() => computePolicyCoverage(policies), [policies]);
  /** 生效成员列表：总览内嵌时优先用下发的（随总览增删改即时同步），独立路由用自身加载的 */
  const effectiveMembers = externalMembers ?? members;
  const memberName = useMemo(
    () => new Map(effectiveMembers.map(m => [m.id, m.name])),
    [effectiveMembers]
  );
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
      memberId: effectiveMembers.find(m => m.role === 'self')?.id,
    });
    setOpen(true);
  };

  /** 取消/关闭前的脏检查：表单已改动未保存时二次确认，避免误触丢失已填内容。 */
  const requestClose = () => {
    if (savingRef.current) return;
    if (form.isFieldsTouched()) {
      modal.confirm({
        title: '放弃已填内容？',
        content: '保单表单已有未保存的修改，关闭后将丢失。',
        okText: '放弃',
        okButtonProps: { danger: true },
        cancelText: '继续编辑',
        onOk: () => setOpen(false),
      });
      return;
    }
    setOpen(false);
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

  // 内嵌总览时透传外层开关；独立路由读写三页共享状态（localStorage 持久化，跨页不重置）
  const inheritedVisible = useFamilyAmountVisibility();
  const [standaloneVisible, setStandaloneVisible] = useFamilyAmountVisibilityState();
  const effectiveVisible = embedded ? inheritedVisible : standaloneVisible;

  return (
    /* 内嵌总览时继承上级金额显隐，独立路由自治（origin/main 0d43b57 语义）；
       独立页面首次进入 —— 根容器统一 motion-enter，内嵌总览时不重复入场 */
    <FamilyAmountVisibilityProvider value={effectiveVisible}>
      <div className={`space-y-4 ${embedded ? '' : 'motion-enter'}`}>
      <FamilyMotionStyles />
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          {embedded ? (
            <h2 className="font-[var(--font-display)] text-base font-semibold m-0 mb-2">
              家庭保单
            </h2>
          ) : (
            <h1 className="font-[var(--font-display)] text-xl font-semibold m-0 mb-2">
              保单管理
            </h1>
          )}
          <Space wrap size="small" align="center">
            <span className="text-sm text-[var(--text-muted)]">覆盖摘要：</span>
            {/* 状态变化：保单增删后 ✓/○ 与配色翻转 —— Tag 颜色过渡（small 档），状态翻转有交代 */}
            {coverage.map(c => (
              <Tag
                key={c.policyType}
                color={c.covered ? 'success' : 'default'}
                className={TAG_TRANSITION_CLASS}
              >
                {POLICY_TYPE_LABELS[c.policyType]}
                {c.covered ? '✓' : '○'}
              </Tag>
            ))}
            {/* 图例与统计口径：✓/○ 含义与「仅统计有效保单」规则需要显式告知 */}
            <span className="text-xs text-[var(--text-muted)]">✓ 已覆盖 · ○ 未覆盖</span>
            <HelpTooltip title="仅统计状态为「有效」的保单；待生效或已失效的保单不计入覆盖。" />
          </Space>
        </div>
        <Space>
          {!embedded ? (
            <button
              type="button"
              className="family-amount-visibility-toggle"
              aria-label={standaloneVisible ? '隐藏金额' : '显示金额'}
              aria-pressed={standaloneVisible}
              onClick={() => setStandaloneVisible(v => !v)}
            >
              <span
                key={standaloneVisible ? 'visible' : 'masked'}
                className="family-amount-visibility-toggle__icon"
              >
                {standaloneVisible ? <EyeFilled /> : <EyeInvisibleFilled />}
              </span>
            </button>
          ) : null}
          <Button type="primary" onClick={openCreate}>
            + 添加保单
          </Button>
        </Space>
      </div>

      <Table
        loading={loading}
        rowKey="id"
        dataSource={policies}
        pagination={{ pageSize: 10 }}
        scroll={{ x: 'max-content' }}
        /* 状态变化：删除确认成功 → 该行先淡出（exit-small）再静默刷新数据 */
        rowClassName={record => (removingIds.has(record.id) ? 'family-row-removing' : '')}
        columns={[
          {
            title: '名称',
            dataIndex: 'name',
            fixed: 'left',
            width: 140,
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
            title: '操作',
            width: 120,
            onHeaderCell: () => ({ style: { whiteSpace: 'nowrap' } }),
            onCell: () => ({ style: { whiteSpace: 'nowrap' } }),
            render: (_, row) => (
              /* 编辑与删除拉开间距，降低触屏误触破坏性按钮的概率（与记账页对齐） */
              <Space size="middle">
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
                    modal.confirm({
                      title: `删除保单「${row.name}」？`,
                      content: '该记录将从保单列表与保障摘要中移除。',
                      okText: '删除',
                      okButtonProps: { danger: true },
                      cancelText: '取消',
                      onOk: async () => {
                        try {
                          await repo.deletePolicy(row.id);
                        } catch (e) {
                          // 删除失败：提示原因并保持确认框打开便于重试，避免"看着关了其实没删掉"
                          message.error(describeError(e, '删除失败，请重试'));
                          throw e;
                        }
                        // 状态变化：删除确认成功 → 该行先淡出（exit-small）再静默刷新数据
                        message.success('已删除保单');
                        await fadeOutRow(row.id);
                        await reload();
                      },
                    });
                  }}
                >
                  删除
                </Button>
              </Space>
            ),
          },
        ]}
      />

      <Modal
        title={editing ? '编辑保单' : '添加保单'}
        open={open}
        /* 长表单防误触：禁遮罩点击与 ESC 关闭，关闭只走「取消」并做脏检查 */
        maskClosable={false}
        keyboard={false}
        onCancel={requestClose}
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
            <Select
              options={effectiveMembers.map(m => ({ value: m.id, label: m.name }))}
            />
          </Form.Item>
          <Form.Item name="insurer" label="保险公司">
            <Input />
          </Form.Item>
          <Form.Item name="coverageAmount" label="保额" rules={[{ required: true }]}>
            <InputNumber min={0} precision={2} className="w-full" />
          </Form.Item>
          <Form.Item name="annualPremium" label="年缴" rules={[{ required: true }]}>
            <InputNumber min={0} precision={2} className="w-full" />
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
