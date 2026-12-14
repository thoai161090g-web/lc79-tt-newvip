import os, math, json, sqlite3, logging, threading, time
from contextlib import contextmanager
from collections import Counter
from flask import Flask, jsonify, request, render_template_string
import requests

API_URL = os.getenv("LC79_HISTORY_URL", "https://api-lich-su-lc79.onrender.com/v1/txmd5/lite-sessions?limit=300")
API_LIMIT = int(os.getenv("API_LIMIT", "300"))
DB_PATH = os.getenv("ORACLE_DB", "oracle_ultra.sqlite3")
ALPHA, WINDOW = 0.2, 200
MODELS = ("freq", "mark1", "mark2", "streak", "gap")
POLL_SECONDS = int(os.getenv("POLL_SECONDS", "0"))
app = Flask(__name__)
logging.basicConfig(level=logging.INFO)
log = logging.getLogger("oracle-ultra")
_db_lock = threading.Lock()

DASHBOARD = r"""
<!doctype html><html lang="vi"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta http-equiv="refresh" content="30">
<title>ORACLE-ULTRA LC79</title>
<style>
:root{color-scheme:dark}*{box-sizing:border-box}body{margin:0;background:#07090e;color:#f4f6fb;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;padding:22px 15px 40px}
.wrap{max-width:760px;margin:auto}.top{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:18px}
.brand{font-weight:850;letter-spacing:.08em;font-size:14px;color:#9da9bd}.live{font-size:11px;color:#5ee0a0;border:1px solid #245d46;padding:6px 10px;border-radius:99px}
.card{background:linear-gradient(145deg,#171d29,#0d111a);border:1px solid #293345;border-radius:22px;padding:22px;margin:14px 0;box-shadow:0 16px 40px #0006}
.kicker{color:#93a2ba;font-size:12px;letter-spacing:.12em;font-weight:700}.session{font-size:clamp(27px,7vw,42px);font-weight:900;margin:9px 0 2px;font-variant-numeric:tabular-nums}
.result{font-size:clamp(38px,10vw,62px);font-weight:950;margin:0;letter-spacing:.04em}.T{color:#ff6868}.X{color:#58b6ff}
.pills{display:flex;flex-wrap:wrap;gap:8px;margin-top:17px}.pill{border:1px solid #344158;background:#111927;padding:8px 11px;border-radius:99px;color:#cbd5e1;font-size:12px}
.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.stat{background:#0c121d;border:1px solid #263246;border-radius:15px;padding:14px}.stat small{display:block;color:#8998ae;margin-bottom:7px}.stat b{font-size:19px}
.section{font-size:14px;font-weight:800;margin-bottom:13px}.bar{height:8px;background:#273244;border-radius:9px;overflow:hidden;margin-top:8px}.bar i{display:block;height:100%;background:linear-gradient(90deg,#398bff,#50d7b0)}
table{width:100%;border-collapse:collapse;font-size:13px}td{padding:10px 4px;border-bottom:1px solid #273244}td:last-child{text-align:right;font-variant-numeric:tabular-nums}
.warn{color:#ffd27a}.good{color:#5ee0a0}.bad{color:#ff7777}.muted{color:#8b98aa;font-size:12px;line-height:1.5}
button{border:0;border-radius:12px;padding:12px 16px;background:#e9eef8;color:#111827;font-weight:800;font-size:14px}
.actions{display:flex;gap:9px;align-items:center;flex-wrap:wrap;margin-top:16px}
@media(max-width:420px){body{padding:16px 12px}.card{padding:18px}.grid{gap:8px}.stat{padding:12px}.stat b{font-size:17px}}
</style></head><body><main class="wrap">
<div class="top"><div class="brand">ORACLE-ULTRA <span style="color:#56b6ff">/ LC79</span></div><div class="live">● LIVE DATA</div></div>
{% if error %}<div class="card"><h2>Không tải được dữ liệu</h2><p class="muted">{{error}}</p><div class="actions"><button onclick="location.reload()">Thử lại</button></div></div>
{% else %}
<section class="card">
<div class="kicker">DỰ ĐOÁN PHIÊN TIẾP THEO</div>
<div class="session">#{{p.session}}</div>
<p class="result {{p.side}}">{{p.result}}</p>
<div class="pills"><span class="pill">Confidence {{'%.2f'|format(p.confidence*100)}}%</span><span class="pill">{{p.confidence_level}}</span><span class="pill">{{c.mode}}</span>
<span class="pill {{'bad' if p.abstain else 'good'}}">{{'ABSTAIN · BỎ QUA' if p.abstain else 'THEO DÕI'}}</span></div>
</section>
<div class="grid">
<div class="stat"><small>Xác suất TÀI theo mô hình</small><b>{{'%.2f'|format(p.p_T*100)}}%</b><div class="bar"><i style="width:{{p.p_T*100}}%"></i></div></div>
<div class="stat"><small>Xác suất XỈU theo mô hình</small><b>{{'%.2f'|format(p.p_X*100)}}%</b><div class="bar"><i style="width:{{p.p_X*100}}%"></i></div></div>
<div class="stat"><small>Phiên mới nhất đã có</small><b>#{{h.latest_session}}</b></div>
<div class="stat"><small>Số phiên phân tích</small><b>{{h.count}}</b></div>
<div class="stat"><small>Win-rate cửa sổ</small><b>{{'%.2f'|format((c.winrate_window or 0)*100)}}%</b></div>
<div class="stat"><small>Chuỗi thua</small><b>{{c.loss_streak}}</b></div>
</div>
<section class="card"><div class="section">5 MÔ HÌNH DỰ BÁO</div><table>
{% for k,v in models.probabilities_T.items() %}<tr><td>{{ {'freq':'Frequency','mark1':'Markov 1','mark2':'Markov 2','streak':'Streak','gap':'Gap'}[k] }}</td><td>{{'%.2f'|format(v*100)}}% · trọng số {{'%.1f'|format(models.weights[k]*100)}}%</td></tr>{% endfor %}
</table></section>
<section class="card"><div class="section">BỘ ĐIỀU KHIỂN & PHÂN TÍCH</div>
<table><tr><td>Trạng thái dữ liệu</td><td>{{'Có cấu trúc' if bias.structured else 'Chưa thấy cấu trúc rõ'}}</td></tr>
<tr><td>Entropy</td><td>{{h.entropy}}</td></tr><tr><td>Z-score</td><td>{{bias.z}}</td></tr>
<tr><td>Markov p-value</td><td>{{bias.markov_p_value}}</td></tr><tr><td>Regime score</td><td>{{c.regime_score}}</td></tr>
<tr><td>Hệ số stake theo controller</td><td>{{c.stake_factor}}</td></tr></table>
<p class="warn" style="font-size:13px;line-height:1.5">{{deep.actions|join(' · ')}}</p>
</section>
<div class="actions"><button onclick="location.reload()">Làm mới ngay</button><span class="muted">Tự tải lại sau 30 giây</span></div>
{% endif %}
<p class="muted" style="margin:18px 4px">ORACLE-ULTRA chỉ phân tích thống kê lịch sử. Confidence không phải xác suất thắng đã được hiệu chuẩn; không có bảo đảm đạt win-rate 65%.</p>
{% if not error %}<p class="muted">Nguồn: {{source}} · Dữ liệu: {{meta.valid_rows}} phiên hợp lệ</p>{% endif %}
</main></body></html>
"""

@contextmanager
def db():
    con = sqlite3.connect(DB_PATH, timeout=20)
    con.row_factory = sqlite3.Row
    try: yield con
    finally: con.close()

def init_db():
    with _db_lock, db() as con:
        con.execute("""CREATE TABLE IF NOT EXISTS predictions (
        session_id INTEGER PRIMARY KEY,predicted TEXT NOT NULL,p_t REAL NOT NULL,confidence REAL NOT NULL,
        confidence_level TEXT NOT NULL,model_probs TEXT NOT NULL,weights TEXT NOT NULL,
        actual TEXT,settled INTEGER NOT NULL DEFAULT 0,correct INTEGER,created_at TEXT DEFAULT CURRENT_TIMESTAMP,settled_at TEXT)""")
        con.execute("CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY,value TEXT NOT NULL)")
        con.commit()

def set_meta(c,k,v):
    c.execute("INSERT INTO meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",(k,str(v)))
def get_meta(c,k,d="0"):
    r=c.execute("SELECT value FROM meta WHERE key=?",(k,)).fetchone()
    return r["value"] if r else d
def side(v):
    s=str(v or "").strip().upper()
    return "T" if s in ("T","TAI","BIG") else "X" if s in ("X","XIU","SMALL") else None
def parse(payload):
    if not isinstance(payload,dict) or not isinstance(payload.get("list"),list): raise ValueError("JSON API không có mảng list")
    out=[]; seen=set()
    for x in payload["list"]:
        try: sid=int(x.get("id"))
        except Exception: continue
        sv=side(x.get("resultTruyenThong"))
        if sv and sid not in seen:
            seen.add(sid); out.append({"id":sid,"side":sv,"result":"TÀI" if sv=="T" else "XỈU","dices":x.get("dices"),"point":x.get("point")})
    out.sort(key=lambda x:x["id"])
    if not out: raise ValueError("Không có phiên hợp lệ")
    return out,{"total_sessions":payload.get("total_sessions"),"typeStat":payload.get("typeStat",{}),"received_rows":len(payload["list"]),"valid_rows":len(out)}
def fetch():
    r=requests.get(API_URL,params={"limit":API_LIMIT},timeout=25);r.raise_for_status()
    return parse(r.json())
def ent(s):
    n=len(s)
    return -sum((v/n)*math.log2(v/n) for v in Counter(s).values() if v) if n else 0
def freq(s): return (s.count("T")+1)/(len(s)+2)
def m1(s):
    if not s:return .5
    a=s[-1];q=[s[i+1] for i in range(len(s)-1) if s[i]==a]
    return (q.count("T")+1)/(len(q)+2)
def m2(s):
    if len(s)<2:return .5
    pair=s[-2:];q=[s[i+2] for i in range(len(s)-2) if s[i:i+2]==pair]
    return (q.count("T")+1)/(len(q)+2)
def runs(s,side_):
    a=[];n=0
    for x in s:
        if x==side_:n+=1
        elif n:a.append(n);n=0
    if n:a.append(n)
    return a
def streak(s):
    if not s:return .5
    side_=s[-1];n=0
    for x in s[::-1]:
        if x!=side_:break
        n+=1
    old=runs(s,side_)[:-1]
    q=(sum(x>=n+1 for x in old)+1)/(len(old)+2)
    return 1-q if side_=="T" else q
def gap(s):
    if not s:return .5
    other="X" if s[-1]=="T" else "T"
    try:g=len(s)-1-max(i for i,x in enumerate(s) if x==other)
    except ValueError:g=len(s)
    pos=[i for i,x in enumerate(s) if x==other]
    gaps=[pos[i]-pos[i-1] for i in range(1,len(pos))]
    q=(sum(x>=g for x in gaps)+1)/(len(gaps)+2)
    return 1-q if other=="T" else q
def probs(s):return {"freq":freq(s),"mark1":m1(s),"mark2":m2(s),"streak":streak(s),"gap":gap(s)}
def bias(s):
    n=len(s);z=((s.count("T")/n)-.5)/math.sqrt(.25/n) if n else 0
    cells=[[0,0],[0,0]];ix={"T":0,"X":1}
    for a,b in zip(s[:-1],s[1:]):cells[ix[a]][ix[b]]+=1
    total=sum(map(sum,cells));chi=0
    if total:
        rt=list(map(sum,cells));ct=[cells[0][j]+cells[1][j] for j in range(2)]
        for i in range(2):
            for j in range(2):
                e=rt[i]*ct[j]/total
                if e:chi+=(cells[i][j]-e)**2/e
    pv=math.erfc(math.sqrt(max(0,chi)/2)) if total else 1
    return {"z":round(z,6),"chi2_markov":round(chi,6),"markov_p_value":round(pv,6),"structured":abs(z)>=1.96 or pv<.05,"transition_table":cells}
def state():
    with _db_lock,db() as c:
        e={m:float(get_meta(c,"ema_"+m,"0.25")) for m in MODELS}
        return e,int(get_meta(c,"loss_streak","0")),float(get_meta(c,"regime_score","0"))
def weights(e):
    q={m:1/(max(0,e[m])+.05) for m in MODELS};z=sum(q.values())
    return {m:q[m]/z for m in MODELS}
def conf(pr,p):
    a=list(pr.values());agree=1-(max(a)-min(a))
    c=max(0,min(1,abs(p-.5)*2*(.5+.5*agree)))
    return c,("KHÔNG CHẮC" if c<.1 else "YẾU" if c<.25 else "TRUNG BÌNH" if c<.5 else "MẠNH"),agree
def settle(rows):
    rm={r["id"]:r["side"] for r in rows}
    with _db_lock,db() as c:
        for p in c.execute("SELECT * FROM predictions WHERE settled=0").fetchall():
            actual=rm.get(p["session_id"])
            if not actual:continue
            pr=json.loads(p["model_probs"]);y=1 if actual=="T" else 0
            for m in MODELS:
                old=float(get_meta(c,"ema_"+m,"0.25"));err=(pr[m]-y)**2
                set_meta(c,"ema_"+m,.2*err+.8*old)
            ok=p["predicted"]==actual;ls=0 if ok else int(get_meta(c,"loss_streak","0"))+1
            rs=float(get_meta(c,"regime_score","0"))
            rs=max(0,rs-.02) if ok else min(1,rs+.2) if ls>=3 else rs
            set_meta(c,"loss_streak",ls);set_meta(c,"regime_score",rs)
            c.execute("UPDATE predictions SET actual=?,settled=1,correct=?,settled_at=CURRENT_TIMESTAMP WHERE session_id=?",(actual,int(ok),p["session_id"]))
        c.commit()
def metrics():
    with _db_lock,db() as c:
        a=c.execute("SELECT correct FROM predictions WHERE settled=1 ORDER BY session_id DESC LIMIT 200").fetchall()
        n=len(a);return (sum(x["correct"] for x in a)/n if n else None),n
def compute(rows,meta):
    s=[r["side"] for r in rows];e,ls,rs=state()
    if rs>.5:e["mark1"]=e["mark2"]=1
    pr=probs(s);w=weights(e);pt=sum(w[k]*pr[k] for k in MODELS);pred="T" if pt>=.5 else "X"
    cf,level,agree=conf(pr,pt);bi=bias(s);wr,wn=metrics()
    if len(s)<10:mode,stake="WARMUP",1
    elif wr is not None and wr>=.65:mode,stake="NORMAL",1
    elif wr is not None and wr>=.55:mode,stake="CAUTIOUS",.5
    else:mode,stake="DEFENSIVE",0
    if mode=="CAUTIOUS" and cf<.25:stake=0
    if mode=="DEFENSIVE" and cf>=.5 and bi["structured"]:stake=1
    actions=[]
    if not bi["structured"] and ent(s)>.95:actions.append("DỮ LIỆU NGẪU NHIÊN — ƯU TIÊN ABSTAIN")
    if rs>.5:actions.append("NGHI REGIME SHIFT — RESET/PENALIZE MARKOV")
    if ls>=3:actions.append("THUA LIÊN TIẾP — CHẾ ĐỘ THẬN TRỌNG")
    if not actions:actions=["THEO DÕI — KHÔNG CÓ CẢNH BÁO ĐẶC BIỆT"]
    target=rows[-1]["id"]+1
    with _db_lock,db() as c:
        c.execute("INSERT OR IGNORE INTO predictions(session_id,predicted,p_t,confidence,confidence_level,model_probs,weights) VALUES(?,?,?,?,?,?,?)",
                  (target,pred,pt,cf,level,json.dumps(pr),json.dumps(w)));c.commit()
    # JSON-compatible result
    return {"engine":"ORACLE-ULTRA","source":API_URL,"source_meta":meta,
      "history":{"count":len(s),"first_session":rows[0]["id"],"latest_session":rows[-1]["id"],"latest_result":rows[-1]["result"],
        "next_target_session":target,"frequency_T":s.count("T")/len(s),"entropy":ent(s),
        "current_streak":{"side":s[-1],"length":len(s)-next((i for i,x in enumerate(s[::-1]) if x!=s[-1]),len(s))}},
      "prediction":{"session":target,"side":pred,"result":"TÀI" if pred=="T" else "XỈU","p_T":pt,"p_X":1-pt,
        "confidence":cf,"confidence_level":level,"model_agreement":agree,"abstain":stake==0},
      "models":{"probabilities_T":pr,"weights":w,"ema_errors":e},"bias":bi,
      "controller":{"mode":mode,"stake_factor":stake,"winrate_window":wr,"settled_predictions_in_window":wn,"loss_streak":ls,"regime_score":rs},
      "deep_analyze":{"actions":actions,"structured":bi["structured"],"random_like":not bi["structured"] and ent(s)>.95,
        "regime_shift":rs>.5,"loss_streak_ge_3":ls>=3}}
def run():
    rows,meta=fetch();settle(rows);return compute(rows,meta)

@app.get("/")
def home():
    return render_template_string(DASHBOARD,error="Mở /predict để xem dự đoán trực quan.",result=None)
@app.get("/health")
def health():return jsonify({"status":"ok","engine":"ORACLE-ULTRA"})
@app.get("/history")
def history():
    try:
        rows,meta=fetch();n=max(1,min(int(request.args.get("limit",30)),300))
        return jsonify({"meta":meta,"list":rows[-n:][::-1]})
    except Exception as e:return jsonify({"error":str(e)}),502
@app.get("/predict")
def predict():
    # Safari/browser gets a visual dashboard; API clients can request ?format=json.
    if request.args.get("format")!="json" and "application/json" not in request.headers.get("Accept",""):
        try:
            d=run()
            return render_template_string(DASHBOARD,error=None,result=d,p=d["prediction"],h=d["history"],
                c=d["controller"],models=d["models"],bias=d["bias"],deep=d["deep_analyze"],
                source=d["source"],meta=d["source_meta"])
        except Exception as e:
            log.exception("dashboard prediction failed")
            return render_template_string(DASHBOARD,error=str(e),result=None),502
    try:return jsonify(run())
    except Exception as e:
        log.exception("prediction failed");return jsonify({"error":str(e)}),502
@app.get("/api/predict")
def api_predict():
    try:return jsonify(run())
    except Exception as e:return jsonify({"error":str(e)}),502
@app.get("/stats")
def stats():
    with _db_lock,db() as c:
        rows=c.execute("SELECT * FROM predictions ORDER BY session_id DESC LIMIT 200").fetchall()
        return jsonify({"stored_predictions":len(rows),"settled":sum(int(x["settled"]) for x in rows),
                        "pending":sum(not int(x["settled"]) for x in rows),"recent":[dict(x) for x in rows]})
def poller():
    while True:
        try:run()
        except Exception:log.exception("poller failed")
        time.sleep(max(5,POLL_SECONDS))
init_db()
if POLL_SECONDS>0:threading.Thread(target=poller,daemon=True).start()
if __name__=="__main__":app.run(host="0.0.0.0",port=int(os.getenv("PORT","10000")))
