'use client';

import { useMemo, useState } from 'react';
import { Card } from 'antd';
import { formatCny } from '@/lib/family-finance/format';
import { useFamilyAmountVisibility } from '@/components/family/family-amount-visibility';
import { FamilyAmountText } from '@/components/family/family-amount-text';

type WaffleMode = 'all' | 'principal';
type WaffleGroupKey = 'paid-p' | 'rem-p' | 'paid-i' | 'rem-i' | 'empty';

interface WaffleSegment {
  key: WaffleGroupKey;
  label: string;
  amount: number;
  pct: number;
}

interface MortgageWaffleProgressCardProps {
  paidPrincipal: number;
  remainingPrincipal: number;
  paidInterest: number;
  remainingInterest: number;
  contractPrincipal: number;
  progressPct: number;
  isPaidOff: boolean;
}

/**
 * 按最大余数法将各分段占比分配到恰好 100 格，避免舍入总和偏离 100；
 * 尚未全部结清时对「仅看本金」模式的已还本金格数封顶 99，避免提前显示满格。
 */
function allocateWaffleCounts(
  segments: readonly WaffleSegment[],
  capPaidPrincipalAt99: boolean
): number[] {
  const totalPct = segments.reduce((sum, s) => sum + Math.max(0, s.pct), 0);
  if (totalPct <= 0) {
    return segments.map(() => 0);
  }

  const normalized = segments.map(s => (Math.max(0, s.pct) / totalPct) * 100);
  const floors = normalized.map(v => Math.floor(v));
  let remainder = 100 - floors.reduce((sum, n) => sum + n, 0);

  const order = normalized
    .map((v, idx) => ({ idx, frac: v - floors[idx] }))
    .sort((a, b) => b.frac - a.frac);

  for (let i = 0; i < remainder; i++) {
    floors[order[i].idx] += 1;
  }

  if (capPaidPrincipalAt99 && segments.length >= 2 && floors[0] >= 100) {
    floors[0] = 99;
    floors[1] = 1;
  }

  return floors;
}

/** 百格房贷拼图：以 100 块微圆角砖块直观展示本金与利息的已还 / 待还结构。 */
export function MortgageWaffleProgressCard({
  paidPrincipal,
  remainingPrincipal,
  paidInterest,
  remainingInterest,
  contractPrincipal,
  progressPct,
  isPaidOff,
}: MortgageWaffleProgressCardProps) {
  const visible = useFamilyAmountVisibility();
  const [mode, setMode] = useState<WaffleMode>('all');
  const [activeGroup, setActiveGroup] = useState<WaffleGroupKey | null>(null);

  const safePaidP = Math.max(0, paidPrincipal);
  const safeRemP = Math.max(0, remainingPrincipal);
  const safePaidI = Math.max(0, paidInterest);
  const safeRemI = Math.max(0, remainingInterest);
  const totalAll = safePaidP + safeRemP + safePaidI + safeRemI;
  const totalPrincipal = safePaidP + safeRemP;
  const isZeroPrincipal = contractPrincipal <= 0.005;

  const activeSegments = useMemo<WaffleSegment[]>(() => {
    if (mode === 'principal') {
      const denom = totalPrincipal > 0 ? totalPrincipal : 1;
      return [
        {
          key: 'paid-p',
          label: '累计已还本金',
          amount: safePaidP,
          pct: (safePaidP / denom) * 100,
        },
        {
          key: 'rem-p',
          label: '剩余待还本金',
          amount: safeRemP,
          pct: (safeRemP / denom) * 100,
        },
      ];
    }
    const denom = totalAll > 0 ? totalAll : 1;
    return [
      {
        key: 'paid-p',
        label: '累计已还本金',
        amount: safePaidP,
        pct: (safePaidP / denom) * 100,
      },
      {
        key: 'rem-p',
        label: '剩余待还本金',
        amount: safeRemP,
        pct: (safeRemP / denom) * 100,
      },
      {
        key: 'paid-i',
        label: '累计已还利息',
        amount: safePaidI,
        pct: (safePaidI / denom) * 100,
      },
      {
        key: 'rem-i',
        label: '剩余待还利息',
        amount: safeRemI,
        pct: (safeRemI / denom) * 100,
      },
    ];
  }, [mode, safePaidP, safeRemP, safePaidI, safeRemI, totalAll, totalPrincipal]);

  const cellCounts = useMemo(
    () => allocateWaffleCounts(activeSegments, mode === 'principal' && !isPaidOff),
    [activeSegments, mode, isPaidOff]
  );

  const cells = useMemo(() => {
    if (isZeroPrincipal) {
      return Array.from({ length: 100 }, (_, id) => ({
        id,
        group: 'empty' as WaffleGroupKey,
      }));
    }
    const list: Array<{ id: number; group: WaffleGroupKey }> = [];
    let cursor = 0;
    activeSegments.forEach((seg, idx) => {
      const count = cellCounts[idx] ?? 0;
      for (let i = 0; i < count; i++) {
        list.push({ id: cursor++, group: seg.key });
      }
    });
    return list;
  }, [activeSegments, cellCounts, isZeroPrincipal]);

  const effectiveActiveGroup =
    activeGroup && activeSegments.some(s => s.key === activeGroup)
      ? activeGroup
      : null;
  const focusedSegment = effectiveActiveGroup
    ? activeSegments.find(s => s.key === effectiveActiveGroup) ?? null
    : null;

  const paidPrincipalCells =
    mode === 'principal' ? (cellCounts[0] ?? 0) : Math.round(progressPct);

  const bottomStats = useMemo(() => {
    const denomAll = totalAll > 0 ? totalAll : 1;
    const denomP = totalPrincipal > 0 ? totalPrincipal : 1;
    return [
      {
        key: 'paid-p' as WaffleGroupKey,
        label: '累计已还本金',
        amount: safePaidP,
        pct: mode === 'principal' ? (safePaidP / denomP) * 100 : (safePaidP / denomAll) * 100,
        interactive: true,
      },
      {
        key: 'rem-p' as WaffleGroupKey,
        label: '剩余待还本金',
        amount: safeRemP,
        pct: mode === 'principal' ? (safeRemP / denomP) * 100 : (safeRemP / denomAll) * 100,
        interactive: true,
      },
      {
        key: 'paid-i' as WaffleGroupKey,
        label: '累计已还利息',
        amount: safePaidI,
        pct: (safePaidI / denomAll) * 100,
        interactive: mode === 'all',
      },
      {
        key: 'rem-i' as WaffleGroupKey,
        label: '剩余待还利息',
        amount: safeRemI,
        pct: (safeRemI / denomAll) * 100,
        interactive: mode === 'all',
      },
    ];
  }, [mode, safePaidP, safeRemP, safePaidI, safeRemI, totalAll, totalPrincipal]);

  return (
    <Card
      className="family-finance-section-card"
      size="small"
      data-testid="mortgage-waffle-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-baseline gap-2">
          <span className="text-sm font-semibold text-slate-800">
            本息偿还全景
          </span>
          <span className="rounded bg-[#eef2ff] px-2 py-0.5 text-xs font-semibold text-[#3b5bdb] tabular-nums">
            本金已还 {progressPct.toFixed(1)}%
          </span>
          <span className="text-xs text-[#858c99] tabular-nums">
            合同本金{' '}
            <strong className="font-medium text-[#525866]">
              <FamilyAmountText amount={contractPrincipal} />
            </strong>
          </span>
        </div>

        <div
          className="family-editorial-segmented"
          data-testid="waffle-mode-segmented"
          role="group"
          aria-label="本息偿还视角切换"
        >
          <button
            type="button"
            className="family-editorial-seg-btn"
            aria-pressed={mode === 'all'}
            onClick={() => {
              setMode('all');
              setActiveGroup(null);
            }}
          >
            本息全景
          </button>
          <button
            type="button"
            className="family-editorial-seg-btn"
            aria-pressed={mode === 'principal'}
            onClick={() => {
              setMode('principal');
              setActiveGroup(null);
            }}
          >
            仅看本金
          </button>
        </div>
      </div>

      <div
        data-testid="waffle-live-readout"
        className="mt-1.5 min-h-[20px] text-xs text-slate-500 tabular-nums"
      >
        {focusedSegment ? (
          <span>
            <strong className="font-semibold text-slate-800">
              {focusedSegment.label}
            </strong>{' '}
            · {formatCny(focusedSegment.amount, { visible })}（占
            {mode === 'all' ? '总本息 ' : '合同本金 '}
            {focusedSegment.pct.toFixed(1)}%）
          </span>
        ) : isZeroPrincipal ? (
          <span>当前贷款本金为 {formatCny(0, { visible })}，暂无本息偿还进度</span>
        ) : mode === 'all' ? (
          <span>每 1 格 = 总本息的 1%（斜纹格为提前还贷可削减的待付利息）</span>
        ) : (
          <span>每 1 格 = 合同本金的 1%（已还约 {paidPrincipalCells} 格）</span>
        )}
      </div>

      <div
        className={`mortgage-waffle-grid ${effectiveActiveGroup ? 'is-dimming' : ''}`}
        role="img"
        aria-label={
          isZeroPrincipal
            ? '百格房贷拼图，当前暂无待还贷款'
            : `百格房贷拼图，本金已还 ${progressPct.toFixed(1)}%`
        }
        onMouseLeave={() => setActiveGroup(null)}
      >
        {cells.map(cell => (
          <span
            key={cell.id}
            className={`mortgage-waffle-cell is-${cell.group} ${
              effectiveActiveGroup === cell.group ? 'is-hl' : ''
            }`}
            onMouseEnter={() => setActiveGroup(cell.group)}
            onClick={() =>
              setActiveGroup(prev => (prev === cell.group ? null : cell.group))
            }
          />
        ))}
      </div>

      <div className="grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 sm:grid-cols-4">
        {bottomStats.map(stat => {
          const isHighlighted = effectiveActiveGroup === stat.key;
          return (
            <button
              key={stat.key}
              type="button"
              disabled={!stat.interactive}
              onMouseEnter={() => {
                if (stat.interactive) setActiveGroup(stat.key);
              }}
              onMouseLeave={() => setActiveGroup(null)}
              onFocus={() => {
                if (stat.interactive) setActiveGroup(stat.key);
              }}
              onBlur={() => setActiveGroup(null)}
              onClick={() => {
                if (!stat.interactive) return;
                setActiveGroup(prev => (prev === stat.key ? null : stat.key));
              }}
              className={`rounded-lg px-2.5 py-1.5 text-left transition-colors ${
                stat.interactive ? 'cursor-pointer' : 'cursor-default opacity-60'
              } ${isHighlighted ? 'bg-slate-100/90' : 'hover:bg-slate-50'}`}
            >
              <div className="mb-0.5 flex items-center gap-1.5 text-[11px] text-slate-500">
                <span
                  className={`mortgage-waffle-swatch is-${stat.key}`}
                  aria-hidden="true"
                />
                <span>{stat.label}</span>
              </div>
              <div className="flex flex-wrap items-baseline gap-x-1.5 text-[13px] font-semibold text-slate-800 tabular-nums">
                <FamilyAmountText amount={stat.amount} />
                <span className="text-[11px] font-normal text-slate-400">
                  {stat.pct.toFixed(1)}%
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </Card>
  );
}
