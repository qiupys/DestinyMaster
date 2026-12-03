/* P3 API/表单/账号公开契约；真实模型不参与，profile 响应按需 mock。 */
"use strict";
var http = require("http");
var path = require("path");
var { spawn } = require("child_process");
var PROJ = path.resolve(__dirname, "../..");
var BASE = process.env.BASE_URL || "http://127.0.0.1:8899";
var chromium = require("/Users/pengyu/.workbuddy/binaries/node/workspace/node_modules/playwright").chromium;
var pass = 0, fail = 0;
function check(value, name, detail) {
  if (value) pass++, console.log("  PASS " + name);
  else fail++, console.log("  FAIL " + name + (detail === undefined ? "" : " — " + detail));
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
        cwd: PROJ, env: Object.assign({}, process.env, { PYTHONPATH: "server:.", CODEBUDDY_API_KEY: "sk-test" }), stdio: "ignore"
      });
      await waitHttp(BASE + "/", 20000);
    }
    browser = await chromium.launch({ args: ["--no-sandbox", "--disable-dev-shm-usage"] });
    var page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    var errors = [];
    page.on("pageerror", function (error) { errors.push(String(error)); });
    await page.goto(BASE + "/#/home", { waitUntil: "domcontentloaded" });
    check(await page.evaluate(function () {
      return !!(Portal.api && Portal.forms && Portal.account &&
        Portal.hooks.requireLogin === Portal.account.requireLogin &&
        typeof Portal.forms.configure === "function" && typeof Portal.account.restoreLocal === "function");
    }), "P3-1 api/forms/account 公开接口与 hook 单例已接线");

    var forms = await page.evaluate(function () {
      var host = document.createElement("div");
      host.innerHTML = Portal.forms.birthFieldsHTML("p3b", { noBazi: true }) +
        Portal.forms.placeFieldsHTML("p3b") +
        '<div id="p3pair">' + Portal.forms.pairFormHTML("p3a", "p3z") + '</div>' +
        Portal.forms.dateTimeHTML("p3dt");
      document.body.appendChild(host);
      Portal.forms.birthFieldsBind("p3b", { year: 1990, month: 6, day: 15,
        hour: 22, minute: 30, know_time: true });
      Portal.forms.placeFieldsBind("p3b", { country: "中国", province: "浙江省", city: "杭州" });
      Portal.forms.dateTimeBind("p3dt", { year: 2031, month: 4, day: 9, hour: 8, minute: 17 });
      var birth = Portal.forms.birthCollect("p3b");
      var place = Portal.forms.placeCollect("p3b");
      var date = Portal.forms.dateTimeCollect("p3dt");
      Portal.forms.pairFormBind("p3a", "p3z");
      var received = null;
      Portal.forms.configure({ onPartner: function (data) { received = data; } });
      var query = Portal.forms.pairFormParams("p3a", "p3z", null);
      host.remove();
      return {
        birthExact: birth.year === 1990 && birth.month === 6 && birth.day === 15 && birth.hour === 22 && birth.minute === 30,
        placeExact: place.city === "杭州" && place.place === "浙江·杭州" && place.lat != null && place.lon != null,
        dateExact: date.when === "2031-04-09 08:17",
        queryExact: query && query.indexOf("year=1990") >= 0 && query.indexOf("p2_year=1990") >= 0,
        received: received
      };
    });
    check(forms.birthExact && forms.placeExact && forms.dateExact,
      "P3-2 出生/地点/日期时间绑定收集完全兼容", JSON.stringify(forms));
    check(forms.queryExact && forms.received && forms.received.role === "partner" && forms.received.birth.year === 1990,
      "P3-3 双人查询串与 Partner 原始数据同源注入", JSON.stringify(forms));

    await page.click("#p-login-link");
    check(await page.evaluate(function () {
      return !document.querySelector("#p-modal").classList.contains("hidden") &&
        !document.querySelector("#p-modal .p-modal-box").classList.contains("is-reg") &&
        !!document.querySelector("#au-pass");
    }), "P3-4 登录弹层默认 login 且不加宽");
    await page.click(".p-auth-tabs button[data-t='reg']");
    var modal = await page.evaluate(function () {
      var box = document.querySelector("#p-modal .p-modal-box");
      return { width: Math.round(box.getBoundingClientRect().width),
        hasBirth: !!document.querySelector("#au-datebtn"), hasGeo: !!document.querySelector("#au-city"),
        smallViewport: innerWidth <= 900 };
    });
    check(modal.hasBirth && modal.hasGeo && modal.width >= 600,
      "P3-5 仅注册 tab 加宽且公用表单正常生成", JSON.stringify(modal));
    await page.evaluate(function () {
      document.querySelector("#au-name").value = "p3fake";
      document.querySelector("#au-pass").value = "test1234";
      document.querySelector("#au-pass2").value = "test1234";
      document.querySelector("#au-city").value = "";
      document.querySelector("#au-submit").click();
    });
    check(await page.locator("#au-err").textContent() === "请选择出生地点",
      "P3-6 注册出生地必填没有随模块迁移丢失");

    var requests = [];
    var releaseOldRequest, oldStartedResolve, oldFinishedResolve;
    var oldBlocked = new Promise(function (resolve) { releaseOldRequest = resolve; });
    var oldStarted = new Promise(function (resolve) { oldStartedResolve = resolve; });
    var oldFinished = new Promise(function (resolve) { oldFinishedResolve = resolve; });
    await page.route("**/api/profile/get*", async function (route) {
      var url = new URL(route.request().url());
      var uid = url.searchParams.get("id");
      requests.push({ id: uid, token: url.searchParams.get("token") });
      if (uid === "9310") {
        oldStartedResolve();
        await oldBlocked;
      }
      await route.fulfill({ status: 200, contentType: "application/json",
        body: JSON.stringify({ ok: true, profile: { birth: { year: uid === "9310" ? 1980 : 2001,
          month: 6, day: 15, calendar: "solar" } } }) });
      if (uid === "9310") oldFinishedResolve();
    });
    await page.evaluate(function () {
      Portal.account.setProfile({ id: 9310, token: "p3-A-token", name: "A" });
    });
    await oldStarted;
    await page.evaluate(function () {
      Portal.account.setProfile({ id: 9311, token: "p3-B-token", name: "B" });
    });
    await page.waitForFunction(function () {
      return Portal.state.profileBirth && Portal.state.profileBirth.year === 2001;
    });
    releaseOldRequest();
    await oldFinished;
    var account = await page.evaluate(function () {
      return { id: Portal.state.profile.id, loading: Portal.state.profileBirthLoading,
        year: Portal.state.profileBirth.year };
    });
    check(account.id === 9311 && account.year === 2001 && !account.loading &&
      requests.some(function (entry) { return entry.id === "9310" && entry.token === "p3-A-token"; }) &&
      requests.some(function (entry) { return entry.id === "9311" && entry.token === "p3-B-token"; }),
      "P3-7 A 的档案迟到不得覆盖 B，且每次捕获各自 profileId/token/ticket", JSON.stringify(account));

    console.log("  [P3 phase] mobile register viewport");
    var mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await mobile.goto(BASE + "/#/home", { waitUntil: "domcontentloaded" });
    await mobile.evaluate(function () { Portal.account.openAuth(); });
    await mobile.click(".p-auth-tabs button[data-t='reg']");
    console.log("  [P3 phase] mobile register clicked");
    check(await mobile.evaluate(function () {
      var box = document.querySelector("#p-modal .p-modal-box");
      return box.getBoundingClientRect().width <= innerWidth && box.classList.contains("is-reg");
    }), "P3-8 移动注册弹层继续限宽不溢出");
    await mobile.close();
    check(errors.length === 0, "P3-9 表单、弹层与账号流程无 JS 异常", errors.slice(0, 2).join(" | "));
    await page.close();

    for (var moduleName of ["api", "forms", "account"]) {
      console.log("  [P3 phase] missing " + moduleName);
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
      }), "P3-缺 " + moduleName + " 时 fail-closed", bootErrors.slice(0, 2).join(" | "));
      await broken.close();
    }
  } catch (error) {
    check(false, "P3 模块测试执行异常", error.stack ? error.stack.split("\n").slice(0, 3).join(" | ") : String(error));
  } finally {
    if (browser) await browser.close();
    if (server) server.kill("SIGTERM");
  }
  console.log("\n=== portal P3 契约: " + pass + " PASS / " + fail + " FAIL ===");
  process.exit(fail ? 1 : 0);
})();
