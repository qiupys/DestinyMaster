/* P1 portal 模块启动、单例身份、输出槽保活与缺模块 fail-closed。 */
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
    var errors = [];
    page.on("pageerror", function (error) { errors.push(String(error)); });
    // 包装真实 register：记录首屏/初始装载实际发生的调用，不依赖后续用户进页。
    // 若迁移把闭包注册误放到页面渲染函数内，这里会立即报缺项。
    await page.addInitScript(function () {
      var registered = Object.create(null);
      window.__p1Registered = registered;
      function instrument(value) {
        var original = value.board && value.board.register;
        if (typeof original !== "function" || original.__p1Probe) return;
        var wrapped = function (featureName, projector) {
          registered[featureName] = projector;
          window.__p1RegisterCalls = window.__p1RegisterCalls || {};
          window.__p1RegisterCalls[featureName] = (window.__p1RegisterCalls[featureName] || 0) + 1;
          return original(featureName, projector);
        };
        wrapped.__p1Probe = true;
        value.board.register = wrapped;
      }
      Object.defineProperty(window, "Portal", {
        configurable: true,
        get: function () { instrument(this.__p1Portal || {}); return this.__p1Portal; },
        set: function (value) { instrument(value); this.__p1Portal = value; }
      });
    });
    await page.goto(BASE + "/#/home", { waitUntil: "domcontentloaded" });
    var identity = await page.evaluate(function () {
      var views = Object.keys(window.Portal && Portal.board ? Portal.board.views : {});
      return {
        core: window.Portal && Portal.core === window.ReadingCore,
        gate: !!(window.Portal && Portal.gate instanceof window.RequestGate),
        views: views.sort().join(","), expected: Object.keys(ReadingCore.FEATURES).sort().join(","),
        earlyRegistrations: Object.keys(window.__p1Registered || {}).sort().join(",")
      };
    });
    check(identity.core && identity.gate, "P1-1 core/state/gate 为模块共享单例", JSON.stringify(identity));
    check(!!identity.expected &&
      identity.earlyRegistrations === "liuyao,meihua,qimen,tarot",
      "P1-2 P4B 顶层闭包先注册：六爻/奇门/梅花/塔罗", JSON.stringify(identity));

    var stageIdentity = await page.evaluate(async function () {
      var original = Portal.stage.el();
      window.__p1StageRef = original;
      for (const route of ["#/meihua", "#/tarot", "#/liuyao", "#/home"]) {
        location.hash = route;
        await new Promise(function (resolve) { setTimeout(resolve, 250); });
      }
      return {
        same: original === document.getElementById("p-stage-home") && original === window.__p1StageRef,
        count: document.querySelectorAll("#p-stage-home").length,
        views: Object.keys(Portal.board.views).sort().join(","),
        expected: Object.keys(ReadingCore.FEATURES).sort().join(","),
        calls: window.__p1RegisterCalls || {}
      };
    });
    check(stageIdentity.same && stageIdentity.count === 1 &&
      stageIdentity.views === stageIdentity.expected,
      "P1-3 切页复用舞台且按原时机补齐全部闭包", JSON.stringify(stageIdentity));

    var outputIdentity = await page.evaluate(function () {
      var previousFeature = Portal.state.feature;
      Portal.state.feature = "ziwei";
      var container = document.createElement("div");
      var output = document.createElement("div");
      output.id = "zw-ai-out";
      output.innerHTML = "<div class='p-ai-body'>P1-node-identity</div>";
      document.body.appendChild(container);
      document.body.appendChild(output);
      var paint = function () { if (output.parentNode) output.parentNode.removeChild(output); };
      Portal.stage.preserveStreams(container, paint, "ziwei");
      var first = container.lastChild === output && document.getElementById("zw-ai-out") === output;
      Portal.stage.preserveStreams(container, paint, "ziwei");
      var second = container.lastChild === output && container.contains(output);
      var snapshot = Portal.stage.outputSnapshot("ziwei", container);
      Portal.stage.clearAllOutCache();
      if (container.parentNode) container.parentNode.removeChild(container);
      if (output.parentNode) output.parentNode.removeChild(output);
      Portal.state.feature = previousFeature;
      return { first: first, second: second,
        html: (snapshot["#zw-ai-out"] || "").indexOf("P1-node-identity") >= 0 };
    });
    check(outputIdentity.first && outputIdentity.second && outputIdentity.html,
      "P1-4 重绘移出输出槽不改节点身份，快照经 stage 窄接口读取", JSON.stringify(outputIdentity));
    var repeatedRegistration = await page.evaluate(async function () {
      location.hash = "#/meihua";
      await new Promise(function (resolve) { setTimeout(resolve, 200); });
      var before = (window.__p1RegisterCalls || {}).meihua || 0;
      var first = Portal.board.views.meihua;
      Portal.stage.drop();
      location.hash = "#/home";
      await new Promise(function (resolve) { setTimeout(resolve, 200); });
      location.hash = "#/meihua";
      await new Promise(function (resolve) { setTimeout(resolve, 250); });
      var after = (window.__p1RegisterCalls || {}).meihua || 0;
      var stable = Portal.board.views.meihua === first;
      // P4B 顶层注册后，重绘不再重复登记；直接赋值替换语义由 register 本身保留。
      var replacement = function () { return "<probe>"; };
      Portal.board.register("meihua", replacement);
      var replaced = Portal.board.views.meihua === replacement;
      Portal.board.register("meihua", first);
      return { before: before, after: after, usable: typeof first === "function" && !!first,
        stable: stable, replaced: replaced, restored: Portal.board.views.meihua === first };
    });
    check(repeatedRegistration.before === 1 && repeatedRegistration.after === 1 &&
      repeatedRegistration.usable && repeatedRegistration.stable &&
      repeatedRegistration.replaced && repeatedRegistration.restored,
      "P1-5 顶层 projector 不随重绘重复注册且保留直接替换语义", JSON.stringify(repeatedRegistration));
    check(errors.length === 0, "P1-6 正常启动无 JS 异常", errors.slice(0, 2).join(" | "));
    await page.close();

    var broken = await browser.newPage();
    var bootErrors = [];
    broken.on("pageerror", function (error) { bootErrors.push(String(error)); });
    await broken.route("**/portal/board.js*", function (route) { route.abort("failed"); });
    await broken.goto(BASE + "/#/home", { waitUntil: "domcontentloaded" });
    var failure = await broken.evaluate(function () {
      return { stages: document.querySelectorAll("#p-stage-home").length,
        modules: !!(window.Portal && Portal.base && Portal.stage && Portal.board) };
    });
    check(failure.stages === 0 && bootErrors.some(function (e) { return e.indexOf("基础模块未加载完整") >= 0; }),
      "P1-7 缺 board 模块明确失败，不静默启动残缺页面",
      JSON.stringify({ failure: failure, errors: bootErrors.slice(0, 2) }));
    await broken.close();
  } catch (error) {
    check(false, "P1 启动测试执行异常", error.stack ? error.stack.split("\n").slice(0, 3).join(" | ") : String(error));
  } finally {
    if (browser) await browser.close();
    if (server) server.kill("SIGTERM");
  }
  console.log("\n=== portal P1 启动测试: " + pass + " PASS / " + fail + " FAIL ===");
  process.exit(fail ? 1 : 0);
})();
