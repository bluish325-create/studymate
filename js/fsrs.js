/* ==========================================================================
   StudyMate — FSRS-6 + Ebbinghaus Combined Memory Stability Engine
   - Combines FSRS dynamic stability (S') & difficulty (D) with power-law
     forgetting curve R(t, S') = (1 + (0.9^(-1/w20) - 1) * (t / S'))^(-w20)
   - Personal Calibration adjusts w20, stabilityScale, and difficultyBias
     from actual recall history (predicted R vs actual outcome 1/0).
   ========================================================================== */

(function (global) {
  'use strict';

  const MS_PER_DAY = 86400000;
  const TARGET_RETENTION = 0.9;
  const DEFAULT_W20 = 0.2;

  // FSRS-6 default parameters (w0..w20)
  const DEFAULT_WEIGHTS = [
    0.40255, 1.18385, 3.173, 15.69105, // w0..w3: initial stability S0(G) for G=1..4 (days)
    7.1949, 0.5345, 1.4604, 0.0046,    // w4..w7: initial difficulty D0 & mean-reversion
    1.54575, 0.1192, 1.01925,          // w8..w10: S_Inc recall stability boost
    1.9395, 0.11, 0.29605, 2.2698,     // w11..w14: S'_f lapse stability after Again
    0.2315, 2.9898,                    // w15 (hard penalty), w16 (easy bonus)
    0.51655, 0.6621,                   // w17, w18 (short-term)
    0.0,                               // w19
    DEFAULT_W20,                       // w20: power-law forgetting curve decay
  ];

  const GRADE_META = [
    { grade: 1, key: 'again', label: '1. 다시', sub: 'Again' },
    { grade: 2, key: 'hard', label: '2. 어려움', sub: 'Hard' },
    { grade: 3, key: 'good', label: '3. 적당함', sub: 'Good' },
    { grade: 4, key: 'easy', label: '4. 쉬움', sub: 'Easy' },
  ];

  function clamp(val, min, max) {
    return Math.min(max, Math.max(min, val));
  }

  function getDefaultCalibration() {
    return {
      w20: DEFAULT_W20,
      stabilityScale: 1.0,
      difficultyBias: 0.0,
      meanResidual: 0.0,
      sampleCount: 0,
      lastCalibratedAt: null,
    };
  }

  function normalizeCalibration(cal) {
    const def = getDefaultCalibration();
    if (!cal || typeof cal !== 'object') return def;
    return {
      w20: clamp(Number(cal.w20) || def.w20, 0.08, 0.45),
      stabilityScale: clamp(Number(cal.stabilityScale) || def.stabilityScale, 0.65, 1.35),
      difficultyBias: clamp(Number(cal.difficultyBias) || 0, -1.5, 1.5),
      meanResidual: Number.isFinite(Number(cal.meanResidual)) ? Number(cal.meanResidual) : 0,
      sampleCount: Math.max(0, Math.floor(Number(cal.sampleCount) || 0)),
      lastCalibratedAt: cal.lastCalibratedAt || null,
    };
  }

  /**
   * Combined Ebbinghaus + FSRS Retrievability:
   * R(t, S') = (1 + (0.9^(-1/w20) - 1) * (t / S'))^(-w20)
   */
  function computeRetrievability(elapsedDays, stabilityDays, w20) {
    const decay = clamp(Number(w20) || DEFAULT_W20, 0.08, 0.45);
    const s = Math.max(0.01, Number(stabilityDays) || DEFAULT_WEIGHTS[0]);
    const t = Math.max(0, Number(elapsedDays) || 0);
    if (t === 0) return 1.0;
    const factor = Math.pow(TARGET_RETENTION, -1 / decay) - 1;
    return clamp(Math.pow(1 + factor * (t / s), -decay), 0, 1);
  }

  /**
   * Optimal interval (days) for target retention R_target (default 0.9)
   */
  function computeOptimalInterval(stabilityDays, targetRetention, w20) {
    const decay = clamp(Number(w20) || DEFAULT_W20, 0.08, 0.45);
    const s = Math.max(0.01, Number(stabilityDays) || DEFAULT_WEIGHTS[0]);
    const rTarget = clamp(Number(targetRetention) || TARGET_RETENTION, 0.5, 0.99);
    const denom = Math.pow(TARGET_RETENTION, -1 / decay) - 1;
    const numer = Math.pow(rTarget, -1 / decay) - 1;
    return Math.max(0.01, s * (numer / denom));
  }

  function initialStability(grade, cal) {
    const g = clamp(Math.round(grade), 1, 4);
    const c = normalizeCalibration(cal);
    return clamp(DEFAULT_WEIGHTS[g - 1] * c.stabilityScale, 0.05, 3650);
  }

  function initialDifficulty(grade, cal) {
    const g = clamp(Math.round(grade), 1, 4);
    const c = normalizeCalibration(cal);
    const w4 = DEFAULT_WEIGHTS[4];
    const w5 = DEFAULT_WEIGHTS[5];
    const d0 = w4 - Math.exp(w5 * (g - 1)) + 1 + c.difficultyBias;
    return clamp(d0, 1, 10);
  }

  function nextDifficulty(curD, grade, cal) {
    const g = clamp(Math.round(grade), 1, 4);
    const c = normalizeCalibration(cal);
    const w6 = DEFAULT_WEIGHTS[6];
    const w7 = DEFAULT_WEIGHTS[7];
    const d0Easy = initialDifficulty(4, c);
    const deltaD = -w6 * (g - 3);
    const damped = curD + deltaD * ((10 - curD) / 9);
    return clamp(w7 * d0Easy + (1 - w7) * damped, 1, 10);
  }

  function nextRecallStability(curD, curS, rPrev, grade, cal) {
    const g = clamp(Math.round(grade), 2, 4);
    const c = normalizeCalibration(cal);
    const w8 = DEFAULT_WEIGHTS[8];
    const w9 = DEFAULT_WEIGHTS[9];
    const w10 = DEFAULT_WEIGHTS[10];
    const hardPenalty = g === 2 ? DEFAULT_WEIGHTS[15] : 1;
    const easyBonus = g === 4 ? DEFAULT_WEIGHTS[16] : 1;
    const s = Math.max(0.05, curS);
    const r = clamp(rPrev, 0.01, 1.0);

    // Lower R_prev (reviewing near forgetting threshold) yields larger stability boost
    const sInc =
      1 +
      Math.exp(w8) *
        (11 - curD) *
        Math.pow(s, -w9) *
        (Math.exp(w10 * (1 - r)) - 1) *
        hardPenalty *
        easyBonus;

    const scaledInc = 1 + (sInc - 1) * c.stabilityScale;
    return clamp(s * Math.max(1.01, scaledInc), 0.05, 3650);
  }

  function nextForgetStability(curD, curS, rPrev, cal) {
    const c = normalizeCalibration(cal);
    const w11 = DEFAULT_WEIGHTS[11];
    const w12 = DEFAULT_WEIGHTS[12];
    const w13 = DEFAULT_WEIGHTS[13];
    const w14 = DEFAULT_WEIGHTS[14];
    const s = Math.max(0.05, curS);
    const r = clamp(rPrev, 0.01, 1.0);
    const sFail =
      w11 *
      Math.pow(curD, -w12) *
      (Math.pow(s + 1, w13) - 1) *
      Math.exp(w14 * (1 - r)) *
      c.stabilityScale;
    return clamp(Math.min(s, sFail), 0.05, 3650);
  }

  function formatIntervalDays(days) {
    const d = Math.max(0, Number(days) || 0);
    const mins = Math.round(d * 1440);
    if (mins < 60) return `${Math.max(10, mins)}분 후`;
    const hours = Math.round(d * 24);
    if (hours < 24) return `${hours}시간 후`;
    if (d < 30) return `${Math.max(1, Math.round(d))}일 후`;
    const months = (d / 30).toFixed(1).replace(/\.0$/, '');
    return `${months}개월 후`;
  }

  function ensureCardMemory(item, nowTs) {
    const now = nowTs || Date.now();
    const cur = item || {};
    const hasHistory = Array.isArray(cur.history);
    const stability =
      Number.isFinite(Number(cur.stability)) && Number(cur.stability) > 0
        ? Number(cur.stability)
        : DEFAULT_WEIGHTS[0];
    const difficulty =
      Number.isFinite(Number(cur.difficulty)) && Number(cur.difficulty) >= 1
        ? clamp(Number(cur.difficulty), 1, 10)
        : DEFAULT_WEIGHTS[4];
    const lastReview =
      cur.lastReview !== undefined
        ? cur.lastReview
        : cur.lastReviewedAt || null;
    const reps = Math.max(0, Math.floor(Number(cur.reps) || 0));
    const lapses = Math.max(0, Math.floor(Number(cur.lapses) || 0));
    return {
      ...cur,
      stability,
      difficulty,
      lastReview,
      reps,
      lapses,
      history: hasHistory ? cur.history : [],
    };
  }

  function getElapsedDays(card, nowTs) {
    const now = nowTs || Date.now();
    const ref = card.lastReview || card.createdAt || now;
    return Math.max(0, (now - ref) / MS_PER_DAY);
  }

  function getItemRetrievability(item, cal, nowTs) {
    const c = normalizeCalibration(cal);
    const card = ensureCardMemory(item, nowTs);
    if (!card.lastReview && card.reps === 0) {
      // Unreviewed note: measure decay from creation/update time against initial stability S0(Again)
      const elapsed = getElapsedDays(card, nowTs);
      return computeRetrievability(elapsed, card.stability, c.w20);
    }
    const elapsed = getElapsedDays(card, nowTs);
    return computeRetrievability(elapsed, card.stability, c.w20);
  }

  function simulateGrade(item, grade, cal, nowTs) {
    const now = nowTs || Date.now();
    const g = clamp(Math.round(grade), 1, 4);
    const c = normalizeCalibration(cal);
    const card = ensureCardMemory(item, now);
    const elapsedDays = getElapsedDays(card, now);
    const rPrev = getItemRetrievability(card, c, now);

    let nextS;
    let nextD;
    let nextLapses = card.lapses;

    if (card.reps === 0 || !card.lastReview) {
      nextS = initialStability(g, c);
      nextD = initialDifficulty(g, c);
      if (g === 1) nextLapses += 1;
    } else {
      nextD = nextDifficulty(card.difficulty, g, c);
      if (g === 1) {
        nextS = nextForgetStability(nextD, card.stability, rPrev, c);
        nextLapses += 1;
      } else {
        nextS = nextRecallStability(nextD, card.stability, rPrev, g, c);
      }
    }

    const intervalDays =
      g === 1
        ? Math.min(0.25, Math.max(10 / 1440, computeOptimalInterval(nextS, TARGET_RETENTION, c.w20)))
        : computeOptimalInterval(nextS, TARGET_RETENTION, c.w20);
    const nextReviewAt = now + Math.round(intervalDays * MS_PER_DAY);

    return {
      grade: g,
      rPrev,
      elapsedDays,
      stability: Number(nextS.toFixed(2)),
      difficulty: Number(nextD.toFixed(2)),
      lapses: nextLapses,
      reps: card.reps + 1,
      intervalDays,
      intervalLabel: formatIntervalDays(intervalDays),
      nextReviewAt,
    };
  }

  function previewAllGrades(item, cal, nowTs) {
    const now = nowTs || Date.now();
    return GRADE_META.map((m) => ({
      ...m,
      ...simulateGrade(item, m.grade, cal, now),
    }));
  }

  function calibrateFromItems(itemsMap, prevCal) {
    const base = normalizeCalibration(prevCal);
    const allLogs = [];
    Object.values(itemsMap || {}).forEach((it) => {
      if (it && Array.isArray(it.history)) {
        it.history.forEach((h) => {
          if (h && Number.isFinite(Number(h.rPred)) && (h.actual === 0 || h.actual === 1)) {
            allLogs.push(h);
          }
        });
      }
    });

    const n = allLogs.length;
    if (n === 0) return getDefaultCalibration();

    const recent = allLogs.slice(-60);
    const sumResidual = recent.reduce((acc, h) => acc + (h.actual - Number(h.rPred)), 0);
    const meanResidual = sumResidual / recent.length;
    // Gradual adaptation rate as personal logs accumulate
    const alpha = Math.min(0.3, recent.length / 40);

    const w20 = clamp(DEFAULT_W20 - meanResidual * 0.18 * alpha, 0.08, 0.45);
    const stabilityScale = clamp(1.0 + meanResidual * 0.45 * alpha, 0.65, 1.35);
    const difficultyBias = clamp(-meanResidual * 1.4 * alpha, -1.5, 1.5);

    return {
      w20: Number(w20.toFixed(4)),
      stabilityScale: Number(stabilityScale.toFixed(3)),
      difficultyBias: Number(difficultyBias.toFixed(3)),
      meanResidual: Number(meanResidual.toFixed(4)),
      sampleCount: n,
      lastCalibratedAt: Date.now(),
    };
  }

  function applyReview(item, grade, cal, nowTs) {
    const now = nowTs || Date.now();
    const card = ensureCardMemory(item, now);
    const sim = simulateGrade(card, grade, cal, now);
    const logEntry = {
      ts: now,
      grade: sim.grade,
      rPred: Number(sim.rPrev.toFixed(4)),
      actual: sim.grade > 1 ? 1 : 0,
      stabilityBefore: Number(card.stability.toFixed(2)),
      stabilityAfter: sim.stability,
      difficultyAfter: sim.difficulty,
      elapsedDays: Number(sim.elapsedDays.toFixed(3)),
    };
    const nextHistory = card.history.concat(logEntry).slice(-40);
    return {
      updatedItem: {
        ...card,
        stability: sim.stability,
        difficulty: sim.difficulty,
        lastReview: now,
        lastReviewedAt: now,
        reps: sim.reps,
        lapses: sim.lapses,
        history: nextHistory,
        nextReviewAt: sim.nextReviewAt,
        scheduledAt: null,
        completed: false,
      },
      simulation: sim,
      logEntry,
    };
  }

  global.StudyApp = global.StudyApp || {};
  global.StudyApp.FSRS = {
    MS_PER_DAY,
    TARGET_RETENTION,
    DEFAULT_W20,
    DEFAULT_WEIGHTS,
    GRADE_META,
    getDefaultCalibration,
    normalizeCalibration,
    computeRetrievability,
    computeOptimalInterval,
    ensureCardMemory,
    getElapsedDays,
    getItemRetrievability,
    simulateGrade,
    previewAllGrades,
    calibrateFromItems,
    applyReview,
    formatIntervalDays,
  };
})(window);
