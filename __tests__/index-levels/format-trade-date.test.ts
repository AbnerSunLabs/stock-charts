import { formatTradeDate } from '@/components/index-levels/format-trade-date';

describe('交易日展示格式', () => {
  it('ISO 连字符日期统一为斜杠 YYYY/MM/DD', () => {
    expect(formatTradeDate('2026-11-27')).toBe('2026/11/27');
    expect(formatTradeDate('2010-01-05')).toBe('2010/01/05');
  });

  it('非 ISO 输入原样返回，坏数据不加工', () => {
    expect(formatTradeDate('2026/11/27')).toBe('2026/11/27');
    expect(formatTradeDate('')).toBe('');
    expect(formatTradeDate('2026-1-5')).toBe('2026-1-5');
  });
});
