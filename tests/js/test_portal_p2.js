/* P2 模块公开契约：断流重试、完成保存 hook、会话快照与缓存兼容。 */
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
      var req = http.get(url, function (res) { res.resume(); resolve(); });
      req.on("error", function () {
        if (Date.now() - start > timeoutMs) reject(new Error("服务启动超时"));
        else setTimeout(attempt, 200);
      });
    })();
  });
}
function fulfill(route, body) {
  return route.fulfill({ status: 200, contentType: "text/event-stream", body: body });
}
(async function () {
  var server = null, browser = null;
  try {
    if (!process.env.BASE_URL) {
      server = spawn(PROJ + "/.venv-dev/bin/python", ["-m", "uvicorn", "main:app",
        "--host", "127.0.0.1", "--port", "8899", "--app-dir", "server"], {
        cwd: PROJ, env: Object.assign({}, process.env, { PYTHONPATH: "server:.", CODEBUDDY_API_KEY: "sk-test" }),
        stdio: "ignore"
      });
      await waitHttp(BASE + "/", 20000);
    }
    browser = await chromium.launch({ args: ["--no-sandbox", "--disable-dev-shm-usage"] });
    var page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    var errors = [], requests = 0;
    page.on("pageerror", function (error) { errors.push(String(error)); });
    await page.route("**/api/liuyao/deduce*", function (route) {
      requests++;
      if (requests === 1) return fulfill(route, 'data: {"delta":"P2 partial"}\n\n');
      if (requests === 3) return fulfill(route, 'data: {"completed":false,"status":"failed","error":"P2 explicit failed"}\n\n');
      return fulfill(route, 'data: {"delta":"P2 completed answer"}\n\n' +
        'data: {"hid":920002}\n\ndata: {"completed":true,"status":"completed"}\n\ndata: [DONE]\n\n');
    });
    await page.goto(BASE + "/#/liuyao", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(250);
    var interfaces = await page.evaluate(function () {
      return { reading: !!(window.Portal && Portal.reading),
        snapshot: !!(window.Portal && Portal.snapshot), storage: !!(window.Portal && Portal.storage) };
    });
    check(interfaces.reading && interfaces.snapshot && interfaces.storage,
      "P2-1 三个模块公开接口已装载", JSON.stringify(interfaces));
    await page.evaluate(function () {
      Portal.state.profile = { id: 9200, token: "p2-test-token", name: "P2" };
      Portal.state.profileBirth = { year: 1990, month: 6, day: 15 };
      window.__p2Saved = [];
      window.__p2Persisted = [];
      Portal.hooks.saveStageSnap = function (featureName) { window.__p2Saved.push(featureName); };
      Portal.hooks.onReadingPersisted = function () { window.__p2Persisted.push(Portal.state.feature); };
    });
    await page.evaluate(function () {
      Portal.reading.streamAI("liuyao", "", "P2 断流后允许同轮重试", document.querySelector("#ly-result"), "liuyao|p2-fixed");
    });
    await page.waitForSelector("#ly-result .p-ai-failed", { timeout: 8000 });
    var failed = await page.evaluate(function () {
      return { aborted: !ReadingCore.session("liuyao").current,
        saved: window.__p2Saved.length, busy: !!Portal.state.busyKeys["ly-result"],
        error: document.querySelector("#ly-result .p-ai-failed .p-err").textContent };
    });
    check(failed.aborted && failed.saved === 0 && !failed.busy && failed.error.indexOf("未完整结束") >= 0,
      "P2-2 EOF 无 completed 失败、作废轮、释放 busy、不保存", JSON.stringify(failed));
    await page.evaluate(function () {
      Portal.reading.streamAI("liuyao", "", "P2 断流后允许同轮重试", document.querySelector("#ly-result"), "liuyao|p2-fixed");
    });
    await page.waitForSelector("#ly-result .p-ai.done", { timeout: 8000 });
    var succeeded = await page.evaluate(function () {
      var reading = ReadingCore.session("liuyao").current;
      return { answer: reading && reading.answer, hid: reading && reading.id,
        saved: window.__p2Saved, failures: document.querySelectorAll("#ly-result .p-ai-failed").length };
    });
    check(succeeded.answer === "P2 completed answer" && succeeded.hid === 920002 &&
      succeeded.saved.join(",") === "liuyao" && succeeded.failures === 0,
      "P2-3 同问题同 rk 重试成功且完成后仅保存一次", JSON.stringify(succeeded));

    var personSnapshot = await page.evaluate(function () {
      Portal.reading.setPartner({ role: "partner", name: "P2 Partner",
        birth: { year: 1992, month: 8, day: 12 } });
      return Portal.reading.currentPersons("bazi_marriage").map(function (person) {
        return { role: person.role, name: person.name, year: person.birth && person.birth.year };
      });
    });
    check(personSnapshot.length === 2 && personSnapshot[0].year === 1990 &&
      personSnapshot[1].role === "partner" && personSnapshot[1].year === 1992,
      "P2-4 参与人快照经唯一 setPartner/currentPersons 构造", JSON.stringify(personSnapshot));

    await page.evaluate(function () {
      Portal.reading.streamAI("liuyao", "", "P2 显式失败", document.querySelector("#ly-result"), "liuyao|p2-explicit");
    });
    await page.waitForFunction(function () {
      var cards = document.querySelectorAll("#ly-result > .p-ai-failed");
      return cards.length && cards[cards.length - 1].textContent.indexOf("P2 explicit failed") >= 0;
    }, { timeout: 8000 });
    var explicitFailure = await page.evaluate(function () {
      return { saved: window.__p2Saved.slice(), persisted: window.__p2Persisted.slice(),
        busy: !!Portal.state.busyKeys["ly-result"] };
    });
    check(explicitFailure.saved.length === 1 && explicitFailure.persisted.length === 0 && !explicitFailure.busy,
      "P2-5 显式 completed:false 同样不保存、不刷新", JSON.stringify(explicitFailure));

    await page.evaluate(function () {
      Portal.state.feature = "profile";
      Portal.reading.streamToUrl("/api/liuyao/deduce", "AI 解读", "P2 profile hook",
        document.querySelector("#ly-result"), false, "liuyao|p2-profile");
    });
    await page.waitForFunction(function () { return window.__p2Persisted.length === 1; },
      { timeout: 8000 });
    check(await page.evaluate(function () {
      var same = window.__p2Persisted.join(",") === "profile";
      Portal.state.feature = "liuyao";
      return same;
    }), "P2-6 个人中心 hook 保留原路由与 noRefresh 门闩");

    var cache = await page.evaluate(function () {
      sessionStorage.setItem("bz-chart-v1", '{bad');
      var malformedNull = Portal.storage.getChart("bazi") === null;
      Portal.storage.setChart("bazi", { uid: 9200, key: "same-birth" });
      sessionStorage.setItem("as-chart-v1", "1");
      sessionStorage.setItem("zw-chart-v1", "2");
      sessionStorage.setItem("zs-snap-liuyao-9200", "must-stay");
      var preserved = Portal.storage.getChart("bazi").key === "same-birth";
      Portal.storage.clearCharts();
      return { malformedNull: malformedNull, preserved: preserved,
        keys: ["bz-chart-v1", "as-chart-v1", "zw-chart-v1"].map(function (key) { return sessionStorage.getItem(key); }),
        snapshot: sessionStorage.getItem("zs-snap-liuyao-9200") };
    });
    check(cache.malformedNull && cache.preserved && cache.keys.every(function (key) { return key === null; }) &&
      cache.snapshot === "must-stay", "P2-7 三个原缓存键兼容且不误删会话快照", JSON.stringify(cache));

    var snap = await page.evaluate(async function () {
      var feature = "huangli_pair", stageFeature = "huangli";
      var stage = document.createElement("div");
      stage.dataset.feature = stageFeature;
      stage.innerHTML = '<div id="hl-result" data-rk="day|2030-01-02"><div class="p-result">P2-day</div></div>' +
        '<div class="round-archive"><div class="p-ai p-ai-archived"><button class="tool-ai">remove</button></div></div>';
      document.body.appendChild(stage);
      var previous = Portal.state.stageCache[stageFeature];
      Portal.state.stageCache[stageFeature] = stage;
      var session = ReadingCore.session(feature);
      session.begin("P2 双人快照", "day|2030-01-02", []);
      session.finish(920010, "P2 answer");
      Portal.snapshot.save(feature);
      var key = "zs-snap-" + feature + "-9200";
      var saved = JSON.parse(sessionStorage.getItem(key));
      var originalCore = saved.core;
      ReadingCore.restoreFeature(originalCore);
      stage.innerHTML = '<div id="hl-result"><div class="p-result">P2-day</div></div>';
      delete stage.dataset.snapRestored;
      Portal.snapshot.restore(feature, stageFeature);
      await new Promise(function (resolve) { setTimeout(resolve, 100); });
      var restored = stage.dataset.snapRestored === "1" &&
        !!stage.querySelector(".round-archive") && !stage.querySelector(".round-archive .tool-ai");
      sessionStorage.setItem(key, JSON.stringify(Object.assign({}, saved, { pageEpoch: "stale" })));
      delete stage.dataset.snapRestored;
      Portal.snapshot.restore(feature, stageFeature);
      await new Promise(function (resolve) { setTimeout(resolve, 100); });
      var expiredRemoved = sessionStorage.getItem(key) === null;
      if (previous) Portal.state.stageCache[stageFeature] = previous;
      else delete Portal.state.stageCache[stageFeature];
      stage.remove();
      return { epoch: saved.pageEpoch === Portal.state.pageEpoch,
        token: saved.profileToken === "p2-test-token",
        aliasStorage: !!(saved.core[feature + "|"] && saved.core[feature + "|"].storageVersion === 2),
        restored: restored, expiredRemoved: expiredRemoved };
    });
    check(snap.epoch && snap.token && snap.aliasStorage && snap.restored && snap.expiredRemoved,
      "P2-8 快照按对象功能隔离、投影恢复、过期删除", JSON.stringify(snap));
    check(errors.length === 0, "P2-9 公开接口与流回归无 JS 异常", errors.slice(0, 2).join(" | "));
    await page.close();

    for (var moduleName of ["storage", "reading", "snapshot"]) {
      var broken = await browser.newPage();
      var bootErrors = [];
      broken.on("pageerror", function (error) { bootErrors.push(String(error)); });
      await broken.route("**/portal/" + moduleName + ".js*", function (route) { route.abort("failed"); });
      await broken.goto(BASE + "/#/home", { waitUntil: "domcontentloaded" });
      var brokenBoot = await broken.evaluate(function () {
        return { stages: document.querySelectorAll("#p-stage-home").length };
      });
      check(brokenBoot.stages === 0 && bootErrors.some(function (error) {
        return error.indexOf("portal 基础模块未加载完整") >= 0;
      }), "P2-" + (moduleName === "storage" ? "10" : (moduleName === "reading" ? "11" : "12")) +
        " 缺 " + moduleName + " 必须 fail-closed", JSON.stringify({ failure: brokenBoot, errors: bootErrors.slice(0, 2) }));
      await broken.close();
    }
  } catch (error) {
    check(false, "P2 模块测试执行异常", error.stack ? error.stack.split("\n").slice(0, 3).join(" | ") : String(error));
  } finally {
    if (browser) await browser.close();
    if (server) server.kill("SIGTERM");
  }
  console.log("\n=== portal P2 契约: " + pass + " PASS / " + fail + " FAIL ===");
  process.exit(fail ? 1 : 0);
})();
