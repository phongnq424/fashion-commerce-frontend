import { useState } from 'react';
import { useAuth } from '../../hooks/useAuth';

/**
 * Ảnh đại diện của người đang đăng nhập; chưa có ảnh (hoặc ảnh lỗi) -> chữ cái đầu của tên.
 * Dùng chung ở Header (nút tài khoản), thanh bên trang tài khoản và trang Tổng quan.
 * - className: lớp của vòng tròn (mỗi nơi tự đặt kích thước / màu nền)
 */
function UserAvatar({ className = '' }) {
  const { user, avatarUrl } = useAuth();
  const [failedUrl, setFailedUrl] = useState(null);
  const initial = user?.name?.trim().charAt(0).toUpperCase() || '?';
  const showImage = avatarUrl && failedUrl !== avatarUrl;

  return (
    <span className={`user-avatar ${className}`} aria-hidden="true">
      {showImage ? <img src={avatarUrl} alt="" onError={() => setFailedUrl(avatarUrl)} /> : initial}
    </span>
  );
}

export default UserAvatar;
