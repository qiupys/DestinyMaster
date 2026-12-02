/* 请求代次门闩：异步响应只有在账号、请求域和发起者都仍是当前身份时才允许落地。
   纯状态模块，不保存盘面/阅读内容，不访问 DOM 或网络；供 portal.js 与 Node 单测共用。 */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.RequestGate = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function profileIdOf(profile) {
    return profile && profile.id != null && profile.id !== "" ? String(profile.id) : "";
  }

  function RequestGate() {
    this.profileId = "";
    this.epoch = 1;
    this.sequence = 0;
    this.latest = Object.create(null);
    this._ownerScopes = typeof WeakMap === "function" ? new WeakMap() : null;
  }

  /* 账号身份只认 id；同账号改名不改 epoch，也不能让旧账号 ticket 复活。 */
  RequestGate.prototype.syncProfile = function (profile) {
    var next = profileIdOf(profile);
    if (next === this.profileId) return false;
    this.profileId = next;
    this.epoch += 1;
    this.latest = Object.create(null);
    if (this._ownerScopes) this._ownerScopes = new WeakMap();
    return true;
  };

  RequestGate.prototype.begin = function (scope, owner) {
    if (!scope) throw new Error("RequestGate.begin 需要 scope");
    var ticket = Object.freeze({
      scope: String(scope),
      owner: owner || null,
      generation: ++this.sequence,
      epoch: this.epoch
    });
    this.latest[ticket.scope] = ticket;
    if (this._ownerScopes && owner && typeof owner === "object") {
      var scopes = this._ownerScopes.get(owner) || Object.create(null);
      scopes[ticket.scope] = true;
      this._ownerScopes.set(owner, scopes);
    }
    return ticket;
  };

  RequestGate.prototype.isCurrent = function (ticket) {
    if (!ticket || ticket.epoch !== this.epoch) return false;
    var latest = this.latest[ticket.scope];
    return !!latest && latest === ticket;
  };

  RequestGate.prototype.invalidateScope = function (scope, owner) {
    var current = this.latest[scope];
    if (!current) return;
    if (owner !== undefined && current.owner !== owner) return;
    delete this.latest[scope];
    // 只作废该 scope；epoch 仍专属于账号，不能把其他功能的正常流一并杀掉。
  };

  RequestGate.prototype.invalidateOwner = function (owner) {
    if (!owner || typeof owner !== "object") return;
    var scopes = this._ownerScopes && this._ownerScopes.get(owner);
    if (!scopes) return;
    Object.keys(scopes).forEach(function (scope) {
      if (this.latest[scope] && this.latest[scope].owner === owner) delete this.latest[scope];
    }, this);
    this._ownerScopes.delete(owner);
  };

  return RequestGate;
});
