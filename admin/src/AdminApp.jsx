import { useCallback, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import Notice from '@shared/components/common/Notice';
import DemoBar from '@shared/components/DemoBar/DemoBar';
import AdminLoginScreen from './screens/login/AdminLoginScreen';
import AdminLayout from './screens/components/AdminLayout';
import AdminDashboardScreen from './screens/dashboard/AdminDashboardScreen';
import SellerReviewListScreen from './screens/sellers/SellerReviewListScreen';
import SellerReviewDetailScreen from './screens/sellers/SellerReviewDetailScreen';
import ShopModerationScreen from './screens/shops/ShopModerationScreen';
import ProductCaseScreen from './screens/products/ProductCaseScreen';
import AdminOrderListScreen from './screens/orders/AdminOrderListScreen';
import AdminOrderDetailScreen from './screens/orders/AdminOrderDetailScreen';
import AdminReviewsScreen from './screens/reviews/AdminReviewsScreen';
import PayoutScreen from './screens/payouts/PayoutScreen';
import BankAccountScreen from './screens/bankAccounts/BankAccountScreen';
import UserListScreen from './screens/users/UserListScreen';
import RoleListScreen from './screens/roles/RoleListScreen';
import ShipmentListScreen from './screens/shipping/ShipmentListScreen';
import ShipmentDetailScreen from './screens/shipping/ShipmentDetailScreen';
import ShippingDisputeScreen from './screens/shipping/ShippingDisputeScreen';
import SettlementScreen from './screens/settlements/SettlementScreen';
import VietQrCasesScreen from './screens/payments/VietQrCasesScreen';

/**
 * BẢNG ĐỊNH TUYẾN TRANG QUẢN TRỊ (gốc "/" của app 5174)
 *   /login                 đăng nhập (chỉ vai trò PLATFORM_*)
 *   /                      tổng quan: việc đang chờ xử lý
 *   /seller-reviews(/:id)  duyệt hồ sơ mở shop       — GET/POST /admin/seller-onboardings/...
 *   /shops                 tạm khoá / mở lại / đóng shop, phí sàn — /admin/shops, /admin/finance/shops/{id}/settings
 *   /product-cases         sản phẩm bị báo cáo        — /admin/product-moderation/...
 *   /orders(/:id)          tra cứu đơn để hỗ trợ khách — GET /admin/orders
 *   /reviews               ẩn / khôi phục đánh giá    — /admin/reviews
 *   /payouts               duyệt rút tiền của shop     — /admin/finance/payouts
 *   /bank-accounts         xác minh tài khoản ngân hàng nhận tiền — /admin/finance/bank-accounts
 *   /shipping(/:id)        vận đơn: mô phỏng (MOCK/MANUAL), đồng bộ GHN Staging — /admin/shipping/shipments
 *   /shipping-disputes     báo cáo sai lệch vận chuyển của shop — /admin/shipping/disputes
 *   (không có trang COD)   vận chuyển chỉ là mô phỏng: hãng mô phỏng giao xong thì hệ thống tự ghi
 *                          "đã thu" + "đã đối soát" (backend V39), admin không có việc gì với COD.
 *                          Màn screens/cod/CodOperationsScreen.jsx (ghi nhận thu / đối soát tay cho hãng
 *                          thật MANUAL, API /admin/cod-collections vẫn còn) — gắn lại route khi nối hãng thật.
 *   /settlements           giải ngân hệ thống (1 lần / đơn) — /admin/settlements
 *   /users, /roles         tài khoản, vai trò & quyền — /admin/users, /admin/roles, /admin/permissions
 */
function AdminApp() {
  const [notice, setNotice] = useState(null);
  const notify = useCallback((type, message) => setNotice({ id: Date.now(), type, message }), []);
  const closeNotice = useCallback(() => setNotice(null), []);

  return (
    <>
      <Routes>
        <Route path="/login" element={<AdminLoginScreen />} />
        <Route path="/" element={<AdminLayout />}>
          <Route index element={<AdminDashboardScreen />} />
          <Route path="seller-reviews" element={<SellerReviewListScreen />} />
          <Route path="seller-reviews/:onboardingId" element={<SellerReviewDetailScreen onNotify={notify} />} />
          <Route path="shops" element={<ShopModerationScreen onNotify={notify} />} />
          <Route path="product-cases" element={<ProductCaseScreen onNotify={notify} />} />
          <Route path="orders" element={<AdminOrderListScreen />} />
          <Route path="orders/:orderId" element={<AdminOrderDetailScreen />} />
          <Route path="reviews" element={<AdminReviewsScreen onNotify={notify} />} />
          <Route path="payouts" element={<PayoutScreen onNotify={notify} />} />
          <Route path="bank-accounts" element={<BankAccountScreen onNotify={notify} />} />
          <Route path="shipping" element={<ShipmentListScreen />} />
          <Route path="shipping/:shipmentId" element={<ShipmentDetailScreen onNotify={notify} />} />
          <Route path="shipping-disputes" element={<ShippingDisputeScreen onNotify={notify} />} />
          <Route path="settlements" element={<SettlementScreen onNotify={notify} />} />
          <Route path="vietqr-cases" element={<VietQrCasesScreen onNotify={notify} />} />
          <Route path="users" element={<UserListScreen onNotify={notify} />} />
          <Route path="roles" element={<RoleListScreen onNotify={notify} />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
      {notice && <Notice key={notice.id} type={notice.type} message={notice.message} onClose={closeNotice} />}
      <DemoBar app="admin" />
    </>
  );
}

export default AdminApp;
