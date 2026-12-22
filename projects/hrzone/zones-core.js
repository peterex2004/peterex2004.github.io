/* Threshold Zone Bench — zone mathematics.
 *
 * Every number the pages display is produced here. The module is pure: it
 * reads plain objects and returns plain objects, touches no DOM and no
 * globals, so the same functions run in the browser and under `node --test`.
 *
 * Loads as a <script> (window.ZonesCore) or via require().
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ZonesCore = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /* ---------------------------------------------------------------- *
   * HRmax equations
   *
   * Each is a population regression: it predicts the average person of a
   * given age and says nothing about any individual. `sd` is an approximate
   * one-standard-deviation spread drawn from the source cohort, carried so
   * the uncertainty can be propagated rather than quietly dropped. Where a
   * paper does not state its spread plainly, a conservative 10 bpm is used.
   * ---------------------------------------------------------------- */
  var FORMULAS = {
    tanaka: { label: "Tanaka 2001", expr: "208 \u2212 0.7 \u00d7 age",
              fn: function (a) { return 208 - 0.7 * a; }, sd: 10 },
    gulati: { label: "Gulati 2010", expr: "206 \u2212 0.88 \u00d7 age",
              fn: function (a) { return 206 - 0.88 * a; }, sd: 10 },
    nes:    { label: "Nes 2013",    expr: "211 \u2212 0.64 \u00d7 age",
              fn: function (a) { return 211 - 0.64 * a; }, sd: 11 },
    fox:    { label: "Fox",         expr: "220 \u2212 age",
              fn: function (a) { return 220 - a; }, sd: 12 }
  };

  /* Conventional five-zone split, used by both %HRmax and %HRR. */
  var PCT5 = [[0.50, 0.60], [0.60, 0.70], [0.70, 0.80], [0.80, 0.90], [0.90, 1.00]];

  /* Friel's LTHR tables. `bounds` are the floors of zones 2..5; `top` is
   * where zone 5 is drawn to. Running and cycling genuinely differ. */
  var FRIEL = {
    run:  { bounds: [0.85, 0.90, 0.95, 1.00], top: 1.06,
            labels: ["< 85%", "85\u201389%", "90\u201394%", "95\u201399%", "100%+"] },
    bike: { bounds: [0.81, 0.90, 0.94, 1.00], top: 1.06,
            labels: ["< 81%", "81\u201389%", "90\u201393%", "94\u201399%", "100%+"] }
  };

  /* Friel subdivides zone 5, because one label hides three sessions. */
  var Z5_SPLIT = [
    { key: "5a", lo: 1.00, hi: 1.02 },
    { key: "5b", lo: 1.03, hi: 1.06 },
    { key: "5c", lo: 1.06, hi: null }
  ];

  /* Weekly intensity distributions. Buckets group the five zones into
   * easy (Z1\u2013Z2), moderate (Z3) and hard (Z4\u2013Z5). Figures are
   * approximate and describe time, not session counts. */
  var MODELS = {
    polarized: { easy: 0.80, moderate: 0.05, hard: 0.15 },
    pyramidal: { easy: 0.75, moderate: 0.18, hard: 0.07 },
    threshold: { easy: 0.57, moderate: 0.30, hard: 0.13 },
    drift:     { easy: 0.45, moderate: 0.45, hard: 0.10 }
  };

  var METHODS = ["lthr", "hrr", "max"];
  var SPORTS = ["run", "bike"];

  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function round(v) { return Math.round(v); }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  /* ---------------------------------------------------------------- *
   * Athlete resolution
   * ---------------------------------------------------------------- */

  /* Which fallback equation applies. An explicit choice wins; "auto" picks
   * Gulati for women, because the classic equations were built on male
   * cohorts and overestimate women's HRmax. */
  function pickFormula(input) {
    var key = input && input.formula;
    if (key && key !== "auto" && FORMULAS[key]) return key;
    return (input && input.sex === "f") ? "gulati" : "tanaka";
  }

  /* Normalise raw input into the athlete every other function reads.
   * A tested HRmax always wins over an estimate, and sets sd to 0 —
   * the error genuinely is gone, so nothing downstream should show a band. */
  function resolve(input) {
    input = input || {};
    var fkey = pickFormula(input);
    var f = FORMULAS[fkey];
    var age = isNum(input.age) ? input.age : null;
    var tested = isNum(input.tested) ? input.tested : null;
    var est = age !== null ? Math.round(f.fn(age)) : null;

    return {
      age: age,
      sex: input.sex || "x",
      rest: isNum(input.rest) ? input.rest : null,
      /* Threshold is sport-specific. Friel publishes different tables for
       * running and cycling precisely because the two numbers differ, so
       * holding one value and applying both tables to it would be wrong. */
      lthr: isNum(input.lthr) ? input.lthr : null,
      lthrBike: isNum(input.lthrBike) ? input.lthrBike : null,
      tested: tested,
      estimate: est,
      hrmax: tested !== null ? tested : est,
      estimated: tested === null,
      sd: tested !== null ? 0 : f.sd,
      formulaKey: fkey,
      formula: f
    };
  }

  /* The threshold that applies to a sport. Cycling falls back to the
   * running value only when no cycling test has been entered, and callers
   * are told so through `lthrFallback` rather than silently. */
  function lthrFor(a, sport) {
    if (sport === "bike") return a.lthrBike !== null ? a.lthrBike : a.lthr;
    return a.lthr;
  }
  function lthrIsFallback(a, sport) {
    return sport === "bike" && a.lthrBike === null && a.lthr !== null;
  }

  /* The strongest anchor the data supports, in quality order. */
  function bestMethod(a) {
    if (a.lthr !== null || a.lthrBike !== null) return "lthr";
    if (a.hrmax !== null && a.rest !== null) return "hrr";
    if (a.hrmax !== null) return "max";
    return null;
  }

  /* ---------------------------------------------------------------- *
   * Zones
   *
   * Every zone carries `lo`/`hi` as unrounded bpm, plus `loSd` — the
   * standard deviation of that boundary, obtained by scaling the HRmax
   * standard deviation by the same fraction used to place the boundary.
   * A boundary at 80% of an HRmax known to +/-10 bpm is itself known
   * only to +/-8.
   * ---------------------------------------------------------------- */
  function zones(method, a, sport) {
    sport = SPORTS.indexOf(sport) >= 0 ? sport : "run";
    var z = [], i, lo, hi;

    if (method === "max") {
      if (a.hrmax === null) return { ok: false, need: "hrmax" };
      for (i = 0; i < 5; i++) {
        lo = PCT5[i][0] * a.hrmax;
        hi = PCT5[i][1] * a.hrmax;
        z.push({ n: i + 1, lo: lo, hi: hi, loSd: PCT5[i][0] * a.sd,
                 pct: Math.round(PCT5[i][0] * 100) + "\u2013" + Math.round(PCT5[i][1] * 100) + "%" });
      }
      return { ok: true, method: "max", sport: sport, zones: z,
               anchor: a.hrmax, anchorKind: "hrmax", floor: z[0].lo, ceil: a.hrmax };
    }

    if (method === "hrr") {
      if (a.hrmax === null) return { ok: false, need: "hrmax" };
      if (a.rest === null) return { ok: false, need: "rest" };
      var R = a.hrmax - a.rest;
      if (R <= 0) return { ok: false, need: "reserve" };
      for (i = 0; i < 5; i++) {
        lo = a.rest + PCT5[i][0] * R;
        hi = a.rest + PCT5[i][1] * R;
        z.push({ n: i + 1, lo: lo, hi: hi, loSd: PCT5[i][0] * a.sd,
                 pct: Math.round(PCT5[i][0] * 100) + "\u2013" + Math.round(PCT5[i][1] * 100) + "%" });
      }
      return { ok: true, method: "hrr", sport: sport, zones: z,
               anchor: R, anchorKind: "reserve", floor: z[0].lo, ceil: a.hrmax };
    }

    if (method === "lthr") {
      var L = lthrFor(a, sport);
      if (L === null) return { ok: false, need: "lthr" };
      var m = FRIEL[sport], b = m.bounds;
      var edges = [null, b[0], b[1], b[2], b[3], m.top];
      for (i = 0; i < 5; i++) {
        z.push({
          n: i + 1,
          lo: i === 0 ? null : edges[i] * L,
          hi: i === 4 ? m.top * L : edges[i + 1] * L,
          loSd: 0,
          pct: m.labels[i],
          open: i === 0 || i === 4
        });
      }
      return { ok: true, method: "lthr", sport: sport, zones: z,
               anchor: L, anchorKind: "lthr", floor: null, ceil: m.top * L,
               lthrFallback: lthrIsFallback(a, sport) };
    }

    return { ok: false, need: "method" };
  }

  /* Friel's 5a / 5b / 5c in bpm. */
  function zone5Split(lthr) {
    if (!isNum(lthr)) return [];
    return Z5_SPLIT.map(function (s) {
      return { key: s.key, lo: round(s.lo * lthr), hi: s.hi === null ? null : round(s.hi * lthr) };
    });
  }

  /* ---------------------------------------------------------------- *
   * Method comparison
   *
   * The spread at the Zone 4 floor is the most informative number the tool
   * produces: it says how precisely a boundary can be known at all.
   * ---------------------------------------------------------------- */
  function compare(a, sport) {
    var rows = METHODS.map(function (m) {
      var r = zones(m, a, sport);
      if (!r.ok) return { method: m, ok: false, need: r.need };
      return {
        method: m, ok: true,
        anchor: r.anchor, anchorKind: r.anchorKind,
        z2: [r.zones[1].lo, r.zones[1].hi],
        z4: [r.zones[3].lo, r.zones[3].hi],
        z4floor: r.zones[3].lo
      };
    });
    var floors = rows.filter(function (r) { return r.ok; }).map(function (r) { return r.z4floor; });
    return {
      rows: rows,
      spread: floors.length > 1 ? Math.max.apply(null, floors) - Math.min.apply(null, floors) : 0,
      count: floors.length
    };
  }

  /* ---------------------------------------------------------------- *
   * Sensitivity
   *
   * How far a boundary moves when the anchor is wrong by `delta` bpm.
   * For an estimated HRmax the honest default delta is one standard
   * deviation; for a measured LTHR it is the repeatability of a
   * well-executed 30-minute test.
   * ---------------------------------------------------------------- */
  function defaultDelta(a, method) {
    if (method === "lthr") return 3;
    return a.estimated ? a.sd : 2;
  }

  function shiftAnchor(a, method, delta, sport) {
    var b = Object.assign({}, a);
    if (method === "lthr") {
      if (sport === "bike" && a.lthrBike !== null) b.lthrBike = a.lthrBike + delta;
      else b.lthr = a.lthr + delta;
    } else b.hrmax = a.hrmax + delta;
    return b;
  }

  function sensitivity(a, method, sport, delta) {
    var base = zones(method, a, sport);
    if (!base.ok) return { ok: false, need: base.need };
    if (!isNum(delta)) delta = defaultDelta(a, method);

    var lo = zones(method, shiftAnchor(a, method, -delta, sport), sport);
    var hi = zones(method, shiftAnchor(a, method, +delta, sport), sport);

    var bands = base.zones.map(function (z, i) {
      if (z.lo === null) return { n: z.n, lo: null, hi: null, width: 0 };
      return {
        n: z.n,
        lo: lo.zones[i].lo,
        hi: hi.zones[i].lo,
        width: hi.zones[i].lo - lo.zones[i].lo
      };
    });

    var z4 = bands[3];
    var z4width = base.zones[3].hi - base.zones[3].lo;

    return {
      ok: true,
      delta: delta,
      bands: bands,
      z4floor: { base: base.zones[3].lo, lo: z4.lo, hi: z4.hi, window: z4.width },
      z4width: z4width,
      /* How much of Zone 4's width the boundary's own uncertainty eats. */
      ratio: z4width > 0 ? z4.width / z4width : 0,
      /* True when the uncertainty in where Zone 4 starts is as wide as
       * Zone 4 itself — the point at which the boundary stops being one. */
      boundaryWiderThanZone: z4.width >= z4width
    };
  }

  /* ---------------------------------------------------------------- *
   * Weekly planner
   *
   * Turns weekly hours into minutes per intensity bucket. The session
   * estimate divides hard minutes by a typical quality-session dose, so it
   * is a coaching heuristic rather than a measured quantity.
   * ---------------------------------------------------------------- */
  var HARD_SESSION_MINUTES = 25;

  function planWeek(totalMinutes, modelKey) {
    var m = MODELS[modelKey] || MODELS.polarized;
    if (!isNum(totalMinutes) || totalMinutes <= 0) {
      return { ok: false, need: "minutes" };
    }
    var easy = totalMinutes * m.easy;
    var moderate = totalMinutes * m.moderate;
    var hard = totalMinutes * m.hard;
    return {
      ok: true,
      model: modelKey in MODELS ? modelKey : "polarized",
      total: totalMinutes,
      easy: easy, moderate: moderate, hard: hard,
      share: { easy: m.easy, moderate: m.moderate, hard: m.hard },
      hardSessions: Math.max(1, Math.round(hard / HARD_SESSION_MINUTES))
    };
  }

  /* ---------------------------------------------------------------- *
   * Input validation
   *
   * Returns notes rather than throwing. Severity is "error" when the
   * numbers cannot all be true, "warn" when they are unusual enough to
   * suggest a typo or a bad test, and "info" for context worth knowing.
   * ---------------------------------------------------------------- */
  function validate(a) {
    var out = [];
    function add(level, code, data) { out.push({ level: level, code: code, data: data || {} }); }

    if (a.rest !== null && a.hrmax !== null && a.rest >= a.hrmax) {
      add("error", "rest_above_max", { rest: a.rest, hrmax: a.hrmax });
    }
    if (a.lthr !== null && a.hrmax !== null && a.lthr >= a.hrmax) {
      add("error", "lthr_above_max", { lthr: a.lthr, hrmax: a.hrmax });
    }
    if (a.lthr !== null && a.rest !== null && a.lthr <= a.rest) {
      add("error", "lthr_below_rest", { lthr: a.lthr, rest: a.rest });
    }

    if (a.lthr !== null && a.hrmax !== null && a.lthr < a.hrmax) {
      var ratio = a.lthr / a.hrmax;
      if (ratio < 0.80) add("warn", "lthr_ratio_low", { ratio: ratio });
      else if (ratio > 0.95) add("warn", "lthr_ratio_high", { ratio: ratio });
      else add("info", "lthr_ratio_ok", { ratio: ratio });
    }

    if (a.lthr !== null && a.lthrBike !== null && a.lthrBike >= a.lthr) {
      add("warn", "bike_lthr_not_lower", { run: a.lthr, bike: a.lthrBike });
    }
    if (a.rest !== null && a.rest > 80) add("warn", "rest_high", { rest: a.rest });
    if (a.rest !== null && a.rest < 32) add("warn", "rest_low", { rest: a.rest });

    /* A tested HRmax far from its age prediction is worth surfacing: it is
     * usually real, but a strap artefact spike looks exactly like this. */
    if (a.tested !== null && a.estimate !== null && a.formula.sd > 0) {
      var sigma = (a.tested - a.estimate) / a.formula.sd;
      if (Math.abs(sigma) >= 2) {
        add("info", "tested_far_from_estimate",
            { sigma: sigma, tested: a.tested, estimate: a.estimate, formula: a.formula.label });
      }
    }

    /* 220 - age reproduces exactly when the tested value is the default. */
    if (a.tested !== null && a.age !== null && a.tested === 220 - a.age) {
      add("warn", "tested_equals_fox", { age: a.age, tested: a.tested });
    }

    if (a.hrmax !== null && (a.hrmax < 140 || a.hrmax > 220)) {
      add("warn", "hrmax_unusual", { hrmax: a.hrmax });
    }
    if (a.age !== null && (a.age < 12 || a.age > 90)) {
      add("warn", "age_unusual", { age: a.age });
    }

    return out;
  }

  /* ---------------------------------------------------------------- *
   * Watch setup
   *
   * Garmin Connect takes five custom zones as the floor of each zone, in
   * bpm. Returning exactly those five numbers saves the athlete deriving
   * them by hand and mistyping one.
   * ---------------------------------------------------------------- */
  function watchZones(method, a, sport) {
    sport = SPORTS.indexOf(sport) >= 0 ? sport : "run";
    var r = zones(method, a, sport);
    if (!r.ok) return { ok: false, need: r.need };
    var floors = r.zones.map(function (z, i) {
      /* Zone 1 is open below; Garmin wants a number, so use the resting
       * heart rate when known and the model's own floor otherwise. */
      if (z.lo === null) return a.rest !== null ? round(a.rest) : round(0.50 * (a.hrmax || a.lthr));
      return round(z.lo);
    });
    return {
      ok: true,
      method: r.method,
      floors: floors,
      max: round(a.hrmax !== null ? a.hrmax : r.ceil),
      /* Garmin's own "% of" setting that matches this method, where one does. */
      basis: method === "max" ? "%HRmax" : method === "hrr" ? "%HRR" : "custom bpm"
    };
  }

  /* ---------------------------------------------------------------- *
   * Rounded view
   *
   * The display contract in one place: zone N runs from round(lo) to
   * round(next lo) - 1, so the printed ranges are contiguous with no gap
   * and no overlap. Everything that renders a table uses this.
   * ---------------------------------------------------------------- */
  function rounded(result) {
    if (!result.ok) return result;
    var zs = result.zones;
    return zs.map(function (z, i) {
      var loR = z.lo === null ? null : round(z.lo);
      var next = i < zs.length - 1 ? round(zs[i + 1].lo) : null;
      var hiR = next !== null ? next - 1 : round(z.hi);
      return {
        n: z.n,
        lo: loR,
        hi: hiR,
        open: !!z.open,
        pct: z.pct,
        sd: z.loSd ? round(z.loSd) : 0
      };
    });
  }


  /* ---------------------------------------------------------------- *
   * Anchor quality and what would improve it
   *
   * Deliberately NOT a single score. A composite number would be exactly
   * the false precision this tool exists to argue against, so the three
   * things that actually matter are reported separately:
   *
   *   anchor  - which quantity the zones rest on, and how apt it is
   *   source  - measured or estimated
   *   error   - how many bpm the Zone 4 floor could move, computed
   *
   * `steps` is what to do next, strongest first, with the boundary error
   * before and after where that can honestly be computed.
   * ---------------------------------------------------------------- */
  var ANCHOR_RANK = { lthr: "best", hrr: "fair", max: "weak" };

  function boundaryError(a, method, sport) {
    var s = sensitivity(a, method, sport);
    return s.ok ? s.z4floor.window : null;
  }

  /* A hypothetical athlete, for "what would this be worth". */
  function withChange(a, change) {
    var input = {
      age: a.age, sex: a.sex, rest: a.rest, lthr: a.lthr, lthrBike: a.lthrBike,
      tested: a.tested, formula: a.formulaKey
    };
    Object.keys(change).forEach(function (k) { input[k] = change[k]; });
    return resolve(input);
  }

  /* Two different things can be wrong with a setup, and conflating them
   * produces bad advice. A tighter window around the wrong anchor is not
   * an improvement, so each step is labelled:
   *
   *   validity  - moves the zones onto a better anchor
   *   precision - shrinks the boundary error on the anchor already in use
   *   upkeep    - nothing to fix; keep it current
   *   blocked   - not enough data to compute anything
   *
   * Only precision steps carry a before/after in bpm, because the window
   * is comparable only within one anchor.
   */
  var ANCHOR_ORDER = { max: 0, hrr: 1, lthr: 2 };

  function nextSteps(a, method, sport) {
    sport = SPORTS.indexOf(sport) >= 0 ? sport : "run";
    var now = boundaryError(a, method, sport);
    var steps = [];

    if (a.hrmax === null && a.lthr === null) {
      return {
        anchor: method, anchorRank: ANCHOR_RANK[method] || null,
        measured: false, error: null,
        steps: [{ code: "add_age", kind: "blocked", from: null, to: null }]
      };
    }

    /* Validity: is this the right quantity to anchor on at all?
     * A better anchor the athlete already has the data for outranks going
     * and measuring something new. */
    var best = bestMethod(a);
    if (best && ANCHOR_ORDER[best] > ANCHOR_ORDER[method]) {
      steps.push({ code: "switch_anchor", kind: "validity", from: method, to: best });
    }
    if (a.lthr === null && a.lthrBike === null) {
      steps.push({ code: "test_lthr", kind: "validity", from: method, to: "lthr" });
    }
    if (sport === "bike" && lthrIsFallback(a, sport)) {
      steps.push({ code: "test_lthr_bike", kind: "precision", from: "lthr", to: "lthr" });
    }
    if (a.rest === null && method === "max") {
      steps.push({ code: "measure_rest", kind: "validity", from: "max", to: "hrr" });
    }

    /* Precision: the anchor is right, the number behind it is a guess. */
    if (a.estimated && a.hrmax !== null && method !== "lthr") {
      var tested = withChange(a, { tested: a.hrmax });
      steps.push({
        code: "test_hrmax", kind: "precision", from: method, to: method,
        bpmNow: now, bpmAfter: boundaryError(tested, method, sport)
      });
    } else if (a.estimated && a.hrmax !== null && method === "lthr") {
      /* On %LTHR the estimated HRmax is not in the critical path, so this
       * buys nothing here — but it does unlock an honest comparison. */
      steps.push({ code: "test_hrmax_optional", kind: "upkeep", from: method, to: method });
    }

    if (steps.filter(function (x) { return x.kind !== "upkeep"; }).length === 0) {
      steps.unshift({ code: "retest", kind: "upkeep", from: method, to: method,
                      bpmNow: now, bpmAfter: now });
    }

    /* Validity first, ordered by how far it moves the anchor; then the
     * largest precision gain; upkeep last. */
    var rank = { validity: 0, precision: 1, upkeep: 2, blocked: 3 };
    steps.sort(function (x, y) {
      if (rank[x.kind] !== rank[y.kind]) return rank[x.kind] - rank[y.kind];
      if (x.kind === "validity") {
        return (ANCHOR_ORDER[y.to] - ANCHOR_ORDER[y.from]) - (ANCHOR_ORDER[x.to] - ANCHOR_ORDER[x.from]);
      }
      if (x.kind === "precision") return (y.bpmNow - y.bpmAfter) - (x.bpmNow - x.bpmAfter);
      return 0;
    });

    return {
      anchor: method,
      anchorRank: ANCHOR_RANK[method] || null,
      measured: method === "lthr" ? a.lthr !== null : !a.estimated,
      error: now,
      steps: steps
    };
  }

  return {
    FORMULAS: FORMULAS,
    PCT5: PCT5,
    FRIEL: FRIEL,
    MODELS: MODELS,
    METHODS: METHODS,
    SPORTS: SPORTS,
    HARD_SESSION_MINUTES: HARD_SESSION_MINUTES,
    pickFormula: pickFormula,
    resolve: resolve,
    bestMethod: bestMethod,
    zones: zones,
    zone5Split: zone5Split,
    compare: compare,
    sensitivity: sensitivity,
    defaultDelta: defaultDelta,
    planWeek: planWeek,
    validate: validate,
    watchZones: watchZones,
    lthrFor: lthrFor,
    lthrIsFallback: lthrIsFallback,
    nextSteps: nextSteps,
    boundaryError: boundaryError,
    ANCHOR_RANK: ANCHOR_RANK,
    ANCHOR_ORDER: ANCHOR_ORDER,
    rounded: rounded,
    round: round,
    clamp: clamp
  };
});
