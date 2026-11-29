(function () {
  "use strict";

  var HOST = window.__FUND_HOST__ || null;
  // 仅 ?demo=1 时加载演示数据，默认不展示任何示例持仓
  var DEMO = !HOST && /(^|[?&])demo=1(&|$)/.test(window.location.search);
  var DATA = window.FUND_DATA;
  var FUND = DATA.fund;

  if (!DEMO) {
    DATA.fund.items = [];
    DATA.fund.assets = 0;
    DATA.indices = [];
  }
  var STOCK_SEED = window.STOCK_SEED || [];
  var STOCK_SNAPSHOT = window.STOCK_QUOTES || {};

  var FUND_COLS = ["code", "sector", "rate", "earn", "hold", "actual", "err"];
  var STOCK_COLS = ["code", "price", "rate", "day", "cost", "shares", "pnl"];

  /* 列宽基准（px），渲染时归一化为百分比，保证表格始终撑满容器 */
  var DEFAULT_WIDTHS = {
    fund: { name: 176, code: 64, sector: 92, rate: 88, earn: 88, hold: 96, actual: 80, err: 64 },
    stock: { name: 128, code: 64, price: 80, rate: 88, day: 88, cost: 80, shares: 80, pnl: 96 }
  };

  var MASK = {
    name: "******",
    money: "*,***",
    pct: "**.**%",
    assets: "***,***.**",
    num: "**.**"
  };

  var state = {
    source: "own",
    palette: "default",
    themeMode: "auto",
    sort: {
      fund: { key: "rate", asc: false },
      stock: { key: "rate", asc: false }
    },
    showIndex: true,
    showValue: true,
    collapsed: { fund: false, stock: false },
    open: new Set(),
    cols: {
      fund: {
        code: true,
        sector: true,
        rate: true,
        earn: true,
        hold: true,
        actual: false,
        err: false
      },
      stock: {
        code: true,
        price: true,
        rate: true,
        day: true,
        cost: false,
        shares: false,
        pnl: true
      }
    },
    widths: {
      fund: Object.assign({}, DEFAULT_WIDTHS.fund),
      stock: Object.assign({}, DEFAULT_WIDTHS.stock)
    },
    privacy: {
      name: false,
      holding: false,
      gain: false,
      asset: false
    },
    loggedIn: false,
    accountId: 0
  };

  var watchlist = [];
  var quotes = {};
  var editingCode = null;

  var el = {
    statusLine: document.getElementById("statusLine"),
    indexGrid: document.getElementById("indexGrid"),
    sourceHint: document.getElementById("sourceHint"),
    fundTable: document.getElementById("fundTable"),
    fundRows: document.getElementById("fundRows"),
    stockTable: document.getElementById("stockTable"),
    stockRows: document.getElementById("stockRows"),
    fundCount: document.getElementById("fundCount"),
    stockCount: document.getElementById("stockCount"),
    fundAssets: document.getElementById("fundAssets"),
    fundEarn: document.getElementById("fundEarn"),
    fundRate: document.getElementById("fundRate"),
    stockAssets: document.getElementById("stockAssets"),
    stockEarn: document.getElementById("stockEarn"),
    stockRate: document.getElementById("stockRate"),
    privacyBtn: document.getElementById("privacyBtn"),
    privacyPop: document.getElementById("privacyPop"),
    hideAll: document.getElementById("hideAll"),
    settingsBtn: document.getElementById("settingsBtn"),
    refreshBtn: document.getElementById("refreshBtn"),
    addStockBtn: document.getElementById("addStockBtn"),
    modal: document.getElementById("settingsModal"),
    closeSettings: document.getElementById("closeSettings"),
    doneSettings: document.getElementById("doneSettings"),
    toggleIndex: document.getElementById("toggleIndex"),
    toggleValue: document.getElementById("toggleValue"),
    addStockModal: document.getElementById("addStockModal"),
    closeAddStock: document.getElementById("closeAddStock"),
    stockCodeInput: document.getElementById("stockCodeInput"),
    addCostInput: document.getElementById("addCostInput"),
    addSharesInput: document.getElementById("addSharesInput"),
    addStockHint: document.getElementById("addStockHint"),
    confirmAddStock: document.getElementById("confirmAddStock"),
    positionModal: document.getElementById("positionModal"),
    closePosition: document.getElementById("closePosition"),
    positionTitle: document.getElementById("positionTitle"),
    positionName: document.getElementById("positionName"),
    costInput: document.getElementById("costInput"),
    sharesInput: document.getElementById("sharesInput"),
    positionPreview: document.getElementById("positionPreview"),
    clearPosition: document.getElementById("clearPosition"),
    savePosition: document.getElementById("savePosition"),
    loginSection: document.getElementById("loginSection"),
    loginDesc: document.getElementById("loginDesc"),
    loginBox: document.getElementById("loginBox"),
    loginQr: document.getElementById("loginQr"),
    loginStatus: document.getElementById("loginStatus"),
    loginBtn: document.getElementById("loginBtn"),
    logoutBtn: document.getElementById("logoutBtn"),
    fundAccounts: document.getElementById("fundAccounts"),
    resetWidths: document.getElementById("resetWidths")
  };

  /* ---------- 格式化 ---------- */
  function fmtNum(v) {
    return v.toLocaleString("zh-CN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  }

  function fmtInt(v) {
    return Math.round(v).toLocaleString("zh-CN");
  }

  function fmtSignedInt(v) {
    return (v >= 0 ? "+" : "-") + Math.round(Math.abs(v)).toLocaleString("zh-CN");
  }

  function fmtPct(v) {
    return (v >= 0 ? "+" : "") + v.toFixed(2);
  }

  function rateCls(v) {
    return v > 0 ? "up" : v < 0 ? "down" : "flat";
  }

  /** 已公布实际净值时，在数字右下角加「实」标记 */
  function rateText(v, published) {
    var text = fmtPct(v) + "%";
    if (!published) return text;
    return '<span class="rate-val">' + text + '<i class="rate-flag">实</i></span>';
  }

  function modelRate(f) {
    return state.source === "yjb" ? f.yjb : f.own;
  }

  /**
   * 当日收益 = 今日市值 - 昨日市值
   * 昨日市值 = 今日市值 / (1 + 涨跌幅)，不能直接用今日市值 × 涨幅，否则会高估
   */
  function dayEarnOf(value, rate) {
    var factor = 1 + rate / 100;
    return factor > 0 ? value - value / factor : 0;
  }

  /** 外部字符串统一转义后再拼进 innerHTML */
  function esc(v) {
    return String(v == null ? "" : v)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  /* ---------- 股票基础 ---------- */
  function eastSecid(code) {
    return (/^[569]/.test(code) ? "1." : "0.") + code;
  }

  function loadWatchlist() {
    if (HOST) {
      watchlist = []; // 真实数据由 Host 下发，不使用示例数据
      return;
    }
    var raw = null;
    try {
      raw = localStorage.getItem("fh-watchlist");
    } catch (err) {
      raw = null;
    }
    if (raw) {
      try {
        var arr = JSON.parse(raw);
        if (Array.isArray(arr)) {
          watchlist = arr
            .filter(function (x) { return x && /^\d{6}$/.test(String(x.code)); })
            .map(function (x) {
              return {
                code: String(x.code),
                name: String(x.name || x.code),
                cost: Number(x.cost) || 0,
                shares: Number(x.shares) || 0
              };
            });
          return;
        }
      } catch (err) {
        /* 数据损坏时回退种子 */
      }
    }
    watchlist = DEMO
      ? STOCK_SEED.map(function (x) {
          return { code: x.code, name: x.name, cost: x.cost, shares: x.shares };
        })
      : [];
  }

  function saveWatchlist() {
    if (HOST) {
      HOST.request("watchlist.set", watchlist).catch(function () {});
      return;
    }
    try {
      localStorage.setItem("fh-watchlist", JSON.stringify(watchlist));
    } catch (err) {
      /* 忽略 */
    }
  }

  function seedQuotes() {
    if (HOST || !DEMO) return; // 仅演示模式加载离线快照
    Object.keys(STOCK_SNAPSHOT).forEach(function (code) {
      quotes[code] = Object.assign({}, STOCK_SNAPSHOT[code]);
    });
  }

  function quoteOf(code) {
    return quotes[code] || { name: code, price: 0, pct: 0, change: 0 };
  }

  function isHeld(item) {
    return item.shares > 0 && item.cost > 0;
  }

  function stockValue(item) {
    return isHeld(item) ? quoteOf(item.code).price * item.shares : 0;
  }

  function stockPnl(item) {
    if (!isHeld(item)) return 0;
    return (quoteOf(item.code).price - item.cost) * item.shares;
  }

  function stockDayEarn(item) {
    if (!isHeld(item)) return 0;
    return quoteOf(item.code).change * item.shares;
  }

  /* ---------- 行情 ---------- */
  function num(v) {
    return typeof v === "number" ? v : 0;
  }

  function fetchQuotes(codes) {
    if (!codes.length) return Promise.resolve({});
    var url =
      "https://push2.eastmoney.com/api/qt/ulist.np/get?secids=" +
      codes.map(eastSecid).join(",") +
      "&fields=f2,f3,f12,f14,f18&fltt=2&_=" + Date.now();

    return fetch(url, { credentials: "omit" })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        var diff = (j && j.data && j.data.diff) || [];
        var out = {};
        diff.forEach(function (d) {
          if (!d || !d.f12) return;
          var price = num(d.f2);
          var prev = num(d.f18);
          out[d.f12] = {
            name: d.f14 || d.f12,
            price: price,
            prevClose: prev,
            pct: num(d.f3),
            change: price && prev ? price - prev : 0
          };
        });
        return out;
      });
  }

  function refreshQuotes() {
    if (HOST) {
      HOST.request("refresh").catch(function () {});
      return;
    }
    if (!watchlist.length) return;
    fetchQuotes(watchlist.map(function (w) { return w.code; }))
      .then(function (map) {
        Object.keys(map).forEach(function (code) {
          quotes[code] = map[code];
          watchlist.forEach(function (w) {
            if (w.code === code && map[code].name) w.name = map[code].name;
          });
        });
        saveWatchlist();
        renderGroupHeads();
        renderTables();
      })
      .catch(function () {
        /* 失败时保留本地快照 */
      });
  }

  function probeStock(code) {
    if (HOST) {
      return HOST.request("probe", { code: code }).catch(function () { return null; });
    }
    return fetchQuotes([code])
      .then(function (map) {
        var q = map[code];
        if (!q || !q.name || !q.price) return null;
        return { code: code, name: q.name, quote: q };
      })
      .catch(function () { return null; });
  }

  /* ---------- 多账户 ---------- */
  function accounts() {
    return Array.isArray(DATA.accounts) ? DATA.accounts : [];
  }

  function activeAccount() {
    var list = accounts();
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === state.accountId) return list[i];
    }
    return null;
  }

  /** 按当前账户筛选持仓，跨账户持有按分配金额重算 */
  function fundsForAccount() {
    if (!state.accountId) return FUND.items;
    var out = [];
    FUND.items.forEach(function (f) {
      var alloc = (f.accounts || []).filter(function (a) {
        return a.id === state.accountId;
      })[0];
      if (!alloc) return;
      out.push(
        Object.assign({}, f, { value: alloc.value, holdEarn: alloc.holdEarn })
      );
    });
    return out;
  }

  function renderAccounts() {
    if (!el.fundAccounts) return;
    var list = accounts();
    if (!HOST || list.length <= 1) {
      el.fundAccounts.hidden = true;
      el.fundAccounts.innerHTML = "";
      return;
    }
    var exists = list.some(function (a) { return a.id === state.accountId; });
    if (!exists) state.accountId = 0;

    el.fundAccounts.hidden = false;
    el.fundAccounts.innerHTML =
      '<span class="account-label">账户</span>' +
      list
        .map(function (a) {
          return (
            '<button class="account-tab' + (a.id === state.accountId ? " is-active" : "") +
            '" type="button" data-account="' + a.id + '">' +
            esc(a.title) + ' <span class="account-count">' + a.count + "</span></button>"
          );
        })
        .join("");
  }

  /* ---------- 汇总 ---------- */
  function fundStats(items) {
    var list = items || fundsForAccount();
    var assets = 0;
    var earn = 0;
    list.forEach(function (f) {
      assets += f.value;
      earn += dayEarnOf(f.value, modelRate(f));
    });
    var base = assets - earn;
    return { assets: assets, earn: earn, rate: base > 0 ? (earn / base) * 100 : 0 };
  }

  function stockStats() {
    var assets = 0;
    var earn = 0;
    watchlist.forEach(function (s) {
      assets += stockValue(s);
      earn += stockDayEarn(s);
    });
    var base = assets - earn;
    return { assets: assets, earn: earn, rate: base > 0 ? (earn / base) * 100 : 0 };
  }

  /* ---------- 顶部 ---------- */
  function renderProfile() {
    el.statusLine.textContent = DATA.status + " · " + DATA.time + " 更新";
  }

  function renderIndices() {
    var list = Array.isArray(DATA.indices) ? DATA.indices : [];
    var show = state.showIndex && list.length > 0;
    el.indexGrid.style.display = show ? "grid" : "none";
    if (!show) {
      el.indexGrid.innerHTML = "";
      return;
    }
    el.indexGrid.innerHTML = list
      .map(function (ix) {
        return (
          '<div class="index-card">' +
            '<div class="card-label">' + esc(ix.name) + "</div>" +
            '<div class="card-value">' +
              '<span class="card-main">' + ix.value + "</span>" +
              '<span class="card-rate ' + rateCls(ix.pct) + '">' + fmtPct(ix.pct) + "%</span>" +
            "</div>" +
          "</div>"
        );
      })
      .join("");
  }

  function renderSourceHint() {
    el.sourceHint.textContent = state.source === "yjb" ? "基金 · 养基宝" : "基金 · 内置";
  }

  function renderGroupHeads() {
    var p = state.privacy;
    var list = fundsForAccount();
    var acc = activeAccount();
    var fs = acc ? { assets: acc.assets, earn: acc.income, rate: acc.rate } : fundStats(list);
    var ss = stockStats();
    var heldCount = watchlist.filter(isHeld).length;
    var hasFund = list.length > 0;
    var hasStock = heldCount > 0;

    el.fundCount.textContent = list.length + " 只";
    el.stockCount.textContent =
      watchlist.length + " 只" + (heldCount ? " · 持仓 " + heldCount : "");

    el.fundAssets.textContent = p.asset ? MASK.assets : hasFund ? fmtNum(fs.assets) : "—";
    el.fundEarn.textContent = p.gain ? MASK.money : hasFund ? fmtSignedInt(fs.earn) : "—";
    el.fundRate.textContent = hasFund
      ? "(" + (p.gain ? MASK.pct : fmtPct(fs.rate) + "%") + ")"
      : "";
    el.fundEarn.className = "group-earn " + (p.gain || !hasFund ? "flat" : rateCls(fs.earn));
    el.fundRate.className = "group-rate " + (p.gain || !hasFund ? "flat" : rateCls(fs.rate));

    el.stockAssets.textContent = p.asset ? MASK.assets : hasStock ? fmtNum(ss.assets) : "—";
    el.stockEarn.textContent = p.gain ? MASK.money : hasStock ? fmtSignedInt(ss.earn) : "—";
    el.stockRate.textContent = hasStock
      ? "(" + (p.gain ? MASK.pct : fmtPct(ss.rate) + "%") + ")"
      : "";
    el.stockEarn.className = "group-earn " + (p.gain || !hasStock ? "flat" : rateCls(ss.earn));
    el.stockRate.className = "group-rate " + (p.gain || !hasStock ? "flat" : rateCls(ss.rate));
  }

  /* ---------- 详情 ---------- */
  function fundDetailHTML(f) {
    var d = f.detail || {};
    if (Array.isArray(d.lines)) {
      return d.lines
        .map(function (l) {
          return '<dl class="detail-line"><dt>' + esc(l[0]) + "</dt><dd>" + esc(l[1]) + "</dd></dl>";
        })
        .join("");
    }
    var lines = [];

    if (f.method === "index") {
      lines.push(["估值方法", f.methodName]);
      lines.push(["跟踪指数", d.indexName]);
      lines.push(["指数涨跌", fmtPct(d.indexPct) + "%"]);
      lines.push(["仓位系数", d.ratio + "%"]);
      lines.push(["计算式", fmtPct(d.indexPct) + "% × " + d.ratio + "% = " + f.own.toFixed(2) + "%"]);
    } else {
      var b = d.backtest;
      lines.push(["估值方法", f.methodName]);
      lines.push(["前十大覆盖", d.coverage.toFixed(2) + "% · 股票仓位 " + d.stockPos.toFixed(2) + "%"]);
      lines.push(["前十大贡献", fmtPct(d.topContrib) + " pp"]);
      lines.push(["残余贡献", fmtPct(d.residualContrib) + " pp"]);
      lines.push(["30日误差", "前十大 " + b.a.toFixed(2) + " · 融合 " + b.b.toFixed(2) + " · 自适应 " + b.d.toFixed(2) + " pp"]);
    }

    return lines
      .map(function (l) {
        return '<dl class="detail-line"><dt>' + esc(l[0]) + "</dt><dd>" + esc(l[1]) + "</dd></dl>";
      })
      .join("");
  }

  function stockDetailHTML(s) {
    var q = quoteOf(s.code);
    var lines = [
      ["现价", q.price ? q.price.toFixed(2) : "—"],
      ["昨收", q.prevClose ? q.prevClose.toFixed(2) : "—"],
      ["涨跌额", q.change ? (q.change > 0 ? "+" : "") + q.change.toFixed(2) : "0.00"],
      ["持仓成本", isHeld(s) ? fmtNum(s.cost * s.shares) : "未设置"],
      ["累计盈亏", isHeld(s) ? fmtSignedInt(stockPnl(s)) + "（" + fmtPct(s.cost ? (q.price - s.cost) / s.cost * 100 : 0) + "%）" : "—"]
    ];
    return lines
      .map(function (l) {
        return '<dl class="detail-line"><dt>' + esc(l[0]) + "</dt><dd>" + esc(l[1]) + "</dd></dl>";
      })
      .join("");
  }

  /* ---------- 基金行 ---------- */
  function fundRowHTML(f, span) {
    var p = state.privacy;
    var rate = modelRate(f);
    var earn = dayEarnOf(f.value, rate);
    var err = rate - f.actual;
    var open = state.open.has("fund:" + f.code);
    var cost = f.value - f.holdEarn;
    var holdRate = cost > 0 ? (f.holdEarn / cost) * 100 : 0;
    var holdCls = p.holding ? "flat" : rateCls(f.holdEarn);

    var cells =
      '<td class="c-name">' +
        '<span class="cell-name">' + (p.name ? MASK.name : esc(f.name)) + "</span>" +
        (state.showValue
          ? '<span class="cell-value">市值 ' + (p.holding ? MASK.money : fmtNum(f.value)) + "</span>"
          : "") +
      "</td>" +
      '<td class="c-code cell-code">' + f.code + "</td>" +
      '<td class="c-sector cell-sector">' + esc(f.sector) + "</td>" +
      '<td class="c-rate ' + (p.gain ? "flat" : rateCls(rate)) + ' cell-strong">' +
        (p.gain ? MASK.pct : rateText(rate, f.published)) +
      "</td>" +
      '<td class="c-earn ' + (p.gain ? "flat" : rateCls(earn)) + ' cell-strong">' +
        (p.gain ? MASK.money : fmtSignedInt(earn)) +
      "</td>" +
      '<td class="c-hold ' + holdCls + ' cell-hold">' +
        (p.holding ? MASK.money : fmtSignedInt(f.holdEarn)) +
        '<span class="cell-hold-rate">(' +
          (p.holding ? MASK.pct : fmtPct(holdRate) + "%") +
        ")</span>" +
      "</td>" +
      '<td class="c-actual ' + (p.gain ? "flat" : rateCls(f.actual)) + ' cell-num">' +
        (p.gain ? MASK.pct : fmtPct(f.actual) + "%") +
      "</td>" +
      '<td class="c-err cell-num">' + (p.gain ? MASK.num : fmtPct(err)) + "</td>";

    var html = '<tr class="fund-row" data-key="fund:' + f.code + '">' + cells + "</tr>";
    if (open) {
      html += '<tr class="detail-row"><td colspan="' + span + '">' + fundDetailHTML(f) + "</td></tr>";
    }
    return html;
  }

  /* ---------- 股票行 ---------- */
  function stockRowHTML(s, span) {
    var p = state.privacy;
    var q = quoteOf(s.code);
    var held = isHeld(s);
    var open = state.open.has("stock:" + s.code);
    var pnl = stockPnl(s);
    var dayEarn = stockDayEarn(s);
    var pnlRate = held && s.cost > 0 ? ((q.price - s.cost) / s.cost) * 100 : 0;
    var pnlCls = p.holding ? "flat" : rateCls(pnl);
    var dayCls = p.gain ? "flat" : rateCls(dayEarn);
    var rateClass = p.gain ? "flat" : rateCls(q.pct);

    var cells =
      '<td class="c-name">' +
        '<span class="cell-name">' + (p.name ? MASK.name : esc(q.name || s.name)) + "</span>" +
        (state.showValue
          ? '<span class="cell-value">' +
              (held ? "市值 " + (p.holding ? MASK.money : fmtNum(q.price * s.shares)) : "未持仓") +
            "</span>"
          : "") +
      "</td>" +
      '<td class="c-code cell-code">' + s.code + "</td>" +
      '<td class="c-price cell-num">' +
        (p.asset ? MASK.num : q.price ? q.price.toFixed(2) : "—") +
      "</td>" +
      '<td class="c-rate ' + rateClass + ' cell-strong">' +
        (p.gain ? MASK.pct : q.price ? fmtPct(q.pct) + "%" : "—") +
      "</td>" +
      '<td class="c-day ' + dayCls + ' cell-num">' +
        (held ? (p.gain ? MASK.money : fmtSignedInt(dayEarn)) : "—") +
      "</td>" +
      '<td class="c-cost cell-num">' +
        (held ? (p.holding ? MASK.num : s.cost.toFixed(3)) : "—") +
      "</td>" +
      '<td class="c-shares cell-num">' +
        (held ? (p.holding ? MASK.num : fmtInt(s.shares)) : "—") +
      "</td>" +
      '<td class="c-pnl ' + pnlCls + ' cell-hold">' +
        (held ? (p.holding ? MASK.money : fmtSignedInt(pnl)) : "—") +
        (held
          ? '<span class="cell-hold-rate">(' +
              (p.holding ? MASK.pct : fmtPct(pnlRate) + "%") +
            ")</span>"
          : "") +
      "</td>";

    var html =
      '<tr class="fund-row' + (held ? " is-held" : "") + '" data-key="stock:' + s.code + '">' +
        cells +
      "</tr>";
    if (open) {
      html += '<tr class="detail-row"><td colspan="' + span + '">' + stockDetailHTML(s) + "</td></tr>";
    }
    return html;
  }

  /* ---------- 排序 ---------- */
  function sortFunds() {
    var s = state.sort.fund;
    return fundsForAccount().slice().sort(function (a, b) {
      var va;
      var vb;
      if (s.key === "rate") {
        va = modelRate(a);
        vb = modelRate(b);
      } else if (s.key === "earn") {
        va = (a.value * modelRate(a)) / 100;
        vb = (b.value * modelRate(b)) / 100;
      } else {
        va = a.value;
        vb = b.value;
      }
      return s.asc ? va - vb : vb - va;
    });
  }

  function sortStocks() {
    var s = state.sort.stock;
    return watchlist.slice().sort(function (a, b) {
      var va;
      var vb;
      if (s.key === "rate") {
        va = quoteOf(a.code).pct;
        vb = quoteOf(b.code).pct;
      } else if (s.key === "earn") {
        va = stockPnl(a);
        vb = stockPnl(b);
      } else {
        va = stockValue(a);
        vb = stockValue(b);
      }
      return s.asc ? va - vb : vb - va;
    });
  }

  function visibleCols(group) {
    var keys = group === "fund" ? FUND_COLS : STOCK_COLS;
    return keys.filter(function (k) { return state.cols[group][k]; });
  }

  function applyCols() {
    el.fundTable.dataset.hide = FUND_COLS
      .filter(function (k) { return !state.cols.fund[k]; })
      .join(" ");
    el.stockTable.dataset.hide = STOCK_COLS
      .filter(function (k) { return !state.cols.stock[k]; })
      .join(" ");
    applyWidths("fund");
    applyWidths("stock");
  }

  /* ---------- 列宽 ---------- */
  function colKeyOf(th) {
    var m = /(?:^|\s)c-([a-z]+)/.exec(th.className || "");
    return m ? m[1] : "";
  }

  function bindResizers(table) {
    if (!table) return;
    Array.prototype.forEach.call(table.querySelectorAll("thead th"), function (th) {
      if (colKeyOf(th) && !th.querySelector(".col-resizer")) {
        var grip = document.createElement("span");
        grip.className = "col-resizer";
        grip.setAttribute("aria-hidden", "true");
        th.appendChild(grip);
      }
    });
  }

  function applyWidths(group) {
    var table = group === "fund" ? el.fundTable : el.stockTable;
    if (!table) return;

    var ths = Array.prototype.slice.call(table.querySelectorAll("thead th"));
    var visible = [];
    var total = 0;

    ths.forEach(function (th) {
      var key = colKeyOf(th);
      if (!key) return;
      if (window.getComputedStyle(th).display === "none") {
        th.style.width = "0";
        return;
      }
      var w = Number(state.widths[group][key]);
      if (!(w > 0)) w = DEFAULT_WIDTHS[group][key] || 80;
      th.dataset.baseWidth = String(w);
      visible.push(th);
      total += w;
    });

    if (!total) return;
    visible.forEach(function (th) {
      var w = Number(th.dataset.baseWidth);
      th.style.width = ((w / total) * 100).toFixed(4) + "%";
    });
  }

  var resizing = null;

  function onResizeStart(e) {
    var grip = e.target.closest ? e.target.closest(".col-resizer") : null;
    if (!grip) return;

    var th = grip.parentNode;
    var table = th.closest("table");
    if (!table) return;

    var group = table.id === "fundTable" ? "fund" : "stock";
    var ths = Array.prototype.slice
      .call(table.querySelectorAll("thead th"))
      .filter(function (t) { return window.getComputedStyle(t).display !== "none"; });
    var index = ths.indexOf(th);
    var next = index >= 0 ? ths[index + 1] : null;

    resizing = {
      group: group,
      key: colKeyOf(th),
      nextKey: next ? colKeyOf(next) : "",
      startX: e.clientX,
      startW: Number(th.dataset.baseWidth) || 80,
      nextW: next ? Number(next.dataset.baseWidth) || 80 : 0,
      table: table
    };

    table.classList.add("is-resizing");
    document.body.classList.add("is-col-resizing");
    e.preventDefault();
  }

  function onResizeMove(e) {
    if (!resizing) return;

    var delta = e.clientX - resizing.startX;
    var min = 48;
    var w = Math.max(min, Math.round(resizing.startW + delta));
    var nextW = resizing.nextW;

    if (resizing.nextKey) {
      nextW = resizing.nextW - (w - resizing.startW);
      if (nextW < min) {
        nextW = min;
        w = resizing.startW + (resizing.nextW - min);
      }
      state.widths[resizing.group][resizing.nextKey] = Math.round(nextW);
    }

    state.widths[resizing.group][resizing.key] = w;
    applyWidths(resizing.group);
  }

  function onResizeEnd() {
    if (!resizing) return;
    resizing.table.classList.remove("is-resizing");
    document.body.classList.remove("is-col-resizing");
    resizing = null;
    persist();
  }

  document.addEventListener("mousedown", onResizeStart);
  document.addEventListener("mousemove", onResizeMove);
  document.addEventListener("mouseup", onResizeEnd);

  if (el.resetWidths) {
    el.resetWidths.addEventListener("click", function () {
      ["fund", "stock"].forEach(function (g) {
        state.widths[g] = Object.assign({}, DEFAULT_WIDTHS[g]);
      });
      applyCols();
      persist();
      el.resetWidths.textContent = "已重置";
      setTimeout(function () {
        el.resetWidths.textContent = "重置列宽";
      }, 1500);
    });
  }

  function emptyRowHTML(span, text, action) {
    var btn = "";
    if (action === "login") {
      btn = '<button class="empty-btn" type="button" data-empty="login">扫码登录</button>';
    } else if (action === "stock") {
      btn = '<button class="empty-btn" type="button" data-empty="stock">添加自选</button>';
    }
    return (
      '<tr class="empty-row"><td colspan="' + span + '">' +
        '<div class="empty-state">' +
          '<span class="empty-text">' + esc(text) + "</span>" +
          btn +
        "</div>" +
      "</td></tr>"
    );
  }

  function renderTables() {
    var fundSpan = 1 + visibleCols("fund").length;
    var stockSpan = 1 + visibleCols("stock").length;

    var fundEmptyText = HOST
      ? state.loggedIn
        ? "暂无基金持仓"
        : "未登录，登录后同步真实持仓"
      : "暂无基金数据";

    var funds = sortFunds();
    el.fundRows.innerHTML = funds.length
      ? funds
          .map(function (f) { return fundRowHTML(f, fundSpan); })
          .join("")
      : emptyRowHTML(
          fundSpan,
          fundEmptyText,
          HOST && !state.loggedIn ? "login" : ""
        );

    var stocks = sortStocks();
    el.stockRows.innerHTML = stocks.length
      ? stocks
          .map(function (s) { return stockRowHTML(s, stockSpan); })
          .join("")
      : emptyRowHTML(stockSpan, "暂无自选", "stock");
  }

  /* ---------- 折叠 ---------- */
  function applyCollapsed() {
    document.querySelectorAll(".group").forEach(function (g) {
      var key = g.dataset.group;
      var collapsed = !!state.collapsed[key];
      g.classList.toggle("is-collapsed", collapsed);
      var head = g.querySelector(".group-head");
      if (head) head.setAttribute("aria-expanded", String(!collapsed));
    });
  }

  /* ---------- 隐私 ---------- */
  function syncPrivacyUI() {
    var p = state.privacy;
    var any = p.name || p.holding || p.gain || p.asset;
    document.body.classList.toggle("is-masked", any);

    document.querySelectorAll(".pop-row input[data-hide]").forEach(function (cb) {
      cb.checked = !!p[cb.dataset.hide];
    });
    el.hideAll.checked = p.name && p.holding && p.gain && p.asset;
  }

  function applyPrivacy() {
    syncPrivacyUI();
    renderGroupHeads();
    renderTables();
  }

  function renderAll() {
    renderIndices();
    renderSourceHint();
    renderAccounts();
    applyCols();
    applyCollapsed();
    applyPrivacy();
  }

  /* ---------- 登录 ---------- */
  function renderLogin() {
    if (!el.loginSection) return;
    if (!HOST) {
      el.loginSection.hidden = true;
      return;
    }
    el.loginSection.hidden = false;
    el.loginDesc.textContent = state.loggedIn
      ? "已登录，基金数据来自养基宝实时接口"
      : "登录后同步真实基金持仓与估值，未登录时使用本地快照";
    el.logoutBtn.hidden = !state.loggedIn;
    el.loginBtn.textContent = state.loggedIn ? "重新扫码" : "扫码登录";
  }

  function showLogin(payload) {
    var p = payload || {};
    if (p.state === "waiting") {
      el.loginBox.hidden = false;
      el.loginQr.src = p.qr || "";
      el.loginStatus.textContent = "请使用养基宝 App 扫码，二维码 2 分钟内有效";
      el.loginBtn.disabled = true;
    } else if (p.state === "ok") {
      state.loggedIn = true;
      el.loginBox.hidden = true;
      el.loginBtn.disabled = false;
      el.loginStatus.textContent = "登录成功";
      renderLogin();
      closeSettings();
      renderTables();
    } else if (p.state === "expired") {
      el.loginBox.hidden = false;
      el.loginQr.src = "";
      el.loginStatus.textContent = "二维码已过期，请重新获取";
      el.loginBtn.disabled = false;
    } else if (p.state === "logout") {
      state.loggedIn = false;
      el.loginBox.hidden = true;
      el.loginBtn.disabled = false;
      el.loginStatus.textContent = "";
      renderLogin();
    } else if (p.state === "error") {
      el.loginBtn.disabled = false;
      el.loginStatus.textContent = p.message || "登录失败";
    }
  }

  function startLogin() {
    if (!HOST || !el.loginBtn || el.loginBtn.disabled) return;
    el.loginBtn.disabled = true;
    el.loginBox.hidden = false;
    el.loginQr.src = "";
    el.loginStatus.textContent = "正在获取二维码…";
    HOST.request("login.start").catch(function (e) {
      el.loginBtn.disabled = false;
      el.loginStatus.textContent = "获取二维码失败：" + (e && e.message ? e.message : "未知错误");
    });
  }

  function bindLogin() {
    if (!HOST || !el.loginBtn) return;
    el.loginBtn.addEventListener("click", startLogin);
    el.logoutBtn.addEventListener("click", function () {
      HOST.request("logout").catch(function () {});
    });
  }

  /* ---------- 设置 ---------- */
  /* 跟随编辑器时，从宿主 body 的 vscode-* 类判断实际明暗；浏览器态退化到系统偏好 */
  function detectTheme() {
    var cls = document.body.classList;
    if (cls.contains("vscode-light") || cls.contains("vscode-high-contrast-light")) return "light";
    if (cls.contains("vscode-dark") || cls.contains("vscode-high-contrast")) return "dark";
    try {
      if (window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches) {
        return "light";
      }
    } catch (err) {
      /* 忽略 */
    }
    return "dark";
  }

  function applyThemeMode() {
    document.documentElement.dataset.themeMode = state.themeMode;
    document.documentElement.dataset.theme =
      state.themeMode === "auto" ? detectTheme() : state.themeMode;
  }

  function syncSettingsUI() {
    document.querySelectorAll(".option[data-source]").forEach(function (b) {
      b.classList.toggle("is-active", b.dataset.source === state.source);
    });
    el.toggleIndex.checked = state.showIndex;
    el.toggleValue.checked = state.showValue;
    document.querySelectorAll(".col-item input[data-col]").forEach(function (cb) {
      var g = cb.dataset.colGroup || "fund";
      cb.checked = !!state.cols[g][cb.dataset.col];
    });
    document.querySelectorAll(".theme-seg button").forEach(function (b) {
      b.classList.toggle("is-active", b.dataset.themeVal === state.themeMode);
    });
    document.querySelectorAll(".palette-option").forEach(function (b) {
      b.classList.toggle("is-active", b.dataset.paletteVal === state.palette);
    });
  }

  function openSettings() {
    syncSettingsUI();
    el.modal.hidden = false;
    el.closeSettings.focus();
  }

  function closeSettings() {
    el.modal.hidden = true;
    el.settingsBtn.focus();
  }

  function pickSettings() {
    return {
      source: state.source,
      palette: state.palette,
      showIndex: state.showIndex,
      showValue: state.showValue,
      sort: state.sort,
      cols: state.cols,
      widths: state.widths,
      privacy: state.privacy,
      collapsed: state.collapsed,
      accountId: state.accountId,
      theme: state.themeMode
    };
  }

  function persist() {
    if (HOST) {
      HOST.request("settings.patch", pickSettings()).catch(function () {});
      return;
    }
    try {
      localStorage.setItem("fh-settings", JSON.stringify(pickSettings()));
    } catch (err) {
      /* 忽略 */
    }
  }

  function applySettingsObject(s) {
    if (!s || typeof s !== "object") return;
    if (s.source === "yjb" || s.source === "own") state.source = s.source;
    if (s.palette === "default" || s.palette === "code") state.palette = s.palette;
    if (typeof s.showIndex === "boolean") state.showIndex = s.showIndex;
    if (typeof s.showValue === "boolean") state.showValue = s.showValue;
    if (s.cols) {
      if (typeof s.cols.code === "boolean") {
        FUND_COLS.forEach(function (k) {
          if (typeof s.cols[k] === "boolean") state.cols.fund[k] = s.cols[k];
        });
      } else {
        ["fund", "stock"].forEach(function (g) {
          if (!s.cols[g]) return;
          var keys = g === "fund" ? FUND_COLS : STOCK_COLS;
          keys.forEach(function (k) {
            if (typeof s.cols[g][k] === "boolean") state.cols[g][k] = s.cols[g][k];
          });
        });
      }
    }
    if (s.widths && typeof s.widths === "object") {
      ["fund", "stock"].forEach(function (g) {
        if (!s.widths[g]) return;
        Object.keys(DEFAULT_WIDTHS[g]).forEach(function (k) {
          var v = Number(s.widths[g][k]);
          if (isFinite(v) && v >= 24 && v <= 800) state.widths[g][k] = v;
        });
      });
    }
    if (s.sort) {
      if (typeof s.sort === "string") {
        state.sort.fund.key = s.sort;
        if (typeof s.asc === "boolean") state.sort.fund.asc = s.asc;
      } else {
        ["fund", "stock"].forEach(function (g) {
          if (!s.sort[g]) return;
          if (typeof s.sort[g].key === "string") state.sort[g].key = s.sort[g].key;
          if (typeof s.sort[g].asc === "boolean") state.sort[g].asc = s.sort[g].asc;
        });
      }
    }
    if (s.privacy) {
      ["name", "holding", "gain", "asset"].forEach(function (k) {
        if (typeof s.privacy[k] === "boolean") state.privacy[k] = s.privacy[k];
      });
    }
    if (s.collapsed) {
      ["fund", "stock"].forEach(function (k) {
        if (typeof s.collapsed[k] === "boolean") state.collapsed[k] = s.collapsed[k];
      });
    }
    if (typeof s.accountId === "number") state.accountId = s.accountId;
    if (s.theme === "auto" || s.theme === "light" || s.theme === "dark") {
      state.themeMode = s.theme;
      applyThemeMode();
    }
  }

  function restore() {
    if (HOST) return; // 偏好由 Host 的 config 消息下发
    var raw = null;
    try {
      raw = localStorage.getItem("fh-settings");
    } catch (err) {
      raw = null;
    }
    if (!raw) return;
    try {
      applySettingsObject(JSON.parse(raw));
    } catch (err) {
      /* 数据损坏时用默认值 */
    }
  }

  function applySnapshot(snap) {
    if (!snap) return;
    if (typeof snap.date === "string") DATA.date = snap.date;
    if (typeof snap.status === "string") DATA.status = snap.status;
    if (typeof snap.time === "string") DATA.time = snap.time;
    if (Array.isArray(snap.indices)) DATA.indices = snap.indices;
    if (snap.fund) {
      if (typeof snap.fund.assets === "number") FUND.assets = snap.fund.assets;
      if (Array.isArray(snap.fund.items)) FUND.items = snap.fund.items;
    }
    if (Array.isArray(snap.watchlist)) watchlist = snap.watchlist;
    if (snap.quotes && typeof snap.quotes === "object") quotes = snap.quotes;
    DATA.accounts = Array.isArray(snap.accounts) ? snap.accounts : [];
    state.loggedIn = !!snap.loggedIn;
    renderLogin();
    renderProfile();
    renderAll();
  }

  function applyConfig(cfg) {
    if (!cfg) return;
    applySettingsObject(cfg.ui);

    if (cfg.source === "own" || cfg.source === "yjb") state.source = cfg.source;
    if (cfg.palette === "default" || cfg.palette === "code") state.palette = cfg.palette;
    if (cfg.themeMode === "auto" || cfg.themeMode === "dark" || cfg.themeMode === "light") {
      state.themeMode = cfg.themeMode;
      document.documentElement.dataset.themeMode = cfg.themeMode;
    }
    if (cfg.theme === "dark" || cfg.theme === "light") {
      document.documentElement.dataset.theme = cfg.theme;
    }
    if (cfg.hiddenCols && typeof cfg.hiddenCols === "object") {
      if (Array.isArray(cfg.hiddenCols.fund)) {
        FUND_COLS.forEach(function (k) {
          state.cols.fund[k] = cfg.hiddenCols.fund.indexOf(k) < 0;
        });
      }
      if (Array.isArray(cfg.hiddenCols.stock)) {
        STOCK_COLS.forEach(function (k) {
          state.cols.stock[k] = cfg.hiddenCols.stock.indexOf(k) < 0;
        });
      }
    }

    document.documentElement.dataset.palette = state.palette;
    syncSettingsUI();
    syncSortUI("fund");
    syncSortUI("stock");
    renderAll();
  }

  /* ---------- 持仓弹窗 ---------- */
  function openPosition(code) {
    var item = watchlist.filter(function (w) { return w.code === code; })[0];
    if (!item) return;
    editingCode = code;
    var q = quoteOf(code);
    el.positionTitle.textContent = "持仓设置";
    el.positionName.textContent = q.name + " · " + code + (q.price ? " · 现价 " + q.price.toFixed(2) : "");
    el.costInput.value = item.cost ? String(item.cost) : "";
    el.sharesInput.value = item.shares ? String(item.shares) : "";
    updatePositionPreview();
    el.positionModal.hidden = false;
    el.costInput.focus();
  }

  function closePosition() {
    el.positionModal.hidden = true;
    editingCode = null;
  }

  function updatePositionPreview() {
    var item = watchlist.filter(function (w) { return w.code === editingCode; })[0];
    if (!item) {
      el.positionPreview.textContent = "";
      return;
    }
    var cost = parseFloat(el.costInput.value);
    var shares = parseFloat(el.sharesInput.value);
    if (!(cost > 0) || !(shares > 0)) {
      el.positionPreview.textContent = "填写成本价与持股数量后显示盈亏预览";
      return;
    }
    var q = quoteOf(item.code);
    var pnl = (q.price - cost) * shares;
    var rate = ((q.price - cost) / cost) * 100;
    el.positionPreview.textContent =
      "当前浮动盈亏 " + fmtSignedInt(pnl) + "（" + fmtPct(rate) + "%）";
  }

  function savePosition() {
    var item = watchlist.filter(function (w) { return w.code === editingCode; })[0];
    if (!item) return;
    var cost = parseFloat(el.costInput.value) || 0;
    var shares = parseFloat(el.sharesInput.value) || 0;
    if (cost < 0 || shares < 0) return;
    item.cost = cost;
    item.shares = Math.round(shares);
    saveWatchlist();
    closePosition();
    renderGroupHeads();
    renderTables();
  }

  function clearPosition() {
    var item = watchlist.filter(function (w) { return w.code === editingCode; })[0];
    if (!item) return;
    item.cost = 0;
    item.shares = 0;
    saveWatchlist();
    closePosition();
    renderGroupHeads();
    renderTables();
  }

  /* ---------- 添加自选 ---------- */
  function openAddStock() {
    el.stockCodeInput.value = "";
    el.addCostInput.value = "";
    el.addSharesInput.value = "";
    el.addStockHint.textContent = "输入 6 位代码，可同时填写持仓成本与数量";
    el.addStockHint.className = "field-hint";
    el.addStockModal.hidden = false;
    el.stockCodeInput.focus();
  }

  function closeAddStock() {
    el.addStockModal.hidden = true;
  }

  function addStock() {
    var code = el.stockCodeInput.value.trim();
    if (!/^\d{6}$/.test(code)) {
      el.addStockHint.textContent = "请输入 6 位数字代码";
      el.addStockHint.className = "field-hint is-error";
      return;
    }
    if (watchlist.some(function (w) { return w.code === code; })) {
      el.addStockHint.textContent = "该代码已在自选中";
      el.addStockHint.className = "field-hint is-error";
      return;
    }

    var cost = parseFloat(el.addCostInput.value) || 0;
    var shares = parseFloat(el.addSharesInput.value) || 0;
    if (cost < 0 || shares < 0) {
      el.addStockHint.textContent = "成本与数量不能为负数";
      el.addStockHint.className = "field-hint is-error";
      return;
    }
    if ((cost > 0 && shares <= 0) || (shares > 0 && cost <= 0)) {
      el.addStockHint.textContent = "成本价与持股数量需同时填写";
      el.addStockHint.className = "field-hint is-error";
      return;
    }

    el.addStockHint.textContent = "查询中…";
    el.addStockHint.className = "field-hint";
    el.confirmAddStock.disabled = true;

    probeStock(code).then(function (res) {
      el.confirmAddStock.disabled = false;
      if (!res) {
        el.addStockHint.textContent = "未查到该代码，请检查后重试";
        el.addStockHint.className = "field-hint is-error";
        return;
      }
      watchlist.push({
        code: res.code,
        name: res.name,
        cost: cost,
        shares: Math.round(shares)
      });
      quotes[res.code] = res.quote;
      saveWatchlist();
      closeAddStock();
      renderGroupHeads();
      renderTables();
    });
  }

  /* ---------- 事件 ---------- */
  document.querySelectorAll(".group-head").forEach(function (head) {
    head.addEventListener("click", function () {
      var g = head.closest(".group");
      var key = g.dataset.group;
      state.collapsed[key] = !state.collapsed[key];
      persist();
      applyCollapsed();
    });
  });

  el.privacyBtn.addEventListener("click", function (e) {
    e.stopPropagation();
    var willOpen = el.privacyPop.hidden;
    el.privacyPop.hidden = !willOpen;
    el.privacyBtn.setAttribute("aria-expanded", String(willOpen));
  });

  document.addEventListener("click", function (e) {
    if (el.privacyPop.hidden) return;
    if (el.privacyPop.contains(e.target) || el.privacyBtn.contains(e.target)) return;
    el.privacyPop.hidden = true;
    el.privacyBtn.setAttribute("aria-expanded", "false");
  });

  el.hideAll.addEventListener("change", function () {
    var on = el.hideAll.checked;
    state.privacy.name = on;
    state.privacy.holding = on;
    state.privacy.gain = on;
    state.privacy.asset = on;
    persist();
    applyPrivacy();
  });

  document.querySelectorAll(".pop-row input[data-hide]").forEach(function (cb) {
    cb.addEventListener("change", function () {
      state.privacy[cb.dataset.hide] = cb.checked;
      persist();
      applyPrivacy();
    });
  });

  el.settingsBtn.addEventListener("click", openSettings);
  el.closeSettings.addEventListener("click", closeSettings);
  el.doneSettings.addEventListener("click", closeSettings);
  el.modal.addEventListener("click", function (e) {
    if (e.target === el.modal) closeSettings();
  });

  el.addStockBtn.addEventListener("click", function (e) {
    e.stopPropagation();
    openAddStock();
  });
  el.closeAddStock.addEventListener("click", closeAddStock);
  el.confirmAddStock.addEventListener("click", addStock);
  el.addStockModal.addEventListener("click", function (e) {
    if (e.target === el.addStockModal) closeAddStock();
  });
  el.stockCodeInput.addEventListener("keydown", function (e) {
    if (e.key === "Enter") addStock();
  });

  el.closePosition.addEventListener("click", closePosition);
  el.savePosition.addEventListener("click", savePosition);
  el.clearPosition.addEventListener("click", clearPosition);
  el.positionModal.addEventListener("click", function (e) {
    if (e.target === el.positionModal) closePosition();
  });
  el.costInput.addEventListener("input", updatePositionPreview);
  el.sharesInput.addEventListener("input", updatePositionPreview);

  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return;
    if (!el.positionModal.hidden) return closePosition();
    if (!el.addStockModal.hidden) return closeAddStock();
    if (!el.modal.hidden) return closeSettings();
    if (!el.privacyPop.hidden) {
      el.privacyPop.hidden = true;
      el.privacyBtn.setAttribute("aria-expanded", "false");
    }
  });

  el.refreshBtn.addEventListener("click", function () {
    el.refreshBtn.style.transform = "rotate(180deg)";
    setTimeout(function () {
      el.refreshBtn.style.transform = "";
    }, 300);
    refreshQuotes();
    renderAll();
  });

  document.querySelectorAll(".option[data-source]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      state.source = btn.dataset.source;
      syncSettingsUI();
      persist();
      renderSourceHint();
      applyPrivacy();
    });
  });

  el.toggleIndex.addEventListener("change", function () {
    state.showIndex = el.toggleIndex.checked;
    persist();
    renderIndices();
  });

  el.toggleValue.addEventListener("change", function () {
    state.showValue = el.toggleValue.checked;
    persist();
    renderTables();
  });

  document.querySelectorAll(".col-item input[data-col]").forEach(function (cb) {
    cb.addEventListener("change", function () {
      var g = cb.dataset.colGroup || "fund";
      state.cols[g][cb.dataset.col] = cb.checked;
      persist();
      applyCols();
      renderTables();
    });
  });

  document.querySelectorAll(".theme-seg button").forEach(function (btn) {
    btn.addEventListener("click", function () {
      state.themeMode = btn.dataset.themeVal;
      applyThemeMode();
      syncSettingsUI();
      persist();
    });
  });

  document.querySelectorAll(".palette-option").forEach(function (btn) {
    btn.addEventListener("click", function () {
      state.palette = btn.dataset.paletteVal;
      document.documentElement.dataset.palette = state.palette;
      syncSettingsUI();
      persist();
    });
  });

  function syncSortUI(group) {
    var s = state.sort[group];
    document.querySelectorAll('.sort-btn[data-target="' + group + '"]').forEach(function (b) {
      b.classList.toggle("is-active", b.dataset.sort === s.key);
      b.classList.toggle("is-asc", b.dataset.sort === s.key && s.asc);
    });
  }

  if (el.fundAccounts) {
    el.fundAccounts.addEventListener("click", function (e) {
      var btn = e.target.closest("[data-account]");
      if (!btn) return;
      state.accountId = Number(btn.dataset.account) || 0;
      persist();
      renderAccounts();
      renderGroupHeads();
      renderTables();
    });
  }

  document.querySelectorAll(".sort-btn").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var group = btn.dataset.target;
      if (!state.sort[group]) return;
      var s = state.sort[group];
      if (s.key === btn.dataset.sort) {
        s.asc = !s.asc;
      } else {
        s.key = btn.dataset.sort;
        s.asc = false;
      }
      syncSortUI(group);
      persist();
      renderTables();
    });
  });

  function bindRowEvents(container) {
    container.addEventListener("click", function (e) {
      var emptyBtn = e.target.closest("[data-empty]");
      if (emptyBtn) {
        var kind = emptyBtn.dataset.empty;
        if (kind === "stock") {
          openAddStock();
        } else if (kind === "login") {
          openSettings();
          startLogin();
        }
        return;
      }

      var tr = e.target.closest("tr.fund-row");
      if (!tr) return;
      var key = tr.dataset.key || "";
      if (key.indexOf("stock:") === 0) {
        openPosition(key.slice(6));
        return;
      }
      if (state.open.has(key)) {
        state.open.delete(key);
      } else {
        state.open.add(key);
      }
      renderTables();
    });
  }

  bindRowEvents(el.fundRows);
  bindRowEvents(el.stockRows);

  /* ---------- 初始化 ---------- */
  restore();
  var bootMode = document.documentElement.dataset.themeMode;
  if (bootMode === "auto" || bootMode === "light" || bootMode === "dark") {
    state.themeMode = bootMode;
  }
  applyThemeMode();
  loadWatchlist();
  seedQuotes();
  bindResizers(el.fundTable);
  bindResizers(el.stockTable);
  document.documentElement.dataset.palette = state.palette;
  renderProfile();
  syncSettingsUI();
  syncSortUI("fund");
  syncSortUI("stock");
  renderAll();

  if (HOST) {
    HOST.on("snapshot", function (snap) {
      applySnapshot(snap);
    });
    HOST.on("config", function (cfg) {
      applyConfig(cfg);
    });
    HOST.on("login.state", showLogin);
    bindLogin();
  }
  renderLogin();

  refreshQuotes();
})();
