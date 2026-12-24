# Mái 3D Pro — App Tính Sắt, Hàn Nối & Xuất Bản Vẽ Thi Công

Bộ mã nguồn web app **tách module rõ ràng** (không cần Node.js hay build tool phức tạp), đẩy thẳng lên **GitHub** và bật **GitHub Pages** là cài dùng ngay như app trên **máy tính bảng** và **Android TV Box kết nối màn cảm ứng Xprinter XP-15T (15.6" Full HD 1920×1080)**.

## 1. Cấu trúc thư mục (rất dễ sửa bằng AI)
- `index.html`: Khung giao diện chính, tối ưu nút bấm cảm ứng to cho màn 15.6 inch.
- `css/styles.css`: Màu sắc, cỡ nút cảm ứng, bố cục in ấn PDF/A4.
- `js/config.js`: **Barem kg sắt hộp (Hòa Phát / Đông Á), giá mặc định, định mức ngói/tôn, mẫu nhà dựng sẵn.** (Chỉ cần sửa file này nếu muốn thêm cỡ sắt hoặc đổi giá mặc định).
- `js/geometry.js`: Sinh mô hình 3D, đánh mã thanh lắp ghép (`K1`, `SM`, `CP`, `M`), chọn hệ **3 lớp / 2 lớp / áp mái bê tông**, kiểu bụng kèo (**chữ W / chống đứng / rỗng**) và lệnh cán tôn từng tấm.
- `js/optimizer.js`: Thuật toán cắt cây 6m/12m với **3 chế độ hàn nối** + cảnh báo kỹ thuật.
- `js/viewer3d.js`: Dựng hình Three.js (chạm chọn khối, **chạm xóa/đổi cỡ từng thanh sắt**, soi cây cắt 3D, nút **Đồ họa: Mượt** tắt bóng đổ cho TV Box).
- `js/blueprints.js`: Xuất 3 file ảnh **bản vẽ thi công PNG** (`1_mat_bang_mai.png`, `2_vi_keo_mau.png`, `3_so_do_cat_*.png`).
- `js/app.js`: Kết nối sự kiện, kéo thả 2D, quy đổi độ dốc 2 chiều, so sánh 2 phương án, xuất CSV, lưu hồ sơ khách hàng.
- `manifest.json` & `sw.js`: Hỗ trợ cài thành app PWA toàn màn hình và chạy offline sau lần mở đầu.

## 2. Cách đưa lên GitHub & cài thành App
1. Giải nén file `mai-3d-pro-github.zip`.
2. Tạo một kho mới (Repository) trên **GitHub**, đặt tên ví dụ `mai-3d-pro`, chọn **Public**.
3. Tải toàn bộ file & thư mục (`index.html`, `css/`, `js/`, `manifest.json`, `sw.js`) lên kho đó.
4. Vào **Settings → Pages → Build and deployment**, chọn Branch `main`, folder `/ (root)` rồi bấm **Save**.
5. Đợi ~1 phút, GitHub cấp cho bạn đường link dạng `https://<ten-ban>.github.io/mai-3d-pro/`.
6. Mở link đó bằng **Chrome** trên máy tính bảng hoặc Android TV Box → bấm menu `⋮` → **Thêm vào màn hình chính / Cài đặt ứng dụng**.

## 3. Lưu ý khi dùng với màn cảm ứng Xprinter XP-15T
- Cắm đủ **2 dây** từ TV Box lên màn XP-15T: dây **HDMI** (hình ảnh Full HD 1920×1080) và dây **USB** (tín hiệu cảm ứng đa điểm).
- Nếu TV Box đời cũ xoay 3D hơi khựng, bấm nút **`Đồ họa: Đẹp`** trên thanh góc phải trên cùng để chuyển sang **`Đồ họa: Mượt`** (tắt bóng đổ, giảm tải GPU).
