'use client';

import { useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Checkbox,
  DatePicker,
  Input,
  InputNumber,
  Segmented,
  Select,
  Space,
  Tag,
} from 'antd';
import type { FamilyLedgerItem } from '@/types/family-finance';
import type {
  LoanMode,
  LoanTrackKind,
  MortgagePrepayment,
  MortgageRateChange,
  PortfolioSimulation,
  PrepaymentSource,
  PrepaymentStrategy,
  RepaymentMethod,
} from '@/types/family-mortgage';
import { formatCny } from '@/lib/family-finance/format';
import {
  formatRatePct,
  isValidISODate,
  round2,
} from '@/lib/family-finance/mortgage-date';
import { HelpTooltip } from '@/components/shared/help-tooltip';
import { useFamilyAmountVisibility } from '@/components/family/family-amount-visibility';
import { FamilyAmountText } from '@/components/family/family-amount-text';
import {
  MaskedAmountInput,
  MortgageFieldLabel,
  parseDayjsValue,
} from './mortgage-field-controls';

export interface TrackDraft {
  principalWan: number | null;
  years: number | null;
  ratePct: number | null;
  method: RepaymentMethod;
  firstPaymentDate: string;
  /** string=显式绑定，null=显式解绑，undefined=老存档自动匹配 */
  linkedLedgerItemId?: string | null;
}

export interface MortgagePlanDraft {
  name: string;
  loanMode: LoanMode;
  commercial: TrackDraft;
  provident: TrackDraft;
  rateChanges: MortgageRateChange[];
  prepayments: MortgagePrepayment[];
  includeHistoryPrepayments: boolean;
}

export interface TrackFieldErrors {
  principalWan?: string;
  years?: string;
  ratePct?: string;
  firstPaymentDate?: string;
}

export interface DraftValidationResult {
  commercial: TrackFieldErrors;
  provident: TrackFieldErrors;
  hasErrors: boolean;
  firstErrorId: string | null;
}

/** 校验单轨草稿字段，保留真实的空输入拦截。 */
function validateTrackDraft(
  t: TrackDraft,
  prefix: 'commercial' | 'provident'
): { errors: TrackFieldErrors; firstId: string | null } {
  const errors: TrackFieldErrors = {};
  let firstId: string | null = null;
  const setErr = (field: keyof TrackFieldErrors, msg: string) => {
    errors[field] = msg;
    if (!firstId) firstId = `mortgage-${prefix}-${field}`;
  };

  if (
    t.principalWan === null ||
    !Number.isFinite(t.principalWan) ||
    t.principalWan < 0 ||
    t.principalWan > 5000
  ) {
    setErr('principalWan', '请输入 0–5,000 万元之间的贷款金额');
  }
  if (
    t.years === null ||
    !Number.isInteger(t.years) ||
    t.years < 1 ||
    t.years > 30
  ) {
    setErr('years', '请输入 1–30 之间的整数年限');
  }
  if (
    t.ratePct === null ||
    !Number.isFinite(t.ratePct) ||
    t.ratePct < 0.1 ||
    t.ratePct > 15
  ) {
    setErr('ratePct', '请输入 0.10%–15.00% 之间的年利率');
  }
  if (!isValidISODate(t.firstPaymentDate)) {
    setErr('firstPaymentDate', '请选择首次扣款日');
  }
  return { errors, firstId };
}

/** 校验整个房贷草稿（仅检查当前模式启用的轨道）。 */
export function validateMortgageDraft(
  draft: MortgagePlanDraft
): DraftValidationResult {
  const commRes =
    draft.loanMode !== 'provident'
      ? validateTrackDraft(draft.commercial, 'commercial')
      : { errors: {}, firstId: null };
  const fundRes =
    draft.loanMode !== 'commercial'
      ? validateTrackDraft(draft.provident, 'provident')
      : { errors: {}, firstId: null };
  const firstErrorId = commRes.firstId ?? fundRes.firstId;
  return {
    commercial: commRes.errors,
    provident: fundRes.errors,
    hasErrors: Boolean(firstErrorId),
    firstErrorId,
  };
}

interface TrackCardProps {
  track: LoanTrackKind;
  title: string;
  accentColor: string;
  currentRatePct?: number;
  value: TrackDraft;
  errors: TrackFieldErrors;
  onChange: (next: TrackDraft) => void;
  liabilityItems: FamilyLedgerItem[];
  occupiedByOther: { id: string; label: string } | null;
  autoMatchedId: string | null;
}

/** 单条贷款（商业贷款 / 公积金贷款）合同参数配置卡。 */
function TrackConfigCard({
  track,
  title,
  accentColor,
  currentRatePct,
  value,
  errors,
  onChange,
  liabilityItems,
  occupiedByOther,
  autoMatchedId,
}: TrackCardProps) {
  const prefix = `mortgage-${track}`;
  const selectValue =
    typeof value.linkedLedgerItemId === 'string' &&
    value.linkedLedgerItemId.trim() !== ''
      ? value.linkedLedgerItemId
      : value.linkedLedgerItemId === undefined
        ? autoMatchedId ?? undefined
        : undefined;
  const showAutoMatchHint =
    value.linkedLedgerItemId === undefined && Boolean(autoMatchedId);

  return (
    <Card
      size="small"
      className="family-finance-section-card"
      title={
        <div className="flex items-center gap-2">
          <span
            className="inline-block h-2.5 w-2.5 rounded-full"
            style={{ backgroundColor: accentColor }}
            aria-hidden
          />
          <span className="font-semibold text-slate-800">{title}</span>
        </div>
      }
      extra={
        currentRatePct !== undefined ? (
          <Tag
            color={track === 'commercial' ? 'geekblue' : 'green'}
            className="m-0 tabular-nums"
          >
            当前 {formatRatePct(currentRatePct)}
          </Tag>
        ) : null
      }
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <MortgageFieldLabel
            label="贷款金额"
            required
            htmlFor={`${prefix}-principalWan`}
          />
          <MaskedAmountInput
            id={`${prefix}-principalWan`}
            testId={`${prefix}-principal`}
            value={value.principalWan}
            onChange={v => onChange({ ...value, principalWan: v })}
            min={0}
            max={5000}
            step={5}
            suffix="万元"
            placeholder="例如 150"
            ariaLabel={`${title}贷款金额（万元）`}
            status={errors.principalWan ? 'error' : undefined}
          />
          {errors.principalWan ? (
            <div className="mortgage-field-error" role="alert">
              {errors.principalWan}
            </div>
          ) : value.principalWan !== null && value.principalWan >= 0 ? (
            <div className="mt-1 text-xs text-slate-400">
              <FamilyAmountText amount={round2(value.principalWan * 10000)} />
            </div>
          ) : null}
        </div>

        <div>
          <MortgageFieldLabel
            label="贷款年限"
            required
            htmlFor={`${prefix}-years`}
          />
          <InputNumber
            id={`${prefix}-years`}
            data-testid={`${prefix}-years`}
            value={value.years}
            onChange={v =>
              onChange({
                ...value,
                years: typeof v === 'number' && Number.isFinite(v) ? v : null,
              })
            }
            min={1}
            max={30}
            step={1}
            precision={0}
            suffix={<span className="text-xs text-slate-400">年</span>}
            placeholder="1–30"
            status={errors.years ? 'error' : undefined}
            controls={false}
            className="w-full tabular-nums"
          />
          {errors.years ? (
            <div className="mortgage-field-error" role="alert">
              {errors.years}
            </div>
          ) : null}
        </div>

        <div>
          <MortgageFieldLabel
            label="初始年利率"
            required
            htmlFor={`${prefix}-ratePct`}
            tooltip="放款时合同约定的执行年利率；后续 LPR 调整或存量降息请在下方「利率调整记录」补充"
          />
          <InputNumber
            id={`${prefix}-ratePct`}
            data-testid={`${prefix}-rate`}
            value={value.ratePct}
            onChange={v =>
              onChange({
                ...value,
                ratePct: typeof v === 'number' && Number.isFinite(v) ? v : null,
              })
            }
            min={0.1}
            max={15}
            step={0.05}
            suffix={<span className="text-xs text-slate-400">%</span>}
            placeholder="例如 3.2"
            status={errors.ratePct ? 'error' : undefined}
            controls={false}
            className="w-full tabular-nums"
          />
          {errors.ratePct ? (
            <div className="mortgage-field-error" role="alert">
              {errors.ratePct}
            </div>
          ) : null}
        </div>

        <div>
          <MortgageFieldLabel
            label="首次扣款日"
            required
            htmlFor={`${prefix}-firstPaymentDate`}
            tooltip="银行第一次扣还月供的日期，用于确定每月固定扣款日与各期计息起止（放款日默认按首次扣款日减 1 个月推算）"
          />
          <DatePicker
            id={`${prefix}-firstPaymentDate`}
            data-testid={`${prefix}-first-pay`}
            value={parseDayjsValue(value.firstPaymentDate)}
            onChange={d =>
              onChange({
                ...value,
                firstPaymentDate: d ? d.format('YYYY-MM-DD') : '',
              })
            }
            format="YYYY-MM-DD"
            placeholder="选择日期"
            status={errors.firstPaymentDate ? 'error' : undefined}
            className="w-full"
          />
          {errors.firstPaymentDate ? (
            <div className="mortgage-field-error" role="alert">
              {errors.firstPaymentDate}
            </div>
          ) : null}
        </div>
      </div>

      <div className="mt-3">
        <MortgageFieldLabel
          label="还款方式"
          required
          tooltip="等额本息每期还款总额固定；等额本金每期归还固定本金，月供逐月递减"
        />
        <Segmented
          block
          value={value.method}
          onChange={v => onChange({ ...value, method: v as RepaymentMethod })}
          options={[
            { label: '等额本息', value: 'equal_payment' },
            { label: '等额本金', value: 'equal_principal' },
          ]}
        />
      </div>

      <div className="mt-3">
        <MortgageFieldLabel
          label="联动财务总览负债"
          htmlFor={`${prefix}-linked-ledger`}
          tooltip="关联后将以本页算出的剩余贷款余额为准，自动同步更新财务总览与资产记账中的对应负债"
        />
        <Select
          id={`${prefix}-linked-ledger`}
          data-testid={`${prefix}-linked-ledger`}
          allowClear
          className="w-full"
          placeholder="选择要同步的负债条目（不选则不联动）"
          value={selectValue}
          options={liabilityItems.map(item => {
            const occupied = occupiedByOther?.id === item.id;
            return {
              value: item.id,
              label: occupied
                ? `${item.name}（已被${occupiedByOther.label}绑定）`
                : item.name,
              disabled: occupied,
            };
          })}
          onChange={next =>
            onChange({
              ...value,
              linkedLedgerItemId: typeof next === 'string' ? next : null,
            })
          }
        />
        {showAutoMatchHint ? (
          <div className="mt-1 text-xs text-slate-400">
            已按名称自动匹配，点击「保存方案」即可保存关联
          </div>
        ) : null}
      </div>
    </Card>
  );
}

interface RateChangesCardProps {
  loanMode: LoanMode;
  rateChanges: MortgageRateChange[];
  resetCounter: number;
  onChange: (next: MortgageRateChange[]) => void;
}

/** 利率调整记录卡片（支持按轨手工新增与删除，同轨同日重复拦截，重读云端方案时自动清理子表单）。 */
function RateChangesCard({
  loanMode,
  rateChanges,
  resetCounter,
  onChange,
}: RateChangesCardProps) {
  const [adding, setAdding] = useState(false);
  const [track, setTrack] = useState<LoanTrackKind>('commercial');
  const [date, setDate] = useState('');
  const [ratePct, setRatePct] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [err, setErr] = useState<string | null>(null);

  const resetForm = () => {
    setAdding(false);
    setDate('');
    setRatePct(null);
    setNote('');
    setErr(null);
  };

  useEffect(() => {
    resetForm();
  }, [resetCounter]);

  const visibleList = rateChanges
    .filter(
      r =>
        loanMode === 'combo' ||
        (loanMode === 'commercial' && r.track === 'commercial') ||
        (loanMode === 'provident' && r.track === 'provident')
    )
    .sort((a, b) => b.date.localeCompare(a.date));

  const handleAdd = () => {
    const activeTrack: LoanTrackKind =
      loanMode === 'combo'
        ? track
        : loanMode === 'provident'
          ? 'provident'
          : 'commercial';
    if (!isValidISODate(date)) {
      setErr('请选择调息生效日期');
      return;
    }
    if (
      ratePct === null ||
      !Number.isFinite(ratePct) ||
      ratePct < 0.1 ||
      ratePct > 15
    ) {
      setErr('请输入 0.10%–15.00% 之间的新执行利率');
      return;
    }
    const duplicated = rateChanges.some(
      r => r.track === activeTrack && r.date === date
    );
    if (duplicated) {
      setErr('同一笔贷款在同一天已存在调息记录，请先删除旧记录或修改日期');
      return;
    }
    onChange([
      ...rateChanges,
      {
        id: `rc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        track: activeTrack,
        date,
        ratePct,
        note: note.trim() || undefined,
      },
    ]);
    resetForm();
  };

  return (
    <Card
      size="small"
      className="family-finance-section-card"
      title={
        <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
          利率调整记录
          <HelpTooltip title="手工录入历史或预期的利率变更生效日与新执行年利率；同日若与扣款日重合，当期按旧利率结息，新利率自次期生效" />
        </span>
      }
      extra={
        !adding ? (
          <Button
            size="small"
            type="link"
            onClick={() => {
              setTrack(loanMode === 'provident' ? 'provident' : 'commercial');
              setAdding(true);
              setErr(null);
            }}
          >
            + 添加调息
          </Button>
        ) : null
      }
    >
      {visibleList.length === 0 && !adding ? (
        <div className="py-2 text-xs text-slate-400">
          暂无调息记录，全程按初始利率计算
        </div>
      ) : (
        <div className="space-y-2">
          {visibleList.map(item => (
            <div
              key={item.id}
              className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-2 text-xs"
            >
              <div className="min-w-0">
                <Space size={6} wrap>
                  {loanMode === 'combo' ? (
                    <Tag
                      color={item.track === 'commercial' ? 'geekblue' : 'green'}
                      className="m-0"
                    >
                      {item.track === 'commercial' ? '商贷' : '公积金'}
                    </Tag>
                  ) : null}
                  <span className="font-mono text-slate-600">{item.date}</span>
                  <strong className="tabular-nums text-indigo-600">
                    {formatRatePct(item.ratePct)}
                  </strong>
                </Space>
                {item.note ? (
                  <div className="mt-0.5 truncate text-slate-400">
                    {item.note}
                  </div>
                ) : null}
              </div>
              <Button
                size="small"
                type="text"
                danger
                onClick={() =>
                  onChange(rateChanges.filter(r => r.id !== item.id))
                }
              >
                删除
              </Button>
            </div>
          ))}
        </div>
      )}

      {adding ? (
        <div className="mt-3 space-y-2.5 rounded-lg border border-indigo-100 bg-indigo-50/30 p-3">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {loanMode === 'combo' ? (
              <div>
                <MortgageFieldLabel label="所属贷款" required />
                <Select
                  size="small"
                  className="w-full"
                  value={track}
                  onChange={v => setTrack(v as LoanTrackKind)}
                  options={[
                    { label: '商业贷款', value: 'commercial' },
                    { label: '公积金贷款', value: 'provident' },
                  ]}
                />
              </div>
            ) : null}
            <div>
              <MortgageFieldLabel label="生效日期" required />
              <DatePicker
                size="small"
                className="w-full"
                value={parseDayjsValue(date)}
                onChange={d => setDate(d ? d.format('YYYY-MM-DD') : '')}
                format="YYYY-MM-DD"
                placeholder="选择日期"
              />
            </div>
            <div>
              <MortgageFieldLabel label="新执行利率" required />
              <InputNumber
                size="small"
                className="w-full"
                value={ratePct}
                onChange={v =>
                  setRatePct(
                    typeof v === 'number' && Number.isFinite(v) ? v : null
                  )
                }
                min={0.1}
                max={15}
                step={0.05}
                suffix="%"
                controls={false}
                placeholder="例如 3.2"
              />
            </div>
            <div>
              <MortgageFieldLabel label="备注（可选）" />
              <Input
                size="small"
                value={note}
                onChange={e => setNote(e.target.value)}
                maxLength={40}
                placeholder="如 LPR 重定价"
              />
            </div>
          </div>
          {err ? (
            <div className="mortgage-field-error" role="alert">
              {err}
            </div>
          ) : null}
          <Space size={8}>
            <Button size="small" type="primary" onClick={handleAdd}>
              确认添加
            </Button>
            <Button size="small" onClick={resetForm}>
              取消
            </Button>
          </Space>
        </div>
      ) : null}
    </Card>
  );
}

interface PrepaymentsCardProps {
  loanMode: LoanMode;
  prepayments: MortgagePrepayment[];
  includeHistory: boolean;
  portfolio: PortfolioSimulation | null;
  resetCounter: number;
  onToggleHistory: (next: boolean) => void;
  onSavePrepayment: (item: MortgagePrepayment, isEdit: boolean) => void;
  onDeletePrepayment: (item: MortgagePrepayment) => void;
}

interface PrepayFormDraft {
  editingId: string | null;
  track: LoanTrackKind;
  date: string;
  amountWan: number | null;
  strategy: PrepaymentStrategy;
  source: PrepaymentSource;
}

/** 提前还款记录卡片（支持区分历史/计划、单草稿新增编辑、超额实扣分精度提示与删除原位撤销）。 */
function PrepaymentsCard({
  loanMode,
  prepayments,
  includeHistory,
  portfolio,
  resetCounter,
  onToggleHistory,
  onSavePrepayment,
  onDeletePrepayment,
}: PrepaymentsCardProps) {
  const visible = useFamilyAmountVisibility();
  const [formDraft, setFormDraft] = useState<PrepayFormDraft | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const closeForm = () => {
    setFormDraft(null);
    setErr(null);
  };

  // 重新读云端方案时立刻关闭正在编辑的子表单
  useEffect(() => {
    closeForm();
  }, [resetCounter]);

  // 切换单贷模式时，若正在编辑另一轨道记录则关闭表单，防止静默篡改归属
  useEffect(() => {
    if (!formDraft?.editingId) return;
    if (
      (loanMode === 'commercial' && formDraft.track !== 'commercial') ||
      (loanMode === 'provident' && formDraft.track !== 'provident')
    ) {
      closeForm();
    }
  }, [loanMode, formDraft]);

  const indexedVisibleList = prepayments
    .map((item, rawIndex) => ({ item, rawIndex }))
    .filter(
      ({ item }) =>
        loanMode === 'combo' ||
        (loanMode === 'commercial' && item.track === 'commercial') ||
        (loanMode === 'provident' && item.track === 'provident')
    )
    .sort((a, b) => b.item.date.localeCompare(a.item.date) || b.rawIndex - a.rawIndex);

  const openCreate = () => {
    setErr(null);
    setFormDraft({
      editingId: null,
      track: loanMode === 'provident' ? 'provident' : 'commercial',
      date: '',
      amountWan: null,
      strategy: 'reduce_payment',
      source: 'history',
    });
  };

  const openEdit = (item: MortgagePrepayment) => {
    setErr(null);
    setFormDraft({
      editingId: item.id,
      track: item.track,
      date: item.date,
      amountWan: item.amountWan,
      strategy: item.strategy,
      source: item.source,
    });
  };

  const handleSubmit = () => {
    if (!formDraft) return;
    if (
      formDraft.editingId &&
      !prepayments.some(p => p.id === formDraft.editingId)
    ) {
      setErr('该记录已被删除，请取消后重新添加');
      return;
    }
    const activeTrack: LoanTrackKind =
      loanMode === 'combo'
        ? formDraft.track
        : loanMode === 'provident'
          ? 'provident'
          : 'commercial';
    if (!isValidISODate(formDraft.date)) {
      setErr('请选择提前还款日期');
      return;
    }
    if (
      formDraft.amountWan === null ||
      !Number.isFinite(formDraft.amountWan) ||
      formDraft.amountWan <= 0 ||
      formDraft.amountWan > 5000
    ) {
      setErr('请输入 0–5,000 万元之间的提前还本金额');
      return;
    }
    onSavePrepayment(
      {
        id:
          formDraft.editingId ??
          `pp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        track: activeTrack,
        date: formDraft.date,
        amountWan: formDraft.amountWan,
        strategy: formDraft.strategy,
        source: formDraft.source,
      },
      Boolean(formDraft.editingId)
    );
    closeForm();
  };

  return (
    <Card
      size="small"
      className="family-finance-section-card"
      title={
        <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
          提前还款记录
          <HelpTooltip title="录入已发生或计划中的提前还款记录；可随时用右上角「计入历史」开关对比未提前还时的基准" />
        </span>
      }
      extra={
        <Space size={8}>
          <Checkbox
            checked={includeHistory}
            onChange={e => onToggleHistory(e.target.checked)}
          >
            <span className="text-xs text-slate-600">计入历史</span>
          </Checkbox>
          {!formDraft ? (
            <Button size="small" type="link" onClick={openCreate}>
              + 添加记录
            </Button>
          ) : null}
        </Space>
      }
    >
      {indexedVisibleList.length === 0 && !formDraft ? (
        <div className="py-2 text-xs text-slate-400">暂无提前还款记录</div>
      ) : (
        <div className="space-y-2">
          {indexedVisibleList.map(({ item, rawIndex }) => {
            const inactive = item.source === 'history' && !includeHistory;
            const sim =
              item.track === 'commercial'
                ? portfolio?.commSim
                : portfolio?.fundSim;
            const exec = !inactive
              ? sim?.prepayExecutionMap.get(item.id)
              : undefined;
            const requestedYuan = round2(item.amountWan * 10000);
            const overBalance =
              exec && Math.abs(exec.actualPrincipalYuan - requestedYuan) > 0.01;

            return (
              <div
                key={item.id}
                data-testid={`prepay-row-${item.source}`}
                className={`rounded-lg px-2.5 py-2 text-xs ${
                  inactive ? 'bg-slate-50/50 opacity-55' : 'bg-slate-50'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <Space size={4} wrap>
                      <Tag
                        color={item.source === 'planned' ? 'purple' : 'default'}
                        className="m-0"
                      >
                        {item.source === 'planned' ? '计划还款' : '历史已还'}
                      </Tag>
                      {loanMode === 'combo' ? (
                        <Tag
                          color={
                            item.track === 'commercial' ? 'geekblue' : 'green'
                          }
                          className="m-0"
                        >
                          {item.track === 'commercial' ? '商贷' : '公积金'}
                        </Tag>
                      ) : null}
                      <span className="font-mono text-slate-600">
                        {item.date}
                      </span>
                    </Space>
                    <div className="text-slate-700 tabular-nums">
                      <strong className="mr-1.5">
                        {formatCny(requestedYuan, { visible })}
                      </strong>
                      <span className="text-slate-500">
                        {item.strategy === 'shorten_term'
                          ? '缩短期限'
                          : '减少月供'}
                      </span>
                    </div>
                    {overBalance && exec ? (
                      <div className="text-[11px] text-amber-600">
                        {exec.skipped
                          ? `早于放款日未执行（实际抵扣 ${formatCny(0, { visible })}）`
                          : exec.actualPrincipalYuan <= 0.005
                            ? `该笔贷款在此前已结清（实际抵扣 ${formatCny(0, { visible })}）`
                            : `超出当日剩余本金，实际抵扣 ${formatCny(exec.actualPrincipalYuan, { visible })}`}
                      </div>
                    ) : null}
                  </div>
                  <Space size={2} className="shrink-0">
                    <Button
                      size="small"
                      type="text"
                      onClick={() => openEdit(item)}
                    >
                      编辑
                    </Button>
                    <Button
                      size="small"
                      type="text"
                      danger
                      onClick={() => {
                        if (formDraft?.editingId === item.id) closeForm();
                        onDeletePrepayment(item);
                      }}
                    >
                      删除
                    </Button>
                  </Space>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {formDraft ? (
        <div className="mt-3 space-y-2.5 rounded-lg border border-indigo-100 bg-indigo-50/30 p-3">
          <div className="text-xs font-semibold text-slate-700">
            {formDraft.editingId ? '编辑提前还款记录' : '添加提前还款记录'}
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {loanMode === 'combo' ? (
              <div>
                <MortgageFieldLabel label="所属贷款" required />
                <Select
                  size="small"
                  className="w-full"
                  value={formDraft.track}
                  onChange={v =>
                    setFormDraft({ ...formDraft, track: v as LoanTrackKind })
                  }
                  options={[
                    { label: '商业贷款', value: 'commercial' },
                    { label: '公积金贷款', value: 'provident' },
                  ]}
                />
              </div>
            ) : null}
            <div>
              <MortgageFieldLabel label="类型" required />
              <Select
                size="small"
                className="w-full"
                value={formDraft.source}
                onChange={v =>
                  setFormDraft({ ...formDraft, source: v as PrepaymentSource })
                }
                options={[
                  { label: '历史已还', value: 'history' },
                  { label: '计划还款', value: 'planned' },
                ]}
              />
            </div>
            <div>
              <MortgageFieldLabel label="还款日期" required />
              <DatePicker
                size="small"
                className="w-full"
                value={parseDayjsValue(formDraft.date)}
                onChange={d =>
                  setFormDraft({
                    ...formDraft,
                    date: d ? d.format('YYYY-MM-DD') : '',
                  })
                }
                format="YYYY-MM-DD"
                placeholder="选择日期"
              />
            </div>
            <div>
              <MortgageFieldLabel label="提前还本金" required />
              <MaskedAmountInput
                value={formDraft.amountWan}
                onChange={v => setFormDraft({ ...formDraft, amountWan: v })}
                min={0.000001}
                max={5000}
                step={1}
                suffix="万元"
                placeholder="例如 15"
                ariaLabel="提前还本金（万元）"
              />
            </div>
          </div>
          <div>
            <MortgageFieldLabel label="还后方式" required />
            <Segmented
              size="small"
              block
              value={formDraft.strategy}
              onChange={v =>
                setFormDraft({
                  ...formDraft,
                  strategy: v as PrepaymentStrategy,
                })
              }
              options={[
                { label: '减少月供', value: 'reduce_payment' },
                { label: '缩短期限', value: 'shorten_term' },
              ]}
            />
          </div>
          {err ? (
            <div className="mortgage-field-error" role="alert">
              {err}
            </div>
          ) : null}
          <Space size={8}>
            <Button size="small" type="primary" onClick={handleSubmit}>
              {formDraft.editingId ? '保存修改' : '确认添加'}
            </Button>
            <Button size="small" onClick={closeForm}>
              取消
            </Button>
          </Space>
        </div>
      ) : null}
    </Card>
  );
}

interface MortgageConfigPanelProps {
  draft: MortgagePlanDraft;
  validation: DraftValidationResult;
  portfolio: PortfolioSimulation | null;
  resetCounter: number;
  onChange: (next: MortgagePlanDraft) => void;
  onSavePrepayment: (item: MortgagePrepayment, isEdit: boolean) => void;
  onDeletePrepayment: (item: MortgagePrepayment) => void;
  liabilityItems?: FamilyLedgerItem[];
  autoMatchedIds?: { commercial: string | null; provident: string | null };
}

function occupiedBinding(
  draftValue: TrackDraft,
  autoMatchedId: string | null,
  label: string
): { id: string; label: string } | null {
  if (
    typeof draftValue.linkedLedgerItemId === 'string' &&
    draftValue.linkedLedgerItemId.trim() !== ''
  ) {
    return { id: draftValue.linkedLedgerItemId, label };
  }
  if (draftValue.linkedLedgerItemId === undefined && autoMatchedId) {
    return { id: autoMatchedId, label };
  }
  return null;
}

/** 左侧参数配置总栏：贷款模式切换 + 商贷/公积金卡片 + 调息记录 + 提前还款记录。 */
export function MortgageConfigPanel({
  draft,
  validation,
  portfolio,
  resetCounter,
  onChange,
  onSavePrepayment,
  onDeletePrepayment,
  liabilityItems = [],
  autoMatchedIds = { commercial: null, provident: null },
}: MortgageConfigPanelProps) {
  const commercialOccupied = occupiedBinding(
    draft.commercial,
    autoMatchedIds.commercial,
    '商贷'
  );
  const providentOccupied = occupiedBinding(
    draft.provident,
    autoMatchedIds.provident,
    '公积金'
  );
  return (
    <div className="space-y-4">
      <Card size="small" className="family-finance-section-card">
        <div className="mb-2 text-xs font-medium text-slate-500">贷款类型</div>
        <Segmented
          block
          data-testid="loan-mode-segmented"
          value={draft.loanMode}
          onChange={v => onChange({ ...draft, loanMode: v as LoanMode })}
          options={[
            { label: '组合贷', value: 'combo' },
            { label: '商业贷款', value: 'commercial' },
            { label: '公积金贷款', value: 'provident' },
          ]}
        />
      </Card>

      {validation.hasErrors ? (
        <Alert
          type="warning"
          showIcon
          message="请先完善标红的必填贷款参数，完成后将自动重算"
        />
      ) : null}

      {draft.loanMode !== 'provident' ? (
        <TrackConfigCard
          track="commercial"
          title="商业贷款"
          accentColor="#6366f1"
          currentRatePct={portfolio?.commSim?.currentRatePct}
          value={draft.commercial}
          errors={validation.commercial}
          onChange={commercial => onChange({ ...draft, commercial })}
          liabilityItems={liabilityItems}
          occupiedByOther={providentOccupied}
          autoMatchedId={autoMatchedIds.commercial}
        />
      ) : null}

      {draft.loanMode !== 'commercial' ? (
        <TrackConfigCard
          track="provident"
          title="公积金贷款"
          accentColor="#10b981"
          currentRatePct={portfolio?.fundSim?.currentRatePct}
          value={draft.provident}
          errors={validation.provident}
          onChange={provident => onChange({ ...draft, provident })}
          liabilityItems={liabilityItems}
          occupiedByOther={commercialOccupied}
          autoMatchedId={autoMatchedIds.provident}
        />
      ) : null}

      <RateChangesCard
        loanMode={draft.loanMode}
        rateChanges={draft.rateChanges}
        resetCounter={resetCounter}
        onChange={rateChanges => onChange({ ...draft, rateChanges })}
      />

      <PrepaymentsCard
        loanMode={draft.loanMode}
        prepayments={draft.prepayments}
        includeHistory={draft.includeHistoryPrepayments}
        portfolio={portfolio}
        resetCounter={resetCounter}
        onToggleHistory={includeHistoryPrepayments =>
          onChange({ ...draft, includeHistoryPrepayments })
        }
        onSavePrepayment={onSavePrepayment}
        onDeletePrepayment={onDeletePrepayment}
      />
    </div>
  );
}
