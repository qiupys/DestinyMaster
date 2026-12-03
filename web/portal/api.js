/* 登录档案请求：账号、owner、scope 与 ticket 的落地门闩唯一实现。 */
(function () {
  "use strict";
  var Portal = window.Portal;
  if (!Portal || !Portal.state || !Portal.gate) {
    throw new Error("portal 基础模块未加载完整：api.js 无法初始化");
  }
  if (Portal.api) throw new Error("portal/api.js 重复加载");
  var S = Portal.state, requestGate = Portal.gate;
  var PROFILE_REQUEST_OWNER = {};

  function profileRequest(owner, scope, ticket) {
    if (!S.profile) return Promise.resolve(null);
    var profileId = S.profile.id, token = S.profile.token;
    ticket = ticket || requestGate.begin(scope || "profile", owner || PROFILE_REQUEST_OWNER);
    return fetch("/api/profile/get?id=" + encodeURIComponent(profileId) + "&token=" + encodeURIComponent(token))
      .then(function (r) { return r.json(); })
      .then(function (d) { return requestGate.isCurrent(ticket) ? d : null; });
  }
  Portal.api = { profileRequest: profileRequest, profileOwner: PROFILE_REQUEST_OWNER };
})();
