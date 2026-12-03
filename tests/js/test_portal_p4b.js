/* P4B：首屏 Board 投影、四功能路由与迁出闭包的浏览器契约。 */
"use strict";
var http = require("http");
var path = require("path");
var { spawn } = require("child_process");
var PROJ = path.resolve(__dirname, "../..");
var BASE = process.env.BASE_URL || "http://127.0.0.1:8899";
var chromium = require("/Users/pengyu/.workbuddy/binaries/node/workspace/node_modules/playwright").chromium;
var pass = 0, fail = 0;
function check(value, name, detail) {
  if (value) { pass++; console.log("  PASS " + name); }
  else { fail++; console.log("  FAIL " + name + (detail === undefined ? "" : " — " + detail)); }
}
function waitHttp(url, timeoutMs) {
  var start = Date.now();
  return new Promise(function (resolve, reject) {
    (function attempt() {
      var req = http.get(url, function (response) { response.resume(); resolve(); });
      req.on("error", function () {
        if (Date.now() - start > timeoutMs) reject(new Error("服务启动超时"));
        else setTimeout(attempt, 200);
      });
    })();
  });
}
function go(page, feature) {
  return page.evaluate(function (name) {
    if (location.hash !== "#/" + name) location.hash = "#/" + name;
    else window.dispatchEvent(new Event("hashchange"));
  }, feature);
}
async function trial(name, action) {
  try { await action(); }
  catch (error) { check(false, name, error.stack ? error.stack.split("\n").slice(0, 3).join(" | ") : String(error)); }
}
(async function () {
  var server = null, browser = null;
  try {
    if (!process.env.BASE_URL) {
      server = spawn(PROJ + "/.venv-dev/bin/python", ["-m", "uvicorn", "main:app",
        "--host", "127.0.0.1", "--port", "8899", "--app-dir", "server"], {
        cwd: PROJ, env: Object.assign({}, process.env, { PYTHONPATH: "server:.", CODEBUDDY_API_KEY: "sk-test" }), stdio: "ignore"
      });
      await waitHttp(BASE + "/", 20000);
    }
    browser = await chromium.launch({ args: ["--no-sandbox", "--disable-dev-shm-usage"] });
    var page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    var errors = [];
    page.on("pageerror", function (error) { errors.push(String(error)); });
    await page.route("**/api/*/deduce*", function (route) {
      route.fulfill({ contentType: "text/event-stream", body:
        'data: {"delta":"P4B mock"}\n\ndata: {"hid":940001}\n\n' +
        'data: {"completed":true,"status":"completed"}\n\ndata: [DONE]\n\n' });
    });
    await page.goto(BASE + "/#/home", { waitUntil: "domcontentloaded" });
    var boot = await page.evaluate(function () {
      var names = ["bazi", "ziwei", "meihua", "liuyao", "qimen", "tarot", "astrology",
        "huangli", "huangli_pair", "bazi_marriage", "ziwei_marriage", "astrology_marriage"];
      return { routes: ["bazi", "meihua", "tarot", "astrology"].every(function (name) {
          return !!(Portal.features[name] && typeof Portal.features[name].render === "function"); }),
        views: names.filter(function (name) { return typeof Portal.board.views[name] === "function"; }) };
    });
    check(boot.routes && boot.views.length === 12,
      "P4B-1 首屏前四 renderer 与全部 12 个 Board projector 就绪", JSON.stringify(boot));

    var fixtures = {
      bazi: { pillars: { year: "庚午" }, ten_gods: { year: "比肩" }, day_master: "庚金" },
      meihua: { ben_gua: { name: "乾为天", index: 1 }, bian_gua: { name: "天风姤", index: 44 },
        upper: { name: "乾", symbol: "☰" }, lower: { name: "乾", symbol: "☰" }, moving: 1 },
      tarot: { spread: "three", cards: [{ slug: "the-fool", name: "愚人", position: "过去", reversed: false }] },
      astrology: { sun: { sign: "双子座", degree: "23°", house: 8 },
        planets: [{ key: "mercury", name: "水星", sign: "双子座" }] }
    };
    var projectionExpect = { bazi: "盘面事实 · 只读", meihua: "mh-gua-card", tarot: "tcard-grid", astrology: "盘面事实 · 只读" };
    for (var feature of Object.keys(fixtures)) {
      var projection = await page.evaluate(function (input) {
        return Portal.board.view(input.feature, { data: input.data });
      }, { feature: feature, data: fixtures[feature] });
      check(!!projection && projection.indexOf("<button") < 0 && projection.indexOf("<input") < 0 &&
        projection.indexOf(projectionExpect[feature]) >= 0,
        "P4B-2 " + feature + " 首屏 projector 使用专属只读投影", projection.slice(0, 160));
    }

    await go(page, "meihua");
    await page.waitForSelector("#mh-method", { timeout: 6000 });
    await page.click("#mh-method button[data-v='manual']");
    await page.click("#mh-editor .yao-toggle[data-i='1']");
    var manualPreview = await page.locator("#mh-gua-preview").textContent();
    await page.click("#mh-editor .mv-toggle[data-i='1']");
    check(manualPreview.indexOf("天风姤") >= 0 &&
      (await page.locator("#mh-gua-preview").textContent()).indexOf("乾为天") >= 0,
      "P4B-3 梅花手动初爻切换仍由原卦名闭包驱动", await page.locator("#mh-gua-preview").textContent());
    await page.click("#mh-method button[data-v='number']");
    await page.fill("#mh-q", "P4B 梅花固定数字");
    await page.fill("#mh-n1", "23");
    await page.fill("#mh-n2", "45");
    await page.click("#mh-calc");
    await page.waitForSelector("#mh-result .mh-gua-row", { timeout: 10000 });
    check(await page.evaluate(function () {
      var session = Portal.core.session("meihua"), root = document.querySelector("#mh-result");
      var board = session.getBoard(root.dataset.rk);
      return !!(board && board.roundKey === root.dataset.rk &&
        board.data.ben_gua && root.textContent.indexOf(board.data.ben_gua.name) >= 0);
    }), "P4B-4 梅花真实 calc 后 Board 与 DOM 同轮");

    await go(page, "tarot");
    await page.waitForSelector("#tr-spread", { timeout: 6000 });
    await page.click("#tr-spread button[data-v='celtic_cross']");
    await page.fill("#tr-q", "P4B 塔罗固定牌阵");
    await page.click("#tr-draw");
    await page.waitForSelector("#tr-result .tc-cross", { timeout: 10000 });
    check(await page.evaluate(function () {
      var session = Portal.core.session("tarot"), root = document.querySelector("#tr-result");
      var board = session.getBoard(root.dataset.rk), deck = board && board.params.deck;
      return !!(board && board.roundKey === root.dataset.rk && deck === root.dataset.deck &&
        deck.split(",").length === 10 && board.data.spread === "celtic_cross");
    }), "P4B-5 塔罗十牌牌阵 deck/rk/Board 保持同源");

    await go(page, "astrology");
    await page.waitForSelector("#as-calc", { timeout: 6000 });
    await page.locator("#as-date").evaluate(function (node) { node.value = "1990-06-15"; });
    await page.click("#as-calc");
    await page.waitForSelector("#as-result .as-card", { timeout: 15000 });
    check(await page.evaluate(function () {
      var session = Portal.core.session("astrology"), root = document.querySelector("#as-result");
      var board = session.getBoard(root.dataset.rk);
      return !!(board && board.roundKey === root.dataset.rk &&
        root.querySelectorAll(".as-pos").length === 4 && root.querySelectorAll(".as-house").length === 12);
    }), "P4B-6 占星真实表单排盘与 signSym/星宫投影保留");

    await go(page, "bazi");
    await page.waitForSelector("#bz-calc", { timeout: 6000 });
    await page.locator("#bz-date").evaluate(function (node) { node.value = "1990-06-15"; });
    await page.click("#bz-calc");
    await page.waitForSelector("#bz-result .bz-options", { timeout: 10000 });
    check(await page.evaluate(function () {
      var root = document.querySelector("#bz-result");
      var analysis = root.querySelector(".bz-analysis"), options = root.querySelector(".bz-options"), ask = root.querySelector(".bz-ask");
      return !!(analysis && options && ask &&
        analysis.compareDocumentPosition(options) & Node.DOCUMENT_POSITION_FOLLOWING &&
        options.compareDocumentPosition(ask) & Node.DOCUMENT_POSITION_FOLLOWING);
    }), "P4B-7 八字分析、运限选项、提问卡顺序不变");
    check(await page.evaluate(function () {
      var buttons = Array.from(document.querySelectorAll("#bz-result .bz-step[data-kind='dy']"));
      var selected = buttons.filter(function (button) { return !button.classList.contains("on"); }).pop();
      if (!selected) return false;
      var from = +selected.dataset.from, to = +selected.dataset.to, gz = selected.dataset.gz;
      selected.click();
      var years = Array.from(document.querySelectorAll("#bz-liunian [data-kind='ln']")).map(function (button) {
        return +button.dataset.year;
      });
      return years.length > 0 && years.every(function (year) { return year >= from && year <= to; }) &&
        document.querySelector("#bz-pick").textContent.indexOf(gz) >= 0;
    }), "P4B-8 八字切换大运后流年严格来自该运区间");
    await page.click("#bz-result .bz-step[data-kind='ly']");
    check(await page.evaluate(function () {
      var button = document.querySelector("#bz-result .bz-step[data-kind='ly']");
      var year = +button.dataset.year, month = +button.dataset.month;
      var session = Portal.core.session("bazi");
      var data = session.getBoard(session.boardRk).data;
      var found = (data.liunian || []).some(function (row) {
        return row.year === year && (row.liuyue || []).some(function (item) {
          return item.month === month && item.ganzhi === button.dataset.gz;
        });
      });
      return found && document.querySelector("#bz-q").value.indexOf("流月") >= 0;
    }), "P4B-9 八字流月选择与冻结 Board 内干支一致");
    var user = await page.evaluate(function () {
      return fetch("/api/profile/register", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "p4b" + Date.now(), password: "test1234",
          birth: { year: 1990, month: 6, day: 15, hour: 22, minute: 30, gender: "男",
            know_time: true, calendar: "solar", country: "中国", province: "浙江省",
            city: "杭州", lat: 30.27, lon: 120.15, tz: 8 } })
      }).then(function (response) { return response.json(); });
    });
    await page.evaluate(function (value) {
      localStorage.setItem("zw-profile", JSON.stringify({ id: value.profile_id, token: value.token, name: value.name }));
    }, user);
    var astroCalcCount = 0;
    await page.route("**/api/astrology/calc*", function (route) {
      astroCalcCount++;
      route.continue();
    });
    await page.reload({ waitUntil: "domcontentloaded" });
    await go(page, "astrology");
    await page.waitForSelector("#as-result .as-card", { timeout: 15000 });
    var profileChart = await page.evaluate(function () {
      return { rk: Portal.core.session("astrology").boardRk,
        cached: !!sessionStorage.getItem("as-chart-v1"),
        collapsed: getComputedStyle(document.querySelector("#as-form-card")).display === "none" };
    });
    await page.reload({ waitUntil: "domcontentloaded" });
    await go(page, "astrology");
    await page.waitForSelector("#as-result .as-card", { timeout: 15000 });
    check(profileChart.rk && profileChart.cached && profileChart.collapsed && astroCalcCount === 1 &&
      await page.evaluate(function (rk) { return Portal.core.session("astrology").boardRk === rk; }, profileChart.rk),
      "P4B-10 登录占星自动排盘且重载复用真实缓存", JSON.stringify({ count: astroCalcCount, chart: profileChart }));
    check(errors.length === 0, "P4B-11 四功能迁移路径无 JS 异常", errors.slice(0, 2).join(" | "));
    await page.close();

    for (var moduleName of ["bazi", "meihua", "tarot", "astrology"]) {
      var broken = await browser.newPage();
      var bootErrors = [];
      broken.on("pageerror", function (error) { bootErrors.push(String(error)); });
      await broken.route("**/portal/features/" + moduleName + ".js*", function (route) { route.abort("failed"); });
      await broken.goto(BASE + "/#/home", { waitUntil: "domcontentloaded" });
      check(await broken.locator("#p-stage-home").count() === 0 && bootErrors.some(function (error) {
        return error.indexOf("portal 基础模块未加载完整") >= 0;
      }), "P4B-缺 " + moduleName + " 时 fail-closed", bootErrors.slice(0, 2).join(" | "));
      await broken.close();
    }
  } catch (error) {
    check(false, "P4B 页面测试执行异常", error.stack ? error.stack.split("\n").slice(0, 3).join(" | ") : String(error));
  } finally {
    if (browser) await browser.close();
    if (server) server.kill("SIGTERM");
  }
  console.log("\n=== portal P4B 页面契约: " + pass + " PASS / " + fail + " FAIL ===");
  process.exit(fail ? 1 : 0);
})();
