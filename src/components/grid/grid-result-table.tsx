'use client';

import { HelpTooltip } from '@/components/shared/help-tooltip';
import {
  buildFirstPositionByType,
  buildLegGridRowMap,
  getDisplayDropRate,
  sumChildSellStats,
} from '@/lib/grid/grid-table-row-helpers';
import { exportGridTablePng } from '@/lib/grid/export-grid-table-png';
import { formatGridAmount } from '@/lib/grid/format-grid-amount';
import {
  gridRoundsTagStyle,
  sumChildRounds,
} from '@/lib/grid/grid-rounds-tag-style';
import type { GridRow, GridType } from '@/types/grid';
import type { AggregatedGridRow, GridLeg } from '@/types/grid-v2';

const GRID_TYPE_META: Record<GridType, string> = {
  小网: 'bg-[color-mix(in_srgb,var(--muted-foreground)_12%,var(--card))] text-[var(--foreground)] ring-1 ring-[var(--border)]',
  中网: 'bg-[color-mix(in_srgb,var(--accent)_9%,var(--card))] text-[var(--foreground)] ring-1 ring-[color-mix(in_srgb,var(--accent)_22%,var(--border))]',
  大网: 'bg-[color-mix(in_srgb,var(--accent)_15%,var(--card))] text-[var(--foreground)] ring-1 ring-[color-mix(in_srgb,var(--accent)_30%,var(--border))]',
};
import { App, Button, Space, Table, Tag } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { Download } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from 'react';
import { flushSync } from 'react-dom';

export interface GridResultTradeActions {
  strategyId: string | null;
  getLevelQty: (levelKey: string) => {
    openQty: number;
    rounds: number;
    awaitingSell: boolean;
  };
  onTrade: (side: 'buy' | 'sell', levelKey: string) => void;
}

export interface GridPositionQuote {
  marketValue: string;
  openShares: string;
  costPrice: string;
}

interface GridResultTableProps {
  aggregatedRows: AggregatedGridRow[];
  legs: GridLeg[];
  basePrice: number;
  priceDecimals: number;
  tradeActions?: GridResultTradeActions;
  positionQuote: GridPositionQuote;
}

type GroupTableRow = {
  kind: 'group';
  key: string;
  aggregated: AggregatedGridRow;
  childLegIds: string[];
  sellShares: number;
  sellAmount: number;
};

type DetailTableRow = {
  kind: 'detail';
  key: string;
  row: GridRow;
  childLegIds: string[];
};

type ResultTableRow = GroupTableRow | DetailTableRow;

const DETAIL_CELL_CLS =
  'p-2 sm:p-4 text-sm text-[var(--foreground)] whitespace-nowrap';

/** 与 Ant Design 展开列及数据列宽度严格对齐（总宽 1160px） */
const EXPAND_COL_WIDTH = 48;
const TYPE_COL_WIDTH = 168;
const LEVEL_COL_WIDTH = 72;
const ROUNDS_COL_WIDTH = 64;
const PRICE_COL_WIDTH = 88;
const DROP_COL_WIDTH = 88;
const AMOUNT_COL_WIDTH = 96;
const SHARES_COL_WIDTH = 96;
const EXEC_COL_WIDTH = 160;
const RESULT_TABLE_SCROLL_X =
  EXPAND_COL_WIDTH +
  TYPE_COL_WIDTH +
  LEVEL_COL_WIDTH +
  ROUNDS_COL_WIDTH +
  PRICE_COL_WIDTH * 2 +
  DROP_COL_WIDTH +
  AMOUNT_COL_WIDTH * 2 +
  SHARES_COL_WIDTH * 2 +
  EXEC_COL_WIDTH;

function renderRoundsCell(
  record: ResultTableRow,
  expandedRowKeys: string[],
  tradeActions?: GridResultTradeActions
) {
  if (record.kind === 'group') {
    if (expandedRowKeys.includes(record.key)) {
      return <span className="text-[var(--muted-foreground)]">-</span>;
    }
    return (
      <RoundsTag
        rounds={sumChildRounds(record.childLegIds, id =>
          readRounds(id, tradeActions)
        )}
      />
    );
  }
  return (
    <RoundsTag rounds={readRounds(record.childLegIds[0], tradeActions)} />
  );
}

function TypeBadge({ gridType }: { gridType: GridRow['gridType'] }) {
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold tracking-wide ${GRID_TYPE_META[gridType]}`}
    >
      {gridType}
    </span>
  );
}

function DropRateCell({
  row,
  firstPositionByType,
}: {
  row: GridRow;
  firstPositionByType: Map<string, number>;
}) {
  const displayDropRate = getDisplayDropRate(row, firstPositionByType);
  return (
    <span
      className="text-sm font-medium"
      style={{
        color: displayDropRate < 0 ? 'var(--loss)' : 'var(--foreground)',
      }}
    >
      {displayDropRate === 0 ? '—' : `${displayDropRate.toFixed(2)}%`}
    </span>
  );
}

function readRounds(
  levelKey: string,
  tradeActions?: GridResultTradeActions
): number {
  return tradeActions?.getLevelQty(levelKey).rounds ?? 0;
}

/**
 * 轮次 Tag：热力换色走 CSS 过渡；数字变化时叠加一次 accent 光环脉冲，
 * 解释「记了一笔、轮次 +1」这一状态变化。脉冲用 key 随轮次数独立重挂的装饰层实现：
 * 直接在 Tag 上切类名会被 React 批处理合并（类名未经历移除再添加，动画不重播）。
 */
function RoundsTag({ rounds }: { rounds: number }) {
  // 首挂载不脉冲：记录是否已经历过一次真实渲染
  const mountedRef = useRef(false);
  useEffect(() => {
    mountedRef.current = true;
  }, []);

  return (
    <Tag
      className="m-0 tabular-nums grid-rounds-tag"
      style={gridRoundsTagStyle(rounds)}
    >
      {rounds}
      {mountedRef.current ? (
        <span key={rounds} className="grid-rounds-tag__pulse" aria-hidden />
      ) : null}
    </Tag>
  );
}

function ExecuteTradeCell({
  levelKey,
  tradeActions,
}: {
  levelKey: string;
  tradeActions: GridResultTradeActions;
}) {
  const { awaitingSell } = tradeActions.getLevelQty(levelKey);

  /* 记账成功后执行列内容翻转（买入 ↔ 持仓中+卖出）：key 切换触发 micro 纯淡切 */
  return (
    <span
      key={awaitingSell ? 'held' : 'idle'}
      className="grid-cell-swap inline-flex flex-wrap items-center gap-2"
    >
      {awaitingSell ? (
        <>
          <Tag color="processing">持仓中</Tag>
          <Button
            size="small"
            onClick={() => tradeActions.onTrade('sell', levelKey)}
          >
            卖出
          </Button>
        </>
      ) : (
        <Button
          size="small"
          onClick={() => tradeActions.onTrade('buy', levelKey)}
        >
          买入
        </Button>
      )}
    </span>
  );
}

function renderExecuteCell(
  record: ResultTableRow,
  tradeActions?: GridResultTradeActions
) {
  if (record.kind === 'group') {
    return (
      <span className="text-[var(--muted-foreground)]">展开后记账</span>
    );
  }
  if (!tradeActions?.strategyId) {
    return (
      <span className="text-[var(--muted-foreground)]">保存后可记账</span>
    );
  }
  const levelKey = record.childLegIds[0];
  return (
    <ExecuteTradeCell levelKey={levelKey} tradeActions={tradeActions} />
  );
}

function renderExpandedExecuteCell(
  legId: string,
  tradeActions?: GridResultTradeActions
) {
  if (!tradeActions?.strategyId) {
    return (
      <span className="text-[var(--muted-foreground)]">保存后可记账</span>
    );
  }
  return <ExecuteTradeCell levelKey={legId} tradeActions={tradeActions} />;
}

function DetailRowCells({
  row,
  firstPositionByType,
  priceDecimals,
  rounds,
}: {
  row: GridRow;
  firstPositionByType: Map<string, number>;
  priceDecimals: number;
  rounds: number;
}) {
  return (
    <>
      <td className={DETAIL_CELL_CLS}>
        <TypeBadge gridType={row.gridType} />
      </td>
      <td className={DETAIL_CELL_CLS}>{row.position.toFixed(2)}</td>
      <td className={DETAIL_CELL_CLS}>
        <RoundsTag rounds={rounds} />
      </td>
      <td className={DETAIL_CELL_CLS}>{row.buyPrice.toFixed(priceDecimals)}</td>
      <td className={DETAIL_CELL_CLS}>
        <DropRateCell row={row} firstPositionByType={firstPositionByType} />
      </td>
      <td className={DETAIL_CELL_CLS}>{formatGridAmount(row.buyAmount)}</td>
      <td className={DETAIL_CELL_CLS}>{row.buyShares.toLocaleString()}</td>
      <td className={DETAIL_CELL_CLS}>{row.sellPrice.toFixed(priceDecimals)}</td>
      <td className={DETAIL_CELL_CLS}>{row.sellShares.toLocaleString()}</td>
      <td className={DETAIL_CELL_CLS}>{formatGridAmount(row.sellAmount)}</td>
    </>
  );
}

function ExpandedLegRows({
  legIds,
  legRowMap,
  firstPositionByType,
  priceDecimals,
  tradeActions,
}: {
  legIds: string[];
  legRowMap: Map<string, GridRow>;
  firstPositionByType: Map<string, number>;
  priceDecimals: number;
  tradeActions?: GridResultTradeActions;
}) {
  const hasExecCol = tradeActions !== undefined;

  return (
    /* 展开子表进场：0fr→1fr + 淡入，交代「档位明细展开」；收起时行被移除，瞬切可接受 */
    <div className="grid-reveal">
      <div className="grid-reveal__inner">
        <table className="grid-result-expanded-table w-full border-collapse">
          <colgroup>
            <col style={{ width: EXPAND_COL_WIDTH }} />
            <col style={{ width: TYPE_COL_WIDTH }} />
            <col style={{ width: LEVEL_COL_WIDTH }} />
            <col style={{ width: ROUNDS_COL_WIDTH }} />
            <col style={{ width: PRICE_COL_WIDTH }} />
            <col style={{ width: DROP_COL_WIDTH }} />
            <col style={{ width: AMOUNT_COL_WIDTH }} />
            <col style={{ width: SHARES_COL_WIDTH }} />
            <col style={{ width: PRICE_COL_WIDTH }} />
            <col style={{ width: SHARES_COL_WIDTH }} />
            <col style={{ width: AMOUNT_COL_WIDTH }} />
            {hasExecCol ? <col style={{ width: EXEC_COL_WIDTH }} /> : null}
          </colgroup>
          <tbody>
            {legIds.map(legId => {
              const row = legRowMap.get(legId);
              if (!row) return null;

              return (
                <tr
                  key={legId}
                  className="grid-result-detail-row border-b border-[var(--border)] last:border-b-0 hover:bg-[var(--hover-bg)]"
                >
                  <td className="grid-result-expand-spacer" aria-hidden />
                  <DetailRowCells
                    row={row}
                    firstPositionByType={firstPositionByType}
                    priceDecimals={priceDecimals}
                    rounds={readRounds(legId, tradeActions)}
                  />
                  {hasExecCol ? (
                    <td className={DETAIL_CELL_CLS}>
                      {renderExpandedExecuteCell(legId, tradeActions)}
                    </td>
                  ) : null}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function buildGridResultColumns(
  expandedRowKeys: string[],
  firstPositionByType: Map<string, number>,
  priceDecimals: number,
  tradeActions?: GridResultTradeActions
): ColumnsType<ResultTableRow> {
  return [
    {
      title: '类型',
      width: 168,
      render: (_: unknown, record: ResultTableRow) => {
        if (record.kind === 'group') {
          return (
            <span className="whitespace-nowrap font-medium text-[var(--foreground)]">
              {record.aggregated.displayType}
            </span>
          );
        }
        return <TypeBadge gridType={record.row.gridType} />;
      },
    },
    {
      title: '档位',
      width: 72,
      render: (_: unknown, record: ResultTableRow) =>
        record.kind === 'detail' ? record.row.position.toFixed(2) : '—',
    },
    {
      title: '轮次',
      width: ROUNDS_COL_WIDTH,
      render: (_: unknown, record: ResultTableRow) =>
        renderRoundsCell(record, expandedRowKeys, tradeActions),
    },
    {
      title: '买入价',
      width: 88,
      render: (_: unknown, record: ResultTableRow) =>
        record.kind === 'detail'
          ? record.row.buyPrice.toFixed(priceDecimals)
          : '—',
    },
    {
      title: (
        <div className="flex items-center gap-1">
          <span>跌幅</span>
          <HelpTooltip
            title="相对于上一档位的跌幅"
            placement="bottomLeft"
            maxWidth="12rem"
          />
        </div>
      ),
      width: 88,
      render: (_: unknown, record: ResultTableRow) => {
        if (record.kind === 'group') return '—';
        return (
          <DropRateCell
            row={record.row}
            firstPositionByType={firstPositionByType}
          />
        );
      },
    },
    {
      title: '买入金额',
      width: 96,
      render: (_: unknown, record: ResultTableRow) => {
        const amount =
          record.kind === 'group'
            ? record.aggregated.totalBuyAmount
            : record.row.buyAmount;
        return formatGridAmount(amount);
      },
    },
    {
      title: '买入股数',
      width: 96,
      render: (_: unknown, record: ResultTableRow) => {
        const shares =
          record.kind === 'group'
            ? record.aggregated.totalBuyShares
            : record.row.buyShares;
        return shares.toLocaleString();
      },
    },
    {
      title: '卖出价',
      width: 88,
      render: (_: unknown, record: ResultTableRow) =>
        record.kind === 'detail'
          ? record.row.sellPrice.toFixed(priceDecimals)
          : '—',
    },
    {
      title: '卖出股数',
      width: 96,
      render: (_: unknown, record: ResultTableRow) =>
        (record.kind === 'group'
          ? record.sellShares
          : record.row.sellShares
        ).toLocaleString(),
    },
    {
      title: '卖出金额',
      width: 96,
      render: (_: unknown, record: ResultTableRow) =>
        formatGridAmount(
          record.kind === 'group' ? record.sellAmount : record.row.sellAmount
        ),
    },
    {
      title: '执行',
      width: EXEC_COL_WIDTH,
      fixed: 'right',
      render: (_: unknown, record: ResultTableRow) =>
        renderExecuteCell(record, tradeActions),
    },
  ];
}

interface GridResultTableViewProps {
  tableRows: ResultTableRow[];
  expandedRowKeys: string[];
  onExpandedRowsChange?: (keys: string[]) => void;
  legRowMap: Map<string, GridRow>;
  firstPositionByType: Map<string, number>;
  priceDecimals: number;
  tradeActions?: GridResultTradeActions;
  containerRef?: RefObject<HTMLDivElement>;
  containerClassName?: string;
  containerStyle?: CSSProperties;
  ariaHidden?: boolean;
}

function GridResultTableView({
  tableRows,
  expandedRowKeys,
  onExpandedRowsChange,
  legRowMap,
  firstPositionByType,
  priceDecimals,
  tradeActions,
  containerRef,
  containerClassName = '',
  containerStyle,
  ariaHidden = false,
}: GridResultTableViewProps) {
  const columns: ColumnsType<ResultTableRow> = useMemo(
    () =>
      buildGridResultColumns(
        expandedRowKeys,
        firstPositionByType,
        priceDecimals,
        tradeActions
      ),
    [expandedRowKeys, firstPositionByType, priceDecimals, tradeActions]
  );
  return (
    <div
      ref={containerRef}
      style={containerStyle}
      aria-hidden={ariaHidden || undefined}
      className={`overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--card)] shadow-[var(--ds-shadow-sm)] [-webkit-overflow-scrolling:touch] ${containerClassName}`}
      aria-label="网格结果表，可横向滚动"
    >
      <Table<ResultTableRow>
        columns={columns}
        dataSource={tableRows}
        rowKey="key"
        pagination={false}
        tableLayout="fixed"
        scroll={{ x: RESULT_TABLE_SCROLL_X }}
        className="grid-result-table"
        expandable={{
          expandedRowKeys,
          onExpandedRowsChange: onExpandedRowsChange
            ? keys => onExpandedRowsChange(keys.map(String))
            : undefined,
          expandedRowClassName: () => 'grid-result-expanded-row',
          expandedRowRender: record =>
            record.kind === 'group' ? (
              <ExpandedLegRows
                legIds={record.childLegIds}
                legRowMap={legRowMap}
                firstPositionByType={firstPositionByType}
                priceDecimals={priceDecimals}
                tradeActions={tradeActions}
              />
            ) : null,
          rowExpandable: record =>
            record.kind === 'group' && record.childLegIds.length > 1,
        }}
      />
    </div>
  );
}

function PositionQuoteRow({
  marketValue,
  openShares,
  costPrice,
}: GridPositionQuote) {
  const items = [
    { label: '市值', value: marketValue },
    { label: '持仓', value: openShares },
    { label: '成本价', value: costPrice },
  ];
  return (
    <div className="flex flex-wrap items-end gap-6 sm:gap-8">
      {items.map(item => (
        <div key={item.label}>
          <div className="text-xs text-[var(--muted-foreground)]">{item.label}</div>
          {/* 数值刷新：key 跟随值变化触发 small 档微闪淡入（tabular-nums 保证宽度不抖） */}
          <div
            key={item.value}
            className="grid-value-swap mt-1 font-mono text-xl font-semibold tabular-nums tracking-tight"
          >
            {item.value}
          </div>
        </div>
      ))}
    </div>
  );
}

export function GridResultTable({
  aggregatedRows,
  legs,
  basePrice,
  priceDecimals,
  tradeActions,
  positionQuote,
}: GridResultTableProps) {
  const { message } = App.useApp();
  const visibleTableRef = useRef<HTMLDivElement>(null);
  const exportCaptureRef = useRef<HTMLDivElement>(null);
  const [expandedRowKeys, setExpandedRowKeys] = useState<string[]>([]);
  const strategyId = tradeActions?.strategyId ?? null;
  useEffect(() => {
    setExpandedRowKeys([]);
  }, [strategyId, aggregatedRows]);
  const [isDownloading, setIsDownloading] = useState(false);
  const [isExportSnapshotActive, setIsExportSnapshotActive] = useState(false);
  const [exportTableWidth, setExportTableWidth] = useState(0);
  const legRowMap = useMemo(
    () => buildLegGridRowMap(legs, basePrice),
    [legs, basePrice]
  );
  const firstPositionByType = useMemo(
    () => buildFirstPositionByType(legs),
    [legs]
  );

  const tableRows = useMemo((): ResultTableRow[] => {
    const sorted = [...aggregatedRows].sort(
      (a, b) => b.triggerBuyPrice - a.triggerBuyPrice
    );

    return sorted.map(agg => {
      if (agg.childLegIds.length === 1) {
        const legId = agg.childLegIds[0];
        const row = legRowMap.get(legId);
        return {
          kind: 'detail' as const,
          key: `detail-${legId}`,
          row: row ?? {
            position: 0,
            buyTriggerPrice: 0,
            buyPrice: agg.displayBuyPrice,
            buyAmount: agg.totalBuyAmount,
            buyShares: agg.totalBuyShares,
            sellTriggerPrice: 0,
            sellPrice: 0,
            sellShares: 0,
            sellAmount: 0,
            priceDropRate: 0,
            gridType: agg.gridTypes[0] ?? '小网',
          },
          childLegIds: agg.childLegIds,
        };
      }

      const sellStats = sumChildSellStats(agg.childLegIds, legRowMap);
      return {
        kind: 'group' as const,
        key: `group-${agg.clusterId}`,
        aggregated: agg,
        childLegIds: agg.childLegIds,
        sellShares: sellStats.sellShares,
        sellAmount: sellStats.sellAmount,
      };
    });
  }, [aggregatedRows, legRowMap]);

  const exportGroupKeys = useMemo(
    () =>
      tableRows
        .filter(
          (row): row is GroupTableRow =>
            row.kind === 'group' && row.childLegIds.length > 1
        )
        .map(row => row.key),
    [tableRows]
  );

  const handleDownloadPng = useCallback(async (): Promise<string> => {
    const visibleTableWidth = visibleTableRef.current?.scrollWidth;
    if (!visibleTableWidth) {
      throw new Error('导出表格未就绪');
    }

    flushSync(() => {
      setExportTableWidth(visibleTableWidth);
      setIsExportSnapshotActive(true);
    });

    try {
      await new Promise<void>(resolve => {
        window.setTimeout(resolve, 300);
      });

      const element = exportCaptureRef.current;
      if (!element) {
        throw new Error('导出表格未就绪');
      }

      return await exportGridTablePng(element);
    } finally {
      setIsExportSnapshotActive(false);
    }
  }, []);

  const handleDownloadClick = useCallback(async () => {
    setIsDownloading(true);
    try {
      await handleDownloadPng();
      message.success('已导出表格图片');
    } catch (error) {
      console.error('[grid-table-export]', error);
      message.error('表格导出失败，请重试');
    } finally {
      setIsDownloading(false);
    }
  }, [handleDownloadPng, message]);

  if (tableRows.length === 0) return null;

  return (
    <div className="mb-8">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <PositionQuoteRow {...positionQuote} />
        <button
          type="button"
          onClick={handleDownloadClick}
          disabled={isDownloading}
          className="grid-quiet-btn inline-flex shrink-0 items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-1.5 text-xs font-medium text-[var(--foreground)] shadow-[var(--ds-shadow-sm)] hover:bg-[var(--hover-bg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--card)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Download className="h-3.5 w-3.5" aria-hidden />
          {/* 导出进行中文案原位替换，交代「正在导出图片」 */}
          {isDownloading ? '导出中…' : '下载表格'}
        </button>
      </div>

      <GridResultTableView
        tableRows={tableRows}
        expandedRowKeys={expandedRowKeys}
        onExpandedRowsChange={setExpandedRowKeys}
        legRowMap={legRowMap}
        firstPositionByType={firstPositionByType}
        priceDecimals={priceDecimals}
        tradeActions={tradeActions}
        containerRef={visibleTableRef}
      />

      {isExportSnapshotActive ? (
        <GridResultTableView
          tableRows={tableRows}
          expandedRowKeys={exportGroupKeys}
          legRowMap={legRowMap}
          firstPositionByType={firstPositionByType}
          priceDecimals={priceDecimals}
          tradeActions={tradeActions}
          containerRef={exportCaptureRef}
          containerClassName="pointer-events-none fixed left-[-10000px] top-0 z-[-1] overflow-visible shadow-none"
          containerStyle={{ width: exportTableWidth }}
          ariaHidden
        />
      ) : null}
    </div>
  );
}
