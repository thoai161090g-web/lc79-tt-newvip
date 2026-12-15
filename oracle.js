// thuật toán víp lc79

// ============================================================
// ORACLE-SERI ULTRA — HỢP NHẤT THUẬT TOÁN 1 + THUẬT TOÁN 2
// ============================================================

// ==================== TẦNG 0: DỮ LIỆU & TIỀN XỬ LÝ ====================
const CONFIG = {
  WINDOW: 50,
  MAX_HISTORY: 200,
  LAUNCH_ALPHA: 0.2,
  MIN_CONFIDENCE: 0.10,
  TABLE_AUTO_SKIP: 'BỎ',
  BLOCK_HOURS: [0, 5], // 00:00–05:00
};

// ==================== STATE TOÀN CỤC ====================
const learningData = {
  hu: {
    patternWeights: {},
    patternStats: {},
    totalPredictions: 0,
    correctPredictions: 0,
    streakAnalysis: { currentStreak: 0, bestStreak: 0, worstStreak: 0, lossStreak: 0 },
    emaErrors: {},
    regimeScore: 0,
    winHistory: [],
    markov: { p1: {}, p2: {} },
    runDist: {},
    gapDist: {},
  },
  md5: {
    patternWeights: {},
    patternStats: {},
    totalPredictions: 0,
    correctPredictions: 0,
    streakAnalysis: { currentStreak: 0, bestStreak: 0, worstStreak: 0, lossStreak: 0 },
    emaErrors: {},
    regimeScore: 0,
    winHistory: [],
    markov: { p1: {}, p2: {} },
    runDist: {},
    gapDist: {},
  }
};

// ==================== TẦNG 2: BẢNG TRA TỔNG ĐIỂM (3 XÚC XẮC) ====================
const DICE_TABLE = {
  // Xỉu 3
  3: { 111: 'X' },
  // Xỉu 4
  4: { default: 'X' },
  // Xỉu 5
  5: { default: 'X' },
  // Xỉu 6
  6: { '123': 'T', '114': 'T', '132': 'T', '213': 'T', '222': 'X', '411': 'X' },
  // Xỉu 7
  7: { '124': 'T', '133': 'T', '331': 'T', '223': 'X', '232': 'X', '115': 'X', '151': 'X', '511': 'X', '241': 'X' },
  // Xỉu 8
  8: { '134': 'T', '224': 'T', '323': 'T', '116': 'X', '125': 'X', '233': 'X', '143': 'X', '251': 'X', '512': 'X', '611': 'X', '431': 'X' },
  // Xỉu 9
  9: { '126': 'T', '135': 'T', '144': 'T', '333': 'T', '225': 'X', '234': 'X', '261': 'X', '252': 'X', '315': 'X', '153': 'X' },
  // Xỉu 10
  10: { '136': 'T', '145': 'T', '244': 'T', '343': 'T', '226': 'X', '235': 'X', '334': 'X', '163': 'X', '316': 'X', '424': 'X', '613': 'X', '451': 'X' },
  // Tài 11
  11: { '236': 'T', '344': 'T', '434': 'T', '632': 'X', '263': 'X', '326': 'X', '155': 'X', '461': 'X', '146': 'X', '614': 'X', '452': 'X', '254': 'X', '353': 'X', '533': 'X' },
  // Tài 12
  12: { '156': 'T', '255': 'T', '336': 'T', '345': 'T', '246': 'X', '444': 'X', '651': 'T', '561': 'T', '165': 'T', '516': 'T', '615': 'T', '552': 'T', '354': 'T', '543': 'T', '633': 'T', '363': 'T', '426': 'T', '624': 'T' },
  // Tài 13
  13: { '346': 'T', '355': 'T', '445': 'T', '166': 'X', '256': 'X' },
  // Tài 14
  14: { '356': 'T', '455': 'T', '266': 'X', '446': 'X', '554': 'X' },
  // Tài 15
  15: { '456': 'T', '555': 'T', '366': 'X', '465': 'X' },
  // Tài 16
  16: { '556': 'X', '466': 'X', '664': 'T', '646': 'T' },
  // Tài 17
  17: { '566': 'T' },
  // Tài 18
  18: { '666': 'BỎ' }
};

// ==================== TIỆN ÍCH ====================
function isBlockedHour() {
  // Dùng giờ Việt Nam thay vì timezone UTC mặc định của Render.
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(new Date());
  const hour = Number(parts.find(part => part.type === 'hour')?.value);
  return hour >= CONFIG.BLOCK_HOURS[0] && hour < CONFIG.BLOCK_HOURS[1];
}

function initializePatternStats(type) {
  if (!learningData[type].patternStats) learningData[type].patternStats = {};
  const ids = ['cau_bet','cau_dao_11','cau_22','cau_33','cau_121','cau_123','cau_321',
    'cau_nhay_coc','cau_nhip_nghieng','cau_3van1','cau_be_cau','cau_tu_nhien',
    'cau_44','cau_55','cau_212','cau_1221','cau_2112','cau_gap','cau_ziczac',
    'cau_doi','cau_rong','smart_bet','cau_chu_ky','edge_cases','dice_trend_line',
    'dice_trend_line_md5','day_gay','day_gay_md5','break_pattern_hu',
    'break_pattern_md5','fibonacci','momentum','resistance_support','wave',
    'golden_ratio','break_pattern_advanced','break_streak','alternating_break',
    'double_pair_break','triple_pattern','distribution','dice_pattern','sum_trend'];
  ids.forEach(id => {
    if (!learningData[type].patternStats[id]) {
      learningData[type].patternStats[id] = { recentResults: [], total: 0, correct: 0 };
    }
    if (learningData[type].patternWeights[id] === undefined) {
      learningData[type].patternWeights[id] = 1.0;
    }
  });
}

function getPatternWeight(type, patternId) {
  initializePatternStats(type);
  return learningData[type].patternWeights[patternId] || 1.0;
}

function getAdaptiveConfidenceBoost(type) {
  const ld = learningData[type];
  if (ld.totalPredictions < 10) return 0;
  const acc = ld.correctPredictions / ld.totalPredictions;
  if (acc > 0.65) return 5;
  if (acc > 0.55) return 2;
  if (acc < 0.45) return -5;
  return 0;
}

// ==================== TẦNG 1: ĐO LƯỜNG ĐA TẦNG ====================
function analyzeDistribution(data, type, windowSize = 50) {
  const win = data.slice(0, windowSize);
  if (!win.length) return { taiPercent: 50, xiuPercent: 50, taiCount: 0, xiuCount: 0, total: 0, imbalance: 0 };
  const tc = win.filter(d => d.Ket_qua === 'Tài').length;
  const xc = win.length - tc;
  return {
    taiPercent: (tc / win.length) * 100,
    xiuPercent: (xc / win.length) * 100,
    taiCount: tc, xiuCount: xc,
    total: win.length,
    imbalance: Math.abs(tc - xc) / win.length
  };
}

function analyzeDicePatterns(data) {
  const recent = data.slice(0, 15);
  if (!recent.length) return { highDiceRatio: 0.5, lowDiceRatio: 0.5, averageSum: 10.5, standardDeviation: 0, sumTrend: 'low', isStable: true };
  let high = 0, low = 0, totalSum = 0, sums = [];
  recent.forEach(d => {
    [d.Xuc_xac_1, d.Xuc_xac_2, d.Xuc_xac_3].forEach(dice => { if (dice >= 4) high++; else low++; });
    totalSum += d.Tong; sums.push(d.Tong);
  });
  const avg = totalSum / recent.length;
  const variance = sums.reduce((a, v) => a + Math.pow(v - avg, 2), 0) / sums.length;
  const sd = Math.sqrt(variance);
  return {
    highDiceRatio: high / (high + low),
    lowDiceRatio: low / (high + low),
    averageSum: avg,
    standardDeviation: sd,
    sumTrend: avg > 10.5 ? 'high' : 'low',
    isStable: sd < 3
  };
}

function analyzeSumTrend(data) {
  const recent = data.slice(0, 20).map(d => d.Tong);
  if (recent.length < 2) return { trend: 'stable', strength: 0, movingAvg5: 10.5, movingAvg10: 10.5, shortTermBias: 'Xỉu' };
  let inc = 0, dec = 0;
  for (let i = 0; i < recent.length - 1; i++) {
    if (recent[i] > recent[i + 1]) dec++; else if (recent[i] < recent[i + 1]) inc++;
  }
  const ma5 = recent.slice(0, 5).reduce((a, b) => a + b, 0) / Math.min(5, recent.length);
  const ma10 = recent.slice(0, 10).reduce((a, b) => a + b, 0) / Math.min(10, recent.length);
  return {
    trend: inc > dec ? 'increasing' : 'decreasing',
    strength: Math.abs(inc - dec) / Math.max(1, recent.length - 1),
    movingAvg5: ma5, movingAvg10: ma10,
    shortTermBias: ma5 > 10.5 ? 'Tài' : 'Xỉu'
  };
}

function analyzeRecentMomentum(results) {
  const windows = [3, 5, 10, 15], m = {};
  windows.forEach(size => {
    if (results.length >= size) {
      const win = results.slice(0, size);
      const tc = win.filter(r => r === 'Tài').length;
      m[`window_${size}`] = { taiRatio: tc / size, xiuRatio: (size - tc) / size, dominant: tc > size / 2 ? 'Tài' : 'Xỉu' };
    }
  });
  return m;
}

// ==================== TẦNG 3: NHẬN DIỆN CẦU (MẸO SERI) ====================
function analyzeMemos(results, data) {
  if (results.length < 4) return { prediction: null, name: null };
  const memoResults = [];
  const pushMemo = (pred, name, weight = 1.0) => { if (pred) memoResults.push({ prediction: pred, name, weight }); };

  // M1: 3 trắng đen + cặp 9-10-7
  if (data.length >= 3) {
    const sums = data.slice(0, 3).map(d => d.Tong);
    if (sums.includes(9) && sums.includes(10) && sums.includes(7)) {
      const last = results[0];
      pushMemo(last === 'Tài' ? 'Xỉu' : 'Tài', 'M1: 3 trắng đen + 9-10-7 → AUTO BẺ', 1.5);
    }
  }

  // M2: Lặp 10,11 rồi 10,11 → Auto bẻ 80% | 8,9 → Auto bẻ 80%
  if (data.length >= 4) {
    const sums = data.slice(0, 4).map(d => d.Tong);
    if ((sums[0] === 10 && sums[1] === 11 && sums[2] === 10 && sums[3] === 11) ||
        (sums[0] === 11 && sums[1] === 10 && sums[2] === 11 && sums[3] === 10)) {
      pushMemo(results[0] === 'Tài' ? 'Xỉu' : 'Tài', 'M2: Lặp 10,11 → Auto BẺ 80%', 1.4);
    }
    if ((sums[0] === 8 && sums[1] === 9 && sums[2] === 8 && sums[3] === 9) ||
        (sums[0] === 9 && sums[1] === 8 && sums[2] === 9 && sums[3] === 8)) {
      pushMemo(results[0] === 'Tài' ? 'Xỉu' : 'Tài', 'M2: Lặp 8,9 → Auto BẺ 80%', 1.4);
    }
  }

  // M3: So le 1-1: 12-8-12 → Auto bẻ X10 (99%)
  if (data.length >= 3) {
    const sums = data.slice(0, 3).map(d => d.Tong);
    if (sums[0] === 12 && sums[1] === 8 && sums[2] === 12) {
      pushMemo('Xỉu', 'M3: So le 12-8-12 → Auto BẺ Xỉu 99%', 1.6);
    }
  }

  // M4: Cộng con: 8-15-8-12-8-10-8 → Auto bẻ Xỉu (90%)
  if (data.length >= 7) {
    const sums = data.slice(0, 7).map(d => d.Tong);
    if (sums[0] === 8 && sums[1] === 15 && sums[2] === 8 && sums[3] === 12 && sums[4] === 8 && sums[5] === 10 && sums[6] === 8) {
      pushMemo('Xỉu', 'M4: Cộng con 8-15-8-12-8-10-8 → Auto BẺ Xỉu 90%', 1.5);
    }
  }

  // M6: 3 trắng/3 đen → Bẻ nhẹ sang bên kia
  if (results.length >= 3) {
    const same3 = results.slice(0, 3).every(r => r === results[0]);
    if (same3) {
      pushMemo(results[0] === 'Tài' ? 'Xỉu' : 'Tài', 'M6: 3 trắng/3 đen → Bẻ nhẹ', 1.2);
    }
  }

  // M7: Đa số 5-4-3: chạy đến hàng 2 là đứt → lần sau bẻ (86%)
  if (results.length >= 5) {
    const last5 = results.slice(0, 5);
    const tc = last5.filter(r => r === 'Tài').length;
    if (tc >= 4 || tc <= 1) {
      const dom = tc >= 4 ? 'Tài' : 'Xỉu';
      pushMemo(dom === 'Tài' ? 'Xỉu' : 'Tài', 'M7: Đa số 5-4-3 → Bẻ 86%', 1.3);
    }
  }

  // M8: Cộng đầu giống: 7-12-7 → dưới có thêm 1 Xỉu
  if (data.length >= 3) {
    const sums = data.slice(0, 3).map(d => d.Tong);
    if (sums[0] === 7 && sums[1] === 12 && sums[2] === 7) {
      pushMemo('Xỉu', 'M8: Cộng đầu 7-12-7 → thêm 1 Xỉu', 1.3);
    }
  }

  if (!memoResults.length) return { prediction: null, name: null };
  // Ưu tiên weight cao nhất
  memoResults.sort((a, b) => b.weight - a.weight);
  return memoResults[0];
}

// ==================== TẦNG 4: PHÁT HIỆN THIÊN LỆCH ====================
function detectBias(results) {
  const n = results.length;
  if (n < 10) return { structured: false, z: 0, p: 1 };
  const tc = results.filter(r => r === 'Tài').length;
  const freqT = tc / n;
  const z = (freqT - 0.5) / Math.sqrt(0.25 / n);
  // Approx p-value
  const p = Math.exp(-0.5 * z * z);
  return { structured: Math.abs(z) >= 1.96 || p < 0.05, z, p, freqT };
}

function entropy(results) {
  if (!results.length) return 0;
  const tc = results.filter(r => r === 'Tài').length;
  const pT = tc / results.length, pX = 1 - pT;
  let H = 0;
  if (pT > 0) H -= pT * Math.log2(pT);
  if (pX > 0) H -= pX * Math.log2(pX);
  return H;
}

// ==================== TẦNG 5: DỰ BÁO ĐA MÔ HÌNH ====================
function computeMarkov(results, type) {
  const md = learningData[type].markov;
  if (results.length < 3) return { p_mark1: 0.5, p_mark2: 0.5 };
  // P1(s_n → T)
  const cur = results[0];
  let countCur = 0, countCurT = 0;
  for (let i = 1; i < results.length; i++) {
    if (results[i] === cur) {
      countCur++;
      if (results[i - 1] === 'Tài') countCurT++;
    }
  }
  const p1 = (countCurT + 1) / (countCur + 2);
  // P2(ab → c)
  let countAB = 0, countABC_T = 0;
  if (results.length >= 4) {
    const a = results[1], b = results[0];
    for (let i = 2; i < results.length - 1; i++) {
      if (results[i] === a && results[i - 1] === b) {
        countAB++;
        if (results[i - 1] === 'Tài') countABC_T++;
      }
    }
  }
  const p2 = (countABC_T + 1) / (countAB + 2);
  return { p_mark1: p1, p_mark2: p2 };
}

function computeStreakGap(results) {
  if (results.length < 2) return { p_streak: 0.5, p_gap: 0.5, L: 1, gap_ht: 1 };
  let L = 1;
  for (let i = 1; i < results.length; i++) { if (results[i] === results[0]) L++; else break; }
  // Gap hiện tại của phe đối diện
  let gap_ht = 0;
  for (let i = 0; i < results.length; i++) {
    if (results[i] !== results[0]) { gap_ht++; } else break;
  }
  // P(run ≥ L+1 | side)
  const runs = [];
  let cur = results[0], len = 1;
  for (let i = 1; i < results.length; i++) {
    if (results[i] === cur) len++;
    else { runs.push({ side: cur, len }); cur = results[i]; len = 1; }
  }
  runs.push({ side: cur, len });
  const sameSideRuns = runs.filter(r => r.side === results[0]);
  const pRun = sameSideRuns.length ? sameSideRuns.filter(r => r.len >= L + 1).length / sameSideRuns.length : 0.5;
  const p_streak = results[0] === 'Tài' ? 1 - pRun : pRun;
  const p_gap = gap_ht > 0 ? 1 - (gap_ht / Math.max(5, results.length)) : 0.5;
  return { p_streak, p_gap, L, gap_ht };
}

function lookupDiceTable(data) {
  if (!data.length) return null;
  const cur = data[0];
  const sum = cur.Tong;
  const key = [cur.Xuc_xac_1, cur.Xuc_xac_2, cur.Xuc_xac_3].sort((a,b)=>a-b).join('');
  const row = DICE_TABLE[sum];
  if (!row) return null;
  if (row[key]) return row[key];
  if (row.default) return row.default;
  // Fallback: Tài nếu sum >= 11, Xỉu nếu <= 10
  return sum >= 11 ? 'T' : 'X';
}

// ==================== TẦNG 6: HỢP NHẤT ĐỘNG ====================
function dynamicEnsemble(models, type) {
  const ld = learningData[type];
  if (!ld.emaErrors) ld.emaErrors = {};
  const weights = {};
  let sumW = 0;
  const keys = Object.keys(models);
  keys.forEach(k => {
    const err = ld.emaErrors[k] ?? 0.15;
    weights[k] = 1 / (err + 0.05);
    sumW += weights[k];
  });
  keys.forEach(k => weights[k] /= sumW);

  // Ràng buộc cứng: table + memo conflict → ưu tiên memo ×1.5
  if (models.table && models.memo && models.table !== models.memo && models.table !== 'BỎ' && models.memo !== 'None') {
    weights.memo = (weights.memo || 0) * 1.5;
    const s = Object.values(weights).reduce((a,b)=>a+b,0);
    keys.forEach(k => weights[k] /= s);
  }
  if (models.table === 'BỎ') {
    return { abstain: true, P_T: 0.5, weights };
  }

  let P_T = 0;
  keys.forEach(k => {
    const p = models[k] === 'T' ? 1 : models[k] === 'X' ? 0 : 0.5;
    P_T += weights[k] * p;
  });
  return { abstain: false, P_T, weights };
}

// ==================== TẦNG 7: PHÁN KẾT QUẢ + CONFIDENCE ====================
function finalDecision(P_T, models) {
  const pred = P_T >= 0.5 ? 'Tài' : 'Xỉu';
  const values = Object.values(models).filter(v => v === 0 || v === 1);
  const agree = values.length > 1 ? 1 - (Math.max(...values) - Math.min(...values)) : 1;
  const conf = Math.abs(P_T - 0.5) * 2 * (0.5 + 0.5 * agree);
  let label;
  if (conf < 0.10) label = 'KHÔNG CHẮC';
  else if (conf < 0.25) label = 'YẾU';
  else if (conf < 0.50) label = 'TRUNG BÌNH';
  else label = 'MẠNH';
  return { prediction: pred, confidence: Math.round(conf * 100), label };
}

// ==================== TẦNG 9: DEEP ANALYZE KHI THUA ====================
function deepAnalyzeOnLoss(actual, prediction, type, results) {
  const ld = learningData[type];
  const H = entropy(results);
  const bias = detectBias(results);
  const wr = ld.winHistory.length >= 10
    ? ld.winHistory.slice(-10).filter(w => w).length / 10 : 0.5;
  const report = {
    loss: true, n: results.length, H, bias,
    regimeScore: ld.regimeScore,
    lossStreak: ld.streakAnalysis.lossStreak,
    winrateWindow: wr
  };
  if (!bias.structured && H > 0.95) report.note = 'DỮ LIỆU NGẪU NHIÊN — ABSTAIN';
  if (ld.regimeScore > 0.5) report.note2 = 'NGHI REGIME SHIFT — RESET MARKOV';
  if (ld.streakAnalysis.lossStreak >= 3) report.note3 = 'THUA LIÊN TIẾP — THẬN TRỌNG';
  return report;
}

// ==================== TẦNG 10: META-CONTROLLER ====================
function metaController(type) {
  const ld = learningData[type];
  const n = ld.winHistory.length;
  if (n < 10) return { mode: 'WARMUP', stake: 1.0 };
  const recent = ld.winHistory.slice(-200);
  const wr = recent.filter(w => w).length / recent.length;
  if (wr >= 0.65) return { mode: 'NORMAL', stake: 1.0 };
  if (wr >= 0.55) return { mode: 'CAUTIOUS', stake: 0.5 };
  return { mode: 'DEFENSIVE', stake: 0.0 };
}

// ==================== TẦNG 8: TỰ HIỆU CHỈNH ====================
function updateAdaptiveLearning(type, prediction, actual, patternsUsed) {
  const ld = learningData[type];
  const correct = prediction === actual;
  ld.totalPredictions++;
  if (correct) ld.correctPredictions++;

  if (correct) {
    ld.streakAnalysis.currentStreak = Math.max(1, ld.streakAnalysis.currentStreak + 1);
    ld.streakAnalysis.lossStreak = 0;
    ld.streakAnalysis.bestStreak = Math.max(ld.streakAnalysis.bestStreak, ld.streakAnalysis.currentStreak);
    ld.regimeScore = Math.max(0, ld.regimeScore - 0.02);
  } else {
    ld.streakAnalysis.lossStreak++;
    ld.streakAnalysis.worstStreak = Math.min(ld.streakAnalysis.worstStreak, -ld.streakAnalysis.lossStreak);
    ld.streakAnalysis.currentStreak = 0;
    if (ld.streakAnalysis.lossStreak >= 3) ld.regimeScore += 0.2;
  }
  ld.winHistory.push(correct);
  if (ld.winHistory.length > CONFIG.MAX_HISTORY) ld.winHistory.shift();

  // Update EMA errors
  if (!ld.emaErrors) ld.emaErrors = {};
  if (patternsUsed) {
    patternsUsed.forEach(p => {
      const key = p.name;
      const prev = ld.emaErrors[key] ?? 0.15;
      const err = (p.prediction === actual) ? 0 : 1;
      ld.emaErrors[key] = CONFIG.LAUNCH_ALPHA * err + (1 - CONFIG.LAUNCH_ALPHA) * prev;
    });
  }
}

// ==================== CÁC ANALYZER CẦU (TỪ THUẬT TOÁN 1) ====================
function analyzeCauBet(results, type) {
  if (results.length < 3) return { detected: false };
  let streakType = results[0], streakLength = 1;
  for (let i = 1; i < results.length; i++) {
    if (results[i] === streakType) streakLength++; else break;
  }
  if (streakLength >= 3) {
    const w = getPatternWeight(type, 'cau_bet');
    const stats = learningData[type].patternStats['cau_bet'];
    let shouldBreak = streakLength >= 6;
    if (stats && stats.recentResults.length >= 5) {
      const recentAcc = stats.recentResults.reduce((a, b) => a + b, 0) / stats.recentResults.length;
      if (recentAcc < 0.4) shouldBreak = !shouldBreak;
    }
    return {
      detected: true, type: streakType, length: streakLength,
      prediction: shouldBreak ? (streakType === 'Tài' ? 'Xỉu' : 'Tài') : streakType,
      confidence: Math.round((shouldBreak ? Math.min(12, streakLength * 2) : Math.min(15, streakLength * 3)) * w),
      name: `Cầu Bệt ${streakLength} phiên`, patternId: 'cau_bet'
    };
  }
  return { detected: false };
}

function analyzeCauDao11(results, type) {
  if (results.length < 4) return { detected: false };
  let altLen = 1;
  for (let i = 1; i < Math.min(results.length, 10); i++) {
    if (results[i] !== results[i - 1]) altLen++; else break;
  }
  if (altLen >= 4) {
    const w = getPatternWeight(type, 'cau_dao_11');
    return {
      detected: true, length: altLen,
      prediction: results[0] === 'Tài' ? 'Xỉu' : 'Tài',
      confidence: Math.round(Math.min(14, altLen * 2 + 4) * w),
      name: `Cầu Đảo 1-1 (${altLen} phiên)`, patternId: 'cau_dao_11'
    };
  }
  return { detected: false };
}

function analyzeCau22(results, type) {
  if (results.length < 6) return { detected: false };
  let pairCount = 0, i = 0, pattern = [];
  while (i < results.length - 1 && pairCount < 4) {
    if (results[i] === results[i + 1]) { pattern.push(results[i]); pairCount++; i += 2; }
    else break;
  }
  if (pairCount >= 2) {
    let isAlt = true;
    for (let j = 1; j < pattern.length; j++) if (pattern[j] === pattern[j - 1]) { isAlt = false; break; }
    if (isAlt) {
      const lastType = pattern[pattern.length - 1];
      const w = getPatternWeight(type, 'cau_22');
      return {
        detected: true, pairCount,
        prediction: lastType === 'Tài' ? 'Xỉu' : 'Tài',
        confidence: Math.round(Math.min(12, pairCount * 3 + 3) * w),
        name: `Cầu 2-2 (${pairCount} cặp)`, patternId: 'cau_22'
      };
    }
  }
  return { detected: false };
}

function analyzeCau33(results, type) {
  if (results.length < 6) return { detected: false };
  let tripleCount = 0, i = 0, pattern = [];
  while (i < results.length - 2) {
    if (results[i] === results[i + 1] && results[i + 1] === results[i + 2]) {
      pattern.push(results[i]); tripleCount++; i += 3;
    } else break;
  }
  if (tripleCount >= 1) {
    const pos = results.length % 3;
    const lastType = pattern[pattern.length - 1];
    const w = getPatternWeight(type, 'cau_33');
    const prediction = pos === 0 ? (lastType === 'Tài' ? 'Xỉu' : 'Tài') : lastType;
    return {
      detected: true, tripleCount, prediction,
      confidence: Math.round(Math.min(13, tripleCount * 4 + 5) * w),
      name: `Cầu 3-3 (${tripleCount} bộ ba)`, patternId: 'cau_33'
    };
  }
  return { detected: false };
}

function analyzeCau121(results, type) {
  if (results.length < 4) return { detected: false };
  const p = results.slice(0, 4);
  if (p[0] !== p[1] && p[1] === p[2] && p[2] !== p[3] && p[0] === p[3]) {
    const w = getPatternWeight(type, 'cau_121');
    return { detected: true, pattern: '1-2-1', prediction: p[0], confidence: Math.round(10 * w), name: 'Cầu 1-2-1', patternId: 'cau_121' };
  }
  return { detected: false };
}

function analyzeCau123(results, type) {
  if (results.length < 6) return { detected: false };
  const first = results[5], nextTwo = results.slice(3, 5), lastThree = results.slice(0, 3);
  if (nextTwo[0] === nextTwo[1] && nextTwo[0] !== first) {
    if (lastThree.every(r => r === lastThree[0]) && lastThree[0] !== nextTwo[0]) {
      const w = getPatternWeight(type, 'cau_123');
      return { detected: true, pattern: '1-2-3', prediction: first, confidence: Math.round(11 * w), name: 'Cầu 1-2-3', patternId: 'cau_123' };
    }
  }
  return { detected: false };
}

function analyzeCau321(results, type) {
  if (results.length < 6) return { detected: false };
  const first3 = results.slice(3, 6), next2 = results.slice(1, 3), last1 = results[0];
  const f3 = first3.every(r => r === first3[0]), n2 = next2.every(r => r === next2[0]);
  if (f3 && n2 && first3[0] !== next2[0] && last1 !== next2[0]) {
    const w = getPatternWeight(type, 'cau_321');
    return { detected: true, pattern: '3-2-1', prediction: next2[0], confidence: Math.round(12 * w), name: 'Cầu 3-2-1', patternId: 'cau_321' };
  }
  return { detected: false };
}

function analyzeCauNhayCoc(results, type) {
  if (results.length < 6) return { detected: false };
  const skip = [];
  for (let i = 0; i < Math.min(results.length, 12); i += 2) skip.push(results[i]);
  if (skip.length >= 3) {
    const w = getPatternWeight(type, 'cau_nhay_coc');
    if (skip.slice(0, 3).every(r => r === skip[0])) {
      return { detected: true, pattern: skip.slice(0, 3), prediction: skip[0], confidence: Math.round(8 * w), name: 'Cầu Nhảy Cóc', patternId: 'cau_nhay_coc' };
    }
    let alt = true;
    for (let i = 1; i < skip.length - 1; i++) if (skip[i] === skip[i - 1]) { alt = false; break; }
    if (alt && skip.length >= 3) {
      return { detected: true, pattern: skip.slice(0, 3), prediction: skip[0] === 'Tài' ? 'Xỉu' : 'Tài', confidence: Math.round(7 * w), name: 'Cầu Nhảy Cóc Đảo', patternId: 'cau_nhay_coc' };
    }
  }
  return { detected: false };
}

function analyzeCauNhipNghieng(results, type) {
  if (results.length < 5) return { detected: false };
  const last5 = results.slice(0, 5);
  const t5 = last5.filter(r => r === 'Tài').length;
  const w = getPatternWeight(type, 'cau_nhip_nghieng');
  if (t5 >= 4) return { detected: true, type: 'nghieng_5', ratio: `${t5}/5 Tài`, prediction: 'Tài', confidence: Math.round(9 * w), name: `Cầu Nhịp Nghiêng 5 (${t5} Tài)`, patternId: 'cau_nhip_nghieng' };
  if (t5 <= 1) return { detected: true, type: 'nghieng_5', ratio: `${5 - t5}/5 Xỉu`, prediction: 'Xỉu', confidence: Math.round(9 * w), name: `Cầu Nhịp Nghiêng 5 (${5 - t5} Xỉu)`, patternId: 'cau_nhip_nghieng' };
  if (results.length >= 7) {
    const last7 = results.slice(0, 7);
    const t7 = last7.filter(r => r === 'Tài').length;
    if (t7 >= 5) return { detected: true, type: 'nghieng_7', ratio: `${t7}/7 Tài`, prediction: 'Tài', confidence: Math.round(10 * w), name: `Cầu Nhịp Nghiêng 7 (${t7} Tài)`, patternId: 'cau_nhip_nghieng' };
    if (t7 <= 2) return { detected: true, type: 'nghieng_7', ratio: `${7 - t7}/7 Xỉu`, prediction: 'Xỉu', confidence: Math.round(10 * w), name: `Cầu Nhịp Nghiêng 7 (${7 - t7} Xỉu)`, patternId: 'cau_nhip_nghieng' };
  }
  return { detected: false };
}

function analyzeCau3Van1(results, type) {
  if (results.length < 4) return { detected: false };
  const last4 = results.slice(0, 4);
  const tc = last4.filter(r => r === 'Tài').length;
  const w = getPatternWeight(type, 'cau_3van1');
  if (tc === 3) return { detected: true, pattern: '3-1', majority: 'Tài', prediction: 'Xỉu', confidence: Math.round(8 * w), name: 'Cầu 3 Ván 1 (3T-1X)', patternId: 'cau_3van1' };
  if (tc === 1) return { detected: true, pattern: '3-1', majority: 'Xỉu', prediction: 'Tài', confidence: Math.round(8 * w), name: 'Cầu 3 Ván 1 (3X-1T)', patternId: 'cau_3van1' };
  return { detected: false };
}

function analyzeCauBeCau(results, type) {
  if (results.length < 8) return { detected: false };
  const rs = analyzeCauBet(results, type);
  if (rs.detected && rs.length >= 4) {
    const before = results.slice(rs.length, rs.length + 4);
    const prev = analyzeCauBet(before, type);
    if (prev.detected && prev.type !== rs.type) {
      const w = getPatternWeight(type, 'cau_be_cau');
      return { detected: true, pattern: 'be_cau', prediction: rs.type === 'Tài' ? 'Xỉu' : 'Tài', confidence: Math.round(11 * w), name: 'Cầu Bẻ Cầu', patternId: 'cau_be_cau' };
    }
  }
  return { detected: false };
}

function analyzeCauTuNhien(results, type) {
  if (results.length < 2) return { detected: false };
  const w = getPatternWeight(type, 'cau_tu_nhien');
  return { detected: true, prediction: results[0], confidence: Math.round(5 * w), name: 'Cầu Tự Nhiên (Theo Ván Trước)', patternId: 'cau_tu_nhien' };
}

function analyzeCau44(results, type) {
  if (results.length < 8) return { detected: false };
  let qc = 0, i = 0, pattern = [];
  while (i < results.length - 3) {
    if (results[i] === results[i + 1] && results[i + 1] === results[i + 2] && results[i + 2] === results[i + 3]) {
      pattern.push(results[i]); qc++; i += 4;
    } else break;
  }
  if (qc >= 1) {
    const pos = results.length - qc * 4;
    const lastType = pattern[pattern.length - 1];
    const w = getPatternWeight(type, 'cau_44');
    const prediction = pos >= 3 ? (lastType === 'Tài' ? 'Xỉu' : 'Tài') : lastType;
    return { detected: true, quadCount: qc, prediction, confidence: Math.round(Math.min(14, qc * 4 + 6) * w), name: `Cầu 4-4 (${qc} bộ bốn)`, patternId: 'cau_44' };
  }
  return { detected: false };
}

function analyzeCau212(results, type) {
  if (results.length < 5) return { detected: false };
  const p = results.slice(0, 5);
  const w = getPatternWeight(type, 'cau_212');
  if (p[0] === p[1] && p[1] !== p[2] && p[2] === p[3] && p[3] === p[4] && p[0] !== p[2]) {
    return { detected: true, pattern: '2-1-2', prediction: p[0], confidence: Math.round(11 * w), name: 'Cầu 2-1-2', patternId: 'cau_212' };
  }
  if (p[0] !== p[1] && p[1] !== p[2] && p[0] === p[2] && p[2] !== p[3] && p[3] === p[4]) {
    return { detected: true, pattern: '2-1-2 (đảo)', prediction: p[0] === 'Tài' ? 'Xỉu' : 'Tài', confidence: Math.round(10 * w), name: 'Cầu 2-1-2 Đảo', patternId: 'cau_212' };
  }
  return { detected: false };
}

function analyzeCau1221(results, type) {
  if (results.length < 6) return { detected: false };
  const p = results.slice(0, 6);
  const w = getPatternWeight(type, 'cau_1221');
  if (p[0] !== p[1] && p[1] === p[2] && p[2] === p[3] && p[3] !== p[4] && p[4] === p[5]) {
    return { detected: true, pattern: '1-2-2-1', prediction: p[0], confidence: Math.round(12 * w), name: 'Cầu 1-2-2-1', patternId: 'cau_1221' };
  }
  if (p[0] !== p[1] && p[1] === p[2] && p[2] !== p[3] && p[3] === p[4] && p[4] !== p[5]) {
    return { detected: true, pattern: '1-2-1-2-1', prediction: p[0] === 'Tài' ? 'Xỉu' : 'Tài', confidence: Math.round(11 * w), name: 'Cầu 1-2-1-2-1', patternId: 'cau_1221' };
  }
  return { detected: false };
}

function analyzeCau55(results, type) {
  if (results.length < 10) return { detected: false };
  let qc = 0, i = 0, pattern = [];
  while (i < results.length - 4) {
    if (results[i] === results[i + 1] && results[i + 1] === results[i + 2] && results[i + 2] === results[i + 3] && results[i + 3] === results[i + 4]) {
      pattern.push(results[i]); qc++; i += 5;
    } else break;
  }
  if (qc >= 1) {
    const pos = results.length - qc * 5;
    const lastType = pattern[pattern.length - 1];
    const w = getPatternWeight(type, 'cau_55');
    const prediction = pos >= 4 ? (lastType === 'Tài' ? 'Xỉu' : 'Tài') : lastType;
    return { detected: true, quintCount: qc, prediction, confidence: Math.round(Math.min(15, qc * 5 + 7) * w), name: `Cầu 5-5 (${qc} bộ năm)`, patternId: 'cau_55' };
  }
  return { detected: false };
}

function analyzeCau2112(results, type) {
  if (results.length < 6) return { detected: false };
  const p = results.slice(0, 6);
  const w = getPatternWeight(type, 'cau_2112');
  if (p[0] === p[1] && p[1] !== p[2] && p[2] === p[3] && p[3] !== p[4] && p[4] === p[5] && p[0] !== p[2]) {
    return { detected: true, pattern: '2-1-1-2', prediction: p[0], confidence: Math.round(11 * w), name: 'Cầu 2-1-1-2', patternId: 'cau_2112' };
  }
  return { detected: false };
}

function analyzeCauGap(results, type) {
  if (results.length < 6) return { detected: false };
  const w = getPatternWeight(type, 'cau_gap');
  for (let gap = 2; gap <= 3; gap++) {
    let ok = true;
    const ref = results[0];
    for (let i = 0; i < Math.min(results.length, 12); i += gap + 1) {
      if (results[i] !== ref) { ok = false; break; }
    }
    if (ok) return { detected: true, gapSize: gap, prediction: ref, confidence: Math.round(9 * w), name: `Cầu Gấp ${gap + 1} (mỗi ${gap + 1} phiên)`, patternId: 'cau_gap' };
  }
  return { detected: false };
}

function analyzeCauZiczac(results, type) {
  if (results.length < 8) return { detected: false };
  const w = getPatternWeight(type, 'cau_ziczac');
  let zz = 0;
  for (let i = 0; i < results.length - 2; i++) {
    if (results[i] !== results[i + 1] && results[i + 1] !== results[i + 2] && results[i] === results[i + 2]) zz++;
    else break;
  }
  if (zz >= 3) return { detected: true, zigzagCount: zz, prediction: results[0] === 'Tài' ? 'Xỉu' : 'Tài', confidence: Math.round(Math.min(13, zz * 2 + 5) * w), name: `Cầu Ziczac (${zz} lần)`, patternId: 'cau_ziczac' };
  return { detected: false };
}

function analyzeCauDoi(results, type) {
  if (results.length < 4) return { detected: false };
  const w = getPatternWeight(type, 'cau_doi');
  let pc = 0, i = 0;
  while (i < results.length - 1) {
    if (results[i] === results[i + 1]) { pc++; i += 2; } else break;
  }
  if (pc >= 2) {
    const isAlt = results[0] !== results[2];
    if (isAlt) return { detected: true, pairChanges: pc, prediction: results[0] === 'Tài' ? 'Xỉu' : 'Tài', confidence: Math.round(Math.min(12, pc * 3 + 4) * w), name: `Cầu Đôi Đảo (${pc} cặp)`, patternId: 'cau_doi' };
    return { detected: true, pairChanges: pc, prediction: results[0], confidence: Math.round(Math.min(11, pc * 2 + 5) * w), name: `Cầu Đôi Bệt (${pc} cặp)`, patternId: 'cau_doi' };
  }
  return { detected: false };
}

function analyzeCauRong(results, type) {
  if (results.length < 6) return { detected: false };
  const w = getPatternWeight(type, 'cau_rong');
  let len = 1;
  for (let i = 1; i < results.length; i++) {
    if (results[i] === results[0]) len++; else break;
  }
  if (len >= 6) return { detected: true, streakLength: len, prediction: results[0] === 'Tài' ? 'Xỉu' : 'Tài', confidence: Math.round(Math.min(16, len + 8) * w), name: `Cầu Rồng ${len} phiên (Bẻ mạnh)`, patternId: 'cau_rong' };
  return { detected: false };
}

function analyzeSmartBet(results, type) {
  if (results.length < 10) return { detected: false };
  const w = getPatternWeight(type, 'smart_bet');
  const last10 = results.slice(0, 10), last5 = results.slice(0, 5), prev5 = results.slice(5, 10);
  const t5 = last5.filter(r => r === 'Tài').length;
  const p5 = prev5.filter(r => r === 'Tài').length;
  const changing = (t5 >= 4 && p5 <= 1) || (t5 <= 1 && p5 >= 4);
  if (changing) {
    const dom = t5 >= 4 ? 'Tài' : 'Xỉu';
    return { detected: true, trendChange: true, prediction: dom === 'Tài' ? 'Xỉu' : 'Tài', confidence: Math.round(13 * w), name: `Đảo Xu Hướng (${t5}T-${5 - t5}X → ${p5}T-${5 - p5}X)`, patternId: 'smart_bet' };
  }
  const t10 = last10.filter(r => r === 'Tài').length;
  if (t10 >= 8 || t10 <= 2) {
    const dom = t10 >= 8 ? 'Tài' : 'Xỉu';
    return { detected: true, extreme: true, prediction: dom === 'Tài' ? 'Xỉu' : 'Tài', confidence: Math.round(12 * w), name: `Xu Hướng Cực (${t10}T-${10 - t10}X trong 10 phiên)`, patternId: 'smart_bet' };
  }
  return { detected: false };
}

function detectCyclePattern(results, type) {
  if (results.length < 12) return { detected: false };
  for (let cl = 2; cl <= 6; cl++) {
    let ok = true;
    const pattern = results.slice(0, cl);
    for (let i = cl; i < Math.min(cl * 3, results.length); i++) {
      if (results[i] !== pattern[i % cl]) { ok = false; break; }
    }
    if (ok) {
      const next = results.length % cl;
      const w = getPatternWeight(type, 'cau_chu_ky');
      return { detected: true, cycleLength: cl, pattern, prediction: pattern[next], confidence: Math.round(9 * w), name: `Cầu Chu Kỳ ${cl}`, patternId: 'cau_chu_ky' };
    }
  }
  return { detected: false };
}

function analyzeEdgeCases(data, type) {
  if (data.length < 10) return { detected: false };
  const recent = data.slice(0, 10).map(d => d.Tong);
  const hi = recent.filter(t => t >= 14).length;
  const lo = recent.filter(t => t <= 7).length;
  const w = getPatternWeight(type, 'edge_cases');
  if (hi >= 4) return { detected: true, type: 'extreme_high', prediction: 'Xỉu', confidence: Math.round(7 * w), name: `Cực Điểm Cao (${hi} phiên >= 14)`, patternId: 'edge_cases' };
  if (lo >= 4) return { detected: true, type: 'extreme_low', prediction: 'Tài', confidence: Math.round(7 * w), name: `Cực Điểm Thấp (${lo} phiên <= 7)`, patternId: 'edge_cases' };
  return { detected: false };
}

function analyzeDiceTrendLineHu(data, type) {
  if (data.length < 3) return { detected: false };
  const cur = data[0], prev = data[1];
  const cd = [cur.Xuc_xac_1, cur.Xuc_xac_2, cur.Xuc_xac_3];
  const pd = [prev.Xuc_xac_1, prev.Xuc_xac_2, prev.Xuc_xac_3];
  const dirs = [];
  for (let i = 0; i < 3; i++) dirs.push(cd[i] > pd[i] ? 'up' : cd[i] < pd[i] ? 'down' : 'same');
  const up = dirs.filter(d => d === 'up').length;
  const down = dirs.filter(d => d === 'down').length;
  const same = dirs.filter(d => d === 'same').length;
  const prevR = prev.Ket_qua;
  const w = getPatternWeight(type, 'dice_trend_line');
  const allSame = cd[0] === cd[1] && cd[1] === cd[2];
  if (allSame) {
    const pred = cd[0] >= 4 ? 'Xỉu' : 'Tài';
    return { detected: true, type: 'same_dice', prediction: pred, confidence: Math.round(13 * w), name: `Biểu Đồ Đường (3 xúc xắc giống ${cd[0]})`, patternId: 'dice_trend_line', analysis: { up, down, same, cd, pd, dirs } };
  }
  const twoSame = cd[0] === cd[1] || cd[1] === cd[2] || cd[0] === cd[2];
  if (twoSame) {
    const pred = prevR === 'Tài' ? 'Xỉu' : 'Tài';
    return { detected: true, type: 'two_same_dice', prediction: pred, confidence: Math.round(11 * w), name: `Biểu Đồ Đường (2 xúc xắc giống - Bẻ ${prevR})`, patternId: 'dice_trend_line', analysis: { up, down, same, cd, pd, dirs } };
  }
  const maxD = Math.max(...cd), minD = Math.min(...cd);
  if (maxD === 6 && minD === 1) {
    const pred = prevR === 'Tài' ? 'Xỉu' : 'Tài';
    return { detected: true, type: 'extreme_range', prediction: pred, confidence: Math.round(12 * w), name: `Biểu Đồ Đường (Biên độ max 6-1 - Bẻ)`, patternId: 'dice_trend_line', analysis: { up, down, same, cd, pd, maxD, minD, dirs } };
  }
  if (up === 1 && down === 2) return { detected: true, type: 'trend_1up_2down', prediction: 'Tài', confidence: Math.round(12 * w), name: `Biểu Đồ Đường (1 lên 2 xuống → Tài)`, patternId: 'dice_trend_line', analysis: { up, down, same, cd, pd, dirs } };
  if (up === 2 && down === 1) return { detected: true, type: 'trend_2up_1down', prediction: 'Xỉu', confidence: Math.round(12 * w), name: `Biểu Đồ Đường (2 lên 1 xuống → Xỉu)`, patternId: 'dice_trend_line', analysis: { up, down, same, cd, pd, dirs } };
  if (up === 3 || down === 3) return { detected: true, type: 'all_same_direction', prediction: prevR, confidence: Math.round(10 * w), name: `Biểu Đồ Đường (3 dây cùng ${up === 3 ? 'lên' : 'xuống'} → Theo ${prevR})`, patternId: 'dice_trend_line', analysis: { up, down, same, cd, pd, dirs } };
  const twoSameDir = (up === 2 && same === 1) || (down === 2 && same === 1) || (same === 2 && (up === 1 || down === 1));
  if (twoSameDir) {
    const pred = prevR === 'Tài' ? 'Xỉu' : 'Tài';
    const desc = same === 2 ? '2 dây ngang' : (up === 2 ? '2 dây lên' : '2 dây xuống');
    return { detected: true, type: 'two_same_direction', prediction: pred, confidence: Math.round(10 * w), name: `Biểu Đồ Đường (${desc} → Bẻ ${prevR})`, patternId: 'dice_trend_line', analysis: { up, down, same, cd, pd, dirs } };
  }
  return { detected: false };
}

function analyzeDiceTrendLineMd5(data, type) {
  if (data.length < 3) return { detected: false };
  const cur = data[0], prev = data[1], before = data[2];
  const cd = [cur.Xuc_xac_1, cur.Xuc_xac_2, cur.Xuc_xac_3];
  const pd = [prev.Xuc_xac_1, prev.Xuc_xac_2, prev.Xuc_xac_3];
  const bd = [before.Xuc_xac_1, before.Xuc_xac_2, before.Xuc_xac_3];
  const dirs = [];
  for (let i = 0; i < 3; i++) dirs.push(cd[i] > pd[i] ? 'up' : cd[i] < pd[i] ? 'down' : 'same');
  const up = dirs.filter(d => d === 'up').length;
  const down = dirs.filter(d => d === 'down').length;
  const same = dirs.filter(d => d === 'same').length;
  const prevR = prev.Ket_qua;
  const w = getPatternWeight(type, 'dice_trend_line_md5');
  const sorted = [...cd].sort((a, b) => b - a);
  if (sorted[0] === sorted[1] && sorted[0] >= 5) return { detected: true, type: 'double_high', prediction: 'Xỉu', confidence: Math.round(13 * w), name: `MD5 Biểu Đồ (2 xúc xắc cao ${sorted[0]}-${sorted[1]} → Xỉu)`, patternId: 'dice_trend_line_md5', analysis: { up, down, same, cd, pd, dirs } };
  if (sorted[1] === sorted[2] && sorted[1] <= 2) return { detected: true, type: 'double_low', prediction: 'Tài', confidence: Math.round(13 * w), name: `MD5 Biểu Đồ (2 xúc xắc thấp ${sorted[1]}-${sorted[2]} → Tài)`, patternId: 'dice_trend_line_md5', analysis: { up, down, same, cd, pd, dirs } };
  const sc = cd.reduce((a, b) => a + b, 0), sp = pd.reduce((a, b) => a + b, 0), sb = bd.reduce((a, b) => a + b, 0);
  const upT = sc > sp && sp > sb, dnT = sc < sp && sp < sb;
  if (upT || dnT) {
    const pred = upT ? 'Xỉu' : 'Tài';
    return { detected: true, type: 'sum_trend_break', prediction: pred, confidence: Math.round(12 * w), name: `MD5 Biểu Đồ (Tổng ${upT ? 'tăng' : 'giảm'} liên tục → Bẻ)`, patternId: 'dice_trend_line_md5', analysis: { sc, sp, sb, dirs } };
  }
  if (up === 1 && down === 2) return { detected: true, type: 'trend_1up_2down', prediction: 'Tài', confidence: Math.round(11 * w), name: `MD5 Biểu Đồ (1 lên 2 xuống → Tài)`, patternId: 'dice_trend_line_md5', analysis: { up, down, same, cd, pd, dirs } };
  if (up === 2 && down === 1) return { detected: true, type: 'trend_2up_1down', prediction: 'Xỉu', confidence: Math.round(11 * w), name: `MD5 Biểu Đồ (2 lên 1 xuống → Xỉu)`, patternId: 'dice_trend_line_md5', analysis: { up, down, same, cd, pd, dirs } };
  if (up === 3 || down === 3) return { detected: true, type: 'all_same_direction', prediction: prevR, confidence: Math.round(9 * w), name: `MD5 Biểu Đồ (3 dây cùng ${up === 3 ? 'lên' : 'xuống'} → Theo ${prevR})`, patternId: 'dice_trend_line_md5', analysis: { up, down, same, cd, pd, dirs } };
  const twoSameDir = (up === 2 && same === 1) || (down === 2 && same === 1) || (same === 2 && (up === 1 || down === 1));
  if (twoSameDir) {
    const pred = prevR === 'Tài' ? 'Xỉu' : 'Tài';
    const desc = same === 2 ? '2 dây ngang' : (up === 2 ? '2 dây lên' : '2 dây xuống');
    return { detected: true, type: 'two_same_direction', prediction: pred, confidence: Math.round(9 * w), name: `MD5 Biểu Đồ (${desc} → Bẻ ${prevR})`, patternId: 'dice_trend_line_md5', analysis: { up, down, same, cd, pd, dirs } };
  }
  return { detected: false };
}

function analyzeDayGayHu(data, type) {
  if (data.length < 3) return { detected: false };
  const cur = data[0], prev = data[1];
  const cd = [cur.Xuc_xac_1, cur.Xuc_xac_2, cur.Xuc_xac_3];
  const pd = [prev.Xuc_xac_1, prev.Xuc_xac_2, prev.Xuc_xac_3];
  const dirs = [];
  for (let i = 0; i < 3; i++) dirs.push(cd[i] > pd[i] ? 'up' : cd[i] < pd[i] ? 'down' : 'same');
  const up = dirs.filter(d => d === 'up').length, down = dirs.filter(d => d === 'down').length, same = dirs.filter(d => d === 'same').length;
  const w = getPatternWeight(type, 'day_gay');
  if (same === 2 && up === 1) {
    const idx = dirs.map((d, i) => d === 'same' ? i : -1).filter(i => i !== -1);
    const vals = idx.map(i => cd[i]);
    if (vals[0] === vals[1]) return { detected: true, type: 'day_gay_2thang_1len', prediction: 'Xỉu', confidence: Math.round(14 * w), name: `Dây Gãy (2 dây thẳng ${vals[0]}-${vals[1]} + 1 lên → Xỉu)`, patternId: 'day_gay', analysis: { up, down, same, cd, pd, dirs, vals } };
  }
  if (same === 2 && down === 1) {
    const idx = dirs.map((d, i) => d === 'same' ? i : -1).filter(i => i !== -1);
    const vals = idx.map(i => cd[i]);
    if (vals[0] === vals[1]) return { detected: true, type: 'day_gay_2thang_1xuong', prediction: 'Tài', confidence: Math.round(14 * w), name: `Dây Gãy (2 dây thẳng ${vals[0]}-${vals[1]} + 1 xuống → Tài)`, patternId: 'day_gay', analysis: { up, down, same, cd, pd, dirs, vals } };
  }
  return { detected: false };
}

function analyzeDayGayMd5(data, type) {
  if (data.length < 3) return { detected: false };
  const cur = data[0], prev = data[1];
  const cd = [cur.Xuc_xac_1, cur.Xuc_xac_2, cur.Xuc_xac_3];
  const pd = [prev.Xuc_xac_1, prev.Xuc_xac_2, prev.Xuc_xac_3];
  const dirs = [];
  for (let i = 0; i < 3; i++) dirs.push(cd[i] > pd[i] ? 'up' : cd[i] < pd[i] ? 'down' : 'same');
  const up = dirs.filter(d => d === 'up').length, down = dirs.filter(d => d === 'down').length, same = dirs.filter(d => d === 'same').length;
  const w = getPatternWeight(type, 'day_gay_md5');
  if (same === 2 && up === 1) {
    const idx = dirs.map((d, i) => d === 'same' ? i : -1).filter(i => i !== -1);
    const vals = idx.map(i => cd[i]);
    if (vals[0] === vals[1]) return { detected: true, type: 'day_gay_2thang_1len', prediction: 'Xỉu', confidence: Math.round(14 * w), name: `MD5 Dây Gãy (2 dây thẳng ${vals[0]}-${vals[1]} + 1 lên → Xỉu)`, patternId: 'day_gay_md5', analysis: { up, down, same, cd, pd, dirs, vals } };
  }
  if (same === 2 && down === 1) {
    const idx = dirs.map((d, i) => d === 'same' ? i : -1).filter(i => i !== -1);
    const vals = idx.map(i => cd[i]);
    if (vals[0] === vals[1]) return { detected: true, type: 'day_gay_2thang_1xuong', prediction: 'Tài', confidence: Math.round(14 * w), name: `MD5 Dây Gãy (2 dây thẳng ${vals[0]}-${vals[1]} + 1 xuống → Tài)`, patternId: 'day_gay_md5', analysis: { up, down, same, cd, pd, dirs, vals } };
  }
  return { detected: false };
}

function analyzeBreakPatternHu(results, data, type) {
  if (results.length < 4) return { detected: false };
  const w = getPatternWeight(type, 'break_pattern_hu');
  const is1212 = results[0] !== results[1] && results[1] !== results[2] && results[2] !== results[3] && results[0] === results[2] && results[1] === results[3];
  if (is1212) {
    const pred = results[0] === 'Tài' ? 'Xỉu' : 'Tài';
    return { detected: true, type: 'pattern_1212', prediction: pred, confidence: Math.round(14 * w), name: `Cầu Liên Tục 1-2-1-2 (Bẻ → ${pred})`, patternId: 'break_pattern_hu' };
  }
  const allSame = results.slice(0, 4).every(r => r === results[0]);
  if (allSame) {
    const pred = results[0] === 'Tài' ? 'Xỉu' : 'Tài';
    return { detected: true, type: 'pattern_1111', prediction: pred, confidence: Math.round(13 * w), name: `Cầu Liên Tục 1-1-1-1 (Bẻ → ${pred})`, patternId: 'break_pattern_hu' };
  }
  return { detected: false };
}

function analyzeBreakPatternMd5(results, data, type) {
  if (results.length < 4) return { detected: false };
  const w = getPatternWeight(type, 'break_pattern_md5');
  const is1212 = results[0] !== results[1] && results[1] !== results[2] && results[2] !== results[3] && results[0] === results[2] && results[1] === results[3];
  if (is1212) return { detected: true, type: 'pattern_1212', prediction: results[0], confidence: Math.round(13 * w), name: `MD5 Cầu 1-2-1-2 (Theo → ${results[0]})`, patternId: 'break_pattern_md5' };
  const allSame = results.slice(0, 4).every(r => r === results[0]);
  if (allSame) {
    const pred = results[0] === 'Tài' ? 'Xỉu' : 'Tài';
    return { detected: true, type: 'pattern_1111', prediction: pred, confidence: Math.round(14 * w), name: `MD5 Cầu 1-1-1-1 (Bẻ → ${pred})`, patternId: 'break_pattern_md5' };
  }
  return { detected: false };
}

function analyzeFibonacciPattern(data, type) {
  if (data.length < 13) return { detected: false };
  const w = getPatternWeight(type, 'fibonacci');
  const fib = [1, 1, 2, 3, 5, 8, 13];
  const results = data.slice(0, 13).map(d => d.Ket_qua);
  let tc = 0, xc = 0;
  fib.forEach(pos => { if (pos <= results.length) { if (results[pos - 1] === 'Tài') tc++; else xc++; } });
  if (Math.abs(tc - xc) >= 4) {
    const dom = tc > xc ? 'Tài' : 'Xỉu';
    const pred = dom === 'Tài' ? 'Xỉu' : 'Tài';
    return { detected: true, type: 'fibonacci_reversal', prediction: pred, confidence: Math.round(11 * w), name: `Fibonacci (${tc}T-${xc}X → Bẻ ${pred})`, patternId: 'fibonacci', analysis: { tc, xc, positions: fib } };
  }
  if (tc === xc) return { detected: true, type: 'fibonacci_balance', prediction: results[0], confidence: Math.round(9 * w), name: `Fibonacci Cân Bằng (Theo ${results[0]})`, patternId: 'fibonacci', analysis: { tc, xc } };
  return { detected: false };
}

function analyzeMomentumPattern(data, type) {
  if (data.length < 10) return { detected: false };
  const w = getPatternWeight(type, 'momentum');
  const sums = data.slice(0, 10).map(d => d.Xuc_xac_1 + d.Xuc_xac_2 + d.Xuc_xac_3);
  let mom = 0;
  for (let i = 0; i < sums.length - 1; i++) mom += (sums[i] - sums[i + 1]);
  const avgMom = mom / (sums.length - 1);
  if (Math.abs(avgMom) > 2) {
    const pred = avgMom > 0 ? 'Tài' : 'Xỉu';
    const strength = Math.abs(avgMom) > 3 ? 'mạnh' : 'vừa';
    return { detected: true, type: 'momentum_trend', prediction: pred, confidence: Math.round((10 + Math.min(Math.abs(avgMom), 5)) * w), name: `Momentum ${strength} (${avgMom.toFixed(1)} → ${pred})`, patternId: 'momentum', analysis: { avgMom, sums: sums.slice(0, 5) } };
  }
  const vc = (sums[0] - sums[1]) - (sums[1] - sums[2]);
  if (Math.abs(vc) > 4) {
    const pred = vc > 0 ? 'Xỉu' : 'Tài';
    return { detected: true, type: 'momentum_reversal', prediction: pred, confidence: Math.round(12 * w), name: `Momentum Đảo Chiều (${vc > 0 ? '+' : ''}${vc} → ${pred})`, patternId: 'momentum', analysis: { vc, sums: sums.slice(0, 3) } };
  }
  return { detected: false };
}

function analyzeResistanceSupport(data, type) {
  if (data.length < 20) return { detected: false };
  const w = getPatternWeight(type, 'resistance_support');
  const sums = data.slice(0, 20).map(d => d.Xuc_xac_1 + d.Xuc_xac_2 + d.Xuc_xac_3);
  const cur = sums[0], max = Math.max(...sums), min = Math.min(...sums);
  const res = max - 1, sup = min + 1;
  if (cur >= res) return { detected: true, type: 'resistance_hit', prediction: 'Xỉu', confidence: Math.round(13 * w), name: `Kháng Cự (Tổng ${cur} ≥ ${res} → Xỉu)`, patternId: 'resistance_support', analysis: { cur, res, max } };
  if (cur <= sup) return { detected: true, type: 'support_hit', prediction: 'Tài', confidence: Math.round(13 * w), name: `Hỗ Trợ (Tổng ${cur} ≤ ${sup} → Tài)`, patternId: 'resistance_support', analysis: { cur, sup, min } };
  const dRes = res - cur, dSup = cur - sup;
  if (dRes <= 2 && dRes < dSup) return { detected: true, type: 'near_resistance', prediction: 'Xỉu', confidence: Math.round(10 * w), name: `Gần Kháng Cự (${cur} → ${res})`, patternId: 'resistance_support', analysis: { cur, res, dRes } };
  if (dSup <= 2 && dSup < dRes) return { detected: true, type: 'near_support', prediction: 'Tài', confidence: Math.round(10 * w), name: `Gần Hỗ Trợ (${cur} → ${sup})`, patternId: 'resistance_support', analysis: { cur, sup, dSup } };
  return { detected: false };
}

function analyzeWavePattern(data, type) {
  if (data.length < 12) return { detected: false };
  const w = getPatternWeight(type, 'wave');
  const results = data.slice(0, 12).map(d => d.Ket_qua);
  const waves = [];
  let cur = { type: results[0], count: 1 };
  for (let i = 1; i < results.length; i++) {
    if (results[i] === cur.type) cur.count++;
    else { waves.push(cur); cur = { type: results[i], count: 1 }; }
  }
  waves.push(cur);
  if (waves.length >= 4) {
    const lens = waves.slice(0, 4).map(w => w.count);
    const inc = lens.every((v, i, a) => i === 0 || v >= a[i - 1]);
    const dec = lens.every((v, i, a) => i === 0 || v <= a[i - 1]);
    if (inc && lens[0] < lens[3]) {
      const pred = waves[0].type === 'Tài' ? 'Xỉu' : 'Tài';
      return { detected: true, type: 'wave_expanding', prediction: pred, confidence: Math.round(12 * w), name: `Sóng Mở Rộng (${lens.join('-')} → Bẻ ${pred})`, patternId: 'wave', analysis: { lens, pattern: 'expanding' } };
    }
    if (dec && lens[0] > lens[3]) {
      const pred = waves[0].type;
      return { detected: true, type: 'wave_contracting', prediction: pred, confidence: Math.round(11 * w), name: `Sóng Thu Hẹp (${lens.join('-')} → Theo ${pred})`, patternId: 'wave', analysis: { lens, pattern: 'contracting' } };
    }
  }
  if (waves.length >= 3) {
    const l3 = waves.slice(0, 3);
    const avg = l3.reduce((a, w) => a + w.count, 0) / 3;
    if (waves[0].count > avg * 1.5) {
      const pred = waves[0].type === 'Tài' ? 'Xỉu' : 'Tài';
      return { detected: true, type: 'wave_peak', prediction: pred, confidence: Math.round(11 * w), name: `Đỉnh Sóng (${waves[0].count} > avg ${avg.toFixed(1)} → Bẻ)`, patternId: 'wave', analysis: { curLen: waves[0].count, avg } };
    }
  }
  return { detected: false };
}

function analyzeGoldenRatio(data, type) {
  if (data.length < 21) return { detected: false };
  const w = getPatternWeight(type, 'golden_ratio');
  const results = data.slice(0, 21);
  const pos = [1, 2, 3, 5, 8, 13, 21];
  let tc = 0, xc = 0;
  pos.forEach(p => { if (p <= results.length) { if (results[p - 1].Ket_qua === 'Tài') tc++; else xc++; } });
  const ratio = Math.max(tc, xc) / Math.min(tc, xc);
  if (ratio >= 1.6 && ratio <= 1.7) {
    const dom = tc > xc ? 'Tài' : 'Xỉu';
    return { detected: true, type: 'golden_ratio_detected', prediction: dom, confidence: Math.round(12 * w), name: `Tỷ Lệ Vàng (${tc}T:${xc}X = ${ratio.toFixed(2)} → ${dom})`, patternId: 'golden_ratio', analysis: { tc, xc, ratio, pos } };
  }
  if (tc >= 5 || xc >= 5) {
    const dom = tc > xc ? 'Tài' : 'Xỉu';
    const pred = dom === 'Tài' ? 'Xỉu' : 'Tài';
    return { detected: true, type: 'golden_extreme', prediction: pred, confidence: Math.round(11 * w), name: `Fibonacci Cực (${Math.max(tc, xc)}/7 → Bẻ ${pred})`, patternId: 'golden_ratio', analysis: { tc, xc } };
  }
  return { detected: false };
}

function analyzeBreakPatternAdvanced(results, type) {
  if (results.length < 6) return { detected: false };
  const w = getPatternWeight(type, 'break_pattern_advanced') || 1.0;
  const is11221 = results[0] !== results[1] && results[1] !== results[2] && results[2] === results[3] && results[3] === results[4] && results[4] !== results[5];
  if (is11221) {
    const pred = results[2] === 'Tài' ? 'Xỉu' : 'Tài';
    return { detected: true, type: 'pattern_11221', prediction: pred, confidence: Math.round(14 * w), name: `Cầu 1-1-2-2-1 (Bẻ → ${pred})`, patternId: 'break_pattern_advanced' };
  }
  const is2211 = results[0] === results[1] && results[1] === results[2] && results[2] !== results[3] && results[3] !== results[4] && results[0] !== results[3];
  if (is2211) return { detected: true, type: 'pattern_2211', prediction: results[3], confidence: Math.round(13 * w), name: `Cầu 2-2-1-1 (Theo → ${results[3]})`, patternId: 'break_pattern_advanced' };
  const is3111 = results[0] === results[1] && results[1] === results[2] && results[2] === results[3] && results[3] !== results[4] && results[4] !== results[5];
  if (is3111) {
    const pred = results[0] === 'Tài' ? 'Xỉu' : 'Tài';
    return { detected: true, type: 'pattern_3111', prediction: pred, confidence: Math.round(15 * w), name: `Cầu 3-1-1-1 (Bẻ mạnh → ${pred})`, patternId: 'break_pattern_advanced' };
  }
  return { detected: false };
}

function analyzeBreakStreak(results, type) {
  if (results.length < 5) return { detected: false };
  const w = getPatternWeight(type, 'break_streak') || 1.0;
  let st = results[0], len = 1;
  for (let i = 1; i < results.length; i++) { if (results[i] === st) len++; else break; }
  if (len >= 5 && len <= 7) {
    const pred = st === 'Tài' ? 'Xỉu' : 'Tài';
    return { detected: true, type: 'break_streak_medium', prediction: pred, confidence: Math.round((12 + len) * w), name: `Bẻ Chuỗi ${len} (${st} → Bẻ ${pred})`, patternId: 'break_streak' };
  }
  if (len >= 8) {
    const pred = st === 'Tài' ? 'Xỉu' : 'Tài';
    return { detected: true, type: 'break_streak_long', prediction: pred, confidence: Math.round(Math.min(20, 15 + len - 7) * w), name: `Bẻ Chuỗi Dài ${len} (${st} → Bẻ mạnh ${pred})`, patternId: 'break_streak' };
  }
  return { detected: false };
}

function analyzeAlternatingBreak(results, type) {
  if (results.length < 6) return { detected: false };
  const w = getPatternWeight(type, 'alternating_break') || 1.0;
  let ac = 0;
  for (let i = 0; i < results.length - 1; i++) { if (results[i] !== results[i + 1]) ac++; else break; }
  if (ac >= 6 && ac <= 8) return { detected: true, type: 'alternating_break_medium', prediction: results[0], confidence: Math.round((13 + ac - 5) * w), name: `Bẻ Đảo ${ac} phiên (Theo ${results[0]})`, patternId: 'alternating_break' };
  if (ac >= 9) {
    const pred = results[0] === 'Tài' ? 'Xỉu' : 'Tài';
    return { detected: true, type: 'alternating_break_long', prediction: pred, confidence: Math.round(Math.min(18, 14 + ac - 8) * w), name: `Bẻ Đảo Dài ${ac} (Bẻ → ${pred})`, patternId: 'alternating_break' };
  }
  return { detected: false };
}

function analyzeDoublePairBreak(results, type) {
  if (results.length < 8) return { detected: false };
  const w = getPatternWeight(type, 'double_pair_break') || 1.0;
  const p1 = results[0] === results[1], p2 = results[2] === results[3], p3 = results[4] === results[5], p4 = results[6] === results[7];
  if (p1 && p2 && p3 && p4) {
    const t1 = results[0], t2 = results[2];
    if (t1 === t2 && t2 === results[4] && results[4] === results[6]) {
      const pred = t1 === 'Tài' ? 'Xỉu' : 'Tài';
      return { detected: true, type: 'four_same_pairs', prediction: pred, confidence: Math.round(16 * w), name: `4 Cặp Cùng (${t1} → Bẻ mạnh ${pred})`, patternId: 'double_pair_break' };
    }
    if (t1 !== t2 && t2 !== results[4] && results[4] !== results[6]) {
      const pred = results[0] === 'Tài' ? 'Xỉu' : 'Tài';
      return { detected: true, type: 'alternating_pairs', prediction: pred, confidence: Math.round(14 * w), name: `Cặp Đảo Xen Kẽ (Bẻ → ${pred})`, patternId: 'double_pair_break' };
    }
  }
  return { detected: false };
}

function analyzeTriplePattern(results, type) {
  if (results.length < 9) return { detected: false };
  const w = getPatternWeight(type, 'triple_pattern') || 1.0;
  const t1 = results[0] === results[1] && results[1] === results[2];
  const t2 = results[3] === results[4] && results[4] === results[5];
  const t3 = results[6] === results[7] && results[7] === results[8];
  if (t1 && t2 && t3) {
    const ty1 = results[0], ty2 = results[3], ty3 = results[6];
    if (ty1 === ty2 && ty2 === ty3) {
      const pred = ty1 === 'Tài' ? 'Xỉu' : 'Tài';
      return { detected: true, type: 'three_same_triples', prediction: pred, confidence: Math.round(17 * w), name: `3 Bộ Ba Cùng ${ty1} (Bẻ rất mạnh → ${pred})`, patternId: 'triple_pattern' };
    }
    if (ty1 !== ty2 && ty2 !== ty3) {
      return { detected: true, type: 'alternating_triples', prediction: ty1, confidence: Math.round(15 * w), name: `Bộ Ba Đảo (Theo → ${ty1})`, patternId: 'triple_pattern' };
    }
  }
  return { detected: false };
}

// ==================== TỔNG HỢP DỰ ĐOÁN CUỐI CÙNG ====================
function calculateAdvancedPrediction(data, type) {
  if (!data || data.length < 3) {
    return { prediction: 'Tài', confidence: 50, label: 'KHÔNG CHẮC', factors: [], allPatterns: [], abstain: false };
  }

  // TẦNG 0: Check blocked hours
  if (isBlockedHour()) {
    return { prediction: null, confidence: 0, label: 'KHÔNG CHẮC', factors: ['Khung giờ cấm'], allPatterns: [], abstain: true };
  }

  const last50 = data.slice(0, CONFIG.WINDOW);
  const results = last50.map(d => d.Ket_qua);
  initializePatternStats(type);

  let predictions = [], factors = [], allPatterns = [];
  const push = (r, priority) => {
    if (r && r.detected) {
      predictions.push({ prediction: r.prediction, confidence: r.confidence, priority, name: r.name });
      factors.push(r.name);
      allPatterns.push(r);
    }
  };

  // TẤT CẢ PATTERN TỪ THUẬT TOÁN 1
  push(analyzeCauBet(results, type), 10);
  push(analyzeCauDao11(results, type), 9);
  push(analyzeCau22(results, type), 8);
  push(analyzeCau33(results, type), 8);
  push(analyzeCau121(results, type), 7);
  push(analyzeCau123(results, type), 7);
  push(analyzeCau321(results, type), 7);
  push(analyzeCauNhayCoc(results, type), 6);
  push(analyzeCauNhipNghieng(results, type), 7);
  push(analyzeCau3Van1(results, type), 6);
  push(analyzeCauBeCau(results, type), 8);
  push(detectCyclePattern(results, type), 7);
  push(analyzeCau44(results, type), 9);
  push(analyzeCau55(results, type), 9);
  push(analyzeCau212(results, type), 8);
  push(analyzeCau1221(results, type), 8);
  push(analyzeCau2112(results, type), 8);
  push(analyzeCauGap(results, type), 7);
  push(analyzeCauZiczac(results, type), 8);
  push(analyzeCauDoi(results, type), 8);
  push(analyzeCauRong(results, type), 10);
  push(analyzeSmartBet(results, type), 9);
  push(analyzeBreakPatternAdvanced(results, type), 11);
  push(analyzeBreakStreak(results, type), 12);
  push(analyzeAlternatingBreak(results, type), 11);
  push(analyzeDoublePairBreak(results, type), 13);
  push(analyzeTriplePattern(results, type), 14);

  if (type === 'hu') {
    push(analyzeDiceTrendLineHu(last50, type), 11);
    push(analyzeBreakPatternHu(results, last50, type), 12);
    push(analyzeDayGayHu(last50, type), 13);
  }
  if (type === 'md5') {
    push(analyzeDiceTrendLineMd5(last50, type), 11);
    push(analyzeBreakPatternMd5(results, last50, type), 12);
    push(analyzeDayGayMd5(last50, type), 13);
  }

  push(analyzeFibonacciPattern(last50, type), 8);
  push(analyzeMomentumPattern(last50, type), 9);
  push(analyzeResistanceSupport(last50, type), 10);
  push(analyzeWavePattern(last50, type), 8);
  push(analyzeGoldenRatio(last50, type), 9);

  // TẦNG 3: MEMO SERI
  const memo = analyzeMemos(results, last50);
  if (memo.prediction) {
    predictions.push({ prediction: memo.prediction, confidence: 15, priority: 15, name: memo.name });
    factors.push(memo.name);
    allPatterns.push({ prediction: memo.prediction, name: memo.name, patternId: 'memo' });
  }

  // TẦNG 5: MULTI-MODEL
  const freqT = results.filter(r => r === 'Tài').length / results.length;
  const markov = computeMarkov(results, type);
  const streakGap = computeStreakGap(results);
  const table = lookupDiceTable(last50);
  const memoModel = memo.prediction ? (memo.prediction === 'Tài' ? 'T' : 'X') : 'None';

  const models = {
    freq: freqT >= 0.5 ? 'T' : 'X',
    mark1: markov.p_mark1 >= 0.5 ? 'T' : 'X',
    mark2: markov.p_mark2 >= 0.5 ? 'T' : 'X',
    streak: streakGap.p_streak >= 0.5 ? 'T' : 'X',
    gap: streakGap.p_gap >= 0.5 ? 'T' : 'X',
    table: table || 'None',
    memo: memoModel
  };

  // TẦNG 4: BIAS
  const bias = detectBias(results);
  if (bias.structured) {
    const biasPred = freqT >= 0.5 ? 'Tài' : 'Xỉu';
    predictions.push({ prediction: biasPred, confidence: 10, priority: 8, name: `Bias có cấu trúc (z=${bias.z.toFixed(2)})` });
    factors.push(`Bias có cấu trúc (z=${bias.z.toFixed(2)})`);
  }

  // Distribution & Dice patterns
  const dist = analyzeDistribution(last50, type);
  if (dist.imbalance > 0.2) {
    const minority = dist.taiPercent < 50 ? 'Tài' : 'Xỉu';
    const w = getPatternWeight(type, 'distribution');
    predictions.push({ prediction: minority, confidence: Math.round(6 * w), priority: 5, name: 'Phân bố lệch' });
    factors.push(`Phân bố lệch (T:${dist.taiPercent.toFixed(0)}% - X:${dist.xiuPercent.toFixed(0)}%)`);
  }
  const diceP = analyzeDicePatterns(last50);
  if (diceP.averageSum > 11.5) {
    const w = getPatternWeight(type, 'dice_pattern');
    predictions.push({ prediction: 'Xỉu', confidence: Math.round(5 * w), priority: 4, name: 'Tổng TB cao' });
    factors.push(`Tổng TB cao (${diceP.averageSum.toFixed(1)})`);
  } else if (diceP.averageSum < 9.5) {
    const w = getPatternWeight(type, 'dice_pattern');
    predictions.push({ prediction: 'Tài', confidence: Math.round(5 * w), priority: 4, name: 'Tổng TB thấp' });
    factors.push(`Tổng TB thấp (${diceP.averageSum.toFixed(1)})`);
  }
  const sumT = analyzeSumTrend(last50);
  if (sumT.strength > 0.4) {
    const tp = sumT.trend === 'increasing' ? 'Tài' : 'Xỉu';
    const w = getPatternWeight(type, 'sum_trend');
    predictions.push({ prediction: tp, confidence: Math.round(4 * w), priority: 3, name: 'Xu hướng tổng' });
    factors.push(`Xu hướng tổng ${sumT.trend === 'increasing' ? 'tăng' : 'giảm'}`);
  }
  push(analyzeEdgeCases(last50, type), 5);
  const mom = analyzeRecentMomentum(results);
  if (mom.window_3 && mom.window_10) {
    const diff = Math.abs(mom.window_3.taiRatio - mom.window_10.taiRatio);
    if (diff > 0.3) {
      const rp = mom.window_3.dominant === 'Tài' ? 'Xỉu' : 'Tài';
      const w = getPatternWeight(type, 'momentum');
      predictions.push({ prediction: rp, confidence: Math.round(5 * w), priority: 4, name: 'Biến động ngắn hạn' });
      factors.push('Biến động ngắn hạn mạnh');
    }
  }

  // Fallback
  if (predictions.length === 0) {
    const ctn = analyzeCauTuNhien(results, type);
    predictions.push({ prediction: ctn.prediction, confidence: ctn.confidence, priority: 1, name: ctn.name });
    factors.push(ctn.name);
    allPatterns.push(ctn);
  }

  // TẦNG 6: DYNAMIC ENSEMBLE
  const ensemble = dynamicEnsemble(models, type);
  if (ensemble.abstain) {
    return { prediction: null, confidence: 0, label: 'BỎ', factors, allPatterns, abstain: true };
  }

  // TẦNG 7: FINAL DECISION
  const decision = finalDecision(ensemble.P_T, models);

  // Voting from pattern ensemble (thuật toán 1)
  predictions.sort((a, b) => b.priority - a.priority || b.confidence - a.confidence);
  const taiVotes = predictions.filter(p => p.prediction === 'Tài');
  const xiuVotes = predictions.filter(p => p.prediction === 'Xỉu');
  const taiScore = taiVotes.reduce((s, p) => s + p.confidence * p.priority, 0);
  const xiuScore = xiuVotes.reduce((s, p) => s + p.confidence * p.priority, 0);
  let patternPred = taiScore >= xiuScore ? 'Tài' : 'Xỉu';

  // Kết hợp quyết định ensemble + pattern voting
  let finalPred, finalConf;
  if (decision.prediction === patternPred) {
    finalPred = decision.prediction;
    finalConf = Math.round(decision.confidence * 0.6 + Math.min(85, (taiScore + xiuScore > 0 ? Math.max(taiScore, xiuScore) / (taiScore + xiuScore) * 100 : 50)) * 0.4);
  } else {
    finalPred = decision.prediction;
    finalConf = Math.round(decision.confidence * 0.7);
  }

  // Boost từ learning
  finalConf += getAdaptiveConfidenceBoost(type);
  finalConf = Math.max(30, Math.min(90, finalConf));

  // TẦNG 10: META-CONTROLLER
  const meta = metaController(type);
  let label = decision.label;
  if (meta.mode === 'DEFENSIVE' && label !== 'MẠNH') {
    return { prediction: finalPred, confidence: finalConf, label: 'THẬN TRỌNG', factors, allPatterns, abstain: true, metaMode: meta.mode };
  }
  if (meta.mode === 'CAUTIOUS' && label === 'YẾU') {
    label = 'TRUNG BÌNH';
  }

  return {
    prediction: finalPred,
    confidence: finalConf,
    label,
    factors,
    allPatterns,
    abstain: false,
    metaMode: meta.mode,
    ensemble: ensemble,
    bias,
    distribution: dist,
    dicePatterns: diceP,
    sumTrend: sumT,
    detailedAnalysis: {
      totalPatterns: predictions.length,
      taiVotes: taiVotes.length,
      xiuVotes: xiuVotes.length,
      taiScore, xiuScore,
      topPattern: predictions[0]?.name || 'N/A',
      adaptiveBoost: getAdaptiveConfidenceBoost(type),
      learningStats: {
        totalPredictions: learningData[type].totalPredictions,
        correctPredictions: learningData[type].correctPredictions,
        accuracy: learningData[type].totalPredictions > 0
          ? (learningData[type].correctPredictions / learningData[type].totalPredictions * 100).toFixed(1) + '%'
          : 'N/A',
        currentStreak: learningData[type].streakAnalysis.currentStreak,
        bestStreak: learningData[type].streakAnalysis.bestStreak,
        worstStreak: learningData[type].streakAnalysis.worstStreak,
        regimeScore: learningData[type].regimeScore
      }
    }
  };
}

// ==================== CẬP NHẬT SAU PHIÊN ====================
function updateAfterResult(type, prediction, actual, allPatterns) {
  updateAdaptiveLearning(type, prediction, actual, allPatterns);
  const ld = learningData[type];
  // Update EMA for ensemble models
  if (!ld.emaErrors) ld.emaErrors = {};
  // Tăng/giảm pattern weight dựa trên kết quả
  if (allPatterns && allPatterns.length) {
    allPatterns.forEach(p => {
      const pid = p.patternId;
      if (!pid) return;
      if (!ld.patternStats[pid]) ld.patternStats[pid] = { recentResults: [], total: 0, correct: 0 };
      const stats = ld.patternStats[pid];
      const correct = p.prediction === actual;
      stats.total++;
      if (correct) stats.correct++;
      stats.recentResults.push(correct ? 1 : 0);
      if (stats.recentResults.length > 20) stats.recentResults.shift();
      // Cập nhật weight
      const acc = stats.total > 5 ? stats.correct / stats.total : 0.5;
      let w = 1.0;
      if (acc > 0.65) w = 1.5;
      else if (acc > 0.55) w = 1.2;
      else if (acc < 0.35) w = 0.7;
      else if (acc < 0.45) w = 0.85;
      ld.patternWeights[pid] = w;
    });
  }
  if (prediction !== actual) {
    deepAnalyzeOnLoss(actual, prediction, type, []); // gọi để log (không trả về)
  }
}

// ==================== API CHÍNH ====================
function getPrediction(data, type = 'hu') {
  return calculateAdvancedPrediction(data, type);
}

function reportResult(type, prediction, actual, allPatterns) {
  updateAfterResult(type, prediction, actual, allPatterns);
}

// ==================== ĐỊNH DẠNG TRẢ LỜI ====================
function formatOutput(result) {
  if (result.abstain || !result.prediction) {
    return "KHÔNG CHẮC\nĐộ tin cậy: 0%";
  }
  const conf = result.confidence;
  const label = result.label || (conf >= 50 ? 'MẠNH' : conf >= 25 ? 'TRUNG BÌNH' : conf >= 10 ? 'YẾU' : 'KHÔNG CHẮC');
  return `Phiên này đi ${result.prediction}\nĐộ tin cậy: ${conf}%`;
}

// ==================== EXPORT ====================
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    getPrediction,
    reportResult,
    formatOutput,
    calculateAdvancedPrediction,
    updateAfterResult,
    DICE_TABLE,
    learningData,
    CONFIG
  };
}
