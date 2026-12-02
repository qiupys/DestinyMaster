/* P0 异步请求与账号代次浏览器回归。AI 全 mock，不调用真实模型。 */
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
  else { fail++; console.log("  FAIL " + name + (detail ? " — " + detail : "")); }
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
function delay(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); }
function sse(text, hid) {
  return 'data: {"delta":' + JSON.stringify(text) + "}\n\n" +
    'data: {"hid":' + hid + "}\n\n" +
    'data: {"completed":true,"status":"completed"}\n\ndata: [DONE]\n\n';
}
function register(page, name, year) {
  return page.evaluate(function (input) {
    return fetch("/api/profile/register", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: input.name, password: "test1234", birth: {
        year: input.year, month: 6, day: 15, hour: 22, minute: 30, gender: "男",
        know_time: true, calendar: "solar", country: "中国", province: "浙江省",
        city: "杭州", lat: 30.27, lon: 120.15, tz: 8
      } })
    }).then(function (r) { return r.json(); });
  }, { name: name + Date.now(), year: year });
}
function identity(user) { return { id: user.profile_id, token: user.token, name: user.name }; }
function login(page, user) {
  return page.evaluate(function (u) { localStorage.setItem("zw-profile", JSON.stringify(u)); }, identity(user));
}
function readingState(page, feature) {
  return page.evaluate(function (f) {
    var s = window.ReadingCore.session(f);
    return { current: s.current && { question: s.current.question, rk: s.current.rk,
      persons: s.current.persons.map(function (p) { return p.birth && p.birth.year; }) },
      archived: s.archived.length, boardRk: s.boardRk };
  }, feature);
}
function horoscope(label) {
  return { decadal: { palaceNames: Array(12).fill(label), index: 0, mutagen: [] },
    yearly: { palaceNames: Array(12).fill(label), index: 1, mutagen: [] } };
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
    var context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    var page = await context.newPage();
    var errors = [];
    page.on("pageerror", function (e) { errors.push(String(e)); });
    console.log("=== 请求与账号代次浏览器回归（AI 全 mock）===");
    await page.goto(BASE + "/#/home", { waitUntil: "domcontentloaded" });
    var userA = await register(page, "gena_", 1990);
    var userB = await register(page, "genb_", 1990);
    check(userA.ok && userB.ok, "R0 两个隔离测试账号注册成功",
      JSON.stringify({ a: userA, b: userB }));
    if (!userA.ok || !userB.ok) throw new Error("测试账号注册前置失败");

    // A 的档案响应故意延迟且改为 1980；B 始终返回真实 1990。
    await page.route("**/api/profile/get*", async function (route) {
      var url = new URL(route.request().url());
      var response = await route.fetch();
      if (String(url.searchParams.get("id")) !== String(userA.profile_id)) {
        await route.fulfill({ response: response }); return;
      }
      var data = await response.json();
      if (data.profile && data.profile.birth) data.profile.birth.year = 1980;
      await delay(2200);
      await route.fulfill({ response: response, json: data });
    });
    await page.route("**/api/liuyao/deduce*", function (route) {
      route.fulfill({ status: 200, contentType: "text/event-stream", body: sse("A 账号解读", 700001) });
    });
    await login(page, userA);
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.goto(BASE + "/#/liuyao", { waitUntil: "domcontentloaded" });
    await page.fill("#ly-q", "A 的会话");
    await page.click("#ly-cast");
    await page.waitForSelector("#ly-ask", { timeout: 10000 });
    await page.click("#ly-ask");
    await page.waitForSelector("#ly-result .p-ai.done", { timeout: 10000 });

    // R1：用浏览器原生 storage 事件模拟另一标签页 A→B，非人为刷新/退出。
    await page.evaluate(function (users) {
      var oldValue = localStorage.getItem("zw-profile");
      var next = { id: users.b.profile_id, token: users.b.token, name: users.b.name };
      var newValue = JSON.stringify(next);
      localStorage.setItem("zw-profile", newValue);
      window.dispatchEvent(new StorageEvent("storage", { key: "zw-profile",
        oldValue: oldValue, newValue: newValue, storageArea: localStorage, url: location.href }));
    }, { a: userA, b: userB });
    await page.waitForTimeout(450);
    var switched = await page.evaluate(function () {
      var s = window.ReadingCore.session("liuyao");
      return { current: !!s.current, archived: s.archived.length,
        cards: document.querySelectorAll("#ly-result .p-ai").length,
        name: document.querySelector("#p-user").textContent,
        uid: JSON.parse(localStorage.getItem("zw-profile")).id };
    });
    check(!switched.current && switched.archived === 0 && switched.cards === 0 &&
      switched.uid === userB.profile_id && switched.name.indexOf(userB.name) >= 0,
      "R1 跨标签 A→B 清空 A 的对象、归档和解读 DOM", JSON.stringify(switched));

    // R4：等旧 A 档案响应晚到，再通过下一轮 Person 快照检查 B 没有继承 A 的出生年。
    await page.waitForTimeout(2100);
    await page.route("**/api/bazi/deduce*", function (route) {
      route.fulfill({ status: 200, contentType: "text/event-stream", body: sse("B 的八字解读", 700002) });
    });
    await page.goto(BASE + "/#/bazi", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#bz-q", { timeout: 12000 });
    await page.fill("#bz-q", "验证账号出生资料边界");
    await page.click("#bz-ai");
    await page.waitForSelector("#bz-ai-out .p-ai.done", { timeout: 10000 });
    var persons = await readingState(page, "bazi");
    check(persons.current && persons.current.persons[0] === 1990,
      "R4 A 档案迟到响应不得覆盖 B 的 Person 出生年", JSON.stringify(persons.current));

    // R6：同一功能连续两次 calc，第一次晚到也不能用旧卦替换第二次的 Board。
    var castSequence = 0;
    await page.route("**/api/liuyao/calc*", async function (route) {
      castSequence += 1;
      var index = castSequence;
      var response = await route.fetch();
      var data = await response.json();
      data.mock_cast = index;
      await delay(index === 1 ? 750 : 50);
      await route.fulfill({ response: response, json: data });
    });
    await page.goto(BASE + "/#/liuyao", { waitUntil: "domcontentloaded" });
    await page.fill("#ly-q", "连续起卦只认最新结果");
    await page.click("#ly-cast");
    await page.click("#ly-cast");
    await page.waitForTimeout(1050);
    var latestCast = await page.evaluate(function () {
      var s = window.ReadingCore.session("liuyao");
      var b = s.getBoard(s.boardRk);
      return { boardRk: s.boardRk, index: b && b.data && b.data.mock_cast,
        domRk: document.querySelector("#ly-result").dataset.rk };
    });
    check(latestCast.index === 2 && latestCast.boardRk && latestCast.domRk &&
      latestCast.boardRk === latestCast.domRk,
      "R6 六爻第一次晚到响应不得覆盖第二次 Board", JSON.stringify(latestCast));

    // R2：个人黄历轮必须先在 huangli 归档，再切 huangli_pair。
    await page.route("**/api/huangli/deduce*", function (route) {
      route.fulfill({ status: 200, contentType: "text/event-stream", body: sse("个人黄历解读", 700003) });
    });
    await page.goto(BASE + "/#/huangli", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#hl-q", { timeout: 10000 });
    await page.fill("#hl-q", "个人黄历归档问题");
    await page.click("#hl-ai");
    await page.waitForSelector("#hl-result .p-ai.done", { timeout: 10000 });
    await page.click("#hl-tabs button[data-v='pair']");
    var personal = await readingState(page, "huangli");
    var pair = await readingState(page, "huangli_pair");
    check(!personal.current && personal.archived === 1 && !pair.current && pair.archived === 0,
      "R2 切子功能先按旧 huangli 归档旧轮", JSON.stringify({ personal: personal, pair: pair }));

    // R3：请求先发 10 后返回，后发 11 先返回；最终必须由 11 持有 Board 和 DOM。
    await page.route("**/api/huangli/calc*", async function (route) {
      var url = new URL(route.request().url());
      var day = Number(url.searchParams.get("day"));
      var response = await route.fetch();
      var data = await response.json();
      data.mock_day = day;
      if (day === 10) await delay(750);
      if (day === 11) await delay(50);
      await route.fulfill({ response: response, json: data });
    });
    await page.click("#hl-tabs button[data-v='personal']");
    await page.evaluate(function () {
      var cells = document.querySelectorAll("#hl-cal .hl-cell[data-off='0']");
      Array.prototype.forEach.call(cells, function (cell) { if (+cell.dataset.d === 10) cell.click(); });
    });
    await page.evaluate(function () {
      var cells = document.querySelectorAll("#hl-cal .hl-cell[data-off='0']");
      Array.prototype.forEach.call(cells, function (cell) { if (+cell.dataset.d === 11) cell.click(); });
    });
    await page.waitForTimeout(1050);
    var dayState = await page.evaluate(function () {
      var selected = document.querySelector("#hl-cal .hl-cell.sel");
      var session = window.ReadingCore.session("huangli");
      var board = session.getBoard(session.boardRk);
      return { title: document.querySelector("#hl-day .hlp-date").textContent,
        selected: selected && selected.dataset.d,
        boardRk: session.boardRk, boardDay: board && board.data && board.data.mock_day };
    });
    check(dayState.selected === "11" && /11日/.test(dayState.title) &&
      /-11$/.test(dayState.boardRk) && dayState.boardDay === 11,
      "R3 黄历 10 号迟到响应不得把旧事实装进 11 号 Board", JSON.stringify(dayState));

    // R5：旧年份运限标记“旧限宫”，新年份为“新限宫”，旧响应最后返回也必须被丢弃。
    var slowHoroYear = 0;
    await page.route("**/api/horoscope*", async function (route) {
      var url = new URL(route.request().url());
      var year = Number(url.searchParams.get("year"));
      if (year === slowHoroYear) await delay(750);
      else await delay(30);
      await route.fulfill({ status: 200, contentType: "application/json",
        body: JSON.stringify({ ok: true, horoscope: horoscope(year === slowHoroYear ? "旧限宫" : "新限宫") }) });
    });
    await page.goto(BASE + "/#/ziwei", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#zw-plate .zw-pal", { timeout: 12000 });
    await page.click("#zw-tabs button[data-v='fortune']");
    await page.waitForSelector(".zw-pick-grid.y .zw-pickb", { timeout: 5000 });
    var years = await page.evaluate(function () {
      return Array.prototype.map.call(document.querySelectorAll(".zw-pick-grid.y .zw-pickb"), function (b) { return +b.dataset.at; });
    });
    var oldYear = years[0], newYear = years[1];
    slowHoroYear = oldYear;
    await page.click(".zw-pick-grid.y .zw-pickb[data-at='" + oldYear + "']");
    await page.click(".zw-pick-grid.y .zw-pickb[data-at='" + newYear + "']");
    await page.waitForTimeout(1050);
    var fortune = await page.evaluate(function () {
      var yearRow = document.querySelector(".zw-pick-grid.y").previousElementSibling;
      return { year: yearRow.querySelector(".zw-pick-n").textContent,
        overlays: Array.prototype.map.call(document.querySelectorAll("#zw-plate .zw-pill"), function (n) { return n.textContent; }).join("|") };
    });
    check(fortune.year.indexOf(String(newYear)) >= 0 && fortune.overlays.indexOf("新限宫") >= 0 &&
      fortune.overlays.indexOf("旧限宫") < 0,
      "R5 紫微旧年份迟到运限不得覆盖新年份叠加", JSON.stringify(fortune));

    check(errors.length === 0, "R9 全程无新增前端 JS 异常", errors.slice(0, 2).join(" | "));
  } catch (error) {
    if (typeof page !== "undefined" && page) {
      try {
        console.log("  DEBUG " + JSON.stringify(await page.evaluate(function () {
          return { url: location.href, error: document.querySelector("#ly-err") && document.querySelector("#ly-err").textContent,
            result: document.querySelector("#ly-result") && document.querySelector("#ly-result").textContent.slice(0, 300),
            profile: localStorage.getItem("zw-profile") };
        })));
        console.log("  DEBUG JS " + JSON.stringify(errors));
      } catch (debugError) { console.log("  DEBUG 获取失败 " + debugError.message); }
    }
    check(false, "测试执行异常", error.stack ? error.stack.split("\n").slice(0, 3).join(" | ") : String(error));
  } finally {
    if (browser) await browser.close();
    if (server) server.kill("SIGTERM");
  }
  console.log("\n=== 请求隔离测试: " + pass + " PASS / " + fail + " FAIL ===");
  process.exit(fail ? 1 : 0);
})();
