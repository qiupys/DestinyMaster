/* 命盘缓存：三个既有 sessionStorage 键与账号清理的唯一所有者。 */
(function () {
  "use strict";
  var Portal = window.Portal;
  if (!Portal || !Portal.ui) throw new Error("portal/base.js 未加载：storage.js 无法初始化");
  if (Portal.storage) throw new Error("portal/storage.js 重复加载");
  var warn = Portal.ui.warn;

  /* 命盘类缓存：出生信息不变时复用已排好的盘，登录态不重复请求后端排盘。
     key 由出生信息决定；个人信息变更时 profileBirthChanged 统一清除。 */
  var CHART_CACHE = { bazi: "bz-chart-v1", astrology: "as-chart-v1", ziwei: "zw-chart-v1" };
  function getChart(feature) {
    try { return JSON.parse(sessionStorage.getItem(CHART_CACHE[feature]) || "null"); } catch (e) { return null; }
  }
  function setChart(feature, obj) {
    try { sessionStorage.setItem(CHART_CACHE[feature], JSON.stringify(obj)); }
    catch (e) { warn("命盘缓存写入失败（不影响排盘）", e); }
  }
  function clearCharts() {
    Object.keys(CHART_CACHE).forEach(function (f) {
      try { sessionStorage.removeItem(CHART_CACHE[f]); }
      catch (e) { warn("清理" + f + "命盘缓存失败", e); }
    });
  }

  function chartKey(feature) { return CHART_CACHE[feature] || ""; }

  Portal.storage = { getChart: getChart, setChart: setChart,
    clearCharts: clearCharts, chartKey: chartKey };
})();
