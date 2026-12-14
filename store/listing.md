# Chrome Web Store listing — FAP GPA Calculator

## Store listing tab

**Name:** FAP GPA Calculator

**Summary (max 132 chars):**
Tính GPA, dự đoán điểm thi, so sánh lịch học và gửi đơn đổi lớp trên FAP của Đại học FPT.

**Category:** Education
**Language:** Vietnamese

**Description:**
```
FAP GPA Calculator tự động tính điểm trung bình tích lũy (GPA) trên trang Bảng điểm của FAP – Đại học FPT.

TÍNH NĂNG
• So sánh lớp còn chỗ, xem lịch tuần và phát hiện trùng giờ với lịch đã nhập
• Kiểm tra lại chỗ trống trước khi gửi đơn đổi lớp
• GPA tổng có trọng số theo tín chỉ: Σ(điểm × tín chỉ) / Σ tín chỉ
• GPA và số tín chỉ của từng kỳ, kèm danh sách môn và điểm được tính trong kỳ đó
• Tick / bỏ tick từng môn để chọn tính hoặc không tính vào GPA, lựa chọn được lưu lại
• Khung "Đã bỏ khỏi GPA" liệt kê các môn đang bị loại; bấm vào môn để tính lại, hoặc khôi phục mặc định chỉ với 1 click
• Mặc định loại các môn không tính GPA: Giáo dục quốc phòng, Vovinam, OTP, tiếng Anh dự bị (TRS/LUK), Nhạc cụ truyền thống, OJT
• Chỉ tính môn đã Đạt và có điểm; môn đang học được bỏ qua

CÁCH DÙNG
Mở FAP → Báo cáo học tập → Bảng điểm. Khung GPA hiện ở đầu trang.
Bấm Đổi lớp ở góc dưới bên phải FAP, chọn học kỳ và môn, xem lịch rồi xác nhận gửi đơn.

QUYỀN RIÊNG TƯ
GPA được tính trên trình duyệt. Extension tải thông tin lớp từ FAP và chỉ gửi đơn tới FAP khi bạn xác nhận.

Đây là extension không chính thức, không liên kết với Đại học FPT.
```

**Assets:**
- Icon 128×128: `../icons/icon128.png`
- Screenshot 1280×800: `screenshot-1280x800.png`
- Small promo tile 440×280: `promo-440x280.png`

## Privacy practices tab

**Single purpose:**
Hỗ trợ sinh viên quản lý kế hoạch học tập trên FAP qua dự đoán GPA và sắp xếp lịch học.

**Permission justification — storage:**
Lưu lựa chọn môn, điểm dự kiến, lịch cá nhân, lịch sử lớp và lý do đổi lớp.

**Content script scope (https://fap.fpt.edu.vn/*):**
Đọc bảng điểm và hiển thị nút Đổi lớp để truy cập biểu mẫu FAP từ các trang trong cổng sinh viên.

**Remote code:** No, I am not using remote code.

**Privacy policy URL:** đăng nội dung `privacy-policy.md` lên GitHub Gist / GitHub Pages rồi dán link.

## Distribution tab
- Visibility: Public (hoặc Unlisted nếu chỉ chia sẻ qua link)
- Regions: All regions
