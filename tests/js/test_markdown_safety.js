/*
 * Markdown 安全渲染浏览器回归：不启动服务，只加载真实 marked 与 SafeMarkdown。
 * 需要 NODE_PATH 指向 Playwright 依赖目录。
 */
"use strict";
var path = require("path");
var { chromium } = require("playwright");

var PROJ = path.resolve(__dirname, "../..");
var pass = 0, fail = 0;
function check(cond, name, detail) {
  if (cond) { pass++; console.log("  PASS " + name); }
  else { fail++; console.log("  FAIL " + name + (detail === undefined ? "" : " — " + detail)); }
}

(async function () {
  var browser;
  try {
    browser = await chromium.launch({ args: ["--no-sandbox", "--disable-dev-shm-usage"] });
    var page = await browser.newPage();
    var errors = [];
    page.on("pageerror", function (e) { errors.push(String(e)); });
    await page.setContent("<!doctype html><html><body><div id='out'></div></body></html>");
    try {
      await page.addScriptTag({ path: path.join(PROJ, "web/vendor/marked.min.js") });
      await page.addScriptTag({ path: path.join(PROJ, "web/markdown.js") });
    } catch (error) {
      check(false, "M0 加载 marked 与 markdown.js", String(error && error.message || error));
      throw error;
    }

    var unsafe = [
      '<h2>结论</h2><p><strong>稳健</strong>，<em>先观察</em>。</p>',
      '<table><thead><tr><th>年份</th><th>主题</th></tr></thead>',
      '<tbody><tr><td>2027</td><td>事业</td></tr></tbody></table>',
      '<script>window.__xss = "script"</script>',
      '<img src="x" onerror="window.__xss = \'img\'">',
      '<a href="javascript:window.__xss=\'href\'" onclick="window.__xss=\'click\'">危险链接</a>',
      '<iframe srcdoc="<script>window.__xss=\'iframe\'</script>"></iframe>',
      '<svg onload="window.__xss=\'svg\'"><circle /></svg>',
      '<p style="background:url(javascript:alert(1))" onmouseover="window.__xss=\'style\'">样式</p>'
    ].join("");
    var result = await page.evaluate(function (raw) {
      var host = document.getElementById("out");
      host.innerHTML = window.SafeMarkdown.render(raw);
      return {
        html: host.innerHTML,
        text: host.textContent,
        xss: window.__xss || null,
        scripts: host.querySelectorAll("script,iframe,img,svg").length,
        events: Array.prototype.some.call(host.querySelectorAll("*"), function (n) {
          return Array.prototype.some.call(n.attributes, function (a) {
            return /^on/i.test(a.name) || (a.name === "style" && /javascript:/i.test(a.value));
          });
        }),
        unsafeHref: Array.prototype.some.call(host.querySelectorAll("a"), function (a) {
          return /^javascript:/i.test(a.getAttribute("href") || "");
        }),
        tables: host.querySelectorAll("table").length,
        strong: host.querySelectorAll("strong").length,
        anchors: host.querySelectorAll("a").length
      };
    }, unsafe);
    check(result.tables === 1 && result.strong === 1, "M1 保留表格、粗体等正文格式", JSON.stringify(result).slice(0, 240));
    check(result.xss === null && result.scripts === 0, "M2 脚本/图片/iframe/SVG 不执行且被移除", JSON.stringify(result).slice(0, 240));
    check(!result.events && !result.unsafeHref, "M2 事件属性、style 与 javascript: 链接被清除", JSON.stringify(result).slice(0, 240));
    check(result.anchors === 1, "M1 普通链接保留为文本链接", JSON.stringify(result).slice(0, 240));
    check(result.text.indexOf("结论") >= 0 && result.text.indexOf("2027") >= 0, "M2 消毒不吞掉正文");

    var safeLink = await page.evaluate(function () {
      var host = document.getElementById("out");
      host.innerHTML = window.SafeMarkdown.render("[官方](https://example.com/a?b=1)");
      var a = host.querySelector("a");
      return a ? { href: a.href, rel: a.rel, target: a.target } : null;
    });
    check(safeLink && safeLink.rel.indexOf("noopener") >= 0 && safeLink.target === "_blank",
      "M1 外链带 noopener/noreferrer 且新窗口打开", JSON.stringify(safeLink));

    // marked 缺失时必须走纯文本转义，不能把危险 HTML 当 Markdown 再解析回来。
    var fallbackPage = await browser.newPage();
    var fallbackErrors = [];
    fallbackPage.on("pageerror", function (e) { fallbackErrors.push(String(e)); });
    await fallbackPage.setContent("<!doctype html><html><body><div id='out'></div></body></html>");
    await fallbackPage.addScriptTag({ path: path.join(PROJ, "web/markdown.js") });
    var fallback = await fallbackPage.evaluate(function () {
      var host = document.getElementById("out");
      host.innerHTML = window.SafeMarkdown.render("<b onclick=\"window.__xss=1\">原始 HTML</b>");
      return { html: host.innerHTML, text: host.textContent, xss: window.__xss || null,
        bold: host.querySelectorAll("b").length };
    });
    check(fallback.xss === null && fallback.bold === 0 &&
      fallback.text.indexOf("<b onclick=") >= 0, "M3 marked 缺失时安全显示原始 Markdown", JSON.stringify(fallback));
    check(fallbackErrors.length === 0, "M3 降级路径无未捕获异常", fallbackErrors.join(" | "));
    await fallbackPage.close();

    check(errors.length === 0, "M4 正常路径无页面异常", errors.join(" | "));
  } catch (error) {
    check(false, "测试执行异常", error && error.stack ? error.stack.split("\n").slice(0, 4).join(" | ") : String(error));
  } finally {
    if (browser) await browser.close();
  }
  console.log("\nMarkdown 安全：" + pass + " 通过，" + fail + " 失败");
  process.exit(fail ? 1 : 0);
})();
