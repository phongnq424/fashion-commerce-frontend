import { useState } from 'react';
import { Link } from 'react-router-dom';
import Button from '../common/Button';
import Input from '../common/Input';
import PasswordField from './PasswordField';
import GoogleButton from './GoogleButton';
import FormAlert from './FormAlert';
import { useAuth } from '../../hooks/useAuth';
import { useLanguage } from '../../hooks/useLanguage';
import {
  getPasswordStrength,
  registrationFieldErrors,
  serverErrorKey,
  validateRegistration,
} from './validation';

const STRENGTH_KEYS = ['', 'weak', 'medium', 'strong'];

/**
 * Bước cuối: chỉ tạo tài khoản sau khi email đã được backend xác minh.
 * Email là read-only; proof chỉ tồn tại trong state, không lưu localStorage.
 */
function RegisterForm({ verification, onSuccess, onSwitch, onNavigate, onChangeEmail, onVerificationExpired, initialValues }) {
  const { t } = useLanguage();
  const { register } = useAuth();
  const [values, setValues] = useState({
    name: '',
    phone: '',
    password: '',
    confirmPassword: '',
    agree: false,
    ...initialValues,
  });
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const strength = getPasswordStrength(values.password);

  const update = (field) => (event) => {
    const value = event.target.type === 'checkbox' ? event.target.checked : event.target.value;
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: '' }));
    setServerError('');
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const nextErrors = {
      ...validateRegistration({ ...values, email: verification.email }),
      confirmPassword:
        values.confirmPassword && values.confirmPassword === values.password ? '' : 'auth.errors.confirmMismatch',
      agree: values.agree ? '' : 'auth.errors.termsRequired',
    };
    setErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) return;

    setSubmitting(true);
    try {
      const user = await register({
        name: values.name.trim(),
        registrationToken: verification.registrationToken,
        phone: values.phone.replace(/[\s.]/g, ''),
        password: values.password,
      });
      onSuccess(user, 'register');
    } catch (error) {
      const expired = error?.code === 'AUTH_REGISTRATION_TOKEN_INVALID_OR_EXPIRED'
        || error?.fieldErrors?.some((field) => field.field === 'registrationToken');
      if (expired) {
        onVerificationExpired(values);
        return;
      }
      setErrors((current) => ({ ...current, ...registrationFieldErrors(error) }));
      setServerError(serverErrorKey(error));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form className="auth-form" onSubmit={handleSubmit} noValidate>
      <FormAlert message={serverError && t(serverError)} />

      <Input
        name="name"
        label={t('auth.fullName')}
        placeholder={t('auth.fullNamePlaceholder')}
        autoComplete="name"
        maxLength={120}
        autoFocus
        value={values.name}
        onChange={update('name')}
        error={errors.name && t(errors.name)}
      />

      {/* Không cho đổi email đã xác minh mà giữ nguyên proof cũ. */}
      <div className="auth-form__grid">
        <Input
          type="email"
          name="email"
          label={t('auth.email')}
          placeholder={t('auth.emailPlaceholder')}
          autoComplete="email"
          maxLength={320}
          value={verification.email}
          readOnly
          hint={t('auth.emailVerified')}
        />
        <Input
          type="tel"
          name="phone"
          label={t('auth.phone')}
          placeholder={t('auth.phonePlaceholder')}
          autoComplete="tel"
          inputMode="tel"
          value={values.phone}
          onChange={update('phone')}
          error={errors.phone && t(errors.phone)}
        />
      </div>
      <button type="button" className="auth-link" disabled={submitting} onClick={onChangeEmail}>{t('auth.changeEmail')}</button>

      <PasswordField
        name="password"
        label={t('auth.password')}
        placeholder={t('auth.newPasswordPlaceholder')}
        autoComplete="new-password"
        value={values.password}
        onChange={update('password')}
        hint={t('auth.newPasswordHint')}
        error={errors.password && t(errors.password)}
      >
        {/* Thanh độ mạnh: 3 vạch + CHỮ (Yếu / Trung bình / Mạnh), không chỉ dựa vào màu */}
        {strength > 0 && (
          <div className={`password-strength password-strength--${STRENGTH_KEYS[strength]}`}>
            <span className="password-strength__bars" aria-hidden="true">
              <span />
              <span />
              <span />
            </span>
            <span className="password-strength__label" aria-live="polite">
              {t('auth.strength.label')}: {t(`auth.strength.${STRENGTH_KEYS[strength]}`)}
            </span>
          </div>
        )}
      </PasswordField>

      <PasswordField
        name="confirmPassword"
        label={t('auth.confirmPassword')}
        placeholder={t('auth.confirmPasswordPlaceholder')}
        autoComplete="new-password"
        value={values.confirmPassword}
        onChange={update('confirmPassword')}
        error={errors.confirmPassword && t(errors.confirmPassword)}
      />

      <div className="auth-form__checks">
        <label className={`auth-check ${errors.agree ? 'auth-check--error' : ''}`}>
          <input
            type="checkbox"
            checked={values.agree}
            onChange={update('agree')}
            aria-invalid={errors.agree ? 'true' : undefined}
            aria-describedby={errors.agree ? 'agree-error' : undefined}
          />
          <span>
            {t('auth.agreePrefix')}{' '}
            <Link to="/policies/terms" className="auth-link auth-link--inline" onClick={onNavigate}>
              {t('auth.terms')}
            </Link>{' '}
            {t('auth.and')}{' '}
            <Link to="/policies/privacy" className="auth-link auth-link--inline" onClick={onNavigate}>
              {t('auth.privacy')}
            </Link>
          </span>
        </label>
        {errors.agree && (
          <p id="agree-error" className="field__error" role="alert">
            {t(errors.agree)}
          </p>
        )}


      </div>

      <Button type="submit" fullWidth disabled={submitting}>
        {submitting ? t('auth.registering') : t('auth.registerSubmit')}
      </Button>

      <p className="auth-divider">
        <span>{t('auth.or')}</span>
      </p>

      <GoogleButton
        disabled={submitting}
        onUnavailable={() => setServerError('auth.errors.googleUnavailable')}
      />

      <p className="auth-switch">
        {t('auth.haveAccount')}{' '}
        <button type="button" className="auth-link auth-link--strong" onClick={() => onSwitch('login')}>
          {t('auth.loginLink')}
        </button>
      </p>
    </form>
  );
}

export default RegisterForm;
