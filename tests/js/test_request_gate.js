/* 请求代次纯状态测试；不读取 DOM、不访问网络。 */
"use strict";
var pass = 0, fail = 0;
function check(value, name) {
  if (value) { pass++; console.log("  PASS " + name); }
  else { fail++; console.log("  FAIL " + name); }
}
var Gate;
try { Gate = require("../../web/request-gate.js"); }
catch (error) {
  console.log("  FAIL request-gate.js 可加载 — " + error.message);
  console.log("\n=== 请求代次单测: 0 PASS / 1 FAIL ===");
  process.exit(1);
}

var gate = new Gate();
gate.syncProfile({ id: 1, name: "A" });
var ownerA = { name: "stage-A" };
var first = gate.begin("day", ownerA);
var second = gate.begin("day", ownerA);
check(first.generation < second.generation, "同 scope 代次单调递增");
check(!gate.isCurrent(first), "同 scope 旧请求失效");
check(gate.isCurrent(second), "同 scope 最新请求可落地");

var other = gate.begin("day", { name: "stage-B" });
check(!gate.isCurrent(second), "新舞台使旧舞台请求失效");
check(gate.isCurrent(other), "新舞台请求有效");
check(!gate.isCurrent(second, ownerA), "旧 owner 不匹配");

gate.syncProfile({ id: 1, name: "A-renamed" });
var sameAccount = gate.begin("profile", ownerA);
check(gate.isCurrent(sameAccount), "同账号仅改名称不作废请求");
var epochBefore = sameAccount.epoch;
gate.syncProfile({ id: 2, name: "B" });
check(!gate.isCurrent(sameAccount), "A→B 账号代次使旧请求失效");
var accountB = gate.begin("profile", ownerA);
check(accountB.epoch > epochBefore, "换号推进账号 epoch");
check(gate.isCurrent(accountB), "新账号请求有效");

gate.syncProfile(null);
check(!gate.isCurrent(accountB), "退出登录使账号请求失效");
var anonymous = gate.begin("calc", ownerA);
gate.syncProfile({ id: 3, name: "C" });
check(!gate.isCurrent(anonymous), "匿名→登录使匿名请求失效");

var ownerC = { name: "stage-C" }, ownerD = { name: "stage-D" };
var ticketC = gate.begin("one", ownerC), ticketD = gate.begin("two", ownerD);
gate.invalidateOwner(ownerC);
check(!gate.isCurrent(ticketC), "主动失效指定 owner");
check(gate.isCurrent(ticketD), "失效一个 owner 不影响其他 owner");

console.log("\n=== 请求代次单测: " + pass + " PASS / " + fail + " FAIL ===");
process.exit(fail ? 1 : 0);
