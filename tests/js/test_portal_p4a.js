/* P4A 首批页面拆分：导航、奇门备注、投影注册与管理员匿名隔离。 */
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
    await page.goto(BASE + "/#/home", { waitUntil: "domcontentloaded" });
    var boot = await page.evaluate(function () {
      return { home: !!(Portal.features.home && Portal.features.home.render),
        liuyao: !!(Portal.features.liuyao && Portal.features.liuyao.render),
        qimen: !!(Portal.features.qimen && Portal.features.qimen.render),
        projectors: ["liuyao", "qimen"].every(function (name) { return typeof Portal.board.views[name] === "function"; }),
        admin: !!(Portal.admin && Portal.admin.open) };
    });
    check(boot.home && boot.liuyao && boot.qimen && boot.projectors && boot.admin,
      "P4A-1 页面描述符与首批投影在首屏前注册", JSON.stringify(boot));
    check(await page.locator("#p-stage-home .home-card").count() > 0 &&
      await page.evaluate(function () { return !!Portal.state.stageCache.home; }),
      "P4A-2 首屏由 home 模块唯一渲染");
    var initialHome = await page.locator("#p-stage-home").evaluate(function (node) {
      window.__p4HomeNode = node; return true;
    });
    await page.click('button[data-feature="liuyao"]');
    await page.waitForSelector("#p-stage-liuyao #ly-form", { timeout: 6000 });
    check(await page.evaluate(function () {
      return document.querySelectorAll("#p-stage-liuyao").length === 1 &&
        typeof Portal.features.liuyao.render === "function";
    }), "P4A-3 首页卡片经唯一 registry 进入六爻舞台");
    await page.evaluate(function () { location.hash = "#/home"; });
    await page.waitForTimeout(250);
    check(await page.evaluate(function () {
      return window.__p4HomeNode === document.getElementById("p-stage-home") &&
        window.__p4HomeNode.parentNode === document.getElementById("p-content");
    }), "P4A-4 切回首页复用原舞台 DOM 节点且只有一个");

    await page.evaluate(function () { location.hash = "#/qimen"; });
    await page.waitForSelector("#qm-method", { timeout: 6000 });
    await page.click("#qm-method button[data-v='zhirun']");
    await page.click("#qm-na-on");
    check(await page.locator("#qm-method-note").textContent() === "置闰法：以符头为纲，按正授/超神/接气定局，芒种与大雪处置闰；与拆补法局数可能不同。" &&
      await page.locator("#qm-na-fields").isVisible(), "P4A-5 奇门方法文案与可选年命控件保持绑定");
    await page.click(".qm-help");
    var tooltip = await page.locator(".qm-note").textContent();
    await page.keyboard.press("Escape");
    check(tooltip.indexOf("拆补法") >= 0 && await page.locator(".qm-note").count() === 1 &&
      !(await page.locator(".qm-note").isVisible()), "P4A-6 备注采用单例且 Escape 只关闭一次");

    var headers = [], requests = [];
    await page.route("**/api/admin/*", async function (route) {
      var url = new URL(route.request().url());
      if (url.pathname === "/api/admin/logs" || url.pathname === "/api/admin/list") {
        headers.push(route.request().headers()["x-admin-key"]);
        requests.push(url.pathname + url.search);
      }
      if (url.pathname === "/api/admin/logs") {
        await route.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true, items: [] }) });
      } else {
        await route.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true, users: [] }) });
      }
    });
    await page.click("#p-admin-link");
    await page.fill("#admin-key-in", "p4-test-key");
    await page.click("#admin-login-btn");
    await page.waitForSelector("#admin-pane");
    check(headers.some(function (key) { return key === "p4-test-key"; }) &&
      await page.evaluate(function () {
        return document.querySelector("#admin-pane").textContent.indexOf("0 位用户") >= 0 &&
          !localStorage.getItem("admin-key") && !sessionStorage.getItem("admin-key");
      }), "P4A-7 管理员口令仅在内存与请求头，不落浏览器存储", JSON.stringify(requests));
    await page.click(".ad-tab[data-tab='logs']");
    await page.waitForFunction(function () {
      return document.querySelector("#admin-pane").textContent.indexOf("暂无日志") >= 0;
    });
    check(requests.some(function (url) { return url === "/api/admin/logs?limit=200"; }),
      "P4A-8 日志 tab 沿用原端点与内存鉴权");
    await page.click("#p-admin-x");
    check(await page.locator("#p-admin-modal").evaluate(function (node) {
      return node.classList.contains("hidden");
    }), "P4A-9 管理员关闭按钮沿用原遮罩行为");
    check(errors.length === 0, "P4A-10 首批页面与管理流程无 JS 异常", errors.slice(0, 2).join(" | "));
    await page.close();

    for (var moduleName of ["home", "admin", "features/liuyao", "features/qimen"]) {
      var broken = await browser.newPage();
      var bootErrors = [];
      broken.on("pageerror", function (error) { bootErrors.push(String(error)); });
      await broken.route("**/portal/" + moduleName + ".js*", function (route) { route.abort("failed"); });
      await broken.goto(BASE + "/#/home", { waitUntil: "domcontentloaded" });
      var failedBoot = await broken.evaluate(function () {
        return document.querySelectorAll("#p-stage-home").length;
      });
      check(failedBoot === 0 && bootErrors.some(function (error) {
        return error.indexOf("portal 基础模块未加载完整") >= 0;
      }), "P4A-缺 " + moduleName + " 时 fail-closed", bootErrors.slice(0, 2).join(" | "));
      await broken.close();
    }
  } catch (error) {
    check(false, "P4A 页面测试执行异常", error.stack ? error.stack.split("\n").slice(0, 3).join(" | ") : String(error));
  } finally {
    if (browser) await browser.close();
    if (server) server.kill("SIGTERM");
  }
  console.log("\n=== portal P4A 页面契约: " + pass + " PASS / " + fail + " FAIL ===");
  process.exit(fail ? 1 : 0);
})();
