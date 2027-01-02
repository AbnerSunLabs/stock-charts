/** @jest-environment node */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

describe('FamilyBalanceTrendChart source contract', () => {
  const source = readFileSync(
    join(process.cwd(), 'src/components/family/family-balance-trend-chart.tsx'),
    'utf8'
  );

  it('默认范围为近 90 天，并提供空态文案与 M1-M2 剪刀差同源图表契约', () => {
    expect(source).toContain("useState<BalanceTrendRange>('90d')");
    expect(source).toContain('暂无历史趋势，更新资产后将按日累计');
    expect(source).toContain('该范围内暂无数据');
    // 对齐 M1-M2 剪刀差：默认同时展示净资产阴影、总资产与总负债（不额外画 0 轴黑线）
    expect(source).toContain('netWorth: true');
    expect(source).toContain('totalAssets: true');
    expect(source).toContain('totalLiabilities: true');
    expect(source).not.toContain('SHARP_ZERO_LINE_PROPS');
    expect(source).toContain('computeZeroGradientOffset');
    expect(source).toContain('family-balance-trend-chart-body');
    expect(source).toContain('SHARP_GRID_PROPS');
    expect(source).toContain('family-editorial-segmented');
    expect(source).toContain('family-editorial-legend-btn');
    // 金额显隐：图表区由 FamilyChartAmountFade 统一原地淡切，不重挂载整图
    expect(source).toContain('FamilyChartAmountFade');
    expect(source).toContain('useFamilyAmountVisibility');
    expect(source).toContain('formatCny(row[item.key], { visible: amountsVisible })');
    // 防回退到 key={amountsVisible} 重挂载方案（图例点选状态会随之丢失）
    expect(source).not.toContain('key={amountsVisible');
    // 日频快照按真实时间比例排布，避免类目轴把稀疏日期等距拉开
    expect(source).toContain('type="number"');
    expect(source).toContain('scale="time"');
    expect(source).toContain('dataKey="timestamp"');
    expect(source).toContain('formatTimeAxisTick');
  });

  it('展示日期随上海今日同步，并以窗口最新日作为截至日与 KPI 时间标签', () => {
    expect(source).toContain('useState(() => shanghaiTodayIso())');
    expect(source).toContain('msUntilNextLocalMidnight');
    expect(source).toContain("document.addEventListener('visibilitychange'");
    expect(source).toContain("window.addEventListener('focus'");
    expect(source).toContain(
      'filtered.length > 0 ? filtered[filtered.length - 1].date : asOfDate'
    );
    expect(source).toContain('数据截至 ${latestDate}（日频快照）');
    expect(source).toContain('const dateTag = latest.date');
    expect(source).not.toContain('latestSnapshotDate');
    expect(source).not.toContain('useMemo(() => shanghaiTodayIso(), [])');
  });
});

describe('FamilyOverviewPage KPI trend layout contract', () => {
  const source = readFileSync(
    join(process.cwd(), 'src/components/family/family-overview-page.tsx'),
    'utf8'
  );

  it('总览 KPI 行挂载趋势图并并行拉取快照', () => {
    expect(source).toContain('FamilyBalanceTrendChart');
    expect(source).toContain('listBalanceSnapshots');
    expect(source).toContain('family-overview-kpi-stack');
    expect(source).toContain('lg={8}');
    expect(source).toContain('lg={16}');
  });
});
