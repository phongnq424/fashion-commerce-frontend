import { useEffect, useState } from 'react';
import Button from '../common/Button';
import Input from '../common/Input';
import Icon from '../common/Icon';
import PasswordField from './PasswordField';
import FormAlert from './FormAlert';
import OtpBoxes from './OtpBoxes';
import { emptyOtp } from './otp';
import { useLanguage } from '../../hooks/useLanguage';
import { requestPasswordResetOtp, resetPassword } from '../../services/authService';
import { serverErrorKey, validateEmail, validateNewPassword } from './validation';

const STEPS = ['email', 'otp', 'password'];

// Lỗi mã OTP (sai / hết hạn / sai định dạng) -> quay về bước nhập mã
const isOtpError = (error) =>
  ['AUTH_OTP_INVALID_OR_EXPIRED', 'OTP_INVALID', 'OTP_EXPIRED'].includes(error?.code) ||
  Boolean(error?.fieldErrors?.some((field) => field.field === 'otp'));

/**
 * Quên mật khẩu — 3 bước, mỗi bước 1 màn:
 *   1. Email           -> POST /auth/password-reset/otp (backend luôn trả cùng 1 kết quả, không lộ tài khoản)
 *   2. Mã xác thực     -> 6 ô nhập mã; đủ 6 số mới sang bước 3
 *   3. Mật khẩu mới    -> POST /auth/password-reset { identifier, otp, newPassword }
 * Backend chưa có API kiểm tra riêng mã OTP: mã chỉ được kiểm tra ở bước 3 (cùng lúc đổi mật khẩu, mã dùng 1 lần).
 * Mã sai / hết hạn -> quay lại bước 2 báo lỗi, mật khẩu vừa nhập vẫn được giữ để khỏi gõ lại.
 */
function ForgotPasswordForm({ onSwitch }) {
  const { t } = useLanguage();
  const [step, setStep] = useState('email');
  const [email, setEmail] = useState('');
  const [digits, setDigits] = useState(emptyOtp);
  const [values, setValues] = useState({ password: '', confirmPassword: '' });
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [resent, setResent] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [focusSignal, setFocusSignal] = useState(0);
  const [completed, setCompleted] = useState(false);

  useEffect(() => {
    if (secondsLeft <= 0) return undefined;
    const timer = setTimeout(() => setSecondsLeft((seconds) => seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [secondsLeft]);

  const otp = digits.join('');

  const sendOtp = async (isResend = false) => {
    const error = validateEmail(email);
    setErrors({ email: error });
    if (error) return;

    if (isResend) setResending(true);
    else setSubmitting(true);
    setServerError('');
    setResent(false);

    try {
      const response = await requestPasswordResetOtp(email.trim());
      setSecondsLeft(response.resendAfter);
      setDigits(emptyOtp());
      if (isResend) {
        setResent(true);
        setFocusSignal((n) => n + 1);
      }
      setStep('otp');
    } catch (requestError) {
      setServerError(serverErrorKey(requestError));
    } finally {
      setSubmitting(false);
      setResending(false);
    }
  };

  // Bước 2 -> 3: đủ 6 chữ số mới cho qua
  const confirmOtp = (code = otp) => {
    if (!/^\d{6}$/.test(code)) {
      setErrors({ otp: 'auth.errors.otpRequired' });
      return;
    }
    setErrors({});
    setServerError('');
    setResent(false);
    setStep('password');
  };

  const update = (field) => (event) => {
    setValues((current) => ({ ...current, [field]: event.target.value }));
    setErrors((current) => ({ ...current, [field]: '' }));
    setServerError('');
  };

  const handleReset = async (event) => {
    event.preventDefault();
    const nextErrors = {
      password: validateNewPassword(values.password),
      confirmPassword:
        values.confirmPassword && values.confirmPassword === values.password ? '' : 'auth.errors.confirmMismatch',
    };
    setErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) return;

    setSubmitting(true);
    setServerError('');
    try {
      await resetPassword({ identifier: email.trim(), otp, newPassword: values.password });
      setCompleted(true);
    } catch (resetError) {
      if (isOtpError(resetError)) {
        // Mã sai / hết hạn -> về bước nhập mã, xoá mã cũ, giữ mật khẩu
        setDigits(emptyOtp());
        setErrors({ otp: 'auth.errors.otpInvalidOrExpired' });
        setStep('otp');
        setFocusSignal((n) => n + 1);
      } else {
        setServerError(serverErrorKey(resetError));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const backToLogin = (
    <button type="button" className="auth-link auth-back" onClick={() => onSwitch('login')}>
      <Icon name="chevronLeft" size={16} />
      {t('auth.backToLogin')}
    </button>
  );

  if (completed) {
    return (
      <div className="auth-form">
        <p className="auth-success" role="status">
          <Icon name="check" size={20} />
          {t('auth.resetSuccess')}
        </p>
        <Button fullWidth onClick={() => onSwitch('login')}>
          {t('auth.loginSubmit')}
        </Button>
      </div>
    );
  }

  const current = STEPS.indexOf(step);
  const stepper = (
    <ol className="auth-steps" aria-label={t('auth.resetSteps.label')}>
      {STEPS.map((id, index) => (
        <li
          key={id}
          className={`auth-steps__item ${index < current ? 'is-done' : ''} ${index === current ? 'is-current' : ''}`}
          aria-current={index === current ? 'step' : undefined}
        >
          <span className="auth-steps__dot" aria-hidden="true">
            {index < current ? <Icon name="check" size={14} /> : index + 1}
          </span>
          <span className="auth-steps__label">{t(`auth.resetSteps.${id}`)}</span>
        </li>
      ))}
    </ol>
  );

  // ---------- Bước 1: email ----------
  if (step === 'email') {
    return (
      <form className="auth-form" onSubmit={(event) => { event.preventDefault(); sendOtp(); }} noValidate>
        {stepper}
        <FormAlert message={serverError && t(serverError)} />
        <Input
          type="email"
          name="email"
          label={t('auth.email')}
          placeholder={t('auth.emailPlaceholder')}
          autoComplete="email"
          inputMode="email"
          autoFocus
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
            setErrors({});
            setServerError('');
          }}
          error={errors.email && t(errors.email)}
        />
        <Button type="submit" fullWidth disabled={submitting}>
          {submitting ? t('auth.sending') : t('auth.forgotSubmit')}
        </Button>
        {backToLogin}
      </form>
    );
  }

  // ---------- Bước 2: mã xác thực ----------
  if (step === 'otp') {
    const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
    const ss = String(secondsLeft % 60).padStart(2, '0');
    return (
      <form className="auth-form" onSubmit={(event) => { event.preventDefault(); confirmOtp(); }} noValidate>
        {stepper}
        <p className="otp-sent">
          <Icon name="mail" size={18} />
          <span>{t('auth.resetOtpSentTo', { email: email.trim() })}</span>
        </p>
        <FormAlert message={(errors.otp && t(errors.otp)) || (serverError && t(serverError))} />
        {resent && !errors.otp && (
          <p className="auth-success" role="status">
            <Icon name="check" size={18} />
            {t('auth.otpResent')}
          </p>
        )}
        <OtpBoxes
          digits={digits}
          onChange={(next) => {
            setDigits(next);
            setErrors({});
            setServerError('');
          }}
          onComplete={confirmOtp}
          invalid={Boolean(errors.otp)}
          focusSignal={focusSignal}
        />
        <Button type="submit" fullWidth>
          {t('auth.resetOtpNext')}
        </Button>
        <p className="otp-resend">
          {t('auth.otpNotReceived')}{' '}
          {secondsLeft > 0 ? (
            <span className="otp-resend__wait" aria-live="polite">
              {t('auth.otpResendIn', { time: `${mm}:${ss}` })}
            </span>
          ) : (
            <button type="button" className="auth-link auth-link--strong" onClick={() => sendOtp(true)} disabled={resending}>
              {resending ? t('auth.sending') : t('auth.otpResend')}
            </button>
          )}
        </p>
        <button
          type="button"
          className="auth-link auth-back"
          onClick={() => {
            setStep('email');
            setErrors({});
            setServerError('');
          }}
        >
          <Icon name="chevronLeft" size={16} />
          {t('auth.changeEmail')}
        </button>
      </form>
    );
  }

  // ---------- Bước 3: mật khẩu mới ----------
  return (
    <form className="auth-form" onSubmit={handleReset} noValidate>
      {stepper}
      <p className="otp-sent">
        <Icon name="lock" size={18} />
        <span>{t('auth.resetPasswordFor', { email: email.trim() })}</span>
      </p>
      <FormAlert message={serverError && t(serverError)} />
      <PasswordField
        name="password"
        label={t('auth.newPassword')}
        placeholder={t('auth.newPasswordPlaceholder')}
        autoComplete="new-password"
        autoFocus
        value={values.password}
        onChange={update('password')}
        hint={t('auth.newPasswordHint')}
        error={errors.password && t(errors.password)}
      />
      <PasswordField
        name="confirmPassword"
        label={t('auth.confirmPassword')}
        placeholder={t('auth.confirmPasswordPlaceholder')}
        autoComplete="new-password"
        value={values.confirmPassword}
        onChange={update('confirmPassword')}
        error={errors.confirmPassword && t(errors.confirmPassword)}
      />
      <Button type="submit" fullWidth disabled={submitting}>
        {submitting ? t('auth.resetting') : t('auth.resetSubmit')}
      </Button>
      <button
        type="button"
        className="auth-link auth-back"
        disabled={submitting}
        onClick={() => {
          setStep('otp');
          setErrors({});
          setServerError('');
        }}
      >
        <Icon name="chevronLeft" size={16} />
        {t('auth.resetBackToOtp')}
      </button>
    </form>
  );
}

export default ForgotPasswordForm;
