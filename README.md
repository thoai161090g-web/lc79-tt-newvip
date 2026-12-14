# ORACLE-ULTRA LC79 — FULL

## Đã đưa vào code các tầng trong công thức bạn cung cấp
- Tầng 0: đọc `list`, `id`, `resultTruyenThong`, `dices`, `point`; sắp xếp id tăng dần.
- Tầng 1: freq_T, entropy, Markov 1/2 Laplace, streak, run distribution, gap distribution.
- Tầng 2: z-score tần suất và kiểm định chi-square Markov (p-value df=1).
- Tầng 3: 5 mô hình dự báo T.
- Tầng 4: EMA alpha=0.2, Brier error từng mô hình, trọng số nghịch đảo `1/(e+0.05)`.
- Tầng 5: argmax, agree, confidence và bốn mức.
- Tầng 6: lưu EMA/loss streak/regime score trong SQLite; mỗi phiên được settle đúng một lần.
- Tầng 7: Deep Analyze trả đủ cảnh báo random-like, regime shift, loss streak.
- Tầng 8: cửa sổ 200 dự đoán đã settle; WARMUP/NORMAL/CAUTIOUS/DEFENSIVE và stake factor.

## Cách chạy
```bash
pip install -r requirements.txt
python app.py
```
Hoặc Render:
- Build: `pip install -r requirements.txt`
- Start: `gunicorn app:app`

## Endpoints
- `/health`
- `/predict`
- `/history?limit=30`
- `/stats`

## Tự động theo phiên mới
Mặc định `/predict` kiểm tra API, settle dự đoán phiên cũ và tạo dự đoán phiên kế tiếp khi endpoint được gọi.
Muốn chạy poll nền mỗi 15 giây, đặt biến môi trường `POLL_SECONDS=15`.
SQLite phải nằm trên ổ đĩa persistent nếu deploy Render; nếu dùng ephemeral disk thì database có thể mất khi deploy/restart. Trên Render, gắn Persistent Disk và đặt `ORACLE_DB` vào mount path, ví dụ `/var/data/oracle_ultra.sqlite3`.

## Hai công thức được triển khai nguyên văn
`p_streak`: nếu streak hiện tại là T thì `1 - P(run >= L+1 | T)`, nếu là X thì `P(run >= L+1 | X)`.
`p_gap`: xét phe kia; nếu phe kia là T thì `1 - P(gap >= gap_hiện_tại | T)`, nếu là X thì `P(gap >= gap_hiện_tại | X)`.

Các xác suất run/gap dùng Laplace smoothing khi cần để tránh chia 0. Những phần công thức gốc chưa định nghĩa cách đo EMA error được triển khai bằng Brier squared error trên xác suất của từng mô hình, cập nhật khi kết quả phiên thực tế xuất hiện. Chi-square Markov dùng bảng chuyển tiếp 2x2 và p-value xấp xỉ chi-square với 1 bậc tự do.

Lưu ý: `stake_factor` là đầu ra điều khiển theo quy tắc người dùng mô tả, không phải lời khuyên đặt cược. Thống kê lịch sử không thể bảo đảm dự đoán kết quả ngẫu nhiên hoặc win-rate 65%.
