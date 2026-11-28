'use client';

import { EditOutlined } from '@ant-design/icons';
import { Button, Card, Space, Tag } from 'antd';
import { useRef, useState } from 'react';

import {
  GRID_LATEST_PROFIT_LABEL,
  GRID_LATEST_PROFIT_LABEL_DEGRADED,
  GRID_LATEST_PROFIT_TOOLTIP,
  GRID_MAX_LOSS_TOOLTIP,
} from '@/components/grid/grid-pnl-labels';
import { GRID_ROUNDS_TOOLTIP } from '@/components/grid/grid-table-terms';
import { DsTooltip, HelpTooltip } from '@/components/shared/help-tooltip';
import {
  formatGridAmount,
  formatGridPrice,
  formatSignedGridAmount,
} from '@/lib/grid/format-grid-amount';
import {
  buildBoardQuoteLevels,
  describeBoardDistance,
  extractEtfCode,
  formatCloseMonthDay,
  pickLatestAwaitingSellPrice,
  pickNearestUnboughtBuyPrice,
  type BoardDistanceView,
} from '@/lib/grid/grid-board-close-quote';
import {
  computeLatestProfit,
  computeStrategyTradeStats,
  estimateMaxLossFromSnapshot,
} from '@/lib/grid/grid-strategy-trade-stats';
import type { EtfLatestClose } from '@/lib/supabase/etf-daily-repository';
import type { GridStrategyTrade } from '@/types/grid-strategy-trade';
import type { SavedGridStrategyV1 } from '@/types/grid-strategy-storage';

/** 「已投入金额」口径：未平仓部分按成交价计的买入金额（不含佣金） */
export const OCCUPIED_TOOLTIP =
  '当前未平仓部分的买入成交金额（按 FIFO 冲抵已卖出部分，不含佣金）';

export interface PortfolioCardView {
  s: SavedGridStrategyV1;
  st: ReturnType<typeof computeStrategyTradeStats>;
  maxCapital: number;
  maxLoss: number;
  closeLabel: string;
  closeText: string;
  buyView: BoardDistanceView;
  sellView: BoardDistanceView;
  latestProfit: number;
  /** 收益标签：行情缺失时自述降级口径（仅已实现），不靠 tooltip 传达 */
  profitLabel: string;
}

/** 看板卡片上的数字，点位页复用同一份。 */
export function toPortfolioCardView(
  strategy: SavedGridStrategyV1,
  trades: GridStrategyTrade[],
  quote: EtfLatestClose | undefined,
  opts?: { quoteFailed?: boolean; quoteMissing?: boolean }
): PortfolioCardView {
  const levelKeys = strategy.resultSnapshot.legs.map(leg => leg.id);
  const strategyTrades = trades.filter(trade => trade.strategyId === strategy.id);
  const st = computeStrategyTradeStats(strategyTrades, levelKeys);
  const stress = strategy.resultSnapshot.stressTest;
  const priceUnit = strategy.config.params.priceUnit;
  const close = quote?.close ?? null;
  const levels = buildBoardQuoteLevels(strategy.resultSnapshot.legs, strategyTrades);
  const buyAnchor = close == null ? null : pickNearestUnboughtBuyPrice(close, levels);
  const sellAnchor = close == null ? null : pickLatestAwaitingSellPrice(levels, strategyTrades);
  // 无收盘时区分成因告知用户：代码无效 / 行情获取失败 / 仍在加载，不再一律光杆「收盘 —」
  const code = extractEtfCode(strategy.symbol);
  const symbolText = strategy.symbol?.trim() ?? '';
  const closeLabel = quote
    ? `收盘 ${formatCloseMonthDay(quote.tradeDate)}`
    : // 留空是用户的主动选择（选填），不算错误；只有填了但解析不出 6 位代码才标注无效
      code == null && symbolText.length > 0
      ? '收盘 · 代码无效'
      : opts?.quoteFailed
        ? '收盘 · 获取失败'
        : opts?.quoteMissing
          ? '收盘 · 暂无行情'
          : '收盘';
  return {
    s: strategy,
    st,
    maxCapital: stress?.v2?.totalBudgetRequired ?? stress?.totalBuyAmount ?? 0,
    maxLoss: estimateMaxLossFromSnapshot(stress, strategy.config.params.minPrice),
    closeLabel,
    closeText: close == null ? '—' : formatGridPrice(close, priceUnit),
    buyView: describeBoardDistance(close, buyAnchor, priceUnit),
    sellView: describeBoardDistance(close, sellAnchor, priceUnit),
    latestProfit: computeLatestProfit(st, close),
    profitLabel:
      close == null ? GRID_LATEST_PROFIT_LABEL_DEGRADED : GRID_LATEST_PROFIT_LABEL,
  };
}

/**
 * 组合看板里的单张策略卡。点位跟踪页嵌同一张，样式不另做。
 */
export function GridPortfolioCard({
  view,
  opening,
  onOpenCalculator,
  onOpenJournal,
  onEdit,
}: {
  view: PortfolioCardView;
  /** 正在打开进计算器时按钮转 loading，避免等待期无反馈或重复点击 */
  opening?: boolean;
  onOpenCalculator: (strategyId: string) => void;
  onOpenJournal: (strategyId: string) => void;
  onEdit?: (strategy: SavedGridStrategyV1) => void;
}) {
  const { s, st, maxLoss, closeLabel, closeText, buyView, sellView, latestProfit, profitLabel } = view;
  return (
    <Card
      className="grid-portfolio-card"
      title={
        <span className="grid-portfolio-card__title">
          <span className="grid-portfolio-card__title-text">
            {s.name}
            {s.symbol ? (
              <span className="ml-2 font-mono text-sm font-normal text-[var(--muted-foreground)]">
                {s.symbol}
              </span>
            ) : null}
          </span>
          {onEdit ? (
            <Button
              type="text"
              size="small"
              className="grid-portfolio-card__edit"
              icon={<EditOutlined />}
              aria-label="编辑"
              onClick={() => onEdit(s)}
            />
          ) : null}
        </span>
      }
      extra={
        <DsTooltip title={GRID_ROUNDS_TOOLTIP} placement="top" maxWidth="13rem">
          <Tag color="processing" className="m-0">
            持仓中 {st.openLevels}/{st.totalLevels}，累计 {st.rounds} 轮
          </Tag>
        </DsTooltip>
      }
    >
      <Space direction="vertical" size={8} className="w-full">
        <div className="grid-portfolio-card__note">{s.note ? <NoteTag note={s.note} /> : null}</div>
        <div className="grid-portfolio-card__quotes">
          <MarketCell label={closeLabel} closeText={closeText} />
          <MarketCell label="下一买" view={buyView} />
          <MarketCell label="下一卖" view={sellView} />
        </div>
        <div className="grid-portfolio-card__kpis">
          <div className="grid-portfolio-card__kpi">
            <KpiLabel label="预计最大亏损" tooltip={GRID_MAX_LOSS_TOOLTIP} />
            <span className="font-mono tabular-nums" style={{ color: 'var(--fall)' }}>
              {formatGridAmount(maxLoss)}
            </span>
          </div>
          <div className="grid-portfolio-card__kpi">
            <KpiLabel label="已投入金额" tooltip={OCCUPIED_TOOLTIP} />
            <span className="font-mono tabular-nums">{formatGridAmount(st.occupied)}</span>
          </div>
          <div className="grid-portfolio-card__kpi">
            <KpiLabel
              label={profitLabel}
              tooltip={GRID_LATEST_PROFIT_TOOLTIP}
            />
            <span
              className="font-mono tabular-nums"
              style={{
                color: latestProfit > 0 ? 'var(--rise)' : latestProfit < 0 ? 'var(--fall)' : undefined,
              }}
            >
              {formatSignedGridAmount(latestProfit)}
            </span>
          </div>
        </div>
        <Space className="grid-portfolio-card__actions">
          <Button
            type="primary"
            shape="round"
            loading={opening}
            onClick={() => onOpenCalculator(s.id)}
          >
            打开计算器
          </Button>
          <Button shape="round" onClick={() => onOpenJournal(s.id)}>
            流水
          </Button>
        </Space>
      </Space>
    </Card>
  );
}

/** 卡片 KPI 标签：有口径说明时带问号说明图标 */
function KpiLabel({ label, tooltip }: { label: string; tooltip?: string }) {
  return (
    <span className="inline-flex items-center gap-1">
      {label}
      {tooltip ? (
        <HelpTooltip title={tooltip} placement="top" maxWidth="13rem" />
      ) : null}
    </span>
  );
}

function MarketCell({
  label,
  view,
  closeText,
}: {
  label: string;
  view?: BoardDistanceView;
  closeText?: string;
}) {
  const tone = view?.tone ?? 'empty';
  const main = closeText ?? view?.main ?? '—';
  const sub = view?.sub;
  const mainClass = closeText
    ? 'grid-portfolio-card__quote-main'
    : `grid-portfolio-card__quote-main grid-portfolio-card__quote-main--${tone}`;
  return (
    <div className="grid-portfolio-card__quote-cell">
      <div className="grid-portfolio-card__quote-k">{label}</div>
      {/* 收盘价异步到达/距离重算：key 跟随数值触发 small 档微闪淡入，涨跌色走 CSS 过渡 */}
      <div key={main} className={`${mainClass} grid-value-swap`}>
        {main}
      </div>
      {sub ? (
        <div key={sub} className="grid-value-swap grid-portfolio-card__quote-sub">
          {sub}
        </div>
      ) : null}
    </div>
  );
}

function NoteTag({ note }: { note: string }) {
  const wrapRef = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const onOpenChange = (next: boolean) => {
    if (!next) {
      setOpen(false);
      return;
    }
    const tag = wrapRef.current?.querySelector('.ant-tag');
    setOpen(tag instanceof HTMLElement && tag.scrollWidth > tag.clientWidth);
  };
  return (
    <DsTooltip title={note} placement="topLeft" maxWidth="20rem" wrapBody open={open} onOpenChange={onOpenChange}>
      <span ref={wrapRef} className="grid-portfolio-card__note-text">
        <Tag color="blue" className="m-0">
          {note}
        </Tag>
      </span>
    </DsTooltip>
  );
}
