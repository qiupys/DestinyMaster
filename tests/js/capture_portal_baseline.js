/*
 * portal 拆分视觉基线：固定 AI / horoscope，真实 calc 录制一次后重放。
 *   VISUAL_MODE=record  录制 calc fixture（仅桌面，AI 全 mock）
 *   VISUAL_MODE=capture 重放 fixture，采集 12 功能 × 2 视口 × 5 状态
 *   VISUAL_MODE=verify  重放 fixture，对比结构/计算样式指纹（截图哈希仅提示）
 *
 * 截图写入 tests/artifacts/portal-baseline（本地忽略），清单写入 tests/frontend-baseline.json（入库）。
 * 运行：node tests/js/capture_portal_baseline.js
 */
"use strict";
var fs = require("fs");
var http = require("http");
var path = require("path");
var crypto = require("crypto");
var { spawn } = require("child_process");
var CONTRACT = require("../contracts.json");

var PROJ = path.resolve(__dirname, "../..");
var PORT = 8899;
var BASE = process.env.BASE_URL || ("http://127.0.0.1:" + PORT);
var PW = "/Users/pengyu/.workbuddy/binaries/node/workspace/node_modules/playwright";
var chromium = require(PW).chromium;
var MODE = process.env.VISUAL_MODE || "capture";
var ARTIFACTS = path.join(PROJ, "tests", "artifacts", "portal-baseline");
var FIXTURE_FILE = path.join(ARTIFACTS, "fixtures.json");
var MANIFEST_FILE = path.join(PROJ, "tests", "frontend-baseline.json");
var VIEWPORTS = MODE === "record"
  ? [{ name: "desktop", width: 1280, height: 900 }]
  : [{ name: "desktop", width: 1280, height: 900 },
     { name: "mobile", width: 390, height: 844 }];
var FIXED_NOW = Date.parse("2027-03-04T02:00:00Z");

var fixtures = MODE === "record" ? { version: 1, features: {} } : null;
var replayCursor = {};
var activeFeature = "";
var pass = 0, fail = 0, imageDrift = 0;

function check(cond, name, detail) {
  if (cond) { pass++; console.log("  PASS " + name); }
  else { fail++; console.log("  FAIL " + name + (detail === undefined ? "" : " — " + detail)); }
}
function sha256(buf) { return crypto.createHash("sha256").update(buf).digest("hex"); }
function delay(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); }
function sse(text, hid) {
  return 'data: {"delta":' + JSON.stringify(text) + "}\n\n" +
    'data: {"hid":' + hid + "}\n\n" +
    'data: {"completed":true,"status":"completed"}\n\n' +
    "data: [DONE]\n\n";
}
function waitHttp(url, timeoutMs) {
  var start = Date.now();
  return new Promise(function (resolve, reject) {
    (function attempt() {
      var req = http.get(url, function (res) { res.resume(); resolve(true); });
      req.on("error", function () {
        if (Date.now() - start > timeoutMs) reject(new Error("服务启动超时 " + url));
        else setTimeout(attempt, 250);
      });
    })();
  });
}
function click(page, selector) {
  return page.evaluate(function (sel) {
    var el = document.querySelector(sel);
    if (!el) return false;
    el.click();
    return true;
  }, selector);
}
function setValues(page, map) {
  return page.evaluate(function (values) {
    Object.keys(values).forEach(function (selector) {
      var el = document.querySelector(selector);
      if (!el) return;
      el.value = values[selector];
      el.dispatchEvent(new Event("change", { bubbles: true }));
    });
  }, map);
}
function register(page, tag) {
  return page.evaluate(function (name) {
    return fetch("/api/profile/register", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: name, password: "test1234",
        birth: { year: 1990, month: 6, day: 15, hour: 22, minute: 30, gender: "男",
          know_time: true, calendar: "solar", country: "中国", province: "浙江省",
          city: "杭州", lat: 30.27, lon: 120.15, tz: 8 } })
    }).then(function (r) { return r.json(); });
  }, tag + Date.now());
}
function login(page, user) {
  return page.evaluate(function (u) {
    localStorage.setItem("zw-profile", JSON.stringify({ id: u.profile_id, token: u.token, name: u.name }));
  }, user);
}
function stageSelector(page, feature) {
  return page.evaluate(function (f) {
    var candidates = ["#p-stage-" + f, "#p-stage-huangli"];
    for (var i = 0; i < candidates.length; i++) {
      var el = document.querySelector(candidates[i]);
      if (el && el.getBoundingClientRect().height > 0) return candidates[i];
    }
    return candidates[0];
  }, feature);
}
function fingerprintInPage(selector) {
  var root = document.querySelector(selector);
  if (!root) return { error: "missing-stage" };
  window.scrollTo(0, 0);
  var groups = [
    ".p-card", ".p-result", ".tool-card", ".bz-ask, .zw-ask, .hl-ai-card",
    ".ti, .ui-control", ".p-ai", ".p-ai-body", ".round-archive",
    ".pf-hist-fu", ".zw-pal", ".qm-cell", ".ly-yao", ".mrg-person",
    ".bz-options", ".hl-cell", ".p-navitem.on"
  ];
  var nodes = [];
  groups.forEach(function (group) {
    Array.prototype.forEach.call(root.querySelectorAll(group), function (el, index) {
      if (index >= 2) return;
      var style = getComputedStyle(el);
      var rect = el.getBoundingClientRect();
      nodes.push({
        selector: group, index: index,
        box: [Math.round(rect.left), Math.round(rect.top), Math.round(rect.width), Math.round(rect.height)],
        font: style.fontSize, lineHeight: style.lineHeight,
        radius: style.borderTopLeftRadius, padding: style.paddingTop,
        border: style.borderTopWidth, background: style.backgroundColor
      });
    });
  });
  var text = (root.innerText || "").replace(/\s+/g, " ").replace(/\d+/g, "#").slice(0, 900);
  return {
    viewport: [window.innerWidth, window.innerHeight],
    counts: {
      cards: root.querySelectorAll(".p-card").length,
      controls: root.querySelectorAll(".ti, .ui-control").length,
      aiCards: root.querySelectorAll(".p-ai").length,
      archives: root.querySelectorAll(".round-archive .p-ai-archived").length,
      followups: root.querySelectorAll(".pf-hist-fu").length,
      buttons: root.querySelectorAll("button").length
    },
    nodes: nodes,
    text: text
  };
}
async function captureState(page, feature, viewport, state, entries) {
  console.log("  [" + viewport.name + "/" + feature + "] " + state);
  var selector = await stageSelector(page, feature);
  await page.evaluate(function () {
    return document.fonts && document.fonts.ready ? document.fonts.ready.then(function () { return true; }) : true;
  });
  var locator = page.locator(selector).first();
  await locator.waitFor({ state: "visible", timeout: 10000 });
  var fingerprint = await page.evaluate(fingerprintInPage, selector);
  var png = await locator.screenshot({ animations: "disabled", caret: "hide", timeout: 15000 });
  var rel = [viewport.name, feature, state + ".png"].join("/");
  fs.mkdirSync(path.dirname(path.join(ARTIFACTS, rel)), { recursive: true });
  if (MODE !== "verify") fs.writeFileSync(path.join(ARTIFACTS, rel), png);
  entries[viewport.name + "|" + feature + "|" + state] = {
    screenshot: rel, sha256: sha256(png), fingerprint: fingerprint
  };
}
async function ensureBoard(page, spec, question) {
  var ui = spec.ui;
  var qbox = await page.evaluate(function (f) { return window.ReadingCore.def(f).qbox; }, spec.feature);
  if (ui.fillBeforeCast) await page.fill(qbox, question);
  if (ui.cast && !(await page.$(ui.ask))) {
    await click(page, ui.cast);
    await page.waitForTimeout(450);
  }
  if (ui.preAskClick) {
    await page.waitForSelector(ui.preAskClick, { timeout: 20000 });
    await click(page, ui.preAskClick);
    await page.waitForTimeout(250);
  }
  await page.waitForSelector(ui.ask, { timeout: 12000 });
  await page.waitForSelector(qbox, { timeout: 8000 });
  return { qbox: qbox, out: await page.evaluate(function (f) {
    var d = window.ReadingCore.def(f);
    return d.out || d.root;
  }, spec.feature) };
}
async function waitForAnswer(page, featureName, outSelector, expected) {
  try {
    await page.waitForFunction(function (o) {
      var current = window.ReadingCore.session(o.feature).current;
      return !!(current && current.answer && current.answer.indexOf(o.text) >= 0);
    }, { feature: featureName, text: expected }, { timeout: 15000 });
    await page.waitForSelector(outSelector + " .p-ai.done", { timeout: 5000 });
  } catch (error) {
    var detail = await page.evaluate(function (o) {
      var current = window.ReadingCore.session(o.feature).current;
      var root = document.querySelector(o.selector);
      return { question: current && current.question, answer: current && current.answer && current.answer.slice(0, 200),
        status: current && current.status,
        cards: Array.prototype.map.call(document.querySelectorAll(".p-ai"), function (card) {
          return { id: card.id, cls: card.className,
            parent: card.parentElement ? card.parentElement.id : "",
            text: (card.textContent || "").slice(0, 80) };
        }),
        html: root ? root.innerHTML.slice(-500) : "missing-root" };
    }, { feature: featureName, selector: outSelector });
    throw new Error("解读未完成：" + featureName + " " + JSON.stringify(detail));
  }
}
async function runFeature(page, featureName, spec, viewport, entries) {
  var ui = spec.ui;
  var q1 = "基线首问-" + featureName;
  var q2 = "基线换盘-" + featureName;
  replayCursor[featureName] = 0;
  activeFeature = featureName;

  await page.goto(BASE + "/" + ui.route, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(450);
  await captureState(page, featureName, viewport, "empty", entries);

  var board = await ensureBoard(page, { ui: ui, feature: featureName }, q1);
  await captureState(page, featureName, viewport, "board", entries);

  await page.fill(board.qbox, q1);
  await click(page, ui.ask);
  await waitForAnswer(page, featureName, board.out, "基线固定解读正文");
  await captureState(page, featureName, viewport, "answered", entries);

  var change = ui.boardChange || {};
  // fillBeforeCast 的功能在起局瞬间锁问题：换盘必须先填 q2 再点 cast，
  // 否则后端锁的还是 q1，前端再改输入框会被「问题已更改，请重新起局」拦下。
  var questionBeforeCast = !!change.newQuestion;
  if (questionBeforeCast) await page.fill(board.qbox, q2);
  if (ui.boardPreClick) { await click(page, ui.boardPreClick); await page.waitForTimeout(250); }
  if (change.set) await setValues(page, change.set);
  if (change.click) await click(page, change.click);
  if (change.cast) { await click(page, change.cast); await page.waitForTimeout(600); }
  if (change.cast && ui.preAskClick) { await click(page, ui.preAskClick); await page.waitForTimeout(300); }
  try { await page.waitForSelector(board.qbox, { timeout: 6000 }); } catch (e) { /* 下方 fill 会报错 */ }
  if (!questionBeforeCast) await page.fill(board.qbox, q2);
  await click(page, ui.ask);
  await waitForAnswer(page, featureName, board.out, "基线固定解读正文");
  await page.waitForTimeout(250);
  await captureState(page, featureName, viewport, "archived", entries);

  var follow = page.locator(board.out + " .ai-follow input").first();
  await follow.fill("基线追问-" + featureName);
  await follow.press("Enter");
  try {
    await page.waitForFunction(function (o) {
      var current = window.ReadingCore.session(o.feature).current;
      var root = document.querySelector(o.selector);
      return !!(current && current.followups.length >= 1 && root && root.querySelector(".pf-hist-fu"));
    }, { feature: featureName, selector: board.out }, { timeout: 15000 });
    await page.waitForTimeout(300);
  } catch (error) {
    var detail = await page.evaluate(function (o) {
      var root = document.querySelector(o.selector);
      var current = window.ReadingCore.session(o.feature).current;
      return { followups: current ? current.followups.length : -1,
        slotText: root && root.querySelector(".ai-follow-slot") ? root.querySelector(".ai-follow-slot").textContent.slice(0, 200) : "",
        html: root ? root.innerHTML.slice(-400) : "" };
    }, { feature: featureName, selector: board.out });
    throw new Error("追问未完成：" + featureName + " " + JSON.stringify(detail));
  }
  await captureState(page, featureName, viewport, "followup", entries);
}

(async function () {
  var server = null, browser = null;
  try {
    if (!["record", "capture", "verify"].includes(MODE)) throw new Error("VISUAL_MODE 非法：" + MODE);
    if (MODE !== "record") {
      if (!fs.existsSync(FIXTURE_FILE)) throw new Error("缺少 calc fixture，请先 VISUAL_MODE=record");
      fixtures = JSON.parse(fs.readFileSync(FIXTURE_FILE, "utf-8"));
    }
    if (!process.env.BASE_URL) {
      server = spawn(PROJ + "/.venv-dev/bin/python", ["-m", "uvicorn", "main:app",
        "--host", "127.0.0.1", "--port", String(PORT), "--app-dir", "server"], {
        cwd: PROJ, env: Object.assign({}, process.env, { PYTHONPATH: "server:.", CODEBUDDY_API_KEY: "sk-test" }),
        stdio: "ignore"
      });
      await waitHttp(BASE + "/", 20000);
    }
    browser = await chromium.launch({ args: ["--no-sandbox", "--disable-dev-shm-usage"] });
    var entries = {};
    console.log("=== portal 视觉基线：" + MODE + " ===");

    for (var vi = 0; vi < VIEWPORTS.length; vi++) {
      var viewport = VIEWPORTS[vi];
      var ctx = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height },
        locale: "zh-CN", timezoneId: "Asia/Shanghai", deviceScaleFactor: 1 });
      var page = await ctx.newPage();
      var jsErrors = [];
      page.on("pageerror", function (e) { jsErrors.push(String(e)); });
      await page.addInitScript(function (fixedNow) {
        var RealDate = Date;
        function FixedDate() {
          if (arguments.length) return new (Function.prototype.bind.apply(RealDate, [null].concat([].slice.call(arguments))))();
          return new RealDate(fixedNow);
        }
        var tick = 0;
        // new Date() 锁到固定日；Date.now() 单调递增，避免解读卡/追问段复用同一 id。
        FixedDate.now = function () { tick += 1; return fixedNow + tick; };
        FixedDate.parse = RealDate.parse;
        FixedDate.UTC = RealDate.UTC;
        FixedDate.prototype = RealDate.prototype;
        window.Date = FixedDate;
      }, FIXED_NOW);

      await page.route("**/api/*/calc*", async function (route) {
        var name = activeFeature;
        if (MODE === "record") {
          var response = await route.fetch();
          var data = await response.json();
          if (!fixtures.features[name]) fixtures.features[name] = [];
          fixtures.features[name].push(data);
          await route.fulfill({ response: response, json: data });
          return;
        }
        var list = fixtures.features[name] || [];
        var index = replayCursor[name] || 0;
        if (index >= list.length) throw new Error("fixture 耗尽：" + name + " #" + index);
        replayCursor[name] = index + 1;
        await route.fulfill({ status: 200, contentType: "application/json",
          body: JSON.stringify(list[index]) });
      });
      await page.route("**/api/horoscope*", function (route) {
        route.fulfill({ status: 200, contentType: "application/json",
          body: JSON.stringify({ ok: true, horoscope: {
            decadal: { palaceNames: Array(12).fill("基限宫"), index: 0, mutagen: [] },
            yearly: { palaceNames: Array(12).fill("基流宫"), index: 1, mutagen: [] }
          } }) });
      });
      var hid = 820000;
      await page.route("**/api/*/deduce*", function (route) {
        route.fulfill({ status: 200, contentType: "text/event-stream",
          body: sse("基线固定解读正文。", ++hid) });
      });
      await page.route("**/api/deduce*", function (route) {
        route.fulfill({ status: 200, contentType: "text/event-stream",
          body: sse("基线固定解读正文。", ++hid) });
      });
      await page.route("**/api/history/followup*", function (route) {
        route.fulfill({ status: 200, contentType: "text/event-stream",
          body: sse("基线固定追问答复。", ++hid) });
      });

      await page.goto(BASE + "/#/home", { waitUntil: "domcontentloaded" });
      var user = await register(page, "visual_");
      await login(page, user);
      await page.reload({ waitUntil: "domcontentloaded" });

      var features = Object.keys(CONTRACT.features);
      for (var fi = 0; fi < features.length; fi++) {
        var feature = features[fi];
        var spec = Object.assign({ feature: feature }, CONTRACT.features[feature]);
        await runFeature(page, feature, spec, viewport, entries);
      }
      check(jsErrors.length === 0, viewport.name + " 无前端 JS 异常", jsErrors.slice(0, 2).join(" | "));
      await ctx.close();
    }
    await browser.close();
    browser = null;

    if (MODE === "record") {
      fs.mkdirSync(ARTIFACTS, { recursive: true });
      fs.writeFileSync(FIXTURE_FILE, JSON.stringify(fixtures, null, 2));
      console.log("已录制 fixture：" + Object.keys(fixtures.features).map(function (f) {
        return f + "=" + fixtures.features[f].length;
      }).join(", "));
    } else if (MODE === "capture") {
      fs.writeFileSync(MANIFEST_FILE, JSON.stringify({
        version: 1,
        note: "截图哈希仅作提示；自动比对使用 fingerprint。fixture 保存在 tests/artifacts/portal-baseline/fixtures.json。",
        viewports: VIEWPORTS.map(function (v) { return v.name; }),
        features: Object.keys(CONTRACT.features),
        states: ["empty", "board", "answered", "archived", "followup"],
        entries: entries
      }));
      console.log("已写入清单：" + path.relative(PROJ, MANIFEST_FILE) + "，条目 " + Object.keys(entries).length);
    } else {
      var baseline = JSON.parse(fs.readFileSync(MANIFEST_FILE, "utf-8"));
      var keys = Object.keys(baseline.entries);
      check(keys.length === Object.keys(entries).length, "基线条目数一致",
        keys.length + " vs " + Object.keys(entries).length);
      var shown = 0;
      keys.forEach(function (key) {
        var expected = baseline.entries[key];
        var actual = entries[key];
        if (!actual) { check(false, key + " 缺失"); return; }
        var same = JSON.stringify(expected.fingerprint) === JSON.stringify(actual.fingerprint);
        if (!same && shown++ < 5) {
          console.log("  DIFF " + key + "\n    expected=" + JSON.stringify(expected.fingerprint).slice(0, 400) +
            "\n    actual=" + JSON.stringify(actual.fingerprint).slice(0, 400));
        }
        check(same, key + " 结构/样式指纹一致");
        if (expected.sha256 !== actual.sha256) imageDrift++;
      });
    }
  } catch (error) {
    check(false, "视觉基线执行异常", error.stack ? error.stack.split("\n").slice(0, 4).join(" | ") : String(error));
  } finally {
    if (browser) await browser.close();
    if (server) server.kill("SIGTERM");
  }
  console.log("\n=== 视觉基线 " + MODE + ": " + pass + " PASS / " + fail + " FAIL" +
    (imageDrift ? "，截图哈希漂移 " + imageDrift + "（提示）" : "") + " ===");
  process.exit(fail ? 1 : 0);
})();
