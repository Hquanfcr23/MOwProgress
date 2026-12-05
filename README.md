# Mow Progress

Dashboard học tập tĩnh để lên lịch theo từng kỹ năng và ghi XP sau khi hoàn thành nhiệm vụ.

## Chuỗi học và stamina

Mỗi kỹ năng cần 0,5 XP trong ngày để tăng chuỗi. Stamina dùng chung, tối đa 3 XP từ nhiệm vụ mỗi ngày. Một lần ghi điểm vượt phần stamina còn lại được tính 0 XP. Khi tổng nỗ lực đã nhập đạt 3 XP, chọn **Báo kiệt sức** để bắt buộc nghỉ toàn bộ kỹ năng vào ngày kế tiếp và giữ nguyên chuỗi.

Mỗi nhóm 7 ngày học đạt chuẩn có tổng từ 5 XP thưởng 1,5 XP và một khiên, giữ tối đa hai khiên. Mốc 14 ngày từ 11 XP thưởng 3,5 XP. Mốc 30 ngày từ 24 XP thưởng 8 XP, tự áp dụng ba ngày nghỉ đầu tháng kế tiếp cho kỹ năng đó và nhân đôi XP trong hai ngày đầu có học lại, trong giới hạn stamina còn lại. Ngày nghỉ và ngày dùng khiên giữ nguyên chuỗi. Ngày dùng khiên vẫn giữ XP đã kiếm. XP thưởng mốc không tiêu hao stamina.

Chuỗi bắt đầu tính từ ngày mở bản có tính năng này. Kết quả từ ngày trước đó được giữ như dữ liệu cũ. Kết quả mới được ghi từ ngày bắt đầu tính chuỗi đến hôm nay. Sửa hoặc xóa kết quả sẽ tính lại chuỗi, khiên và phần thưởng.

Trong **Thời khóa biểu**, chọn **Tháng** để xem mọi ngày của tháng và XP theo ngày. Chuyển phạm vi giữa kỹ năng đang chọn và tất cả kỹ năng, hoặc bấm vào ngày để xem nhiệm vụ.

Bấm **Sửa** cạnh tên kỹ năng để đổi tên, hoặc trên nhiệm vụ để cập nhật tên, ngày bắt đầu và lịch lặp. Kết quả và XP đã ghi vẫn nằm ở ngày cũ khi đổi lịch. Nút **Xóa** nằm cạnh **Sửa** và mở hộp xác nhận trước khi xóa dữ liệu cùng XP liên quan.

## Mở trên máy

Mở `index.html` trong trình duyệt. Toàn bộ giao diện dùng HTML, CSS và JavaScript, không có bước cài đặt hoặc build.

## Đăng lên GitHub Pages

1. Đưa `index.html`, `style.css`, `app.js` và `.nojekyll` vào thư mục gốc của repository GitHub, trên nhánh `main`.
2. Mở **Settings → Pages → Build and deployment**. Chọn **Deploy from a branch**, nhánh **main**, thư mục **/(root)** rồi bấm **Save**.
3. Khi GitHub triển khai xong, mở địa chỉ hiển thị trong **Settings → Pages**.

[Tài liệu cấu hình GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## Dữ liệu

Kỹ năng, lịch và XP được lưu bằng localStorage. Dữ liệu gắn với trình duyệt và địa chỉ trang, nên bản mở trực tiếp trên máy và bản GitHub Pages lưu riêng. Xóa dữ liệu trang trong trình duyệt sẽ xóa tiến độ.

Trong mục **Bản sao lưu**, bấm **Xuất JSON** để tải một bản sao kỹ năng, lịch, trạng thái nhiệm vụ và XP. Để khôi phục hoặc chuyển dữ liệu sang trình duyệt khác, bấm **Nhập JSON**, chọn tệp đã xuất rồi xác nhận **Thay thế dữ liệu**. Có thể xuất dữ liệu đang dùng ngay trong hộp thoại xác nhận.

Tệp JSON ghi phiên bản ứng dụng và thời điểm xuất. Phiên bản ứng dụng lấy từ tham số `v` của `app.js` trong `index.html`. Cập nhật tham số này khi phát hành bản mới. Trường `version` trong JSON là phiên bản định dạng tệp và chỉ đổi khi cấu trúc tệp thay đổi theo cách cần chuyển đổi dữ liệu.
