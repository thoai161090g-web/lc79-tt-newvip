const express = require("express");
const fs = require("fs");
const path = require("path");
const { getPrediction, reportResult, learningData } = require("./oracle");

const app = express();
app.use(express.json({ limit: "1mb" }));
const PORT = Number(process.env.PORT || 10000);
const HISTORY_URL = process.env.LC79_HISTORY_URL || "https://api-lich-su-lc79.onrender.com/v1/txmd5/lite-sessions";
const API_LIMIT = Math.min(300, Math.max(30, Number(process.env.API_LIMIT || 300)));
const DEFAULT_TYPE = (process.env.DEFAULT_TYPE || "md5").toLowerCase();
const STATE_FILE = process.env.STATE_FILE || path.join(__dirname, "data", "oracle-state.json");
let pending = {};
let busy = false;

function saveState() {
  fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true });
  const tmp = STATE_FILE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify({ learningData, pending }));
  fs.renameSync(tmp, STATE_FILE);
}
function loadState() {
  try {
    const saved = JSON.parse(fs.readFileSync(STATE_FILE, "utf8"));
    for (const type of ["md5", "hu"]) {
      if (saved.learningData && saved.learningData[type]) {
        Object.assign(learningData[type], saved.learningData[type]);
      }
    }
    pending = saved.pending || {};
  } catch (e) {
    if (e.code !== "ENOENT") console.error("State load:", e.message);
  }
}
function normalizeSide(v) {
  const s = String(v || "").trim().toUpperCase();
  if (["T", "TAI", "TÀI", "BIG"].includes(s)) return "Tài";
  if (["X", "XIU", "XỈU", "SMALL"].includes(s)) return "Xỉu";
  return null;
}
function normalize(payload) {
  if (!payload || !Array.isArray(payload.list)) throw new Error("API lịch sử thiếu mảng list.");
  const seen = new Set(), rows = [];
  for (const item of payload.list) {
    const id = Number(item.id), Ket_qua = normalizeSide(item.resultTruyenThong);
    const dice = Array.isArray(item.dices) ? item.dices.map(Number) : [];
    if (!Number.isSafeInteger(id) || !Ket_qua || seen.has(id)) continue;
    if (dice.length !== 3 || dice.some(n => !Number.isInteger(n) || n < 1 || n > 6)) continue;
    rows.push({
      id, Ket_qua,
      Xuc_xac_1: dice[0], Xuc_xac_2: dice[1], Xuc_xac_3: dice[2],
      Tong: Number.isFinite(Number(item.point)) ? Number(item.point) : dice.reduce((a,b)=>a+b,0)
    });
    seen.add(id);
  }
  // Bản thuật toán gốc dùng data[0] làm phiên mới nhất.
  rows.sort((a,b) => b.id - a.id);
  if (rows.length < 3) throw new Error("Không đủ 3 phiên hợp lệ để phân tích.");
  return { rows, meta: {
    total_sessions: payload.total_sessions ?? null,
    received_rows: payload.list.length, valid_rows: rows.length,
    typeStat: payload.typeStat || {}
  }};
}
async function getHistory() {
  const u = new URL(HISTORY_URL);
  u.searchParams.set("limit", String(API_LIMIT));
  const r = await fetch(u, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(25000) });
  if (!r.ok) throw new Error(`History API HTTP ${r.status}`);
  return normalize(await r.json());
}
function settle(rows) {
  const actuals = new Map(rows.map(x => [String(x.id), x.Ket_qua]));
  let changed = false;
  for (const [session, p] of Object.entries(pending)) {
    if (p.settled) continue;
    const actual = actuals.get(session);
    if (!actual) continue;
    reportResult(p.type, p.prediction, actual, p.patterns || []);
    p.settled = true; p.actual = actual; p.correct = p.prediction === actual;
    p.settled_at = new Date().toISOString(); changed = true;
  }
  if (changed) saveState();
}
function responseShape(result, rows, meta, type) {
  const latest = rows[0], next = latest.id + 1;
  const detail = result.detailedAnalysis || {}, ls = detail.learningStats || {};
  const prediction = result.prediction || null;
  const abstain = Boolean(result.abstain || !prediction);
  return {
    success: true,
    engine: "ORACLE-SERI ULTRA",
    game: "LC79",
    type,
    generated_at: new Date().toISOString(),
    history: {
      sessions_used: meta.valid_rows,
      latest_session: latest.id,
      latest_result: latest.Ket_qua.toUpperCase(),
      next_session: next
    },
    prediction: {
      session: next,
      result: prediction === "Tài" ? "TÀI" : prediction === "Xỉu" ? "XỈU" : null,
      side: prediction,
      confidence: Number(result.confidence || 0),
      confidence_unit: "original_algorithm_score_percent",
      level: result.label || "KHÔNG CHẮC",
      abstain,
      action: abstain ? "BỎ QUA" : "THAM KHẢO"
    },
    analysis: {
      top_pattern: detail.topPattern || null,
      patterns_detected: detail.totalPatterns || 0,
      factors: result.factors || [],
      votes: {
        tai: detail.taiVotes || 0, xiu: detail.xiuVotes || 0,
        tai_score: detail.taiScore || 0, xiu_score: detail.xiuScore || 0
      },
      bias: result.bias || null,
      distribution: result.distribution || null,
      dice_patterns: result.dicePatterns || null,
      sum_trend: result.sumTrend || null,
      ensemble: result.ensemble || null
    },
    controller: {
      mode: result.metaMode || "WARMUP",
      blocked_hours: (result.factors || []).includes("Khung giờ cấm")
    },
    learning: {
      total_predictions: ls.totalPredictions || 0,
      correct_predictions: ls.correctPredictions || 0,
      accuracy: ls.accuracy || "N/A",
      current_win_streak: ls.currentStreak || 0,
      best_win_streak: ls.bestStreak || 0,
      worst_win_streak: ls.worstStreak || 0,
      loss_streak: learningData[type].streakAnalysis.lossStreak || 0,
      regime_score: learningData[type].regimeScore || 0
    },
    source_meta: meta,
    message: abstain ? "Thuật toán gốc khuyến nghị bỏ qua phiên này." :
      `Dự đoán tham khảo phiên #${next}: ${prediction === "Tài" ? "TÀI" : "XỈU"}.`
  };
}
async function predict(type) {
  if (!["md5", "hu"].includes(type)) throw new Error("type chỉ nhận md5 hoặc hu.");
  const { rows, meta } = await getHistory();
  settle(rows);
  const target = rows[0].id + 1;
  // Gọi trực tiếp thuật toán gốc, không thay công thức dự đoán.
  const result = getPrediction(rows, type);
  if (result.prediction && !pending[String(target)]) {
    pending[String(target)] = {
      type, prediction: result.prediction,
      patterns: result.allPatterns || [], settled: false,
      created_at: new Date().toISOString()
    };
    saveState();
  }
  return responseShape(result, rows, meta, type);
}

app.get("/", (req,res) => res.json({
  name: "ORACLE-SERI ULTRA LC79", status: "online",
  endpoints: ["/health", "/predict", "/predict?type=hu", "/history?limit=30", "/stats"],
  default_type: DEFAULT_TYPE
}));
app.get("/health", (req,res) => res.json({ status: "online", engine: "ORACLE-SERI ULTRA LC79" }));
app.get("/predict", async (req,res) => {
  if (busy) return res.status(503).json({ success:false, error:"Đang xử lý, thử lại sau vài giây." });
  busy = true;
  try {
    const data = await predict(String(req.query.type || DEFAULT_TYPE).toLowerCase());
    res.set("Cache-Control", "no-store, no-cache, must-revalidate");
    res.json(data);
  } catch (e) {
    console.error(e);
    res.status(502).json({ success:false, engine:"ORACLE-SERI ULTRA", error:e.message });
  } finally { busy = false; }
});
app.get("/history", async (req,res) => {
  try {
    const { rows, meta } = await getHistory();
    const n = Math.max(1, Math.min(300, Number(req.query.limit || 30)));
    res.json({ success:true, meta, list:rows.slice(0,n).map(x => ({
      session:x.id, result:x.Ket_qua.toUpperCase(),
      dices:[x.Xuc_xac_1,x.Xuc_xac_2,x.Xuc_xac_3], point:x.Tong
    }))});
  } catch(e) { res.status(502).json({ success:false, error:e.message }); }
});
app.get("/stats", (req,res) => {
  const stats = {};
  for (const type of ["md5","hu"]) {
    const ld = learningData[type], n = ld.totalPredictions || 0;
    stats[type] = {
      total_predictions:n, correct_predictions:ld.correctPredictions || 0,
      accuracy_percent:n ? Number((ld.correctPredictions/n*100).toFixed(2)) : null,
      loss_streak:ld.streakAnalysis.lossStreak || 0,
      regime_score:ld.regimeScore || 0
    };
  }
  res.json({ success:true, learning:stats,
    pending_sessions:Object.keys(pending).filter(k => !pending[k].settled) });
});
loadState();
app.listen(PORT,"0.0.0.0",()=>console.log(`ORACLE-SERI ULTRA API listening on ${PORT}`));
