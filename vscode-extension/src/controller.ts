import * as QRCode from "qrcode";
import * as vscode from "vscode";
import { readSettings, resolveTheme, Settings, toWebviewConfig } from "./config";
import { probeStock, fetchQuotes } from "./data/eastmoney";
import {
  buildSnapshot,
  mapAccounts,
  mapYjbHolds,
  mapYjbIndices,
  sanitizeUiPatch,
  sanitizeWatchlist
} from "./data/portfolio";
import { Store } from "./data/store";
import {
  createQr,
  fetchAccountCollect,
  fetchAccounts,
  fetchFundHold,
  fetchIndices,
  queryQr,
  QrTicket
} from "./data/yjb";
import { Logger } from "./log";
import { StatusBar } from "./statusBar";
import { isTradingTime } from "./time";
import {
  AccountInfo,
  FundItem,
  IndexQuote,
  Quote,
  Snapshot,
  StockWatch,
  WebviewEnvelope
} from "./types";

const FIVE_MINUTES = 5 * 60_000;

interface FundState {
  items: FundItem[];
  assets: number;
  indices: IndexQuote[];
  accounts: AccountInfo[];
  live: boolean;
  loggedIn: boolean;
}

interface StockState {
  watchlist: StockWatch[];
  quotes: Record<string, Quote>;
}

export class Controller implements vscode.Disposable {
  readonly extensionUri: vscode.Uri;

  private readonly store: Store;
  private readonly log: Logger;
  private readonly views = new Set<vscode.Webview>();
  private readonly listeners = new Map<vscode.Webview, vscode.Disposable>();

  private settings: Settings;
  private snapshot?: Snapshot;
  private statusBar?: StatusBar;
  private loginTimer?: ReturnType<typeof setInterval>;
  private loginTicket?: QrTicket;

  /** 基金与股票分开调度，互不阻塞 */
  private fundState: FundState = {
    items: [],
    assets: 0,
    indices: [],
    accounts: [],
    live: false,
    loggedIn: false
  };
  private stockState: StockState = { watchlist: [], quotes: {} };

  private fundInflight?: Promise<void>;
  private stockInflight?: Promise<void>;
  private fundTimer?: ReturnType<typeof setTimeout>;
  private stockTimer?: ReturnType<typeof setTimeout>;
  private loginFailures = 0;
  private fundFailures = 0;
  private stockFailures = 0;

  constructor(ctx: vscode.ExtensionContext, log: Logger) {
    this.extensionUri = ctx.extensionUri;
    this.store = new Store(ctx);
    this.log = log;
    this.settings = readSettings();
  }

  get uiTheme(): "dark" | "light" {
    return resolveTheme(this.settings);
  }

  get themeMode(): "auto" | "dark" | "light" {
    return this.settings.theme;
  }

  get palette(): "default" | "code" {
    return this.settings.palette;
  }

  setStatusBar(bar: StatusBar): void {
    this.statusBar = bar;
    bar.init(this.settings);
  }

  start(): void {
    this.log.info("controller started");
    this.scheduleFund(800);
    this.scheduleStock(1200);
  }

  /* ---------- Webview 接入 ---------- */

  attach(webview: vscode.Webview): void {
    this.views.add(webview);
    this.listeners.set(
      webview,
      webview.onDidReceiveMessage((msg) => {
        void this.onMessage(webview, msg);
      })
    );

    if (this.snapshot) {
      void webview.postMessage({ type: "snapshot", payload: this.snapshot });
    }
    void webview.postMessage({ type: "config", payload: this.configPayload() });
  }

  detach(webview: vscode.Webview): void {
    this.listeners.get(webview)?.dispose();
    this.listeners.delete(webview);
    this.views.delete(webview);
  }

  private broadcast(message: unknown): void {
    for (const view of this.views) void view.postMessage(message);
  }

  /* ---------- 数据 ---------- */

  /** 股票行情：只更新自选与行情，不触碰基金数据 */
  private async loadStock(): Promise<void> {
    if (this.stockInflight) return this.stockInflight;

    const task = (async () => {
      let list = this.store.loadWatchlist();
      if (!list) {
        // 首次使用不写入任何示例数据，由用户自行添加
        list = [];
        await this.store.saveWatchlist(list);
      }

      const quotes: Record<string, Quote> = { ...this.stockState.quotes };
      if (list.length) {
        const fresh = await fetchQuotes(list.map((w) => w.code));
        Object.assign(quotes, fresh);
      }
      for (const item of list) {
        const q = quotes[item.code];
        if (q && q.name) item.name = q.name;
      }

      this.stockState = { watchlist: list, quotes };
      this.stockFailures = 0;
    })();

    this.stockInflight = task;
    try {
      await task;
    } finally {
      this.stockInflight = undefined;
    }
  }

  /** 基金数据：只更新基金、指数与账户，不触碰股票行情 */
  private async loadFund(): Promise<void> {
    if (this.fundInflight) return this.fundInflight;

    const task = (async () => {
      const token = await this.store.getToken();
      if (!token) {
        this.fundState = {
          items: [],
          assets: 0,
          indices: [],
          accounts: [],
          live: false,
          loggedIn: false
        };
        return;
      }

      try {
        const [holds, indexData, accountList, collect] = await Promise.all([
          fetchFundHold(token),
          fetchIndices(token),
          fetchAccounts(token).catch(() => null),
          fetchAccountCollect(token).catch(() => null)
        ]);
        const mapped = mapYjbHolds(holds);
        this.fundState = {
          items: mapped.items,
          assets: mapped.assets,
          indices: mapYjbIndices(indexData),
          accounts: accountList
            ? mapAccounts(
                accountList.list || [],
                accountList.all_account_config,
                collect?.account_data || []
              )
            : [],
          live: true,
          loggedIn: true
        };
        this.fundFailures = 0;
        this.log.debug(`养基宝持仓 ${holds.length} 只，账户 ${this.fundState.accounts.length} 个`);
      } catch (e) {
        const message = (e as Error).message;
        this.log.error(`养基宝数据获取失败: ${message}`);
        if (/40[13]|失效|token|登录/i.test(message)) {
          await this.store.clearToken();
          this.fundState = {
            items: [],
            assets: 0,
            indices: [],
            accounts: [],
            live: false,
            loggedIn: false
          };
        }
        throw e;
      }
    })();

    this.fundInflight = task;
    try {
      await task;
    } finally {
      this.fundInflight = undefined;
    }
  }

  /** 合并两份状态并广播 */
  private publish(): Snapshot {
    const snap = buildSnapshot({
      watchlist: this.stockState.watchlist,
      quotes: this.stockState.quotes,
      fundItems: this.fundState.items,
      fundAssets: this.fundState.assets,
      indices: this.fundState.indices,
      accounts: this.fundState.accounts,
      live: this.fundState.live,
      loggedIn: this.fundState.loggedIn
    });
    this.snapshot = snap;
    this.broadcast({ type: "snapshot", payload: snap });
    this.statusBar?.update(snap, this.settings);
    return snap;
  }

  /** 手动刷新、登录后刷新：两边同时拉取 */
  async refreshAll(reason: string): Promise<Snapshot> {
    await Promise.all([
      this.loadStock().catch((e) => this.log.error(`行情刷新失败: ${(e as Error).message}`)),
      this.loadFund().catch(() => {})
    ]);
    this.log.debug(
      `refreshAll(${reason}) fund=${this.fundState.items.length} stock=${this.stockState.watchlist.length}`
    );
    return this.publish();
  }

  private async ensureSnapshot(): Promise<Snapshot> {
    return this.snapshot ?? this.refreshAll("ensure");
  }

  /* ---------- 调度 ---------- */

  private scheduleFund(delay: number): void {
    if (this.fundTimer) clearTimeout(this.fundTimer);
    this.fundTimer = setTimeout(() => {
      void this.fundTick();
    }, delay);
  }

  private async fundTick(): Promise<void> {
    const trading = isTradingTime();
    let next = trading ? this.settings.fundInterval * 1000 : FIVE_MINUTES;

    try {
      await this.loadFund();
      this.publish();
    } catch {
      this.fundFailures = Math.min(this.fundFailures + 1, 4);
      next = next * Math.pow(2, this.fundFailures);
    }

    if (!trading) next = FIVE_MINUTES;
    this.scheduleFund(Math.min(next, FIVE_MINUTES));
  }

  private scheduleStock(delay: number): void {
    if (this.stockTimer) clearTimeout(this.stockTimer);
    this.stockTimer = setTimeout(() => {
      void this.stockTick();
    }, delay);
  }

  private async stockTick(): Promise<void> {
    const trading = isTradingTime();
    let next = trading ? this.settings.stockInterval * 1000 : FIVE_MINUTES;

    try {
      await this.loadStock();
      this.publish();
    } catch (e) {
      this.stockFailures = Math.min(this.stockFailures + 1, 4);
      next = next * Math.pow(2, this.stockFailures);
      this.log.error(`股票行情刷新失败: ${(e as Error).message}`);
    }

    if (!trading) next = FIVE_MINUTES;
    this.scheduleStock(Math.min(next, FIVE_MINUTES));
  }

  refreshIfStale(thresholdMs = 60_000): void {
    if (!this.snapshot) {
      void this.refreshAll("focus");
      return;
    }
    if (Date.now() - this.snapshot.updatedAt > thresholdMs) {
      void this.refreshAll("focus");
    }
  }

  /* ---------- 配置 ---------- */

  private configPayload(): Record<string, unknown> {
    const base = toWebviewConfig(this.settings);
    const hidden = base.hiddenCols as { fund: string[]; stock: string[] };
    // 空数组表示"未在 VS Code 设置中做限制"，不应覆盖应用内列显隐
    if (!hidden.fund.length && !hidden.stock.length) {
      delete base.hiddenCols;
    }
    return { ...base, ui: this.store.loadUi() };
  }

  /**
   * 应用内修改的三项（口径 / 配色 / 主题）写回 VS Code 设置，
   * 保持 configuration 为唯一真源，避免两套配置互相覆盖。
   */
  private async applyUiPatch(payload: unknown): Promise<Record<string, unknown>> {
    const ui = sanitizeUiPatch(payload);
    const config = vscode.workspace.getConfiguration("fundValuation");

    if (ui.source === "own" || ui.source === "yjb") {
      await config.update("source", ui.source === "own" ? "self" : "yjb", vscode.ConfigurationTarget.Global);
      delete ui.source;
    }
    if (ui.palette === "default" || ui.palette === "code") {
      await config.update("palette", ui.palette, vscode.ConfigurationTarget.Global);
      delete ui.palette;
    }
    if (ui.theme === "auto" || ui.theme === "dark" || ui.theme === "light") {
      await config.update("theme", ui.theme, vscode.ConfigurationTarget.Global);
      delete ui.theme;
    }

    await this.store.saveUi(ui);
    this.settings = readSettings();
    return this.configPayload();
  }

  onConfigChanged(): void {
    const previous = this.settings;
    this.settings = readSettings();
    this.statusBar?.reconfigure(this.settings);
    this.broadcast({ type: "config", payload: this.configPayload() });
    if (this.snapshot) this.statusBar?.update(this.snapshot, this.settings);
    this.scheduleFund(this.settings.fundInterval * 1000);
    this.scheduleStock(this.settings.stockInterval * 1000);
    this.log.info(`配置变更: source=${previous.source}->${this.settings.source}`);
  }

  onThemeChanged(): void {
    if (this.settings.theme !== "auto") return;
    this.broadcast({ type: "config", payload: this.configPayload() });
  }

  /* ---------- 扫码登录 ---------- */

  async startLogin(): Promise<{ qr: string }> {
    this.stopLogin();
    this.loginFailures = 0;

    const ticket = await createQr();
    this.loginTicket = ticket;
    const qr = await QRCode.toDataURL(ticket.url, { margin: 1, width: 220 });
    this.broadcast({ type: "login.state", payload: { state: "waiting", qr } });

    this.loginTimer = setInterval(() => {
      void this.pollLogin();
    }, 2000);

    // 二维码有效期约 2 分钟
    setTimeout(() => {
      if (this.loginTicket?.id === ticket.id) {
        this.stopLogin();
        this.broadcast({ type: "login.state", payload: { state: "expired" } });
      }
    }, 120_000);

    this.log.info(`二维码已生成: ${ticket.id}`);
    return { qr };
  }

  private async pollLogin(): Promise<void> {
    const ticket = this.loginTicket;
    if (!ticket) return;

    try {
      const res = await queryQr(ticket.id);
      const state = String(res.state);
      this.log.debug(`扫码状态 ${ticket.id}: ${state}`);

      if (state === "2" && res.token) {
        this.stopLogin();
        await this.store.setToken(res.token);
        this.broadcast({ type: "login.state", payload: { state: "ok" } });
        this.log.info("扫码登录成功");
        await this.refreshAll("login");
      } else if (state === "3") {
        this.stopLogin();
        this.broadcast({ type: "login.state", payload: { state: "expired" } });
      }
    } catch (e) {
      this.loginFailures++;
      this.log.error(`扫码状态查询失败: ${(e as Error).message}`);
      if (this.loginFailures >= 3) {
        this.stopLogin();
        this.broadcast({
          type: "login.state",
          payload: { state: "error", message: (e as Error).message }
        });
      }
    }
  }

  private stopLogin(): void {
    if (this.loginTimer) clearInterval(this.loginTimer);
    this.loginTimer = undefined;
    this.loginTicket = undefined;
  }

  async logout(): Promise<void> {
    this.stopLogin();
    await this.store.clearToken();
    this.broadcast({ type: "login.state", payload: { state: "logout" } });
    this.log.info("已清除登录凭证");
    await this.refreshAll("logout");
  }

  /* ---------- 消息路由 ---------- */

  private async onMessage(webview: vscode.Webview, raw: unknown): Promise<void> {
    const msg = raw as WebviewEnvelope;
    if (!msg || typeof msg.type !== "string") return;

    const reply = (result?: unknown, error?: string): void => {
      if (typeof msg.id === "number") {
        void webview.postMessage({ id: msg.id, result, error });
      }
    };

    try {
      switch (msg.type) {
        case "ready":
          reply(await this.ensureSnapshot());
          // attach 时 Webview 脚本尚未就绪，配置在此补发
          void webview.postMessage({ type: "config", payload: this.configPayload() });
          break;

        case "refresh":
          reply(await this.refreshAll("webview"));
          break;

        case "watchlist.set": {
          const list = sanitizeWatchlist(msg.payload);
          await this.store.saveWatchlist(list);
          this.stockState.watchlist = list;
          await this.loadStock().catch((e) =>
            this.log.error(`行情刷新失败: ${(e as Error).message}`)
          );
          reply(this.publish());
          break;
        }

        case "position.set": {
          const payload = (msg.payload ?? {}) as Record<string, unknown>;
          const code = String(payload.code ?? "");
          if (!/^\d{6}$/.test(code)) throw new Error("代码格式错误");

          const list = this.store.loadWatchlist() ?? [];
          const target = list.find((w) => w.code === code);
          if (!target) throw new Error("该代码不在自选中");

          const cost = Number(payload.cost);
          const shares = Number(payload.shares);
          if (!isFinite(cost) || !isFinite(shares) || cost < 0 || shares < 0) {
            throw new Error("成本或数量非法");
          }
          target.cost = cost;
          target.shares = Math.round(shares);
          await this.store.saveWatchlist(list);
          this.stockState.watchlist = list;
          reply(this.publish());
          break;
        }

        case "settings.patch": {
          const payload = await this.applyUiPatch(msg.payload);
          this.broadcast({ type: "config", payload });
          reply(payload);
          break;
        }

        case "probe": {
          const code = String(((msg.payload ?? {}) as Record<string, unknown>).code ?? "");
          if (!/^\d{6}$/.test(code)) throw new Error("代码格式错误");
          reply(await probeStock(code));
          break;
        }

        case "login.start":
          reply(await this.startLogin());
          break;

        case "login.cancel":
          this.stopLogin();
          break;

        case "logout":
          await this.logout();
          reply(true);
          break;

        case "log": {
          const payload = (msg.payload ?? {}) as Record<string, unknown>;
          this.log.error(`[webview] ${String(payload.message ?? "")}`);
          break;
        }

        default:
          reply(undefined, `未知消息类型: ${msg.type}`);
      }
    } catch (e) {
      this.log.error(`${msg.type} 处理失败: ${(e as Error).message}`);
      reply(undefined, (e as Error).message);
    }
  }

  dispose(): void {
    if (this.fundTimer) clearTimeout(this.fundTimer);
    if (this.stockTimer) clearTimeout(this.stockTimer);
    this.stopLogin();
    this.listeners.forEach((d) => d.dispose());
    this.listeners.clear();
    this.views.clear();
  }
}
