import {
  buildTimeAxisTicks,
  formatTimeAxisTick,
  isoDateToShanghaiMs,
  shanghaiMsToIsoDate,
  timeAxisDomain,
  timeAxisSpansCalendarYears,
  timestampsSpanCalendarYears,
} from '@/lib/family-finance/chart-time-axis';

const SPARSE_SNAPSHOT_DATES = [
  '2026-07-22',
  '2026-07-23',
  '2026-07-24',
  '2026-07-27',
  '2026-07-28',
  '2027-01-01',
  '2027-01-02',
] as const;

describe('isoDateToShanghaiMs', () => {
  it('按东八区日历日往返，不因 UTC 偏移错日', () => {
    const ms = isoDateToShanghaiMs('2026-07-22');
    expect(shanghaiMsToIsoDate(ms)).toBe('2026-07-22');
    expect(shanghaiMsToIsoDate(isoDateToShanghaiMs('2027-01-02'))).toBe(
      '2027-01-02'
    );
  });

  it('非法日期返回 NaN', () => {
    expect(Number.isNaN(isoDateToShanghaiMs('07/22'))).toBe(true);
  });
});

describe('timeAxisSpansCalendarYears', () => {
  it('跨年区间需要带年份', () => {
    expect(
      timeAxisSpansCalendarYears(
        isoDateToShanghaiMs('2026-07-22'),
        isoDateToShanghaiMs('2027-01-02')
      )
    ).toBe(true);
  });

  it('同一自然年不带年份', () => {
    expect(
      timeAxisSpansCalendarYears(
        isoDateToShanghaiMs('2026-07-22'),
        isoDateToShanghaiMs('2026-10-01')
      )
    ).toBe(false);
  });

  it('单日 1 月 1 日不因 domain 外扩被误判为跨年', () => {
    expect(
      timestampsSpanCalendarYears([isoDateToShanghaiMs('2027-01-01')])
    ).toBe(false);
  });
});

describe('formatTimeAxisTick', () => {
  it('同年沿用 MM/DD', () => {
    expect(
      formatTimeAxisTick(isoDateToShanghaiMs('2026-07-22'), false)
    ).toBe('07/22');
  });

  it('跨年刻度带上年份，避免 01/02 分不清哪一年', () => {
    expect(
      formatTimeAxisTick(isoDateToShanghaiMs('2027-01-02'), true)
    ).toBe('2027/01/02');
  });
});

describe('buildTimeAxisTicks', () => {
  it('稀疏快照按真实时间落点，七月末到元旦不再被挤成相邻两格', () => {
    const timestamps = SPARSE_SNAPSHOT_DATES.map(isoDateToShanghaiMs);
    const start = timestamps[0];
    const julyEnd = isoDateToShanghaiMs('2026-07-28');
    const newYear = isoDateToShanghaiMs('2027-01-01');
    const end = timestamps[timestamps.length - 1];

    const categoryGap = 1 / (SPARSE_SNAPSHOT_DATES.length - 1);
    const timeGap = (newYear - julyEnd) / (end - start);
    expect(timeGap).toBeGreaterThan(categoryGap * 4);

    const ticks = buildTimeAxisTicks(timestamps);
    expect(ticks[0]).toBe(start);
    expect(ticks[ticks.length - 1]).toBe(end);
    expect(ticks.length).toBeGreaterThanOrEqual(4);
    expect(ticks.length).toBeLessThanOrEqual(7);

    const julyShare = (julyEnd - start) / (end - start);
    const tickShares = ticks.map(tick => (tick - start) / (end - start));
    const ticksAfterJuly = tickShares.filter(share => share > julyShare + 0.05);
    expect(ticksAfterJuly.length).toBeGreaterThanOrEqual(2);
  });

  it('近 90 天窗口刻度落在窗口首尾之间', () => {
    const timestamps = ['2026-10-04', '2026-11-18', '2027-01-02'].map(
      isoDateToShanghaiMs
    );
    const ticks = buildTimeAxisTicks(timestamps);
    expect(shanghaiMsToIsoDate(ticks[0])).toBe('2026-10-04');
    expect(shanghaiMsToIsoDate(ticks[ticks.length - 1])).toBe('2027-01-02');
  });
});

describe('timeAxisDomain', () => {
  it('多日序列取首尾时间戳', () => {
    const timestamps = SPARSE_SNAPSHOT_DATES.map(isoDateToShanghaiMs);
    expect(timeAxisDomain(timestamps)).toEqual([
      timestamps[0],
      timestamps[timestamps.length - 1],
    ]);
  });

  it('单日序列向两侧各扩一天，避免数轴塌缩', () => {
    const only = isoDateToShanghaiMs('2027-01-02');
    const [min, max] = timeAxisDomain([only]);
    expect(max - min).toBe(2 * 86_400_000);
    expect(shanghaiMsToIsoDate(min)).toBe('2027-01-01');
    expect(shanghaiMsToIsoDate(max)).toBe('2027-01-03');
  });
});
