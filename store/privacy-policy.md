# Chính sách quyền riêng tư — FAP GPA Calculator

_Cập nhật ngày 15/12/2026_

Extension hoạt động trên `https://fap.fpt.edu.vn/*` và tính GPA ngay trong trình duyệt.

- Chrome có thể đồng bộ danh sách môn bị loại và điểm dự kiến qua `chrome.storage.sync`.
- Lịch bạn nhập, lớp đã xem hoặc đã gửi đơn, lý do chuyển lớp và tùy chọn hiển thị được lưu trong `chrome.storage.local` theo hồ sơ Chrome. Người dùng chung hồ sơ có thể thấy các dữ liệu này.
- Khi mở bảng đổi lớp, extension dùng phiên đăng nhập FAP để tải biểu mẫu, học kỳ, môn, danh sách lớp và lịch các lớp bạn đã được xếp (trang Attendance). Lịch đã xếp được lưu tạm trong `chrome.storage.local`, gắn với mã sinh viên, và bị bỏ khi tài khoản khác đăng nhập. Nếu bật tự tải lại, danh sách được cập nhật định kỳ khi bảng đang mở.
- Khi bạn xác nhận gửi, extension kiểm tra chỗ trống rồi gửi biểu mẫu gồm mã sinh viên, học kỳ, môn, lớp và lý do đến FAP. Extension không gửi dữ liệu cho nhà phát triển hay dịch vụ phân tích.

Đây là extension không chính thức, không liên kết với Đại học FPT.

## Privacy Policy

The extension runs on FAP and computes GPA locally. Chrome may sync exclusions and predicted grades. Class history, schedule entries, transfer reasons and display preferences are stored in the local Chrome profile and visible to anyone sharing it. The panel uses your FAP session to load the form, course data and the schedule of the classes you are placed in (Attendance report, cached locally per student ID), with optional periodic refresh while open. After confirmation it checks availability and sends your student ID, term, subject, course and reason to FAP. No data goes to the developer or analytics services. This extension is unofficial and unaffiliated with FPT University.

Contact: tnh.t1k30.ht@gmail.com
