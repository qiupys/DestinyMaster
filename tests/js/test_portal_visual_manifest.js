/* 视觉基线清单 schema 护栏（不依赖本地截图/fixture，可纳入默认矩阵）。 */
"use strict";
var fs = require("fs");
var path = require("path");
var CONTRACT = require("../contracts.json");

var MANIFEST = path.resolve(__dirname, "../frontend-baseline.json");
var VIEWPORTS = ["desktop", "mobile"];
var STATES = ["empty", "board", "answered", "archived", "followup"];
var pass = 0, fail = 0;
function check(cond, name, detail) {
  if (cond) { pass++; console.log("  PASS " + name); }
  else { fail++; console.log("  FAIL " + name + (detail === undefined ? "" : " — " + detail)); }
}

try {
  if (!fs.existsSync(MANIFEST)) throw new Error("缺少 tests/frontend-baseline.json，请先执行 VISUAL_MODE=capture");
  var data = JSON.parse(fs.readFileSync(MANIFEST, "utf-8"));
  var features = Object.keys(CONTRACT.features);
  check(data.version === 1, "清单版本为 1");
  check(JSON.stringify(data.viewports) === JSON.stringify(VIEWPORTS), "视口清单固定", JSON.stringify(data.viewports));
  check(JSON.stringify(data.features) === JSON.stringify(features), "功能清单与契约一致");
  check(JSON.stringify(data.states) === JSON.stringify(STATES), "状态清单固定");
  var expectedKeys = {};
  features.forEach(function (feature) {
    VIEWPORTS.forEach(function (viewport) {
      STATES.forEach(function (state) { expectedKeys[viewport + "|" + feature + "|" + state] = true; });
    });
  });
  var entries = data.entries || {};
  check(Object.keys(entries).length === Object.keys(expectedKeys).length,
    "条目数 = 12 功能 × 2 视口 × 5 状态", Object.keys(entries).length);
  var missing = Object.keys(expectedKeys).filter(function (key) { return !entries[key]; });
  check(missing.length === 0, "所有功能/视口/状态都有基线", missing.slice(0, 3).join(","));
  var badPath = Object.keys(entries).filter(function (key) {
    var name = entries[key].screenshot || "";
    return path.isAbsolute(name) || name.indexOf("..") >= 0 || !/\.png$/.test(name);
  });
  check(badPath.length === 0, "截图路径均为仓库内相对 PNG", badPath.slice(0, 3).join(","));
  var badHash = Object.keys(entries).filter(function (key) {
    return !/^[0-9a-f]{64}$/.test(entries[key].sha256 || "");
  });
  check(badHash.length === 0, "截图哈希格式合法", badHash.slice(0, 3).join(","));
  var badFingerprint = Object.keys(entries).filter(function (key) {
    var fp = entries[key].fingerprint || {};
    return !fp.counts || !Array.isArray(fp.nodes) || typeof fp.text !== "string";
  });
  check(badFingerprint.length === 0, "结构/样式指纹完整", badFingerprint.slice(0, 3).join(","));
} catch (error) {
  check(false, "清单读取异常", String(error));
}
console.log("\n=== 视觉基线清单: " + pass + " PASS / " + fail + " FAIL ===");
process.exit(fail ? 1 : 0);
