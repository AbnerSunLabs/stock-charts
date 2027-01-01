'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Alert, App, Badge, Button, Card, Skeleton, Space } from 'antd';
import type { FamilyLedgerItem } from '@/types/family-finance';
import type {
  AppliedMortgageSimulation,
  FamilyMortgagePlanPayload,
  MortgagePrepayment,
  MortgageTrackConfig,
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
import { isValidISODate } from '@/lib/family-finance/mortgage-date';
import { useLocalToday } from '@/hooks/use-local-today';
import {
  createDefaultMortgagePlanPayload,
  getPortfolioSnapshot,
  MORTGAGE_SCHEMA_VERSION,
  runMortgagePortfolio,
} from '@/lib/family-finance/mortgage-engine';
import { resolveMortgageLedgerBindings } from '@/lib/family-finance/mortgage-ledger-sync';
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

/** 保证非激活轨道在落库前同样具备合法配置，确保读写校验完全对称。 */
function sanitizeTrackForStorage(
  t: MortgagePlanDraft['commercial'],
  fb: FamilyMortgagePlanPayload['commercialConfig']
): FamilyMortgagePlanPayload['commercialConfig'] {
  const principalWan =
    t.principalWan !== null &&
    Number.isFinite(t.principalWan) &&
    t.principalWan >= 0 &&
    t.principalWan <= 5000
      ? t.principalWan
      : fb.principalWan;
  const years =
    t.years !== null && Number.isInteger(t.years) && t.years >= 1 && t.years <= 30
      ? t.years
      : fb.years;
  const ratePct =
    t.ratePct !== null &&
    Number.isFinite(t.ratePct) &&
    t.ratePct >= 0.1 &&
    t.ratePct <= 15
      ? t.ratePct
      : fb.ratePct;
  const firstPaymentDate = isValidISODate(t.firstPaymentDate)
    ? t.firstPaymentDate
    : fb.firstPaymentDate;
  const next: MortgageTrackConfig = {
    principalWan,
    years,
    ratePct,
    method: t.method === 'equal_principal' ? 'equal_principal' : 'equal_payment',
    firstPaymentDate,
  };
  if (t.linkedLedgerItemId !== undefined) {
    next.linkedLedgerItemId = t.linkedLedgerItemId;
  }
  return next;
}

/** 老存档自动匹配在保存时固化为显式绑定 ID。 */
function solidifyAutoMatchedTrack(
  cfg: MortgageTrackConfig,
  bindingId: string | null,
  isAutoMatched: boolean
): MortgageTrackConfig {
  if (cfg.linkedLedgerItemId !== undefined) return cfg;
  if (!isAutoMatched || !bindingId) return cfg;
  return { ...cfg, linkedLedgerItemId: bindingId };
}

/** 将已通过校验的草稿转为正式保存/计算载荷；若激活轨道存在非法字段返回 null。 */
function draftToValidPayload(
  draft: MortgagePlanDraft,
  hasErrors: boolean
): FamilyMortgagePlanPayload | null {
  if (hasErrors) return null;
  const fallback = createDefaultMortgagePlanPayload();
  return {
    schemaVersion: MORTGAGE_SCHEMA_VERSION,
    name: draft.name.trim() || '默认房贷方案',
    loanMode: draft.loanMode,
    commercialConfig: sanitizeTrackForStorage(
      draft.commercial,
      fallback.commercialConfig
    ),
    providentConfig: sanitizeTrackForStorage(
      draft.provident,
      fallback.providentConfig
    ),
    rateChanges: draft.rateChanges,
    prepayments: draft.prepayments,
    includeHistoryPrepayments: draft.includeHistoryPrepayments,
  };
}

/**
 * 家庭财务 · 房贷计算器（组合贷增强版）主页面。
 * 独立于现有资产记账数据运行，具备首存账号强绑定、草稿代际与版本号保护、跨标签页冲突检测及无累积站内/回退保护。
 */
export function FamilyMortgagePage() {
  const { message, modal, notification } = App.useApp();
  const router = useRouter();
  const requestConfirmDiscard = useConfirmDiscard();
  const repo = useMemo(
    () => new FamilyFinanceRepository(createBrowserSupabaseClient()),
    []
  );

  const todayDate = useLocalToday();
  const [cloudStatus, setCloudStatus] = useState<CloudStatus>('loading');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [conflictError, setConflictError] = useState<string | null>(null);
  const [hasSavedPlan, setHasSavedPlan] = useState(false);
  /** 上次读取/保存确认的云端 updated_at；null 表示云端确认尚无存档。 */
  const [cloudUpdatedAt, setCloudUpdatedAt] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [resetCounter, setResetCounter] = useState(0);
  const [appliedSimulation, setAppliedSimulation] =
    useState<AppliedMortgageSimulation | null>(null);
  /** 金额显隐偏好。 */
  const [amountsVisible, setAmountsVisible] = useState(true);
  const [draft, setDraft] = useState<MortgagePlanDraft>(() =>
    payloadToDraft(createDefaultMortgagePlanPayload())
  );
  const [ledgerItems, setLedgerItems] = useState<FamilyLedgerItem[]>([]);

  /** 读取阶段绑定的已认证账号 ID（即使首次查空也会立即绑定，杜绝首存跨账号污染）。 */
  const loadedUserIdRef = useRef<string | null>(null);
  const savingRef = useRef(false);
  /** 单调递增草稿版本号，防止保存请求返回时吞掉请求期间的新修改。 */
  const draftVersionRef = useRef(0);
  /** 单调递增草稿代际号（重读云端时递增），彻底失效旧撤销通知。 */
  const draftEpochRef = useRef(0);
  /** 单调递增读取序号，丢弃乱序晚到的旧读取响应。 */
  const loadSeqRef = useRef(0);
  /** 提前还款记录不可变顺序秩（删除后不丢失），保证多次删除任意顺序撤销均严格恢复原始同日顺序。 */
  const prepayRankMapRef = useRef<Map<string, number>>(new Map());
  const nextPrepayRankRef = useRef(0);
  /** 浏览器返回单哨兵状态标记，杜绝保存-再编辑导致历史项叠加。 */
  const historyGuardPushedRef = useRef(false);
  const ignoringPopStateRef = useRef(false);
  const backConfirmOpenRef = useRef(false);
  /** 记录最近一次合法推演载荷，左侧临时清空待重填时不卸载右侧试算器。 */
  const lastValidPayloadRef = useRef<FamilyMortgagePlanPayload>(
    createDefaultMortgagePlanPayload()
  );
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;

  /** 为一组提前还款记录初始化或补全顺序秩。 */
  const registerPrepayRanks = useCallback(
    (items: readonly MortgagePrepayment[], resetMap = false) => {
      if (resetMap) {
        prepayRankMapRef.current.clear();
        nextPrepayRankRef.current = 0;
      }
      for (const item of items) {
        if (!prepayRankMapRef.current.has(item.id)) {
          prepayRankMapRef.current.set(item.id, nextPrepayRankRef.current++);
        }
      }
    },
    []
  );

  // 初始化默认演示记录的顺序秩
  useEffect(() => {
    registerPrepayRanks(draft.prepayments, false);
  }, [draft.prepayments, registerPrepayRanks]);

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
      if (savingRef.current) return;
      const seq = ++loadSeqRef.current;
      const versionBeforeLoad = draftVersionRef.current;
      setCloudStatus('loading');
      setLoadError(null);
      setConflictError(null);
      try {
        const { userId, plan: saved } = await repo.getMortgagePlanSession();
        if (seq !== loadSeqRef.current) return;
        // 无论云端是否已有存档，都立刻绑定本次读取的已认证账号 ID
        loadedUserIdRef.current = userId;
        const editedDuringLoad = draftVersionRef.current !== versionBeforeLoad;
        if (saved) {
          setHasSavedPlan(true);
          setCloudUpdatedAt(saved.updatedAt || null);
          if (options?.forceReplaceLocal || !editedDuringLoad) {
            draftVersionRef.current += 1;
            draftEpochRef.current += 1;
            notification.destroy();
            registerPrepayRanks(saved.prepayments, true);
            setDraft(payloadToDraft(saved));
            setDirty(false);
            setAppliedSimulation(null);
            setResetCounter(c => c + 1);
          }
        } else {
          setHasSavedPlan(false);
          setCloudUpdatedAt(null);
          if (!dirtyRef.current && !editedDuringLoad) {
            setDirty(false);
          }
        }
        setCloudStatus('ready');
      } catch (e) {
        if (seq !== loadSeqRef.current) return;
        loadedUserIdRef.current = null;
        if (e instanceof CorruptMortgagePlanError) {
          setCloudStatus('corrupt');
          setLoadError(e.message);
        } else {
          setCloudStatus('error');
          setLoadError(
            describeError(
              e,
              '房贷方案加载失败；为避免覆盖原有数据，已暂时禁用保存，请重新加载'
            )
          );
        }
      }
    },
    [notification, registerPrepayRanks, repo]
  );

  useEffect(() => {
    void executeCloudLoad();
  }, [executeCloudLoad]);

  useEffect(() => {
    void repo
      .listLedgerItems()
      .then(setLedgerItems)
      .catch(() => setLedgerItems([]));
  }, [repo]);

  /** 点击「重试读取」或「读取最新方案」：若有未保存编辑先确认，防止静默覆盖草稿。 */
  const handleReloadWithGuard = useCallback(() => {
    if (savingRef.current) return;
    if (!dirtyRef.current) {
      void executeCloudLoad({ forceReplaceLocal: true });
      return;
    }
    void modal
      .confirm({
        title: '重新加载房贷方案？',
        content:
          '若账号下已有已保存的方案，将覆盖当前未保存的修改；若尚无方案，将保留当前内容并恢复保存。',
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

  /** 推入单条同页哨兵历史项（展开保留 Next.js 原有 history.state，绝不重复叠加）。 */
  const pushDirtySentinel = useCallback(() => {
    if (historyGuardPushedRef.current) return;
    const prevState =
      window.history.state && typeof window.history.state === 'object'
        ? (window.history.state as Record<string, unknown>)
        : {};
    window.history.pushState(
      { ...prevState, __mortgageDirtyGuard: true },
      '',
      window.location.href
    );
    historyGuardPushedRef.current = true;
  }, []);

  /** 当未保存状态被清空（保存/重读云端）时静默弹出单条哨兵，保持浏览器回退栈干净。 */
  const releaseDirtySentinel = useCallback(() => {
    if (!historyGuardPushedRef.current) return;
    historyGuardPushedRef.current = false;
    ignoringPopStateRef.current = true;
    window.history.back();
  }, []);

  /** 永久监听 popstate，配合单哨兵机制保证保存-再编辑后浏览器返回始终一步到位离开。 */
  useEffect(() => {
    const handlePopState = () => {
      if (ignoringPopStateRef.current) {
        ignoringPopStateRef.current = false;
        return;
      }
      if (!dirtyRef.current || backConfirmOpenRef.current) return;
      // 浏览器刚刚弹出了哨兵项；先复位标记，按用户选择决定重推哨兵还是再退 1 步真正离开
      historyGuardPushedRef.current = false;
      backConfirmOpenRef.current = true;
      void modal
        .confirm({
          title: '放弃未保存的修改？',
          content: '已填写的内容会丢失。',
          okText: '放弃修改',
          cancelText: '继续编辑',
          okButtonProps: { danger: true },
          autoFocusButton: null,
          zIndex: CONFIRM_Z_INDEX,
          onOk: () => {
            backConfirmOpenRef.current = false;
            dirtyRef.current = false;
            setDirty(false);
            window.history.back();
          },
          onCancel: () => {
            backConfirmOpenRef.current = false;
            pushDirtySentinel();
          },
        })
        .then(() => undefined, () => undefined);
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [modal, pushDirtySentinel]);

  // 存在未保存修改时维护单条返回哨兵，并拦截刷新/关闭标签页与站内链接跳转
  useEffect(() => {
    if (!dirty) {
      releaseDirtySentinel();
      return;
    }

    pushDirtySentinel();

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
          historyGuardPushedRef.current = false;
          setDirty(false);
          router.push(`${dest.pathname}${dest.search}${dest.hash}`);
        },
      });
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    document.addEventListener('click', handleDocumentClick, true);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      document.removeEventListener('click', handleDocumentClick, true);
    };
  }, [dirty, pushDirtySentinel, releaseDirtySentinel, requestConfirmDiscard, router]);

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
  const liabilityItems = useMemo(
    () => ledgerItems.filter(item => item.side === 'liability'),
    [ledgerItems]
  );
  const ledgerSync = useMemo(
    () => resolveMortgageLedgerBindings(ledgerItems, activePayload, todayDate),
    [ledgerItems, activePayload, todayDate]
  );
  const autoMatchedIds = useMemo(
    () => ({
      commercial: ledgerSync.commercialBinding?.isAutoMatched
        ? ledgerSync.commercialBinding.ledgerItemId
        : null,
      provident: ledgerSync.providentBinding?.isAutoMatched
        ? ledgerSync.providentBinding.ledgerItemId
        : null,
    }),
    [ledgerSync]
  );

  const effectiveAppliedSimulation = snapshot.isPaidOff
    ? null
    : appliedSimulation;

  const schedulePortfolio = useMemo(() => {
    if (!effectiveAppliedSimulation) return portfolio;
    const extras: MortgagePrepayment[] = [];
    if (effectiveAppliedSimulation.commYuan > 0.005) {
      extras.push({
        id: '__sim_schedule_c',
        track: 'commercial',
        date: effectiveAppliedSimulation.date,
        amountWan: effectiveAppliedSimulation.commYuan / 10000,
        strategy: effectiveAppliedSimulation.strategy,
        source: 'planned',
      });
    }
    if (effectiveAppliedSimulation.fundYuan > 0.005) {
      extras.push({
        id: '__sim_schedule_f',
        track: 'provident',
        date: effectiveAppliedSimulation.date,
        amountWan: effectiveAppliedSimulation.fundYuan / 10000,
        strategy: effectiveAppliedSimulation.strategy,
        source: 'planned',
      });
    }
    if (extras.length === 0) return portfolio;
    return runMortgagePortfolio(activePayload, extras, todayDate);
  }, [effectiveAppliedSimulation, portfolio, activePayload, todayDate]);

  const handleApplySimulation = useCallback(
    (next: AppliedMortgageSimulation) => {
      setAppliedSimulation(prev => {
        if (
          prev &&
          prev.sourceTab === next.sourceTab &&
          prev.date === next.date &&
          prev.strategy === next.strategy &&
          prev.commYuan === next.commYuan &&
          prev.fundYuan === next.fundYuan
        ) {
          return prev;
        }
        return next;
      });
    },
    []
  );

  const handleClearSimulation = useCallback(() => {
    setAppliedSimulation(prev => (prev === null ? prev : null));
  }, []);

  const handleChangeSimulationStrategy = useCallback(
    (strategy: PrepaymentStrategy) => {
      setAppliedSimulation(prev =>
        prev && prev.strategy !== strategy ? { ...prev, strategy } : prev
      );
    },
    []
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
      if (!isEdit) registerPrepayRanks([item], false);
      markDraftMutated(prev => ({
        ...prev,
        prepayments: isEdit
          ? prev.prepayments.map(p => (p.id === item.id ? item : p))
          : [...prev.prepayments, item],
      }));
      message.success(isEdit ? '已更新提前还款记录' : '已添加提前还款记录');
    },
    [markDraftMutated, message, registerPrepayRanks]
  );

  /** 删除提前还款记录，提供 5 秒绑定代际且严格恢复相对原始顺序的撤销通知。 */
  const handleDeletePrepayment = useCallback(
    (target: MortgagePrepayment) => {
      const capturedEpoch = draftEpochRef.current;
      const targetRank =
        prepayRankMapRef.current.get(target.id) ?? nextPrepayRankRef.current++;
      prepayRankMapRef.current.set(target.id, targetRank);

      markDraftMutated(prev => ({
        ...prev,
        prepayments: prev.prepayments.filter(p => p.id !== target.id),
      }));
      const key = `undo-del-${target.id}-${capturedEpoch}`;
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
              if (draftEpochRef.current !== capturedEpoch) {
                notification.destroy(key);
                return;
              }
              markDraftMutated(prev => {
                if (prev.prepayments.some(p => p.id === target.id)) return prev;
                const next = [...prev.prepayments];
                const insertAt = next.findIndex(existing => {
                  const r =
                    prepayRankMapRef.current.get(existing.id) ??
                    Number.MAX_SAFE_INTEGER;
                  return r > targetRank;
                });
                if (insertAt === -1) next.push(target);
                else next.splice(insertAt, 0, target);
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

  /** 原子保存到云端：强制携带首读绑定的 expectedUserId、草稿版本号与跨标签页乐观并发校验。 */
  const handleSave = useCallback(async () => {
    if (savingRef.current) return;
    if (cloudStatus !== 'ready' || !loadedUserIdRef.current) {
      message.warning('房贷方案尚未加载完成，请先重新加载后再保存');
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
      const preview = resolveMortgageLedgerBindings(
        ledgerItems,
        validPayload,
        todayDate
      );
      const payloadToSave: FamilyMortgagePlanPayload = {
        ...validPayload,
        commercialConfig: solidifyAutoMatchedTrack(
          validPayload.commercialConfig,
          preview.commercialBinding?.ledgerItemId ?? null,
          Boolean(preview.commercialBinding?.isAutoMatched)
        ),
        providentConfig: solidifyAutoMatchedTrack(
          validPayload.providentConfig,
          preview.providentBinding?.ledgerItemId ?? null,
          Boolean(preview.providentBinding?.isAutoMatched)
        ),
      };
      const saved = await repo.upsertMortgagePlan(payloadToSave, {
        expectedUpdatedAt: hasSavedPlan ? cloudUpdatedAt : null,
        expectedUserId: loadedUserIdRef.current,
      });
      loadedUserIdRef.current = saved.userId || loadedUserIdRef.current;
      setHasSavedPlan(true);
      setCloudUpdatedAt(saved.updatedAt || null);
      let latestLedgerItems = ledgerItems;
      let syncedAny = false;
      let syncFailed = false;
      try {
        latestLedgerItems = await repo.listLedgerItems();
        setLedgerItems(latestLedgerItems);
      } catch {
        syncFailed = true;
      }
      if (!syncFailed) {
        const syncResult = resolveMortgageLedgerBindings(
          latestLedgerItems,
          saved,
          todayDate
        );
        const bound = [
          syncResult.commercialBinding,
          syncResult.providentBinding,
        ];
        const updatedAmounts = new Map<string, number>();
        for (const binding of bound) {
          if (!binding) continue;
          const trackSnap =
            binding.track === 'commercial'
              ? syncResult.snapshot.comm
              : syncResult.snapshot.fund;
          if (!trackSnap || trackSnap.notDisbursed) continue;
          if (
            Math.abs(binding.rawLedgerAmount - binding.remainingPrincipal) <=
            0.005
          ) {
            continue;
          }
          const source = latestLedgerItems.find(
            item => item.id === binding.ledgerItemId
          );
          if (!source) continue;
          try {
            await repo.upsertLedgerItem({
              id: source.id,
              side: source.side,
              category: source.category,
              name: source.name,
              amount: binding.remainingPrincipal,
              memberId: source.memberId,
              fourPot: source.fourPot,
              note: source.note,
            });
            updatedAmounts.set(source.id, binding.remainingPrincipal);
            syncedAny = true;
          } catch {
            syncFailed = true;
          }
        }
        if (updatedAmounts.size > 0) {
          setLedgerItems(prev =>
            prev.map(item => {
              const nextAmount = updatedAmounts.get(item.id);
              return nextAmount === undefined
                ? item
                : { ...item, amount: nextAmount };
            })
          );
        }
      }
      if (draftVersionRef.current === submittedVersion) {
        setDraft(payloadToDraft(saved));
        setDirty(false);
        if (syncFailed) {
          message.warning(
            '房贷方案已保存，但未能同步更新账本负债；财务总览仍会按最新房贷余额展示'
          );
        } else if (syncedAny) {
          message.success('房贷方案已保存，并同步更新关联负债余额');
        } else {
          message.success('房贷方案已保存');
        }
      } else {
        setDirty(true);
        message.info('上一版修改已保存，保存期间的新改动尚未保存');
      }
    } catch (e) {
      if (e instanceof MortgagePlanConflictError) {
        setConflictError(e.message);
        message.error(e.message);
      } else {
        message.error(describeError(e, '保存失败，当前修改已保留，请重试'));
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
    todayDate,
    ledgerItems,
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
              <h1>房贷计算</h1>
              <FamilyAmountVisibilityButton
                onToggle={() => setAmountsVisible(v => !v)}
              />
            </div>
            <p>
              支持组合贷精确计息、提前还款方案对比，以及按目标月供或还清时间反推提前还本金额。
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
              type="primary"
              data-testid="mortgage-save-btn"
              loading={saving}
              disabled={saveDisabled}
              className="family-finance-primary-action family-finance-action--primary"
              onClick={() => {
                void handleSave();
              }}
            >
              {saving ? '保存中…' : '保存方案'}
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
                ? '已保存的房贷方案数据异常，暂无法保存以保护原有数据'
                : loadError
            }
            description={cloudStatus === 'corrupt' ? loadError : undefined}
            action={
              <Button
                size="small"
                disabled={saving}
                onClick={handleReloadWithGuard}
              >
                重新加载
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
              <Button
                size="small"
                disabled={saving}
                onClick={handleReloadWithGuard}
              >
                加载最新方案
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
              liabilityItems={liabilityItems}
              autoMatchedIds={autoMatchedIds}
            />

            <div className="min-w-0 space-y-5">
              {!validPayload ? (
                <Card className="family-finance-section-card">
                  <Alert
                    type="error"
                    showIcon
                    message="请先完善左侧标红的贷款参数"
                    description="修正金额、年限、利率或首次扣款日后，右侧总览、测算与逐期明细将自动恢复计算。"
                  />
                </Card>
              ) : null}

              <div className={validPayload ? 'space-y-5' : 'hidden'}>
                <MortgageSummarySection
                  loanMode={activePayload.loanMode}
                  portfolio={portfolio}
                  snapshot={snapshot}
                  todayDate={todayDate}
                  commercialLinkedName={
                    ledgerSync.commercialBinding?.ledgerItemName ?? null
                  }
                  providentLinkedName={
                    ledgerSync.providentBinding?.ledgerItemName ?? null
                  }
                />
                <MortgageSimulatorPanel
                  plan={activePayload}
                  basePortfolio={portfolio}
                  baseSnapshot={snapshot}
                  todayDate={todayDate}
                  resetCounter={resetCounter}
                  appliedSimulation={effectiveAppliedSimulation}
                  onApplySimulation={handleApplySimulation}
                  onClearSimulation={handleClearSimulation}
                />
                <MortgageSchedulePanel
                  loanMode={activePayload.loanMode}
                  portfolio={schedulePortfolio}
                  todayDate={todayDate}
                  appliedSimulation={effectiveAppliedSimulation}
                  onChangeSimulationStrategy={handleChangeSimulationStrategy}
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </FamilyAmountVisibilityProvider>
  );
}
