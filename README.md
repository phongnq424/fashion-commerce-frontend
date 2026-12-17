# Giao diện Fashion Commerce

## Muốn thử vận chuyển ngay

Dừng backend Spring Boot đang giữ cổng 8080 và các terminal web/admin cũ bằng Ctrl+C. Sau đó mở PowerShell:

```powershell
cd D:\fashion-commerce\fashion-commerce-frontend
npm.cmd run demo
```

Lệnh này mở API giả ở 8080, web khách/shop ở http://localhost:5173 và admin ở http://localhost:5174. Nếu 8080 vẫn có Spring Boot thì script dùng backend đó, không có dữ liệu demo.

Tài khoản và mật khẩu demo: http://localhost:8080/api/v1/__mock/accounts. Tài khoản trong database Spring Boot không tự dùng được với API giả.

Làm theo [hướng dẫn từng bước bằng tiếng Việt](../fashion-commerce-backend/docs/SHIPPING_SANDBOX_README.md): khách đặt COD → shop chuẩn bị hàng và yêu cầu Mock → admin mô phỏng giao hàng → khách xác nhận nhận → tài chính đối soát → hệ thống quyết toán mô phỏng một lần. Không cộng số dư rút tiền.

## Chạy với backend Spring Boot

Sau khi cấu hình và cập nhật database theo phần B của hướng dẫn trên, mở hai terminal trong thư mục frontend:

```powershell
# Terminal web
npm.cmd run dev
```

```powershell
# Terminal admin
npm.cmd run dev:admin
```

Không chạy thêm API giả khi dùng Spring Boot. Dùng tài khoản có trong database của bạn.

## Kiểm tra code khi cần

Nếu chưa cài thư viện, dùng `npm.cmd install`. Kiểm thử bằng `npm.cmd test`; tạo bản build web/admin bằng `npm.cmd run build`; kiểm tra code bằng `npm.cmd run lint`. Các lệnh kiểm tra này không bắt buộc để xem demo nếu đã có thư viện.
