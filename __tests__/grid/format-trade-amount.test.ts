import { formatTradeAmount } from '@/lib/grid/format-trade-amount';

describe('formatTradeAmount', () => {
  it('应格式化价×量为两位小数', () => {
    expect(formatTradeAmount(0.823, 6300)).toBe('5,184.90');
  });

  it('整数金额也恒补两位小数，与流水页展示一致', () => {
    expect(formatTradeAmount(2, 222)).toBe('444.00');
    expect(formatTradeAmount(1, 1000)).toBe('1,000.00');
  });

  it('无效输入应显示破折号', () => {
    expect(formatTradeAmount(undefined, 6300)).toBe('—');
    expect(formatTradeAmount(0.823, 0)).toBe('—');
  });
});
