import { useCallback, useEffect, useMemo, useState } from 'react';
import { AuthContext } from './AuthContext';
import * as authService from '../services/authService';
import { AUTH_SESSION_CHANGED_EVENT, readAuthSession } from '../services/authSession';
import * as avatarService from '../services/avatarService';

/**
 * Quản lý tài khoản cho toàn site:
 *   user                 null = chưa đăng nhập | { name, email, provider }
 *   authView             popup đang mở màn nào: null (đóng) | 'login' | 'register' | 'forgot'
 *   openAuth(view)       mở popup (mặc định màn đăng nhập)
 *   closeAuth()          đóng popup
 *   login / register (gửi OTP) / verifyRegistration (nhập OTP) / resendOtp / logout
 *   updateProfile({ displayName, email, phone, currentPassword }) / changePassword({ currentPassword, newPassword })
 *   avatarUrl            ảnh đại diện (null = hiện chữ cái đầu) | changeAvatar(file) | removeAvatar()
 *                        (tạm lưu trên trình duyệt — xem services/avatarService.js)
 */
export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => readAuthSession()?.user ?? null);
  const [isAuthLoading, setIsAuthLoading] = useState(() => Boolean(readAuthSession()));
  const [authView, setAuthView] = useState(null);
  const userKey = user ? (user.id ?? user.email ?? null) : null;
  const [avatar, setAvatar] = useState({ userKey: null, url: null });
  // Đổi tài khoản -> đọc ảnh đại diện của tài khoản đó
  const avatarUrl = useMemo(
    () => (avatar.userKey === userKey ? avatar.url : avatarService.readAvatar(userKey)),
    [avatar, userKey],
  );

  useEffect(() => {
    let active = true;

    authService
      .restoreSession()
      .then((restoredUser) => {
        if (active) setUser(restoredUser);
      })
      .catch((error) => {
        if (active && !['NETWORK_ERROR', 'BACKEND_UNREACHABLE'].includes(error.code)) setUser(null);
      })
      .finally(() => {
        if (active) setIsAuthLoading(false);
      });

    const handleSessionChange = () => {
      if (!readAuthSession()) setUser(null);
    };
    window.addEventListener(AUTH_SESSION_CHANGED_EVENT, handleSessionChange);

    return () => {
      active = false;
      window.removeEventListener(AUTH_SESSION_CHANGED_EVENT, handleSessionChange);
    };
  }, []);

  const openAuth = useCallback((view = 'login') => setAuthView(view), []);
  const closeAuth = useCallback(() => setAuthView(null), []);

  // remember = false -> phiên chỉ tồn tại trong tab hiện tại; đóng tab là đăng xuất.
  // identifier: email hoặc số điện thoại
  const login = useCallback(async ({ identifier, password, remember }) => {
    const loggedIn = await authService.login({ identifier, password, remember });
    setUser(loggedIn);
    return loggedIn;
  }, []);

  // Bước 1 chỉ gửi email. Không tạo user hoặc lưu thông tin đăng ký ở backend.
  const requestEmailVerification = useCallback(async (email) => {
    const challenge = await authService.requestRegistrationOtp(email);
    return { ...challenge, email, otpSentTo: email };
  }, []);

  // Bước 2 chỉ xác minh email, nhận proof ngắn hạn; đây chưa phải phiên đăng nhập.
  const verifyRegistration = useCallback((data) => authService.verifyRegistrationEmail(data), []);

  // Bước 3 mới gửi hồ sơ và tạo user. Email do backend lấy từ proof đã xác minh.
  const register = useCallback(async (data) => {
    const created = await authService.register(data);
    try {
      const loggedIn = await authService.login({ identifier: created.email, password: data.password, remember: true });
      setUser(loggedIn);
      return loggedIn;
    } catch {
      // Account creation succeeded even if automatic login fails. Do not submit registration twice.
      return { ...created, loginRequired: true };
    }
  }, []);

  const resendOtp = useCallback((email) => authService.requestRegistrationOtp(email), []);

  const logout = useCallback(async () => {
    try {
      await authService.logout();
    } finally {
      setUser(null);
    }
  }, []);

  // Sửa hồ sơ (PATCH /users/me) -> cập nhật luôn user đang hiển thị
  const updateProfile = useCallback(async (data) => {
    const updated = await authService.updateProfile(data);
    setUser(updated);
    return updated;
  }, []);

  // Đổi mật khẩu: Backend thu hồi MỌI phiên -> phải đăng nhập lại bằng mật khẩu mới
  const changePassword = useCallback(async (data) => {
    await authService.changePassword(data);
    setUser(null);
  }, []);

  const changeAvatar = useCallback(
    async (file) => {
      if (!userKey) return null;
      const url = await avatarService.saveAvatar(userKey, file);
      setAvatar({ userKey, url });
      return url;
    },
    [userKey],
  );

  const removeAvatar = useCallback(() => {
    if (!userKey) return;
    avatarService.removeAvatar(userKey);
    setAvatar({ userKey, url: null });
  }, [userKey]);

  const value = useMemo(
    () => ({
      user,
      avatarUrl,
      changeAvatar,
      removeAvatar,
      isAuthLoading,
      authView,
      openAuth,
      closeAuth,
      login,
      register,
      requestEmailVerification,
      verifyRegistration,
      resendOtp,
      logout,
      updateProfile,
      changePassword,
    }),
    [user, avatarUrl, changeAvatar, removeAvatar, isAuthLoading, authView, openAuth, closeAuth, login, register, requestEmailVerification, verifyRegistration, resendOtp, logout, updateProfile, changePassword],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
