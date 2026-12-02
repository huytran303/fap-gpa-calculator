# Chrome Web Store listing — FAP GPA Calculator

## Store listing tab

**Name:** FAP GPA Calculator

**Summary (max 132 chars):**
Tính GPA theo tín chỉ ngay trên trang Bảng điểm FAP (FPTU). Chọn môn không tính GPA, xem GPA từng kỳ.

**Category:** Education
**Language:** Vietnamese

**Description:**
```
FAP GPA Calculator tự động tính điểm trung bình tích lũy (GPA) trên trang Bảng điểm của FAP – Đại học FPT.

TÍNH NĂNG
• GPA tổng có trọng số theo tín chỉ: Σ(điểm × tín chỉ) / Σ tín chỉ
• GPA và số tín chỉ của từng kỳ, kèm danh sách môn và điểm được tính trong kỳ đó
• Tick / bỏ tick từng môn để chọn tính hoặc không tính vào GPA, lựa chọn được lưu lại
• Khung "Đã bỏ khỏi GPA" liệt kê các môn đang bị loại; bấm vào môn để tính lại, hoặc khôi phục mặc định chỉ với 1 click
• Mặc định loại các môn không tính GPA: Giáo dục quốc phòng, Vovinam, OTP, tiếng Anh dự bị (TRS/LUK), Nhạc cụ truyền thống, OJT
• Chỉ tính môn đã Đạt và có điểm; môn đang học được bỏ qua

CÁCH DÙNG
Mở FAP → Báo cáo học tập → Bảng điểm. Khung GPA hiện ở đầu trang.

QUYỀN RIÊNG TƯ
Extension chỉ chạy trên trang Bảng điểm FAP, tính toán ngay trong trình duyệt. Không thu thập, không gửi dữ liệu đi bất kỳ đâu.

Đây là extension không chính thức, không liên kết với Đại học FPT.
```

**Assets:**
- Icon 128×128: `../icons/icon128.png`
- Screenshot 1280×800: `screenshot-1280x800.png`
- Small promo tile 440×280: `promo-440x280.png`

## Privacy practices tab

**Single purpose:**
Tính GPA theo tín chỉ trên trang Bảng điểm FAP của Đại học FPT và cho phép người dùng chọn môn không tính vào GPA.

**Permission justification — storage:**
Lưu danh sách mã môn mà người dùng chọn không tính vào GPA, để giữ lựa chọn khi tải lại trang.

**Host permission justification (https://fap.fpt.edu.vn/Report/Transcript*):**
Content script chỉ chạy trên trang Bảng điểm FAP để đọc bảng điểm hiển thị trên trang và chèn khung kết quả GPA. Không đọc trang nào khác.

**Remote code:** No, I am not using remote code.

**Data usage:** Không tick mục nào (không thu thập dữ liệu). Tick đủ 3 ô cam kết:
- I do not sell or transfer user data to third parties, outside of the approved use cases
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose
- I do not use or transfer user data to determine creditworthiness or for lending purposes

**Privacy policy URL:** đăng nội dung `privacy-policy.md` lên GitHub Gist / GitHub Pages rồi dán link.

## Distribution tab
- Visibility: Public (hoặc Unlisted nếu chỉ chia sẻ qua link)
- Regions: All regions
