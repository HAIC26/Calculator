# Hướng dẫn đăng ký tài khoản và tạo dự án

Có **hai việc khác nhau**, làm theo thứ tự:

| Phần | Làm gì | Khi nào cần |
|---|---|---|
| **A** | Tạo hệ thống đăng nhập/đồng bộ (dự án **Firebase**) | Làm **một lần** bởi người quản trị, chỉ khi muốn đăng nhập và đồng bộ nhiều máy |
| **B** | Đăng ký **tài khoản** trong ứng dụng | Mỗi người dùng làm một lần (cần phần A) |
| **C** | Tạo **dự án khảo sát** trong Module B | Luôn dùng, **không cần đăng ký**, chạy được ngoại tuyến |

> Nếu chỉ dùng trên một máy: bỏ qua A và B, làm thẳng phần **C**. Dữ liệu lưu ngay trên trình duyệt, nhớ sao lưu (Cài đặt chung → Tải file sao lưu).

---

## A. Tạo dự án Firebase (làm một lần, miễn phí – gói Spark)

1. Vào https://console.firebase.google.com, đăng nhập bằng tài khoản Google.
2. Bấm **Create a project** (hoặc *Add project*) → đặt tên, ví dụ `haic-calculator` → **Continue**. Tắt *Google Analytics* → **Create project** → **Continue**.
3. **Bật đăng nhập bằng email:** menu trái **Build → Authentication → Get started** → tab **Sign-in method** → **Email/Password** → bật **Enable** → **Save**. *(Quên bước này sẽ báo lỗi `auth/operation-not-allowed` khi đăng ký.)*
4. **Tạo cơ sở dữ liệu:** **Build → Firestore Database → Create database** → chọn vị trí `asia-southeast1` (Singapore) hoặc gần nhất → chọn **Production mode** → **Create**.
5. **Nạp luật bảo mật (bắt buộc):** trong Firestore, tab **Rules** → xóa nội dung cũ → dán **toàn bộ** file `firestore.rules` trong gói → **Publish**.
6. **Lấy cấu hình web:** biểu tượng bánh răng ⚙ → **Project settings** → cuộn xuống **Your apps** → biểu tượng **`</>` (Web)** → đặt tên app → **Register app** (không chọn Hosting). Sao chép khối `firebaseConfig`.
7. **Điền vào ứng dụng:** tạo file `.env.local` (copy từ `.env.example`):
   ```
   VITE_FIREBASE_API_KEY=...        (apiKey)
   VITE_FIREBASE_AUTH_DOMAIN=...    (authDomain)
   VITE_FIREBASE_PROJECT_ID=...     (projectId)
   VITE_FIREBASE_STORAGE_BUCKET=... (storageBucket)
   VITE_FIREBASE_MESSAGING_SENDER_ID=... (messagingSenderId)
   VITE_FIREBASE_APP_ID=...         (appId)
   ```
   Chạy lại `npm run dev`. Nếu dùng GitHub Pages: tạo 6 *Repository secret* trùng tên các biến trên (Settings → Secrets and variables → Actions), rồi push để triển khai lại.
8. **Cho phép tên miền:** Authentication → **Settings → Authorized domains → Add domain** → thêm `<tên-github>.github.io` (khi chạy trên máy, `localhost` đã có sẵn).
9. Giữ nguyên gói **Spark**, **không** bấm nâng cấp Blaze.

> Dấu hiệu làm đúng: vào **Cài đặt → Tài khoản & Đồng bộ** thấy ô *Email / Mật khẩu* (nếu thấy dòng "Bản build này chưa cấu hình Firebase" nghĩa là chưa điền `.env.local` hoặc chưa build lại).

## B. Đăng ký tài khoản trong ứng dụng

1. Mở ứng dụng → thanh bên trái **CÀI ĐẶT → Tài khoản & Đồng bộ**.
2. Nhập **Email** và **Mật khẩu** (ít nhất 6 ký tự) → bấm **Tạo tài khoản**. Lần sau dùng **Đăng nhập**.
3. Đăng ký xong ứng dụng tự đăng nhập; góc trên phải hiện trạng thái đồng bộ (*Đã đồng bộ*).
4. Nếu trước đó đã làm việc ngoại tuyến: bấm **Nhập dữ liệu từ hồ sơ cục bộ (ngoại tuyến)** để đưa dữ liệu cũ vào tài khoản, rồi **Đồng bộ ngay**.
5. Mã người dùng của anh hiện ở dòng *Mã người dùng của bạn*. Gửi mã này cho quản trị công ty nếu cần được thêm vào không gian công ty.

**Lỗi thường gặp**

| Thông báo | Cách xử lý |
|---|---|
| `auth/operation-not-allowed` | Chưa bật Email/Password (bước A3) |
| `auth/weak-password` | Mật khẩu dưới 6 ký tự |
| `auth/email-already-in-use` | Email đã đăng ký → bấm *Đăng nhập* |
| `auth/invalid-credential` | Sai email hoặc mật khẩu |
| `auth/unauthorized-domain` | Chưa thêm tên miền ở bước A8 |
| `Missing or insufficient permissions` | Chưa Publish `firestore.rules` (bước A5) |
| `The query requires an index` | Bấm đường link trong thông báo để tạo index, đợi 1–2 phút, đồng bộ lại |

## C. Tạo dự án khảo sát trong Module B (không cần đăng ký)

1. Thanh trái **MODULE TÍNH TOÁN → B. Chiều sâu khoan & thí nghiệm hiện trường** (hoặc **QUẢN LÝ DỮ LIỆU → Quản lý dự án**).
2. Chọn tab **Dự án** → bấm **+ Tạo mới**.
3. Điền **Tên dự án** (bắt buộc), **Địa điểm**, **Số hiệu dự án**, **Ghi chú**. Mục **Cấu hình mặc định** có thể để trống, chọn sau.
4. Bấm **Lưu**. Dự án xuất hiện trong danh sách.
5. Bấm **Mở** ở dòng dự án để đặt làm *dự án đang làm* (hiện nhãn "Dự án đang làm", và ô **Dự án** phía trên được chọn sẵn). Có thể **Sửa**, **Nhân bản**, **Xóa**.
6. Tạo cấu hình thiết bị riêng cho dự án: tab **Thiết bị** → **+** → đặt tên → ô *Thuộc dự án* chọn dự án → chỉnh cần chủ lực/cần khoan/lắp ráp → **Lưu**. Một dự án có thể có nhiều cấu hình; **Đặt làm mặc định** để dùng tự động.
7. Tab **Tính toán**: chọn loại (Piston / Ống lấy mẫu / SPT / VST), cấu hình, nhập độ sâu → xem kết quả và sơ đồ → **Lưu tính toán**. Bản ghi gắn với dự án và lưu kèm bản chụp cấu hình lúc tính.
8. Mở lại dự án sau này: chọn dự án ở ô **Dự án** hoặc *Lịch sử tính toán → Mở & tính lại*; mọi thông số được khôi phục.

## D. (Tùy chọn) Dự án dùng chung của công ty

1. **Tài khoản & Đồng bộ → Không gian làm việc công ty** → nhập tên → **Tạo không gian công ty**. Người tạo là *Chủ công ty*.
2. Bấm **Thành viên** → nhập **mã người dùng** của đồng nghiệp (họ lấy ở trang Tài khoản của họ) → chọn vai trò (Admin / Quản lý / Thành viên / Người xem) → **Thêm**.
3. Thanh trên cùng chọn **không gian** từ danh sách *Cá nhân / tên công ty*; dự án tạo khi đang ở không gian công ty sẽ chia sẻ cho các thành viên theo vai trò. Người xem chỉ đọc.

---

## E. Chỉ mục Firestore (Indexes) cần tạo

Firestore yêu cầu **chỉ mục** cho truy vấn đồng bộ. Thiếu thì app báo "The query requires an index" kèm link: bấm **Mở liên kết → Create index**, đợi trạng thái **Enabled** rồi bấm **Đồng bộ ngay**.

Tạo thủ công tại Firestore → **Indexes → Add index** (Query scope: *Collection*, mọi field *Ascending*):

| Dùng cho | Collection ID (làm lần lượt 4 cái) | Fields theo thứ tự |
|---|---|---|
| Dữ liệu **cá nhân** | `projects`, `equipmentConfigurations`, `calculationTemplates`, `calculationRecords` | `orgId`, `ownerId`, `updatedAtMs` |
| Dữ liệu **công ty** | cùng 4 collection | `orgId`, `updatedAtMs` |

Hoặc tạo cả 8 chỉ mục một lần: `npx firebase deploy --only firestore:indexes` (dùng file `firestore.indexes.json`).
