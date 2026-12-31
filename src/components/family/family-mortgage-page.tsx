'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, App, Badge, Button, Card, Skeleton, Space } from 'antd';
import type {
  FamilyMortgagePlanPayload,
  LoanTrackKind,
  MortgagePrepayment,
  PrepaymentStrategy,
} from '@/types/family-mortgage';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { FamilyFinanceRepository } from '@/lib/supabase/family-finance-repository';
import { describeError } from '@/lib/describe-error';
import { CONFIRM_Z_INDEX } from '@/lib/layer-z-index';
import { todayISO } from '@/lib/family-finance/mortgage-date';
import {
  createDefaultMortgagePlanPayload,
  getPortfolioSnapshot,
  MORTGAGE_SCHEMA_VERSION,
  runMortgagePortfolio,
} from '@/lib/family-finance/mortgage-engine';
import { FamilyAmountVisibilityProvider } from '@/components/family/family-amount-visibility';
import { FamilyAmountVisibilityButton } from '@/components/family/family-amount-visibility-toggle';
import { FamilyMotionStyles } from '@/components/family/family-motion';
import {
  MortgageConfigPanel,
  validateMortgageDraft,
  type MortgagePlanDraft,
} from './mortgage/mortgage-config-panel';
import { MortgageSummarySection } from './mortgage/mortgage-summary-section';
import { MortgageSimulatorPanel } from './mortgage/mortgage-simulator-panel';
import { MortgageSchedulePanel } from './mortgage/mortgage-schedule-panel';

/** 将正式方案对象转为可保留空输入的表单草稿。 */
function payloadToDraft(payload: FamilyMortgagePlanPayload): MortgagePlanDraft {
  return {
    name: payload.name,
    loanMode: payload.loanMode,
    commercial: { ...payload.commercialConfig },
    provident: { ...payload.providentConfig },
    rateChanges: payload.rateChanges.map(r => ({ ...r })),
    prepayments: payload.prepayments.map(p => ({ ...p })),
    includeHistoryPrepayments: payload.includeHistoryPrepayments,
  };
}

/** 将已通过校验的草稿转为正式保存/计算载荷；若存在非法字段返回 null。 */
function draftToValidPayload(
  draft: MortgagePlanDraft,
  hasErrors: boolean
): FamilyMortgagePlanPayload | null {
  if (hasErrors) return null;
  const fallback = createDefaultMortgagePlanPayload();
  const resolveTrack = (
    t: MortgagePlanDraft['commercial'],
    fb: FamilyMortgagePlanPayload['commercialConfig']
  ) => ({
    principalWan: t.principalWan ?? fb.principalWan,
    years: t.years ?? fb.years,
    ratePct: t.ratePct ?? fb.ratePct,
    method: t.method,
    firstPaymentDate: t.firstPaymentDate || fb.firstPaymentDate,
  });

  return {
    schemaVersion: MORTGAGE_SCHEMA_VERSION,
    name: draft.name.trim() || '默认房贷方案',
    loanMode: draft.loanMode,
    commercialConfig: resolveTrack(draft.commercial, fallback.commercialConfig),
    providentConfig: resolveTrack(draft.provident, fallback.providentConfig),
    rateChanges: draft.rateChanges,
    prepayments: draft.prepayments,
    includeHistoryPrepayments: draft.includeHistoryPrepayments,
  };
}

/**
 * 家庭财务 · 房贷计算器（组合贷增强版）主页面。
 * 独立于现有资产记账数据运行，单用户唯一主方案原子云端保存。
 */
export function FamilyMortgagePage() {
  const { message, modal, notification } = App.useApp();
  const repo = useMemo(
    () => new FamilyFinanceRepository(createBrowserSupabaseClient()),
    []
  );

  const [todayDate] = useState<string>(() => todayISO());
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [hasSavedPlan, setHasSavedPlan] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  /** 金额显隐偏好（重置示例时保持不变）。 */
  const [amountsVisible, setAmountsVisible] = useState(true);
  const [draft, setDraft] = useState<MortgagePlanDraft>(() =>
    payloadToDraft(createDefaultMortgagePlanPayload())
  );

  const loadCloudPlan = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const saved = await repo.getMortgagePlan();
      if (saved) {
        setDraft(payloadToDraft(saved));
        setHasSavedPlan(true);
        setDirty(false);
      } else {
        setHasSavedPlan(false);
        setDirty(false);
      }
    } catch (e) {
      setLoadError(describeError(e, '云端方案读取失败，已载入演示参数'));
    } finally {
      setLoading(false);
    }
  }, [repo]);

  useEffect(() => {
    void loadCloudPlan();
  }, [loadCloudPlan]);

  // 存在未保存修改时拦截浏览器刷新或关闭标签页
  useEffect(() => {
    if (!dirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [dirty]);

  const validation = useMemo(() => validateMortgageDraft(draft), [draft]);
  const validPayload = useMemo(
    () => draftToValidPayload(draft, validation.hasErrors),
    [draft, validation.hasErrors]
  );

  const portfolio = useMemo(
    () => (validPayload ? runMortgagePortfolio(validPayload, [], todayDate) : null),
    [validPayload, todayDate]
  );
  const snapshot = useMemo(
    () => (portfolio ? getPortfolioSnapshot(portfolio, todayDate) : null),
    [portfolio, todayDate]
  );

  const updateDraft = useCallback((next: MortgagePlanDraft) => {
    setDraft(next);
    setDirty(true);
  }, []);

  /** 新增或编辑提前还款记录。 */
  const handleSavePrepayment = useCallback(
    (item: MortgagePrepayment, isEdit: boolean) => {
      setDraft(prev => ({
        ...prev,
        prepayments: isEdit
          ? prev.prepayments.map(p => (p.id === item.id ? item : p))
          : [...prev.prepayments, item],
      }));
      setDirty(true);
      message.success(isEdit ? '已更新提前还款记录' : '已添加提前还款记录');
    },
    [message]
  );

  /** 删除提前还款记录，并提供 5 秒撤销通知。 */
  const handleDeletePrepayment = useCallback(
    (target: MortgagePrepayment) => {
      setDraft(prev => ({
        ...prev,
        prepayments: prev.prepayments.filter(p => p.id !== target.id),
      }));
      setDirty(true);
      const key = `undo-del-${target.id}`;
      notification.info({
        key,
        message: '已删除提前还款记录',
        description: `${target.date} · ${target.track === 'commercial' ? '商业贷款' : '公积金贷款'}`,
        duration: 5,
        btn: (
          <Button
            size="small"
            type="link"
            onClick={() => {
              setDraft(prev => ({
                ...prev,
                prepayments: prev.prepayments.some(p => p.id === target.id)
                  ? prev.prepayments
                  : [...prev.prepayments, target],
              }));
              notification.destroy(key);
            }}
          >
            撤销
          </Button>
        ),
      });
    },
    [notification]
  );

  /** 采用试算方案（仅追加 planned 记录，不改动「计入历史」开关，支持 5 秒撤销）。 */
  const handleAdopt = useCallback(
    (
      items: Array<{
        track: LoanTrackKind;
        date: string;
        amountWan: number;
        strategy: PrepaymentStrategy;
      }>,
      label: string
    ) => {
      if (items.length === 0) return;
      const now = Date.now();
      const created: MortgagePrepayment[] = items.map((item, idx) => ({
        id: `pp_plan_${now}_${idx}`,
        track: item.track,
        date: item.date,
        amountWan: item.amountWan,
        strategy: item.strategy,
        source: 'planned',
      }));
      const createdIds = new Set(created.map(c => c.id));
      setDraft(prev => ({
        ...prev,
        prepayments: [...prev.prepayments, ...created],
      }));
      setDirty(true);
      const key = `undo-adopt-${now}`;
      notification.success({
        key,
        message: `已采用「${label}」`,
        description: '已加入左侧计划试算记录并完成重算，点击保存可写入云端。',
        duration: 5,
        btn: (
          <Button
            size="small"
            type="link"
            onClick={() => {
              setDraft(prev => ({
                ...prev,
                prepayments: prev.prepayments.filter(p => !createdIds.has(p.id)),
              }));
              notification.destroy(key);
            }}
          >
            撤销
          </Button>
        ),
      });
    },
    [notification]
  );

  /** 重置示例草稿（不直接删除云端存档，保留金额显隐偏好）。 */
  const handleReset = useCallback(() => {
    const doReset = () => {
      setDraft(payloadToDraft(createDefaultMortgagePlanPayload()));
      setDirty(hasSavedPlan);
      message.info('已重置为示例参数（云端存档未删除）');
    };
    if (!dirty && !hasSavedPlan) {
      doReset();
      return;
    }
    void modal
      .confirm({
        title: '重置为默认示例参数？',
        content: hasSavedPlan
          ? '当前草稿将被替换为默认演示参数；云端已保存方案不会被删除，如需覆盖请再点击「保存方案」。'
          : '当前未保存的参数修改将会丢失并恢复为演示参数。',
        okText: '重置草稿',
        cancelText: '保留当前',
        okButtonProps: { danger: true },
        autoFocusButton: null,
        zIndex: CONFIRM_Z_INDEX,
        onOk: () => {
          doReset();
        },
      })
      .then(() => undefined, () => undefined);
  }, [dirty, hasSavedPlan, message, modal]);

  /** 原子保存到云端；失败时保留本地草稿与未保存状态。 */
  const handleSave = useCallback(async () => {
    if (savingRef.current) return;
    if (validation.hasErrors || !validPayload) {
      if (validation.firstErrorId) {
        const el = document.getElementById(validation.firstErrorId);
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el?.focus();
      }
      message.warning('请先修正标红的必填贷款参数');
      return;
    }
    savingRef.current = true;
    setSaving(true);
    try {
      const saved = await repo.upsertMortgagePlan(validPayload);
      setDraft(payloadToDraft(saved));
      setHasSavedPlan(true);
      setDirty(false);
      message.success('房贷方案已保存到云端');
    } catch (e) {
      message.error(describeError(e, '保存失败，本地草稿已保留，请重试'));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [repo, validation, validPayload, message]);

  return (
    <FamilyAmountVisibilityProvider value={amountsVisible}>
      <div className="family-finance-page family-mortgage-page">
        <FamilyMotionStyles />

        <header className="family-finance-header">
          <div>
            <div className="family-finance-eyebrow">家庭负债</div>
            <div className="family-finance-header__title-row">
              <h1>房贷计算器</h1>
              <FamilyAmountVisibilityButton
                onToggle={() => setAmountsVisible(v => !v)}
              />
            </div>
            <p>
              支持组合贷双轨按天分段计息、提前还款对比，以及按目标月供或还清年月反推还本金。
            </p>
          </div>

          <Space wrap className="family-finance-header__actions" align="center">
            {dirty ? (
              <Badge
                status="warning"
                text={
                  <span
                    data-testid="mortgage-unsaved-badge"
                    className="text-xs font-medium text-amber-600"
                  >
                    未保存
                  </span>
                }
              />
            ) : null}
            <Button
              data-testid="mortgage-reset-btn"
              className="family-finance-secondary-action family-finance-action--secondary"
              onClick={handleReset}
            >
              重置示例
            </Button>
            <Button
              type="primary"
              data-testid="mortgage-save-btn"
              loading={saving}
              disabled={validation.hasErrors}
              className="family-finance-primary-action family-finance-action--primary"
              onClick={() => {
                void handleSave();
              }}
            >
              保存方案
            </Button>
          </Space>
        </header>

        {loadError ? (
          <Alert
            type="warning"
            showIcon
            className="mb-4"
            message={loadError}
            action={
              <Button
                size="small"
                onClick={() => {
                  void loadCloudPlan();
                }}
              >
                重试读取
              </Button>
            }
          />
        ) : null}

        {loading ? (
          <Card className="family-finance-section-card">
            <Skeleton active paragraph={{ rows: 8 }} />
          </Card>
        ) : (
          <div className="mortgage-workspace-grid">
            <MortgageConfigPanel
              draft={draft}
              validation={validation}
              portfolio={portfolio}
              onChange={updateDraft}
              onSavePrepayment={handleSavePrepayment}
              onDeletePrepayment={handleDeletePrepayment}
            />

            <div className="min-w-0 space-y-5">
              {validPayload && portfolio && snapshot ? (
                <>
                  <MortgageSummarySection
                    loanMode={validPayload.loanMode}
                    portfolio={portfolio}
                    snapshot={snapshot}
                    todayDate={todayDate}
                  />
                  <MortgageSimulatorPanel
                    plan={validPayload}
                    basePortfolio={portfolio}
                    baseSnapshot={snapshot}
                    todayDate={todayDate}
                    onAdopt={handleAdopt}
                  />
                  <MortgageSchedulePanel
                    loanMode={validPayload.loanMode}
                    portfolio={portfolio}
                    todayDate={todayDate}
                  />
                </>
              ) : (
                <Card className="family-finance-section-card">
                  <Alert
                    type="error"
                    showIcon
                    message="左侧存在未填写或非法的必填贷款参数"
                    description="请先完善标红字段（金额、年限、利率与首次扣款日），填写合法后右侧总览、试算与逐期明细将立即恢复计算。"
                  />
                </Card>
              )}
            </div>
          </div>
        )}
      </div>
    </FamilyAmountVisibilityProvider>
  );
}
