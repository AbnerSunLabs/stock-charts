'use client';

import {
  GridTradeEntryModal,
  type GridTradeEntryDefaults,
} from '@/components/grid/grid-trade-entry-modal';
import {
  formatGridPrice,
  formatGridTableAmount,
  formatSignedGridTableAmount,
} from '@/lib/grid/format-grid-amount';
import { getPriceDecimals } from '@/lib/grid/grid-validate-params';
import {
  computeDeletableTradeIds,
  computeSellRealizedPnlMap,
  computeTradeEditQtyBounds,
} from '@/lib/grid/grid-strategy-trade-stats';
import { ResourceLoadNotice } from '@/components/shared/resource-load-notice';
import { describeError } from '@/lib/describe-error';
import { resolveResourceView } from '@/lib/resource-view';
import type {
  GridStrategyTrade,
  GridStrategyTradeUpdatePayload,
} from '@/types/grid-strategy-trade';
import type { SavedGridStrategyV1 } from '@/types/grid-strategy-storage';
import { App, Button, Empty, Select, Space, Table, Tag } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useKeyedInFlight } from '@/hooks/use-keyed-in-flight';

export interface GridTradeJournalProps {
  strategies: SavedGridStrategyV1[];
  trades: GridStrategyTrade[];
  strategyId: string | 'all';
  onStrategyChange: (strategyId: string | 'all') => void;
  onEdit?: (
    id: string,
    payload: GridStrategyTradeUpdatePayload
  ) => Promise<void>;
  onDelete?: (id: string) => Promise<void>;
  /** 流水读取失败。刷新失败时保留上次流水，不把失败画成空表。 */
  loadError?: string | null;
  /** 是否成功读取过。不传时：加载中视为未确认，其余视为已确认。 */
  fetched?: boolean;
  onRetry?: () => void;
  /** 正在（重新）读取流水，用于重新加载按钮的加载态 */
  loading?: boolean;
}

interface JournalRow {
  key: string;
  id: string;
  date: string;
  strategyName: string;
  symbol: string;
  side: 'buy' | 'sell';
  level: string;
  price: number;
  priceUnit: number;
  qty: number;
  amount: number;
  pnl: number | null;
}

/**
 * 成交流水表。
 */
export function GridTradeJournal({
  strategies,
  trades,
  strategyId,
  onStrategyChange,
  onEdit,
  onDelete,
  loadError,
  fetched,
  onRetry,
  loading,
}: GridTradeJournalProps) {
  const { modal, message } = App.useApp();
  const [sideFilter, setSideFilter] = useState<'all' | 'buy' | 'sell'>('all');
  const [editingTradeId, setEditingTradeId] = useState<string | null>(null);
  const [editDefaults, setEditDefaults] =
    useState<GridTradeEntryDefaults | null>(null);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editSubmitting, setEditSubmitting] = useState(false);
  const editSubmittingRef = useRef(false);

  const strategyMap = useMemo(() => {
    const map = new Map(strategies.map(s => [s.id, s]));
    return map;
  }, [strategies]);

  const tradeMap = useMemo(() => {
    return new Map(trades.map(t => [t.id, t]));
  }, [trades]);

  const deletableIds = useMemo(
    () => computeDeletableTradeIds(trades),
    [trades]
  );

  // 单遍 O(N log N) 预计算每笔卖出 FIFO 盈亏，消除渲染期 O(N²) 重复过滤与排序
  const sellPnlByTradeId = useMemo(
    () => computeSellRealizedPnlMap(trades),
    [trades]
  );

  const runInFlight = useKeyedInFlight();
  // 页签切走会让本组件卸载，而在途请求落地时这里的提示仍会执行；
  // 卸载后就不再提示，交给重新挂载后用户的那次操作，避免同一笔提示两次
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const openEdit = useCallback(
    (id: string) => {
      const target = tradeMap.get(id);
      if (!target) return;
      const strategy = strategyMap.get(target.strategyId);
      const priceUnit = strategy?.config.params.priceUnit ?? 0.001;
      const bounds = computeTradeEditQtyBounds(trades, target.id);
      setEditingTradeId(target.id);
      setEditDefaults({
        mode: 'edit',
        side: target.side,
        levelKey: target.levelKey,
        price: target.price,
        qty: target.qty,
        tradeDate: target.tradeDate,
        minQty: bounds.minQty,
        maxSellQty: bounds.maxQty,
        priceDecimals: getPriceDecimals(priceUnit),
      });
      setEditModalOpen(true);
    },
    [strategyMap, tradeMap, trades]
  );

  const handleEditSubmit = useCallback(
    async (values: GridStrategyTradeUpdatePayload) => {
      if (!onEdit || !editingTradeId || editSubmittingRef.current) return;
      editSubmittingRef.current = true;
      setEditSubmitting(true);
      try {
        await onEdit(editingTradeId, values);
        if (mountedRef.current) {
          message.success('已更新该笔流水');
          setEditModalOpen(false);
        }
      } catch (e) {
        if (mountedRef.current) {
          message.error(describeError(e, '更新失败，请重试'));
        }
      } finally {
        editSubmittingRef.current = false;
        if (mountedRef.current) {
          setEditSubmitting(false);
        }
      }
    },
    [editingTradeId, message, onEdit]
  );

  const closeEditModal = useCallback(() => setEditModalOpen(false), []);
  const clearEditState = useCallback(() => {
    setEditDefaults(null);
    setEditingTradeId(null);
  }, []);

  /** 删除单笔流水：按 ID 在途去重，取消后再次确认同一条目不并发第二个请求。
   *  失败提示与抛回放在请求本身里：复用在途请求时不重复提示 */
  const deleteTrade = useCallback(
    (id: string): Promise<void> => {
      // 操作列仅在 onDelete 提供时渲染；兜底返回只为类型收窄
      const doDelete = onDelete;
      if (!doDelete) {
        return Promise.resolve();
      }
      return runInFlight(id, async () => {
        try {
          await doDelete(id);
        } catch (e) {
          if (mountedRef.current) {
            message.error(describeError(e, '删除失败，请重试'));
          }
          throw e; // 保留确认框，便于直接重试
        }
        if (mountedRef.current) {
          message.success('已删除该笔流水');
        }
      });
    },
    [onDelete, message, runInFlight]
  );

  const rows = useMemo((): JournalRow[] => {
    let list = [...trades];
    if (strategyId !== 'all') {
      list = list.filter(t => t.strategyId === strategyId);
    }
    if (sideFilter !== 'all') {
      list = list.filter(t => t.side === sideFilter);
    }
    list.sort(
      (a, b) =>
        b.tradeDate.localeCompare(a.tradeDate) ||
        b.createdAt.localeCompare(a.createdAt)
    );

    return list.map(t => {
      const s = strategyMap.get(t.strategyId);
      const leg = s?.resultSnapshot.legs.find(l => l.id === t.levelKey);
      return {
        key: t.id,
        id: t.id,
        date: t.tradeDate,
        /* 策略已被删除时兜底为可读文案，不暴露异常占位符 */
        strategyName: s?.name ?? '未命名策略',
        symbol: s?.symbol ?? '',
        side: t.side,
        level: leg ? leg.positionRatio.toFixed(2) : '-',
        price: t.price,
        priceUnit: s?.config.params.priceUnit ?? 0.001,
        qty: t.qty,
        amount: t.price * t.qty,
        pnl: t.side === 'sell' ? (sellPnlByTradeId.get(t.id) ?? 0) : null,
      };
    });
  }, [trades, strategyId, sideFilter, strategyMap, sellPnlByTradeId]);

  const columns: ColumnsType<JournalRow> = [
    { title: '日期', dataIndex: 'date', width: 110 },
    {
      title: '策略',
      key: 'strategy',
      width: 160,
      render: (_, r) => (
        <span>
          {r.strategyName}
          {r.symbol ? (
            <span className="ml-1 text-xs text-[var(--muted-foreground)]">
              {r.symbol}
            </span>
          ) : null}
        </span>
      ),
    },
    {
      title: '方向',
      dataIndex: 'side',
      width: 80,
      render: (side: 'buy' | 'sell') =>
        side === 'buy' ? (
          <Tag color="processing">买入</Tag>
        ) : (
          <Tag color="success">卖出</Tag>
        ),
    },
    { title: '档位', dataIndex: 'level', width: 80 },
    {
      title: '成交价',
      dataIndex: 'price',
      width: 100,
      align: 'right',
      render: (_: unknown, r: JournalRow) => (
        <span className="font-mono tabular-nums">
          {formatGridPrice(r.price, r.priceUnit)}
        </span>
      ),
    },
    {
      title: '股数',
      dataIndex: 'qty',
      width: 90,
      align: 'right',
      render: (v: number) => (
        <span className="font-mono tabular-nums">
          {v.toLocaleString('zh-CN')}
        </span>
      ),
    },
    {
      title: '金额',
      dataIndex: 'amount',
      width: 116,
      align: 'right',
      render: (v: number) => (
        <span className="font-mono tabular-nums">{formatGridTableAmount(v)}</span>
      ),
    },
    {
      title: '盈利金额',
      dataIndex: 'pnl',
      width: 116,
      align: 'right',
      render: (v: number | null) =>
        v == null ? (
          '-'
        ) : (
          <span
            className="font-mono tabular-nums"
            style={{
              color:
                v > 0 ? 'var(--profit)' : v < 0 ? 'var(--loss)' : undefined,
            }}
          >
            {formatSignedGridTableAmount(v)}
          </span>
        ),
    },
    ...(onEdit || onDelete
      ? [
          {
            title: '操作',
            key: 'actions',
            width: onEdit && onDelete ? 116 : 80,
            render: (_: unknown, r: JournalRow) => (
              <Space size={4}>
                {onEdit ? (
                  <Button
                    type="link"
                    size="small"
                    onClick={() => openEdit(r.id)}
                  >
                    编辑
                  </Button>
                ) : null}
                {onDelete ? (
                  <Button
                    type="link"
                    danger
                    size="small"
                    disabled={!deletableIds.has(r.id)}
                    onClick={() => {
                      // 消费 confirm 返回的 thenable：antd 据此切换为静默模式，
                      // onOk 抛错保留弹窗可重试的同时不再冒泡 unhandledrejection
                      void modal.confirm({
                        title: `删除 ${r.date} 的${r.side === 'buy' ? '买入' : '卖出'}流水？`,
                        content: '删除后将重新计算该档持仓与已实现盈亏。',
                        okText: '删除',
                        okButtonProps: { danger: true },
                        cancelText: '取消',
                        onOk: () => deleteTrade(r.id),
                      }).then(() => undefined, () => undefined);
                    }}
                  >
                    删除
                  </Button>
                ) : null}
              </Space>
            ),
          } satisfies ColumnsType<JournalRow>[number],
        ]
      : []),
  ];

  const hasFilter = strategyId !== 'all' || sideFilter !== 'all';
  const tradeView = resolveResourceView({
    fetched: fetched ?? !loading,
    loading: Boolean(loading),
    error: loadError ?? null,
    isEmpty: trades.length === 0,
  });
  const reload = onRetry
    ? () => {
        void onRetry();
      }
    : undefined;

  return (
    <Space direction="vertical" size={12} className="w-full">
      {tradeView.phase === 'error' ? (
        <ResourceLoadNotice
          message="成交流水加载失败"
          description={loadError || '请稍后重新加载'}
          loading={loading}
          onReload={reload}
        />
      ) : tradeView.staleError ? (
        <ResourceLoadNotice
          message="成交流水刷新失败"
          description="当前显示上次结果"
          loading={loading}
          onReload={reload}
        />
      ) : null}
      <Space wrap>
        <Select
          value={strategyId}
          onChange={onStrategyChange}
          style={{ minWidth: 180, maxWidth: '100%' }}
          options={[
            { value: 'all', label: '全部策略' },
            ...strategies.map(s => ({
              value: s.id,
              label: s.symbol ? `${s.name} ${s.symbol}` : s.name,
            })),
          ]}
        />
        <Select
          value={sideFilter}
          onChange={setSideFilter}
          style={{ width: 120 }}
          options={[
            { value: 'all', label: '全部方向' },
            { value: 'buy', label: '买入' },
            { value: 'sell', label: '卖出' },
          ]}
        />
        {onDelete ? (
          <span className="text-xs text-[var(--muted-foreground)]">
            每档仅可删除最后录入的一笔
          </span>
        ) : null}
      </Space>
      {tradeView.phase === 'loading' ? (
        <div
          className="space-y-3 py-2"
          role="status"
          aria-busy="true"
          aria-label="正在读取成交流水"
        >
          {[0, 1, 2, 3, 4].map(index => (
            <div
              key={index}
              className="motion-skeleton h-10 w-full rounded-lg"
            />
          ))}
        </div>
      ) : tradeView.phase === 'error' ? null : rows.length === 0 ? (
        trades.length > 0 && hasFilter ? (
          <Empty description="当前筛选没有流水">
            <Button
              onClick={() => {
                onStrategyChange('all');
                setSideFilter('all');
              }}
            >
              清除筛选
            </Button>
          </Empty>
        ) : (
          <Empty description="还没有成交流水。保存策略后，可在档位表中记录每一笔买入与卖出。" />
        )
      ) : (
        <Table
          size="middle"
          rowKey="key"
          loading={Boolean(loading)}
          columns={columns}
          dataSource={rows}
          pagination={{ pageSize: 20, hideOnSinglePage: true }}
          scroll={{ x: 960 }}
        />
      )}
      {onEdit ? (
        <GridTradeEntryModal
          open={editModalOpen}
          loading={editSubmitting}
          defaults={editDefaults}
          onCancel={closeEditModal}
          afterClose={clearEditState}
          onSubmit={handleEditSubmit}
        />
      ) : null}
    </Space>
  );
}
