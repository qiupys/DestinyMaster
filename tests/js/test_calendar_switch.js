/* v156：导入本人信息后历法切换换算、竞态门闩、降级留痕与个人中心回归浏览器契约。 */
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
        'data: {"delta":"mock"}\n\ndata: {"completed":true,"status":"completed"}\n\ndata: [DONE]\n\n' });
    });
    await page.route("**/api/history/followup*", function (route) {
      route.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true, items: [] }) });
    });
    await page.goto(BASE + "/#/home", { waitUntil: "domcontentloaded" });
    var user = await page.evaluate(function () {
      return fetch("/api/profile/register", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "cal" + Date.now(), password: "test1234",
          birth: { year: 1990, month: 6, day: 15, hour: 22, minute: 30, gender: "男",
            know_time: true, calendar: "solar", country: "中国", province: "浙江省",
            city: "杭州", lat: 30.27, lon: 120.15, tz: 8 } })
      }).then(function (r) { return r.json(); });
    });
    await page.evaluate(function (v) {
      localStorage.setItem("zw-profile", JSON.stringify({ id: v.profile_id, token: v.token, name: v.name }));
    }, user);
    await page.reload({ waitUntil: "domcontentloaded" });

    await trial("D1 导入公历→切农历字段与收集值换算", async function () {
      await go(page, "bazi_marriage");
      await page.waitForSelector("#p-stage-bazi_marriage", { timeout: 8000 });
      await page.waitForTimeout(600);
      var result = await page.evaluate(function () {
        var pfx = "bza";
        // 模拟导入本人信息：档案 calendar=solar + 公历 1990-06-15
        Portal.forms.birthFieldsBind(pfx, { calendar: "solar", year: 1990, month: 6, day: 15,
          hour: 22, minute: 30, know_time: true });
        var cal = document.querySelector("#" + pfx + "-cal");
        var lunarBtn = Array.prototype.slice.call(cal.querySelectorAll("button"))
          .filter(function (b) { return b.dataset.v === "lunar"; })[0];
        lunarBtn.click();
        return { promise: window.__calWait ? true : false };
      });
      // 等异步换算回填（端点存在时约几十毫秒）
      await page.waitForFunction(function () {
        var ld = document.querySelector("#bza-ld");
        return ld && ld.value === "23";
      }, { timeout: 6000 });
      var state = await page.evaluate(function () {
        var pfx = "bza";
        return {
          ly: document.querySelector("#" + pfx + "-ly").value,
          lm: document.querySelector("#" + pfx + "-lm").value,
          ld: document.querySelector("#" + pfx + "-ld").value,
          btn: document.querySelector("#" + pfx + "-datebtn-t").textContent,
          collected: Portal.forms.birthCollect(pfx)
        };
      });
      check(state.ly === "1990" && state.lm === "5" && state.ld === "23",
        "D1a 农历字段=1990/5/23", JSON.stringify(state));
      check(state.btn.indexOf("五月") >= 0 && state.btn.indexOf("廿三") >= 0,
        "D1b 按钮文字显示农历五月廿三", state.btn);
      check(state.collected.calendar === "lunar" && state.collected.year === 1990 &&
        state.collected.month === 5 && state.collected.day === 23,
        "D1c birthCollect 返回换算后农历", JSON.stringify(state.collected));
    });

    await trial("D2 农历切回阳历往返一致", async function () {
      await page.evaluate(function () {
        var cal = document.querySelector("#bza-cal");
        var solarBtn = Array.prototype.slice.call(cal.querySelectorAll("button"))
          .filter(function (b) { return b.dataset.v === "solar"; })[0];
        solarBtn.click();
      });
      await page.waitForFunction(function () {
        var d = document.querySelector("#bza-date");
        return d && d.value === "1990-06-15";
      }, { timeout: 6000 });
      var collected = await page.evaluate(function () { return Portal.forms.birthCollect("bza"); });
      check(collected.calendar === "solar" && collected.year === 1990 &&
        collected.month === 6 && collected.day === 15,
        "D2 切回公历往返一致", JSON.stringify(collected));
    });

    await trial("D3 初始化农历档案不覆盖原值", async function () {
      var state = await page.evaluate(function () {
        var pfx = "bzb";
        Portal.forms.birthFieldsBind(pfx, { calendar: "lunar", year: 1988, month: 4, day: 12,
          hour: 8, minute: 0, know_time: true });
        return { ly: document.querySelector("#" + pfx + "-ly").value,
          lm: document.querySelector("#" + pfx + "-lm").value,
          ld: document.querySelector("#" + pfx + "-ld").value };
      });
      check(state.ly === "1988" && state.lm === "4" && state.ld === "12",
        "D3 初始化农历保持档案原值", JSON.stringify(state));
    });

    await trial("D4 快速切换竞态门闩", async function () {
      await page.evaluate(function () {
        var pfx = "bza", cal = document.querySelector("#" + pfx + "-cal");
        function btn(v) {
          return Array.prototype.slice.call(cal.querySelectorAll("button")).filter(function (b) { return b.dataset.v === v; })[0];
        }
        btn("lunar").click(); btn("solar").click(); btn("lunar").click();
      });
      await page.waitForTimeout(1200);
      var state = await page.evaluate(function () {
        var cal = document.querySelector("#bza-cal");
        var on = Array.prototype.slice.call(cal.querySelectorAll("button")).filter(function (b) { return b.classList.contains("on"); })[0];
        return { on: on ? on.dataset.v : "", collected: Portal.forms.birthCollect("bza") };
      });
      check(state.on === "lunar" && state.collected.calendar === "lunar" &&
        state.collected.year === 1990 && state.collected.month === 5 && state.collected.day === 23,
        "D4 最后一次点击胜出且值一致", JSON.stringify(state));
    });

    await trial("D5 换算端点失败降级留痕", async function () {
      var failPage = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      await failPage.route("**/api/calendar/convert*", function (route) {
        route.fulfill({ status: 500, contentType: "application/json", body: "{\"ok\":false}" });
      });
      await failPage.goto(BASE + "/#/bazi_marriage", { waitUntil: "domcontentloaded" });
      await failPage.waitForSelector("#p-stage-bazi_marriage", { timeout: 8000 });
      var result = await failPage.evaluate(async function () {
        var pfx = "bza", cal = document.querySelector("#" + pfx + "-cal");
        Portal.forms.birthFieldsBind(pfx, { calendar: "solar", year: 1990, month: 6, day: 15,
          hour: 22, minute: 30, know_time: true });
        var warns = [];
        var origWarn = console.warn;
        console.warn = function () { warns.push(Array.prototype.slice.call(arguments).join(" ")); };
        var solarBtn = Array.prototype.slice.call(cal.querySelectorAll("button")).filter(function (b) { return b.dataset.v === "solar"; })[0];
        var lunarBtn = Array.prototype.slice.call(cal.querySelectorAll("button")).filter(function (b) { return b.dataset.v === "lunar"; })[0];
        lunarBtn.click();
        await new Promise(function (r) { setTimeout(r, 800); });
        console.warn = origWarn;
        var on = Array.prototype.slice.call(cal.querySelectorAll("button")).filter(function (b) { return b.classList.contains("on"); })[0];
        return { on: on ? on.dataset.v : "", date: document.querySelector("#" + pfx + "-date").value,
          warns: warns.join(" | ") };
      });
      check(result.on === "solar" && result.date === "1990-06-15",
        "D5a 失败时 seg 回滚且字段不改写", JSON.stringify(result));
      check(result.warns.indexOf("calendar.convert") >= 0,
        "D5b 失败留痕 console.warn", result.warns);
      await failPage.close();
    });

    await trial("D6 个人中心带历史 id=390 不崩", async function () {
      var pfPage = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      var pfErrors = [];
      pfPage.on("pageerror", function (e) { pfErrors.push(String(e)); });
      await pfPage.addInitScript(function () {
        var orig = window.fetch;
        window.fetch = function (url, opts) {
          var u = String(url);
          if (u.indexOf("/api/history/list") >= 0) return Promise.resolve({ ok: true, json: function () {
            return Promise.resolve({ items: [{ id: 390, feature: "bazi", feature_name: "八字", question: "回归", ts: "2026-12-03" }] });
          } });
          if (u.indexOf("/api/history/stats") >= 0) return Promise.resolve({ ok: true, json: function () {
            return Promise.resolve({ by_feature: { bazi: 1 }, dates: [] });
          } });
          return orig(url, opts);
        };
      });
      await pfPage.goto(BASE + "/#/home", { waitUntil: "domcontentloaded" });
      await pfPage.evaluate(function (v) {
        localStorage.setItem("zw-profile", JSON.stringify({ id: v.profile_id, token: v.token, name: v.name }));
      }, user);
      await pfPage.reload({ waitUntil: "domcontentloaded" });
      await pfPage.evaluate(function () { Portal.hooks.resetProfileView && Portal.hooks.resetProfileView(); });
      await pfPage.evaluate(function () { location.hash = "#/profile"; });
      await pfPage.waitForTimeout(2000);
      var body = await pfPage.evaluate(function () {
        var b = document.querySelector("#pf-body");
        return { text: b ? b.textContent.slice(0, 120) : "NO BODY", cards: document.querySelectorAll(".pf-hcard").length };
      });
      check(body.text.indexOf("加载失败") < 0 && body.cards >= 1 && pfErrors.length === 0,
        "D6 个人中心正常渲染历史卡且无异常", JSON.stringify(body) + " errors=" + pfErrors.join("|"));
      await pfPage.close();
    });

    check(errors.length === 0, "主页面无 pageerror", errors.join(" | "));
  } catch (error) {
    check(false, "夹具执行", error.stack ? error.stack.split("\n").slice(0, 4).join(" | ") : String(error));
  } finally {
    if (browser) await browser.close();
    if (server) server.kill();
  }
  console.log("\n历法切换契约：PASS " + pass + " / FAIL " + fail);
  process.exit(fail ? 1 : 0);
})();
