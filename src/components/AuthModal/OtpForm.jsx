import { useEffect, useRef, useState } from 'react';
import Button from '../common/Button';
import Icon from '../common/Icon';
import FormAlert from './FormAlert';
import OtpBoxes from './OtpBoxes';
import { emptyOtp, OTP_LENGTH } from './otp';
import { useAuth } from '../../hooks/useAuth';
import { useLanguage } from '../../hooks/useLanguage';
import { serverErrorKey } from './validation';

/**
 * Màn nhập mã OTP (bước 2 của đăng ký).
 * - pending: challenge OTP + dữ liệu đăng ký đang giữ trong bộ nhớ của modal
 * - onSuccess(user, 'register')   - onBack(): quay lại form đăng ký để sửa thông tin
 * 6 ô nhập mã: components/AuthModal/OtpBoxes.jsx (dùng chung với Quên mật khẩu).
 */
function OtpForm({ pending, onVerified, onBack }) {
  const { t } = useLanguage();
  const { verifyRegistration, resendOtp } = useAuth();
  const [digits, setDigits] = useState(emptyOtp);
  const [errorKey, setErrorKey] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [resent, setResent] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(pending.resendAfter);
  const [focusSignal, setFocusSignal] = useState(0);
  const inFlight = useRef(false);

  // Đếm ngược tới lúc được bấm "Gửi lại mã"
  useEffect(() => {
    if (secondsLeft <= 0) return undefined;
    const timer = setTimeout(() => setSecondsLeft((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [secondsLeft]);

  const submit = async (code) => {
    if (inFlight.current) return;
    if (code.length < OTP_LENGTH) {
      setErrorKey('auth.errors.otpRequired');
      return;
    }
    inFlight.current = true;
    setSubmitting(true);
    setErrorKey('');
    try {
      const verification = await verifyRegistration({ email: pending.email, code });
      onVerified(verification);
    } catch (error) {
      if (error?.fieldErrors?.some((field) => field.field === 'otp')) {
        setErrorKey('auth.errors.otpRequired');
      } else {
        setErrorKey(serverErrorKey(error));
      }
      // Sai mã -> xoá các ô để nhập lại từ đầu
      setDigits(emptyOtp());
      setFocusSignal((n) => n + 1);
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    setResending(true);
    setErrorKey('');
    try {
      const info = await resendOtp(pending.email);
      setSecondsLeft(info.resendAfter);
      setDigits(emptyOtp());
      setResent(true);
      setFocusSignal((n) => n + 1);
    } catch (error) {
      setErrorKey(serverErrorKey(error));
    } finally {
      setResending(false);
    }
  };

  const errorMessage = errorKey ? t(errorKey) : '';
  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const ss = String(secondsLeft % 60).padStart(2, '0');

  return (
    <form
      className="auth-form"
      onSubmit={(event) => {
        event.preventDefault();
        submit(digits.join(''));
      }}
      noValidate
    >
      <p className="otp-sent">
        <Icon name="mail" size={18} />
        <span>{t('auth.otpSentTo', { email: pending.otpSentTo })}</span>
      </p>

      <FormAlert message={errorMessage} />
      {resent && !errorKey && (
        <p className="auth-success" role="status">
          <Icon name="check" size={18} />
          {t('auth.otpResent')}
        </p>
      )}

      <OtpBoxes
        digits={digits}
        onChange={(next) => {
          setDigits(next);
          setErrorKey('');
        }}
        onComplete={submit}
        invalid={Boolean(errorKey)}
        disabled={submitting}
        focusSignal={focusSignal}
      />

      <Button type="submit" fullWidth disabled={submitting}>
        {submitting ? t('auth.otpVerifying') : t('auth.otpSubmit')}
      </Button>

      {/* Gửi lại mã: khoá trong lúc đếm ngược */}
      <p className="otp-resend">
        {t('auth.otpNotReceived')}{' '}
        {secondsLeft > 0 ? (
          <span className="otp-resend__wait" aria-live="polite">
            {t('auth.otpResendIn', { time: `${mm}:${ss}` })}
          </span>
        ) : (
          <button type="button" className="auth-link auth-link--strong" onClick={handleResend} disabled={resending || submitting}>
            {resending ? t('auth.sending') : t('auth.otpResend')}
          </button>
        )}
      </p>

      <button type="button" className="auth-link auth-back" disabled={submitting || resending} onClick={onBack}>
        <Icon name="chevronLeft" size={16} />
        {t('auth.otpChangeInfo')}
      </button>
    </form>
  );
}

export default OtpForm;
