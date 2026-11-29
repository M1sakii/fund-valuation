/** 自选股条目，与 Webview 侧 fh-watchlist 结构一致 */
export interface StockWatch {
  code: string;
  name: string;
  cost: number;
  shares: number;
}

/** 行情字段，与东方财富接口映射结果一致 */
export interface Quote {
  name: string;
  price: number;
  prevClose: number;
  pct: number;
  change: number;
}

export interface IndexQuote {
  name: string;
  value: string;
  pct: number;
}

export interface FundAllocation {
  id: number;
  value: number;
  holdEarn: number;
}

/** 账户维度汇总，id 为 0 表示全部 */
export interface AccountInfo {
  id: number;
  title: string;
  count: number;
  assets: number;
  income: number;
  rate: number;
}

export interface FundItem {
  code: string;
  name: string;
  sector: string;
  value: number;
  holdEarn: number;
  yjb: number;
  own: number;
  actual: number;
  method: "index" | "active" | "platform";
  /** 是否已公布实际净值 */
  published?: boolean;
  /** 各账户的持仓归属，用于多账户筛选 */
  accounts?: FundAllocation[];
  methodName: string;
  detail: Record<string, unknown>;
}

/** Host 推送给 Webview 的唯一数据快照 */
export interface Snapshot {
  date: string;
  status: string;
  time: string;
  indices: IndexQuote[];
  fund: {
    assets: number;
    items: FundItem[];
  };
  accounts: AccountInfo[];
  watchlist: StockWatch[];
  quotes: Record<string, Quote>;
  updatedAt: number;
  trading: boolean;
  /** true 表示基金数据来自养基宝实时接口，false 表示本地快照 */
  live: boolean;
  /** 是否已持有有效 token */
  loggedIn: boolean;
}

export interface WebviewEnvelope {
  id?: number;
  type: string;
  payload?: unknown;
  result?: unknown;
  error?: string;
}
