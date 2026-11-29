import { AccountInfo, FundItem, IndexQuote, Quote, Snapshot, StockWatch } from "../types";
import { isTradingTime, lastTradingDate, sessionLabel } from "../time";
import { pickIndices, YjbAccount, YjbAccountSummary, YjbHold, YjbIndex, YjbNvInfo } from "./yjb";

/**
 * 净值是否已公布。
 * 净值发布后估值会收敛为实际值：净值日期 == 估值时间 且 估值净值 == 单位净值；
 * 兜底判断为净值日期等于最近一个已收盘交易日。
 */
function isPublished(nv: YjbNvInfo): boolean {
  if (nv.rzzl === undefined || nv.rzzl === "") return false;
  const converged = !!nv.jzrq && nv.jzrq === nv.gztime && !!nv.gsz && nv.gsz === nv.dwjz;
  const latest = !!nv.jzrq && nv.jzrq === lastTradingDate();
  return converged || latest;
}

/** 养基宝实时持仓 → FundItem */
export function mapYjbHolds(holds: YjbHold[]): { items: FundItem[]; assets: number } {
  let assets = 0;

  const items = holds.map((h): FundItem => {
    const value = Number(h.money) || 0;
    assets += value;

    const nv = h.nv_info || {};
    const estimate = Number(nv.gszzl);
    const actual = Number(nv.rzzl);
    const published = isPublished(nv);
    const real = isFinite(actual) ? actual : 0;
    // 已公布实际净值时以实际涨跌幅为准，否则用估值
    const rate = published && isFinite(actual) ? actual : isFinite(estimate) ? estimate : 0;
    const cost = Number(h.hold_cost) || 0;
    const totalEarn = Number(h.hold_earn) || 0;

    // 跨账户持有时按市值比例分摊持有收益
    const accounts = (h.hold_account_data || []).map((a) => ({
      id: Number(a.account_id),
      value: Number(a.money) || 0,
      holdEarn: value > 0 ? (totalEarn * (Number(a.money) || 0)) / value : 0
    }));

    return {
      code: h.code,
      name: h.short_name || h.code,
      sector: h.sector_info?.name || "—",
      value,
      holdEarn: totalEarn,
      // 自研口径需要重仓股穿透，暂未接入时以平台口径兜底
      yjb: rate,
      own: rate,
      actual: real,
      published,
      accounts,
      method: "platform",
      methodName: published ? "实际净值" : "养基宝实时估值",
      detail: {
        lines: [
          ["数据状态", published ? "实际净值已公布" : "盘中估值"],
          ["当日涨跌幅", `${rate.toFixed(2)}%`],
          ["估值净值", nv.gsz || "—"],
          ["实际净值", nv.dwjz || "—"],
          ["估值时间", nv.gztime || "—"],
          ["净值日期", nv.jzrq || "—"],
          ["持仓份额", (Number(h.hold_share) || 0).toFixed(2)],
          ["成本单价", cost.toFixed(4)]
        ]
      }
    };
  });

  return { items, assets };
}

export function mapYjbIndices(data: Record<string, YjbIndex>): IndexQuote[] {
  return pickIndices(data);
}

/**
 * 账户汇总。单账户金额直接取 /account_collect，不从持仓列表重算，
 * 避免四舍五入误差；id=0 的「全部」由各账户累加得出。
 */
export function mapAccounts(
  list: YjbAccount[],
  allConfig: YjbAccount | undefined,
  collect: YjbAccountSummary[]
): AccountInfo[] {
  if (!list.length) return [];

  const byId = new Map(collect.map((c) => [Number(c.account_id), c]));
  const totalCount = allConfig?.count ?? list.reduce((sum, a) => sum + a.count, 0);
  const totalAssets = collect.reduce((sum, c) => sum + (Number(c.account_assets) || 0), 0);
  const totalIncome = collect.reduce((sum, c) => sum + (Number(c.today_income) || 0), 0);
  const totalBase = totalAssets - totalIncome;

  const out: AccountInfo[] = [
    {
      id: 0,
      title: allConfig?.title || "全部",
      count: totalCount,
      assets: totalAssets,
      income: totalIncome,
      rate: totalBase > 0 ? (totalIncome / totalBase) * 100 : 0
    }
  ];

  for (const account of list) {
    const summary = byId.get(Number(account.id));
    const assets = Number(summary?.account_assets ?? 0);
    const income = Number(summary?.today_income ?? 0);
    const base = assets - income;
    out.push({
      id: Number(account.id),
      title: account.title,
      count: account.count,
      assets,
      income,
      rate: base > 0 ? (income / base) * 100 : 0
    });
  }

  return out;
}

export function buildSnapshot(input: {
  watchlist: StockWatch[];
  quotes: Record<string, Quote>;
  fundItems: FundItem[];
  fundAssets: number;
  indices: IndexQuote[];
  accounts: AccountInfo[];
  live: boolean;
  loggedIn: boolean;
}): Snapshot {
  const now = new Date();
  return {
    date: now.toISOString().slice(0, 10),
    status: sessionLabel(now),
    time: now.toLocaleTimeString("zh-CN", { hour12: false }),
    indices: input.indices,
    fund: { assets: input.fundAssets, items: input.fundItems },
    accounts: input.accounts,
    watchlist: input.watchlist,
    quotes: input.quotes,
    updatedAt: now.getTime(),
    trading: isTradingTime(now),
    live: input.live,
    loggedIn: input.loggedIn
  };
}

/** Webview 传来的自选数组一律视为不可信输入 */
export function sanitizeWatchlist(input: unknown): StockWatch[] {
  if (!Array.isArray(input)) throw new Error("watchlist 必须是数组");

  const out: StockWatch[] = [];
  const seen = new Set<string>();

  for (const raw of input.slice(0, 200)) {
    if (!raw || typeof raw !== "object") continue;
    const item = raw as Record<string, unknown>;
    const code = String(item.code ?? "");
    if (!/^\d{6}$/.test(code) || seen.has(code)) continue;

    const cost = Number(item.cost);
    const shares = Number(item.shares);
    if (!isFinite(cost) || !isFinite(shares) || cost < 0 || shares < 0) continue;

    seen.add(code);
    out.push({
      code,
      name: String(item.name ?? code).slice(0, 40),
      cost,
      shares: Math.round(shares)
    });
  }
  return out;
}

const UI_KEYS = [
  "source",
  "palette",
  "theme",
  "showIndex",
  "showValue",
  "sort",
  "cols",
  "widths",
  "privacy",
  "collapsed",
  "accountId"
];

/** 界面偏好采用白名单透传，避免写入任意键 */
export function sanitizeUiPatch(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== "object") throw new Error("settings 必须是对象");
  const src = input as Record<string, unknown>;
  const out: Record<string, unknown> = {};

  for (const key of UI_KEYS) {
    if (key in src) out[key] = src[key];
  }
  if (out.source !== undefined && out.source !== "own" && out.source !== "yjb") {
    delete out.source;
  }
  if (out.palette !== undefined && out.palette !== "default" && out.palette !== "code") {
    delete out.palette;
  }
  if (out.theme !== undefined && out.theme !== "auto" && out.theme !== "dark" && out.theme !== "light") {
    delete out.theme;
  }
  if (out.accountId !== undefined && typeof out.accountId !== "number") {
    delete out.accountId;
  }
  if (JSON.stringify(out).length > 20000) throw new Error("settings 过大");
  return out;
}
