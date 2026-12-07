# HAIC ENGINEERING CALCULATOR – Hướng dẫn cài đặt & sử dụng

Phiên bản 2.2.0 · React + TypeScript + Vite · PWA · IndexedDB (Dexie) · Firebase (Auth + Firestore, gói Spark miễn phí) · Triển khai GitHub Pages.

---

## 0. Tình trạng kiểm thử (đọc trước)

| Hạng mục | Trạng thái |
|---|---|
| 5 test case bắt buộc của Module B + các test bất biến, đối chiếu vét cạn, quy tắc cần chủ lực bắt buộc, SPT 12 m → 12,45 m (engine, chuyển đổi đơn vị) | **Đã chạy, 31/31 đạt** |
| Build production, kiểm tra kiểu TypeScript | **Đã chạy, đạt** |
| Chạy thử trên trình duyệt (chuyển đổi đơn vị, nút đảo chiều, tính khoan, sơ đồ, lưu cấu hình, tải lại trang) | **Đã chạy, không lỗi console** |
| Bộ test Firestore Security Rules (`tests/rules`) | **Đã viết nhưng CHƯA chạy** (môi trường phát triển không tải được emulator). Anh cần chạy `npm run test:rules` trên máy mình trước khi dùng dữ liệu thật – xem mục 6 |
| Đăng nhập, đồng bộ cloud, xung đột nhiều thiết bị, tổ chức/vai trò | **Chưa kiểm thử với Firebase thật** (cần dự án Firebase của anh). Làm theo danh sách kiểm tra ở mục 7 |
| Xuất PDF / ảnh PNG | Đã viết, chưa kiểm tra trực quan file xuất – hãy mở thử 1 file |
| Tính đúng theo hình học lắp ráp thực tế | **Phụ thuộc anh xác nhận** (mục 5) |

---

## 1. Yêu cầu

- Node.js 20 trở lên (khuyến nghị 22) – https://nodejs.org
- Git và tài khoản GitHub (gói Free)
- Tài khoản Google để tạo dự án Firebase **gói Spark (miễn phí)** – *không cần nhập thẻ thanh toán*
- (Chỉ để test rules) Java 11+

## 2. Chạy thử trên máy (không cần Firebase)

```bash
unzip haic-engineering-calculator.zip
cd haic-engineering-calculator
npm install --legacy-peer-deps
npm test            # chạy test engine
npm run dev         # mở http://localhost:5173
```

Khi chưa cấu hình Firebase, ứng dụng chạy **hoàn toàn ngoại tuyến** (dữ liệu lưu trong IndexedDB của trình duyệt). Dùng mục *Cài đặt chung → Tải file sao lưu* để sao lưu thường xuyên.

## 3. Tạo dự án Firebase (gói Spark)

> Hướng dẫn **đăng ký tài khoản và tạo dự án từng bước, có ảnh chụp thao tác nên làm theo**: xem file `DANG_KY_VA_TAO_DU_AN.md`.

1. https://console.firebase.google.com → **Add project** → tắt Google Analytics (không cần).
2. **Build → Authentication → Get started → Email/Password → Enable**.
3. **Build → Firestore Database → Create database** → chọn vị trí gần nhất (ví dụ `asia-southeast1`) → *Production mode*.
4. **Project settings (⚙) → Your apps → </> Web** → đặt tên, **không** bật Firebase Hosting → sao chép đoạn `firebaseConfig`.
5. Tab **Firestore → Rules**: dán toàn bộ nội dung file `firestore.rules` → **Publish**.
   (Hoặc dùng CLI: `npx firebase login`, `npx firebase use <project-id>`, `npx firebase deploy --only firestore`.)
6. **Firestore → Indexes**: nếu lần đầu đồng bộ trình duyệt báo lỗi "The query requires an index" kèm đường link, bấm vào link để tạo index (hoặc `npx firebase deploy --only firestore:indexes` với file `firestore.indexes.json`).
7. **Authentication → Settings → Authorized domains**: thêm `<tên-github>.github.io`.
8. **Usage and billing**: giữ ở gói **Spark**. Không bấm nâng cấp sang Blaze. Khi hết hạn mức, Firebase chặn truy cập thay vì tính tiền; ứng dụng vẫn tính toán và lưu cục bộ bình thường.

Tạo file `.env.local` (sao chép từ `.env.example`) và điền 6 giá trị cấu hình. **Không bao giờ** đưa file service-account hoặc khóa Admin SDK vào dự án; `.gitignore` đã chặn các mẫu tên phổ biến.

Chạy lại `npm run dev` để thử đăng nhập: *Cài đặt → Tài khoản & Đồng bộ → Tạo tài khoản*.

## 4. Đưa lên GitHub Pages

1. Tạo repository trên GitHub (ví dụ `haic-engineering-calculator`), rồi:
   ```bash
   git init && git add . && git commit -m "HAIC Engineering Calculator v2"
   git branch -M main
   git remote add origin https://github.com/<tên-github>/haic-engineering-calculator.git
   git push -u origin main
   ```
2. Repository → **Settings → Pages → Source: GitHub Actions**.
3. Repository → **Settings → Secrets and variables → Actions → New repository secret**, tạo 6 secret trùng tên với `.env.example` (`VITE_FIREBASE_API_KEY`, …). Đây là cấu hình web công khai, không phải khóa bí mật; dùng secret chỉ để không nằm trong mã nguồn.
4. Mỗi lần `push` vào `main`, workflow `.github/workflows/deploy.yml` sẽ: cài đặt → **chạy test (test lỗi thì không triển khai)** → build với đúng base path `/<tên-repo>/` → đăng lên Pages.
5. Địa chỉ ứng dụng: `https://<tên-github>.github.io/<tên-repo>/`. Trên Chrome/Edge bấm biểu tượng *Cài đặt ứng dụng* ở thanh địa chỉ để cài như phần mềm (PWA, chạy được khi mất mạng sau lần mở đầu tiên).

Ứng dụng dùng định tuyến theo `#` nên tải lại/ mở thẳng đường dẫn đều hoạt động trên Pages.

## 5. Quy tắc tính toán của Module B (theo spec mới nhất)

**Công thức:** mọi thiết bị đều nằm trong bộ cần xuống hố nên **chiều dài thiết bị luôn được tính** (Piston, Ống lấy mẫu, SPT, VST):

```
AssemblyLength = ToolLength + DrillingRodTotal + MainRodLength
ActualDepth    = AssemblyLength − FloorHeight
Hợp lệ khi:  ActualDepth ≥ TargetDepth   và đúng quy tắc cần chủ lực
```
- `TargetDepth`: độ sâu mũi thiết bị phải tới (Piston: độ sâu bắt đầu lấy mẫu, không cộng chiều dài mẫu; Ống lấy mẫu/VST: độ sâu nhập; SPT: độ sâu nhập + 0,45 m).
- `ToolLength`: Piston 1,3 · Ống lấy mẫu 2,3 hoặc 3,3 · SPT **0,8 (cố định)** · VST 1,8 – sửa trong *Cấu hình thiết bị*.
- Ví dụ 1 trong spec: 10,0 = 1,3 + 7,6 + 1,1 → hợp lệ. Ví dụ 2: 10,0 = 2,3 + 6,7 + 1,0 → hợp lệ.
- Các giá trị "E / tính vào độ sâu / đã xác nhận" của phiên bản trước **không còn dùng**; không còn cảnh báo "chưa xác nhận hình học".

**Cần chủ lực:** `MainRodLength` là phần cần chủ lực dùng trong hố, **≥ 1,0 m** (mặc định, sửa được) và **≤ 3,0 m**, chỉ một cần chủ lực. Không bao giờ sinh 0,1–0,9 m. Nếu phần cần bù nhỏ hơn 1,0 m thì thuật toán **đổi tổ hợp cần khoan** (thêm/đổi cần để phần bù ≥ 1,0 m), nếu không có tổ hợp nào thì loại phương án. Mặc định **luôn dùng cần chủ lực** (theo yêu cầu trước của anh); bỏ tick "Luôn dùng cần chủ lực" nếu cũng muốn cho phép trường hợp không dùng (M = 0).

**SPT:** nhập 12 m → độ sâu đáy sau khi đóng **12,45 m**; bộ cần = 12,45 − 0,8 = 11,65 m; kết quả ghi phần cần chủ lực dư phía trên miệng hố (3,0 − M).

**Kiểm tra cuối cùng:** trước khi hiển thị, mọi phương án được kiểm tra độc lập; phương án không đạt không hiện là hợp lệ, không đưa vào đề xuất. Mục **Nhật ký tính toán (debug)** trong kết quả in ra: Mode, TargetDepth, ToolName, ToolLength, FloorHeight, DrillingRodTotal, MainRodLength, AssemblyLength, ActualDepth, MinimumMainRodLength, IsValid cho từng phương án.

**Chiều cao sàn:** giữ như đặc tả ban đầu: bộ cần phải dài thêm đúng bằng chiều cao sàn (`AssemblyLength = TargetDepth + FloorHeight`), nên `ActualDepth = AssemblyLength − FloorHeight = TargetDepth`. Đang chờ anh xác nhận cách hiểu này (xem phần trả lời).

**Lưu ý với 5 test case cũ:** TEST 02 (M = 0,6 m) và TEST 04 (M = 0,8 m) trong đặc tả ban đầu **không còn hợp lệ** theo mức tối thiểu 1,0 m; bộ test vẫn kiểm cả hai trường hợp (không có mức tối thiểu → hợp lệ; quy tắc mới → không hợp lệ).

Thuật toán tìm cần là quy hoạch động chính xác: chỉ dùng cần đang bật, tôn trọng tồn kho, tính bằng số nguyên (0,1 mm). Xếp hạng theo thứ tự ưu tiên có thể đổi (mặc định: đoạn chủ lực nhỏ → ít đoạn cần → cần ưu tiên); tối đa 3 phương án khác nhau. Nếu không có tổ hợp hợp lệ, báo **CẤU HÌNH KHÔNG HỢP LỆ** kèm lý do và gợi ý.

## 6. Kiểm thử Security Rules (làm trước khi dùng dữ liệu thật)

```bash
npm install --legacy-peer-deps
npm run test:rules
```
Lệnh này tải emulator Firestore (cần mạng, Java) và chạy `tests/rules/firestore.rules.test.ts`, gồm các ca: người dùng A không đọc/ghi được dữ liệu cá nhân của B; thành viên chỉ truy cập công ty của mình; Viewer không ghi được; Admin công ty B không sửa được công ty A; không tự nâng quyền; không chiếm quyền sở hữu công ty có sẵn; snapshot bản ghi tính toán bất biến. Nếu có ca nào **không đạt**, đừng đưa vào dùng thật và gửi kết quả cho em để sửa rules.

> **Cập nhật rules:** mỗi khi file `firestore.rules` thay đổi (bản 2.2.2 sửa lỗi "Missing or insufficient permissions" khi đồng bộ), phải dán lại toàn bộ vào Firebase Console → Firestore → **Rules** → **Publish**, rồi bấm *Đồng bộ ngay* trong app.

## 7. Danh sách kiểm tra sau khi triển khai (10 bài nghiệm thu)

1. Hai tài khoản email khác nhau: A không thấy dữ liệu cá nhân của B.
2. Tạo công ty (Tài khoản & Đồng bộ → Tạo không gian công ty), thêm thành viên bằng *mã người dùng* của họ (họ lấy ở trang Tài khoản). Thành viên chỉ thấy công ty của mình.
3. Vai trò *Người xem*: thử lưu → nút bị khóa; thử ghi trực tiếp bị rules chặn.
4. Admin công ty khác không sửa được dữ liệu công ty này.
5. Tắt mạng (DevTools → Offline): vẫn tính, lưu dự án/cấu hình/bản ghi.
6. Bật mạng lại: trạng thái *Chờ đồng bộ → Đang đồng bộ → Đã đồng bộ*.
7. Mở cùng tài khoản trên 2 máy, sửa cùng một dự án khi cả hai chưa đồng bộ → trạng thái *Phát hiện xung đột*, bấm vào để chọn giữ bản nào.
8. Giả lập lỗi dịch vụ/hết hạn mức: dữ liệu cục bộ vẫn còn, hiển thị *Đồng bộ lỗi*.
9. *Cài đặt chung → Tải file sao lưu*, xóa dữ liệu trình duyệt, rồi *Khôi phục*.
10. Đăng nhập cùng tài khoản trên máy thứ hai → dữ liệu xuất hiện sau đồng bộ.

## 8. Hướng dẫn sử dụng

**Giao diện**: thanh bên trái là các module và quản lý dữ liệu. Thanh trên: chọn không gian (Cá nhân / công ty), trạng thái đồng bộ, đổi ngôn ngữ EN/VI, sáng/tối.

**A. Chuyển đổi đơn vị** – chọn nhóm, nhập giá trị, chọn đơn vị. Nút ⇄ đảo hai đơn vị và tính lại ngay, giữ nguyên giá trị. Có sao chép kết quả, xóa nhập, số thập phân tùy chọn, ký hiệu khoa học, hiển thị công thức/hệ số, lịch sử và yêu thích. Nhiệt độ dùng độ lệch (°C/°F/K), không nhân đơn giản.

**B. Chiều sâu khoan & thí nghiệm**
1. *Dự án*: tạo dự án (tên, địa điểm, số hiệu, ghi chú), chọn dự án đang làm. Có nhân bản/xóa/mở lại.
2. *Thiết bị*: tạo nhiều cấu hình (mỗi dự án có thể có nhiều), đặt mặc định, nhân bản. Sửa cần chủ lực, bảng cần khoan (thêm/sửa/xóa/bật tắt/ưu tiên/tồn kho), chiều dài ống lấy mẫu, độ xuyên SPT, sàn khoan, thứ tự ưu tiên, và **định nghĩa lắp ráp** từng thiết bị. Có xem trước sơ đồ.
3. *Tính toán*: chọn Piston / Ống lấy mẫu / SPT / VST, nhập độ sâu (Piston thêm chiều dài mẫu), chọn chế độ cần (chỉ 4,6 m / chỉ 3,0 m / hỗn hợp / thủ công). Chế độ thủ công cho nhập số lượng từng cỡ cần và tính lại đoạn chủ lực ngay. Chiều cao sàn lấy từ cấu hình hoặc ghi đè cho lần tính đó.
4. Kết quả gồm: tóm tắt đầu vào, chi tiết công thức, bảng cấu hình đề xuất + 2 phương án thay thế, kết quả cuối với trạng thái (Hợp lệ / Cảnh báo / Không hợp lệ), sơ đồ lắp ráp **đúng tỉ lệ** (kéo thanh thu phóng, có thang độ sâu, đường mục tiêu, mặt sàn), nút Lưu tính toán, Lưu thành mẫu, Nhân bản, Xuất PDF, Xuất ảnh, In.
5. Mỗi bản ghi lưu **ảnh chụp cấu hình** tại thời điểm tính; sửa cấu hình về sau không làm đổi bản ghi cũ. Vào *Lịch sử tính toán → Mở & tính lại* sẽ dùng đúng cấu hình đã chụp.

**Mẫu dữ liệu**: lưu từ trang tính; đổi tên, đặt mặc định, nhân bản, xóa tại *Mẫu dữ liệu đã lưu*. Lưu mẫu không ghi đè cấu hình mặc định.

**Sao lưu**: Cài đặt chung → tải/khôi phục JSON. Khôi phục chỉ gộp (bản mới hơn thắng), không xóa dữ liệu hiện có.

**Đăng xuất**: dữ liệu chưa đồng bộ vẫn ở lại trên máy và tách riêng theo tài khoản.

## 9. Thêm module mới (từ file Excel)

Mỗi module là một thư mục trong `src/modules/<tên>/` + một dòng trong `src/modules/registry.ts` (siêu dữ liệu, component). Engine tính đặt trong `src/engine/` (không phụ thuộc giao diện) kèm test tại `src/engine/__tests__/`. Mẫu nên theo module Unit Converter. Quy trình: gửi file Excel → phân tích ô nhập/công thức/làm tròn → bản đặc tả → hỏi các điểm chưa rõ → cài đặt → đối chiếu Excel → hoàn thiện. Bản dịch thêm vào `src/i18n/dict.ts` (EN và VI).

## 10. Giới hạn miễn phí & lưu ý

- Gói Spark có hạn mức đọc/ghi/lưu trữ mỗi ngày (xem trang giá chính thức của Firebase, có thể thay đổi). Ứng dụng giảm tiêu hao bằng cách: không dùng listener thời gian thực, chỉ kéo thay đổi mới (phân trang 100), chỉ đồng bộ khi có thay đổi, tự đồng bộ tối đa 1 lần/phút khi có dữ liệu chờ. Em **không** cam kết miễn phí không giới hạn.
- Không dùng Cloud Functions hay dịch vụ trả phí nào, nên mọi thao tác thêm thành viên làm bằng *mã người dùng* (không gửi email mời).
- Xóa dữ liệu là "xóa mềm" (đánh dấu) để các thiết bị khác nhận được thay đổi.
- Trình duyệt có thể tự dọn IndexedDB khi máy cạn bộ nhớ: hãy sao lưu JSON định kỳ.

## Phụ lục – Giao diện điện thoại (v2.3.0)
- Màn hình ≤ 1000 px: menu trái thành ngăn kéo trượt, mở bằng nút ☰ ở góc trên trái; chạm vùng tối hoặc phím Esc để đóng; chọn mục xong tự đóng.
- Thanh trên cùng gọn một hàng; form 1 cột; ô nhập 16 px (iPhone không tự phóng to); bảng và tab cuộn ngang được.
- Máy tính/tablet ngang giữ nguyên giao diện cũ.
- Để thấy thay đổi trên web đã đăng: đẩy bản mới lên GitHub, đợi Actions chạy xong, rồi tải lại (xoá cache PWA nếu cần).

## Phụ lục – Cập nhật v2.3.1
- Bỏ hai khung "Chi tiết tính toán" và "Nhật ký tính toán" khỏi màn hình Tính toán.
- Sơ đồ lắp ráp: các cần khoan luôn vẽ từ ngắn nhất (trên) đến dài nhất (dưới); thiết bị lấy mẫu nằm dưới cùng, cần chủ lực nằm trên cùng.
- Thiết bị → Ống lấy mẫu: thêm/sửa/xoá nhiều lựa chọn chiều dài (ví dụ 2.3; 3.3; 4.3), bấm Lưu cấu hình. Các lựa chọn hiện trong Tính toán khi chọn "Ống lấy mẫu".
- Sửa lỗi: trang Tính toán trước đây có thể không dùng cấu hình đã lưu (lần mở đầu), nay luôn dùng cấu hình mặc định/đã chọn.
