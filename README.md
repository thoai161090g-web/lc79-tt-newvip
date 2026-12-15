# ORACLE-SERI ULTRA LC79 API

`oracle.js` giữ nguyên nội dung mã thuật toán người dùng cung cấp; chỉ dòng tiêu đề văn bản đầu file được chuyển thành comment để Node.js nạp được. `server.js` chỉ kết nối API lịch sử, chuẩn hóa dữ liệu đầu vào theo đúng cấu trúc `id`, `Ket_qua`, `Xuc_xac_1/2/3`, `Tong` mà thuật toán gốc sử dụng, sau đó gọi `getPrediction()` và định dạng JSON.

## Render
- Runtime: Node
- Build command: `npm install`
- Start command: `npm start`
- Node: 18+

Environment:
- `LC79_HISTORY_URL=https://api-lich-su-lc79.onrender.com/v1/txmd5/lite-sessions`
- `DEFAULT_TYPE=md5` (hoặc `hu`)
- `API_LIMIT=300`
- `STATE_FILE=/var/data/oracle-state.json` (nên gắn Persistent Disk để lưu quá trình học)

## Endpoints
- `/predict` — JSON dự đoán phiên kế tiếp.
- `/predict?type=hu` — chạy nhánh Hũ của thuật toán gốc.
- `/history?limit=30` — lịch sử đã chuẩn hóa.
- `/stats` — thống kê học và phiên đang chờ kết quả.
- `/health` — kiểm tra trạng thái.

Lịch sử được sắp xếp mới nhất trước vì mã gốc đọc `data[0]` là phiên mới nhất. Khi phiên dự đoán xuất hiện trong dữ liệu lịch sử, server gọi `reportResult()` của thuật toán gốc để cập nhật học. Confidence giữ nguyên giá trị do thuật toán gốc trả về, không được xem là xác suất thắng đã hiệu chuẩn.
