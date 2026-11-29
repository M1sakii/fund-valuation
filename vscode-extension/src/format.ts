export function fmtSignedInt(v: number): string {
  return (v >= 0 ? "+" : "-") + Math.round(Math.abs(v)).toLocaleString("zh-CN");
}

export function fmtPct(v: number, digits = 2): string {
  return (v >= 0 ? "+" : "") + v.toFixed(digits) + "%";
}

export function fmtMoney(v: number): string {
  return v.toLocaleString("zh-CN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

export function fmtTime(ts: number): string {
  return new Date(ts).toLocaleTimeString("zh-CN", { hour12: false });
}

export function arrow(v: number): string {
  return v > 0 ? "▲ " : v < 0 ? "▼ " : "";
}
