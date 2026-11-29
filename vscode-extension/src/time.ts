/**
 * A 股交易时段判断。
 * 上午 09:30–11:30，下午 13:00–15:00。
 * 注意：不得写成 13:30 起，否则会漏掉下午前半小时。
 */

const HOLIDAYS: Record<string, string[]> = {
  "2026": [
    "01-01", "01-02",
    "02-16", "02-17", "02-18", "02-19", "02-20",
    "04-06",
    "05-01", "05-04", "05-05",
    "06-19",
    "09-25",
    "10-01", "10-02", "10-05", "10-06", "10-07"
  ]
};

const MORNING_OPEN = 9 * 60 + 30;
const MORNING_CLOSE = 11 * 60 + 30;
const AFTERNOON_OPEN = 13 * 60;
const AFTERNOON_CLOSE = 15 * 60;

function pad2(n: number): string {
  return n < 10 ? "0" + n : String(n);
}

export function isHoliday(now: Date): boolean {
  const list = HOLIDAYS[String(now.getFullYear())];
  if (!list) return false; // 节假日表缺失时仅按周末判断
  return list.indexOf(pad2(now.getMonth() + 1) + "-" + pad2(now.getDate())) >= 0;
}

export function isTradingDay(now: Date): boolean {
  const day = now.getDay();
  if (day === 0 || day === 6) return false;
  return !isHoliday(now);
}

export function isTradingTime(now: Date = new Date()): boolean {
  if (!isTradingDay(now)) return false;
  const m = now.getHours() * 60 + now.getMinutes();
  return (m >= MORNING_OPEN && m <= MORNING_CLOSE) || (m >= AFTERNOON_OPEN && m <= AFTERNOON_CLOSE);
}

export type SessionLabel = "未开盘" | "交易中" | "午间休市" | "已收盘" | "休市";

export function sessionLabel(now: Date = new Date()): SessionLabel {
  if (!isTradingDay(now)) return "休市";
  const m = now.getHours() * 60 + now.getMinutes();
  if (m < MORNING_OPEN) return "未开盘";
  if (m <= MORNING_CLOSE) return "交易中";
  if (m < AFTERNOON_OPEN) return "午间休市";
  if (m <= AFTERNOON_CLOSE) return "交易中";
  return "已收盘";
}

/** 节假日表是否覆盖当前年份，用于设置页提示 */
export function holidayTableFresh(now: Date = new Date()): boolean {
  return !!HOLIDAYS[String(now.getFullYear())];
}

/**
 * 最近一个已收盘的交易日（YYYY-MM-DD）。
 * 未收盘或非交易日时回退到上一个交易日，用于判断净值是否已公布。
 */
export function lastTradingDate(now: Date = new Date()): string {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const minutes = now.getHours() * 60 + now.getMinutes();
  if (!isTradingDay(now) || minutes <= AFTERNOON_CLOSE) {
    d.setDate(d.getDate() - 1);
  }
  while (!isTradingDay(d)) {
    d.setDate(d.getDate() - 1);
  }
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}
