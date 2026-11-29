import * as vscode from "vscode";
import { Settings } from "./config";
import { arrow, fmtMoney, fmtPct, fmtSignedInt, fmtTime } from "./format";
import { Snapshot } from "./types";

interface Totals {
  assets: number;
  earn: number;
  rate: number;
}

interface TooltipRow {
  name: string;
  earn: number;
  rate: number;
  /** true=实际净值 false=估值 undefined=不适用（股票） */
  published?: boolean;
}

interface Section {
  label: string;
  icon: string;
  totals: Totals;
  rows: TooltipRow[];
  rise: number;
  fall: number;
  count: number;
}

interface Palette {
  rise: string;
  fall: string;
  flat: string;
}

const MAX_ROWS = 16;
const NAME_LEN = 12;

/**
 * 状态栏：
 * - combined 一条显示两组
 * - split 两条各自显示
 * - tooltip 为富 HTML 面板，展示收益、涨幅、总资产、涨跌家数、更新时间与持仓明细
 */
export class StatusBar implements vscode.Disposable {
  private items: vscode.StatusBarItem[] = [];
  private combined?: vscode.StatusBarItem;
  private fund?: vscode.StatusBarItem;
  private stock?: vscode.StatusBarItem;
  private settings?: Settings;

  init(settings: Settings): void {
    this.settings = settings;
    this.rebuild();
  }

  reconfigure(settings: Settings): void {
    const needRebuild =
      !this.settings || settings.statusBarAlignment !== this.settings.statusBarAlignment;
    this.settings = settings;
    if (needRebuild) this.rebuild();
  }

  private rebuild(): void {
    this.items.forEach((item) => item.dispose());

    const align =
      this.settings?.statusBarAlignment === "left"
        ? vscode.StatusBarAlignment.Left
        : vscode.StatusBarAlignment.Right;

    this.combined = vscode.window.createStatusBarItem(align, 100);
    this.fund = vscode.window.createStatusBarItem(align, 101);
    this.stock = vscode.window.createStatusBarItem(align, 99);
    this.items = [this.combined, this.fund, this.stock];

    for (const item of this.items) {
      item.name = "Fund Valuation";
      item.command = "fundValuation.openPanel";
    }
    this.combined.text = "$(graph) 加载中…";
    this.applyVisibility();
  }

  private applyVisibility(): void {
    const mode = this.settings?.statusBarMode ?? "combined";
    if (mode === "hidden") {
      this.items.forEach((item) => item.hide());
      return;
    }
    if (mode === "combined") {
      this.combined?.show();
      this.fund?.hide();
      this.stock?.hide();
      return;
    }
    this.combined?.hide();
    this.fund?.show();
    this.stock?.show();
  }

  update(snap: Snapshot, settings: Settings): void {
    this.settings = settings;

    const fund = this.fundSection(snap, settings);
    const stock = this.stockSection(snap);
    const palette = this.palette(settings);

    if (this.combined) {
      this.combined.text = `${this.summary(fund)}   ${this.summary(stock)}`;
      this.combined.color = undefined;
      this.combined.tooltip = this.buildTooltip([fund, stock], snap, settings, palette);
    }

    if (this.fund) {
      this.fund.text = this.summary(fund);
      this.fund.color = undefined;
      this.fund.tooltip = this.buildTooltip([fund], snap, settings, palette);
    }

    if (this.stock) {
      this.stock.text = this.summary(stock);
      this.stock.color = undefined;
      this.stock.tooltip = this.buildTooltip([stock], snap, settings, palette);
    }

    this.applyVisibility();
  }

  /** 状态栏单组摘要：图标 + 收益 + 涨幅 */
  private summary(section: Section): string {
    if (!section.count) return `${section.icon} —`;
    const earn = this.signed(section.totals.earn);
    return `${section.icon} ${earn} (${fmtPct(section.totals.rate)})`;
  }

  private signed(v: number): string {
    if (this.settings?.palette === "code") return `${arrow(v)}${fmtSignedInt(v)}`;
    return fmtSignedInt(v);
  }

  private palette(settings: Settings): Palette {
    return settings.palette === "code"
      ? {
          rise: "var(--vscode-charts-purple)",
          fall: "var(--vscode-charts-blue)",
          flat: "var(--vscode-descriptionForeground)"
        }
      : {
          rise: "var(--vscode-charts-red)",
          fall: "var(--vscode-charts-green)",
          flat: "var(--vscode-descriptionForeground)"
        };
  }

  private fundSection(snap: Snapshot, settings: Settings): Section {
    let assets = 0;
    let earn = 0;
    let rise = 0;
    let fall = 0;
    const rows: TooltipRow[] = [];

    for (const f of snap.fund.items) {
      const rate = settings.source === "self" ? f.own : f.yjb;
      const value = f.value;
      const factor = 1 + rate / 100;
      const dayEarn = factor > 0 ? value - value / factor : 0;
      assets += value;
      earn += dayEarn;
      if (rate > 0) rise++;
      else if (rate < 0) fall++;
      rows.push({ name: f.name, earn: dayEarn, rate, published: !!f.published });
    }

    rows.sort((a, b) => b.earn - a.earn);
    const base = assets - earn;
    return {
      label: `基金 ${rows.length}`,
      icon: "$(graph)",
      totals: { assets, earn, rate: base > 0 ? (earn / base) * 100 : 0 },
      rows,
      rise,
      fall,
      count: rows.length
    };
  }

  private stockSection(snap: Snapshot): Section {
    let assets = 0;
    let earn = 0;
    let rise = 0;
    let fall = 0;
    let held = 0;
    const rows: TooltipRow[] = [];

    for (const w of snap.watchlist) {
      const q = snap.quotes[w.code];
      if (!q) continue;
      // 悬浮面板只展示有持仓的股票，避免被自选列表撑长
      if (!(w.cost > 0 && w.shares > 0)) continue;

      held++;
      const dayEarn = q.change * w.shares;
      assets += q.price * w.shares;
      earn += dayEarn;
      if (q.pct > 0) rise++;
      else if (q.pct < 0) fall++;
      rows.push({ name: q.name || w.name, earn: dayEarn, rate: q.pct });
    }

    rows.sort((a, b) => b.earn - a.earn);
    const base = assets - earn;
    return {
      label: held ? `自选 · 持仓 ${held}` : "自选",
      icon: "$(pulse)",
      totals: { assets, earn, rate: base > 0 ? (earn / base) * 100 : 0 },
      rows,
      rise,
      fall,
      count: rows.length
    };
  }

  private buildTooltip(
    sections: Section[],
    snap: Snapshot,
    settings: Settings,
    palette: Palette
  ): vscode.MarkdownString {
    const assets = sections.reduce((sum, s) => sum + s.totals.assets, 0);
    const earn = sections.reduce((sum, s) => sum + s.totals.earn, 0);
    const rise = sections.reduce((sum, s) => sum + s.rise, 0);
    const fall = sections.reduce((sum, s) => sum + s.fall, 0);
    const base = assets - earn;
    const rate = base > 0 ? (earn / base) * 100 : 0;
    const anyEstimated = sections.some((s) => s.rows.some((r) => r.published === false));
    const rateLabel = anyEstimated ? "预估涨幅" : "当日涨幅";

    const md = new vscode.MarkdownString(undefined, true);
    md.supportHtml = true;
    md.isTrusted = true;

    const parts: string[] = ['<div style="line-height:1.6">'];
    parts.push(
      '<div style="font-size:13px;font-weight:600;margin-bottom:6px">Fund Valuation</div>'
    );
    parts.push(
      `<div style="margin-bottom:8px">当日收益 ${this.colored(earn, fmtSignedInt(earn), palette)}` +
        `&nbsp;&nbsp;${rateLabel} ${this.colored(rate, fmtPct(rate), palette)}</div>`
    );
    parts.push(
      `<div style="color:var(--vscode-descriptionForeground);font-size:11px;margin-bottom:10px">` +
        `总资产 ${fmtMoney(assets)} · ` +
        `<span style="color:${palette.rise}">↑${rise}</span> / ` +
        `<span style="color:${palette.fall}">↓${fall}</span> · ` +
        `${fmtTime(snap.updatedAt)} 更新</div>`
    );
    parts.push(
      `<div style="color:var(--vscode-descriptionForeground);font-size:11px;margin-bottom:10px">` +
        `数据来源 ${
          snap.live ? "养基宝实时" : snap.loggedIn ? "接口异常，暂无数据" : "未登录"
        }</div>`
    );

    for (const section of sections) {
      if (!section.rows.length) continue;
      parts.push(
        '<div style="font-size:11px;font-weight:600;color:var(--vscode-descriptionForeground);' +
          `margin:8px 0 4px">${section.label}</div>`
      );
      parts.push(this.tooltipTable(section.rows, palette));
    }

    parts.push(
      '<div style="color:var(--vscode-descriptionForeground);font-size:11px;margin-top:10px">' +
        "点击打开底部面板查看详情</div></div>"
    );

    md.appendMarkdown(parts.join(""));
    return md;
  }

  private tooltipTable(rows: TooltipRow[], palette: Palette): string {
    const out: string[] = [
      '<table style="border-collapse:collapse;width:100%;font-size:12px;line-height:1.5">',
      '<tr style="color:var(--vscode-descriptionForeground)">',
      '<th align="left" style="padding:2px 8px 2px 0;font-weight:500">名称</th>',
      '<th align="right" style="padding:2px 6px;font-weight:500">收益</th>',
      '<th align="right" style="padding:2px 0 2px 6px;font-weight:500">涨幅</th>',
      "</tr>"
    ];

    for (const row of rows.slice(0, MAX_ROWS)) {
      out.push(
        "<tr>",
        `<td style="padding:2px 8px 2px 0;max-width:120px;overflow:hidden;white-space:nowrap">` +
          `${this.badge(row.published)}${escapeHtml(truncate(row.name))}</td>`,
        `<td align="right" style="padding:2px 6px;white-space:nowrap">` +
          `${this.colored(row.earn, fmtSignedInt(row.earn), palette)}</td>`,
        `<td align="right" style="padding:2px 0 2px 6px;white-space:nowrap">` +
          `${this.colored(row.rate, fmtPct(row.rate), palette)}</td>`,
        "</tr>"
      );
    }

    if (rows.length > MAX_ROWS) {
      out.push(
        `<tr><td colspan="3" style="padding:4px 0;color:var(--vscode-descriptionForeground);font-size:11px">… 另有 ${rows.length - MAX_ROWS} 只</td></tr>`
      );
    }
    out.push("</table>");
    return out.join("");
  }

  private colored(v: number, text: string, palette: Palette): string {
    const color = v > 0 ? palette.rise : v < 0 ? palette.fall : palette.flat;
    return `<span style="color:${color};font-weight:600">${text}</span>`;
  }

  private badge(published?: boolean): string {
    if (published === undefined) return "";
    const label = published ? "实" : "估";
    const color = published ? "#3794ff" : "#b45309";
    return (
      `<span style="display:inline-block;font-size:9px;font-weight:600;line-height:1.15;` +
      `padding:0 3px;border-radius:3px;color:${color};background:${color}1f;border:1px solid ${color}47;` +
      `vertical-align:1px;margin-right:2px">${label}</span>`
    );
  }

  dispose(): void {
    this.items.forEach((item) => item.dispose());
    this.items = [];
  }
}

function truncate(name: string, max = NAME_LEN): string {
  if (name.length <= max) return name;
  return name.slice(0, max - 1) + "…";
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
