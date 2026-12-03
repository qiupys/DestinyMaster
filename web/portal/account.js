/* 账号与登录门禁：档案状态唯一所有者；页面/个人中心通过具名回调适配。 */
(function () {
  "use strict";
  var Portal = window.Portal;
  if (!Portal || !Portal.core || !Portal.state || !Portal.gate || !Portal.ui ||
      !Portal.stage || !Portal.storage || !Portal.reading || !Portal.snapshot ||
      !Portal.forms || !Portal.hooks || !Portal.api) {
    throw new Error("portal 基础模块未加载完整：account.js 无法初始化");
  }
  if (Portal.account) throw new Error("portal/account.js 重复加载");
  var Core = Portal.core, S = Portal.state, requestGate = Portal.gate;
  var $ = Portal.ui.$, $$ = Portal.ui.$$, esc = Portal.ui.esc;
  var warn = Portal.ui.warn, toast = Portal.ui.toast;
  var stageEl = Portal.stage.el, dropStages = Portal.stage.drop;
  var clearAllSnaps = Portal.snapshot.clearAll;
  var PROFILE_REQUEST_OWNER = Portal.api.profileOwner;
  var profileRequest = Portal.api.profileRequest;
  var birthFieldsHTML = Portal.forms.birthFieldsHTML, birthFieldsBind = Portal.forms.birthFieldsBind;
  var birthCollect = Portal.forms.birthCollect;
  var placeFieldsHTML = Portal.forms.placeFieldsHTML, placeFieldsBind = Portal.forms.placeFieldsBind;
  var placeCollect = Portal.forms.placeCollect;
  var segBind = Portal.forms.segBind, segVal = Portal.forms.segVal;

  function authParam() {
    return S.profile ? "&profile_id=" + S.profile.id + "&token=" + encodeURIComponent(S.profile.token) : "";
  }
  /* AI 功能登录门禁：各功能的门文案 */
  var AI_GATES = {
    bazi:   { title: "AI 八字问答", desc: "基于您的八字，可就具体问题继续提问，答复仅供参考。" },
    meihua: { title: "AI 梅花解卦", desc: "基于本次卦象，可就所问之事继续提问，答复仅供参考。" },
    tarot:  { title: "AI 塔罗解读", desc: "基于本次牌阵，可就所问之事继续提问，答复仅供参考。" },
    huangli:{ title: "AI 黄历答疑", desc: "基于当日历注，可就择日事项继续提问，答复仅供参考。" },
    huangli_pair: { title: "AI 双人择日", desc: "基于当日历注与双方四柱，可就共同事项继续提问，答复仅供参考。" },
    ziwei:  { title: "AI 紫微推演", desc: "基于本次命盘，可就格局与运限继续提问，答复仅供参考。" },
    astrology: { title: "AI 占星解读", desc: "基于本次本命盘的行星落座、宫位与相位，可就性格与运势继续提问，答复仅供参考。" },
    bazi_marriage: { title: "AI 八字合婚", desc: "基于双方已排定的四柱与跨盘关系，可就相处模式继续提问，答复仅供参考。" },
    ziwei_marriage: { title: "AI 紫微合婚", desc: "基于双方已排定的命盘与四化交叉，可就关系结构继续提问，答复仅供参考。" },
    astrology_marriage: { title: "AI 占星合盘", desc: "基于双方已排定的本命盘、落宫与相位，可就关系动力学继续提问，答复仅供参考。" },
    liuyao: { title: "AI 六爻解卦", desc: "基于本次卦盘的纳甲、六亲、世应与动变，可就所问之事继续提问，答复仅供参考。" },
    qimen:  { title: "AI 奇门解盘", desc: "基于本次九宫盘的干星门神与格局，可就所问之事继续提问，答复仅供参考。" }
  };
  /* 未登录时的门禁块：模糊的假提问框 + 锁 + 标题说明 + 登录按钮（对齐参考图） */
  function aiGateBlock(feature) {
    var cfg = AI_GATES[feature] || AI_GATES.bazi;
    return '<div class="ai-gate">' +
      '<div class="ag-fake" aria-hidden="true">' +
        '<div class="ag-fake-chip"></div><div class="ag-fake-chip ag-fake-short"></div>' +
        '<div class="ag-fake-row"><span></span><b></b></div></div>' +
      '<div class="ag-front">' +
        '<svg class="ag-lock" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="10" width="14" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>' +
        '<div class="ag-title">' + esc(cfg.title) + '</div>' +
        '<p class="ag-desc">' + esc(cfg.desc) + '</p>' +
        '<button type="button" class="ag-btn">立即登录 / 注册</button>' +
      '</div></div>';
  }
  function bindAIGate(root) {
    var b = root && $(".ag-btn", root);
    if (b) b.onclick = openAuth;
  }
  /* 统一门禁守卫：未登录则拦下 AI 解读/追问并弹出登录框。返回 true 表示已拦截。 */
  function requireLogin() {
    if (S.profile) return false;
    toast("请先登录或使用 AI 解读与追问");
    openAuth();
    return true;
  }
  /* 在每个功能舞台渲染后调用：未登录时在表单与结果之间插入门禁卡，
     并给舞台加 stage-locked（CSS 隐藏真正的 AI 提问框/按钮），登录后自动移除。 */
  function applyGate(feature) {
    var st = stageEl();
    st.classList.toggle("stage-locked", !S.profile);
    var old = $(".ai-gate-host", st);
    if (old) old.remove();
    if (S.profile) return;
    var host = document.createElement("div");
    host.className = "ai-gate-host";
    host.innerHTML = aiGateBlock(feature);
    // 门禁卡放在确定性结果（卦象/牌面/历注/命盘）之后、「关于」说明之前，
    // 即与登录后 AI 提问框出现的位置一致（结果卡下方），宽度也与结果卡对齐。
    var about = $(".about-details", st);
    if (about) st.insertBefore(host, about);
    else st.appendChild(host);
    bindAIGate(host);
  }
  /* 档案出生信息变更后：清掉全部命盘缓存（否则旧盘仍被复用），并刷新档案副本 */
  function profileBirthChanged() {
    Portal.storage.clearCharts();
    if (S.zw) { S.zw.chart = null; S.zw.id = null; S.zw.key = null; S.zw.horo = null; }
    if (S.profile) {
      S.profileBirth = null;
      S.profileBirthLoading = false;
      loadProfileBirth();
    }
  }
  /* 销毁所有功能舞台缓存（提问/解读/追问/门禁 DOM）。登录或退出都必须调用：
     否则其它功能里"未登录态"缓存的舞台（带门禁）在登录后切回去仍是门禁。 */
  /* 退出登录时清空本账号全部前端缓存：各功能舞台上的提问/解读/追问、命盘、
     紫微 session 缓存、个人中心的历史与出生信息。避免退出后仍能翻到上一个人的对话。 */
  function clearUserData() {
    clearAllSnaps();
    dropStages();
    Core.clearAll();                    // v116：解读对象仓库随用户数据一起清空
    Portal.stage.clearAllOutCache();    // v121：重绘保护缓存按用户隔离，退出即清
    S.profileBirth = null;
    S.profileBirthLoading = false;
    S.zw = null; S.zwFromProfile = false;
    var modal = $("#p-modal"); if (modal) modal.classList.add("hidden");
    // 三个命盘缓存全清，清理点不知功能键名。
    Portal.storage.clearCharts();
    if (typeof Portal.hooks.resetProfileView === "function") Portal.hooks.resetProfileView();
  }
  /* 加载登录档案的出生资料到 S.profileBirth：命盘类 Person 快照（对话导入用户信息）的
     唯一来源。登录态可能来自 localStorage 恢复（未经 setProfile），故初始化与登录后都要拉。
     只加载一次，档案变更走 profileBirthChanged() 刷新。 */
  function loadProfileBirth() {
    if (!S.profile || S.profileBirth || S.profileBirthLoading) return Promise.resolve(null);
    var ticket = requestGate.begin("profile:birth", PROFILE_REQUEST_OWNER);
    S.profileBirthLoading = ticket;
    return profileRequest(PROFILE_REQUEST_OWNER, "profile:birth", ticket)
      .then(function (d) {
        if (!d) return null;                     // 账号变化或更新的档案请求已接管
        S.profileBirthLoading = false;
        if (d.ok && d.profile) S.profileBirth = d.profile.birth || null;
        return S.profileBirth;
      })
      .catch(function (e) {
        // 新账号已重置 loading，旧请求网络失败不许再写回。
        if (requestGate.isCurrent(ticket)) S.profileBirthLoading = false;
        warn("加载档案出生资料失败", e); return null;
      });
  }
  function setProfile(p, options) {
    options = options || {};
    var next = p && p.id != null && p.token ? { id: p.id, token: p.token, name: p.name || "" } : null;
    var accountChanged = requestGate.syncProfile(next);
    S.profile = next;
    if (!options.fromStorage) {
      try { next ? localStorage.setItem("zw-profile", JSON.stringify(next)) : localStorage.removeItem("zw-profile"); }
      catch (e) { warn("保存登录态失败", e); }
    }
    if (accountChanged) {
      clearUserData();
      if (next) loadProfileBirth();               // B 的请求会淘汰 A 的一切迟到响应
    }
    renderUser();
    // 同账号仅改名字保留对话；登录/退出/换号才重建舞台。
    if (accountChanged) Portal.hooks.rerenderCurrentPage();
  }
  function renderUser() {
    var el = $("#p-user");
    el.innerHTML = S.profile
      ? esc(S.profile.name) + ' <a id="p-logout">退出</a>'
      : '<a id="p-login-link">登录</a>';
    var lo = $("#p-logout");
    if (lo) lo.onclick = function () { setProfile(null); toast("已退出"); };
    var li = $("#p-login-link");
    if (li) li.onclick = openAuth;
    // 底部同一个按钮：未登录=登录/注册；已登录=个人中心，就地切换，不留冗余占位
    var ab = $("#p-auth-btn");
    var lab = $("#p-auth-label");
    if (ab) {
      if (S.profile) {
        if (lab) lab.textContent = "个人中心 · " + S.profile.name;
        ab.classList.add("is-profile");
        ab.onclick = function () { location.hash = "profile"; };
      } else {
        if (lab) lab.textContent = "登录 / 注册";
        ab.classList.remove("is-profile");
        ab.onclick = openAuth;
      }
    }
  }

  /* ---------------- 登录弹层 ---------------- */
  function openAuth() {
    var box = $("#p-auth-content");
    box.innerHTML =
      '<div class="p-auth-head"><h2>欢迎使用 Destiny Master</h2><p>登录或注册账号以使用完整功能</p></div>' +
      '<div class="p-auth-tabs"><button class="on" data-t="login">登录</button><button data-t="reg">注册档案</button></div>' +
      '<div id="p-auth-form"></div>';
    function showForm(t) {
      $$(".p-auth-tabs button", box).forEach(function (b) { b.classList.toggle("on", b.dataset.t === t); });
      // 注册表单字段多（出生日期/出生地/性别），弹窗加宽缓解拥挤；登录保持紧凑。
      var modalBox = $("#p-modal .p-modal-box");
      if (modalBox) modalBox.classList.toggle("is-reg", t === "reg");
      var f = $("#p-auth-form", box);
      if (t === "login") {
        f.innerHTML =
          '<div class="p-frow"><label class="p-flabel">用户名</label><input class="p-input" id="au-name" autocomplete="off" /></div>' +
          '<div class="p-frow" style="margin-top:12px"><label class="p-flabel">密码</label><input class="p-input" id="au-pass" type="password" /></div>' +
          '<div class="p-err" id="au-err"></div>' +
          '<button class="auth-submit" id="au-submit">登录 / 注册</button>' +
          '<p class="p-note" style="text-align:center">登录后可保存出生档案、历史提问，获得跨功能的个性化解读。</p>';
      } else {
        f.innerHTML =
          '<div class="p-frow"><label class="p-flabel">用户名（2~24 位字母数字下划线）</label><input class="p-input" id="au-name" maxlength="24" /></div>' +
          '<div class="p-inline" style="margin-top:12px">' +
            '<div class="p-frow"><label class="p-flabel">密码（≥6位）</label><input class="p-input" id="au-pass" type="password" /></div>' +
            '<div class="p-frow"><label class="p-flabel">确认密码</label><input class="p-input" id="au-pass2" type="password" /></div>' +
          '</div>' +
          '<div class="p-frow" style="margin-top:16px">' + birthFieldsHTML("au", { title: "出生信息", noBazi: true, compact: true }) + '</div>' +
          '<div class="p-frow" style="margin-top:12px"><label class="p-flabel">性别</label><div class="p-seg" id="au-gender"><button class="on" data-v="男">男</button><button data-v="女">女</button></div></div>' +
          // 注册出生地与八字/占星共用同一套三级联动控件；必填，仅入档不校正排盘。
          placeFieldsHTML("au", { hint: "出生地用于统一档案资料；列表未含的城市可选邻近城市。" }) +
          '<div class="p-err" id="au-err"></div>' +
          '<button class="auth-submit" id="au-submit">注册并登录</button>';
        birthFieldsBind("au");
        placeFieldsBind("au", {});
        segBind($("#au-gender", f));
      }
      $("#au-submit", f).onclick = function () { submitAuth(t); };
    }
    $$(".p-auth-tabs button", box).forEach(function (b) { b.onclick = function () { showForm(b.dataset.t); }; });
    showForm("login");
    if (typeof Portal.hooks.closeNavigation !== "function") throw new Error("关闭导航适配器未注册");
    Portal.hooks.closeNavigation();   // 移动端与旧行为一致：打开登录前收起抽屉
    $("#p-modal").classList.remove("hidden");
  }
  function doAuth(url, body, okMsg, err) {
    fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (!d.ok) { err.textContent = d.error || "操作失败"; return; }
        setProfile({ id: d.profile_id, token: d.token, name: d.name });
        $("#p-modal").classList.add("hidden");
        toast(okMsg);
        // 登录后保持旧行为：无论原路由如何，都刷新当前页面与资料。
        Portal.hooks.rerenderCurrentPage();
      })
      .catch(function (e) { err.textContent = "网络错误：" + e.message; });
  }
  function submitAuth(t) {
    var name = $("#au-name").value.trim(), pass = $("#au-pass").value;
    var err = $("#au-err"); err.textContent = "";
    if (t === "login") {
      doAuth("/api/profile/login", { name: name, password: pass }, "登录成功", err);
      return;
    }
    if (pass !== $("#au-pass2").value) { err.textContent = "两次密码不一致"; return; }
    var gender = segVal($("#au-gender"));
    // 注册出生地与八字/占星统一为三级联动：必填，仅入档，不做真太阳时校正。
    var pl = placeCollect("au");
    if (!pl.city || pl.lat == null || pl.lon == null) { err.textContent = "请选择出生地点"; return; }
    function withPlace(birth) {
      birth.country = pl.country; birth.province = pl.province; birth.city = pl.city;
      birth.place = pl.place; birth.lat = pl.lat; birth.lon = pl.lon; birth.tz = pl.tz;
      return birth;
    }
    var bc = birthCollect("au");
    if (bc.mode === "bazi") {
      // 八字方式：先由四柱反查出生公历日期，再建立档案
      fetch("/api/bazi/pillars_to_date?pillar_year=" + encodeURIComponent(bc.pillar_year) +
        "&pillar_month=" + encodeURIComponent(bc.pillar_month) +
        "&pillar_day=" + encodeURIComponent(bc.pillar_day) +
        "&pillar_time=" + encodeURIComponent(bc.pillar_time))
        .then(function (r) { return r.json(); })
        .then(function (d) {
          if (!d.ok) { err.textContent = d.error || "无法由该八字推算出生日期"; return; }
          doAuth("/api/profile/register", { name: name, password: pass,
            birth: withPlace({ calendar: "solar", year: d.year, month: d.month, day: d.day,
              hour: d.hour, minute: 0, know_time: true, gender: gender }) }, "档案已建立", err);
        })
        .catch(function (e) { err.textContent = "网络错误：" + e.message; });
      return;
    }
    if (!bc.year || !bc.month || !bc.day) { err.textContent = "请选择出生日期"; return; }
    doAuth("/api/profile/register", { name: name, password: pass,
      birth: withPlace({ calendar: bc.calendar, year: bc.year, month: bc.month, day: bc.day,
        hour: bc.hour, minute: bc.minute, know_time: bc.know_time, gender: gender }) }, "档案已建立", err);
  }

  function restoreLocal() {
  try {
    var raw = localStorage.getItem("zw-profile");
    if (raw) S.profile = JSON.parse(raw);
    else {
      // 未登录启动：统一经 snapshot 清理，不复制第二份前缀扫描规则。
      Portal.snapshot.clearAll();
    }
  } catch (e) { warn("读取本地登录态失败", e); }
  if (!S.profile || S.profile.id == null || !S.profile.token) S.profile = null;
  requestGate.syncProfile(S.profile);   // 初始化代次；本次启动新建的内存不应被清空

  }

  function profileAuth() {
    return "profile_id=" + S.profile.id + "&token=" + encodeURIComponent(S.profile.token);
  }
  Portal.account = {
    authParam: authParam, requireLogin: requireLogin, applyGate: applyGate,
    profileBirthChanged: profileBirthChanged, clearUserData: clearUserData,
    loadProfileBirth: loadProfileBirth, setProfile: setProfile, renderUser: renderUser,
    openAuth: openAuth, doAuth: doAuth, submitAuth: submitAuth, profileAuth: profileAuth,
    restoreLocal: restoreLocal
  };
  Portal.hooks.requireLogin = requireLogin;
  Portal.hooks.profileAuth = profileAuth;
  Portal.forms.configure({ onPartner: function (raw) {
    Portal.reading.setPartner(new Portal.core.Person(raw));
  } });
  $("#p-modal-x").onclick = function () { $("#p-modal").classList.add("hidden"); };
  $("#p-modal").addEventListener("click", function (e) { if (e.target === this) this.classList.add("hidden"); });
  window.addEventListener("storage", function (e) {
    if (e.key !== "zw-profile") return;
    var p = null;
    try { p = e.newValue ? JSON.parse(e.newValue) : null; } catch (err) { warn("跨标签页登录态解析失败，忽略本次同步", err); }
    if (JSON.stringify(p) === JSON.stringify(S.profile)) return;
    // 与登录、退出走同一个入口：比较账号 id，A→B 也必须清空 A 的会话与弹层。
    setProfile(p, { fromStorage: true });
  });

})();
