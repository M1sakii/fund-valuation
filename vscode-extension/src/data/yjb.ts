import * as crypto from "crypto";

/**
 * 养基宝老接口（浏览器插件版）
 * - Base: http://browser-plug-api.yangjibao.com
 * - 签名: md5(path + token + timestamp + SECRET)
 * - 请求头: Authorization / Request-Time / Request-Sign
 * 老接口 token 通过扫码获取，长期有效；与新接口（app-api）的 token 不通用。
 */

const BASE = "http://browser-plug-api.yangjibao.com";
const SECRET = "YxmKSrQR4uoJ5lOoWIhcbd7SlUEh9OOc";

const INDEX_KEYS = ["1.000001", "1.000300", "0.399001", "0.399006"];

interface Envelope<T> {
  code: number;
  message: string;
  data: T;
}

export interface YjbNvInfo {
  gsz?: string;
  gszzl?: string;
  dwjz?: string;
  rzzl?: string;
  gztime?: string;
  jzrq?: string;
  zde?: string;
  zsgzzl?: string;
}

export interface YjbSector {
  name?: string;
  ratio?: number;
}

export interface YjbHoldAccount {
  account_id: number;
  hold_share: number;
  hold_cost: number;
  money: number;
}

export interface YjbHold {
  code: string;
  short_name: string;
  money: number;
  hold_earn: number;
  hold_share: number;
  hold_cost: number;
  cost_money: number;
  category: number;
  market_type: string;
  sector_info?: YjbSector;
  nv_info?: YjbNvInfo;
  hold_account_data?: YjbHoldAccount[];
  updated_at?: string;
}

export interface YjbAccount {
  id: number;
  title: string;
  count: number;
  sort: number;
}

export interface YjbAccountList {
  list: YjbAccount[];
  is_single_account_model?: number;
  all_account_config?: YjbAccount;
}

export interface YjbAccountSummary {
  account_id: number;
  title: string;
  today_income: number;
  today_income_rate: number;
  account_assets: number;
  up: number;
  down: number;
  nav_update: boolean;
}

export interface YjbIndex {
  code: string;
  name: string;
  v: string;
  dir: string;
  date?: string;
}

function headers(path: string, token: string): Record<string, string> {
  const ts = Math.floor(Date.now() / 1000);
  const sign = crypto.createHash("md5").update(path + token + ts + SECRET).digest("hex");
  return {
    "Content-Type": "application/json",
    "Request-Time": String(ts),
    "Request-Sign": sign,
    Authorization: token
  };
}

async function call<T>(path: string, token: string, timeoutMs = 10000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(BASE + path, { headers: headers(path, token), signal: controller.signal });
    const json = (await res.json()) as Envelope<T>;
    if (json.code !== 200) {
      throw new Error(`养基宝 ${json.code}: ${json.message}`);
    }
    return json.data;
  } finally {
    clearTimeout(timer);
  }
}

export function fetchFundHold(token: string): Promise<YjbHold[]> {
  return call<YjbHold[]>("/fund_hold", token);
}

export function fetchIndices(token: string): Promise<Record<string, YjbIndex>> {
  return call<Record<string, YjbIndex>>("/index_data", token);
}

export function fetchAccounts(token: string): Promise<YjbAccountList> {
  return call<YjbAccountList>("/user_account", token);
}

export function fetchAccountCollect(
  token: string
): Promise<{ account_data: YjbAccountSummary[] }> {
  return call<{ account_data: YjbAccountSummary[] }>("/account_collect", token);
}

export interface QrTicket {
  url: string;
  id: string;
}

export function createQr(): Promise<QrTicket> {
  return call<QrTicket>("/qr_code", "");
}

export interface QrState {
  state: string;
  token?: string;
}

export function queryQr(id: string): Promise<QrState> {
  return call<QrState>(`/qr_code_state/${id}`, "");
}

export function pickIndices(data: Record<string, YjbIndex>) {
  return INDEX_KEYS.map((key) => data[key])
    .filter((item): item is YjbIndex => !!item)
    .map((item) => ({
      name: item.name,
      value: String(item.v),
      pct: Number(item.dir) || 0
    }));
}
