(function (factory) {
  var data = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = data;
  } else {
    window.FUND_DATA = data.FUND_DATA;
    window.STOCK_SEED = data.STOCK_SEED;
    window.STOCK_QUOTES = data.STOCK_QUOTES;
  }
})(function () {
  return {
    FUND_DATA: {
      date: "2026-11-27",
      status: "已收盘",
      time: "16:57:15",
      indices: [
        { name: "上证指数", value: "3606.49", pct: 3.73 },
        { name: "沪深300", value: "4063.06", pct: 4.17 },
        { name: "深证成指", value: "10814.02", pct: 7.24 },
        { name: "创业板指", value: "2443.96", pct: 11.61 }
      ],
      fund: {
        key: "fund",
        name: "基金",
        assets: 234898.34,
        items: [
          {
            code: "020671",
            name: "易方达科创芯片ETF联接C",
            sector: "科创芯片",
            value: 90122.55,
            holdEarn: 5355.68,
            yjb: 16.35,
            own: 16.65,
            actual: 16.35,
            method: "index",
            methodName: "指数替代法",
            detail: { indexName: "上证科创板芯片指数", indexPct: 17.53, ratio: 95 }
          },
          {
            code: "020357",
            name: "华夏半导体材料设备ETF联接C",
            sector: "半导体材料",
            value: 76443.93,
            holdEarn: 519.89,
            yjb: 16.51,
            own: 16.53,
            actual: 16.51,
            method: "index",
            methodName: "指数替代法",
            detail: { indexName: "中证半导体材料设备主题指数", indexPct: 17.40, ratio: 95 }
          },
          {
            code: "018419",
            name: "广发碳中和主题混合发起式C",
            sector: "储能",
            value: 20535.46,
            holdEarn: -7964.54,
            yjb: 2.65,
            own: 4.63,
            actual: 2.65,
            method: "active",
            methodName: "前十大加权 + 残余回归",
            detail: {
              coverage: 37.40,
              stockPos: 66.86,
              topContrib: 2.44,
              residualContrib: 2.19,
              backtest: { a: 0.60, b: 0.72, c: 0.94, d: 0.64 }
            }
          },
          {
            code: "024203",
            name: "永赢制造升级智选混合发起C",
            sector: "—",
            value: 18425.60,
            holdEarn: -1911.60,
            yjb: 10.17,
            own: 7.51,
            actual: 10.17,
            method: "active",
            methodName: "前十大加权 + 残余回归",
            detail: {
              coverage: 54.73,
              stockPos: 71.65,
              topContrib: 5.86,
              residualContrib: 1.65,
              backtest: { a: 1.22, b: 1.34, c: 1.63, d: 1.27 }
            }
          },
          {
            code: "015790",
            name: "永赢高端装备智选混合发起C",
            sector: "商业航天",
            value: 18263.06,
            holdEarn: -15500.40,
            yjb: 9.26,
            own: 8.67,
            actual: 9.26,
            method: "active",
            methodName: "前十大加权 + 残余回归",
            detail: {
              coverage: 54.31,
              stockPos: 88.02,
              topContrib: 5.38,
              residualContrib: 3.29,
              backtest: { a: 0.33, b: 0.59, c: 1.34, d: 0.39 }
            }
          },
          {
            code: "023754",
            name: "永赢信息产业智选混合发起C",
            sector: "—",
            value: 11107.74,
            holdEarn: -15391.92,
            yjb: 12.97,
            own: 10.99,
            actual: 12.97,
            method: "active",
            methodName: "前十大加权 + 残余回归",
            detail: {
              coverage: 56.26,
              stockPos: 89.24,
              topContrib: 7.30,
              residualContrib: 3.69,
              backtest: { a: 1.19, b: 0.86, c: 0.81, d: 0.94 }
            }
          }
        ]
      }
    },
    /* 初始自选（首次写入 globalState） */
    STOCK_SEED: [
      { code: "002584", name: "西陇科学", cost: 8.41, shares: 3800 },
      { code: "002046", name: "国机精工", cost: 26.695, shares: 600 },
      { code: "001358", name: "兴欣新材", cost: 33.288, shares: 400 },
      { code: "600715", name: "文投控股", cost: 2.752, shares: 3900 },
      { code: "518880", name: "黄金ETF华安", cost: 0, shares: 0 },
      { code: "159915", name: "创业板ETF", cost: 0, shares: 0 }
    ],
    /* 行情离线快照（2026-11-27 收盘） */
    STOCK_QUOTES: {
      "002584": { name: "西陇科学", price: 9.17, prevClose: 8.73, pct: 5.04, change: 0.44 },
      "002046": { name: "国机精工", price: 30.13, prevClose: 27.39, pct: 10.00, change: 2.74 },
      "001358": { name: "兴欣新材", price: 33.42, prevClose: 32.11, pct: 4.08, change: 1.31 },
      "600715": { name: "文投控股", price: 2.75, prevClose: 2.65, pct: 3.77, change: 0.10 },
      "518880": { name: "黄金ETF华安", price: 7.441, prevClose: 7.27, pct: 2.35, change: 0.171 },
      "159915": { name: "创业板ETF", price: 2.471, prevClose: 2.217, pct: 11.46, change: 0.254 }
    }
  };
});
