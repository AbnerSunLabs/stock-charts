'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Alert, App, Badge, Button, Card, Skeleton, Space } from 'antd';
import type {
  FamilyMortgagePlanPayload,
  LoanTrackKind,
  MortgagePrepayment,
  PrepaymentStrategy,
} from '@/types/family-mortgage';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { FamilyFinanceRepository } from '@/lib/supabase/family-finance-repository';
import {
  CorruptMortgagePlanError,
  MortgagePlanConflictError,
} from '@/lib/supabase/family-finance/mortgage';
import { describeError } from '@/lib/describe-error';
import { CONFIRM_Z_INDEX } from '@/lib/layer-z-index';
import { useConfirmDiscard } from '@/hooks/use-confirm-discard';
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

type CloudStatus = 'loading' | 'ready' | 'error' | 'corrupt';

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
 * 独立于现有资产记账数据运行，具备云端状态门禁、草稿版本防覆盖、跨标签页冲突检测与站内离开保护。
 */
export function FamilyMortgagePage() {
  const { message, modal, notification } = App.useApp();
  const router = useRouter();
  const requestConfirmDiscard = useConfirmDiscard();
  const repo = useMemo(
    () => new FamilyFinanceRepository(createBrowserSupabaseClient()),
    []
  );

  const [todayDate] = useState<string>(() => todayISO());
  const [cloudStatus, setCloudStatus] = useState<CloudStatus>('loading');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [conflictError, setConflictError] = useState<string | null>(null);
  const [hasSavedPlan, setHasSavedPlan] = useState(false);
  /** 上次读取/保存确认的云端 updated_at；null 表示云端确认尚无存档。 */
  const [cloudUpdatedAt, setCloudUpdatedAt] = useState<string | null>(null);
  const loadedUserIdRef = useRef<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [resetCounter, setResetCounter] = useState(0);
  /** 金额显隐偏好（重置示例时保持不变）。 */
  const [amountsVisible, setAmountsVisible] = useState(true);
  const [draft, setDraft] = useState<MortgagePlanDraft>(() =>
    payloadToDraft(createDefaultMortgagePlanPayload())
  );

  const savingRef = useRef(false);
  /** 单调递增草稿版本号，防止保存请求返回时吞掉请求期间的新修改。 */
  const draftVersionRef = useRef(0);
  /** 单调递增读取序号，丢弃乱序晚到的旧读取响应。 */
  const loadSeqRef = useRef(0);
  /** 记录最近一次合法推演载荷，左侧临时清空待重填时不卸载右侧试算器。 */
  const lastValidPayloadRef = useRef<FamilyMortgagePlanPayload>(
    createDefaultMortgagePlanPayload()
  );
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;

  const markDraftMutated = useCallback(
    (updater: (prev: MortgagePlanDraft) => MortgagePlanDraft) => {
      draftVersionRef.current += 1;
      setDraft(updater);
      setDirty(true);
      setConflictError(null);
    },
    []
  );

  const executeCloudLoad = useCallback(
    async (options?: { forceReplaceLocal?: boolean }) => {
      const seq = ++loadSeqRef.current;
      const versionBeforeLoad = draftVersionRef.current;
      setCloudStatus('loading');
      setLoadError(null);
      setConflictError(null);
      try {
        const saved = await repo.getMortgagePlan();
        if (seq !== loadSeqRef.current) return;
        const editedDuringLoad = draftVersionRef.current !== versionBeforeLoad;
        if (saved) {
          loadedUserIdRef.current = saved.userId || null;
          setHasSavedPlan(true);
          setCloudUpdatedAt(saved.updatedAt || null);
          if (options?.forceReplaceLocal || !editedDuringLoad) {
            draftVersionRef.current += 1;
            setDraft(payloadToDraft(saved));
            setDirty(false);
            setResetCounter(c => c + 1);
          }
        } else {
          setHasSavedPlan(false);
          setCloudUpdatedAt(null);
          // 云端为空时仅在未发生本地编辑时清零 dirty，绝不覆盖用户刚填的草稿
          if (!dirtyRef.current && !editedDuringLoad) {
            setDirty(false);
          }
        }
        setCloudStatus('ready');
      } catch (e) {
        if (seq !== loadSeqRef.current) return;
        if (e instanceof CorruptMortgagePlanError) {
          setCloudStatus('corrupt');
          setLoadError(e.message);
        } else {
          setCloudStatus('error');
          setLoadError(
            describeError(
              e,
              '云端方案读取失败；为保护可能存在的云端存档，保存功能已暂锁，请重试读取。'
            )
          );
        }
      }
    },
    [repo]
  );

  useEffect(() => {
    void executeCloudLoad();
  }, [executeCloudLoad]);

  /** 点击「重试读取」或「读取最新方案」：若有未保存编辑先确认，防止静默覆盖草稿。 */
  const handleReloadWithGuard = useCallback(() => {
    if (!dirtyRef.current) {
      void executeCloudLoad({ forceReplaceLocal: true });
      return;
    }
    void modal
      .confirm({
        title: '重新读取云端方案？',
        content: '如果云端已有存档，将覆盖你当前的未保存修改；如果云端尚无存档，将保留当前草稿并解锁保存。',
        okText: '继续读取',
        cancelText: '留在本页',
        okButtonProps: { danger: true },
        autoFocusButton: null,
        zIndex: CONFIRM_Z_INDEX,
        onOk: () => {
          void executeCloudLoad({ forceReplaceLocal: true });
        },
      })
      .then(() => undefined, () => undefined);
  }, [executeCloudLoad, modal]);

  // 存在未保存修改时拦截刷新/关闭标签页、站内链接跳转及浏览器返回
  useEffect(() => {
    if (!dirty) return;

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };

    const handleDocumentClick = (e: MouseEvent) => {
      if (
        e.defaultPrevented ||
        e.button !== 0 ||
        e.metaKey ||
        e.ctrlKey ||
        e.shiftKey ||
        e.altKey
      ) {
        return;
      }
      const target = e.target as HTMLElement | null;
      const anchor = target?.closest('a[href]') as HTMLAnchorElement | null;
      if (!anchor || anchor.target === '_blank' || anchor.hasAttribute('download')) {
        return;
      }
      const href = anchor.getAttribute('href');
      if (!href || href.startsWith('#') || href.startsWith('mailto:')) return;
      const dest = new URL(anchor.href, window.location.href);
      if (dest.origin !== window.location.origin) return;
      if (
        dest.pathname === window.location.pathname &&
        dest.search === window.location.search
      ) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      requestConfirmDiscard({
        isDirty: () => dirtyRef.current,
        onDiscard: () => {
          dirtyRef.current = false;
          setDirty(false);
          router.push(`${dest.pathname}${dest.search}${dest.hash}`);
        },
      });
    };

    // 为浏览器返回按钮插入同页哨兵，拦截未保存离开
    window.history.pushState({ mortgageDirtyGuard: true }, '', window.location.href);
    const handlePopState = () => {
      if (!dirtyRef.current) return;
      window.history.pushState(
        { mortgageDirtyGuard: true },
        '',
        window.location.href
      );
      requestConfirmDiscard({
        isDirty: () => dirtyRef.current,
        onDiscard: () => {
          dirtyRef.current = false;
          setDirty(false);
          window.history.go(-2);
        },
      });
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    document.addEventListener('click', handleDocumentClick, true);
    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      document.removeEventListener('click', handleDocumentClick, true);
      window.removeEventListener('popstate', handlePopState);
    };
  }, [dirty, requestConfirmDiscard, router]);

  const validation = useMemo(() => validateMortgageDraft(draft), [draft]);
  const validPayload = useMemo(
    () => draftToValidPayload(draft, validation.hasErrors),
    [draft, validation.hasErrors]
  );

  if (validPayload) {
    lastValidPayloadRef.current = validPayload;
  }
  const activePayload = validPayload ?? lastValidPayloadRef.current;

  const portfolio = useMemo(
    () => runMortgagePortfolio(activePayload, [], todayDate),
    [activePayload, todayDate]
  );
  const snapshot = useMemo(
    () => getPortfolioSnapshot(portfolio, todayDate),
    [portfolio, todayDate]
  );

  const updateDraft = useCallback(
    (next: MortgagePlanDraft) => {
      markDraftMutated(() => next);
    },
    [markDraftMutated]
  );

  /** 新增或编辑提前还款记录。 */
  const handleSavePrepayment = useCallback(
    (item: MortgagePrepayment, isEdit: boolean) => {
      markDraftMutated(prev => ({
        ...prev,
        prepayments: isEdit
          ? prev.prepayments.map(p => (p.id === item.id ? item : p))
          : [...prev.prepayments, item],
      }));
      message.success(isEdit ? '已更新提前还款记录' : '已添加提前还款记录');
    },
    [markDraftMutated, message]
  );

  /** 删除提前还款记录，提供 5 秒原位撤销（恢复原始顺序并同步标记未保存）。 */
  const handleDeletePrepayment = useCallback(
    (target: MortgagePrepayment, originalIndex: number) => {
      markDraftMutated(prev => ({
        ...prev,
        prepayments: prev.prepayments.filter(p => p.id !== target.id),
      }));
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
              markDraftMutated(prev => {
                if (prev.prepayments.some(p => p.id === target.id)) return prev;
                const next = [...prev.prepayments];
                next.splice(Math.min(originalIndex, next.length), 0, target);
                return { ...prev, prepayments: next };
              });
              notification.destroy(key);
            }}
          >
            撤销
          </Button>
        ),
      });
    },
    [markDraftMutated, notification]
  );

  /** 采用试算方案（仅追加 planned 记录，不改动「计入历史」开关，5 秒撤销同样标未保存）。 */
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
      markDraftMutated(prev => ({
        ...prev,
        prepayments: [...prev.prepayments, ...created],
      }));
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
              markDraftMutated(prev => ({
                ...prev,
                prepayments: prev.prepayments.filter(
                  p => !createdIds.has(p.id)
                ),
              }));
              notification.destroy(key);
            }}
          >
            撤销
          </Button>
        ),
      });
    },
    [markDraftMutated, notification]
  );

  /** 重置示例草稿（不直接删除云端存档，关闭子表单，保留金额显隐偏好）。 */
  const handleReset = useCallback(() => {
    const doReset = () => {
      draftVersionRef.current += 1;
      setDraft(payloadToDraft(createDefaultMortgagePlanPayload()));
      setDirty(hasSavedPlan);
      setConflictError(null);
      setResetCounter(c => c + 1);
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

  /** 原子保存到云端：受云端读取就绪门禁、草稿版本校验与跨标签页乐观并发保护。 */
  const handleSave = useCallback(async () => {
    if (savingRef.current) return;
    if (cloudStatus !== 'ready') {
      message.warning('云端存档状态尚未确认，请先重试读取后再保存');
      return;
    }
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
    setConflictError(null);
    const submittedVersion = draftVersionRef.current;
    try {
      const saved = await repo.upsertMortgagePlan(validPayload, {
        expectedUpdatedAt: hasSavedPlan ? cloudUpdatedAt : null,
        expectedUserId: loadedUserIdRef.current,
      });
      loadedUserIdRef.current = saved.userId || loadedUserIdRef.current;
      setHasSavedPlan(true);
      setCloudUpdatedAt(saved.updatedAt || null);
      // 仅当保存期间未发生新修改时才清空未保存状态与同步草稿，绝不吞掉请求期间的新编辑
      if (draftVersionRef.current === submittedVersion) {
        setDraft(payloadToDraft(saved));
        setDirty(false);
        message.success('房贷方案已保存到云端');
      } else {
        setDirty(true);
        message.info('刚才的版本已保存到云端，保存期间你有新修改尚未保存');
      }
    } catch (e) {
      if (e instanceof MortgagePlanConflictError) {
        setConflictError(e.message);
        message.error(e.message);
      } else {
        message.error(describeError(e, '保存失败，本地草稿已保留，请重试'));
      }
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [
    cloudStatus,
    cloudUpdatedAt,
    hasSavedPlan,
    repo,
    validation,
    validPayload,
    message,
  ]);

  const saveDisabled = validation.hasErrors || cloudStatus !== 'ready';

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
              disabled={saveDisabled}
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
            type={cloudStatus === 'corrupt' ? 'error' : 'warning'}
            showIcon
            className="mb-4"
            data-testid="mortgage-load-alert"
            message={
              cloudStatus === 'corrupt'
                ? '云端房贷方案存在异常或版本不兼容，已锁定保存以保护原存档'
                : loadError
            }
            description={cloudStatus === 'corrupt' ? loadError : undefined}
            action={
              <Button size="small" onClick={handleReloadWithGuard}>
                重试读取
              </Button>
            }
          />
        ) : null}

        {conflictError ? (
          <Alert
            type="error"
            showIcon
            className="mb-4"
            data-testid="mortgage-conflict-alert"
            message={conflictError}
            action={
              <Button size="small" onClick={handleReloadWithGuard}>
                读取最新云端方案
              </Button>
            }
          />
        ) : null}

        {cloudStatus === 'loading' ? (
          <Card className="family-finance-section-card">
            <Skeleton active paragraph={{ rows: 8 }} />
          </Card>
        ) : (
          <div className="mortgage-workspace-grid">
            <MortgageConfigPanel
              draft={draft}
              validation={validation}
              portfolio={validPayload ? portfolio : null}
              resetCounter={resetCounter}
              onChange={updateDraft}
              onSavePrepayment={handleSavePrepayment}
              onDeletePrepayment={handleDeletePrepayment}
            />

            <div className="min-w-0 space-y-5">
              {!validPayload ? (
                <Card className="family-finance-section-card">
                  <Alert
                    type="error"
                    showIcon
                    message="左侧存在未填写或非法的必填贷款参数"
                    description="请先完善标红字段（金额、年限、利率与首次扣款日），填写合法后右侧总览、试算与逐期明细将立即恢复计算。"
                  />
                </Card>
              ) : null}

              {/* 左侧临时校验失败时仅隐藏而非卸载右侧试算器，避免重填本金时丢失已填试算条件 */}
              <div className={validPayload ? 'space-y-5' : 'hidden'}>
                <MortgageSummarySection
                  loanMode={activePayload.loanMode}
                  portfolio={portfolio}
                  snapshot={snapshot}
                  todayDate={todayDate}
                />
                <MortgageSimulatorPanel
                  plan={activePayload}
                  basePortfolio={portfolio}
                  baseSnapshot={snapshot}
                  todayDate={todayDate}
                  onAdopt={handleAdopt}
                />
                <MortgageSchedulePanel
                  loanMode={activePayload.loanMode}
                  portfolio={portfolio}
                  todayDate={todayDate}
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </FamilyAmountVisibilityProvider>
  );
}
