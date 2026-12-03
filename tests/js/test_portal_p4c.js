/* P4C：剩余页面模块、描述符路由与 hook 单一所有权的浏览器契约。 */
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
var ROUTES = ["home", "bazi", "meihua", "tarot", "liuyao", "qimen", "astrology",
  "huangli", "huangli_pair", "ziwei", "bazi_marriage", "ziwei_marriage",
  "astrology_marriage", "profile"];
var SPY_PAGES = ["huangli", "bazi_marriage", "ziwei_marriage", "astrology_marriage", "ziwei", "profile"];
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
        'data: {"delta":"P4C mock"}\n\ndata: {"hid":941001}\n\n' +
        'data: {"completed":true,"status":"completed"}\n\ndata: [DONE]\n\n' });
    });
    await page.route("**/api/history/followup*", function (route) {
      route.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true, items: [] }) });
    });
    await page.goto(BASE + "/#/home", { waitUntil: "domcontentloaded" });
    var user = await page.evaluate(function () {
      return fetch("/api/profile/register", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "p4c" + Date.now(), password: "test1234",
          birth: { year: 1990, month: 6, day: 15, hour: 22, minute: 30, gender: "男",
            know_time: true, calendar: "solar", country: "中国", province: "浙江省",
            city: "杭州", lat: 30.27, lon: 120.15, tz: 8 } })
      }).then(function (response) { return response.json(); });
    });
    await page.evaluate(function (value) {
      localStorage.setItem("zw-profile", JSON.stringify({ id: value.profile_id, token: value.token, name: value.name }));
    }, user);
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForSelector("#p-stage-home", { timeout: 8000 });

    await trial("P4C-1 首屏 registry 完整性", async function () {
      var boot = await page.evaluate(function (routes) {
        var ziwei = Portal.features.ziwei || {};
        return {
          count: routes.filter(function (name) {
            return !!(Portal.features[name] && typeof Portal.features[name].render === "function");
          }).length,
          restore: typeof ziwei.restoreSnapshot === "function",
          question: typeof ziwei.questionSelector === "function",
          persist: typeof Portal.hooks.onReadingPersisted === "function",
          reset: typeof Portal.hooks.resetProfileView === "function"
        };
      }, ROUTES);
      check(boot.count === 14 && boot.restore && boot.question && boot.persist && boot.reset,
        "P4C-1 首屏 14 描述符、紫微双适配器与 profile 双 hook 就绪", JSON.stringify(boot));
    });

    await trial("P4C-2 黄历单舞台", async function () {
      await go(page, "huangli_pair");
      await page.waitForSelector("#hl-tabs", { timeout: 8000 });
      var pair = await page.evaluate(function () {
        window.__p4cStage = document.querySelector("#p-stage-huangli");
        window.__p4cCal = document.querySelector("#hl-cal");
        window.__p4cDay = document.querySelector("#hl-day");
        return {
          stages: document.querySelectorAll("#p-stage-huangli").length,
          alias: document.querySelectorAll("#p-stage-huangli_pair").length,
          pairOn: !!document.querySelector("#hl-tabs button[data-v='pair'].on")
        };
      });
      check(pair.stages === 1 && pair.alias === 0 && pair.pairOn,
        "P4C-2 #/huangli_pair 单舞台且自动切 pair", JSON.stringify(pair));
      await page.click("#hl-tabs button[data-v='personal']");
      var back = await page.evaluate(function () {
        return {
          sameStage: document.querySelector("#p-stage-huangli") === window.__p4cStage,
          sameCal: document.querySelector("#hl-cal") === window.__p4cCal,
          sameDay: document.querySelector("#hl-day") === window.__p4cDay,
          personalOn: !!document.querySelector("#hl-tabs button[data-v='personal'].on")
        };
      });
      check(back.sameStage && back.sameCal && back.sameDay && back.personalOn,
        "P4C-3 切回 personal 保持同一舞台与日历/历注节点", JSON.stringify(back));
    });

    await trial("P4C-4 描述符路由", async function () {
      // 清掉已建舞台的 ready 标记，强制 navigate 走 render 分支（否则复用分支不调用 render，属既定语义）。
      await page.evaluate(function () {
        Object.keys(Portal.state.stageCache).forEach(function (key) {
          delete Portal.state.stageCache[key].dataset.ready;
        });
      });
      var spy = await page.evaluate(function (features) {
        var results = {};
        features.forEach(function (name) {
          var descriptor = Portal.features[name];
          if (!descriptor || typeof descriptor.render !== "function") { results[name] = "missing"; return; }
          var called = 0, original = descriptor.render;
          descriptor.render = function () { called++; return original.apply(this, arguments); };
          descriptor.__p4cCalled = function () { return called; };
          results[name] = "wrapped";
        });
        return results;
      }, SPY_PAGES);
      var called = {};
      for (var feature of SPY_PAGES) {
        await go(page, feature);
        await page.waitForTimeout(300);
        called[feature] = await page.evaluate(function (name) {
          var descriptor = Portal.features[name];
          return descriptor && typeof descriptor.__p4cCalled === "function" ? descriptor.__p4cCalled() : -1;
        }, feature);
      }
      var ok = SPY_PAGES.every(function (name) { return spy[name] === "wrapped" && called[name] >= 1; });
      check(ok, "P4C-4 六页面描述符 render 均由路由调用", JSON.stringify({ spy: spy, called: called }));
    });

    await trial("P4C-5 紫微提问框适配器", async function () {
      var sel = await page.evaluate(function () {
        var descriptor = Portal.features.ziwei;
        if (!descriptor || typeof descriptor.questionSelector !== "function") return null;
        return { plain: descriptor.questionSelector(),
          palace: descriptor.questionSelector({ id: "zw-d-ai-out" }) };
      });
      check(sel && sel.plain === "#zw-q" && sel.palace === "#zw-dq",
        "P4C-5 紫微 questionSelector 适配命格/宫位提问框", JSON.stringify(sel));
    });

    await trial("P4C-6 紫微快照与 profile hook", async function () {
      await go(page, "ziwei");
      await page.waitForSelector("#zw-plate, .zw-pattern", { timeout: 15000 });
      var restored = await page.evaluate(function () {
        var descriptor = Portal.features.ziwei;
        return !!(descriptor && typeof descriptor.restoreSnapshot === "function" &&
          descriptor.restoreSnapshot({ view: "plate" }) === true);
      });
      check(restored, "P4C-6 紫微 restoreSnapshot 适配器返回 true");
      await go(page, "profile");
      await page.waitForSelector("#pf-body", { timeout: 8000 });
      // onReadingPersisted 在 profile 模块内调唯一闭包 renderProfile；观测真实重绘而非描述符属性。
      var hook = await page.evaluate(function () {
        var stage = document.querySelector("#p-stage-profile");
        var marker = document.createElement("div");
        marker.id = "p4c-hook-probe";
        stage.appendChild(marker);
        try { Portal.hooks.onReadingPersisted(); } catch (error) { return { err: String(error) }; }
        var rebuilt = !document.getElementById("p4c-hook-probe") && !!document.getElementById("pf-body");
        var resetOk = true;
        try { Portal.hooks.resetProfileView(); } catch (error) { resetOk = false; }
        return { rebuilt: rebuilt, resetOk: resetOk,
          hookName: Portal.hooks.onReadingPersisted.name };
      });
      check(hook.rebuilt && hook.resetOk && hook.hookName === "Promised",
        "P4C-7 profile hook 触发唯一 profile 重绘且 reset 安全", JSON.stringify(hook));
    });

    check(errors.length === 0, "P4C-8 四页面迁移路径无 JS 异常", errors.slice(0, 2).join(" | "));
    await page.close();

    for (var moduleName of ["huangli", "marriage", "ziwei", "profile"]) {
      await trial("P4C-缺 " + moduleName, (function (name) {
        return async function () {
          var broken = await browser.newPage();
          var bootErrors = [];
          broken.on("pageerror", function (error) { bootErrors.push(String(error)); });
          var file = name === "profile" ? "/portal/profile.js*" : "/portal/features/" + name + ".js*";
          await broken.route("**" + file, function (route) { route.abort("failed"); });
          await broken.goto(BASE + "/#/home", { waitUntil: "domcontentloaded" });
          check(await broken.locator("#p-stage-home").count() === 0 && bootErrors.some(function (error) {
            return error.indexOf("基础模块未加载完整") >= 0;
          }), "P4C-缺 " + name + " 时 fail-closed", bootErrors.slice(0, 2).join(" | "));
          await broken.close();
        };
      })(moduleName));
    }
  } catch (error) {
    check(false, "P4C 页面测试执行异常", error.stack ? error.stack.split("\n").slice(0, 3).join(" | ") : String(error));
  } finally {
    if (browser) await browser.close();
    if (server) server.kill("SIGTERM");
  }
  console.log("\n=== portal P4C 页面契约: " + pass + " PASS / " + fail + " FAIL ===");
  process.exit(fail ? 1 : 0);
})();
