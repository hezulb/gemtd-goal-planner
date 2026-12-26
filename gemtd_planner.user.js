// ==UserScript==
// @name         GemTD Goal Planner (Read-Only)
// @namespace    https://www.gemtowerdefense.com/
// @version      1.4.1
// @author       hezulb
// @license      MIT
// @homepageURL  https://github.com/hezulb/gemtd-goal-planner
// @supportURL   https://github.com/hezulb/gemtd-goal-planner/issues
// @updateURL    https://raw.githubusercontent.com/hezulb/gemtd-goal-planner/main/gemtd_planner.user.js
// @downloadURL  https://raw.githubusercontent.com/hezulb/gemtd-goal-planner/main/gemtd_planner.user.js
// @description  Clean, fast, user-configured Goal Planner for Gem Tower Defense (Classic & Season 3): exact 1-step downgrade & combine matcher, custom 1T vs Multi-Turn target priorities, max pending sets cap, exact Repick & Gem Contract hit odds, and SVG board highlights. 100% read-only.
// @match        https://www.gemtowerdefense.com/*
// @match        http://www.gemtowerdefense.com/*
// @grant        none
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';

  const IS_BROWSER = typeof window !== 'undefined' && typeof document !== 'undefined';
  if (IS_BROWSER) {
    if (window.__GTP_MOUNTED__) return;
    window.__GTP_MOUNTED__ = true;
  }

  const SCRIPT_VERSION = '1.4.1';

  // =========================================================================
  // 1. CORE DATA, CONSTANTS & RECIPES
  //    Internal quality: 0=Chipped .. 4=Perfect, 5=Great
  //    UI display:       1-indexed (1X..6X)
  // =========================================================================
  const QUAL = Object.freeze({
    CHIPPED: 0,
    FLAWED: 1,
    NORMAL: 2,
    FLAWLESS: 3,
    PERFECT: 4,
    GREAT: 5,
  });

  const ACTION_RANK = Object.freeze({
    PARAGON: 55,
    GREAT_OPAL: 54,
    GREAT_GEM: 50,
    SPECIAL_1T: 46,
    SLATE_1T: 45,
    COMPLETE: 40,
    ADVANCE_BASE: 25,
    START_TOP: 18,
    START_SLATE: 16,
    START_OTHER: 14,
  });

  const GEM_CODES = ['A', 'Q', 'D', 'E', 'O', 'R', 'S', 'T'];
  const GEM_TO_IDX = Object.freeze({ A: 0, Q: 1, D: 2, E: 3, O: 4, R: 5, S: 6, T: 7 });
  const GEMS = Object.freeze({
    A: { name: 'Amethyst',   color: '#c084fc' },
    Q: { name: 'Aquamarine', color: '#38bdf8' },
    D: { name: 'Diamond',    color: '#e2e8f0' },
    E: { name: 'Emerald',    color: '#4ade80' },
    O: { name: 'Opal',       color: '#fbbf24' },
    R: { name: 'Ruby',       color: '#f87171' },
    S: { name: 'Sapphire',   color: '#60a5fa' },
    T: { name: 'Topaz',      color: '#facc15' },
  });

  const CHANCE_TABLE = [
    [1.00, 0.00, 0.00, 0.00, 0.00], // Lv 0
    [0.70, 0.30, 0.00, 0.00, 0.00], // Lv 1
    [0.60, 0.30, 0.10, 0.00, 0.00], // Lv 2
    [0.50, 0.30, 0.20, 0.00, 0.00], // Lv 3
    [0.40, 0.30, 0.20, 0.10, 0.00], // Lv 4
    [0.30, 0.30, 0.30, 0.10, 0.00], // Lv 5
    [0.20, 0.30, 0.30, 0.20, 0.00], // Lv 6
    [0.10, 0.30, 0.30, 0.30, 0.00], // Lv 7
    [0.00, 0.30, 0.30, 0.30, 0.10], // Lv 8
  ];

  // 0-indexed ingredient keys ('0X'=1X .. '4X'=5X)
  const SPECIALS = [
    { id: 'black_opal',   name: 'Black Opal',        ing: ['4O', '3D', '2Q'] },
    { id: 'gold',         name: 'Egyptian Gold',     ing: ['4A', '3A', '1D'] },
    { id: 'dark_emerald', name: 'Enchanted Emerald', ing: ['4E', '3S', '1T'] },
    { id: 'pink_diamond', name: 'Pink Diamond',      ing: ['4D', '2T', '2D'] },
    { id: 'tourmaline',   name: 'Paraiba',           ing: ['4Q', '3O', '1E', '1Q'] },
    { id: 'blood_stone',  name: 'Blood Stone',       ing: ['4R', '3Q', '2A'] },
    { id: 'uranium',      name: 'Uranium',           ing: ['4T', '2S', '1O'] },
    { id: 'yellow_saph',  name: 'Yellow Sapphire',   ing: ['4S', '3T', '3R'] },
    { id: 'jade',         name: 'Jade',              ing: ['2E', '2O', '1S'] },
    { id: 'red_crystal',  name: 'Red Crystal',       ing: ['3E', '2R', '1A'] },
    { id: 'star_ruby',    name: 'Star Ruby',         ing: ['1R', '0R', '0A'] },
    { id: 'malachite',    name: 'Malachite',         ing: ['0O', '0E', '0Q'] },
    { id: 'silver',       name: 'Silver Knight',     ing: ['0T', '0D', '0S'] },
  ];

  const BASE_SLATES = [
    { id: 'hold',      name: 'Hold',      core: '2T', alts: ['1A', '1S'],       combo: 'ancient' },
    { id: 'air',       name: 'Air',       core: '2A', alts: ['1E', '1O', '1R'], combo: 'ancient' },
    { id: 'opal_vein', name: 'Opal Vein', core: '2O', alts: ['1R', '1T'],       combo: 'wraith' },
    { id: 'slow',      name: 'Slow',      core: '2S', alts: ['1Q', '1D', '1E'], combo: 'wraith' },
    { id: 'spell',     name: 'Spell',     core: '2Q', alts: ['1A', '1D'],       combo: 'elder' },
    { id: 'poison',    name: 'Poison',    core: '2E', alts: ['1Q', '1O', '1T'], combo: 'elder' },
    { id: 'damage',    name: 'Damage',    core: '2D', alts: ['1O', '1S'],       combo: 'viper' },
    { id: 'range',     name: 'Range',     core: '2R', alts: ['1A', '1R', '1T'], combo: 'viper' },
  ];

  const COMBO_SLATES = [
    { id: 'ancient', name: 'Ancient Slate', needs: ['hold', 'air'] },
    { id: 'wraith',  name: 'Wraith Slate',  needs: ['opal_vein', 'slow'] },
    { id: 'elder',   name: 'Elder Slate',   needs: ['spell', 'poison'] },
    { id: 'viper',   name: 'Viper Slate',   needs: ['damage', 'range'] },
  ];

  const BASE_SLATE_BY_ID = Object.fromEntries(BASE_SLATES.map(s => [s.id, s]));

  // Key & formatting helpers
  const makeKey = (q, g) => `${q}${g}`;
  const keyQual = (k) => k.charCodeAt(0) - 48;
  const parseKey = (k) => (!k || k.length < 2) ? null : { q: keyQual(k), g: k[1] };
  const dispKey = (k) => {
    const p = parseKey(k);
    return p ? `${p.q + 1}${p.g}` : String(k || '');
  };
  const jumpNeedForMode = (mode) => (mode === 'classic' ? 4 : 3);
  const escHtml = (s) => String(s ?? '').replace(/[&<>"']/g, ch => (
    ch === '&' ? '&amp;' : ch === '<' ? '&lt;' : ch === '>' ? '&gt;' : ch === '"' ? '&quot;' : '&#39;'
  ));

  function parseReqList(arr) {
    const q = new Int8Array(arr.length);
    const g = new Int8Array(arr.length);
    for (let i = 0; i < arr.length; i++) {
      q[i] = keyQual(arr[i]);
      g[i] = GEM_TO_IDX[arr[i][1]];
    }
    return { q, g, len: arr.length };
  }

  // Pre-parse recipe lookup tables for zero-allocation fastMode MC evaluation
  for (const sp of SPECIALS) {
    sp._req = parseReqList(sp.ing);
    sp._sortedIng = sp.ing.slice().sort((a, b) => keyQual(b) - keyQual(a));
    sp._sortedReq = parseReqList(sp._sortedIng);
    sp._hasPerfect = sp.ing.some(k => keyQual(k) === QUAL.PERFECT);
  }
  for (const bs of BASE_SLATES) {
    bs._pairs = bs.alts.map(alt => parseReqList([bs.core, alt]));
  }
  for (const cs of COMBO_SLATES) {
    const s1 = BASE_SLATE_BY_ID[cs.needs[0]];
    const s2 = BASE_SLATE_BY_ID[cs.needs[1]];
    cs._quads = [];
    for (const a of s1.alts) {
      for (const b of s2.alts) {
        cs._quads.push(parseReqList([s1.core, a, s2.core, b]));
      }
    }
  }

  function toCounts(arr) {
    const c = Object.create(null);
    if (!arr) return c;
    for (let i = 0; i < arr.length; i++) c[arr[i]] = (c[arr[i]] || 0) + 1;
    return c;
  }

  function resolveProbs(state) {
    if (Array.isArray(state.liveProbs) && state.liveProbs.length === 5) return state.liveProbs;
    return CHANCE_TABLE[Math.max(0, Math.min(8, state.chanceLevel || 0))];
  }

  // =========================================================================
  // 2. USER GOAL CONFIGURATION (Persisted in localStorage)
  // =========================================================================
  const STORAGE_KEY = 'gemtd_goal_planner_cfg_v1';
  const VALID_MODES = new Set(['off', '1t', 'multi_perf', 'multi']);

  function buildDefaultConfig() {
    const targets = {
      paragon: { mode: '1t', tier: 1 },
      '6O': { mode: '1t', tier: 1 },
      '6D': { mode: '1t', tier: 1 },
      '6E': { mode: '1t', tier: 1 },
      '6A': { mode: '1t', tier: 2 },
      '6R': { mode: '1t', tier: 2 },
      '6S': { mode: '1t', tier: 2 },
      '6Q': { mode: '1t', tier: 3 },
      '6T': { mode: '1t', tier: 3 },
      slate_ancient: { mode: '1t',    tier: 1 },
      slate_wraith:  { mode: '1t',    tier: 1 },
      slate_viper:   { mode: 'multi', tier: 1 },
      slate_elder:   { mode: '1t',    tier: 3 },
      sp_black_opal:   { mode: 'multi',      tier: 2 },
      sp_gold:         { mode: 'multi',      tier: 1 },
      sp_dark_emerald: { mode: 'multi',      tier: 1 },
      sp_pink_diamond: { mode: 'multi_perf', tier: 1 },
      sp_tourmaline:   { mode: 'multi',      tier: 2 },
      sp_blood_stone:  { mode: '1t',         tier: 2 },
      sp_uranium:      { mode: '1t',         tier: 2 },
      sp_yellow_saph:  { mode: 'multi',      tier: 2 },
      sp_jade:         { mode: 'multi',      tier: 1 },
      sp_red_crystal:  { mode: 'multi',      tier: 2 },
      sp_star_ruby:    { mode: '1t',         tier: 2 },
      sp_malachite:    { mode: '1t',         tier: 3 },
      sp_silver:       { mode: '1t',         tier: 2 },
    };
    return { maxPending: 3, autoFinishBoardPartials: true, targets };
  }

  function loadConfig() {
    const def = buildDefaultConfig();
    if (!IS_BROWSER) return def;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return def;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return def;
      const merged = {
        maxPending: Math.max(1, Math.min(5, Number(parsed.maxPending) || def.maxPending)),
        autoFinishBoardPartials: parsed.autoFinishBoardPartials !== false,
        targets: Object.assign({}, def.targets),
      };
      if (parsed.targets && typeof parsed.targets === 'object') {
        for (const k of Object.keys(def.targets)) {
          const saved = parsed.targets[k];
          if (saved && typeof saved === 'object') {
            merged.targets[k] = {
              mode: VALID_MODES.has(saved.mode) ? saved.mode : def.targets[k].mode,
              tier: Math.max(1, Math.min(3, Number(saved.tier) || def.targets[k].tier)),
            };
          }
        }
      }
      return merged;
    } catch (_) {
      return def;
    }
  }

  function saveConfig(cfg) {
    if (!IS_BROWSER) return;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg)); } catch (_) {}
  }

  const TARGET_CATALOG = [
    { group: 'Apex & Great Gems (1T)', items: [
      { id: 'paragon', label: 'Paragon (3×5X)', allowMulti: false },
      ...GEM_CODES.map(g => ({
        id: `6${g}`,
        label: `6${g} Great ${g === 'Q' ? 'Aqua' : GEMS[g].name}`,
        allowMulti: false,
      })),
    ]},
    { group: 'Combo Slates', items: COMBO_SLATES.map(c => ({ id: `slate_${c.id}`, label: c.name, allowMulti: true })) },
    { group: 'Specials', items: SPECIALS.map(s => ({ id: `sp_${s.id}`, label: s.name, allowMulti: true, allowMultiPerf: s._hasPerfect })) },
  ];

  // =========================================================================
  // 3. EXACT 1-STEP DOWNGRADE & COMBINATION ENGINE
  // =========================================================================
  const _fUsed = new Uint8Array(8);
  const _fpQ = new Int8Array(8);
  const _fpG = new Int8Array(8);
  const _fc5 = new Uint8Array(8);
  const _fc4 = new Uint8Array(8);
  const _fastRes = { hasAny: false, hasP1: false, has1T: false, hasFinish: false, bestTier: 99, bestAction: 0 };

  // Zero-allocation backtracking existence check (0 or 1 downgrade per pick) for fastMode MC
  function canMatchFastBt(pQ, pG, n, rQ, rG, m, j) {
    if (j === m) return true;
    const qn = rQ[j], gn = rG[j];
    for (let i = 0; i < n; i++) {
      if (!_fUsed[i] && pG[i] === gn && (pQ[i] === qn || pQ[i] === qn + 1)) {
        _fUsed[i] = 1;
        if (canMatchFastBt(pQ, pG, n, rQ, rG, m, j + 1)) return true;
        _fUsed[i] = 0;
      }
    }
    return false;
  }

  function canMatchFast(pQ, pG, n, rQ, rG, m) {
    if (m > n) return false;
    if (m === 1) {
      const qn = rQ[0], gn = rG[0];
      for (let i = 0; i < n; i++) {
        if (pG[i] === gn && (pQ[i] === qn || pQ[i] === qn + 1)) return true;
      }
      return false;
    }
    for (let i = 0; i < n; i++) _fUsed[i] = 0;
    return canMatchFastBt(pQ, pG, n, rQ, rG, m, 0);
  }

  // Zero-alloc check: can picks produce single kept gem (qn, gn) via:
  // exact (1x qn), 2x combine (qn-1), 3x/4x jump-combine (qn-2 with optional 1-step dg from qn-1), or 1-step dg (qn+1)
  function canProduceSingleFast(pQ, pG, n, qn, gn, jumpNeed = 3) {
    let cPrev = 0, cPrev2 = 0;
    for (let i = 0; i < n; i++) {
      if (pG[i] !== gn) continue;
      const q = pQ[i];
      if (q === qn || (qn < QUAL.PERFECT && q === qn + 1)) return true;
      if (qn >= 1 && q === qn - 1) { if (++cPrev >= 2) return true; }
      else if (qn >= 2 && q === qn - 2) { cPrev2++; }
    }
    return qn >= 2 && (cPrev2 + cPrev) >= jumpNeed;
  }

  // Backtracking matcher: match every key in `reqs` to distinct indices in `picks`
  // with 0 or 1 downgrade each (honoring `canDg` lock for already-downgraded picks).
  function matchPicksExactOrDg(picks, reqs, canDg = null) {
    const n = picks.length, m = reqs.length;
    if (m > n) return null;
    const pQ = new Int8Array(n);
    const pG = new Array(n);
    for (let i = 0; i < n; i++) { pQ[i] = keyQual(picks[i]); pG[i] = picks[i][1]; }
    const rQ = new Int8Array(m);
    const rG = new Array(m);
    for (let j = 0; j < m; j++) { rQ[j] = keyQual(reqs[j]); rG[j] = reqs[j][1]; }

    let best = null;
    const used = new Uint8Array(n);
    const curIdx = new Array(m);
    const curDgs = [];

    function bt(j, dgCount) {
      if (best && dgCount >= best.dgCount) return;
      if (j === m) {
        best = { dgCount, usedIdx: curIdx.slice(), dgs: curDgs.slice() };
        return;
      }
      const qNeed = rQ[j], gNeed = rG[j];
      for (let step = 0; step <= 1; step++) {
        if (best && dgCount + step >= best.dgCount) break;
        const qWant = qNeed + step;
        for (let i = 0; i < n; i++) {
          if (used[i]) continue;
          if (step === 1 && canDg && canDg[i] === false) continue;
          if (pG[i] === gNeed && pQ[i] === qWant) {
            used[i] = 1;
            curIdx[j] = i;
            if (step === 1) curDgs.push({ idx: i, from: picks[i], to: reqs[j] });
            bt(j + 1, dgCount + step);
            if (step === 1) curDgs.pop();
            used[i] = 0;
            if (best && best.dgCount === 0) return;
          }
        }
      }
    }
    bt(0, 0);
    return best;
  }

  // Full matcher for producing a single kept gem `req` on board:
  // Priority: exact > 2x (q-1)->q > 3x/4x (q-2)->q (with eligible 1-step dg from q-1) > 1-step dg (q+1)->q
  function matchSingleKeep(picks, req, jumpNeed = 3, canDg = null) {
    const p = parseKey(req);
    if (!p) return null;
    const { q, g } = p;

    // 1. Exact
    const exactIdx = picks.indexOf(req);
    if (exactIdx >= 0) {
      return { mode: 'exact', pickKeys: [req], pickIndices: [exactIdx], dgs: [], actionTxt: `Keep ${dispKey(req)}`, badgePrefix: '' };
    }

    // 2. Any 2x combine upgrade: 2x (q-1) -> q
    const prevIdx = [], prevDgIdx = [];
    const kPrev = q >= 1 ? makeKey(q - 1, g) : null;
    if (kPrev && q <= QUAL.PERFECT) {
      for (let i = 0; i < picks.length; i++) {
        if (picks[i] === kPrev) {
          prevIdx.push(i);
          if (!canDg || canDg[i] !== false) prevDgIdx.push(i);
        }
      }
      if (prevIdx.length >= 2) {
        return {
          mode: 'combine2',
          pickKeys: [kPrev, kPrev],
          pickIndices: prevIdx.slice(0, 2),
          dgs: [],
          actionTxt: `Combine 2× ${dispKey(kPrev)} → ${dispKey(req)}`,
          badgePrefix: 'COMBINE → ',
        };
      }
    }

    // 3. Double-jump combine: 3x (Season 3) or 4x (Classic) of (q-2) -> q, with eligible 1-step dg from (q-1)
    if (q >= 2 && q <= QUAL.PERFECT) {
      const kPrev2 = makeKey(q - 2, g);
      const prev2Idx = [];
      for (let i = 0; i < picks.length; i++) if (picks[i] === kPrev2) prev2Idx.push(i);
      if (prev2Idx.length + prevDgIdx.length >= jumpNeed) {
        const take2 = Math.min(prev2Idx.length, jumpNeed);
        const needDg = Math.max(0, jumpNeed - take2);
        const dgs = [];
        const pk = [];
        const pIdx = [];
        for (let i = 0; i < take2; i++) { pk.push(kPrev2); pIdx.push(prev2Idx[i]); }
        for (let d = 0; d < needDg; d++) {
          dgs.push({ idx: prevDgIdx[d], from: kPrev, to: kPrev2 });
          pk.push(kPrev);
          pIdx.push(prevDgIdx[d]);
        }
        const pre = needDg > 0 ? `Downgrade ${needDg}× ${dispKey(kPrev)}↓${dispKey(kPrev2)} → ` : '';
        return {
          mode: 'combineJump',
          pickKeys: pk,
          pickIndices: pIdx,
          dgs,
          actionTxt: `${pre}Combine ${jumpNeed}× ${dispKey(kPrev2)} → ${dispKey(req)}`,
          badgePrefix: needDg > 0 ? 'DG+COMBINE → ' : 'COMBINE → ',
        };
      }
    }

    // 4. 1-step Downgrade (q+1) -> q (only on eligible picks)
    if (q <= QUAL.FLAWLESS) {
      const kNext = makeKey(q + 1, g);
      for (let i = 0; i < picks.length; i++) {
        if (picks[i] === kNext && (!canDg || canDg[i] !== false)) {
          return {
            mode: 'dg',
            pickKeys: [kNext],
            pickIndices: [i],
            dgs: [{ idx: i, from: kNext, to: req }],
            actionTxt: `Downgrade ${dispKey(kNext)}↓${dispKey(req)}`,
            badgePrefix: 'DG → ',
          };
        }
      }
    }
    return null;
  }

  function detectPendingSets(boardCounts, boardSlates, config) {
    const pending = [];
    for (const sp of SPECIALS) {
      const tCfg = config.targets[`sp_${sp.id}`];
      if (!tCfg) continue;
      const have = [], missing = [];
      const tempCounts = Object.assign(Object.create(null), boardCounts);
      for (const req of sp.ing) {
        if ((tempCounts[req] || 0) > 0) {
          have.push(req);
          tempCounts[req]--;
        } else {
          missing.push(req);
        }
      }
      if (have.length === 0 || missing.length === 0) continue;
      const hasPerfStaged = have.some(k => keyQual(k) === QUAL.PERFECT);
      const isTracked = (tCfg.mode === 'multi') ||
        (tCfg.mode === 'multi_perf' && hasPerfStaged) ||
        (config.autoFinishBoardPartials && tCfg.mode !== 'off' && (have.length >= 2 || (have.length === 1 && hasPerfStaged && sp.ing.length === 3)));
      if (!isTracked) continue;
      pending.push({
        kind: 'special',
        targetId: `sp_${sp.id}`,
        id: sp.id,
        name: sp.name,
        tier: tCfg.tier,
        have,
        missing,
        total: sp.ing.length,
        isExplicitMulti: tCfg.mode === 'multi' || tCfg.mode === 'multi_perf',
      });
    }
    for (const cs of COMBO_SLATES) {
      const tCfg = config.targets[`slate_${cs.id}`];
      if (!tCfg || tCfg.mode === 'off') continue;
      const [s1, s2] = cs.needs;
      const has1 = boardSlates.includes(s1);
      const has2 = boardSlates.includes(s2);
      if (has1 !== has2) {
        const haveSlate = has1 ? s1 : s2;
        const needSlate = has1 ? s2 : s1;
        pending.push({
          kind: 'combo_slate',
          targetId: `slate_${cs.id}`,
          id: cs.id,
          name: cs.name,
          tier: tCfg.tier,
          have: [BASE_SLATE_BY_ID[haveSlate].name + ' Slate'],
          missingSlateId: needSlate,
          missing: [BASE_SLATE_BY_ID[needSlate].name + ' Slate'],
          total: 2,
          isExplicitMulti: tCfg.mode === 'multi',
        });
      }
    }
    pending.sort((a, b) => (a.tier - b.tier) || (a.missing.length - b.missing.length));
    return pending;
  }

  function compileFastPlan(boardSlates, config, pending, jumpNeed = 3) {
    const targets = config.targets;
    const parCfg = targets.paragon;
    const parTier = (parCfg && parCfg.mode !== 'off') ? parCfg.tier : 0;

    const greatList = [];
    for (let gi = 0; gi < 8; gi++) {
      const tCfg = targets[`6${GEM_CODES[gi]}`];
      if (tCfg && tCfg.mode !== 'off') {
        greatList.push({ gi, tier: tCfg.tier, rank: gi === GEM_TO_IDX.O ? ACTION_RANK.GREAT_OPAL : ACTION_RANK.GREAT_GEM });
      }
    }

    const sp1T = [];
    for (let si = 0; si < SPECIALS.length; si++) {
      const sp = SPECIALS[si];
      const tCfg = targets[`sp_${sp.id}`];
      if (tCfg && tCfg.mode !== 'off') sp1T.push({ req: sp._req, tier: tCfg.tier });
    }

    const cs1T = [];
    for (let ci = 0; ci < COMBO_SLATES.length; ci++) {
      const cs = COMBO_SLATES[ci];
      const tCfg = targets[`slate_${cs.id}`];
      if (tCfg && tCfg.mode !== 'off') cs1T.push({ quads: cs._quads, tier: tCfg.tier });
    }

    const pendSp = [];
    const pendSlate = [];
    const pendingSpecialIds = new Set();
    for (let pi = 0; pi < pending.length; pi++) {
      const p = pending[pi];
      if (p.kind === 'special') {
        pendingSpecialIds.add(p.id);
        pendSp.push({
          missReq: parseReqList(p.missing),
          tier: p.tier,
          advRank: ACTION_RANK.ADVANCE_BASE + (p.have.length * 2),
        });
      } else if (p.kind === 'combo_slate') {
        pendSlate.push({ pairs: BASE_SLATE_BY_ID[p.missingSlateId]._pairs, tier: p.tier });
      }
    }

    const startSp = [];
    const startSlate = [];
    if (pending.length < config.maxPending) {
      for (let si = 0; si < SPECIALS.length; si++) {
        const sp = SPECIALS[si];
        if (pendingSpecialIds.has(sp.id)) continue;
        const tCfg = targets[`sp_${sp.id}`];
        if (!tCfg || (tCfg.mode !== 'multi' && tCfg.mode !== 'multi_perf')) continue;
        startSp.push({ sr: sp._sortedReq, perfOnly: tCfg.mode === 'multi_perf', tier: tCfg.tier });
      }
      for (let ci = 0; ci < COMBO_SLATES.length; ci++) {
        const cs = COMBO_SLATES[ci];
        const tCfg = targets[`slate_${cs.id}`];
        if (!tCfg || tCfg.mode !== 'multi') continue;
        if (boardSlates.includes(cs.needs[0]) || boardSlates.includes(cs.needs[1])) continue;
        startSlate.push({
          pairs1: BASE_SLATE_BY_ID[cs.needs[0]]._pairs,
          pairs2: BASE_SLATE_BY_ID[cs.needs[1]]._pairs,
          tier: tCfg.tier,
        });
      }
    }

    return { parTier, greatList, sp1T, cs1T, pendSp, pendSlate, startSp, startSlate, jumpNeed };
  }

  function evaluatePlanFastCompiled(pQ, pG, n, cp) {
    for (let gi = 0; gi < 8; gi++) { _fc5[gi] = 0; _fc4[gi] = 0; }
    for (let i = 0; i < n; i++) {
      const q = pQ[i];
      if (q === QUAL.PERFECT) _fc5[pG[i]]++;
      else if (q === QUAL.FLAWLESS) _fc4[pG[i]]++;
    }

    let bestTier = 99, bestAction = 0, hasP1 = false, has1T = false, hasFinish = false, hasAny = false;
    const mark = (tier, actionRank, is1T, finishesPending) => {
      hasAny = true;
      if (tier === 1) hasP1 = true;
      if (is1T) has1T = true;
      if (finishesPending) hasFinish = true;
      if (tier < bestTier || (tier === bestTier && actionRank > bestAction)) {
        bestTier = tier;
        bestAction = actionRank;
      }
    };

    const jumpNeed = cp.jumpNeed;
    // 1. Paragon
    if (cp.parTier > 0) {
      for (let gi = 0; gi < 8; gi++) {
        if (_fc5[gi] >= 3) { mark(cp.parTier, ACTION_RANK.PARAGON, true, false); break; }
      }
    }
    // 2. Great Gems
    const greatList = cp.greatList;
    for (let i = 0; i < greatList.length; i++) {
      const gr = greatList[i];
      const gi = gr.gi;
      if (_fc5[gi] >= 2 || (_fc5[gi] + _fc4[gi] >= jumpNeed)) {
        mark(gr.tier, gr.rank, true, false);
      }
    }
    // 3. 1T Specials
    const sp1T = cp.sp1T;
    for (let i = 0; i < sp1T.length; i++) {
      const s = sp1T[i];
      if (canMatchFast(pQ, pG, n, s.req.q, s.req.g, s.req.len)) {
        mark(s.tier, ACTION_RANK.SPECIAL_1T, true, false);
      }
    }
    // 4. 1T Combo Slates
    const cs1T = cp.cs1T;
    for (let i = 0; i < cs1T.length; i++) {
      const c = cs1T[i];
      const quads = c.quads;
      for (let qi = 0; qi < quads.length; qi++) {
        const qr = quads[qi];
        if (canMatchFast(pQ, pG, n, qr.q, qr.g, 4)) {
          mark(c.tier, ACTION_RANK.SLATE_1T, true, false);
          break;
        }
      }
    }
    // 5. Complete or Advance Pending Sets
    const pendSp = cp.pendSp;
    for (let i = 0; i < pendSp.length; i++) {
      const ps = pendSp[i];
      const mr = ps.missReq;
      if (mr.len === 1) {
        if (canProduceSingleFast(pQ, pG, n, mr.q[0], mr.g[0], jumpNeed)) {
          mark(ps.tier, ACTION_RANK.COMPLETE, false, true);
        }
      } else if (mr.len >= 2) {
        const mq = mr.q, mg = mr.g, ml = mr.len;
        for (let mi = 0; mi < ml; mi++) {
          if (canProduceSingleFast(pQ, pG, n, mq[mi], mg[mi], jumpNeed)) {
            mark(ps.tier, ps.advRank, false, false);
            break;
          }
        }
      }
    }
    const pendSlate = cp.pendSlate;
    for (let i = 0; i < pendSlate.length; i++) {
      const ps = pendSlate[i];
      const pairs = ps.pairs;
      for (let a = 0; a < pairs.length; a++) {
        if (canMatchFast(pQ, pG, n, pairs[a].q, pairs[a].g, 2)) {
          mark(ps.tier, ACTION_RANK.COMPLETE, false, true);
          break;
        }
      }
    }
    // 6. Start New Multi-Turn Targets
    const startSp = cp.startSp;
    for (let i = 0; i < startSp.length; i++) {
      const s = startSp[i];
      const sr = s.sr;
      const perfOnly = s.perfOnly;
      for (let ii = 0; ii < sr.len; ii++) {
        if (perfOnly && sr.q[ii] !== QUAL.PERFECT) continue;
        if (canProduceSingleFast(pQ, pG, n, sr.q[ii], sr.g[ii], jumpNeed)) {
          mark(s.tier, ii === 0 ? ACTION_RANK.START_TOP : ACTION_RANK.START_OTHER, false, false);
          break;
        }
      }
    }
    const startSlate = cp.startSlate;
    for (let i = 0; i < startSlate.length; i++) {
      const s = startSlate[i];
      let hit = false;
      const p1 = s.pairs1;
      for (let a = 0; a < p1.length; a++) {
        if (canMatchFast(pQ, pG, n, p1[a].q, p1[a].g, 2)) { hit = true; break; }
      }
      if (!hit) {
        const p2 = s.pairs2;
        for (let a = 0; a < p2.length; a++) {
          if (canMatchFast(pQ, pG, n, p2[a].q, p2[a].g, 2)) { hit = true; break; }
        }
      }
      if (hit) mark(s.tier, ACTION_RANK.START_SLATE, false, false);
    }

    _fastRes.hasAny = hasAny;
    _fastRes.hasP1 = hasP1;
    _fastRes.has1T = has1T;
    _fastRes.hasFinish = hasFinish;
    _fastRes.bestTier = bestTier;
    _fastRes.bestAction = bestAction;
    return _fastRes;
  }

  function evaluatePlanFast(picks, boardSlates, config, pending, jumpNeed = 3) {
    const n = picks.length;
    for (let i = 0; i < n; i++) {
      _fpQ[i] = keyQual(picks[i]);
      _fpG[i] = GEM_TO_IDX[picks[i][1]];
    }
    const r = evaluatePlanFastCompiled(_fpQ, _fpG, n, compileFastPlan(boardSlates, config, pending, jumpNeed));
    return { hasAny: r.hasAny, hasP1: r.hasP1, has1T: r.has1T, hasFinish: r.hasFinish, bestTier: r.bestTier, bestAction: r.bestAction };
  }

  function evaluatePlan(picks, boardCounts, boardSlates, config, pendingOverride = null, fastMode = false, canDg = null, jumpNeed = 3) {
    const pending = pendingOverride || detectPendingSets(boardCounts, boardSlates, config);
    if (fastMode) return evaluatePlanFast(picks, boardSlates, config, pending, jumpNeed);

    const pendingCount = pending.length;
    const canStartNew = pendingCount < config.maxPending;
    const matches = [];
    let bestTier = 99, bestAction = 0, hasP1 = false, has1T = false, hasFinish = false, hasAny = false;

    const recordMatch = (m) => {
      hasAny = true;
      if (m.tier === 1) hasP1 = true;
      if (m.is1T) has1T = true;
      if (m.finishesPending) hasFinish = true;
      if (m.tier < bestTier || (m.tier === bestTier && m.actionRank > bestAction)) {
        bestTier = m.tier;
        bestAction = m.actionRank;
      }
      matches.push(m);
    };

    const formatDgPrefix = (dgs) => dgs.length
      ? `Downgrade ${dgs.map(d => `${dispKey(d.from)}↓${dispKey(d.to)}`).join(', ')} → `
      : '';

    // 1. PARAGON (3+ of same 5X in picks)
    const parCfg = config.targets.paragon;
    if (parCfg && parCfg.mode !== 'off') {
      for (const g of GEM_CODES) {
        const k4 = `4${g}`;
        const idx5 = [];
        for (let i = 0; i < picks.length; i++) if (picks[i] === k4) idx5.push(i);
        if (idx5.length >= 3) {
          recordMatch({
            uid: `paragon:${g}`,
            tier: parCfg.tier,
            actionRank: ACTION_RANK.PARAGON,
            is1T: true,
            finishesPending: false,
            badge: 'PARAGON',
            title: `Forge Paragon (${idx5.length}× ${dispKey(k4)})`,
            detail: `3+ same Perfect ${GEMS[g].name} in 1 turn`,
            dgs: [],
            pickKeys: idx5.map(() => k4),
            pickIndices: idx5,
            boardKeys: [],
          });
        }
      }
    }

    // 2. GREAT GEMS (6X): 2+ 5X OR 3+ of {4X, eligible 5X↓4X}
    for (const g of GEM_CODES) {
      const tCfg = config.targets[`6${g}`];
      if (!tCfg || tCfg.mode === 'off') continue;
      const k4 = `4${g}`, k3 = `3${g}`;
      const idx5 = [], idx5Dg = [], idx4 = [];
      for (let i = 0; i < picks.length; i++) {
        if (picks[i] === k4) {
          idx5.push(i);
          if (!canDg || canDg[i] !== false) idx5Dg.push(i);
        } else if (picks[i] === k3) {
          idx4.push(i);
        }
      }
      const rank = g === 'O' ? ACTION_RANK.GREAT_OPAL : ACTION_RANK.GREAT_GEM;
      if (idx5.length >= 2) {
        recordMatch({
          uid: `great:${g}:2x5`,
          tier: tCfg.tier,
          actionRank: rank,
          is1T: true,
          finishesPending: false,
          badge: `6${g} GREAT`,
          title: `Combine 2× ${dispKey(k4)} → 6${g} Great ${GEMS[g].name}`,
          detail: 'Exact 2× Perfect combine',
          dgs: [],
          pickKeys: [k4, k4],
          pickIndices: idx5.slice(0, 2),
          boardKeys: [],
        });
      } else if (idx5Dg.length + idx4.length >= jumpNeed) {
        const take4 = Math.min(idx4.length, jumpNeed);
        const needDg = Math.max(0, jumpNeed - take4);
        const dgs = [];
        const pickIndices = idx4.slice(0, take4);
        for (let d = 0; d < needDg; d++) {
          dgs.push({ idx: idx5Dg[d], from: k4, to: k3 });
          pickIndices.push(idx5Dg[d]);
        }
        recordMatch({
          uid: `great:${g}:${jumpNeed}x4`,
          tier: tCfg.tier,
          actionRank: rank,
          is1T: true,
          finishesPending: false,
          badge: needDg > 0 ? `DG ${needDg}× → 6${g}` : `6${g} GREAT`,
          title: `${needDg > 0 ? `Downgrade ${needDg}× ${dispKey(k4)}↓${dispKey(k3)} → ` : ''}Combine ${jumpNeed}× ${dispKey(k3)} → 6${g} Great ${GEMS[g].name}`,
          detail: needDg > 0 ? `1-step downgrade unlocks ${jumpNeed}×4${g} → 6${g}` : `${jumpNeed}× Flawless → Great`,
          dgs,
          pickKeys: pickIndices.map(i => picks[i]),
          pickIndices,
          boardKeys: [],
        });
      }
    }

    // 3. 1-TURN SPECIALS
    for (const sp of SPECIALS) {
      const tCfg = config.targets[`sp_${sp.id}`];
      if (!tCfg || tCfg.mode === 'off') continue;
      const hit = matchPicksExactOrDg(picks, sp.ing, canDg);
      if (hit) {
        recordMatch({
          uid: `1t_sp:${sp.id}`,
          tier: tCfg.tier,
          actionRank: ACTION_RANK.SPECIAL_1T,
          is1T: true,
          finishesPending: false,
          badge: hit.dgs.length ? `1T SPECIAL (DG ${hit.dgs.length}×)` : '1T SPECIAL',
          title: `${formatDgPrefix(hit.dgs)}Make ${sp.name} in 1 Turn`,
          detail: `Uses ${sp.ing.map(dispKey).join(' + ')}`,
          dgs: hit.dgs,
          pickKeys: hit.usedIdx.map(idx => picks[idx]),
          pickIndices: hit.usedIdx,
          boardKeys: [],
        });
      }
    }

    // 4. 1-TURN COMBO SLATES
    for (const cs of COMBO_SLATES) {
      const tCfg = config.targets[`slate_${cs.id}`];
      if (!tCfg || tCfg.mode === 'off') continue;
      const s1 = BASE_SLATE_BY_ID[cs.needs[0]];
      const s2 = BASE_SLATE_BY_ID[cs.needs[1]];
      let bestHit = null, bestReqs = null;
      for (const a of s1.alts) {
        for (const b of s2.alts) {
          const reqs = [s1.core, a, s2.core, b];
          const hit = matchPicksExactOrDg(picks, reqs, canDg);
          if (hit && (!bestHit || hit.dgCount < bestHit.dgCount)) {
            bestHit = hit;
            bestReqs = reqs;
            if (bestHit.dgCount === 0) break;
          }
        }
        if (bestHit && bestHit.dgCount === 0) break;
      }
      if (bestHit) {
        recordMatch({
          uid: `1t_slate:${cs.id}`,
          tier: tCfg.tier,
          actionRank: ACTION_RANK.SLATE_1T,
          is1T: true,
          finishesPending: false,
          badge: bestHit.dgs.length ? `1T SLATE (DG ${bestHit.dgs.length}×)` : '1T COMBO SLATE',
          title: `${formatDgPrefix(bestHit.dgs)}Make ${cs.name} in 1 Turn`,
          detail: `${s1.name} (${dispKey(bestReqs[0])}+${dispKey(bestReqs[1])}) + ${s2.name} (${dispKey(bestReqs[2])}+${dispKey(bestReqs[3])})`,
          dgs: bestHit.dgs,
          pickKeys: bestHit.usedIdx.map(idx => picks[idx]),
          pickIndices: bestHit.usedIdx,
          boardKeys: [],
        });
      }
    }

    // 5. COMPLETE OR ADVANCE PENDING BOARD SETS
    const pendingSpecialIds = new Set();
    for (const p of pending) {
      if (p.kind === 'special') {
        pendingSpecialIds.add(p.id);
        if (p.missing.length === 1) {
          const compHit = matchSingleKeep(picks, p.missing[0], jumpNeed, canDg);
          if (compHit) {
            const pre = compHit.mode === 'exact' ? '' : `${compHit.actionTxt} → `;
            recordMatch({
              uid: `comp_sp:${p.id}`,
              tier: p.tier,
              actionRank: ACTION_RANK.COMPLETE,
              is1T: false,
              finishesPending: true,
              badge: compHit.badgePrefix ? `${compHit.badgePrefix}COMPLETE` : 'COMPLETE SET',
              title: `${pre}Complete ${p.name}`,
              detail: `Board [${p.have.map(dispKey).join('+')}] + ${compHit.actionTxt}`,
              dgs: compHit.dgs,
              pickKeys: compHit.pickKeys,
              pickIndices: compHit.pickIndices,
              boardKeys: p.have.slice(),
            });
          }
        } else if (p.missing.length >= 2) {
          const sortedMiss = p.missing.slice().sort((a, b) => keyQual(b) - keyQual(a));
          for (const req of sortedMiss) {
            const oneHit = matchSingleKeep(picks, req, jumpNeed, canDg);
            if (oneHit) {
              recordMatch({
                uid: `adv_sp:${p.id}:${req}`,
                tier: p.tier,
                actionRank: ACTION_RANK.ADVANCE_BASE + (p.have.length * 2),
                is1T: false,
                finishesPending: false,
                badge: `${oneHit.badgePrefix}ADVANCE (${p.have.length + 1}/${p.total})`,
                title: `${oneHit.actionTxt} → ${p.name}`,
                detail: `Advances pending set (${p.have.length}/${p.total} → ${p.have.length + 1}/${p.total})`,
                dgs: oneHit.dgs,
                pickKeys: oneHit.pickKeys,
                pickIndices: oneHit.pickIndices,
                boardKeys: p.have.slice(),
              });
              break;
            }
          }
        }
      } else if (p.kind === 'combo_slate') {
        const needS = BASE_SLATE_BY_ID[p.missingSlateId];
        let bestHit = null, bestAlt = null;
        for (const alt of needS.alts) {
          const hit = matchPicksExactOrDg(picks, [needS.core, alt], canDg);
          if (hit && (!bestHit || hit.dgCount < bestHit.dgCount)) {
            bestHit = hit;
            bestAlt = alt;
          }
        }
        if (bestHit) {
          recordMatch({
            uid: `comp_slate:${p.id}`,
            tier: p.tier,
            actionRank: ACTION_RANK.COMPLETE,
            is1T: false,
            finishesPending: true,
            badge: 'FUSE SLATE',
            title: `${formatDgPrefix(bestHit.dgs)}Make ${needS.name} → Fuse ${p.name}`,
            detail: `Uses ${dispKey(needS.core)}+${dispKey(bestAlt)} + board ${p.have[0]}`,
            dgs: bestHit.dgs,
            pickKeys: bestHit.usedIdx.map(idx => picks[idx]),
            pickIndices: bestHit.usedIdx,
            boardKeys: [],
          });
        }
      }
    }

    // 6. START NEW MULTI-TURN TARGETS (gated by pendingCount < config.maxPending)
    if (canStartNew) {
      for (const sp of SPECIALS) {
        if (pendingSpecialIds.has(sp.id)) continue;
        const tCfg = config.targets[`sp_${sp.id}`];
        if (!tCfg || (tCfg.mode !== 'multi' && tCfg.mode !== 'multi_perf')) continue;
        const perfOnly = (tCfg.mode === 'multi_perf');
        for (let ii = 0; ii < sp._sortedIng.length; ii++) {
          const req = sp._sortedIng[ii];
          if (perfOnly && keyQual(req) !== QUAL.PERFECT) continue;
          const oneHit = matchSingleKeep(picks, req, jumpNeed, canDg);
          if (oneHit) {
            recordMatch({
              uid: `start_sp:${sp.id}:${req}`,
              tier: tCfg.tier,
              actionRank: ii === 0 ? ACTION_RANK.START_TOP : ACTION_RANK.START_OTHER,
              is1T: false,
              finishesPending: false,
              badge: `${oneHit.badgePrefix}START 1/${sp.ing.length}`,
              title: `${oneHit.actionTxt} → Start ${sp.name}`,
              detail: `Pending slots: ${pendingCount}/${config.maxPending} · Needs ${sp.ing.filter(x => x !== req).map(dispKey).join(' + ')}`,
              dgs: oneHit.dgs,
              pickKeys: oneHit.pickKeys,
              pickIndices: oneHit.pickIndices,
              boardKeys: [],
            });
            break;
          }
        }
      }
      for (const cs of COMBO_SLATES) {
        const tCfg = config.targets[`slate_${cs.id}`];
        if (!tCfg || tCfg.mode !== 'multi') continue;
        if (boardSlates.includes(cs.needs[0]) || boardSlates.includes(cs.needs[1])) continue;
        for (const sid of cs.needs) {
          const bs = BASE_SLATE_BY_ID[sid];
          let bestHit = null, bestAlt = null;
          for (const alt of bs.alts) {
            const hit = matchPicksExactOrDg(picks, [bs.core, alt], canDg);
            if (hit && (!bestHit || hit.dgCount < bestHit.dgCount)) {
              bestHit = hit;
              bestAlt = alt;
            }
          }
          if (bestHit) {
            recordMatch({
              uid: `start_slate:${cs.id}:${sid}`,
              tier: tCfg.tier,
              actionRank: ACTION_RANK.START_SLATE,
              is1T: false,
              finishesPending: false,
              badge: 'START SLATE (1/2)',
              title: `${formatDgPrefix(bestHit.dgs)}Make ${bs.name} Slate → Start ${cs.name}`,
              detail: `Uses ${dispKey(bs.core)}+${dispKey(bestAlt)} · Pending ${pendingCount}/${config.maxPending}`,
              dgs: bestHit.dgs,
              pickKeys: bestHit.usedIdx.map(idx => picks[idx]),
              pickIndices: bestHit.usedIdx,
              boardKeys: [],
            });
            break;
          }
        }
      }
    }

    matches.sort((a, b) => (a.tier - b.tier) || (b.actionRank - a.actionRank) || (a.dgs.length - b.dgs.length));
    return { matches, pending, hasAny, hasP1, has1T, hasFinish, bestTier, bestAction };
  }

  // Detects configured 1-turn goals that are exactly 1 gem candidate away during picks 1..4
  function detectNearOneTurnGoals(picks, config, canDg = null, jumpNeed = 3) {
    if (!Array.isArray(picks) || picks.length === 0 || picks.length >= 5) return [];
    const rem = 5 - picks.length;
    const remTxt = `${rem} pick${rem > 1 ? 's' : ''} left`;
    const near = [];

    const formatNeedList = (keys) => keys.map(dispKey).join(' / ');
    const formatDgNote = (dgs) => dgs.length
      ? ` (uses ${dgs.map(d => `${dispKey(d.from)}↓${dispKey(d.to)}`).join(', ')})`
      : '';

    // 1. PARAGON (needs 3x same 5X -> 1 away when exactly 2x 5X)
    const parCfg = config.targets.paragon;
    if (parCfg && parCfg.mode !== 'off' && picks.length >= 2) {
      for (const g of GEM_CODES) {
        const k4 = `4${g}`;
        const idx5 = [];
        for (let i = 0; i < picks.length; i++) if (picks[i] === k4) idx5.push(i);
        if (idx5.length === 2) {
          near.push({
            uid: `near_paragon:${g}`,
            tier: parCfg.tier,
            actionRank: ACTION_RANK.PARAGON,
            badge: '1 AWAY · PARAGON',
            title: `Paragon (${GEMS[g].name}) — needs ${dispKey(k4)}`,
            detail: `Have 2× ${dispKey(k4)} · ${remTxt} — mind placement`,
            needs: [k4],
            dgs: [],
            pickKeys: [k4, k4],
            pickIndices: idx5,
            boardKeys: [],
          });
        }
      }
    }

    // 2. GREAT GEMS (6X): 2x 5X OR jumpNeed x {4X, eligible 5X↓4X}
    for (const g of GEM_CODES) {
      const tCfg = config.targets[`6${g}`];
      if (!tCfg || tCfg.mode === 'off') continue;
      const k4 = `4${g}`, k3 = `3${g}`;
      const idx5 = [], idx5Dg = [], idx4 = [];
      for (let i = 0; i < picks.length; i++) {
        if (picks[i] === k4) {
          idx5.push(i);
          if (!canDg || canDg[i] !== false) idx5Dg.push(i);
        } else if (picks[i] === k3) {
          idx4.push(i);
        }
      }
      // Skip if 6X is already achievable with current picks
      if (idx5.length >= 2 || (idx5Dg.length + idx4.length) >= jumpNeed) continue;

      const rank = g === 'O' ? ACTION_RANK.GREAT_OPAL : ACTION_RANK.GREAT_GEM;
      const canFinishBy2x5 = idx5.length === 1;
      const canFinishByJump = (idx5Dg.length + idx4.length) === (jumpNeed - 1);
      if (canFinishBy2x5 || canFinishByJump) {
        const needs = [];
        const dgs = [];
        let pickIndices = [];
        if (canFinishBy2x5) {
          needs.push(k4);
          pickIndices = idx5.slice();
        }
        if (canFinishByJump) {
          if (!needs.includes(k3)) needs.push(k3);
          if (!needs.includes(k4)) needs.push(k4);
          if (!canFinishBy2x5) {
            const take4 = Math.min(idx4.length, jumpNeed - 1);
            const needDg = Math.max(0, (jumpNeed - 1) - take4);
            pickIndices = idx4.slice(0, take4);
            for (let d = 0; d < needDg; d++) {
              dgs.push({ idx: idx5Dg[d], from: k4, to: k3 });
              pickIndices.push(idx5Dg[d]);
            }
          } else {
            // Merge idx4 into highlighted picks since either 5X or 4X finishes 6X
            for (const i of idx4) if (!pickIndices.includes(i)) pickIndices.push(i);
          }
        }
        near.push({
          uid: `near_great:${g}`,
          tier: tCfg.tier,
          actionRank: rank,
          badge: `1 AWAY · 6${g} GREAT`,
          title: `6${g} Great ${GEMS[g].name} — needs ${formatNeedList(needs)}`,
          detail: `Have ${pickIndices.map(i => dispKey(picks[i])).join(' + ')}${formatDgNote(dgs)} · ${remTxt} — mind placement`,
          needs,
          dgs,
          pickKeys: pickIndices.map(i => picks[i]),
          pickIndices,
          boardKeys: [],
        });
      }
    }

    // 3. 1-TURN SPECIALS (1 ingredient away from completing in 1 turn)
    for (const sp of SPECIALS) {
      const tCfg = config.targets[`sp_${sp.id}`];
      if (!tCfg || tCfg.mode === 'off') continue;
      if (picks.length < sp.ing.length - 1) continue;
      if (matchPicksExactOrDg(picks, sp.ing, canDg)) continue;

      let bestHit = null;
      const needKeys = [];
      for (let omit = 0; omit < sp.ing.length; omit++) {
        const rest = sp.ing.filter((_, idx) => idx !== omit);
        const hit = matchPicksExactOrDg(picks, rest, canDg);
        if (hit) {
          const missKey = sp.ing[omit];
          if (!needKeys.includes(missKey)) needKeys.push(missKey);
          if (!bestHit || hit.dgCount < bestHit.dgCount) bestHit = hit;
        }
      }
      if (bestHit) {
        near.push({
          uid: `near_sp:${sp.id}`,
          tier: tCfg.tier,
          actionRank: ACTION_RANK.SPECIAL_1T,
          badge: '1 AWAY · 1T SPECIAL',
          title: `${sp.name} — needs ${formatNeedList(needKeys)}`,
          detail: `Have ${bestHit.usedIdx.map(i => dispKey(picks[i])).join(' + ')}${formatDgNote(bestHit.dgs)} · ${remTxt} — mind placement`,
          needs: needKeys,
          dgs: bestHit.dgs,
          pickKeys: bestHit.usedIdx.map(i => picks[i]),
          pickIndices: bestHit.usedIdx,
          boardKeys: [],
        });
      }
    }

    // 4. 1-TURN COMBO SLATES (3 of 4 pieces in picks -> 1 gem away)
    if (picks.length >= 3) {
      for (const cs of COMBO_SLATES) {
        const tCfg = config.targets[`slate_${cs.id}`];
        if (!tCfg || tCfg.mode === 'off') continue;
        const s1 = BASE_SLATE_BY_ID[cs.needs[0]];
        const s2 = BASE_SLATE_BY_ID[cs.needs[1]];

        let alreadyComplete = false;
        let bestHit = null;
        const needKeys = [];
        for (const a of s1.alts) {
          for (const b of s2.alts) {
            const reqs = [s1.core, a, s2.core, b];
            if (matchPicksExactOrDg(picks, reqs, canDg)) {
              alreadyComplete = true;
              break;
            }
            for (let omit = 0; omit < 4; omit++) {
              const rest = reqs.filter((_, idx) => idx !== omit);
              const hit = matchPicksExactOrDg(picks, rest, canDg);
              if (hit) {
                const missKey = reqs[omit];
                if (!needKeys.includes(missKey)) needKeys.push(missKey);
                if (!bestHit || hit.dgCount < bestHit.dgCount) bestHit = hit;
              }
            }
          }
          if (alreadyComplete) break;
        }
        if (!alreadyComplete && bestHit) {
          near.push({
            uid: `near_slate:${cs.id}`,
            tier: tCfg.tier,
            actionRank: ACTION_RANK.SLATE_1T,
            badge: '1 AWAY · 1T SLATE',
            title: `${cs.name} — needs ${formatNeedList(needKeys)}`,
            detail: `Have ${bestHit.usedIdx.map(i => dispKey(picks[i])).join(' + ')}${formatDgNote(bestHit.dgs)} · ${remTxt} — mind placement`,
            needs: needKeys,
            dgs: bestHit.dgs,
            pickKeys: bestHit.usedIdx.map(i => picks[i]),
            pickIndices: bestHit.usedIdx,
            boardKeys: [],
          });
        }
      }
    }

    near.sort((a, b) => (a.tier - b.tier) || (b.actionRank - a.actionRank) || (a.dgs.length - b.dgs.length));
    return near;
  }

  // =========================================================================
  // 4. FAST CRN ODDS ENGINE (Repick Odds + Gem Contract Hit Odds)
  // =========================================================================
  function parseActiveContract(raw) {
    if (!raw) return null;
    const resolveGem = (val) => {
      if (typeof val === 'number' && val >= 0 && val < 8) return GEM_CODES[val];
      if (typeof val === 'string') {
        const up = val.trim().toUpperCase();
        if (GEMS[up]) return up;
        return GEM_CODES.find(c => GEMS[c].name.toUpperCase() === up || up.includes(GEMS[c].name.toUpperCase())) || null;
      }
      return null;
    };
    const resolveSlate = (val) => {
      if (!val) return null;
      const s = String(val).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
      if (s.length < 2) return null;
      const sSpaced = s.replace(/_/g, ' ');
      const found = BASE_SLATES.find(b => b.id === s || s.includes(b.id) || (sSpaced.length >= 3 && b.name.toLowerCase().includes(sSpaced)));
      return found ? found.id : null;
    };

    if (typeof raw === 'string') {
      const low = raw.toLowerCase();
      if (low.includes('perfect') || low.includes('writ')) {
        const g = resolveGem(raw.split(/[:\s_-]+/).pop()) || resolveGem(raw);
        return g ? { kind: 'perfect_writ', gemCode: g, label: `Perfect Writ (${GEMS[g].name})` } : null;
      }
      if (low.includes('attune')) {
        const g = resolveGem(raw.split(/[:\s_-]+/).pop()) || resolveGem(raw);
        return g ? { kind: 'attune', gemCode: g, label: `Attune (${GEMS[g].name})` } : null;
      }
      if (low.includes('slate') || low.includes('kit')) {
        const sid = resolveSlate(raw);
        return sid ? { kind: 'slate_kit', slateId: sid, label: `Slate Kit (${BASE_SLATE_BY_ID[sid].name})` } : null;
      }
      return null;
    }
    if (typeof raw === 'object') {
      const kStr = String(raw.kind || raw.type || raw.contractType || raw.id || '').toLowerCase();
      const g = resolveGem(raw.gemCode ?? raw.gemType ?? raw.gem ?? raw.targetGem);
      const sid = resolveSlate(raw.slateId || raw.slateType || raw.slate || raw.targetSlate);
      if ((kStr.includes('perfect') || kStr.includes('writ')) && g) return { kind: 'perfect_writ', gemCode: g, label: `Perfect Writ (${GEMS[g].name})` };
      if (kStr.includes('attune') && g) return { kind: 'attune', gemCode: g, label: `Attune (${GEMS[g].name})` };
      if ((kStr.includes('slate') || kStr.includes('kit')) && sid) return { kind: 'slate_kit', slateId: sid, label: `Slate Kit (${BASE_SLATE_BY_ID[sid].name})` };
    }
    return null;
  }

  function sampleQuality(probs) {
    const r = Math.random();
    let acc = 0;
    for (let q = 0; q < 5; q++) {
      acc += probs[q] || 0;
      if (r <= acc) return q;
    }
    return QUAL.PERFECT;
  }

  function generateCRNPoolTyped(probs, nTrials) {
    const poolQ = new Int8Array(nTrials * 5);
    const poolG = new Int8Array(nTrials * 5);
    const altRands = new Float64Array(nTrials);
    for (let t = 0; t < nTrials; t++) {
      const off = t * 5;
      for (let i = 0; i < 5; i++) {
        poolQ[off + i] = sampleQuality(probs);
        poolG[off + i] = (Math.random() * 8) | 0;
      }
      altRands[t] = Math.random();
    }
    return { poolQ, poolG, altRands };
  }

  function decodeCRNPool(poolOverride, nTrials) {
    const poolQ = new Int8Array(nTrials * 5);
    const poolG = new Int8Array(nTrials * 5);
    const rolls = poolOverride.rolls;
    for (let t = 0; t < nTrials; t++) {
      const roll = rolls[t];
      const off = t * 5;
      for (let i = 0; i < 5; i++) {
        const k = roll[i];
        poolQ[off + i] = keyQual(k);
        poolG[off + i] = GEM_TO_IDX[k[1]];
      }
    }
    return { poolQ, poolG, altRands: poolOverride.altRands };
  }

  function compileContractSpec(contract) {
    if (!contract) return null;
    if (contract.kind === 'perfect_writ' && contract.gemCode) {
      return { kind: 1, gemIdx: GEM_TO_IDX[contract.gemCode] };
    }
    if (contract.kind === 'attune' && contract.gemCode) {
      return { kind: 2, gemIdx: GEM_TO_IDX[contract.gemCode] };
    }
    if (contract.kind === 'slate_kit' && contract.slateId) {
      const sObj = BASE_SLATE_BY_ID[contract.slateId];
      if (sObj) {
        const altQ = new Int8Array(sObj.alts.length);
        const altG = new Int8Array(sObj.alts.length);
        for (let i = 0; i < sObj.alts.length; i++) {
          altQ[i] = keyQual(sObj.alts[i]);
          altG[i] = GEM_TO_IDX[sObj.alts[i][1]];
        }
        return { kind: 3, coreQ: keyQual(sObj.core), coreG: GEM_TO_IDX[sObj.core[1]], altQ, altG, altLen: sObj.alts.length };
      }
    }
    return null;
  }

  function fillTrialRoll(poolQ, poolG, off, altRand, cSpec) {
    _fpQ[0] = poolQ[off];     _fpG[0] = poolG[off];
    _fpQ[1] = poolQ[off + 1]; _fpG[1] = poolG[off + 1];
    _fpQ[2] = poolQ[off + 2]; _fpG[2] = poolG[off + 2];
    _fpQ[3] = poolQ[off + 3]; _fpG[3] = poolG[off + 3];
    _fpQ[4] = poolQ[off + 4]; _fpG[4] = poolG[off + 4];
    if (!cSpec) return;
    if (cSpec.kind === 1) {
      _fpQ[0] = QUAL.PERFECT;
      _fpG[0] = cSpec.gemIdx;
    } else if (cSpec.kind === 2) {
      _fpG[0] = cSpec.gemIdx;
    } else if (cSpec.kind === 3) {
      _fpQ[0] = cSpec.coreQ;
      _fpG[0] = cSpec.coreG;
      if (cSpec.altLen > 0) {
        const ai = Math.floor(altRand * cSpec.altLen) % cSpec.altLen;
        _fpQ[1] = cSpec.altQ[ai];
        _fpG[1] = cSpec.altG[ai];
      }
    }
  }

  // Exact analytical 1-turn hit probability for a single missing Special piece:
  // accounts for exact (1x q), 1-step dg (1x q+1), 2x combine (2x q-1), and 3x(S3)/4x(Classic) jump-combine (q-2)
  function exactSinglePieceProb(reqKey, probs, jumpNeed = 3) {
    const p = parseKey(reqKey);
    if (!p) return 0;
    const p1 = ((probs[p.q] || 0) + (p.q < QUAL.PERFECT ? (probs[p.q + 1] || 0) : 0)) / 8;
    const p2 = (p.q >= 1 ? (probs[p.q - 1] || 0) : 0) / 8;
    const p4 = (p.q >= 2 ? (probs[p.q - 2] || 0) : 0) / 8;
    const p0 = Math.max(0, 1 - p1 - p2 - p4);
    const fact = [1, 1, 2, 6, 24, 120];
    let pMiss = 0;
    for (let k2 = 0; k2 <= 1; k2++) {
      const maxK4 = Math.min((jumpNeed - 1) - k2, 5 - k2);
      for (let k4 = 0; k4 <= maxK4; k4++) {
        const k0 = 5 - k2 - k4;
        const coeff = fact[5] / (fact[k2] * fact[k4] * fact[k0]);
        pMiss += coeff * Math.pow(p2, k2) * Math.pow(p4, k4) * Math.pow(p0, k0);
      }
    }
    return Math.max(0, Math.min(1, 1 - pMiss));
  }

  function estimateContractPrice(kind, state) {
    if (state.liveContractPrices && typeof state.liveContractPrices[kind] === 'number' && state.liveContractPrices[kind] > 0) {
      return state.liveContractPrices[kind];
    }
    const base = kind === 'attune' ? 75 : (kind === 'perfect_writ' ? 750 : 200);
    const tierIdx = typeof state.purchaseTier === 'number'
      ? state.purchaseTier
      : Math.min(4, Math.floor(Math.max(0, (state.level || 1) - 1) / 100));
    return Math.round(base * (1 + tierIdx * 0.25));
  }

  function formatContractDriver(pP1, pFin, p1T, pAny, dP1, dFin, d1T, dAny, dW) {
    const fmtD = (d) => `${d >= 0 ? '+' : ''}${(d * 100).toFixed(1)}%`;
    if (dP1 >= 0.01) return `P1 ${(pP1 * 100).toFixed(1)}% (${fmtD(dP1)})`;
    if (dFin >= 0.03) return `Finish Set ${(pFin * 100).toFixed(1)}% (${fmtD(dFin)})`;
    if (d1T >= 0.015) return `1T Hit ${(p1T * 100).toFixed(1)}% (${fmtD(d1T)})`;
    if (dAny >= 0.01) return `Any Goal ${(pAny * 100).toFixed(1)}% (${fmtD(dAny)})`;
    if (dFin > 0) return `Finish Set ${(pFin * 100).toFixed(1)}% (${fmtD(dFin)})`;
    if (d1T > 0) return `1T Hit ${(p1T * 100).toFixed(1)}% (${fmtD(d1T)})`;
    return `Higher-Tier Odds (${fmtD(dW / 6)})`;
  }

  function computeOdds(state, config, currentEval, poolOverride = null) {
    const probs = resolveProbs(state);
    const jumpNeed = jumpNeedForMode(state.mode);
    const boardCounts = toCounts(state.board || []);
    const boardSlates = state.slates || [];
    const pending = currentEval ? currentEval.pending : detectPendingSets(boardCounts, boardSlates, config);
    const activeContract = parseActiveContract(state.activeGemContract);

    const N = 1200;
    const C_N = 600;
    const { poolQ, poolG, altRands } = poolOverride ? decodeCRNPool(poolOverride, N) : generateCRNPoolTyped(probs, N);
    const compiled = compileFastPlan(boardSlates, config, pending, jumpNeed);
    const actSpec = compileContractSpec(activeContract);
    const needContracts = state.mode === 'season3' && state.contractsEnabled !== false && !activeContract && !state.isWaveActive;
    const tierWt = (r) => !r.hasAny ? 0 : (r.bestTier === 1 ? 6 : (r.bestTier === 2 ? (r.has1T || r.hasFinish ? 3 : 1.5) : 1));

    // 1. Repick Odds (and simultaneously accumulate shared C_N prefix baseline when contracts are needed!)
    const curTier = currentEval ? currentEval.bestTier : 99;
    const curAction = currentEval ? currentEval.bestAction : 0;
    let cBeat = 0, cP1 = 0, c1T = 0, cFinish = 0, cAny = 0;
    let bAnyC = 0, b1TC = 0, bP1C = 0, bFinC = 0, bWC = 0;

    for (let t = 0; t < N; t++) {
      fillTrialRoll(poolQ, poolG, t * 5, altRands[t], actSpec);
      const r = evaluatePlanFastCompiled(_fpQ, _fpG, 5, compiled);
      if (r.hasAny) cAny++;
      if (r.hasP1) cP1++;
      if (r.has1T) c1T++;
      if (r.hasFinish) cFinish++;
      if (r.hasAny && (r.bestTier < curTier || (r.bestTier === curTier && r.bestAction > curAction))) cBeat++;
      if (needContracts && t < C_N) {
        if (r.hasAny) bAnyC++;
        if (r.has1T) b1TC++;
        if (r.hasP1) bP1C++;
        if (r.hasFinish) bFinC++;
        bWC += tierWt(r);
      }
    }

    const repickOdds = {
      pBeat: cBeat / N,
      pP1: cP1 / N,
      p1T: c1T / N,
      pFinish: cFinish / N,
      pAny: cAny / N,
      activeContract,
      repickCost: state.freeRepick ? 0 : (typeof state.liveRepickPrice === 'number' ? state.liveRepickPrice : 25 * ((state.repicksUsed || 0) + 1)),
    };

    // 2. Gem Contract Odds (Season 3 only, when no contract active and not in wave)
    const contracts = [];
    if (needContracts) {
      const baseAnyC = bAnyC / C_N, base1TC = b1TC / C_N, baseP1C = bP1C / C_N, baseFinC = bFinC / C_N;
      const meanBaseWC = bWC / C_N;

      const specs = [];
      for (const g of GEM_CODES) {
        specs.push({ kind: 'attune', gemCode: g, label: `Attune (${GEMS[g].name})`, cost: estimateContractPrice('attune', state) });
        specs.push({ kind: 'perfect_writ', gemCode: g, label: `Perfect Writ (${GEMS[g].name})`, cost: estimateContractPrice('perfect_writ', state) });
      }
      for (const s of BASE_SLATES) {
        specs.push({ kind: 'slate_kit', slateId: s.id, label: `Slate Kit (${s.name})`, cost: estimateContractPrice('slate_kit', state) });
      }

      for (const sp of specs) {
        const cSpec = compileContractSpec(sp);
        let hitAny = 0, hit1T = 0, hitP1 = 0, hitFin = 0, sumW = 0;
        for (let t = 0; t < C_N; t++) {
          fillTrialRoll(poolQ, poolG, t * 5, altRands[t], cSpec);
          const r = evaluatePlanFastCompiled(_fpQ, _fpG, 5, compiled);
          if (r.hasAny) hitAny++;
          if (r.has1T) hit1T++;
          if (r.hasP1) hitP1++;
          if (r.hasFinish) hitFin++;
          sumW += tierWt(r);
        }
        const pAny = hitAny / C_N, p1T = hit1T / C_N, pP1 = hitP1 / C_N, pFin = hitFin / C_N;
        const deltaW = (sumW / C_N) - meanBaseWC;
        const deltaAny = pAny - baseAnyC;
        const deltaP1 = pP1 - baseP1C;
        const delta1T = p1T - base1TC;
        const deltaFin = pFin - baseFinC;
        if (deltaW <= 0.015 && deltaAny <= 0.01 && deltaP1 <= 0.005) continue;

        const valPer100g = sp.cost > 0 ? (deltaW / sp.cost) * 100 : deltaW;
        const repickCost = repickOdds.repickCost;
        const repickValPer100g = repickCost > 0 ? (meanBaseWC / repickCost) * 100 : Infinity;
        const roiVsRepick = repickCost === 0
          ? 0
          : (repickValPer100g > 0 ? (valPer100g / repickValPer100g) : (valPer100g > 0 ? Infinity : 0));
        const rollsToBeatRepick = repickCost === 0
          ? Infinity
          : (roiVsRepick >= 1 ? 1 : (roiVsRepick > 0 ? Math.ceil(1 / roiVsRepick) : Infinity));

        contracts.push({
          label: sp.label,
          kind: sp.kind,
          cost: sp.cost,
          canAfford: (state.gold || 0) >= sp.cost,
          pAny, p1T, pP1, pFin,
          deltaAny, delta1T, deltaP1, deltaFin, deltaW, valPer100g,
          repickValPer100g, roiVsRepick, rollsToBeatRepick,
          driver: formatContractDriver(pP1, pFin, p1T, pAny, deltaP1, deltaFin, delta1T, deltaAny, deltaW),
        });
      }
      contracts.sort((a, b) => (b.valPer100g - a.valPer100g) || (b.deltaW - a.deltaW));
    }

    return { repickOdds, contracts: contracts.slice(0, 5), probs };
  }

  // =========================================================================
  // 5. LIVE PHASER SCENE READER & STATE TRACKERS (Read-Only)
  // =========================================================================
  const SLATE_NAME_PATTERNS = [
    { id: 'ancient',   re: /ancient/i },
    { id: 'wraith',    re: /wraith/i },
    { id: 'elder',     re: /elder/i },
    { id: 'viper',     re: /viper/i },
    { id: 'opal_vein', re: /opalvein|vein/i },
    { id: 'hold',      re: /hold/i },
    { id: 'air',       re: /^airslate|air$/i },
    { id: 'slow',      re: /slow/i },
    { id: 'spell',     re: /spell/i },
    { id: 'poison',    re: /poison/i },
    { id: 'damage',    re: /damage/i },
    { id: 'range',     re: /range/i },
  ];
  const SPECIAL_NAME_PATTERNS = [
    { id: 'black_opal',   re: /blackopal/i },
    { id: 'gold',         re: /gold/i },
    { id: 'dark_emerald', re: /darkemerald|enchantedemerald|miasma/i },
    { id: 'tourmaline',   re: /paraiba|tourmaline/i },
    { id: 'jade',         re: /jade/i },
    { id: 'blood_stone',  re: /bloodstone/i },
    { id: 'yellow_saph',  re: /yellowsapphire/i },
    { id: 'pink_diamond', re: /pinkdiamond|trapper/i },
    { id: 'uranium',      re: /uranium/i },
    { id: 'red_crystal',  re: /redcrystal|rosequartz/i },
    { id: 'star_ruby',    re: /starruby|firestar|inferno/i },
    { id: 'malachite',    re: /malachite/i },
    { id: 'silver',       re: /silver|sapphireknight/i },
  ];

  function classifyLiveTower(t) {
    if (!t) return null;
    const rawName = String(t.towerName || t.name || '');
    const normName = rawName.replace(/[^a-z0-9]/gi, '').toLowerCase();
    const tType = typeof t.towerType === 'number' ? t.towerType : (typeof t.type === 'number' ? t.type : null);
    const tBase = typeof t.towerBaseType === 'number' ? t.towerBaseType : (typeof t.base === 'number' ? t.base : null);
    const tQual = typeof t.towerQuality === 'number' ? t.towerQuality : (typeof t.quality === 'number' ? t.quality : null);

    if (tType === 0 || tBase === 8 || normName === 'rock') return null;
    if (tType === 1 && tBase !== null && tBase >= 0 && tBase <= 7 && tQual !== null && tQual >= 0 && tQual <= 5) {
      return { kind: 'gem', key: makeKey(tQual, GEM_CODES[tBase]) };
    }
    for (const p of SLATE_NAME_PATTERNS) if (p.re.test(normName)) return { kind: 'slate', id: p.id };
    for (const p of SPECIAL_NAME_PATTERNS) if (p.re.test(normName)) return { kind: 'special', id: p.id };
    return null;
  }

  function extractLiveProbs(scene) {
    const raw = [scene.chippedChance, scene.flawedChance, scene.normalChance, scene.flawlessChance, scene.perfectChance];
    if (!raw.every(v => typeof v === 'number' && !Number.isNaN(v))) return null;
    const sum = raw.reduce((a, b) => a + b, 0);
    return sum > 0 ? raw.map(v => v / sum) : null;
  }

  function readNextLifeCost(scene, snap, level) {
    let cost = null;
    try {
      if (typeof scene.getBuyLifePrice === 'function') cost = scene.getBuyLifePrice();
      else if (typeof scene.getLifePrice === 'function') cost = scene.getLifePrice();
      else if (typeof scene.buyLifePrice === 'number') cost = scene.buyLifePrice;
      else if (typeof scene.lifePrice === 'number') cost = scene.lifePrice;
      else if (typeof scene.nextLifePrice === 'number') cost = scene.nextLifePrice;
      else if (snap && typeof snap.buyLifePrice === 'number') cost = snap.buyLifePrice;
      else if (snap && typeof snap.lifePrice === 'number') cost = snap.lifePrice;
    } catch (_) {}
    const isLive = typeof cost === 'number' && cost > 0;
    return { nextLifeCost: isLive ? cost : Math.round(50 + Math.max(0, level - 1) * 3), nextLifeIsLive: isLive };
  }

  function calibrateBoardGeometry(scene, snap) {
    let tilePx = 15, originX = 18.5, originY = 39.5;
    if (snap && Array.isArray(snap.towers) && Array.isArray(scene.towers) && snap.towers.length >= 2) {
      const pts = snap.towers.filter(st =>
        typeof st.i === 'number' && typeof st.j === 'number' && typeof st.x === 'number' && typeof st.y === 'number'
      );
      for (let a = 0; a < pts.length; a++) {
        for (let b = a + 1; b < pts.length; b++) {
          const di = pts[b].i - pts[a].i;
          const dx = pts[b].x - pts[a].x;
          if (Math.abs(di) >= 2 && dx !== 0) {
            const nextTilePx = dx / di;
            if (nextTilePx > 0) {
              tilePx = nextTilePx;
              originX = pts[a].x - pts[a].i * tilePx;
              originY = pts[a].y - pts[a].j * tilePx;
              return { tilePx, originX, originY };
            }
          }
        }
      }
    }
    return { tilePx, originX, originY };
  }

  function detectWaveActive(scene, snap, towerArr) {
    const isAlive = (e) => e && e.active !== false && !(typeof e.hp === 'number' && e.hp <= 0) && !(typeof e.health === 'number' && e.health <= 0);
    const checkList = (list) => {
      if (!list) return false;
      if (typeof list.countActive === 'function') return list.countActive(true) > 0;
      if (Array.isArray(list)) return list.some(isAlive);
      if (list.children && Array.isArray(list.children.entries)) return list.children.entries.some(isAlive);
      return false;
    };

    let hasActiveEnemies = false;
    for (const list of [scene.enemies, scene.mobs, scene.creeps, scene.monsters, scene.runners, scene.activeEnemies, scene.waveEnemies, scene.enemyGroup, scene.monsterGroup]) {
      if (checkList(list)) { hasActiveEnemies = true; break; }
    }
    if (!hasActiveEnemies && scene.children && Array.isArray(scene.children.list)) {
      for (const ch of scene.children.list) {
        if (!ch || ch.active === false || ch.visible === false) continue;
        if (ch.towerType !== undefined || ch.towerQuality !== undefined || ch.isTower) continue;
        const hpVal = typeof ch.hp === 'number' ? ch.hp : (typeof ch.health === 'number' ? ch.health : (typeof ch.currentHp === 'number' ? ch.currentHp : -1));
        if (hpVal > 0) { hasActiveEnemies = true; break; }
      }
    }
    if (!hasActiveEnemies) {
      for (const t of towerArr) {
        const tgt = t && (t.target || t.currentTarget);
        if (isAlive(tgt)) { hasActiveEnemies = true; break; }
      }
    }

    const phaseStr = String(scene.gameState || scene.phase || scene.gamePhase || scene.turnState || (snap && (snap.phase || snap.gameState)) || '');
    const flagWave = !!(scene.waveInProgress || scene.waveActive || scene.isWaveActive || scene.inWave || scene.spawning ||
      /wave|combat|fight|spawn|running/i.test(phaseStr));

    return { hasActiveEnemies, flagWave, waveActiveSignal: hasActiveEnemies || flagWave };
  }

  function readLiveSceneState(scene) {
    if (!scene) return null;
    const snap = typeof scene.captureSaveSnapshot === 'function' ? scene.captureSaveSnapshot() : null;
    const ruleset = typeof scene.getActiveRuleset === 'function' ? scene.getActiveRuleset() : null;
    const modeStr = (ruleset && (ruleset.mode || ruleset.id || ruleset.key || ruleset.name)) ||
      scene.requestedPlayMode || (snap && (snap.runMode || snap.mode || snap.ruleset)) || 'classic';
    const level = (snap && typeof snap.gameLevel === 'number') ? snap.gameLevel : 1;
    const chanceLevel = (snap && typeof snap.qualityLevel === 'number') ? snap.qualityLevel : 0;
    const gold = typeof scene.gold === 'number' ? scene.gold : ((snap && typeof snap.gold === 'number') ? snap.gold : 0);
    const lives = typeof scene.lives === 'number' ? scene.lives
      : ((snap && typeof snap.lives === 'number') ? snap.lives
      : (typeof scene.playerLives === 'number' ? scene.playerLives
      : (typeof scene.health === 'number' ? scene.health : null)));
    const { nextLifeCost, nextLifeIsLive } = readNextLifeCost(scene, snap, level);
    const repicksUsed = typeof scene.repickNum === 'number' ? scene.repickNum : ((snap && typeof snap.repickNum === 'number') ? snap.repickNum : 0);
    const liveRepickPrice = typeof scene.getRepickPrice === 'function' ? scene.getRepickPrice() : null;
    const liveProbs = extractLiveProbs(scene);
    const activeGemContract = scene.activeGemContract || (snap && snap.gemContract) || null;
    const purchaseTier = typeof scene.getPurchaseTier === 'function' ? scene.getPurchaseTier() : Math.min(4, Math.floor(Math.max(0, level - 1) / 100));
    const liveContractPrices = {};
    if (typeof scene.getGemContractPrice === 'function') {
      for (const [k, gk] of [['attune', 'attune'], ['perfect_writ', 'perfect'], ['slate_kit', 'slate']]) {
        try { const p = scene.getGemContractPrice(gk); if (typeof p === 'number' && p > 0) liveContractPrices[k] = p; } catch (_) {}
      }
    }
    const contractsDisabledByRuleset = !!(ruleset && (
      ruleset.gemContracts === false || ruleset.enableGemContracts === false || ruleset.contracts === false
    ));
    const mode = (/season|^s[2-9]\b/i.test(String(modeStr)) || Object.keys(liveContractPrices).length > 0) ? 'season3' : 'classic';
    const contractsEnabled = mode === 'season3' && !contractsDisabledByRuleset;

    const boardGeo = calibrateBoardGeometry(scene, snap);
    const toTile = (t) => {
      if (typeof t.i === 'number' && typeof t.j === 'number') return { tileX: t.i, tileY: t.j };
      if (typeof t.x === 'number' && typeof t.y === 'number') {
        return { tileX: Math.round((t.x - boardGeo.originX) / boardGeo.tilePx), tileY: Math.round((t.y - boardGeo.originY) / boardGeo.tilePx) };
      }
      return { tileX: null, tileY: null };
    };

    const sceneDgUsed = !!(
      scene.downgradeUsed || scene.hasDowngraded || scene.canDowngrade === false ||
      (typeof scene.downgradesLeft === 'number' && scene.downgradesLeft <= 0) ||
      (typeof scene.remainingDowngrades === 'number' && scene.remainingDowngrades <= 0)
    );
    const roundArr = Array.isArray(scene.roundTowers) ? scene.roundTowers : [];
    const roundSet = new Set(roundArr);
    const rawPicks = [], rawRoundPositions = [], rawPickCanDg = [], rawRoundNonGems = [];
    let roundHasResolvedTower = false;

    for (const rt of roundArr) {
      if (!rt) continue;
      const c = classifyLiveTower(rt);
      const coord = toTile(rt);
      if (c && c.kind === 'gem') {
        const towerDgUsed = !!(
          sceneDgUsed || rt.downgraded || rt.hasDowngraded || rt.isDowngraded || rt.downgradedOnce ||
          rt.canDowngrade === false ||
          (typeof rt.downgradeCount === 'number' && rt.downgradeCount > 0) ||
          (typeof rt.downgrades === 'number' && rt.downgrades > 0) ||
          (typeof rt.remainingDowngrades === 'number' && rt.remainingDowngrades <= 0)
        );
        rawPicks.push(c.key);
        rawPickCanDg.push(!towerDgUsed);
        rawRoundPositions.push(Object.assign({ key: c.key }, coord));
      } else {
        roundHasResolvedTower = true;
        if (c && (c.kind === 'special' || c.kind === 'slate')) {
          rawRoundNonGems.push({ kind: c.kind, id: c.id, coord });
        }
      }
    }

    const board = [], specials = [], slates = [], towerPositions = [];
    const towerArr = Array.isArray(scene.towers) ? scene.towers : [];
    for (const t of towerArr) {
      if (roundSet.has(t)) continue;
      const c = classifyLiveTower(t);
      if (!c) continue;
      const coord = toTile(t);
      if (c.kind === 'gem') {
        board.push(c.key);
        towerPositions.push(Object.assign({ kind: 'gem', key: c.key }, coord));
      } else if (c.kind === 'special') {
        specials.push(c.id);
        towerPositions.push(Object.assign({ kind: 'special', id: c.id }, coord));
      } else if (c.kind === 'slate') {
        slates.push(c.id);
        towerPositions.push(Object.assign({ kind: 'slate', id: c.id }, coord));
      }
    }

    const { flagWave, waveActiveSignal } = detectWaveActive(scene, snap, towerArr);
    const pickResolved = !!(roundHasResolvedTower || (waveActiveSignal && rawPicks.length > 0 && rawPicks.length < 5) || (flagWave && rawPicks.length === 5));

    let picks = rawPicks, roundPositions = rawRoundPositions, pickCanDg = rawPickCanDg;
    if (pickResolved) {
      for (let i = 0; i < rawPicks.length; i++) {
        board.push(rawPicks[i]);
        towerPositions.push(Object.assign({ kind: 'gem', key: rawPicks[i] }, rawRoundPositions[i]));
      }
      for (const ng of rawRoundNonGems) {
        if (ng.kind === 'special') {
          specials.push(ng.id);
          towerPositions.push(Object.assign({ kind: 'special', id: ng.id }, ng.coord));
        } else if (ng.kind === 'slate') {
          slates.push(ng.id);
          towerPositions.push(Object.assign({ kind: 'slate', id: ng.id }, ng.coord));
        }
      }
      picks = [];
      roundPositions = [];
      pickCanDg = [];
    }

    const isWaveActive = (picks.length === 0 || pickResolved) && waveActiveSignal;

    return {
      mode, contractsEnabled, level, chanceLevel, gold, lives, nextLifeCost, nextLifeIsLive, repicksUsed,
      isWaveActive, pickResolved, roundArrLen: roundArr.length,
      freeRepick: liveRepickPrice === 0,
      liveRepickPrice, liveProbs, activeGemContract, purchaseTier, liveContractPrices,
      board, specials, slates, towerPositions, roundPositions, picks, pickCanDg, boardGeo,
    };
  }

  // Stateful per-round pick downgrade & post-pick lock tracker (mutates `tracker` and `live`)
  function updateRoundPickTracker(tracker, live) {
    const rKey = `${live.level}:${live.repicksUsed}`;
    if (tracker.roundKey !== rKey || (live.roundArrLen === 0 && live.picks.length === 0)) {
      tracker.roundKey = rKey;
      tracker.maxPicksSeen = 0;
      tracker.initByPos = Object.create(null);
      tracker.downgradedPos = new Set();
    }
    if (live.pickResolved || live.picks.length === 0) return;

    if (live.picks.length >= tracker.maxPicksSeen) {
      tracker.maxPicksSeen = live.picks.length;
    } else if (tracker.maxPicksSeen >= 5 && live.picks.length < 5) {
      // Shrunk from 5 gems to fewer in the same round without repicking -> pick was already made
      for (let i = 0; i < live.picks.length; i++) {
        live.board.push(live.picks[i]);
        if (live.roundPositions[i]) {
          live.towerPositions.push(Object.assign({ kind: 'gem', key: live.picks[i] }, live.roundPositions[i]));
        }
      }
      live.picks = [];
      live.pickCanDg = [];
      live.roundPositions = [];
      live.pickResolved = true;
      return;
    }

    for (let i = 0; i < live.picks.length; i++) {
      const rp = live.roundPositions[i];
      const posKey = (rp && rp.tileX !== null && rp.tileY !== null) ? `${rp.tileX},${rp.tileY}` : `idx:${i}`;
      const curQ = keyQual(live.picks[i]);
      const curG = live.picks[i][1];
      const prev = tracker.initByPos[posKey];
      if (!prev || prev.g !== curG) {
        tracker.initByPos[posKey] = { q: curQ, g: curG };
      } else if (curQ < prev.q) {
        tracker.downgradedPos.add(posKey);
      }
      if (tracker.downgradedPos.has(posKey)) {
        live.pickCanDg[i] = false;
      }
    }
  }

  // Positive gold income & life leaks tracker across last 4 completed waves
  function updateEconTracker(tracker, live) {
    if (tracker.lastLevel === null || live.level < tracker.lastLevel) {
      tracker.lastLevel = live.level;
      tracker.lastGold = live.gold;
      tracker.lastLives = live.lives;
      tracker.curWaveEarned = 0;
      tracker.curWaveLeaks = 0;
      tracker.recentTurns = [];
    } else {
      if (typeof live.gold === 'number' && typeof tracker.lastGold === 'number' && live.gold > tracker.lastGold) {
        tracker.curWaveEarned += (live.gold - tracker.lastGold);
      }
      if (typeof live.lives === 'number' && typeof tracker.lastLives === 'number' && live.lives < tracker.lastLives) {
        tracker.curWaveLeaks += (tracker.lastLives - live.lives);
      }
      if (live.level > tracker.lastLevel) {
        tracker.recentTurns.push({
          level: tracker.lastLevel,
          gold: Math.round(tracker.curWaveEarned),
          leaks: tracker.curWaveLeaks,
        });
        if (tracker.recentTurns.length > 4) tracker.recentTurns.shift();
        tracker.curWaveEarned = 0;
        tracker.curWaveLeaks = 0;
        tracker.lastLevel = live.level;
      }
      tracker.lastGold = live.gold;
      if (typeof live.lives === 'number') tracker.lastLives = live.lives;
    }
    live.recentTurnIncomes = tracker.recentTurns.slice();
    live.curTurnIncome = Math.round(tracker.curWaveEarned);
    live.curWaveLeaks = tracker.curWaveLeaks;
  }

  // Export pure logic & trackers for Node unit testing
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      QUAL, ACTION_RANK, GEMS, SPECIALS, BASE_SLATES, COMBO_SLATES, CHANCE_TABLE,
      buildDefaultConfig, matchPicksExactOrDg, matchSingleKeep, detectPendingSets,
      evaluatePlan, detectNearOneTurnGoals, parseActiveContract, exactSinglePieceProb, computeOdds,
      readLiveSceneState, updateRoundPickTracker, updateEconTracker,
    };
    return;
  }

  // =========================================================================
  // 6. FLOATING UI PANEL, GOAL CONFIG DRAWER & SVG HIGHLIGHT OVERLAY
  // =========================================================================
  const style = document.createElement('style');
  style.textContent = `
    #gtp-root {
      position: fixed; top: 12px; right: 12px; width: 345px; max-height: 92vh;
      background: rgba(15, 23, 42, 0.95); color: #e2e8f0; border: 1px solid #334155;
      border-radius: 10px; box-shadow: 0 12px 32px rgba(0,0,0,0.55);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      font-size: 11.5px; z-index: 999999; display: flex; flex-direction: column; overflow: hidden;
    }
    #gtp-hdr {
      display: flex; align-items: center; justify-content: space-between;
      padding: 7px 10px; background: #1e293b; border-bottom: 1px solid #334155;
      cursor: move; user-select: none;
    }
    #gtp-hdr .title { font-weight: 800; font-size: 12px; color: #f8fafc; letter-spacing: 0.2px; }
    #gtp-hdr .btns { display: flex; gap: 5px; }
    #gtp-hdr button {
      background: #334155; color: #e2e8f0; border: none; border-radius: 5px;
      padding: 2px 7px; font-size: 10.5px; font-weight: 700; cursor: pointer;
    }
    #gtp-hdr button:hover { background: #475569; }
    #gtp-hdr button.active { background: #2563eb; color: #fff; }
    #gtp-body { padding: 8px 10px; overflow-y: auto; display: flex; flex-direction: column; gap: 7px; }
    .gtp-status { background: #0f172a; border: 1px solid #334155; border-radius: 6px; padding: 5px 8px; }
    .gtp-sec-lbl { font-size: 9.5px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.6px; color: #cbd5e1; margin-bottom: 3px; }
    .gtp-pending-box { display: flex; flex-direction: column; gap: 3px; }
    .gtp-pend-row {
      display: flex; justify-content: space-between; align-items: center; gap: 6px;
      background: #1e293b; border-left: 3px solid #f59e0b; border-radius: 4px; padding: 3px 6px; font-size: 10.5px;
    }
    .gtp-picks { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; }
    .gtp-chip {
      padding: 2px 6px; border-radius: 4px; background: #1e293b; border: 1px solid #475569;
      font-weight: 700; font-size: 10.5px; color: #f1f5f9;
    }
    .gtp-move {
      background: #1e293b; border: 1px solid #334155; border-radius: 6px; padding: 6px 8px;
      cursor: pointer; transition: border-color 0.12s;
    }
    .gtp-chip.dg-locked { border-style: dashed; opacity: 0.9; }
    .gtp-move:hover { border-color: #60a5fa; }
    .gtp-move.pinned { border-color: #fbbf24; box-shadow: 0 0 0 1px rgba(251,191,36,0.45); }
    .gtp-move.t1 { border-left: 3px solid #fbbf24; background: rgba(251, 191, 36, 0.08); }
    .gtp-move.t2 { border-left: 3px solid #4ade80; }
    .gtp-move.t3 { border-left: 3px solid #38bdf8; }
    .gtp-move-top { display: flex; justify-content: space-between; align-items: center; gap: 6px; margin-bottom: 2px; }
    .gtp-pill { font-size: 9px; font-weight: 800; padding: 1px 5px; border-radius: 3px; background: #334155; color: #f8fafc; }
    .gtp-pill.p1 { background: #b45309; color: #fef3c7; }
    .gtp-pill.p2 { background: #15803d; color: #dcfce7; }
    .gtp-pill.p3 { background: #0369a1; color: #e0f2fe; }
    .gtp-odds-box { background: #0f172a; border: 1px solid #334155; border-radius: 6px; padding: 6px 8px; }
    .gtp-ct-row {
      display: flex; justify-content: space-between; align-items: center; gap: 6px;
      background: #1e293b; border: 1px solid #334155; border-radius: 5px; padding: 4px 7px; font-size: 10.5px;
    }
    .gtp-ct-row.cant { opacity: 0.62; }
    .gtp-cfg {
      background: #0f172a; border: 1px solid #334155; border-radius: 6px; padding: 7px 8px;
      display: flex; flex-direction: column; gap: 6px; max-height: 46vh; overflow-y: auto;
    }
    .gtp-cfg-sticky {
      position: sticky; top: -7px; z-index: 2; background: #0f172a;
      padding: 4px 0 6px; border-bottom: 1px solid #334155; display: flex; flex-direction: column; gap: 4px;
    }
    .gtp-more-btn {
      background: #1e293b; color: #cbd5e1; border: 1px solid #334155; border-radius: 5px;
      padding: 3px 6px; font-size: 10px; font-weight: 700; cursor: pointer; width: 100%; margin-top: 2px;
    }
    .gtp-more-btn:hover { background: #334155; color: #f8fafc; }
    .gtp-cfg-row { display: flex; justify-content: space-between; align-items: center; gap: 4px; padding: 2px 0; border-bottom: 1px solid rgba(51,65,85,0.45); }
    .gtp-cfg-row:last-child { border-bottom: none; }
    .gtp-seg { display: inline-flex; border-radius: 4px; overflow: hidden; border: 1px solid #475569; }
    .gtp-seg button {
      background: #1e293b; color: #94a3b8; border: none; padding: 1px 5px; font-size: 9.5px; font-weight: 700; cursor: pointer;
    }
    .gtp-seg button.on-off { background: #334155; color: #cbd5e1; }
    .gtp-seg button.on-1t { background: #2563eb; color: #fff; }
    .gtp-seg button.on-multi_perf { background: #7c3aed; color: #fff; }
    .gtp-seg button.on-multi { background: #059669; color: #fff; }
    .gtp-tier-btn {
      background: #334155; color: #f8fafc; border: none; border-radius: 3px;
      padding: 1px 5px; font-size: 9.5px; font-weight: 800; cursor: pointer; min-width: 24px;
    }
    .gtp-tier-btn.p1 { background: #b45309; color: #fef3c7; }
    .gtp-tier-btn.p2 { background: #15803d; color: #dcfce7; }
    .gtp-tier-btn.p3 { background: #0369a1; color: #e0f2fe; }
    .gtp-hint { color: #cbd5e1; font-size: 10.5px; text-align: center; padding: 4px; }
    .gtp-near-alert {
      background: rgba(245, 158, 11, 0.14); border: 1px solid #f59e0b; border-radius: 6px;
      padding: 5px 7px; font-size: 10.5px; color: #fef3c7; line-height: 1.35; margin-bottom: 4px;
    }
  `;
  document.head.appendChild(style);

  const ver = (typeof GM_info !== 'undefined' && GM_info.script && GM_info.script.version) ? GM_info.script.version : SCRIPT_VERSION;
  const root = document.createElement('div');
  root.id = 'gtp-root';
  root.innerHTML = `
    <div id="gtp-hdr">
      <span class="title">💎 GemTD Planner v${escHtml(ver)}</span>
      <div class="btns">
        <button id="gtp-btn-cfg">⚙ Goals</button>
        <button id="gtp-btn-min" title="Collapse / expand (Alt+G)">−</button>
      </div>
    </div>
    <div id="gtp-body">
      <div id="gtp-status" class="gtp-status">Start or resume a match to activate.</div>
      <div id="gtp-cfg-panel" style="display:none;"></div>
      <div id="gtp-pending"></div>
      <div id="gtp-picks"></div>
      <div id="gtp-matches"></div>
      <div id="gtp-repick"></div>
      <div id="gtp-contracts"></div>
    </div>
  `;
  document.body.appendChild(root);

  const elBody = root.querySelector('#gtp-body');
  const elStatus = root.querySelector('#gtp-status');
  const elCfgPanel = root.querySelector('#gtp-cfg-panel');
  const elPending = root.querySelector('#gtp-pending');
  const elPicks = root.querySelector('#gtp-picks');
  const elMatches = root.querySelector('#gtp-matches');
  const elRepick = root.querySelector('#gtp-repick');
  const elContracts = root.querySelector('#gtp-contracts');
  const btnCfg = root.querySelector('#gtp-btn-cfg');
  const btnMin = root.querySelector('#gtp-btn-min');

  const svgNS = 'http://www.w3.org/2000/svg';
  const hlSvg = document.createElementNS(svgNS, 'svg');
  hlSvg.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:999998;';
  document.body.appendChild(hlSvg);

  let liveScene = window.__GTD_SCENE__ || null;
  let config = loadConfig();
  let state = {
    mode: 'season3', level: 1, chanceLevel: 0, gold: 0, lives: null,
    board: [], specials: [], slates: [], picks: [], pickCanDg: [],
    towerPositions: [], roundPositions: [], boardGeo: null,
    isWaveActive: false, pickResolved: false,
  };
  const UI_STORAGE_KEY = 'gemtd_goal_planner_ui_v1';
  function loadUiState() {
    try {
      const parsed = JSON.parse(localStorage.getItem(UI_STORAGE_KEY) || 'null');
      return (parsed && typeof parsed === 'object') ? parsed : {};
    } catch (_) { return {}; }
  }
  function saveUiState(patch) {
    try {
      const next = Object.assign(loadUiState(), patch);
      localStorage.setItem(UI_STORAGE_KEY, JSON.stringify(next));
    } catch (_) {}
  }
  function clampPanelPosition() {
    if (root.style.left && root.style.left !== 'auto') {
      const curL = parseFloat(root.style.left);
      const curT = parseFloat(root.style.top);
      if (Number.isFinite(curL)) root.style.left = `${Math.max(0, Math.min(window.innerWidth - 100, curL))}px`;
      if (Number.isFinite(curT)) root.style.top = `${Math.max(0, Math.min(window.innerHeight - 40, curT))}px`;
    }
  }

  const savedUi = loadUiState();
  let collapsed = !!savedUi.collapsed;
  let cfgOpen = false;
  let showAllMatches = false;
  let pinnedMatchUid = null;
  let pinnedCoords = null;
  let lastPicksSig = '';
  let lastFp = '';
  let lastOddsFp = '';
  let lastOddsCache = null;

  if (typeof savedUi.left === 'number' && typeof savedUi.top === 'number') {
    root.style.left = `${savedUi.left}px`;
    root.style.top = `${savedUi.top}px`;
    root.style.right = 'auto';
    clampPanelPosition();
  }
  if (collapsed) {
    elBody.style.display = 'none';
    btnMin.textContent = '+';
  }
  window.addEventListener('resize', () => {
    clampPanelPosition();
    if (pinnedCoords && !collapsed) showTileHighlights(pinnedCoords);
  });

  const clearHighlights = () => { hlSvg.replaceChildren(); };

  function showTileHighlights(coords) {
    clearHighlights();
    if (!coords || !coords.length || !state.boardGeo) return;
    const canvas = (liveScene && liveScene.sys && liveScene.sys.game && liveScene.sys.game.canvas) || document.querySelector('canvas');
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const cw = canvas.width || rect.width, ch = canvas.height || rect.height;
    if (!cw || !ch) return;
    const sx = rect.width / cw, sy = rect.height / ch;
    const { tilePx, originX, originY } = state.boardGeo;

    for (const pt of coords) {
      if (pt.x === null || pt.y === null) continue;
      const c = document.createElementNS(svgNS, 'circle');
      c.setAttribute('cx', rect.left + (originX + pt.x * tilePx) * sx);
      c.setAttribute('cy', rect.top + (originY + pt.y * tilePx) * sy);
      c.setAttribute('r', Math.max(9, tilePx * sx * 0.72));
      c.setAttribute('fill', pt.kind === 'board' ? 'rgba(251,191,36,0.22)' : 'rgba(74,222,128,0.25)');
      c.setAttribute('stroke', pt.kind === 'board' ? '#fbbf24' : '#4ade80');
      c.setAttribute('stroke-width', '2.5');
      hlSvg.appendChild(c);
    }
  }

  function resolveCoordsForMatch(m) {
    const pts = [];
    const roundPos = state.roundPositions || [];
    const usedR = new Set(), usedB = new Set();

    if (Array.isArray(m.pickIndices) && m.pickIndices.length > 0) {
      for (const idx of m.pickIndices) {
        const rp = roundPos[idx];
        if (rp && !usedR.has(idx) && rp.tileX !== null) {
          usedR.add(idx);
          pts.push({ x: rp.tileX, y: rp.tileY, kind: 'pick' });
        }
      }
    } else {
      for (const pk of (m.pickKeys || [])) {
        const idx = roundPos.findIndex((r, i) => !usedR.has(i) && r.key === pk && r.tileX !== null);
        if (idx >= 0) {
          usedR.add(idx);
          pts.push({ x: roundPos[idx].tileX, y: roundPos[idx].tileY, kind: 'pick' });
        }
      }
    }

    const towerPos = state.towerPositions || [];
    for (const bk of (m.boardKeys || [])) {
      const idx = towerPos.findIndex((t, i) => !usedB.has(i) && t.kind === 'gem' && t.key === bk && t.tileX !== null);
      if (idx >= 0) {
        usedB.add(idx);
        pts.push({ x: towerPos[idx].tileX, y: towerPos[idx].tileY, kind: 'board' });
      }
    }
    return pts;
  }

  function renderConfigPanel() {
    if (!cfgOpen) { elCfgPanel.style.display = 'none'; return; }
    elCfgPanel.style.display = 'block';
    const modeLabel = (m) => m === 'off' ? 'Off' : (m === '1t' ? '1T' : (m === 'multi_perf' ? '5X' : 'Multi'));
    const modeTitle = (m) => m === 'multi_perf' ? 'Multi-turn, but only start with the Perfect (5X) piece' : '';

    let html = `<div class="gtp-cfg">
      <div class="gtp-cfg-sticky">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <span style="font-weight:800;color:#f8fafc;" title="Caps how many new multi-turn sets can be started at once">Max Pending Sets: <b>${config.maxPending}</b></span>
          <div style="display:flex;gap:4px;">
            <button class="gtp-tier-btn" data-act="mp-dec" title="Decrease max pending">−</button>
            <button class="gtp-tier-btn" data-act="mp-inc" title="Increase max pending">+</button>
            <button class="gtp-tier-btn" data-act="preset-1t" title="Set all multi-turn targets to 1T Only">1T Only</button>
            <button class="gtp-tier-btn" data-act="preset-def" title="Reset all targets to defaults">Reset</button>
          </div>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;font-size:10px;color:#cbd5e1;">
          <label style="display:inline-flex;align-items:center;gap:5px;cursor:pointer;" title="Automatically highlight completions for 2/3 or Perfect-staged board sets even if set to 1T">
            <input type="checkbox" data-act="toggle-autofin" ${config.autoFinishBoardPartials ? 'checked' : ''} style="margin:0;cursor:pointer;">
            Auto-finish board partials
          </label>
        </div>
        <div style="font-size:9.5px;color:#94a3b8;line-height:1.3;">
          <b>1T</b>=1-turn · <b>5X</b>=start on Perfect · <b>Multi</b>=any piece · <b>P1–P3</b>=priority
        </div>
      </div>`;

    for (const grp of TARGET_CATALOG) {
      html += `<div style="margin-top:4px;"><div class="gtp-sec-lbl">${escHtml(grp.group)}</div>`;
      for (const item of grp.items) {
        const tc = config.targets[item.id] || { mode: 'off', tier: 3 };
        const modes = item.allowMultiPerf ? ['off', '1t', 'multi_perf', 'multi'] : (item.allowMulti ? ['off', '1t', 'multi'] : ['off', '1t']);
        html += `<div class="gtp-cfg-row">
          <span style="font-size:10.5px;color:${tc.mode === 'off' ? '#94a3b8' : '#f1f5f9'};">${escHtml(item.label)}</span>
          <div style="display:flex;align-items:center;gap:4px;">
            <button class="gtp-tier-btn p${tc.tier}" data-tier="${item.id}" title="Click to cycle priority P1/P2/P3">P${tc.tier}</button>
            <div class="gtp-seg">
              ${modes.map(m => `<button data-mode="${item.id}:${m}" class="${tc.mode === m ? 'on-' + m : ''}"${modeTitle(m) ? ` title="${modeTitle(m)}"` : ''}>${modeLabel(m)}</button>`).join('')}
            </div>
          </div>
        </div>`;
      }
      html += `</div>`;
    }
    html += `</div>`;
    elCfgPanel.innerHTML = html;
  }

  function renderStatusBar(actC) {
    const modeLbl = state.mode === 'season3' ? 'S3' : 'Classic';
    const lifeCostVal = typeof state.nextLifeCost === 'number' ? state.nextLifeCost : Math.round(50 + Math.max(0, (state.level || 1) - 1) * 3);
    const lifeCostPrefix = state.nextLifeIsLive ? '' : '~';
    const rec = Array.isArray(state.recentTurnIncomes) ? state.recentTurnIncomes : [];
    const goldParts = rec.map(t => `${t.gold}g`);
    const avgGold = rec.length > 0 ? Math.round(rec.reduce((a, b) => a + b.gold, 0) / rec.length) : 0;
    const incTxt = rec.length > 0 ? `${goldParts.join(', ')} (avg ${avgGold}g)` : '—';
    const leakParts = rec.map(t => `<span style="color:${(t.leaks || 0) > 0 ? '#f87171' : '#94a3b8'};font-weight:${(t.leaks || 0) > 0 ? '800' : '600'};">${t.leaks || 0}</span>`);
    const totLeaks = rec.reduce((a, b) => a + (b.leaks || 0), 0);
    const leakTxt = rec.length > 0
      ? `${leakParts.join(', ')} (<span style="color:${totLeaks > 0 ? '#f87171' : '#4ade80'};font-weight:700;">tot ${totLeaks}</span>)`
      : '—';
    const curLeakTag = (state.curWaveLeaks || 0) > 0
      ? ` · <span style="color:#f87171;font-weight:800;">This wave: −${state.curWaveLeaks}♥</span>`
      : '';
    const livesTag = typeof state.lives === 'number'
      ? ` · <span style="color:${state.lives <= 5 ? '#f87171' : '#f43f5e'};font-weight:700;">♥${state.lives}</span>`
      : '';

    elStatus.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <span><b>${modeLbl}</b> · Lv <b>${state.level}</b> · Ch <b>${state.chanceLevel}</b> · <span style="color:#fbbf24;font-weight:700;">${state.gold}g</span>${livesTag}</span>
        <span style="color:${state.isWaveActive ? '#f59e0b' : '#4ade80'};font-weight:700;">${state.isWaveActive ? '⚔ Wave' : '✦ Build'}</span>
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-top:2px;font-size:10px;color:#94a3b8;">
        <span title="Positive gold earned per wave across the last 4 completed waves">Gold (4w): <b style="color:#4ade80;">${incTxt}</b></span>
        <span title="${state.nextLifeIsLive ? 'Live Buy Life cost' : 'Estimated Buy Life cost'}">Next ♥: <b style="color:#f43f5e;">${lifeCostPrefix}${lifeCostVal}g</b></span>
      </div>
      <div style="margin-top:1px;font-size:10px;color:#cbd5e1;" title="Lives lost per wave across the last 4 completed waves">
        Leaks (4w): ${leakTxt}${curLeakTag}
      </div>
      ${actC ? `<div style="margin-top:2px;font-size:10px;color:#fbbf24;">Active Contract: <b>${escHtml(actC.label)}</b> (honored on every repick)</div>` : ''}
    `;
  }

  function renderPendingSets(pending, probs, jumpNeed) {
    if (pending.length === 0) {
      elPending.innerHTML = `<div class="gtp-sec-lbl">Pending on Board (0/${config.maxPending})</div>`;
      return;
    }
    elPending.innerHTML = `<div class="gtp-sec-lbl">Pending on Board (${pending.length}/${config.maxPending})</div><div class="gtp-pending-box">` +
      pending.map(p => {
        const missTxt = p.kind === 'special' ? p.missing.map(dispKey).join(' + ') : p.missing.join(' + ');
        const oddsTxt = (p.kind === 'special' && p.missing.length === 1)
          ? `<b>${(exactSinglePieceProb(p.missing[0], probs, jumpNeed) * 100).toFixed(1)}%</b>/turn`
          : `${p.have.length}/${p.total}`;
        return `<div class="gtp-pend-row">
          <span><b style="color:#f8fafc;">${escHtml(p.name)}</b> <span style="color:#94a3b8;">needs ${escHtml(missTxt)}</span></span>
          <span style="color:#fbbf24;white-space:nowrap;">${oddsTxt}</span>
        </div>`;
      }).join('') + `</div>`;
  }

  function renderPicksStrip(picks, pickCanDg) {
    if (picks.length === 0 || state.pickResolved) {
      elPicks.innerHTML = '';
      return;
    }
    elPicks.innerHTML = `<div class="gtp-picks"><span class="gtp-sec-lbl" style="margin:0 2px 0 0;">Picks:</span>` +
      picks.map((k, idx) => {
        const dgLocked = pickCanDg && pickCanDg[idx] === false;
        const titleAttr = dgLocked ? ' title="Already downgraded once (further downgrade locked)"' : '';
        const badge = dgLocked ? '<span style="color:#fbbf24;font-size:9.5px;margin-left:2px;font-weight:800;">↓</span>' : '';
        return `<span class="gtp-chip${dgLocked ? ' dg-locked' : ''}"${titleAttr} style="border-color:${GEMS[k[1]].color};">${dispKey(k)}${badge}</span>`;
      }).join('') + `</div>`;
  }

  function renderMatchesList(picks, evalRes, nearGoals = []) {
    if (state.isWaveActive) {
      elMatches.innerHTML = `<div class="gtp-hint">Wave in progress.</div>`;
    } else if (state.pickResolved) {
      elMatches.innerHTML = `<div class="gtp-hint">Pick locked for Wave ${state.level}.</div>`;
    } else if (picks.length === 0) {
      elMatches.innerHTML = `<div class="gtp-hint">Place 5 gems to highlight goal matches.</div>`;
    } else if (picks.length < 5) {
      if (nearGoals.length === 0) {
        elMatches.innerHTML = `<div class="gtp-hint">Placed ${picks.length}/5 gems — place all 5 to evaluate choices.</div>`;
        return;
      }
      if (pinnedMatchUid && !nearGoals.some(m => m.uid === pinnedMatchUid)) {
        pinnedMatchUid = null;
        pinnedCoords = null;
        clearHighlights();
      }
      const rem = 5 - picks.length;
      const visible = showAllMatches ? nearGoals : nearGoals.slice(0, 4);
      const hiddenCount = nearGoals.length - visible.length;
      const moreBtn = nearGoals.length > 4
        ? `<button class="gtp-more-btn" data-act="toggle-more">${showAllMatches ? 'Show top 4' : `Show all (+${hiddenCount} more)`}</button>`
        : '';
      elMatches.innerHTML = `<div class="gtp-near-alert">⚠ <b>1-Turn Goal 1 gem away</b> (${picks.length}/5 placed, ${rem} left) — be mindful of placement for the rest of your picks!</div><div style="display:flex;flex-direction:column;gap:4px;">` +
        visible.map(m => {
          const coords = resolveCoordsForMatch(m);
          const hl = escHtml(JSON.stringify(coords));
          const isPinned = pinnedMatchUid === m.uid;
          if (isPinned) pinnedCoords = coords;
          return `<div class="gtp-move t${m.tier}${isPinned ? ' pinned' : ''}" data-uid="${escHtml(m.uid)}" data-hl="${hl}" title="Hover to preview placed tiles · Click to ${isPinned ? 'unpin' : 'pin'} highlights">
            <div class="gtp-move-top">
              <span class="gtp-pill p${m.tier}" title="Priority tier P${m.tier}">P${m.tier}</span>
              <span class="gtp-pill">${isPinned ? '📌 ' : ''}${escHtml(m.badge)}</span>
            </div>
            <div style="font-weight:700;color:#f8fafc;">${escHtml(m.title)}</div>
            <div style="font-size:10px;color:#cbd5e1;margin-top:1px;">${escHtml(m.detail)}</div>
          </div>`;
        }).join('') + `</div>${moreBtn}`;
    } else if (evalRes.matches.length === 0) {
      elMatches.innerHTML = `<div class="gtp-hint" style="color:#f87171;">No configured goal match in these 5 picks.</div>`;
    } else {
      if (pinnedMatchUid && !evalRes.matches.some(m => m.uid === pinnedMatchUid)) {
        pinnedMatchUid = null;
        pinnedCoords = null;
        clearHighlights();
      }
      const visible = showAllMatches ? evalRes.matches : evalRes.matches.slice(0, 6);
      const hiddenCount = evalRes.matches.length - visible.length;
      const moreBtn = evalRes.matches.length > 6
        ? `<button class="gtp-more-btn" data-act="toggle-more">${showAllMatches ? 'Show top 6' : `Show all (+${hiddenCount} more)`}</button>`
        : '';
      elMatches.innerHTML = `<div class="gtp-sec-lbl" title="Hover to preview board tiles · Click any card to pin highlights">Matching Choices (${evalRes.matches.length})</div><div style="display:flex;flex-direction:column;gap:4px;">` +
        visible.map(m => {
          const coords = resolveCoordsForMatch(m);
          const hl = escHtml(JSON.stringify(coords));
          const isPinned = pinnedMatchUid === m.uid;
          if (isPinned) pinnedCoords = coords;
          return `<div class="gtp-move t${m.tier}${isPinned ? ' pinned' : ''}" data-uid="${escHtml(m.uid)}" data-hl="${hl}" title="Click to ${isPinned ? 'unpin' : 'pin'} board highlights">
            <div class="gtp-move-top">
              <span class="gtp-pill p${m.tier}" title="Priority tier P${m.tier}">P${m.tier}</span>
              <span class="gtp-pill">${isPinned ? '📌 ' : ''}${escHtml(m.badge)}</span>
            </div>
            <div style="font-weight:700;color:#f8fafc;">${escHtml(m.title)}</div>
            <div style="font-size:10px;color:#cbd5e1;margin-top:1px;">${escHtml(m.detail)}</div>
          </div>`;
        }).join('') + `</div>${moreBtn}`;
    }
  }

  function renderRepickBox(readyToEvaluate) {
    if (!readyToEvaluate || !lastOddsCache) {
      elRepick.innerHTML = '';
      return;
    }
    const ro = lastOddsCache.repickOdds;
    const costLbl = ro.repickCost === 0 ? 'FREE' : `${ro.repickCost}g`;
    const beatColor = ro.pBeat >= 0.35 ? '#4ade80' : (ro.pBeat >= 0.15 ? '#fbbf24' : '#94a3b8');
    elRepick.innerHTML = `<div class="gtp-odds-box">
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <span style="font-weight:800;color:#f8fafc;">Repick Odds (${costLbl})</span>
        <span style="font-weight:800;color:${beatColor};" title="Probability a repick produces a strictly higher-priority match than your current best choice">Beat: ${(ro.pBeat * 100).toFixed(1)}%</span>
      </div>
      <div style="font-size:10px;color:#94a3b8;margin-top:2px;">
        P1: <b>${(ro.pP1 * 100).toFixed(1)}%</b> · Any 1T: <b>${(ro.p1T * 100).toFixed(1)}%</b> · Finish Set: <b>${(ro.pFinish * 100).toFixed(1)}%</b> · Any Goal: <b>${(ro.pAny * 100).toFixed(1)}%</b>
      </div>
    </div>`;
  }

  function renderContractsList(actC) {
    if (state.mode !== 'season3' || state.contractsEnabled === false || state.isWaveActive || actC || !lastOddsCache || lastOddsCache.contracts.length === 0) {
      elContracts.innerHTML = '';
      return;
    }
    const rCost = lastOddsCache.repickOdds.repickCost;
    const rLbl = rCost === 0 ? 'FREE' : `${rCost}g`;
    elContracts.innerHTML = `<div class="gtp-sec-lbl">Best Contracts vs. Repick (${rLbl})</div><div style="display:flex;flex-direction:column;gap:4px;">` +
      lastOddsCache.contracts.map(c => {
        const canAfford = (state.gold || 0) >= c.cost;
        let cmpTxt, cmpCol;
        if (rCost === 0) {
          cmpTxt = 'Free repick';
          cmpCol = '#38bdf8';
        } else if (!Number.isFinite(c.roiVsRepick) || c.roiVsRepick >= 1) {
          cmpTxt = Number.isFinite(c.roiVsRepick) ? `${c.roiVsRepick.toFixed(1)}× repick` : 'Beats repick';
          cmpCol = '#4ade80';
        } else if (c.rollsToBeatRepick <= 4) {
          cmpTxt = `≥${c.rollsToBeatRepick} rolls`;
          cmpCol = '#fbbf24';
        } else {
          cmpTxt = 'Repick >';
          cmpCol = '#94a3b8';
        }
        const tip = rCost === 0
          ? 'Use your free repick before buying a contract'
          : `Contract ROI: ${c.valPer100g.toFixed(2)}/100g vs Repick (${rCost}g): ${c.repickValPer100g.toFixed(2)}/100g` +
            (Number.isFinite(c.rollsToBeatRepick) ? ` (beats repick at ≥${c.rollsToBeatRepick} roll${c.rollsToBeatRepick > 1 ? 's' : ''} this turn)` : '');
        return `<div class="gtp-ct-row ${canAfford ? '' : 'cant'}" title="${escHtml(tip)}">
          <div>
            <div style="font-weight:700;color:#f1f5f9;">${escHtml(c.label)}</div>
            <div style="font-size:10px;color:#4ade80;">${escHtml(c.driver)}</div>
          </div>
          <div style="text-align:right;white-space:nowrap;">
            <div style="font-weight:800;color:${canAfford ? '#fbbf24' : '#94a3b8'};">${c.cost}g</div>
            <div style="font-size:9.5px;font-weight:700;color:${cmpCol};">${cmpTxt}</div>
          </div>
        </div>`;
      }).join('') + `</div>`;
  }

  function renderAll() {
    const actC = parseActiveContract(state.activeGemContract);
    const boardCounts = toCounts(state.board || []);
    const boardSlates = state.slates || [];
    const probs = resolveProbs(state);
    const jumpNeed = jumpNeedForMode(state.mode);
    const picks = state.picks || [];
    const pickCanDg = Array.isArray(state.pickCanDg) && state.pickCanDg.length === picks.length ? state.pickCanDg : null;
    const readyToEvaluate = picks.length === 5 && !state.pickResolved && !state.isWaveActive;
    const midPickPhase = picks.length > 0 && picks.length < 5 && !state.pickResolved && !state.isWaveActive;
    const picksSig = (readyToEvaluate || midPickPhase) ? `${state.level}:${state.repicksUsed}:${picks.join(',')}:${(pickCanDg || []).join(',')}` : '';
    if (picksSig !== lastPicksSig) {
      lastPicksSig = picksSig;
      showAllMatches = false;
      pinnedMatchUid = null;
      pinnedCoords = null;
      clearHighlights();
    }

    const evalRes = readyToEvaluate
      ? evaluatePlan(picks, boardCounts, boardSlates, config, null, false, pickCanDg, jumpNeed)
      : { matches: [], pending: detectPendingSets(boardCounts, boardSlates, config), hasAny: false, bestTier: 99, bestAction: 0 };
    const nearGoals = midPickPhase ? detectNearOneTurnGoals(picks, config, pickCanDg, jumpNeed) : [];

    renderStatusBar(actC);
    renderPendingSets(evalRes.pending, probs, jumpNeed);
    renderPicksStrip(picks, pickCanDg);
    renderMatchesList(picks, evalRes, nearGoals);

    const needContracts = state.mode === 'season3' && state.contractsEnabled !== false && !actC && !state.isWaveActive;
    if (readyToEvaluate || needContracts) {
      const oddsFp = JSON.stringify({
        m: state.mode, ce: state.contractsEnabled, c: state.chanceLevel, lp: state.liveProbs,
        b: state.board, sl: state.slates, ct: state.activeGemContract, w: state.isWaveActive,
        bt: evalRes.bestTier, ba: evalRes.bestAction, cp: state.liveContractPrices, pt: state.purchaseTier,
        r: state.repicksUsed, rp: state.liveRepickPrice, fr: state.freeRepick, cfg: config,
      });
      if (oddsFp !== lastOddsFp) {
        lastOddsFp = oddsFp;
        lastOddsCache = computeOdds(state, config, evalRes);
      }
    }

    renderRepickBox(readyToEvaluate);
    renderContractsList(actC);
  }

  // Event listeners
  elCfgPanel.addEventListener('change', (e) => {
    if (e.target && e.target.getAttribute('data-act') === 'toggle-autofin') {
      config.autoFinishBoardPartials = !!e.target.checked;
      saveConfig(config);
      lastOddsFp = '';
      renderAll();
    }
  });

  elCfgPanel.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    const act = btn.getAttribute('data-act');
    if (act === 'mp-dec') config.maxPending = Math.max(1, config.maxPending - 1);
    else if (act === 'mp-inc') config.maxPending = Math.min(5, config.maxPending + 1);
    else if (act === 'preset-def') config = buildDefaultConfig();
    else if (act === 'preset-1t') {
      for (const k of Object.keys(config.targets)) {
        if (config.targets[k].mode === 'multi' || config.targets[k].mode === 'multi_perf') config.targets[k].mode = '1t';
      }
    }
    const tierId = btn.getAttribute('data-tier');
    if (tierId && config.targets[tierId]) {
      config.targets[tierId].tier = (config.targets[tierId].tier % 3) + 1;
    }
    const modePair = btn.getAttribute('data-mode');
    if (modePair) {
      const [id, m] = modePair.split(':');
      if (config.targets[id] && VALID_MODES.has(m)) config.targets[id].mode = m;
    }
    saveConfig(config);
    lastOddsFp = '';
    renderConfigPanel();
    renderAll();
  });

  btnCfg.addEventListener('click', () => {
    cfgOpen = !cfgOpen;
    btnCfg.classList.toggle('active', cfgOpen);
    renderConfigPanel();
  });

  function toggleCollapsed() {
    collapsed = !collapsed;
    elBody.style.display = collapsed ? 'none' : 'flex';
    btnMin.textContent = collapsed ? '+' : '−';
    saveUiState({ collapsed });
    if (collapsed) {
      clearHighlights();
    } else {
      syncFromPage(true);
      if (pinnedCoords) showTileHighlights(pinnedCoords);
    }
  }
  btnMin.addEventListener('click', toggleCollapsed);
  window.addEventListener('keydown', (e) => {
    const tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'g') {
      e.preventDefault();
      toggleCollapsed();
    }
  });

  elMatches.addEventListener('click', (e) => {
    const more = e.target.closest('[data-act="toggle-more"]');
    if (more) {
      showAllMatches = !showAllMatches;
      renderAll();
      return;
    }
    const card = e.target.closest('.gtp-move');
    if (!card) return;
    const uid = card.getAttribute('data-uid');
    const raw = card.getAttribute('data-hl');
    if (pinnedMatchUid === uid) {
      pinnedMatchUid = null;
      pinnedCoords = null;
      clearHighlights();
    } else {
      pinnedMatchUid = uid;
      try { pinnedCoords = JSON.parse(raw || '[]'); } catch (_) { pinnedCoords = null; }
      if (pinnedCoords) showTileHighlights(pinnedCoords);
    }
    renderAll();
  });
  elMatches.addEventListener('mouseover', (e) => {
    const card = e.target.closest('.gtp-move');
    if (!card) return;
    const raw = card.getAttribute('data-hl');
    if (!raw) return;
    try { showTileHighlights(JSON.parse(raw)); } catch (_) {}
  });
  elMatches.addEventListener('mouseout', (e) => {
    if (!e.relatedTarget || !elMatches.contains(e.relatedTarget)) {
      if (pinnedCoords && !collapsed) showTileHighlights(pinnedCoords);
      else clearHighlights();
    }
  });

  // Panel drag handle
  let dragging = false, offX = 0, offY = 0;
  root.querySelector('#gtp-hdr').addEventListener('mousedown', (e) => {
    if (e.target.tagName === 'BUTTON') return;
    dragging = true;
    const r = root.getBoundingClientRect();
    offX = e.clientX - r.left;
    offY = e.clientY - r.top;
  });
  window.addEventListener('mousemove', (e) => {
    if (!dragging) return;
    root.style.left = `${Math.max(0, Math.min(window.innerWidth - 100, e.clientX - offX))}px`;
    root.style.top = `${Math.max(0, Math.min(window.innerHeight - 40, e.clientY - offY))}px`;
    root.style.right = 'auto';
  });
  window.addEventListener('mouseup', () => {
    if (!dragging) return;
    dragging = false;
    const r = root.getBoundingClientRect();
    saveUiState({ left: Math.round(r.left), top: Math.round(r.top) });
  });

  // =========================================================================
  // 7. PHASER SCENE HOOK & POLLING LOOP (100% Read-Only)
  // =========================================================================
  let gemtdHooked = false;
  let phaserHooked = false;
  function attachSceneHook() {
    if (liveScene && liveScene.sys && liveScene.sys.isDestroyed) {
      liveScene = null;
      if (window.__GTD_SCENE__ && window.__GTD_SCENE__.sys && window.__GTD_SCENE__.sys.isDestroyed) {
        window.__GTD_SCENE__ = null;
      }
      gemtdHooked = false;
      phaserHooked = false;
    }
    if (liveScene) return;
    if (window.__GTD_SCENE__ && !(window.__GTD_SCENE__.sys && window.__GTD_SCENE__.sys.isDestroyed)) {
      liveScene = window.__GTD_SCENE__;
      syncFromPage(true);
      return;
    }

    // Primary: GemTD exposes its game scene class on window.GemTD.default.prototype
    if (!gemtdHooked && window.GemTD && window.GemTD.default && window.GemTD.default.prototype) {
      const proto = window.GemTD.default.prototype;
      const hookNames = [
        'pointerMove', 'towerClicked', 'mapClicked', 'setSelectedTower',
        'updateInfoText', 'stepSimulation', 'revealPlacedTower',
        'keepClicked', 'repickClicked', 'update',
      ];
      const origs = {};
      let captured = false;
      for (const name of hookNames) {
        if (typeof proto[name] !== 'function') continue;
        origs[name] = proto[name];
        proto[name] = function (...args) {
          if (!captured && this && (Array.isArray(this.towers) || typeof this.captureSaveSnapshot === 'function')) {
            captured = true;
            for (const h of Object.keys(origs)) proto[h] = origs[h];
            liveScene = this;
            window.__GTD_SCENE__ = this;
            syncFromPage(true);
          }
          return origs[name].apply(this, args);
        };
      }
      if (Object.keys(origs).length > 0) gemtdHooked = true;
    }

    // Fallback: Phaser.Scene.prototype (only mark hooked if at least one method was wrapped)
    if (!phaserHooked && window.Phaser && window.Phaser.Scene && window.Phaser.Scene.prototype) {
      const proto = window.Phaser.Scene.prototype;
      const origs = {};
      let captured = false;
      for (const name of ['update', 'render']) {
        if (typeof proto[name] !== 'function') continue;
        origs[name] = proto[name];
        proto[name] = function (...args) {
          if (!captured && this && Array.isArray(this.towers)) {
            captured = true;
            for (const h of Object.keys(origs)) proto[h] = origs[h];
            liveScene = this;
            window.__GTD_SCENE__ = this;
            syncFromPage(true);
          }
          return origs[name].apply(this, args);
        };
      }
      if (Object.keys(origs).length > 0) phaserHooked = true;
    }
  }

  const econTracker = { lastLevel: null, lastGold: null, lastLives: null, curWaveEarned: 0, curWaveLeaks: 0, recentTurns: [] };
  const roundPickTracker = { roundKey: null, maxPicksSeen: 0, initByPos: Object.create(null), downgradedPos: new Set() };

  function syncFromPage(force = false) {
    if (liveScene && liveScene.sys && liveScene.sys.isDestroyed) {
      liveScene = null;
      return;
    }
    if (window.__GTD_SCENE__ && !liveScene) liveScene = window.__GTD_SCENE__;
    if (!liveScene) return;
    const live = readLiveSceneState(liveScene);
    if (!live) return;

    updateRoundPickTracker(roundPickTracker, live);
    updateEconTracker(econTracker, live);

    const fpGold = (live.isWaveActive && live.picks.length === 0) ? Math.floor((live.gold || 0) / 100) : live.gold;
    const fp = JSON.stringify({
      m: live.mode, l: live.level, c: live.chanceLevel, lp: live.liveProbs, g: fpGold, lv: live.lives, r: live.repicksUsed,
      rp: live.liveRepickPrice, fr: live.freeRepick, b: live.board, sl: live.slates, p: live.picks, cdg: live.pickCanDg, pr: live.pickResolved,
      ct: live.activeGemContract, cp: live.liveContractPrices, w: live.isWaveActive,
      nl: live.nextLifeCost, clk: live.curWaveLeaks,
      inc: live.recentTurnIncomes.map(x => `${x.gold}:${x.leaks}`),
    });
    state = live;
    if (collapsed) return;
    if (!force && fp === lastFp) return;
    lastFp = fp;
    renderAll();
  }

  attachSceneHook();
  setInterval(() => {
    if (!liveScene || (liveScene.sys && liveScene.sys.isDestroyed)) attachSceneHook();
    syncFromPage(false);
  }, 500);
  if (liveScene) syncFromPage(true);
})();
