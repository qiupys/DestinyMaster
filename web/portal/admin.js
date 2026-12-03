/* 管理员弹层鉴权和数据视图；口令仍只存本闭包内存。 */
(function () {
  "use strict";
  var Portal = window.Portal;
  if (!Portal || !Portal.ui) throw new Error("portal 基础模块未加载完整：admin.js 依赖 base UI");
  if (Portal.admin) throw new Error("portal/admin.js 重复注册");
  var $ = Portal.ui.$, $$ = Portal.ui.$$, esc = Portal.ui.esc, toast = Portal.ui.toast;

  /* ================= 管理员（口令存内存，不落盘；只看用户名与运行日志，不看任何对话内容） ================= */
  var adminKey = "", adminTab = "users";
  function adminHeaders() { return { "x-admin-key": adminKey }; }
  function openAdmin() {
    var modal = $("#p-admin-modal"), box = $("#p-admin-content");
    modal.classList.remove("hidden");
    if (adminKey) { adminPanel(); return; }
    box.innerHTML = '<div class="ad-login"><h3>管理员登录</h3>' +
      '<p class="p-note pf-hint">管理入口仅用于账号管理与运行日志，不提供任何用户对话内容的查看。</p>' +
      '<div class="tf-field"><label>管理员口令</label><input class="ti" type="password" id="admin-key-in" placeholder="输入管理员口令" /></div>' +
      '<button class="tool-submit" type="button" id="admin-login-btn" style="width:100%;margin-top:12px">进入管理台</button></div>';
    $("#admin-login-btn").onclick = function () {
      var k = (($("#admin-key-in") || {}).value || "").trim();
      if (!k) { toast("请输入管理员口令"); return; }
      fetch("/api/admin/list", { headers: { "x-admin-key": k } })
        .then(function (r) { if (!r.ok) throw new Error("口令不正确"); return r.json(); })
        .then(function (d) {
          if (!d.ok) throw new Error("口令不正确");
          adminKey = k; adminPanel();
        }).catch(function (e) { toast(e.message || "验证失败"); });
    };
    var ki = $("#admin-key-in");
    if (ki) ki.onkeydown = function (e) { if (e.key === "Enter") { e.preventDefault(); $("#admin-login-btn").click(); } };
  }
  function adminPanel() {
    var box = $("#p-admin-content");
    box.innerHTML = '<div class="ad-head"><h3>管理台</h3>' +
      '<div class="ad-tabs">' +
        '<button class="ad-tab' + (adminTab === "users" ? " on" : "") + '" data-tab="users">用户管理</button>' +
        '<button class="ad-tab' + (adminTab === "logs" ? " on" : "") + '" data-tab="logs">运行日志</button>' +
      '</div><button class="ad-logout" id="admin-logout">退出</button></div>' +
      '<div id="admin-pane"><p class="p-note">加载中…</p></div>';
    $$(".ad-tab", box).forEach(function (b) {
      b.onclick = function () { adminTab = b.dataset.tab; adminPanel(); };
    });
    $("#admin-logout").onclick = function () { adminKey = ""; openAdmin(); };
    if (adminTab === "users") adminLoadUsers(); else adminLoadLogs();
  }
  function adminLoadUsers() {
    var pane = $("#admin-pane");
    fetch("/api/admin/list", { headers: adminHeaders() })
      .then(function (r) { return r.json(); }).then(function (d) {
        if (!d.ok) { pane.innerHTML = '<p class="p-note">加载失败</p>'; return; }
        var rows = (d.users || []).map(function (u) {
          return '<div class="ad-user"><div class="ad-user-info"><b>' + esc(u.name) + '</b>' +
            '<span>注册于 ' + esc(u.created) + '</span></div>' +
            '<button class="ad-del" data-name="' + esc(u.name) + '">删除</button></div>';
        }).join("") || '<p class="p-note">暂无用户</p>';
        pane.innerHTML = '<p class="p-note pf-hint">共 ' + (d.users || []).length + ' 位用户；仅显示用户名与注册时间，不含任何对话或出生信息。</p>' +
          '<div class="ad-users">' + rows + '</div>';
        $$(".ad-del", pane).forEach(function (b) {
          b.onclick = function () {
            if (!b.classList.contains("arm")) {
              b.classList.add("arm"); b.textContent = "确认删除?";
              setTimeout(function () { b.classList.remove("arm"); b.textContent = "删除"; }, 4000);
              return;
            }
            fetch("/api/admin/delete", {
              method: "POST",
              headers: { "Content-Type": "application/json", "x-admin-key": adminKey },
              body: JSON.stringify({ name: b.dataset.name })
            }).then(function (r) { return r.json(); }).then(function (d) {
              if (!d.ok) { toast(d.error || "删除失败"); return; }
              adminLoadUsers(); toast("已删除用户");
            }).catch(function () { toast("删除失败"); });
          };
        });
      }).catch(function () { pane.innerHTML = '<p class="p-note">加载失败</p>'; });
  }
  function adminLoadLogs() {
    var pane = $("#admin-pane");
    fetch("/api/admin/logs?limit=200", { headers: adminHeaders() })
      .then(function (r) { return r.json(); }).then(function (d) {
        if (!d.ok) { pane.innerHTML = '<p class="p-note">加载失败</p>'; return; }
        var rows = (d.items || []).map(function (x) {
          var cls = x.status >= 500 ? "err" : (x.status >= 400 ? "warn" : "");
          return '<div class="ad-log ' + cls + '"><span class="ad-log-ts">' + esc(x.ts) + '</span>' +
            '<span class="ad-log-m">' + esc(x.method) + '</span>' +
            '<span class="ad-log-p">' + esc(x.path) + '</span>' +
            '<span class="ad-log-s">' + esc(x.status) + '</span>' +
            '<span class="ad-log-t">' + x.ms + 'ms</span></div>';
        }).join("") || '<p class="p-note">暂无日志</p>';
        pane.innerHTML = '<p class="p-note pf-hint">仅记录访问方法与脱敏路径，已过滤问题、密码、出生信息等全部对话相关内容。</p>' +
          '<div class="ad-logs">' + rows + '</div>';
      }).catch(function () { pane.innerHTML = '<p class="p-note">加载失败</p>'; });
  }
  $("#p-admin-link").onclick = openAdmin;
  $("#p-admin-x").onclick = function () { $("#p-admin-modal").classList.add("hidden"); };
  $("#p-admin-modal").addEventListener("click", function (e) { if (e.target === this) this.classList.add("hidden"); });

  Portal.admin = { open: openAdmin };
})();
