import { Quote } from "../types";

/** 沪深京与 ETF 的 secid 前缀规则 */
export function eastSecid(code: string): string {
  return (/^[569]/.test(code) ? "1." : "0.") + code;
}

function num(v: unknown): number {
  return typeof v === "number" && isFinite(v) ? v : 0;
}

interface EastResponse {
  data?: {
    diff?: Array<Record<string, unknown>>;
  };
}

export async function fetchQuotes(
  codes: string[],
  timeoutMs = 8000
): Promise<Record<string, Quote>> {
  if (!codes.length) return {};

  const secids = codes.map(eastSecid).join(",");
  const url =
    "https://push2.eastmoney.com/api/qt/ulist.np/get?secids=" +
    secids +
    "&fields=f2,f3,f12,f14,f18&fltt=2&_=" +
    Date.now();

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": "fund-helper-vscode/0.1.0" }
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    const json = (await res.json()) as EastResponse;
    const diff = json.data?.diff ?? [];
    const out: Record<string, Quote> = {};

    for (const d of diff) {
      const code = String(d.f12 ?? "");
      if (!code) continue;
      const price = num(d.f2);
      const prevClose = num(d.f18);
      out[code] = {
        name: String(d.f14 ?? code),
        price,
        prevClose,
        pct: num(d.f3),
        change: price && prevClose ? price - prevClose : 0
      };
    }
    return out;
  } finally {
    clearTimeout(timer);
  }
}

export async function probeStock(
  code: string
): Promise<{ code: string; name: string; quote: Quote } | null> {
  const map = await fetchQuotes([code]);
  const q = map[code];
  if (!q || !q.name || !q.price) return null;
  return { code, name: q.name, quote: q };
}
