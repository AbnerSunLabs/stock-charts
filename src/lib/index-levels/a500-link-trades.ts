import {
  toTradeMarks,
  type EtfTradeMark,
  type TradeTupleRow,
} from '@/lib/index-levels/trade-marks';

/** 长赢发车记录。图上写明买入，价格是交易时净值。 */
const A500_LINK_ROWS: TradeTupleRow[] = [
  ['2026-07-29', 1.192, 'buy'],
  ['2026-09-28', 1.138, 'buy'],
  ['2026-10-22', 1.0505, 'buy'],
  ['2026-11-16', 1.0241, 'buy'],
  ['2026-12-14', 1.0349, 'buy'],
];

/** 022424 广发中证A500ETF联接A 的发车买卖点。 */
export const A500_LINK_TRADES: EtfTradeMark[] = toTradeMarks(A500_LINK_ROWS);
