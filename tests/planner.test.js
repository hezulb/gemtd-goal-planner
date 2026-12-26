'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const planner = require('../gemtd_planner.user.js');

const {
  QUAL,
  ACTION_RANK,
  GEMS,
  SPECIALS,
  BASE_SLATES,
  COMBO_SLATES,
  CHANCE_TABLE,
  buildDefaultConfig,
  matchPicksExactOrDg,
  matchSingleKeep,
  detectPendingSets,
  evaluatePlan,
  detectNearOneTurnGoals,
  parseActiveContract,
  exactSinglePieceProb,
  computeOdds,
  readLiveSceneState,
  updateRoundPickTracker,
  updateEconTracker,
} = planner;

describe('Core constants & default config', () => {
  it('exports valid recipe tables and normalized chance table', () => {
    assert.equal(Object.keys(GEMS).length, 8);
    assert.equal(SPECIALS.length, 13);
    assert.equal(BASE_SLATES.length, 8);
    assert.equal(COMBO_SLATES.length, 4);
    assert.equal(CHANCE_TABLE.length, 9);
    for (const row of CHANCE_TABLE) {
      const sum = row.reduce((a, b) => a + b, 0);
      assert.ok(Math.abs(sum - 1) < 1e-9, `chance row sums to ${sum}`);
    }
  });

  it('builds a valid default config with expected S3 defaults', () => {
    const cfg = buildDefaultConfig();
    assert.equal(cfg.maxPending, 3);
    assert.equal(cfg.autoFinishBoardPartials, true);
    assert.deepEqual(cfg.targets.paragon, { mode: '1t', tier: 1 });
    assert.deepEqual(cfg.targets['6D'], { mode: '1t', tier: 1 });
    assert.deepEqual(cfg.targets['6E'], { mode: '1t', tier: 1 });
    assert.deepEqual(cfg.targets['6O'], { mode: '1t', tier: 1 });
    assert.deepEqual(cfg.targets['6A'], { mode: '1t', tier: 2 });
    assert.deepEqual(cfg.targets['6R'], { mode: '1t', tier: 2 });
    assert.deepEqual(cfg.targets['6S'], { mode: '1t', tier: 2 });
    assert.deepEqual(cfg.targets['6Q'], { mode: '1t', tier: 3 });
    assert.deepEqual(cfg.targets['6T'], { mode: '1t', tier: 3 });
    assert.deepEqual(cfg.targets.slate_ancient, { mode: '1t', tier: 1 });
    assert.deepEqual(cfg.targets.slate_wraith, { mode: '1t', tier: 1 });
    assert.deepEqual(cfg.targets.slate_elder, { mode: '1t', tier: 3 });
    assert.deepEqual(cfg.targets.slate_viper, { mode: 'multi', tier: 1 });
    assert.deepEqual(cfg.targets.sp_gold, { mode: 'multi', tier: 1 });
    assert.deepEqual(cfg.targets.sp_dark_emerald, { mode: 'multi', tier: 1 });
    assert.deepEqual(cfg.targets.sp_jade, { mode: 'multi', tier: 1 });
    assert.deepEqual(cfg.targets.sp_pink_diamond, { mode: 'multi_perf', tier: 1 });
    assert.deepEqual(cfg.targets.sp_black_opal, { mode: 'multi', tier: 2 });
    assert.deepEqual(cfg.targets.sp_tourmaline, { mode: 'multi', tier: 2 });
    assert.deepEqual(cfg.targets.sp_red_crystal, { mode: 'multi', tier: 2 });
    assert.deepEqual(cfg.targets.sp_yellow_saph, { mode: 'multi', tier: 2 });
    assert.deepEqual(cfg.targets.sp_blood_stone, { mode: '1t', tier: 2 });
    assert.deepEqual(cfg.targets.sp_uranium, { mode: '1t', tier: 2 });
    assert.deepEqual(cfg.targets.sp_star_ruby, { mode: '1t', tier: 2 });
    assert.deepEqual(cfg.targets.sp_silver, { mode: '1t', tier: 2 });
    assert.deepEqual(cfg.targets.sp_malachite, { mode: '1t', tier: 3 });
  });
});

describe('matchPicksExactOrDg', () => {
  it('prefers 0-downgrade exact match over 1-step downgrade', () => {
    const res = matchPicksExactOrDg(['4O', '3D', '2Q', '3Q', '0A'], ['4O', '3D', '2Q']);
    assert.ok(res);
    assert.equal(res.dgCount, 0);
    assert.deepEqual(res.dgs, []);
  });

  it('uses 1-step downgrade when eligible and blocks already-downgraded picks', () => {
    const ok = matchPicksExactOrDg(['4O', '4D', '2Q', '0A', '0R'], ['4O', '3D', '2Q'], [true, true, true, true, true]);
    assert.ok(ok);
    assert.equal(ok.dgCount, 1);
    assert.equal(ok.dgs[0].from, '4D');
    assert.equal(ok.dgs[0].to, '3D');

    const blocked = matchPicksExactOrDg(
      ['4O', '4D', '2Q', '0A', '0R'],
      ['4O', '3D', '2Q'],
      [true, false, true, true, true],
    );
    assert.equal(blocked, null);
  });
});

describe('matchSingleKeep', () => {
  it('matches exact, 2x combine, 3x/4x jump-combine, and 1-step downgrade in priority order', () => {
    assert.equal(matchSingleKeep(['4O', '3O', '3O', '2O', '2O'], '4O').mode, 'exact');
    assert.equal(matchSingleKeep(['3O', '3O', '2O', '2O', '2O'], '4O').mode, 'combine2');

    // Season 3 (jumpNeed=3) succeeds with 3x 2O -> 4O; Classic (jumpNeed=4) does not
    assert.equal(matchSingleKeep(['2O', '2O', '2O', '0A', '0R'], '4O', 3).mode, 'combineJump');
    assert.equal(matchSingleKeep(['2O', '2O', '2O', '0A', '0R'], '4O', 4), null);
    assert.equal(matchSingleKeep(['2O', '2O', '2O', '2O', '0R'], '4O', 4).mode, 'combineJump');

    // 1-step downgrade respects canDg lock
    assert.equal(matchSingleKeep(['4D', '0A', '0R', '0E', '0S'], '3D', 3, [true, true, true, true, true]).mode, 'dg');
    assert.equal(matchSingleKeep(['4D', '0A', '0R', '0E', '0S'], '3D', 3, [false, true, true, true, true]), null);
  });
});

describe('evaluatePlan & detectPendingSets', () => {
  it('detects Paragon (3x same 5X) as P1 1T match', () => {
    const cfg = buildDefaultConfig();
    const res = evaluatePlan(['4O', '4O', '4O', '1A', '0R'], {}, [], cfg);
    assert.equal(res.hasAny, true);
    assert.equal(res.hasP1, true);
    assert.equal(res.has1T, true);
    assert.equal(res.bestTier, 1);
    assert.equal(res.bestAction, ACTION_RANK.PARAGON);
  });

  it('detects pending Special on board and finishes it with remaining piece', () => {
    const cfg = buildDefaultConfig();
    const boardCounts = { '4O': 1, '3D': 1 }; // Black Opal missing 2Q
    const pending = detectPendingSets(boardCounts, [], cfg);
    assert.ok(pending.some((p) => p.targetId === 'sp_black_opal' && p.missing.includes('2Q')));

    const res = evaluatePlan(['2Q', '0A', '0R', '0E', '0S'], boardCounts, [], cfg);
    assert.equal(res.hasFinish, true);
    assert.ok(res.matches.some((m) => m.finishesPending));
  });

  it('enforces Classic (4x) vs Season 3 (3x) jumpNeed for Great Gems in full and fast modes', () => {
    const cfg = buildDefaultConfig();
    const picks3x4 = ['3O', '3O', '3O', '0A', '0R'];
    const picks4x4 = ['3O', '3O', '3O', '3O', '0R'];

    const s3Full = evaluatePlan(picks3x4, {}, [], cfg, null, false, null, 3);
    const s3Fast = evaluatePlan(picks3x4, {}, [], cfg, null, true, null, 3);
    assert.equal(s3Full.has1T, true);
    assert.equal(s3Fast.has1T, true);

    const cl3Full = evaluatePlan(picks3x4, {}, [], cfg, null, false, null, 4);
    const cl3Fast = evaluatePlan(picks3x4, {}, [], cfg, null, true, null, 4);
    assert.equal(cl3Full.has1T, false);
    assert.equal(cl3Fast.has1T, false);

    const cl4Full = evaluatePlan(picks4x4, {}, [], cfg, null, false, null, 4);
    const cl4Fast = evaluatePlan(picks4x4, {}, [], cfg, null, true, null, 4);
    assert.equal(cl4Full.has1T, true);
    assert.equal(cl4Fast.has1T, true);
    assert.match(cl4Full.matches[0].title, /4× 4O/);
  });

  it('maintains exact full vs fastMode parity across 200 deterministic random rolls without mutating pending', () => {
    const cfg = buildDefaultConfig();
    const boardCounts = { '4O': 1, '3D': 1, '4A': 1 };
    const boardSlates = ['hold'];
    const pending = detectPendingSets(boardCounts, boardSlates, cfg);
    const pendingSnapshot = JSON.stringify(pending);

    let seed = 42;
    const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const codes = Object.keys(GEMS);

    for (const jumpNeed of [3, 4]) {
      for (let t = 0; t < 100; t++) {
        const picks = Array.from({ length: 5 }, () => `${(rand() * 5) | 0}${codes[(rand() * 8) | 0]}`);
        const full = evaluatePlan(picks, boardCounts, boardSlates, cfg, pending, false, null, jumpNeed);
        const fast = evaluatePlan(picks, boardCounts, boardSlates, cfg, pending, true, null, jumpNeed);
        assert.equal(fast.hasAny, full.hasAny, `hasAny mismatch on ${picks} (jumpNeed=${jumpNeed})`);
        assert.equal(fast.hasP1, full.hasP1, `hasP1 mismatch on ${picks} (jumpNeed=${jumpNeed})`);
        assert.equal(fast.has1T, full.has1T, `has1T mismatch on ${picks} (jumpNeed=${jumpNeed})`);
        assert.equal(fast.hasFinish, full.hasFinish, `hasFinish mismatch on ${picks} (jumpNeed=${jumpNeed})`);
        assert.equal(fast.bestTier, full.bestTier, `bestTier mismatch on ${picks} (jumpNeed=${jumpNeed})`);
        assert.equal(fast.bestAction, full.bestAction, `bestAction mismatch on ${picks} (jumpNeed=${jumpNeed})`);
      }
    }
    assert.equal(JSON.stringify(pending), pendingSnapshot);
  });
});

describe('detectNearOneTurnGoals (mid-pick placement prompts)', () => {
  it('returns empty array when picks is empty, has 5 picks, or no 1T goal is 1 gem away', () => {
    const cfg = buildDefaultConfig();
    assert.deepEqual(detectNearOneTurnGoals([], cfg), []);
    assert.deepEqual(detectNearOneTurnGoals(['0A', '0D'], cfg), []);
    assert.deepEqual(detectNearOneTurnGoals(['4O', '3D', '0A', '0R', '0E'], cfg), []);
  });

  it('detects 1-away Paragon (2x 5X) on pick 2+ and excludes already-complete Great Gem', () => {
    const cfg = buildDefaultConfig();
    const near = detectNearOneTurnGoals(['4O', '4O'], cfg);
    assert.ok(near.some((g) => g.uid === 'near_paragon:O' && g.needs.includes('4O')));
    // 6O Great Opal is already complete with 2x 4O, so it should NOT appear as "1 away"
    assert.ok(!near.some((g) => g.uid === 'near_great:O'));
  });

  it('detects 1-away Great Gem via 2x5X (pick 1+) and mode-aware Classic (4x) vs S3 (3x) jump-combine', () => {
    const cfg = buildDefaultConfig();
    // 1x 5O -> 1 away from 6O Great Opal (needs 5O)
    const from1x5 = detectNearOneTurnGoals(['4O'], cfg, null, 3);
    const gO = from1x5.find((g) => g.uid === 'near_great:O');
    assert.ok(gO);
    assert.deepEqual(gO.needs, ['4O']);

    // 2x 4O (3O) -> 1 away in S3 (jumpNeed=3), NOT 1 away in Classic (jumpNeed=4)
    const s3 = detectNearOneTurnGoals(['3O', '3O'], cfg, null, 3);
    assert.ok(s3.some((g) => g.uid === 'near_great:O' && g.needs.includes('3O')));
    const cl2 = detectNearOneTurnGoals(['3O', '3O'], cfg, null, 4);
    assert.ok(!cl2.some((g) => g.uid === 'near_great:O'));
    const cl3 = detectNearOneTurnGoals(['3O', '3O', '3O'], cfg, null, 4);
    assert.ok(cl3.some((g) => g.uid === 'near_great:O' && g.needs.includes('3O')));
  });

  it('detects 1-away 1T Specials (including downgrade and canDg lock) and skips already-complete or off targets', () => {
    const cfg = buildDefaultConfig();
    // Black Opal = 4O + 3D + 2Q; picks have 4O + 4D (downgradeable to 3D) -> needs 2Q
    const ok = detectNearOneTurnGoals(['4O', '4D'], cfg, [true, true]);
    const bo = ok.find((g) => g.uid === 'near_sp:black_opal');
    assert.ok(bo);
    assert.deepEqual(bo.needs, ['2Q']);
    assert.equal(bo.dgs.length, 1);

    // Locked downgrade blocks 4D -> 3D
    const locked = detectNearOneTurnGoals(['4O', '4D'], cfg, [true, false]);
    assert.ok(!locked.some((g) => g.uid === 'near_sp:black_opal'));

    // Already complete on pick 3 -> excluded from near-goals
    const done = detectNearOneTurnGoals(['4O', '3D', '2Q'], cfg);
    assert.ok(!done.some((g) => g.uid === 'near_sp:black_opal'));

    // Off target (Silver Knight = 0T + 0D + 0S) -> excluded when mode is off
    cfg.targets.sp_silver.mode = 'off';
    const offRes = detectNearOneTurnGoals(['0T', '0D'], cfg);
    assert.ok(!offRes.some((g) => g.uid === 'near_sp:silver'));
  });

  it('detects 1-away 1T Combo Slate on picks 3-4 and lists all valid completing alts', () => {
    const cfg = buildDefaultConfig();
    // Ancient Slate = Hold (2T + {1A,1S}) + Air (2A + {1E,1O,1R})
    // Picks have 2T, 1A, 2A -> needs any of 1E, 1O, 1R
    const near = detectNearOneTurnGoals(['2T', '1A', '2A'], cfg);
    const anc = near.find((g) => g.uid === 'near_slate:ancient');
    assert.ok(anc);
    assert.deepEqual(anc.needs.slice().sort(), ['1E', '1O', '1R']);
    assert.deepEqual(anc.pickIndices.slice().sort(), [0, 1, 2]);
  });
});

describe('Contract parser & analytical/CRN odds', () => {
  it('parses string and object contract payloads and rejects ambiguous short slate strings', () => {
    assert.deepEqual(parseActiveContract('perfect_writ:O'), {
      kind: 'perfect_writ',
      gemCode: 'O',
      label: 'Perfect Writ (Opal)',
    });
    assert.deepEqual(parseActiveContract({ type: 'attune', gem: 'Ruby' }), {
      kind: 'attune',
      gemCode: 'R',
      label: 'Attune (Ruby)',
    });
    assert.deepEqual(parseActiveContract({ kind: 'slate_kit', slateId: 'hold' }), {
      kind: 'slate_kit',
      slateId: 'hold',
      label: 'Slate Kit (Hold)',
    });
    assert.equal(parseActiveContract({ kind: 'slate_kit', slateId: 'a' }), null);
    assert.equal(parseActiveContract(null), null);
  });

  it('computes bounded exactSinglePieceProb with S3 >= Classic', () => {
    const probs = CHANCE_TABLE[8];
    const pS3 = exactSinglePieceProb('4O', probs, 3);
    const pClassic = exactSinglePieceProb('4O', probs, 4);
    assert.ok(pS3 > 0 && pS3 <= 1);
    assert.ok(pClassic > 0 && pClassic <= 1);
    assert.ok(pS3 >= pClassic);
  });

  it('computes deterministic repick and contract odds with a fixed CRN pool', () => {
    const cfg = buildDefaultConfig();
    const pool = {
      rolls: Array.from({ length: 1200 }, (_, i) => (
        i % 4 === 0 ? ['4O', '4O', '0A', '0R', '0E'] : ['0A', '0Q', '0D', '0E', '0S']
      )),
      altRands: new Float64Array(1200).fill(0.25),
    };
    const state = {
      mode: 'season3',
      level: 20,
      chanceLevel: 8,
      gold: 500,
      repicksUsed: 0,
      board: [],
      slates: [],
      picks: ['0A', '0Q', '0D', '0E', '0S'],
      isWaveActive: false,
      contractsEnabled: true,
    };
    const curEval = evaluatePlan(state.picks, {}, [], cfg);
    const odds = computeOdds(state, cfg, curEval, pool);
    assert.equal(odds.repickOdds.pP1, 0.25);
    assert.equal(odds.repickOdds.pBeat, 0.25);
    assert.ok(Array.isArray(odds.contracts));
  });

  it('matches golden CRN output bit-for-bit on a 1200-trial Season 3 pool', () => {
    // Explicit frozen config so CRN math parity stays independent of default preset tuning
    const cfg = {
      maxPending: 3,
      autoFinishBoardPartials: true,
      targets: {
        paragon: { mode: '1t', tier: 1 },
        '6O': { mode: '1t', tier: 1 },
        '6A': { mode: '1t', tier: 3 },
        '6D': { mode: '1t', tier: 3 },
        '6E': { mode: '1t', tier: 3 },
        '6Q': { mode: '1t', tier: 3 },
        '6R': { mode: '1t', tier: 3 },
        '6S': { mode: '1t', tier: 3 },
        '6T': { mode: '1t', tier: 3 },
        slate_ancient: { mode: '1t', tier: 2 },
        slate_elder: { mode: '1t', tier: 2 },
        slate_wraith: { mode: 'off', tier: 3 },
        slate_viper: { mode: 'off', tier: 3 },
        sp_black_opal: { mode: '1t', tier: 2 },
        sp_gold: { mode: 'multi', tier: 2 },
        sp_dark_emerald: { mode: 'multi', tier: 2 },
        sp_pink_diamond: { mode: 'multi', tier: 2 },
        sp_tourmaline: { mode: '1t', tier: 2 },
        sp_blood_stone: { mode: '1t', tier: 2 },
        sp_uranium: { mode: '1t', tier: 2 },
        sp_yellow_saph: { mode: '1t', tier: 2 },
        sp_jade: { mode: '1t', tier: 2 },
        sp_red_crystal: { mode: '1t', tier: 2 },
        sp_star_ruby: { mode: 'off', tier: 3 },
        sp_malachite: { mode: 'off', tier: 3 },
        sp_silver: { mode: 'off', tier: 3 },
      },
    };
    let seed = 1337;
    const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const probs = CHANCE_TABLE[8];
    const codes = ['A', 'Q', 'D', 'E', 'O', 'R', 'S', 'T'];
    const sampleQ = () => {
      const r = rand();
      let acc = 0;
      for (let q = 0; q < 5; q++) {
        acc += probs[q];
        if (r <= acc) return q;
      }
      return 4;
    };
    const rolls = Array.from({ length: 1200 }, () => Array.from({ length: 5 }, () => sampleQ() + codes[(rand() * 8) | 0]));
    const altRands = Float64Array.from({ length: 1200 }, () => rand());
    const state = {
      mode: 'season3', level: 25, chanceLevel: 8, gold: 800, repicksUsed: 1,
      board: ['4O', '3D', '4A'], slates: ['hold'], picks: ['0A', '0Q', '0D', '0E', '0S'],
      isWaveActive: false, contractsEnabled: true,
    };
    const curEval = evaluatePlan(state.picks, { '4O': 1, '3D': 1, '4A': 1 }, state.slates, cfg);
    const out = computeOdds(state, cfg, curEval, { rolls, altRands });
    assert.equal(out.repickOdds.pBeat, 0.7458333333333333);
    assert.equal(out.repickOdds.pP1, 0.004166666666666667);
    assert.equal(out.repickOdds.p1T, 0.1);
    assert.equal(out.repickOdds.pFinish, 0.47);
    assert.equal(out.repickOdds.pAny, 0.7458333333333333);
    assert.deepEqual(out.contracts.map((c) => c.label), [
      'Attune (Aquamarine)',
      'Slate Kit (Air)',
      'Slate Kit (Spell)',
      'Attune (Amethyst)',
      'Slate Kit (Damage)',
    ]);
    assert.ok(Math.abs(out.contracts[0].deltaW - 0.5425) < 1e-12);
    assert.ok(Math.abs(out.contracts[1].deltaW - 1.0825) < 1e-12);
  });
});

describe('readLiveSceneState guards', () => {
  it('guards against zero-width board geometry calibration', () => {
    const fakeScene = {
      gold: 200,
      lives: 20,
      towers: [
        { towerType: 1, towerBaseType: 4, towerQuality: 4, x: 100, y: 100 },
      ],
      roundTowers: [],
      captureSaveSnapshot: () => ({
        gameLevel: 5,
        qualityLevel: 2,
        towers: [
          { i: 0, j: 0, x: 50, y: 50 },
          { i: 5, j: 0, x: 50, y: 50 }, // degenerate dx === 0
        ],
      }),
    };
    const live = readLiveSceneState(fakeScene);
    assert.ok(live.boardGeo.tilePx > 0);
    assert.ok(Number.isFinite(live.towerPositions[0].tileX));
    assert.ok(Number.isFinite(live.towerPositions[0].tileY));
  });
});

describe('Stateful trackers (round picks & economy)', () => {
  it('locks downgraded picks and marks resolved picks when count shrinks below 5', () => {
    const tracker = { roundKey: null, maxPicksSeen: 0, initByPos: Object.create(null), downgradedPos: new Set() };
    const baseLive = () => ({
      level: 5,
      repicksUsed: 0,
      roundArrLen: 5,
      picks: ['4O', '3D', '2Q', '1E', '0A'],
      pickCanDg: [true, true, true, true, true],
      roundPositions: [
        { tileX: 1, tileY: 1 },
        { tileX: 2, tileY: 1 },
        { tileX: 3, tileY: 1 },
        { tileX: 4, tileY: 1 },
        { tileX: 5, tileY: 1 },
      ],
      board: [],
      towerPositions: [],
      pickResolved: false,
    });

    const t1 = baseLive();
    updateRoundPickTracker(tracker, t1);
    assert.deepEqual(t1.pickCanDg, [true, true, true, true, true]);

    // Downgrade first gem from 4O -> 3O at same tile (1,1)
    const t2 = baseLive();
    t2.picks[0] = '3O';
    updateRoundPickTracker(tracker, t2);
    assert.equal(t2.pickCanDg[0], false);
    assert.equal(t2.pickCanDg[1], true);

    // Pick resolved: shrinks from 5 gems to 1 kept gem
    const t3 = baseLive();
    t3.picks = ['3O'];
    t3.pickCanDg = [true];
    t3.roundPositions = [{ tileX: 1, tileY: 1 }];
    updateRoundPickTracker(tracker, t3);
    assert.equal(t3.pickResolved, true);
    assert.deepEqual(t3.picks, []);
    assert.deepEqual(t3.board, ['3O']);
  });

  it('tracks rolling 4-wave positive gold income and life leaks', () => {
    const tracker = { lastLevel: null, lastGold: null, lastLives: null, curWaveEarned: 0, curWaveLeaks: 0, recentTurns: [] };
    const snap = (level, gold, lives) => {
      const live = { level, gold, lives };
      updateEconTracker(tracker, live);
      return live;
    };

    snap(1, 100, 20);
    snap(1, 150, 19); // +50g, 1 leak
    snap(1, 120, 19); // spent 30g -> does not subtract from earned
    const w2 = snap(2, 120, 19);
    assert.deepEqual(w2.recentTurnIncomes, [{ level: 1, gold: 50, leaks: 1 }]);
    assert.equal(QUAL.PERFECT, 4);
  });
});
