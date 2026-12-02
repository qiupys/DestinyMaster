// 使用 iztro(node) 计算运限（大限/流年/流月/流日），支持指定日期，输出 JSON
// 历法口径（2026-10-26 定版）：
//   - 流年以【立春】为界（lunar-javascript 精确交节时刻，按日取整）
//   - 流月以【节气】为界（节起月：立春寅、惊蛰卯……小寒丑）
//   - 大限岁数为【虚岁】，输出换算后的约公历区间
// 每层运限附带 solarRange（公历起讫），供 LLM 直接引用、禁止自行换算
//
// 用法1（点查询）: node horoscope.js <solarDate> <timeIndex> <gender> <fixLeap> <dateISO>
// 用法2（整月）:   node horoscope.js <solarDate> <timeIndex> <gender> <fixLeap> --ym <Y>-<M>
// 用法3（整年）:   node horoscope.js <solarDate> <timeIndex> <gender> <fixLeap> --year <Y>
const { astro } = require("iztro");
const { Lunar } = require("lunar-javascript");

const [solarDate, timeIndex, gender, fixLeap, mode, modeArg] = process.argv.slice(2);

const astrolabe = astro.bySolar(
  solarDate,
  parseInt(timeIndex, 10),
  gender,
  fixLeap === "true",
  "zh-CN"
);
const birthYear = parseInt(solarDate.split("-")[0], 10);

// ---------------- 历法工具 ----------------
const BRANCH12 = ["寅", "卯", "辰", "巳", "午", "未", "申", "酉", "戌", "亥", "子", "丑"];
const JIE_LIST = ["立春", "惊蛰", "清明", "立夏", "芒种", "小暑", "立秋", "白露", "寒露", "立冬", "大雪", "小寒"];

const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function parseYmd(s) {
  const [y, m, d] = s.split("-").map((x) => parseInt(x, 10));
  return new Date(y, m - 1, d);
}
function addDays(s, n) {
  const d = parseYmd(s);
  d.setDate(d.getDate() + n);
  return ymd(d);
}
// 某公历年的立春日（取该年 6 月的节气表，立春必在本年内）
function lichunOf(year) {
  const t = Lunar.fromDate(new Date(year, 5, 15)).getJieQiTable();
  return t["立春"].toYmd();
}
// 立春干支年窗口：Y 年立春 ~ Y+1 年立春前一日
function lichunWindow(year) {
  return { start: lichunOf(year), end: addDays(lichunOf(year + 1), -1) };
}
// 某日期所属的立春干支年
function gzYearOf(dateStr) {
  const d = parseYmd(dateStr);
  const y = d.getFullYear();
  const lc = parseYmd(lichunOf(y));
  return d < lc ? y - 1 : y;
}
// 某日期的节气月（由「节」定月）：返回 {branch, start, end, jieName}
function jieMonthOf(dateStr) {
  const l = Lunar.fromDate(parseYmd(dateStr));
  const jie = l.getPrevJie();
  const next = l.getNextJie();
  const bi = JIE_LIST.indexOf(jie.getName());
  return {
    branch: BRANCH12[bi >= 0 ? bi : 0],
    start: jie.getSolar().toYmd(),
    end: addDays(next.getSolar().toYmd(), -1),
    jieName: jie.getName(),
  };
}
// 某日期的农历月支（1月=寅 … 12月=丑；闰月随主月）
function lunarMonthBranchOf(dateStr) {
  const lm = Lunar.fromDate(parseYmd(dateStr)).getMonth(); // 闰月为负数
  return BRANCH12[(Math.abs(lm) - 1) % 12];
}
// 在节气月窗口内寻找一个农历月支与节气月支一致的采样日（iztro 流月按农历月算）
function sampleForJieMonth(win) {
  for (let off = 2; off <= 15; off++) {
    const cand = addDays(win.start, off);
    if (cand > win.end) break;
    if (lunarMonthBranchOf(cand) === win.branch) return cand;
  }
  return addDays(win.start, 2); // 兜底（极端闰月漂移）
}

// ---------------- iztro 输出拣选 ----------------
const pick = (h, extra = {}) =>
  (h && {
    index: h.index,
    name: h.name,
    heavenlyStem: h.heavenlyStem,
    earthlyBranch: h.earthlyBranch,
    palaceNames: h.palaceNames,
    mutagen: h.mutagen,
    stars: (h.stars || []).map((arr) =>
      (arr || []).map((s) => ({ name: s.name, type: s.type, scope: s.scope }))
    ),
    ...extra,
  });

// 大限虚岁区间 → 约公历区间（虚岁 a~b ≈ 公历 birthYear+a-1 ~ birthYear+b-1）
function decadalRangeOf(horoDecadal) {
  const p = astrolabe.palaces.find((x) => x.index === horoDecadal.index);
  const r = p && p.decadal && p.decadal.range;
  if (!r) return null;
  return {
    ages: r,
    solarRange: [birthYear + r[0] - 1, birthYear + r[1] - 1],
    ageType: "虚岁",
  };
}

// ---------------- 模式实现 ----------------
// 取某立春干支年的流年盘（采样该年 6-15，落在春节界与立春界的重合区）
function yearlyOfGzYear(gzY) {
  const win = lichunWindow(gzY);
  const h = astrolabe.horoscope(parseYmd(`${gzY}-6-15`));
  return {
    yearly: pick(h.yearly, { ganZhiYear: gzY, solarRange: [win.start, win.end], ageType: "虚岁" }),
    decadal: pick(h.decadal, { range: decadalRangeOf(h.decadal) }),
  };
}

// 取某节气月的流月盘
function monthlyOfJieMonth(win) {
  const sample = sampleForJieMonth(win);
  const h = astrolabe.horoscope(parseYmd(sample));
  return pick(h.monthly, {
    branch: win.branch,
    jieName: win.jieName,
    solarRange: [win.start, win.end],
    lunarMonthLabel: `农历${["正", "二", "三", "四", "五", "六", "七", "八", "九", "十", "冬", "腊"][BRANCH12.indexOf(win.branch)]}月（约）`,
  });
}

let out;
if (mode === "--ym" || mode === "--year") {
  // ---- 整月 / 整年查询 ----
  const isMonth = mode === "--ym";
  const Y = parseInt(modeArg.split("-")[0], 10);
  const M = isMonth ? parseInt(modeArg.split("-")[1], 10) : null;
  const anchor = isMonth ? `${Y}-${M}-15` : `${Y}-6-15`;
  const gzY = gzYearOf(anchor);
  const main = yearlyOfGzYear(gzY);

  // 年初尾盘：公历 Y 年 1 月 1 日 ~ 立春(Y) 前一日属于 Y-1 流年
  let yearlyTail = null;
  if (isMonth) {
    if (M === 1) {
      // 整个 1 月都属于上一流年，主盘已是 Y-1，无需尾盘
    } else if (parseYmd(lichunOf(Y)).getMonth() + 1 === M) {
      const t = yearlyOfGzYear(Y - 1);
      yearlyTail = { ...t.yearly, tailRange: [`${Y}-1-1`, addDays(lichunOf(Y), -1)] };
    }
  } else {
    const t = yearlyOfGzYear(Y - 1);
    yearlyTail = { ...t.yearly, tailRange: [`${Y}-1-1`, addDays(lichunOf(Y), -1)] };
  }

  out = {
    mode: isMonth ? "ym" : "year",
    date: isMonth ? `${Y}-${M}` : `${Y}`,
    lichun: lichunWindow(Y),
    decadal: main.decadal,
    yearly: main.yearly,
    yearlyTail,
  };
  if (isMonth) {
    // 覆盖整个公历月的节气月（1~2 张）
    const eom = new Date(parseYmd(`${Y}-${M}-1`));
    eom.setMonth(eom.getMonth() + 1);
    eom.setDate(0);
    const wins = [jieMonthOf(`${Y}-${M}-1`), jieMonthOf(ymd(eom))];
    const seen = new Set();
    out.monthlies = wins
      .filter((w) => (seen.has(w.start) ? false : (seen.add(w.start), true)))
      .map(monthlyOfJieMonth);
  }
} else {
  // ---- 点查询（dateISO，缺省今天）：流年用立春年盘、流月用节气月盘、流日保持原生 ----
  const dISO = mode && /^\d{4}-\d{1,2}-\d{1,2}$/.test(mode) ? mode : modeArg || ymd(new Date());
  const gzY = gzYearOf(dISO);
  const win = lichunWindow(gzY);
  const base = astrolabe.horoscope(parseYmd(`${gzY}-6-15`));
  const jm = jieMonthOf(dISO);
  const mh = astrolabe.horoscope(parseYmd(sampleForJieMonth(jm)));
  const dh = astrolabe.horoscope(parseYmd(dISO));
  out = {
    date: dISO,
    lichun: win,
    decadal: pick(base.decadal, { range: decadalRangeOf(base.decadal) }),
    yearly: pick(base.yearly, { ganZhiYear: gzY, solarRange: [win.start, win.end], ageType: "虚岁" }),
    monthly: monthlyOfJieMonth(jm),
    daily: pick(dh.daily),
  };
}

console.log(JSON.stringify(out));
