/**
 * Webview 侧桥接：把 postMessage 封装成 Promise 请求。
 * 必须在 app.js 之前加载，app.js 通过 window.__FUND_HOST__ 判断运行环境。
 */
(function () {
  "use strict";

  if (!window.acquireVsCodeApi) return;

  var api = acquireVsCodeApi();
  var seq = 0;
  var pending = {};
  var handlers = {};

  function dispatch(type, payload) {
    var list = handlers[type];
    if (!list) return;
    for (var i = 0; i < list.length; i++) {
      try {
        list[i](payload);
      } catch (e) {
        api.postMessage({ type: "log", payload: { level: "error", message: String(e) } });
      }
    }
  }

  window.__FUND_HOST__ = {
    request: function (type, payload) {
      var id = ++seq;
      return new Promise(function (resolve, reject) {
        pending[id] = { resolve: resolve, reject: reject };
        api.postMessage({ id: id, type: type, payload: payload });
      });
    },

    on: function (type, fn) {
      (handlers[type] = handlers[type] || []).push(fn);
    },

    setState: function (state) {
      api.setState(state);
    },

    getState: function () {
      return api.getState();
    }
  };

  window.addEventListener("message", function (event) {
    var msg = event.data || {};

    if (typeof msg.id === "number" && pending[msg.id]) {
      var item = pending[msg.id];
      delete pending[msg.id];
      if (msg.error) item.reject(new Error(msg.error));
      else item.resolve(msg.result);
      return;
    }

    if (msg.type) dispatch(msg.type, msg.payload);
  });

  api.postMessage({ type: "ready" });
})();
