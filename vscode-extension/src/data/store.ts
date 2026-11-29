import * as vscode from "vscode";
import { StockWatch } from "../types";

/**
 * Host 侧持久化：
 * - globalState：自选与持仓、界面偏好（跨工作区共享）
 * - secrets：养基宝 token，系统钥匙串加密
 */
export class Store {
  private static readonly WATCHLIST = "fundValuation.watchlist.v2";
  private static readonly UI = "fundValuation.ui.v1";
  private static readonly TOKEN = "fundValuation.yjbToken";

  constructor(private readonly ctx: vscode.ExtensionContext) {}

  /** 返回 undefined 表示从未初始化过，需要写入种子数据 */
  loadWatchlist(): StockWatch[] | undefined {
    return this.ctx.globalState.get<StockWatch[]>(Store.WATCHLIST);
  }

  saveWatchlist(list: StockWatch[]): Thenable<void> {
    return this.ctx.globalState.update(Store.WATCHLIST, list);
  }

  loadUi(): Record<string, unknown> {
    return this.ctx.globalState.get<Record<string, unknown>>(Store.UI, {});
  }

  saveUi(patch: Record<string, unknown>): Thenable<void> {
    return this.ctx.globalState.update(Store.UI, { ...this.loadUi(), ...patch });
  }

  getToken(): Thenable<string | undefined> {
    return this.ctx.secrets.get(Store.TOKEN);
  }

  setToken(token: string): Thenable<void> {
    return this.ctx.secrets.store(Store.TOKEN, token);
  }

  clearToken(): Thenable<void> {
    return this.ctx.secrets.delete(Store.TOKEN);
  }
}
