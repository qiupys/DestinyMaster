/* 唯一 Markdown 显示边界：marked 解析 + 真实 DOM 白名单消毒，供 UMD/浏览器加载。 */
(function (root, factory) {
  "use strict";
  if (typeof module === "object" && module.exports) module.exports = factory(root);
  else root.SafeMarkdown = factory(root);
}(typeof window !== "undefined" ? window : globalThis, function (globalRoot) {
  "use strict";

  var ALLOWED = {
    p: true, br: true, strong: true, b: true, em: true, i: true, del: true,
    code: true, pre: true, blockquote: true, ul: true, ol: true, li: true,
    h1: true, h2: true, h3: true, h4: true, h5: true, h6: true,
    table: true, thead: true, tbody: true, tfoot: true, tr: true, th: true,
    td: true, hr: true, a: true
  };
  // 有脚本/网络拉取/行为能力的标签，不走“保留子文本”的降级。
  var DROP = {
    script: true, style: true, iframe: true, object: true, embed: true,
    template: true, noscript: true, svg: true, math: true, img: true,
    form: true, input: true, button: true, textarea: true, select: true,
    link: true, meta: true, base: true, audio: true, video: true, source: true
  };
  var SAFE_PROTOCOLS = { "http:": true, "https:": true, "mailto:": true };

  function escapeHTML(text) {
    return String(text == null ? "" : text).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function fallback(text) {
    return escapeHTML(text).replace(/\r?\n/g, "<br>");
  }

  function allowedLink(value) {
    if (!value || /[\u0000-\u0020]/.test(value)) return false;
    try {
      var base = globalRoot.document && globalRoot.document.baseURI || "https://example.invalid/";
      var url = new URL(value, base);
      return !!SAFE_PROTOCOLS[url.protocol];
    } catch (_) { return false; }
  }

  function sanitize(html) {
    var doc = globalRoot.document;
    if (!doc || !doc.createElement) return fallback(html);
    var template = doc.createElement("template");
    template.innerHTML = String(html == null ? "" : html);
    var nodes = Array.prototype.slice.call(template.content.querySelectorAll("*"));
    nodes.forEach(function (node) {
      // 前一次节点删除可能已把后代一并移除，不访问悬空节点属性。
      if (!node.parentNode) return;
      var tag = node.tagName.toLowerCase();
      if (DROP[tag]) { node.remove(); return; }
      if (!ALLOWED[tag]) {
        // 非白名单但没有副作用的容器保留纯文本，而非其可能的脚本子树。
        var text = node.textContent || "";
        node.replaceWith(doc.createTextNode(text));
        return;
      }
      Array.prototype.slice.call(node.attributes).forEach(function (attr) {
        var name = attr.name.toLowerCase();
        var keep = (tag === "a" && (name === "href" || name === "title")) ||
          ((tag === "td" || tag === "th") && (name === "colspan" || name === "rowspan")) ||
          (tag === "ol" && name === "start") || (tag === "code" && name === "class");
        if (!keep || /^on/i.test(name)) node.removeAttribute(attr.name);
        else if (name === "class" && !/^language-[\w-]+$/.test(attr.value)) node.removeAttribute(attr.name);
        else if ((name === "colspan" || name === "rowspan" || name === "start") &&
          !/^\d{1,3}$/.test(attr.value)) node.removeAttribute(attr.name);
      });
      if (tag === "a") {
        var href = node.getAttribute("href");
        if (href && !allowedLink(href)) node.removeAttribute("href");
        node.setAttribute("rel", "noopener noreferrer");
        node.setAttribute("target", "_blank");
      }
    });
    return template.innerHTML;
  }

  function render(text) {
    var raw = String(text == null ? "" : text);
    try {
      if (globalRoot.marked && typeof globalRoot.marked.parse === "function") {
        return sanitize(globalRoot.marked.parse(raw));
      }
    } catch (_) {
      // 解析器/异常 HTML 不得阻止正文显示；降级为明确转义的纯文本。
    }
    return fallback(raw);
  }

  return { render: render, escapeHTML: escapeHTML };
}));
