/* Threshold Zone Bench — interface.
 *
 * All arithmetic lives in zones-core.js, which is tested under node. This
 * file reads the form, asks the core, and paints the result. It keeps no
 * maths of its own beyond layout geometry.
 */
(function () {
  "use strict";

  var Z = window.ZonesCore;
  var $ = function (id) { return document.getElementById(id); };

  /* Where the companion page lives when this is served as an Artifact. */
  var DOC_URL = "https://claude.ai/artifact/R8rmiXoDeMYwxcVAUR49Da";
  if (DOC_URL && /claude\.ai$/.test(location.hostname)) {
    document.querySelectorAll('a[href="methodology.html"]').forEach(function (a) {
      a.href = DOC_URL; a.target = "_blank"; a.rel = "noopener";
    });
  }

  /* ------------------------------------------------------------------ *
   * Strings
   * ------------------------------------------------------------------ */
  var T = {
    en: {
      zhead: ["Zone", "Heart rate", "% of anchor", "What it is for", 'Talk test<i data-g="talk"></i>'],
      chead: ["Method", "Anchor value", "Zone 2 (aerobic)", "Zone 4 (threshold)", "Z4 floor"],
      rulercap: "bpm scale — zones drawn to true position, not equal widths",
      waiting: ["Waiting on input", "Enter an LTHR, or an age"],
      k_lthr: 'LTHR<i data-g="lthr"></i>', k_model: "Model", k_prec: "Precision",
      k_max: 'HRmax<i data-g="hrmax"></i>', k_src: "Source", k_unc: 'Uncertainty<i data-g="sd"></i>',
      k_res: 'HR reserve<i data-g="hrr"></i>',
      v_model: 'Friel<i data-g="friel"></i> five-zone',
      v_prec: "±2–3 bpm if the 30-min TT was executed well",
      v_tested: "Tested — no estimation error",
      needs_lthr: "Needs an LTHR value", needs_max: "Needs a resting HR and an HRmax",
      anchor_lthr: "bpm LTHR", anchor_res: "bpm reserve", anchor_max: "bpm max",
      st_est: "HRmax is estimated — the shaded bands on the scale are one standard deviation of that estimate.",
      st_test: "Tested HRmax in use — there is no estimation error to show.",
      boundary: "boundary ±", sport: { run: "run", bike: "bike" },
      spread_a: "Spread across methods at the Zone 4 floor: ",
      spread_wide: " — larger than most people's Zone 4 is wide. Pick one method and stay on it; do not mix tables between sessions.",
      spread_ok: " — close enough that the choice of method is not what limits you. Anchor quality is.",
      zones: [
        { name: "Recovery", tag: "Active recovery",
          use: "<b>Flush, don't train.</b> Blood flow without adding fatigue. Between hard days and inside long warm-ups.",
          talk: "Full sentences, nose breathing, feels almost too easy." },
        { name: "Endurance", tag: "Aerobic base",
          use: "<b>The bulk of the week.</b> Fat oxidation, capillary and mitochondrial density<i data-g=\"adapt\"></i>, durability. Long steady sessions live here.",
          talk: "Comfortable conversation; you could hold it for hours." },
        { name: "Tempo", tag: "Moderate domain",
          use: "<b>Use sparingly.</b> Real aerobic stimulus, but carries recovery cost close to threshold work without the same return.",
          talk: "Short sentences only. Breathing noticeably rhythmic." },
        { name: "Threshold", tag: "Lactate threshold",
          use: "<b>Raises the ceiling on sustainable pace.</b> Cruise intervals and steady blocks of 8–20 min, at the edge of metabolic steady state<i data-g=\"steady\"></i>.",
          talk: "A few words at a time. Sustainable 40–60 min at most." },
        { name: "VO2max", tag: "Severe domain",
          use: "<b>Aerobic power.</b> Intervals of 3–8 minutes with full recoveries. Heart rate lags<i data-g=\"lag\"></i>, so shorter reps need pace or power instead.",
          talk: "No talking. Breathing at its limit." }
      ],
      /* anchor quality */
lthr_fallback: "from the run test",
            q_anchor: "Anchor", q_source: "Source", q_error: "Boundary error",
      q_rank: { best: "best available", fair: "workable", weak: "weakest" },
      q_measured: "Measured", q_estimated: "Estimated from age",
      q_error_fmt: function (bpm) { return "±" + (bpm / 2).toFixed(1) + " bpm on the Zone 4 floor"; },
      q_error_none: "Not computable yet",
      q_kind: { validity: "Validity", precision: "Precision", upkeep: "Upkeep", blocked: "Blocked" },
      q_steps: {
        switch_anchor: "You already have the data for a better anchor. Switch the tab above to use it.",
        test_lthr_bike: "These cycling zones are standing on your running test. Do a 30-minute time trial on the bike — cycling threshold usually sits 5–10 bpm lower, so every boundary here is reading high.",
        test_lthr: "Run a 30-minute time trial and enter the LTHR. It moves the zones onto the one anchor that rises as you get fitter.",
        measure_rest: "Measure your resting heart rate over 3–5 mornings. It unlocks %HRR, which individualises the zones instead of ignoring you.",
        test_hrmax: "Test your HRmax properly instead of estimating it from age.",
        test_hrmax_optional: "A tested HRmax would not change these zones — %LTHR does not use it — but it would make the method comparison honest.",
        retest: "Nothing to fix. Retest the anchor every 6–10 weeks, or after any block that changed your fitness.",
        add_age: "Enter an age, or any measured value, before the page can say anything."
      },
      q_gain: function (d) { return d.now + " bpm → " + d.after + " bpm of boundary error"; },
      /* sensitivity */
      sens_sub: "where Zone 4 really starts",
      sens_body: function (d) {
        return "Move the anchor by " + d.delta + " bpm and the Zone 4 floor moves " +
          d.shift + " bpm — " + d.pct + "% of Zone 4's own width. " +
          (d.ratio >= 1
            ? "The uncertainty is wider than the zone: at this precision the boundary is not a boundary."
            : d.ratio >= 0.6
              ? "At that point the boundary is a suggestion, not a line."
              : "Tight enough to train off.");
      },
      sens_measured: "Measured anchor. The slider shows what a bad test would cost you.",
      sens_estimated: "Estimated anchor — the slider starts at one standard deviation.",
      /* planner */
      bucket: { easy: "Easy", moderate: "Moderate", hard: "Hard" },
      bucket_sub: { easy: "Z1–Z2", moderate: "Z3", hard: "Z4–Z5" },
      plan_text: function (d) {
        return "About " + d.sessions + " quality session" + (d.sessions === 1 ? "" : "s") +
          " a week at roughly " + d.dose + " min in zone each, with everything else easy.";
      },
      hrs: "h", mins: "min",
      /* export */
      watch_intro_lthr: "Garmin Connect takes five custom zones as bpm floors. These are yours, from your LTHR.",
      watch_intro_other: "Garmin Connect takes five custom zones as bpm floors. These are yours.",
      noprint: "Printing is blocked in this preview — open the page on its own link.",
      copied: "Copied.", copyfail: "Press ⌘/Ctrl-C to copy the selected text.",
      linkcopied: "Link copied — it carries your numbers.",
      /* validation */
      notes: {
        rest_above_max: function (d) { return "Resting HR (" + d.rest + ") is at or above HRmax (" + d.hrmax + "). One of the two is wrong."; },
        lthr_above_max: function (d) { return "LTHR (" + d.lthr + ") is at or above HRmax (" + d.hrmax + "). Threshold always sits below maximum."; },
        lthr_below_rest: function (d) { return "LTHR (" + d.lthr + ") is at or below resting HR (" + d.rest + ")."; },
        lthr_ratio_low: function (d) { return "LTHR is " + pc(d.ratio) + "% of HRmax. Below 80% is unusual in a trained athlete — worth re-testing."; },
        lthr_ratio_high: function (d) { return "LTHR is " + pc(d.ratio) + "% of HRmax. Above 95% is rare; one of the two numbers is probably off."; },
        lthr_ratio_ok: function (d) { return "LTHR is " + pc(d.ratio) + "% of HRmax, inside the usual band for trained athletes."; },
        bike_lthr_not_lower: function (d) { return "Your cycling LTHR (" + d.bike + ") is not below your running one (" + d.run + "). Cycling threshold usually sits 5–10 bpm lower; check which test produced which number."; },
        rest_high: function (d) { return "A resting HR of " + d.rest + " is high for an endurance athlete. Measure it lying down, before getting up."; },
        rest_low: function (d) { return "A resting HR of " + d.rest + " is very low. Plausible if you are well trained; worth confirming otherwise."; },
        tested_far_from_estimate: function (d) {
          return "Your tested HRmax is " + Math.abs(d.sigma).toFixed(1) + " SD " +
            (d.sigma > 0 ? "above" : "below") + " the " + d.formula + " prediction of " + d.estimate +
            ". Usually real — but a strap artefact spike looks exactly like this.";
        },
        tested_equals_fox: function (d) { return d.tested + " is exactly 220 − " + d.age + ". If that came from a watch default rather than a test, it is a formula, not a measurement."; },
        hrmax_unusual: function (d) { return "An HRmax of " + d.hrmax + " is outside the usual range."; },
        age_unusual: function (d) { return "Age " + d.age + " is outside the range these equations were built on."; }
      },
      sev: { error: "Error", warn: "Check", info: "Note" }
    },

    zh: {
      zhead: ["區間", "心率", "佔錨值", "用途", '談話測試<i data-g="talk"></i>'],
      chead: ["方法", "錨值", "Zone 2（有氧）", "Zone 4（閾值）", "Z4 下限"],
      rulercap: "bpm 刻度 — 各 zone 按真實位置繪製，並非等闊",
      waiting: ["等待輸入", "請填入 LTHR 或年齡"],
      k_lthr: 'LTHR<i data-g="lthr"></i>', k_model: "模型", k_prec: "精確度",
      k_max: 'HRmax<i data-g="hrmax"></i>', k_src: "來源", k_unc: '不確定性<i data-g="sd"></i>',
      k_res: '心率儲備<i data-g="hrr"></i>',
      v_model: 'Friel<i data-g="friel"></i> 五區間',
      v_prec: "若 30 分鐘測試執行得宜，誤差約 ±2–3 bpm",
      v_tested: "實測 — 無估算誤差",
      needs_lthr: "需要 LTHR 數值", needs_max: "需要靜止心率及 HRmax",
      anchor_lthr: "bpm LTHR", anchor_res: "bpm 儲備", anchor_max: "bpm 最大",
      st_est: "HRmax 為估算值 — 刻度上的陰影帶代表該估算的一個標準差。",
      st_test: "正在使用實測 HRmax — 沒有估算誤差需要顯示。",
      boundary: "界線 ±", sport: { run: "跑步", bike: "單車" },
      spread_a: "三種方法在 Zone 4 下限的差距：",
      spread_wide: " — 比大多數人的 Zone 4 本身還要闊。選定一種方法就一直用，不要在不同課節之間換表。",
      spread_ok: " — 差距夠小，方法選擇並非限制你的因素，錨值的質素才是。",
      zones: [
        { name: "恢復", tag: "主動恢復",
          use: "<b>促進循環，不是訓練。</b>增加血流而不增加疲勞。用於高強度日之間，以及長時間熱身之內。",
          talk: "可講完整句子，能用鼻呼吸，感覺近乎太輕鬆。" },
        { name: "耐力", tag: "有氧基礎",
          use: "<b>一週訓練量的主體。</b>脂肪氧化、微血管與粒線體密度<i data-g=\"adapt\"></i>、耐久力。長時間穩定課節屬於這裡。",
          talk: "可舒適對話，能維持數小時。" },
        { name: "節奏", tag: "中等區間",
          use: "<b>謹慎使用。</b>有真實的有氧刺激，但恢復成本接近閾值訓練，回報卻不相同。",
          talk: "只能說短句，呼吸明顯轉為有節奏。" },
        { name: "閾值", tag: "乳酸閾值",
          use: "<b>提升可持續配速的上限。</b>巡航間歇與穩定段落，每次 8–20 分鐘，位於代謝穩態<i data-g=\"steady\"></i>的邊緣。",
          talk: "一次只能講幾個字，最多維持 40–60 分鐘。" },
        { name: "VO2max", tag: "重度區間",
          use: "<b>有氧功率。</b>3–8 分鐘間歇，配完整恢復。心率有滯後<i data-g=\"lag\"></i>，更短的反覆須改用配速或功率。",
          talk: "無法說話，呼吸達到極限。" }
      ],
lthr_fallback: "沿用跑步測試",
            q_anchor: "錨值", q_source: "來源", q_error: "界線誤差",
      q_rank: { best: "最佳", fair: "可用", weak: "最弱" },
      q_measured: "實測", q_estimated: "由年齡估算",
      q_error_fmt: function (bpm) { return "Zone 4 下限 ±" + (bpm / 2).toFixed(1) + " bpm"; },
      q_error_none: "暫時無法計算",
      q_kind: { validity: "有效性", precision: "精確度", upkeep: "維持", blocked: "缺資料" },
      q_steps: {
        switch_anchor: "你已經有更好錨值所需的數據。請在上方切換分頁改用它。",
        test_lthr_bike: "目前的單車區間是建立在你的跑步測試之上。請在單車上做一次 30 分鐘計時測試 — 單車閾值通常低 5–10 bpm，所以這裡每一條界線都偏高。",
        test_lthr: "做一次 30 分鐘計時測試並填入 LTHR。它會把 zone 移到唯一一個會隨體能進步而上升的錨值之上。",
        measure_rest: "連續 3–5 個早上量度靜止心率。這會啟用 %HRR，令 zone 真正個人化，而不是把你當成平均人。",
        test_hrmax: "正式實測 HRmax，不要再用年齡估算。",
        test_hrmax_optional: "實測 HRmax 不會改變目前的 zone — %LTHR 根本用不到它 — 但會令三種方法的對照變得誠實。",
        retest: "沒有需要修正的地方。每 6–10 週重測錨值，或在任何改變體能的訓練期之後重測。",
        add_age: "請先填入年齡，或任何一個實際量度過的數值，本頁才有東西可說。"
      },
      q_gain: function (d) { return "界線誤差 " + d.now + " bpm → " + d.after + " bpm"; },
      sens_sub: "Zone 4 實際從哪裡開始",
      sens_body: function (d) {
        return "錨值移動 " + d.delta + " bpm，Zone 4 下限就移動 " + d.shift +
          " bpm — 相當於 Zone 4 本身闊度的 " + d.pct + "%。" +
          (d.ratio >= 1
            ? "不確定性比整個區間還闊：在這個精確度下，界線已經不是界線。"
            : d.ratio >= 0.6
              ? "到了這個程度，那條界線只是建議，不是一條線。"
              : "夠緊密，可以照著練。");
      },
      sens_measured: "錨值為實測值。滑桿顯示的是「測錯了會有多大代價」。",
      sens_estimated: "錨值為估算值 — 滑桿起點是一個標準差。",
      bucket: { easy: "輕鬆", moderate: "中等", hard: "高強度" },
      bucket_sub: { easy: "Z1–Z2", moderate: "Z3", hard: "Z4–Z5" },
      plan_text: function (d) {
        return "大約每週 " + d.sessions + " 課高品質訓練，每課區間內約 " + d.dose + " 分鐘，其餘全部輕鬆。";
      },
      hrs: "小時", mins: "分鐘",
      watch_intro_lthr: "Garmin Connect 的自訂區間要填五個 bpm 下限。以下是由你的 LTHR 算出來的。",
      watch_intro_other: "Garmin Connect 的自訂區間要填五個 bpm 下限。以下是你的數值。",
      noprint: "此預覽框不允許列印 — 請用頁面自己的連結開啟。",
      copied: "已複製。", copyfail: "請按 ⌘/Ctrl-C 複製選取的文字。",
      linkcopied: "連結已複製 — 當中帶著你的數字。",
      notes: {
        rest_above_max: function (d) { return "靜止心率（" + d.rest + "）等於或高於 HRmax（" + d.hrmax + "）。兩者必有一個錯。"; },
        lthr_above_max: function (d) { return "LTHR（" + d.lthr + "）等於或高於 HRmax（" + d.hrmax + "）。閾值永遠低於最大心率。"; },
        lthr_below_rest: function (d) { return "LTHR（" + d.lthr + "）等於或低於靜止心率（" + d.rest + "）。"; },
        lthr_ratio_low: function (d) { return "LTHR 是 HRmax 的 " + pc(d.ratio) + "%。受訓者低於 80% 並不常見 — 值得重測。"; },
        lthr_ratio_high: function (d) { return "LTHR 是 HRmax 的 " + pc(d.ratio) + "%。高於 95% 相當罕見，兩個數字之中可能有一個不準。"; },
        lthr_ratio_ok: function (d) { return "LTHR 是 HRmax 的 " + pc(d.ratio) + "%，落在受訓者的常見範圍之內。"; },
        bike_lthr_not_lower: function (d) { return "單車 LTHR（" + d.bike + "）並未低於跑步 LTHR（" + d.run + "）。單車閾值通常低 5–10 bpm；請確認哪個數字來自哪一次測試。"; },
        rest_high: function (d) { return "靜止心率 " + d.rest + " 對耐力運動員而言偏高。請平臥、未起床前量度。"; },
        rest_low: function (d) { return "靜止心率 " + d.rest + " 非常低。若你訓練有素屬合理，否則值得確認。"; },
        tested_far_from_estimate: function (d) {
          return "你的實測 HRmax 比 " + d.formula + " 的預測值 " + d.estimate + " " +
            (d.sigma > 0 ? "高" : "低") + " " + Math.abs(d.sigma).toFixed(1) +
            " 個標準差。通常是真的 — 但心跳帶雜訊造成的假尖峰看起來一模一樣。";
        },
        tested_equals_fox: function (d) { return d.tested + " 剛好等於 220 − " + d.age + "。如果它來自手錶預設而非實測，那是一條公式，不是量度值。"; },
        hrmax_unusual: function (d) { return "HRmax " + d.hrmax + " 超出常見範圍。"; },
        age_unusual: function (d) { return "年齡 " + d.age + " 超出這些公式建立時的樣本範圍。"; }
      },
      sev: { error: "錯誤", warn: "檢查", info: "備註" }
    }
  };

  function pc(r) { return (r * 100).toFixed(1); }
  function L() { return (window.Lang && window.Lang.current() === "zh") ? T.zh : T.en; }
  function num(el) { var v = parseFloat(el.value); return isFinite(v) ? v : null; }
  function bpm(v) { return Math.round(v); }

  /* ------------------------------------------------------------------ *
   * State: the URL is the shareable truth, storage the convenience.
   * ------------------------------------------------------------------ */
  var FIELDS = { a: "age", x: "sex", r: "rest", m: "maxtested", l: "lthr", lb: "lthrBike", fo: "formula", h: "hours", md: "model" };
  var state = { method: "lthr", sport: "run" };

  /* Fields the shipped page fills in, which a link must be able to clear.
     Everything else keeps its default when the link omits it. */
  var CLEARABLE = ["a", "r", "m", "l", "lb"];

  function readUrl() {
    var q = new URLSearchParams(location.search);
    var carries = Object.keys(FIELDS).some(function (k) { return q.has(k); }) ||
                  q.has("sp") || q.has("me");
    if (!carries) return false;

    Object.keys(FIELDS).forEach(function (k) {
      var el = $(FIELDS[k]);
      if (!el) return;
      if (q.has(k)) el.value = q.get(k);
      else if (CLEARABLE.indexOf(k) >= 0) el.value = "";
    });
    if (q.has("sp")) state.sport = q.get("sp") === "bike" ? "bike" : "run";
    if (q.has("me") && Z.METHODS.indexOf(q.get("me")) >= 0) state.method = q.get("me");
    return true;
  }

  function readStore() {
    var raw = null;
    try { raw = localStorage.getItem("tzb-state"); } catch (e) { return false; }
    if (!raw) return false;
    try {
      var o = JSON.parse(raw);
      Object.keys(FIELDS).forEach(function (k) {
        var el = $(FIELDS[k]);
        if (el && o[k] !== undefined && o[k] !== null) el.value = o[k];
      });
      if (o.sp) state.sport = o.sp === "bike" ? "bike" : "run";
      if (o.me && Z.METHODS.indexOf(o.me) >= 0) state.method = o.me;
      return true;
    } catch (e) { return false; }
  }

  function snapshot() {
    var o = {};
    Object.keys(FIELDS).forEach(function (k) {
      var el = $(FIELDS[k]);
      if (el && el.value !== "") o[k] = el.value;
    });
    o.sp = state.sport;
    o.me = state.method;
    return o;
  }

  function persist() {
    var o = snapshot();
    try { localStorage.setItem("tzb-state", JSON.stringify(o)); } catch (e) {}
    var q = new URLSearchParams();
    Object.keys(o).forEach(function (k) { q.set(k, o[k]); });
    /* Carry the language through, so a copied link opens in the same one. */
    var lang = null;
    try { lang = new URLSearchParams(location.search).get("lang"); } catch (e) {}
    if (lang === "en" || lang === "zh") q.set("lang", lang);
    try { history.replaceState(null, "", location.pathname + "?" + q.toString()); } catch (e) {}
  }

  /* ------------------------------------------------------------------ *
   * Theme: system, then an explicit override the viewer chooses.
   * ------------------------------------------------------------------ */
  var THEMES = ["auto", "light", "dark"];
  function themeNow() {
    var t = document.documentElement.getAttribute("data-theme");
    return t === "light" || t === "dark" ? t : "auto";
  }
  function setTheme(t) {
    if (t === "auto") document.documentElement.removeAttribute("data-theme");
    else document.documentElement.setAttribute("data-theme", t);
    try { t === "auto" ? localStorage.removeItem("tzb-theme") : localStorage.setItem("tzb-theme", t); } catch (e) {}
    $("themelabel").textContent = t.toUpperCase();
  }

  /* ------------------------------------------------------------------ *
   * Rendering
   * ------------------------------------------------------------------ */
  function athlete() {
    return Z.resolve({
      age: num($("age")), sex: $("sex").value, rest: num($("rest")),
      lthr: num($("lthr")), lthrBike: num($("lthrBike")),
      tested: num($("maxtested")), formula: $("formula").value
    });
  }

  function marker(p, label) {
    return '<div class="marker" style="left:' + p.toFixed(2) + '%"><i>' + label + "</i></div>";
  }

  function renderRuler(a, res, t) {
    var zs = res.zones;
    var lows = zs.map(function (z) { return z.lo; }).filter(function (v) { return v !== null; });
    if (a.rest !== null) lows.push(a.rest);
    var axLo = Math.floor((Math.min.apply(null, lows) - 8) / 10) * 10;
    var axHi = Math.ceil((res.ceil + 8) / 10) * 10;
    var span = axHi - axLo;
    var pos = function (v) { return ((v - axLo) / span) * 100; };
    var html = "";

    zs.forEach(function (z, i) {
      var lo = z.lo === null ? axLo : z.lo;
      var hi = Math.min(z.hi, axHi);
      var left = pos(lo), w = Math.max(pos(hi) - left, 0.6);
      var inner = "Z" + (i + 1);
      if (w > 14) inner += "  " + bpm(lo) + "–" + bpm(hi);
      html += '<div class="seg-band" style="left:' + left.toFixed(2) + "%;width:" + w.toFixed(2) +
        "%;background:var(--z" + (i + 1) + ");color:var(--z" + (i + 1) + '-ink)"><span>' +
        inner + "</span></div>";
    });
    if (a.estimated && res.method !== "lthr") {
      zs.forEach(function (z, i) {
        if (i === 0 || !z.loSd) return;
        var l = pos(z.lo - z.loSd), w = pos(z.lo + z.loSd) - l;
        html += '<div class="unc" style="left:' + l.toFixed(2) + "%;width:" + w.toFixed(2) + '%"></div>';
      });
    }
    for (var tv = Math.ceil(axLo / 10) * 10; tv <= axHi; tv += 10) {
      html += '<div class="tick" style="left:' + pos(tv).toFixed(2) + '%"><i>' + tv + "</i></div>";
    }
    if (a.rest !== null && a.rest >= axLo) html += marker(pos(a.rest), "REST " + bpm(a.rest));
    /* The marker must name the threshold actually in use, which on the bike
       is not the running one. */
    if (res.method === "lthr") html += marker(pos(res.anchor), "LTHR " + bpm(res.anchor));
    else html += marker(pos(a.hrmax), "MAX " + bpm(a.hrmax));

    $("ruler").innerHTML = html;
    $("axiscap").textContent = axLo + "–" + axHi + " bpm";
  }

  function renderTable(a, res, rows, t) {
    var split = res.method === "lthr" ? Z.zone5Split(res.anchor) : null;
    $("ztable").querySelector("tbody").innerHTML = rows.map(function (z, i) {
      var meta = t.zones[i];
      var range;
      if (z.lo === null) range = "&lt; " + (z.hi + 1);
      else if (i === 4 && z.open && split) {
        range = "&ge; " + z.lo + " <em>5a " + split[0].lo + "–" + split[0].hi +
          " &middot; 5b " + split[1].lo + "–" + split[1].hi +
          " &middot; 5c " + split[2].lo + '+<i data-g="z5abc"></i></em>';
      } else range = z.lo + " – " + z.hi;
      var unc = z.sd ? "<em>" + t.boundary + z.sd + " bpm</em>" : "";
      return "<tr>" +
        '<td><div class="zname"><span class="chip" style="background:var(--z' + (i + 1) + ')"></span>' +
        '<span class="zn">Z' + (i + 1) + " " + meta.name + "<small>" + meta.tag + "</small></span></div></td>" +
        '<td class="bpm">' + range + unc + "</td>" +
        '<td class="pct">' + z.pct + "</td>" +
        '<td class="feel">' + meta.use + "</td>" +
        '<td class="talk">' + meta.talk + "</td></tr>";
    }).join("");
  }

  function renderCompare(a, t) {
    var c = Z.compare(a, state.sport);
    var names = { lthr: "% LTHR", hrr: "% HRR", max: "% HRmax" };
    var subs = {
      lthr: "Friel · " + t.sport[state.sport],
      hrr: "Karvonen",
      max: a.estimated ? a.formula.label : t.v_tested
    };
    $("cmp").querySelector("tbody").innerHTML = c.rows.map(function (r) {
      var head = '<td class="m">' + names[r.method] + "<small>" + subs[r.method] + "</small></td>";
      if (!r.ok) {
        return "<tr>" + head + '<td colspan="4" class="pct">' +
          (r.method === "lthr" ? t.needs_lthr : t.needs_max) + "</td></tr>";
      }
      var anchorTxt = r.method === "lthr" ? bpm(r.anchor) + " " + t.anchor_lthr
        : r.method === "hrr" ? bpm(r.anchor) + " " + t.anchor_res
          : bpm(r.anchor) + " " + t.anchor_max;
      return "<tr>" + head +
        '<td class="pct">' + anchorTxt + "</td>" +
        '<td class="bpm">' + bpm(r.z2[0]) + "–" + (bpm(r.z2[1]) - 1) + "</td>" +
        '<td class="bpm">' + bpm(r.z4[0]) + "–" + (bpm(r.z4[1]) - 1) + "</td>" +
        '<td class="bpm">' + bpm(r.z4floor) + "</td></tr>";
    }).join("");

    if (c.count > 1) {
      var s = Math.round(c.spread);
      $("spreadline").innerHTML = t.spread_a + '<strong style="color:var(--z5-on)">' + s + " bpm</strong>" +
        (s >= 8 ? t.spread_wide : t.spread_ok);
    } else $("spreadline").textContent = "";
  }

  function renderNotes(a, t) {
    var notes = Z.validate(a);
    $("notes").innerHTML = notes.map(function (n) {
      var fn = t.notes[n.code];
      if (!fn) return "";
      return '<div class="note-item ' + n.level + '"><span class="sev">' + t.sev[n.level] +
        "</span><span>" + fn(n.data) + "</span></div>";
    }).join("");
  }

  function renderSensitivity(a, res, t) {
    var delta = parseInt($("sens-delta").value, 10);
    var s = Z.sensitivity(a, res.method, state.sport, delta);
    if (!s.ok) return;

    $("sens-head").firstChild.nodeValue = bpm(s.z4floor.lo) + " – " + bpm(s.z4floor.hi);
    $("sens-sub").textContent = t.sens_sub;
    $("sens-delta-val").textContent = "±" + delta;

    var pad = 6;
    var lo = Math.min(s.z4floor.lo, a.estimated ? s.z4floor.lo : s.z4floor.lo) - pad;
    var hi = Math.max(s.z4floor.hi, res.zones[3].hi) + pad;
    var span = hi - lo;
    var p = function (v) { return ((v - lo) / span) * 100; };

    /* Zone 4 as a soft fill, the uncertainty in where it starts outlined on
       top of it, and the nominal floor marked — so the overlap reads as the
       point rather than as a muddle. */
    $("sens-window").innerHTML =
      '<div class="zone" style="left:' + p(res.zones[3].lo).toFixed(2) + "%;width:" +
        (p(res.zones[3].hi) - p(res.zones[3].lo)).toFixed(2) + '%"></div>' +
      '<div class="band" style="left:' + p(s.z4floor.lo).toFixed(2) + "%;width:" +
        (p(s.z4floor.hi) - p(s.z4floor.lo)).toFixed(2) + '%"></div>' +
      '<div class="mark" style="left:' + p(res.zones[3].lo).toFixed(2) + '%"></div>' +
      '<div class="tag" style="left:' + p(res.zones[3].hi).toFixed(2) + '%">Z4</div>';
    $("sens-lo").textContent = bpm(lo) + " bpm";
    $("sens-hi").textContent = bpm(hi) + " bpm";

    $("sens-text").textContent = t.sens_body({
      delta: delta,
      shift: bpm(s.z4floor.window),
      pct: Math.round(s.ratio * 100),
      ratio: s.ratio
    }) + " " + (a.estimated && res.method !== "lthr" ? t.sens_estimated : t.sens_measured);
  }


  function renderQuality(a, res, t) {
    var q = Z.nextSteps(a, res.method, state.sport);
    var rankCls = q.anchorRank ? " rank-" + q.anchorRank : "";
    var anchorName = res.method === "lthr" ? "% LTHR" : res.method === "hrr" ? "% HRR" : "% HRmax";
    if (a.hrmax === null && a.lthr === null) anchorName = "—";

    $("q-facts").innerHTML =
      "<dt>" + t.q_anchor + "</dt><dd>" + anchorName +
        (q.anchorRank ? '<span class="rank' + rankCls + '">' + t.q_rank[q.anchorRank] + "</span>" : "") + "</dd>" +
      "<dt>" + t.q_source + "</dt><dd>" + (q.measured ? t.q_measured : t.q_estimated) + "</dd>" +
      "<dt>" + t.q_error + "</dt><dd>" +
        (q.error === null ? t.q_error_none : t.q_error_fmt(q.error)) + "</dd>";

    $("q-steps").innerHTML = q.steps.map(function (s) {
      var body = t.q_steps[s.code] || s.code;
      var gain = "";
      if (s.kind === "precision" && s.bpmNow !== undefined) {
        gain = '<span class="gain">' + t.q_gain({
          now: Math.round(s.bpmNow), after: Math.round(s.bpmAfter)
        }) + "</span>";
      }
      return "<li><span class=\"kind " + s.kind + "\">" + t.q_kind[s.kind] + "</span>" +
             "<span>" + body + "</span>" + gain + "</li>";
    }).join("");
  }

  function fmtMins(m, t) {
    m = Math.round(m);
    if (m < 60) return m + " " + t.mins;
    var h = Math.floor(m / 60), r = m % 60;
    return h + " " + t.hrs + (r ? " " + r + " " + t.mins : "");
  }

  function renderPlanner(rows, t) {
    var hours = num($("hours"));
    var plan = Z.planWeek(hours === null ? 0 : hours * 60, $("model").value);
    if (!plan.ok) { $("buckets").innerHTML = ""; $("plan-text").textContent = ""; return; }

    var ranges = {
      easy: "< " + rows[2].lo + " bpm",
      moderate: rows[2].lo + "–" + rows[2].hi + " bpm",
      hard: "≥ " + rows[3].lo + " bpm"
    };
    var colour = { easy: "var(--z2)", moderate: "var(--z4)", hard: "var(--z5)" };

    $("buckets").innerHTML = ["easy", "moderate", "hard"].map(function (k) {
      return '<div class="bucket">' +
        '<div class="nm"><span class="swatch" style="background:' + colour[k] + '"></span>' +
          t.bucket[k] + ' <span class="mono" style="font-size:11px;color:var(--faint)">' +
          t.bucket_sub[k] + "</span></div>" +
        '<div class="mins">' + fmtMins(plan[k], t) +
          "<span>" + Math.round(plan.share[k] * 100) + "%</span></div>" +
        '<div class="hr">' + ranges[k] + "</div>" +
      "</div>";
    }).join("");

    $("plan-text").textContent = t.plan_text({
      sessions: plan.hardSessions,
      dose: Z.HARD_SESSION_MINUTES
    });
  }

  function renderExport(a, res, t) {
    var w = Z.watchZones(res.method, a, state.sport);
    if (!w.ok) return;
    var names = ["Z1", "Z2", "Z3", "Z4", "Z5"];
    var lines = names.map(function (n, i) {
      return n + "  " + String(w.floors[i]).padStart(3, " ") + " bpm";
    });
    lines.push("Max " + String(w.max).padStart(3, " ") + " bpm");
    $("watch-block").textContent = lines.join("\n");
    $("watch-intro").textContent = res.method === "lthr" ? t.watch_intro_lthr : t.watch_intro_other;
  }

  function syncTabs() {
    document.querySelectorAll(".tabs button").forEach(function (b) {
      var on = b.dataset.m === state.method;
      b.setAttribute("aria-selected", on ? "true" : "false");
      b.tabIndex = on ? 0 : -1;
    });
  }

  function render() {
    var t = L();
    var a = athlete();

    $("zhead").innerHTML = t.zhead.map(function (h) { return "<th>" + h + "</th>"; }).join("");
    $("chead").innerHTML = t.chead.map(function (h) { return "<th>" + h + "</th>"; }).join("");
    $("rulercap").textContent = t.rulercap;

    var res = Z.zones(state.method, a, state.sport);
    if (!res.ok) {
      var best = Z.bestMethod(a);
      if (best) { state.method = best; res = Z.zones(best, a, state.sport); syncTabs(); }
    }

    if (!res.ok) {
      $("anchorbar").innerHTML = '<div><div class="k">' + t.waiting[0] + '</div><div class="v">' + t.waiting[1] + "</div></div>";
      $("ruler").innerHTML = "";
      $("ztable").querySelector("tbody").innerHTML = "";
      $("cmp").querySelector("tbody").innerHTML = "";
      $("spreadline").textContent = "";
      $("buckets").innerHTML = "";
      $("plan-text").textContent = "";
      renderNotes(a, t);
      /* This is exactly when the advice matters most, so it still renders. */
      renderQuality(a, { method: Z.bestMethod(a) || "max" }, t);
      return;
    }

    /* anchor bar */
    var ab = [];
    if (res.method === "lthr") {
      ab.push([t.k_lthr + " (" + t.sport[state.sport] + ")", bpm(res.anchor) + " bpm" +
        (res.lthrFallback ? ' <span style="color:var(--z4);font-size:12px">' + t.lthr_fallback + "</span>" : "")]);
      ab.push([t.k_model, t.v_model]);
      ab.push([t.k_prec, t.v_prec]);
    } else {
      ab.push([t.k_max, bpm(a.hrmax) + " bpm"]);
      ab.push([t.k_src, a.estimated ? a.formula.label + " · " + a.formula.expr : t.v_tested]);
      if (a.estimated) ab.push([t.k_unc, "±" + a.sd + " bpm (1 SD)"]);
      if (res.method === "hrr") ab.push([t.k_res, bpm(res.anchor) + " bpm"]);
    }
    $("anchorbar").innerHTML = ab.map(function (p) {
      return '<div><div class="k">' + p[0] + '</div><div class="v">' + p[1] + "</div></div>";
    }).join("");

    var rows = Z.rounded(res);
    renderRuler(a, res, t);
    renderTable(a, res, rows, t);
    renderCompare(a, t);
    renderNotes(a, t);
    renderSensitivity(a, res, t);
    renderQuality(a, res, t);
    renderPlanner(rows, t);
    renderExport(a, res, t);

    $("m-anchor").textContent = res.method === "lthr" ? "% LTHR" : res.method === "hrr" ? "% HRR" : "% HRmax";
    $("m-z2").textContent = rows[1].lo + "–" + rows[1].hi;
    $("m-z4").textContent = rows[3].lo + "–" + rows[3].hi;
    $("statusnote").textContent = a.estimated ? t.st_est : t.st_test;

    if (window.Glossary) window.Glossary.upgrade(document);
    persist();
  }

  /* ------------------------------------------------------------------ *
   * Wiring
   * ------------------------------------------------------------------ */
  function flash(msg) {
    $("copy-status").textContent = msg;
    setTimeout(function () { $("copy-status").textContent = ""; }, 2600);
  }

  function copyText(text, okMsg) {
    var t = L();
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { flash(okMsg); }, function () { selectBlock(t); });
    } else selectBlock(t);
  }

  function selectBlock(t) {
    var el = $("watch-block");
    var r = document.createRange();
    r.selectNodeContents(el);
    var sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(r);
    flash(t.copyfail);
  }

  document.querySelectorAll(".tabs button").forEach(function (b) {
    b.addEventListener("click", function () { state.method = b.dataset.m; syncTabs(); render(); });
  });
  document.querySelectorAll(".seg button").forEach(function (b) {
    b.addEventListener("click", function () {
      state.sport = b.dataset.sport;
      document.querySelectorAll(".seg button").forEach(function (x) {
        x.setAttribute("aria-pressed", x === b ? "true" : "false");
      });
      render();
    });
  });
  $("f").addEventListener("input", render);
  $("hours").addEventListener("input", render);
  $("model").addEventListener("change", render);
  $("sens-delta").addEventListener("input", render);
  document.addEventListener("langchange", render);


  /* Arrow keys move between tabs, as a tablist is expected to. */
  (function () {
    var tabs = Array.prototype.slice.call(document.querySelectorAll(".tabs button"));
    tabs.forEach(function (b, i) {
      b.addEventListener("keydown", function (e) {
        var d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 :
                e.key === "Home" ? -i : e.key === "End" ? tabs.length - 1 - i : 0;
        if (!d) return;
        e.preventDefault();
        var next = tabs[(i + d + tabs.length) % tabs.length];
        next.focus();
        next.click();
      });
    });
  })();

  $("themebtn").addEventListener("click", function () {
    setTheme(THEMES[(THEMES.indexOf(themeNow()) + 1) % THEMES.length]);
  });
  $("copy-zones").addEventListener("click", function () {
    copyText($("watch-block").textContent, L().copied);
  });
  $("copy-link").addEventListener("click", function () {
    copyText(location.href, L().linkcopied);
  });
  $("print-btn").addEventListener("click", function () {
    /* The artifact frame refuses window.print outright. Saying so beats a
       button that silently does nothing. */
    if (/claude\.ai$/.test(location.hostname)) { flash(L().noprint); return; }
    try { window.print(); } catch (e) { flash(L().noprint); }
  });

  /* Boot: URL wins over stored state, which wins over the shipped defaults. */
  if (!readUrl()) readStore();
  document.querySelectorAll(".seg button").forEach(function (x) {
    x.setAttribute("aria-pressed", x.dataset.sport === state.sport ? "true" : "false");
  });
  syncTabs();
  setTheme(themeNow());
  var a0 = athlete();
  $("sens-delta").value = Z.defaultDelta(a0, state.method);
  render();
})();
