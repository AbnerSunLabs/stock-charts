'use client';

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { Select } from 'antd';

import { buildFiscalNodeDrilldown } from '@/lib/real-estate/fiscal-drilldown';
import {
  ANNUAL_FISCAL_DATA,
  buildFiscalSankeyData,
  findFiscalRecord,
  getFiscalYearSummary,
  type FiscalSankeyGraph,
  type FiscalSankeyLink,
  type FiscalSankeyMode,
  type FiscalSankeyNode,
} from '@/lib/real-estate/national-fiscal-data';

import { FiscalDrilldownPanel } from './fiscal-drilldown-panel';
import { RealEstateChartCard } from './real-estate-chart-card';
import { RealEstateTooltipCard, formatSignedPct, signedTone } from './tooltip-card';

export const NATIONAL_FISCAL_SANKEY_ANCHOR = 'nationalFiscalSankeyHeading';
export const NATIONAL_FISCAL_SANKEY_TITLE = '国家财政收支结构';

const AVAILABLE_YEARS = [...ANNUAL_FISCAL_DATA].map((r) => r.year).reverse();
const LATEST_YEAR = AVAILABLE_YEARS[0];
const YEAR_OPTIONS = AVAILABLE_YEARS.map((yr) => ({ value: yr, label: `${yr} 年` }));
const INT_FORMAT = new Intl.NumberFormat('zh-CN');

const SVG_WIDTH = 1080;
const BAR_WIDTH = 12;
const CENTER_BAR_WIDTH = 14;
const LEFT_GUTTER = 264;
const RIGHT_GUTTER = 282;

type HoverTarget =
  | { kind: 'node'; index: number; clientX: number; clientY: number }
  | { kind: 'link'; index: number; source: number; target: number; clientX: number; clientY: number }
  | null;

interface LayoutNode {
  index: number;
  node: FiscalSankeyNode;
  x: number;
  y: number;
  width: number;
  height: number;
  labelY: number;
}

interface LayoutLink {
  index: number;
  link: FiscalSankeyLink;
  gradientId: string;
  sourceColor: string;
  targetColor: string;
  path: string;
}

interface SankeyLayout {
  width: number;
  height: number;
  nodes: LayoutNode[];
  links: LayoutLink[];
}

function formatYi(val: number): string {
  return `${INT_FORMAT.format(Math.round(val))} 亿元`;
}

function formatWanYi(val: number, signed = false): string {
  const num = (val / 10000).toFixed(2);
  if (signed && val > 0) return `+${num} 万亿元`;
  return `${num} 万亿元`;
}

function formatCompactAmount(val: number): string {
  return val >= 10000 ? `${(val / 10000).toFixed(2)} 万亿` : `${INT_FORMAT.format(Math.round(val))} 亿`;
}

function formatYoyText(yoy: number | null, yoyLabel?: string): string {
  if (yoyLabel) return yoyLabel;
  return formatSignedPct(yoy);
}

/** 对同列标签做垂直防重叠微调，保证条带严格按比例的同时小项文字绝不相互遮挡。 */
function resolveLabelYs(rawYs: number[], minPitch: number, minY: number, maxY: number): number[] {
  const out = [...rawYs];
  for (let i = 1; i < out.length; i += 1) {
    if (out[i] - out[i - 1] < minPitch) {
      out[i] = out[i - 1] + minPitch;
    }
  }
  const lastIdx = out.length - 1;
  if (lastIdx >= 0 && out[lastIdx] > maxY) {
    out[lastIdx] = maxY;
    for (let i = lastIdx - 1; i >= 0; i -= 1) {
      if (out[i + 1] - out[i] < minPitch) {
        out[i] = out[i + 1] - minPitch;
      }
    }
  }
  if (out.length > 0 && out[0] < minY) {
    const shift = minY - out[0];
    for (let i = 0; i < out.length; i += 1) {
      out[i] += shift;
    }
  }
  return out;
}

function buildRibbonPath(
  x0: number,
  y0Top: number,
  y0Bottom: number,
  x1: number,
  y1Top: number,
  y1Bottom: number
): string {
  const cx = (x0 + x1) / 2;
  return [
    `M${x0.toFixed(1)},${y0Top.toFixed(1)}`,
    `C${cx.toFixed(1)},${y0Top.toFixed(1)} ${cx.toFixed(1)},${y1Top.toFixed(1)} ${x1.toFixed(1)},${y1Top.toFixed(1)}`,
    `L${x1.toFixed(1)},${y1Bottom.toFixed(1)}`,
    `C${cx.toFixed(1)},${y1Bottom.toFixed(1)} ${cx.toFixed(1)},${y0Bottom.toFixed(1)} ${x0.toFixed(1)},${y0Bottom.toFixed(1)}`,
    'Z',
  ].join(' ');
}

function layoutProportionalColumn(
  entries: Array<{ index: number; node: FiscalSankeyNode }>,
  x: number,
  scale: number,
  gap: number,
  svgHeight: number,
  padY: number
): LayoutNode[] {
  const rawHeights = entries.map((e) => Math.max(e.node.amount * scale, 2));
  const totalHeight =
    rawHeights.reduce((acc, h) => acc + h, 0) + Math.max(0, entries.length - 1) * gap;
  let cursor = (svgHeight - totalHeight) / 2;

  const laid = entries.map((entry, idx) => {
    const h = rawHeights[idx];
    const item: LayoutNode = {
      index: entry.index,
      node: entry.node,
      x,
      y: cursor,
      width: BAR_WIDTH,
      height: h,
      labelY: cursor + h / 2,
    };
    cursor += h + gap;
    return item;
  });

  const resolvedYs = resolveLabelYs(
    laid.map((n) => n.labelY),
    16,
    padY + 6,
    svgHeight - padY - 6
  );
  return laid.map((n, idx) => ({ ...n, labelY: resolvedYs[idx] }));
}

/** 社区经典等比例桑基图布局：三列共享同一资金比例尺，条带等宽无失真，渐变平滑过渡。 */
function computeCommunitySankeyLayout(
  graph: FiscalSankeyGraph,
  mode: FiscalSankeyMode,
  year: number
): SankeyLayout {
  const height = mode === 'category' ? 600 : 340;
  const padY = 20;
  const gap = mode === 'category' ? 9 : 22;

  const leftEntries = graph.nodes.map((node, index) => ({ index, node })).filter((e) => e.node.depth === 0);
  const centerEntry = graph.nodes.map((node, index) => ({ index, node })).find((e) => e.node.depth === 1);
  const rightEntries = graph.nodes.map((node, index) => ({ index, node })).filter((e) => e.node.depth === 2);

  const totalFlow = centerEntry?.node.amount ?? 1;
  const maxNodes = Math.max(leftEntries.length, rightEntries.length, 1);
  const usableHeight = height - padY * 2;
  const maxGapTotal = Math.max(0, maxNodes - 1) * gap;
  const scale = Math.max(0.0001, (usableHeight - maxGapTotal) / totalFlow);

  const leftX = LEFT_GUTTER;
  const rightX = SVG_WIDTH - RIGHT_GUTTER - BAR_WIDTH;
  const centerX = Math.round((leftX + BAR_WIDTH + rightX) / 2 - CENTER_BAR_WIDTH / 2);

  const leftNodes = layoutProportionalColumn(leftEntries, leftX, scale, gap, height, padY);
  const rightNodes = layoutProportionalColumn(rightEntries, rightX, scale, gap, height, padY);

  const centerHeight = totalFlow * scale;
  const centerY = (height - centerHeight) / 2;
  const centerNode: LayoutNode | null = centerEntry
    ? {
        index: centerEntry.index,
        node: centerEntry.node,
        x: centerX,
        y: centerY,
        width: CENTER_BAR_WIDTH,
        height: centerHeight,
        labelY: centerY + centerHeight / 2,
      }
    : null;

  const nodeByIdx = new Map<number, LayoutNode>();
  for (const n of [...leftNodes, ...(centerNode ? [centerNode] : []), ...rightNodes]) {
    nodeByIdx.set(n.index, n);
  }

  let centerLeftCursor = centerY;
  let centerRightCursor = centerY;

  const links: LayoutLink[] = graph.links.map((link, index) => {
    const src = nodeByIdx.get(link.source);
    const tgt = nodeByIdx.get(link.target);
    if (!src || !tgt) {
      return { index, link, gradientId: `sk-g-${year}-${index}`, sourceColor: link.color, targetColor: link.color, path: '' };
    }
    const bandH = link.value * scale;
    const gradientId = `sk-g-${year}-${mode}-${index}`;

    if (src.node.depth === 0) {
      const y1Top = centerLeftCursor;
      const y1Bottom = centerLeftCursor + bandH;
      centerLeftCursor = y1Bottom;
      return {
        index,
        link,
        gradientId,
        sourceColor: src.node.color,
        targetColor: tgt.node.color,
        path: buildRibbonPath(src.x + src.width, src.y, src.y + src.height, tgt.x, y1Top, y1Bottom),
      };
    }
    const y0Top = centerRightCursor;
    const y0Bottom = centerRightCursor + bandH;
    centerRightCursor = y0Bottom;
    return {
      index,
      link,
      gradientId,
      sourceColor: src.node.color,
      targetColor: tgt.node.color,
      path: buildRibbonPath(src.x + src.width, y0Top, y0Bottom, tgt.x, tgt.y, tgt.y + tgt.height),
    };
  });

  return {
    width: SVG_WIDTH,
    height,
    nodes: [...leftNodes, ...(centerNode ? [centerNode] : []), ...rightNodes],
    links,
  };
}

function isLinkHighlighted(hover: HoverTarget, link: LayoutLink): boolean {
  if (!hover) return false;
  if (hover.kind === 'link') return hover.index === link.index;
  return hover.index === link.link.source || hover.index === link.link.target;
}

function isNodeDimmed(hover: HoverTarget, nodeIndex: number, links: FiscalSankeyLink[]): boolean {
  if (!hover) return false;
  if (hover.kind === 'link') return nodeIndex !== hover.source && nodeIndex !== hover.target;
  if (hover.index === nodeIndex) return false;
  return !links.some(
    (l) => (l.source === hover.index && l.target === nodeIndex) || (l.target === hover.index && l.source === nodeIndex)
  );
}

function renderHoverTooltip(year: number, hover: HoverTarget, graph: FiscalSankeyGraph) {
  if (!hover) return null;
  if (hover.kind === 'link') {
    const link = graph.links[hover.index];
    if (!link) return null;
    return (
      <RealEstateTooltipCard
        title={`${link.sourceName} → ${link.targetName}`}
        date={`${year} 年`}
        rows={[
          { label: '资金规模', value: formatYi(link.value), color: link.color },
          { label: '所属预算', value: link.budgetLabel },
          { label: '占财政总盘', value: `${link.shareOfFlow.toFixed(1)}%` },
          ...(link.yoy != null || link.yoyLabel
            ? [{ label: '官方同比', value: formatYoyText(link.yoy, link.yoyLabel), tone: signedTone(link.yoy) }]
            : []),
        ]}
        note={link.note}
      />
    );
  }
  const node = graph.nodes[hover.index];
  if (!node) return null;
  return (
    <RealEstateTooltipCard
      title={node.name}
      date={`${year} 年`}
      rows={[
        { label: '资金规模', value: formatYi(node.amount), color: node.color },
        { label: '所属预算', value: node.budgetLabel },
        { label: '占财政总盘', value: `${node.shareOfFlow.toFixed(1)}%` },
        ...(node.yoy != null || node.yoyLabel
          ? [{ label: '官方同比', value: formatYoyText(node.yoy, node.yoyLabel), tone: signedTone(node.yoy) }]
          : []),
      ]}
      note={node.note}
    />
  );
}

function computeTooltipPosition(
  hover: HoverTarget,
  containerRect: DOMRect | null
): { left: number; top: number } | null {
  if (!hover || !containerRect) return null;
  const relX = hover.clientX - containerRect.left;
  const relY = hover.clientY - containerRect.top;
  const maxW = Math.min(260, Math.max(180, containerRect.width - 16));
  const flipLeft = relX > containerRect.width - maxW - 24;
  const rawLeft = flipLeft ? relX - maxW - 12 : relX + 16;
  const maxLeft = Math.max(8, containerRect.width - maxW - 8);
  return {
    left: Math.min(Math.max(8, rawLeft), maxLeft),
    top: Math.max(8, Math.min(Math.max(8, containerRect.height - 170), relY - 24)),
  };
}

/** 全国层：年度国家财政收支结构桑基图（2012–2025 年，社区经典等比例渐变流向展示）。 */
export function NationalFiscalSankeyChart() {
  const [selectedYear, setSelectedYear] = useState<number>(LATEST_YEAR);
  const [mode, setMode] = useState<FiscalSankeyMode>('category');
  const [hover, setHover] = useState<HoverTarget>(null);
  const [selectedNodeKey, setSelectedNodeKey] = useState<string | null>(null);
  const [openedByKeyboard, setOpenedByKeyboard] = useState<boolean>(false);
  const [stageRect, setStageRect] = useState<DOMRect | null>(null);
  const nodeRefs = useRef<Map<string, SVGGElement>>(new Map());
  const restoreFocusKeyRef = useRef<string | null>(null);

  const record = useMemo(() => findFiscalRecord(selectedYear), [selectedYear]);
  const summary = useMemo(() => getFiscalYearSummary(record), [record]);
  const graph = useMemo(() => buildFiscalSankeyData(record, mode), [record, mode]);
  const layout = useMemo(
    () => computeCommunitySankeyLayout(graph, mode, record.year),
    [graph, mode, record.year]
  );
  const drilldownDetail = useMemo(
    () =>
      selectedNodeKey
        ? buildFiscalNodeDrilldown(record.year, mode, selectedNodeKey)
        : null,
    [record.year, mode, selectedNodeKey]
  );

  useEffect(() => {
    if (!drilldownDetail && restoreFocusKeyRef.current) {
      const targetKey = restoreFocusKeyRef.current;
      restoreFocusKeyRef.current = null;
      nodeRefs.current.get(targetKey)?.focus({ preventScroll: true });
    }
  }, [drilldownDetail]);

  const tooltipPos = computeTooltipPosition(hover, stageRect);

  const openNodeDrilldown = (node: FiscalSankeyNode, byKeyboard = false) => {
    setHover(null);
    setOpenedByKeyboard(byKeyboard);
    setSelectedNodeKey(node.depth === 1 ? 'pool' : node.name);
  };

  const closeNodeDrilldown = () => {
    restoreFocusKeyRef.current = drilldownDetail?.stableKey ?? selectedNodeKey;
    setOpenedByKeyboard(false);
    setSelectedNodeKey(null);
  };

  const handleNodeKeyDown = (e: KeyboardEvent<SVGGElement>, node: FiscalSankeyNode) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openNodeDrilldown(node, true);
    }
  };

  const handleMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    if (!hover) return;
    setStageRect(e.currentTarget.getBoundingClientRect());
    setHover({ ...hover, clientX: e.clientX, clientY: e.clientY });
  };

  return (
    <RealEstateChartCard
      anchorId={NATIONAL_FISCAL_SANKEY_ANCHOR}
      title={NATIONAL_FISCAL_SANKEY_TITLE}
      subtitle="全国财政收入来源与支出流向桑基图（一般公共预算、政府性基金预算与国有资本经营预算，亿元）"
      asOfDate={`${record.year}-12`}
      controls={
        <>
          <Select<number>
            aria-label="财政收支年份"
            value={selectedYear}
            options={
              drilldownDetail
                ? YEAR_OPTIONS.map((opt) => ({
                    ...opt,
                    disabled: !drilldownDetail.history.some(
                      (h) => h.year === opt.value && h.amount != null
                    ),
                  }))
                : YEAR_OPTIONS
            }
            virtual={false}
            style={{ width: 108 }}
            onChange={(val) => {
              setSelectedYear(val);
              setHover(null);
              if (selectedNodeKey && !buildFiscalNodeDrilldown(val, mode, selectedNodeKey)) {
                setSelectedNodeKey(null);
              }
            }}
          />
          <div className="re-segmented" role="group" aria-label="桑基图流向视角">
            <button
              type="button"
              className="re-seg-btn"
              aria-pressed={mode === 'category'}
              onClick={() => {
                setMode('category');
                setHover(null);
                setSelectedNodeKey(null);
              }}
            >
              按税种与科目
            </button>
            <button
              type="button"
              className="re-seg-btn"
              aria-pressed={mode === 'tier'}
              onClick={() => {
                setMode('tier');
                setHover(null);
                setSelectedNodeKey(null);
              }}
            >
              按中央与地方
            </button>
          </div>
        </>
      }
      notes={
        <>
          <p>
            数据全部取自财政部国库司历年《年度财政收支情况》执行快报，覆盖 2012–2025 年共 14 个完整年度。
            左侧展示各税种、非税、国有土地使用权出让收入及广义财政赤字/举债补口，中间汇聚为全国财政总盘（含一般公共预算、政府性基金预算及 2015 年起单列的国有资本经营预算），右侧流向各主要支出科目，左右严格守恒。
          </p>
          <p>
            出口退税在财政账务上作冲减收入处理，桑基图左侧以「增值税及进口净额」（国内增值税 + 进口增消税 − 出口退税）呈现以保证流量非负，悬停该节点可查看分项构成；
            社会保险基金预算含一般公共预算对社保基金的财政补贴，为避免重复计算不直接叠加进本图总盘。
          </p>
          <p>
            <a
              className="re-source-link"
              href={record.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              财政部 · {record.year} 年财政收支情况原文
            </a>
          </p>
        </>
      }
    >
      {drilldownDetail ? (
        <FiscalDrilldownPanel
          detail={drilldownDetail}
          autoFocusClose={openedByKeyboard}
          onBack={closeNodeDrilldown}
          onSelectYear={(yr) => setSelectedYear(yr)}
        />
      ) : (
        <>
          <div className="re-kpi-grid">
            <div className="re-kpi-card">
              <span className="re-meta">{record.year} 年财政总收入（{summary.budgetCount} 本预算）</span>
              <span className="re-kpi-val">{formatWanYi(summary.totalRevenue)}</span>
              <span className="re-meta">
                地方本级占 {summary.localRevenueSharePct.toFixed(1)}% · 中央占 {summary.centralRevenueSharePct.toFixed(1)}%
              </span>
            </div>
            <div className="re-kpi-card">
              <span className="re-meta">{record.year} 年财政总支出（{summary.budgetCount} 本预算）</span>
              <span className="re-kpi-val">{formatWanYi(summary.totalExpenditure)}</span>
              <span className="re-meta">
                地方占 {summary.localExpenditureSharePct.toFixed(1)}% · 中央本级占 {summary.centralExpenditureSharePct.toFixed(1)}%
              </span>
            </div>
            <div className="re-kpi-card">
              <span className="re-meta">国有土地出让收入</span>
              <span className="re-kpi-val">{formatYi(summary.landRevenue)}</span>
              <span className="re-meta">
                同比 {formatSignedPct(summary.landRevenueYoy)} · 占总收入 {summary.landRevenueShareOfTotalPct.toFixed(1)}%
              </span>
            </div>
            <div className="re-kpi-card">
              <span className="re-meta">广义收支差额</span>
              <span className="re-kpi-val">{formatWanYi(summary.netBalance, true)}</span>
              <span className="re-meta">通过国债、专项债、特别国债与结转资金平衡</span>
            </div>
          </div>

          <div className="re-sankey-axis-head" aria-hidden="true">
            <span>资金来源（收入与举债补口）</span>
            <span>预算资金池</span>
            <span>资金去向（财政支出）</span>
          </div>
          <p className="re-sankey-hint" data-export-ignore="true">
            点击任意类目或流向条，可在本区域直接下钻查看细项拆解与 2012–2025 历年走势
          </p>

          <div
            className="re-sankey-stage"
            onMouseMove={handleMouseMove}
            onMouseLeave={() => setHover(null)}
          >
            <div className="re-sankey-scroll">
              <div className="re-sankey-canvas" style={{ height: layout.height }}>
                <svg
                  className="re-sankey-svg"
                  viewBox={`0 0 ${layout.width} ${layout.height}`}
                  preserveAspectRatio="xMidYMid meet"
                  role="group"
                  aria-label={`${record.year} 年全国财政收支结构桑基图`}
                >
                  <defs>
                    {layout.links.map((item) => (
                      <linearGradient key={item.gradientId} id={item.gradientId} x1="0%" y1="0%" x2="100%" y2="0%">
                        <stop offset="0%" stopColor={item.sourceColor} />
                        <stop offset="100%" stopColor={item.targetColor} />
                      </linearGradient>
                    ))}
                  </defs>
                  <g>
                    {layout.links.map((item) => {
                      const active = isLinkHighlighted(hover, item);
                      const opacity = hover ? (active ? 0.62 : 0.07) : 0.30;
                      return (
                        <path
                          key={`${item.link.source}-${item.link.target}`}
                          className="re-sankey-link"
                          d={item.path}
                          fill={`url(#${item.gradientId})`}
                          fillOpacity={opacity}
                          onMouseEnter={(e) => {
                            setStageRect(e.currentTarget.closest('.re-sankey-stage')?.getBoundingClientRect() ?? null);
                            setHover({
                              kind: 'link',
                              index: item.index,
                              source: item.link.source,
                              target: item.link.target,
                              clientX: e.clientX,
                              clientY: e.clientY,
                            });
                          }}
                          onMouseLeave={() => setHover(null)}
                          onClick={() => {
                            const srcNode = graph.nodes[item.link.source];
                            const tgtNode = graph.nodes[item.link.target];
                            const outerNode = srcNode?.depth === 1 ? tgtNode : srcNode;
                            if (outerNode) openNodeDrilldown(outerNode);
                          }}
                        />
                      );
                    })}
                  </g>
                  <g>
                    {layout.nodes.map((item) => {
                      const { node, x, y, width, height, labelY } = item;
                      const dimmed = isNodeDimmed(hover, item.index, graph.links);
                      const isLeft = node.depth === 0;
                      const isMiddle = node.depth === 1;
                      const nodeKey = isMiddle ? 'pool' : node.name;
                      return (
                        <g
                          key={node.name}
                          ref={(el) => {
                            if (el) nodeRefs.current.set(nodeKey, el);
                            else nodeRefs.current.delete(nodeKey);
                          }}
                          role="button"
                          tabIndex={0}
                          aria-label={`查看${node.name}下钻详情`}
                          className="re-sankey-node"
                          opacity={dimmed ? 0.25 : 1}
                          onMouseEnter={(e) => {
                            setStageRect(e.currentTarget.closest('.re-sankey-stage')?.getBoundingClientRect() ?? null);
                            setHover({ kind: 'node', index: item.index, clientX: e.clientX, clientY: e.clientY });
                          }}
                          onMouseLeave={() => setHover(null)}
                          onClick={() => openNodeDrilldown(node)}
                          onKeyDown={(e) => handleNodeKeyDown(e, node)}
                        >
                          <rect x={x} y={y} width={width} height={height} rx={3} fill={node.color} />
                          {isMiddle ? (
                            <text x={x + width / 2} y={labelY} textAnchor="middle" className="re-sankey-label">
                              <tspan x={x + width / 2} dy="-0.32em" className="re-sankey-label-name">
                                {node.name}
                              </tspan>
                              <tspan x={x + width / 2} dy="1.4em" className="re-sankey-label-val">
                                {formatCompactAmount(node.amount)}
                              </tspan>
                            </text>
                          ) : (
                            <text
                              x={isLeft ? x - 10 : x + width + 10}
                              y={labelY}
                              dy="0.35em"
                              textAnchor={isLeft ? 'end' : 'start'}
                              className="re-sankey-label"
                            >
                              <tspan className="re-sankey-label-name">{node.name}</tspan>
                              <tspan className="re-sankey-label-val">
                                {`  ${formatCompactAmount(node.amount)}（${node.shareOfFlow.toFixed(1)}%）`}
                              </tspan>
                            </text>
                          )}
                        </g>
                      );
                    })}
                  </g>
                </svg>
              </div>
            </div>
            {hover && tooltipPos ? (
              <div
                className="re-sankey-tooltip-layer"
                style={{ left: tooltipPos.left, top: tooltipPos.top }}
              >
                {renderHoverTooltip(record.year, hover, graph)}
              </div>
            ) : null}
          </div>
        </>
      )}
    </RealEstateChartCard>
  );
}
