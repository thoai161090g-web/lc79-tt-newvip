import os, math, json, sqlite3, logging, threading, time
from contextlib import contextmanager
from collections import Counter
from typing import Any, Optional
import requests
from flask import Flask, jsonify, request

API_URL = os.getenv("LC79_HISTORY_URL", "https://api-lich-su-lc79.onrender.com/v1/txmd5/lite-sessions?limit=300")
API_LIMIT = int(os.getenv("API_LIMIT", "300"))
DB_PATH = os.getenv("ORACLE_DB", "oracle_ultra.sqlite3")
ALPHA = 0.2
WINDOW = 200
MODELS = ("freq", "mark1", "mark2", "streak", "gap")
POLL_SECONDS = int(os.getenv("POLL_SECONDS", "0"))  # 0 disables background polling
app = Flask(__name__)
logging.basicConfig(level=logging.INFO)
log = logging.getLogger("oracle-ultra")
_db_lock = threading.Lock()


@contextmanager
def db():
    con = sqlite3.connect(DB_PATH, timeout=20)
    con.row_factory = sqlite3.Row
    try:
        yield con
    finally:
        con.close()


def init_db():
    with _db_lock, db() as con:
        con.execute("""CREATE TABLE IF NOT EXISTS predictions (
            session_id INTEGER PRIMARY KEY, predicted TEXT NOT NULL, p_t REAL NOT NULL,
            confidence REAL NOT NULL, confidence_level TEXT NOT NULL,
            model_probs TEXT NOT NULL, weights TEXT NOT NULL,
            actual TEXT, settled INTEGER NOT NULL DEFAULT 0,
            correct INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            settled_at TEXT
        )""")
        con.execute("""CREATE TABLE IF NOT EXISTS meta (
            key TEXT PRIMARY KEY, value TEXT NOT NULL
        )""")
        con.commit()


def set_meta(con, key, value):
    con.execute("INSERT INTO meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
                (key, str(value)))


def get_meta(con, key, default="0"):
    row = con.execute("SELECT value FROM meta WHERE key=?", (key,)).fetchone()
    return row["value"] if row else default


def side_value(v):
    s = str(v or "").strip().upper()
    if s in ("TAI", "T", "BIG"): return "T"
    if s in ("XIU", "X", "SMALL"): return "X"
    return None


def parse_payload(payload):
    if not isinstance(payload, dict) or not isinstance(payload.get("list"), list):
        raise ValueError("JSON API không có mảng 'list'.")
    rows, seen = [], set()
    for x in payload["list"]:
        if not isinstance(x, dict): continue
        try: sid = int(x.get("id"))
        except (TypeError, ValueError): continue
        side = side_value(x.get("resultTruyenThong"))
        if side is None or sid in seen: continue
        seen.add(sid)
        rows.append({"id": sid, "side": side, "result": "TÀI" if side == "T" else "XỈU",
                     "dices": x.get("dices"), "point": x.get("point")})
    rows.sort(key=lambda x: x["id"])  # chronological order, oldest -> newest
    if not rows: raise ValueError("Không có phiên hợp lệ trong API.")
    return rows, {"total_sessions": payload.get("total_sessions"),
                  "typeStat": payload.get("typeStat", {}),
                  "received_rows": len(payload["list"]), "valid_rows": len(rows)}


def fetch():
    r = requests.get(API_URL, params={"limit": API_LIMIT}, timeout=25)
    r.raise_for_status()
    return parse_payload(r.json())


def clamp(v, lo=0.0, hi=1.0): return max(lo, min(hi, float(v)))


def entropy(seq):
    if not seq: return 0.0
    n = len(seq)
    return -sum((c/n)*math.log2(c/n) for c in Counter(seq).values() if c)


def freq_p(seq):
    return (seq.count("T") + 1) / (len(seq) + 2)


def mark1_p(seq):
    if not seq: return 0.5
    a = seq[-1]
    nxt = [seq[i+1] for i in range(len(seq)-1) if seq[i] == a]
    return (nxt.count("T") + 1) / (len(nxt) + 2)


def mark2_p(seq):
    if len(seq) < 2: return 0.5
    pair = tuple(seq[-2:])
    nxt = [seq[i+2] for i in range(len(seq)-2) if tuple(seq[i:i+2]) == pair]
    return (nxt.count("T") + 1) / (len(nxt) + 2)


def all_runs(seq, side):
    out, n = [], 0
    for s in seq:
        if s == side: n += 1
        elif n: out.append(n); n = 0
    if n: out.append(n)  # final run is open; excluded where completed runs are required
    return out


def current_streak(seq):
    if not seq: return None, 0
    side, n = seq[-1], 0
    for s in reversed(seq):
        if s != side: break
        n += 1
    return side, n


def empirical_run_ge(seq, side, k):
    # Distribution of completed historical runs only; exclude the current open run.
    runs = all_runs(seq, side)[:-1]
    if not runs: return None
    return sum(r >= k for r in runs) / len(runs)


def streak_p(seq):
    # Apply the user's stated formula literally.
    side, length = current_streak(seq)
    if side is None: return 0.5
    q = empirical_run_ge(seq, side, length + 1)
    if q is None: q = 0.5
    return clamp(1.0 - q) if side == "T" else clamp(q)


def gaps_for(seq, side):
    pos = [i for i, s in enumerate(seq) if s == side]
    return [pos[i] - pos[i-1] for i in range(1, len(pos))]


def gap_ge_probability(seq, side, current_gap):
    gaps = gaps_for(seq, side)
    if not gaps: return 0.5
    # Laplace smoothing of empirical tail probability P(gap >= current gap | side).
    return (sum(g >= current_gap for g in gaps) + 1) / (len(gaps) + 2)


def current_gap(seq, side):
    try: return len(seq) - 1 - max(i for i, s in enumerate(seq) if s == side)
    except ValueError: return len(seq)


def gap_p(seq):
    if not seq: return 0.5
    current_side = seq[-1]
    other = "X" if current_side == "T" else "T"
    g = current_gap(seq, other)
    q = gap_ge_probability(seq, other, g)
    # Apply the user's stated formula literally, based on the opposite/current side.
    return clamp(1.0 - q) if other == "T" else clamp(q)


def model_probs(seq):
    return {"freq": freq_p(seq), "mark1": mark1_p(seq), "mark2": mark2_p(seq),
            "streak": streak_p(seq), "gap": gap_p(seq)}


def bias_test(seq):
    n = len(seq)
    z = ((seq.count("T")/n) - 0.5) / math.sqrt(0.25/n) if n else 0.0
    # Markov chi-square test: rows are previous T/X; columns are next T/X.
    cells = [[0, 0], [0, 0]]
    ix = {"T": 0, "X": 1}
    for a, b in zip(seq[:-1], seq[1:]): cells[ix[a]][ix[b]] += 1
    total = sum(map(sum, cells))
    chi2 = 0.0
    if total:
        rt = [sum(r) for r in cells]
        ct = [cells[0][j] + cells[1][j] for j in range(2)]
        for i in range(2):
            for j in range(2):
                exp = rt[i] * ct[j] / total
                if exp: chi2 += (cells[i][j] - exp)**2 / exp
    p = math.erfc(math.sqrt(max(0, chi2)/2)) if total else 1.0  # df=1
    return {"z": round(z, 6), "chi2_markov": round(chi2, 6),
            "markov_p_value": round(p, 6), "structured": abs(z) >= 1.96 or p < 0.05,
            "transition_table": cells}


def ema_state():
    with _db_lock, db() as con:
        vals = {}
        for m in MODELS:
            vals[m] = float(get_meta(con, "ema_" + m, "0.25"))
        loss = int(get_meta(con, "loss_streak", "0"))
        regime = float(get_meta(con, "regime_score", "0"))
        return vals, loss, regime


def weights_from_errors(errors):
    inv = {m: 1.0/(max(0.0, errors[m]) + 0.05) for m in MODELS}
    total = sum(inv.values())
    return {m: inv[m]/total for m in MODELS}


def confidence(probs, p_t):
    vals = list(probs.values())
    agree = 1.0 - (max(vals)-min(vals)) if vals else 0.0
    c = clamp(abs(p_t-0.5)*2*(0.5+0.5*agree))
    level = ("KHÔNG CHẮC" if c < .10 else "YẾU" if c < .25 else
             "TRUNG BÌNH" if c < .50 else "MẠNH")
    return c, level, agree


def settle_new_results(rows):
    # Settle stored forecasts exactly once when the matching real session appears.
    rowmap = {r["id"]: r["side"] for r in rows}
    with _db_lock, db() as con:
        pending = con.execute("SELECT * FROM predictions WHERE settled=0 ORDER BY session_id").fetchall()
        for pred in pending:
            actual = rowmap.get(pred["session_id"])
            if actual is None: continue
            probs = json.loads(pred["model_probs"])
            y = 1.0 if actual == "T" else 0.0
            for m in MODELS:
                err = (float(probs[m]) - y) ** 2  # Brier error of each probability model
                old = float(get_meta(con, "ema_" + m, "0.25"))
                new = ALPHA * err + (1-ALPHA) * old
                set_meta(con, "ema_" + m, new)
            correct = pred["predicted"] == actual
            loss = 0 if correct else int(get_meta(con, "loss_streak", "0")) + 1
            regime = float(get_meta(con, "regime_score", "0"))
            if loss >= 3: regime = min(1.0, regime + 0.2)
            if correct: regime = max(0.0, regime - 0.02)
            set_meta(con, "loss_streak", loss)
            set_meta(con, "regime_score", regime)
            con.execute("UPDATE predictions SET actual=?,settled=1,correct=?,settled_at=CURRENT_TIMESTAMP WHERE session_id=?",
                        (actual, int(correct), pred["session_id"]))
        con.commit()


def settled_metrics():
    with _db_lock, db() as con:
        rows = con.execute("SELECT correct FROM predictions WHERE settled=1 ORDER BY session_id DESC LIMIT ?",
                           (WINDOW,)).fetchall()
        n = len(rows)
        wr = sum(int(x["correct"]) for x in rows)/n if n else None
        total = con.execute("SELECT COUNT(*) n FROM predictions WHERE settled=1").fetchone()["n"]
        return wr, n, total


def make_prediction(rows, meta):
    seq = [r["side"] for r in rows]
    errors, loss_streak, regime = ema_state()
    if regime > 0.5:
        errors["mark1"] = 1.0
        errors["mark2"] = 1.0
    probs = model_probs(seq)
    weights = weights_from_errors(errors)
    p_t = clamp(sum(weights[m]*probs[m] for m in MODELS))
    pred = "T" if p_t >= 0.5 else "X"
    conf, level, agree = confidence(probs, p_t)
    bias = bias_test(seq)
    wr, wr_n, settled_n = settled_metrics()

    # Meta-controller thresholds exactly as specified by the user.
    if len(seq) < 10:
        mode, stake = "WARMUP", 1.0
    elif wr is not None and wr >= 0.65:
        mode, stake = "NORMAL", 1.0
    elif wr is not None and wr >= 0.55:
        mode, stake = "CAUTIOUS", 0.5
        if conf < 0.25: stake = 0.0
    else:
        mode, stake = "DEFENSIVE", 0.0
        if conf >= 0.50 and bias["structured"]: stake = 1.0

    actions = []
    if not bias["structured"] and entropy(seq) > 0.95:
        actions.append("DỮ LIỆU NGẪU NHIÊN — ƯU TIÊN ABSTAIN")
    if regime > 0.5: actions.append("NGHI REGIME SHIFT — RESET/PENALIZE MARKOV")
    if loss_streak >= 3: actions.append("THUA LIÊN TIẾP — CHẾ ĐỘ THẬN TRỌNG")
    if not actions: actions.append("THEO DÕI — KHÔNG CÓ CẢNH BÁO ĐẶC BIỆT")

    next_id = rows[-1]["id"] + 1
    # Persist forecast once; never duplicate a session prediction.
    with _db_lock, db() as con:
        con.execute("""INSERT OR IGNORE INTO predictions
            (session_id,predicted,p_t,confidence,confidence_level,model_probs,weights)
            VALUES(?,?,?,?,?,?,?)""",
            (next_id, pred, p_t, conf, level, json.dumps(probs), json.dumps(weights)))
        con.commit()
        saved = con.execute("SELECT * FROM predictions WHERE session_id=?", (next_id,)).fetchone()

    return {
        "engine": "ORACLE-ULTRA",
        "source": API_URL,
        "source_meta": meta,
        "history": {"count": len(rows), "first_session": rows[0]["id"],
                    "latest_session": rows[-1]["id"], "latest_result": rows[-1]["result"],
                    "next_target_session": next_id, "frequency_T": round(seq.count("T")/len(seq), 6),
                    "entropy": round(entropy(seq), 6),
                    "current_streak": {"side": current_streak(seq)[0], "length": current_streak(seq)[1]},
                    "current_gap_T": current_gap(seq, "T"), "current_gap_X": current_gap(seq, "X")},
        "prediction": {"session": next_id, "side": pred, "result": "TÀI" if pred=="T" else "XỈU",
                       "p_T": round(p_t, 6), "p_X": round(1-p_t, 6),
                       "confidence": round(conf, 6), "confidence_level": level,
                       "model_agreement": round(agree, 6), "abstain": stake == 0,
                       "already_saved": True},
        "models": {"probabilities_T": {k: round(v, 6) for k,v in probs.items()},
                   "weights": {k: round(v, 6) for k,v in weights.items()},
                   "ema_errors": {k: round(v, 6) for k,v in errors.items()}},
        "bias": bias,
        "controller": {"mode": mode, "stake_factor": stake, "winrate_window": round(wr,6) if wr is not None else None,
                       "settled_predictions_in_window": wr_n, "settled_predictions_total": settled_n,
                       "loss_streak": loss_streak, "regime_score": round(regime,6)},
        "deep_analyze": {"actions": actions, "structured": bias["structured"],
                         "random_like": not bias["structured"] and entropy(seq) > .95,
                         "regime_shift": regime > .5, "loss_streak_ge_3": loss_streak >= 3},
        "disclaimer": "Đây là phân tích thống kê, không bảo đảm dự đoán đúng hoặc đạt win-rate 65%. Không dùng stake_factor như khuyến nghị cược."
    }


def run_once():
    rows, meta = fetch()
    settle_new_results(rows)
    return make_prediction(rows, meta)


@app.get("/")
def home():
    return jsonify({"name":"ORACLE-ULTRA LC79","status":"online",
                    "endpoints":["/health","/predict","/history?limit=30","/stats"]})


@app.get("/health")
def health():
    return jsonify({"status":"ok","engine":"ORACLE-ULTRA"})


@app.get("/history")
def history():
    try:
        rows, meta = fetch()
        limit = max(1, min(int(request.args.get("limit",30)),300))
        return jsonify({"meta":meta,"list":rows[-limit:][::-1]})
    except Exception as e:
        log.exception("history error")
        return jsonify({"error":str(e)}),502


@app.get("/predict")
def predict():
    try: return jsonify(run_once())
    except Exception as e:
        log.exception("predict error")
        return jsonify({"error":str(e)}),502


@app.get("/stats")
def stats():
    with _db_lock, db() as con:
        rows = con.execute("SELECT * FROM predictions ORDER BY session_id DESC LIMIT 200").fetchall()
        return jsonify({"stored_predictions":len(rows),
                        "settled":sum(int(x["settled"]) for x in rows),
                        "pending":sum(not int(x["settled"]) for x in rows),
                        "recent": [dict(x) for x in rows]})


def poll_loop():
    while True:
        try:
            run_once()
        except Exception:
            log.exception("background poll failed")
        time.sleep(max(5, POLL_SECONDS))


init_db()
if POLL_SECONDS > 0:
    threading.Thread(target=poll_loop, daemon=True, name="oracle-poller").start()

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.getenv("PORT","10000")))
