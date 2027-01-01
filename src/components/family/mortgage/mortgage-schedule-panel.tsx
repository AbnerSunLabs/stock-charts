'use client';

import { useEffect, useMemo, useState } from 'react';
import { Button, Card, Collapse, Segmented, Select, Space, Table, Tag } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type {
  AppliedMortgageSimulation,
  CombinedMonthlyRow,
  LoanMode,
  PortfolioSimulation,
  PrepaymentStrategy,
  TrackScheduleRow,
} from '@/types/family-mortgage';
import { buildCombinedMonthlyRows } from '@/lib/family-finance/mortgage-engine';
import { formatRatePct, round2, ymKey } from '@/lib/family-finance/mortgage-date';
import { HelpTooltip } from '@/components/shared/help-tooltip';
import { FamilyAmountText } from '@/components/family/family-amount-text';

type ScheduleView = 'combined' | 'commercial' | 'provident';

interface MortgageSchedulePanelProps {
  loanMode: LoanMode;
  portfolio: PortfolioSimulation;
  todayDate: string;
  appliedSimulation?: AppliedMortgageSimulation | null;
  onChangeSimulationStrategy?: (strategy: PrepaymentStrategy) => void;
}

/** 渲染合并明细单月展开后的商贷 / 公积金逐笔细目。 */
function CombinedExpandedDetail({
  row,
  simDate,
}: {
  row: CombinedMonthlyRow;
  simDate: string | null;
}) {
  const entries: Array<{ label: string; color: string; item: TrackScheduleRow }> = [
    ...row.commRows.map(item => ({ label: '商贷', color: 'geekblue', item })),
    ...row.fundRows.map(item => ({ label: '公积金', color: 'green', item })),
  ];

  return (
    <div className="space-y-2 py-1 text-xs">
      {entries.map((entry, idx) => (
        <div
          key={`${entry.label}-${entry.item.date}-${entry.item.type}-${idx}`}
          className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-slate-50/80 px-3 py-1.5"
        >
          <Space size={6} wrap>
            <Tag color={entry.color} className="m-0">
              {entry.label}
            </Tag>
            <span className="font-mono text-slate-600">{entry.item.date}</span>
            {entry.item.type === 'prepayment' ? (
              <>
                <Tag color="gold" className="m-0">
                  {entry.item.isPayoff ? '提前结清' : '提前还本'}
                </Tag>
                {simDate && entry.item.date === simDate ? (
                  <Tag color="geekblue" className="m-0">
                    测算
                  </Tag>
                ) : null}
              </>
            ) : (
              <span className="text-slate-400">第 {entry.item.period} 期</span>
            )}
            <span className="text-slate-500">
              期末利率 {formatRatePct(entry.item.ratePct)}
            </span>
          </Space>
          <Space size={16} wrap className="tabular-nums text-slate-700">
            <span>
              本息 <FamilyAmountText amount={entry.item.payment} />
            </span>
            <span>
              本金 <FamilyAmountText amount={entry.item.principal} />
            </span>
            <span>
              利息 <FamilyAmountText amount={entry.item.interest} />
            </span>
            <span>
              剩余本金 <FamilyAmountText amount={entry.item.remainingPrincipal} />
            </span>
          </Space>
        </div>
      ))}
    </div>
  );
}

/** 逐期还款明细表与口径说明折叠区。 */
export function MortgageSchedulePanel({
  loanMode,
  portfolio,
  todayDate,
  appliedSimulation = null,
  onChangeSimulationStrategy,
}: MortgageSchedulePanelProps) {
  const [view, setView] = useState<ScheduleView>('combined');
  const [yearFilter, setYearFilter] = useState<string>('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(24);
  const currentYM = ymKey(todayDate);
  const simYM = appliedSimulation ? ymKey(appliedSimulation.date) : null;
  const simDate = appliedSimulation ? appliedSimulation.date : null;
  const simTotalYuan = appliedSimulation
    ? round2(appliedSimulation.commYuan + appliedSimulation.fundYuan)
    : 0;

  const effectiveView: ScheduleView =
    loanMode === 'commercial'
      ? 'commercial'
      : loanMode === 'provident'
        ? 'provident'
        : view;

  const combinedRows = useMemo(
    () => buildCombinedMonthlyRows(portfolio),
    [portfolio]
  );

  const singleRows = useMemo<TrackScheduleRow[]>(() => {
    if (effectiveView === 'commercial') return portfolio.commSim?.rows ?? [];
    if (effectiveView === 'provident') return portfolio.fundSim?.rows ?? [];
    return [];
  }, [effectiveView, portfolio]);

  const years = useMemo(() => {
    const set = new Set<string>();
    const list = effectiveView === 'combined' ? combinedRows : singleRows;
    list.forEach(r => set.add(r.ym.slice(0, 4)));
    return Array.from(set).sort();
  }, [effectiveView, combinedRows, singleRows]);

  // 缩短期限或修改年限导致当前选中年份消失时自动复位为「全部年份」
  useEffect(() => {
    if (yearFilter !== 'all' && !years.includes(yearFilter)) {
      setYearFilter('all');
      setPage(1);
    }
  }, [yearFilter, years]);

  const filteredCombined = useMemo(
    () =>
      yearFilter === 'all'
        ? combinedRows
        : combinedRows.filter(r => r.ym.startsWith(yearFilter)),
    [combinedRows, yearFilter]
  );

  const filteredSingle = useMemo(
    () =>
      yearFilter === 'all'
        ? singleRows
        : singleRows.filter(r => r.ym.startsWith(yearFilter)),
    [singleRows, yearFilter]
  );

  const handleJumpToday = () => {
    setYearFilter('all');
    const list = effectiveView === 'combined' ? combinedRows : singleRows;
    const idx = list.findIndex(r => r.ym >= currentYM);
    if (idx >= 0) {
      setPage(Math.floor(idx / pageSize) + 1);
    } else {
      setPage(1);
    }
  };

  const combinedColumns: ColumnsType<CombinedMonthlyRow> = [
    {
      title: '期次',
      dataIndex: 'index',
      width: 68,
      render: (v: number) => <span className="font-mono text-slate-500">{v}</span>,
    },
    {
      title: '月份',
      dataIndex: 'ym',
      width: 210,
      render: (ym: string, row) => (
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
          <span className="font-mono font-medium text-slate-800">{ym}</span>
          {ym === currentYM ? (
            <Tag color="blue" className="m-0">
              本月
            </Tag>
          ) : null}
          {row.hasPrepay ? (
            <Tag color="gold" className="m-0">
              提前还
            </Tag>
          ) : null}
          {simYM && ym === simYM && row.hasPrepay ? (
            <Tag color="geekblue" className="m-0">
              测算
            </Tag>
          ) : null}
          {row.hasRateChange ? (
            <Tag color="purple" className="m-0">
              调息
            </Tag>
          ) : null}
        </span>
      ),
    },
    {
      title: '当月实付',
      dataIndex: 'payment',
      align: 'right',
      render: (v: number) => <FamilyAmountText amount={v} className="font-medium" />,
    },
    {
      title: '偿还本金',
      dataIndex: 'principal',
      align: 'right',
      render: (v: number) => <FamilyAmountText amount={v} />,
    },
    {
      title: '偿还利息',
      dataIndex: 'interest',
      align: 'right',
      render: (v: number) => <FamilyAmountText amount={v} />,
    },
    {
      title: '月末剩余本金',
      dataIndex: 'remainingPrincipal',
      align: 'right',
      render: (v: number) => <FamilyAmountText amount={v} className="text-slate-600" />,
    },
  ];

  const singleColumns: ColumnsType<TrackScheduleRow> = [
    {
      title: '期次',
      dataIndex: 'period',
      width: 96,
      render: (v: number, row) =>
        row.type === 'prepayment' ? (
          <span className="inline-flex items-center gap-1 whitespace-nowrap">
            <Tag color="gold" className="m-0">
              {row.isPayoff ? '结清' : '提前还'}
            </Tag>
            {simDate && row.date === simDate ? (
              <Tag color="geekblue" className="m-0">
                测算
              </Tag>
            ) : null}
          </span>
        ) : (
          <span className="font-mono whitespace-nowrap text-slate-500">
            第 {v} 期
          </span>
        ),
    },
    {
      title: '日期',
      dataIndex: 'date',
      width: 210,
      render: (date: string, row) => (
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
          <span className="font-mono font-medium text-slate-800">{date}</span>
          {row.ym === currentYM && row.type === 'payment' ? (
            <Tag color="blue" className="m-0">
              本月
            </Tag>
          ) : null}
          {row.hasRateChange ? (
            <Tag color="purple" className="m-0">
              调息
            </Tag>
          ) : null}
        </span>
      ),
    },
    {
      title: (
        <span className="inline-flex items-center gap-1">
          期末利率
          <HelpTooltip title="展示本期末计息使用的年利率，期中调息时按各段利率分别计息" />
        </span>
      ),
      dataIndex: 'ratePct',
      align: 'right',
      width: 108,
      render: (v: number) => <span className="tabular-nums">{formatRatePct(v)}</span>,
    },
    {
      title: '还款额',
      dataIndex: 'payment',
      align: 'right',
      render: (v: number) => <FamilyAmountText amount={v} className="font-medium" />,
    },
    {
      title: '偿还本金',
      dataIndex: 'principal',
      align: 'right',
      render: (v: number) => <FamilyAmountText amount={v} />,
    },
    {
      title: '偿还利息',
      dataIndex: 'interest',
      align: 'right',
      render: (v: number) => <FamilyAmountText amount={v} />,
    },
    {
      title: '剩余本金',
      dataIndex: 'remainingPrincipal',
      align: 'right',
      render: (v: number) => <FamilyAmountText amount={v} className="text-slate-600" />,
    },
  ];

  return (
    <div className="space-y-4">
      <Card
        className="family-finance-section-card"
        title={
          <span className="inline-flex items-center gap-2">
            <span>逐期还款明细</span>
            {appliedSimulation ? (
              <Tag
                color="geekblue"
                className="m-0 font-normal"
                data-testid="schedule-sim-badge"
              >
                含测算结果
              </Tag>
            ) : null}
          </span>
        }
        extra={
          <Space size={8} wrap>
            {loanMode === 'combo' ? (
              <Segmented
                size="small"
                value={effectiveView}
                onChange={v => {
                  setView(v as ScheduleView);
                  setYearFilter('all');
                  setPage(1);
                }}
                options={[
                  { label: '合并明细', value: 'combined' },
                  { label: '仅商贷', value: 'commercial' },
                  { label: '仅公积金', value: 'provident' },
                ]}
              />
            ) : null}
            <Select
              size="small"
              value={yearFilter}
              onChange={v => {
                setYearFilter(v);
                setPage(1);
              }}
              style={{ width: 108 }}
              options={[
                { label: '全部年份', value: 'all' },
                ...years.map(y => ({ label: `${y} 年`, value: y })),
              ]}
              aria-label="按年份筛选明细"
            />
            <Button size="small" onClick={handleJumpToday}>
              回到本月
            </Button>
          </Space>
        }
      >
        {appliedSimulation ? (
          <div
            data-testid="schedule-sim-bar"
            className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-indigo-200/80 bg-indigo-50/40 px-3.5 py-2 text-xs text-slate-700"
          >
            <span className="tabular-nums">
              已叠加测算：{appliedSimulation.date} 提前还本{' '}
              <strong className="text-indigo-700">
                <FamilyAmountText amount={simTotalYuan} />
              </strong>
              （
              {appliedSimulation.strategy === 'shorten_term'
                ? '缩短期限'
                : '减少月供'}
              ）
            </span>
            {appliedSimulation.sourceTab === 'compare' &&
            onChangeSimulationStrategy ? (
              <Segmented
                size="small"
                data-testid="schedule-sim-strategy-segmented"
                value={appliedSimulation.strategy}
                onChange={v =>
                  onChangeSimulationStrategy(v as PrepaymentStrategy)
                }
                options={[
                  { label: '减少月供', value: 'reduce_payment' },
                  { label: '缩短期限', value: 'shorten_term' },
                ]}
              />
            ) : null}
          </div>
        ) : null}

        {effectiveView === 'combined' ? (
          <Table<CombinedMonthlyRow>
            size="small"
            rowKey="ym"
            dataSource={filteredCombined}
            columns={combinedColumns}
            scroll={{ x: 'max-content' }}
            rowClassName={row =>
              row.ym === currentYM
                ? 'mortgage-row-current'
                : row.hasPrepay
                  ? 'mortgage-row-prepay'
                  : ''
            }
            expandable={{
              expandedRowRender: row => (
                <CombinedExpandedDetail row={row} simDate={simDate} />
              ),
              rowExpandable: row => row.commRows.length + row.fundRows.length > 0,
            }}
            pagination={{
              current: page,
              pageSize,
              showSizeChanger: true,
              pageSizeOptions: ['12', '24', '60'],
              showTotal: total => `共 ${total} 个还款月`,
              onChange: (nextPage, nextSize) => {
                setPage(nextPage);
                setPageSize(nextSize);
              },
            }}
          />
        ) : (
          <Table<TrackScheduleRow>
            size="small"
            rowKey={(row, idx) => `${row.type}-${row.date}-${row.period}-${idx ?? 0}`}
            dataSource={filteredSingle}
            columns={singleColumns}
            scroll={{ x: 'max-content' }}
            rowClassName={row =>
              row.ym === currentYM && row.type === 'payment'
                ? 'mortgage-row-current'
                : row.type === 'prepayment'
                  ? 'mortgage-row-prepay'
                  : ''
            }
            pagination={{
              current: page,
              pageSize,
              showSizeChanger: true,
              pageSizeOptions: ['12', '24', '60'],
              showTotal: total => `共 ${total} 条记录`,
              onChange: (nextPage, nextSize) => {
                setPage(nextPage);
                setPageSize(nextSize);
              },
            }}
          />
        )}
      </Card>

      <Collapse
        ghost
        size="small"
        items={[
          {
            key: 'algo',
            label: (
              <span className="text-xs font-medium text-slate-500">
                口径与算法说明
              </span>
            ),
            children: (
              <ul className="m-0 list-disc space-y-1.5 pl-4 text-xs leading-relaxed text-slate-500">
                <li>
                  <strong>计息口径（中国银行「还款当日结清利息」ACT/360）</strong>
                  ：放款日默认取首次扣款日减 1 个月；常规整月按年利率/12 计息，等额本息月供四舍五入至分；非扣款日提前还款时，当日同步结清自上期扣款日起按实际天数（年利率/360）计算的应计利息，下个扣款日仅收剩余天数利息。若其他银行采用「利息顺延至扣款日」或 ACT/365 口径，过渡月可能存在小幅差异，办理前请以贷款行 App 试算为准。
                </li>
                <li>
                  <strong>期中调息</strong>且期中没有提前还款时，按 30 天分段计息并用新利率重算月供。公积金从本期扣款日往前算新利率天数，商贷从上期扣款日往后算旧利率天数。
                </li>
                <li>
                  <strong>同日顺序与利率说明</strong>
                  ：同一天内按「利率调整生效 → 常规期次扣款 → 提前还款（按录入顺序）」执行；若调息落在扣款日当天，当期明细的「期末利率」展示的是本期采用的旧利率，新利率自该扣款日起对后续各期生效。
                </li>
                <li>
                  <strong>缩短期限</strong>
                  ：期中缩短期限时，当期扣款日先按生效月供完成过渡扣款，再按扣后剩余本金与后续利率重新确定到期期数；之后若再调息或减少月供，均以缩短后的期限为准，不会恢复原合同到期日。
                </li>
                <li>
                  <strong>组合贷独立建模</strong>
                  ：商贷与公积金分别按各自合同本金、年限、利率、扣款日与还款方式独立推演，再按自然月汇总合计月供与省息对比。
                </li>
              </ul>
            ),
          },
        ]}
      />
    </div>
  );
}
