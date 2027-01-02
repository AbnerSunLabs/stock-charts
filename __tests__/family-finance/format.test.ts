import { formatCompactCny, formatCny, formatDateTime } from '@/lib/family-finance/format';

describe('formatCny', () => {
  it('格式化正数人民币', () => {
    expect(formatCny(1234.5)).toBe('¥1,234.50');
  });

  it('负数在负号与金额符号之间留空', () => {
    expect(formatCny(-123456)).toBe('- ¥123,456.00');
  });

  it('小额负数同样留空且保留小数', () => {
    expect(formatCny(-0.01)).toBe('- ¥0.01');
  });

  it('零金额保持正数样式', () => {
    expect(formatCny(0)).toBe('¥0.00');
  });

  it('visible:false 时返回固定遮罩', () => {
    expect(formatCny(1234.5, { visible: false })).toBe('****');
    expect(formatCny(-99, { visible: false })).toBe('****');
  });

  it('visible:true 与缺省行为一致', () => {
    expect(formatCny(1234.5, { visible: true })).toBe('¥1,234.50');
  });
});

describe('formatCompactCny', () => {
  it('visible:false 时返回固定遮罩', () => {
    expect(formatCompactCny(1234567, { visible: false })).toBe('****');
    expect(formatCompactCny(4005, { visible: false })).toBe('****');
  });

  it('满一万及以上沿用万/亿紧凑单位', () => {
    expect(formatCompactCny(10000)).toBe('1万');
    expect(formatCompactCny(537000)).toBe('53.7万');
    expect(formatCompactCny(888000)).toBe('88.8万');
    expect(formatCompactCny(1234567)).toBe('123.5万');
    expect(formatCompactCny(100000000)).toBe('1亿');
  });

  it('不足一万时补「元」，避免与无单位数字混淆', () => {
    expect(formatCompactCny(0)).toBe('0元');
    expect(formatCompactCny(4005)).toBe('4005元');
    expect(formatCompactCny(9999)).toBe('9999元');
    expect(formatCompactCny(4005.6)).toBe('4005.6元');
  });

  it('四舍五入已升到「万」时不再追加「元」', () => {
    expect(formatCompactCny(9999.95)).toBe('1万');
  });

  it('负数不足一万时保留负号并补「元」', () => {
    expect(formatCompactCny(-4005)).toBe('-4005元');
  });
});

describe('formatDateTime', () => {
  it('将 ISO 时间格式化为本地 YYYY-MM-DD HH:mm', () => {
    const label = formatDateTime('2026-07-24T04:30:00.000Z');
    expect(label).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
  });

  it('非法输入原样返回', () => {
    expect(formatDateTime('not-a-date')).toBe('not-a-date');
  });
});
