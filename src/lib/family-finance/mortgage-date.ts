/**
 * 房贷计算器日期与舍入纯函数（全程 UTC，规避跨时区与夏令时漂移）。
 */

const MS_PER_DAY = 86_400_000;

/**
 * 金额四舍五入至分（0.01 元）。
 * 先放大 100 倍再加按量级缩放的相对容差，避免大额半分（如 32,768.005）被二进制浮点误差吞掉。
 */
export function round2(value: number): number {
  if (!Number.isFinite(value) || value === 0) return 0;
  const scaled = value * 100;
  const eps = Math.max(1e-9, Math.abs(scaled) * 1e-12);
  return Math.round(scaled + Math.sign(scaled) * eps) / 100;
}

/** 利率保留最多 3 位小数（用于精确核账展示 3.124% 等三位有效利率）。 */
export function roundRate3(value: number): number {
  if (!Number.isFinite(value) || value === 0) return 0;
  const scaled = value * 1000;
  const eps = Math.max(1e-9, Math.abs(scaled) * 1e-12);
  return Math.round(scaled + Math.sign(scaled) * eps) / 1000;
}

/** 格式化年利率展示：两位起，若第三位小数非零则展示三位（如 3.15% / 3.124%）。 */
export function formatRatePct(ratePct: number): string {
  const r = roundRate3(ratePct);
  const thirdDigit = Math.round(Math.abs(r) * 1000) % 10;
  return `${r.toFixed(thirdDigit === 0 ? 2 : 3)}%`;
}

/** 解析 YYYY-MM-DD 为 UTC Date。 */
export function parseISODate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

/** 将 UTC Date 格式化为 YYYY-MM-DD。 */
export function formatISODate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** 提取日期的 YYYY-MM 自然月键。 */
export function ymKey(iso: string): string {
  return iso.slice(0, 7);
}

/** 计算两个 YYYY-MM-DD 之间的实际天数（isoB - isoA）。 */
export function diffDays(isoA: string, isoB: string): number {
  return Math.round(
    (parseISODate(isoB).getTime() - parseISODate(isoA).getTime()) / MS_PER_DAY
  );
}

/** 按锚定日加减自然月（月末自动截断至当月最后一天）。 */
export function addMonthsKeepDay(
  iso: string,
  months: number,
  anchorDay?: number
): string {
  const dt = parseISODate(iso);
  const targetDay = anchorDay ?? dt.getUTCDate();
  const firstOfMonth = new Date(
    Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + months, 1)
  );
  const lastDay = new Date(
    Date.UTC(firstOfMonth.getUTCFullYear(), firstOfMonth.getUTCMonth() + 1, 0)
  ).getUTCDate();
  return formatISODate(
    new Date(
      Date.UTC(
        firstOfMonth.getUTCFullYear(),
        firstOfMonth.getUTCMonth(),
        Math.min(targetDay, lastDay)
      )
    )
  );
}

/** 对 YYYY-MM 加减月数。 */
export function addMonthsYM(ym: string, delta: number): string {
  const [y, m] = ym.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** 获取本地今日 YYYY-MM-DD。 */
export function todayISO(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** 计算距离本地次日 00:00:01 的毫秒数（用于不关页自动跨天刷新）。 */
export function msUntilNextLocalMidnight(now = new Date()): number {
  const next = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1,
    0,
    0,
    1,
    0
  );
  return Math.max(1000, next.getTime() - now.getTime());
}

/** 将 YYYY-MM 格式化为中文「YYYY年M月」。 */
export function formatYMCN(ym: string | null): string {
  if (!ym) return '已还清';
  const [y, m] = ym.split('-');
  return `${y}年${Number(m)}月`;
}

/** 计算两个 YYYY-MM 的月差（ymB - ymA）。 */
export function monthsDiff(ymA: string, ymB: string): number {
  const [y1, m1] = ymA.split('-').map(Number);
  const [y2, m2] = ymB.split('-').map(Number);
  return (y2 - y1) * 12 + (m2 - m1);
}

/** 将总月数格式化为「X年Y个月」。 */
export function formatDurationMonths(months: number): string {
  if (months <= 0) return '0 个月';
  const y = Math.floor(months / 12);
  const m = months % 12;
  if (y > 0 && m > 0) return `${y}年${m}个月`;
  if (y > 0) return `${y}年`;
  return `${m}个月`;
}

/** 校验合法 YYYY-MM-DD 日期串。 */
export function isValidISODate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const dt = parseISODate(value);
  return formatISODate(dt) === value;
}

/** 校验合法 YYYY-MM 年月串。 */
export function isValidYM(value: string): boolean {
  if (!/^\d{4}-\d{2}$/.test(value)) return false;
  const month = Number(value.slice(5, 7));
  return month >= 1 && month <= 12;
}
