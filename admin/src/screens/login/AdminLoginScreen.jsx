import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import Button from '@shared/components/common/Button';
import Icon from '@shared/components/common/Icon';
import Input from '@shared/components/common/Input';
import Logo from '@shared/components/layout/Logo';
import { useAuth } from '@shared/hooks/useAuth';
import { useLanguage } from '@shared/hooks/useLanguage';
import { isPlatformStaff } from '../../services/platformService';
import '../AdminScreens.css';

// 3 việc chính của quản trị sàn, hiển thị ở cột trái kèm icon
const FEATURES = [
  { key: 'sellers', icon: 'store' },
  { key: 'moderation', icon: 'shield' },
  { key: 'payouts', icon: 'wallet' },
];


/**
 * /login — Đăng nhập TRANG QUẢN TRỊ SÀN (app riêng, http://localhost:5174). CHỈ vai trò PLATFORM_*.
 * Gọi cùng POST /auth/login của Backend; sau khi đăng nhập kiểm tra roles trong GET /users/me.
 * - Tài khoản không có vai trò quản trị -> đăng xuất ngay và báo "không có quyền".
 * - Phiên lưu ở sessionStorage của cổng 5174: đóng tab là đăng xuất, không dùng chung với web mua sắm.
 */
function AdminLoginScreen() {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();
  const { user, login, logout, isAuthLoading } = useAuth();
  const [form, setForm] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);

  const target = location.state?.from && location.state.from !== '/login' ? location.state.from : '/';
  if (!isAuthLoading && isPlatformStaff(user)) return <Navigate to={target} replace />;

  const submit = async (event) => {
    event.preventDefault();
    const next = {};
    if (!form.email.trim()) next.email = t('admin.login.errors.email');
    if (!form.password) next.password = t('admin.login.errors.password');
    setErrors(next);
    setFormError('');
    if (Object.keys(next).length) return;
    setLoading(true);
    try {
      const loggedIn = await login({ identifier: form.email, password: form.password, remember: false });
      if (!isPlatformStaff(loggedIn)) {
        try {
          await logout();
        } catch {
          // The account is already denied access even if session revocation fails.
        }
        setFormError(t('admin.login.errors.deniedWithRoles', {
          email: loggedIn.email ?? form.email,
          roles: (loggedIn.roles ?? []).join(', ') || '—',
        }));
        return;
      }
      navigate(target, { replace: true });
    } catch (error) {
      const key = { NETWORK_ERROR: 'market.errors.NETWORK_ERROR', BACKEND_UNREACHABLE: 'market.errors.BACKEND_UNREACHABLE', AUTH_INVALID_CREDENTIALS: 'admin.login.errors.invalid', AUTH_ACCOUNT_SUSPENDED: 'market.errors.AUTH_ACCOUNT_SUSPENDED' }[error?.code];
      if (key) setFormError(t(key));
      else if (error?.status === 403) setFormError(t('admin.login.errors.unexpected', { code: error?.code ?? 403 }));
      else if (error?.status >= 500) setFormError(t('auth.errors.server'));
      else setFormError(t('admin.login.errors.unexpected', { code: error?.code ?? error?.status ?? 'UNKNOWN' }));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="admin-login">
      <section className="admin-login__brand">
        <div className="admin-login__brand-logo">
          <Logo />
        </div>
        <div className="admin-login__brand-inner">
          <h1>
            <span>{t('market.admin.loginTitleLead')}</span>
            <span className="admin-login__brand-name">TrendyLab</span>
          </h1>
          <p>{t('market.admin.loginText')}</p>
          <span className="admin-login__rule" aria-hidden="true" />
          <ul>
            {FEATURES.map(({ key, icon }) => (
              <li key={key}>
                <span className="admin-login__feature-icon">
                  <Icon name={icon} size={22} />
                </span>
                <span>{t(`market.admin.loginFeatures.${key}`)}</span>
              </li>
            ))}
          </ul>
        </div>
        <p className="admin-login__tagline">
          TrendyLab <span aria-hidden="true">·</span> Grow together
        </p>
      </section>

      <main className="admin-login__panel" id="main-content">
        <div className="admin-login__decor" aria-hidden="true">
          <span className="admin-login__deco admin-login__deco--top" />
          <span className="admin-login__deco admin-login__deco--bottom" />
          <Icon name="sparkle" size={28} filled strokeWidth={0} className="admin-login__sparkle" />
        </div>

        <form className="admin-login__form" onSubmit={submit} noValidate>
          <div className="admin-login__mobile-logo">
            <Logo />
          </div>
          <span className="admin-login__tag">
            <Icon name="shieldPlain" size={16} />
            {t('market.admin.brandTag')}
          </span>
          <div className="admin-login__heading">
            <h2>{t('admin.login.title')}</h2>
            <p>{t('market.admin.loginSubtitle')}</p>
          </div>

          {formError && (
            <p className="admin-note admin-note--danger" role="alert">
              <Icon name="alert" size={18} />
              <span>{formError}</span>
            </p>
          )}

          <Input
            label={t('admin.login.email')}
            type="text"
            autoComplete="username"
            value={form.email}
            placeholder="ten@trendylab.vn"
            error={errors.email}
            startIcon="mail"
            onChange={(e) => setForm({ ...form, email: e.target.value })}
          />
          <Input
            label={t('admin.login.password')}
            type={showPassword ? 'text' : 'password'}
            autoComplete="current-password"
            value={form.password}
            error={errors.password}
            startIcon="lock"
            endSlot={
              <button
                type="button"
                className="admin-login__eye"
                aria-label={showPassword ? t('admin.login.hidePassword') : t('admin.login.showPassword')}
                aria-pressed={showPassword}
                onClick={() => setShowPassword((v) => !v)}
              >
                <Icon name={showPassword ? 'eye' : 'eyeOff'} size={20} />
              </button>
            }
            onChange={(e) => setForm({ ...form, password: e.target.value })}
          />
          <Button type="submit" fullWidth disabled={loading} className="admin-login__submit">
            {loading ? t('admin.login.loading') : t('admin.login.submit')}
          </Button>
          <p className="admin-login__help">
            <span>{t('admin.login.help')}</span>
          </p>
        </form>
      </main>
    </div>
  );
}

export default AdminLoginScreen;
