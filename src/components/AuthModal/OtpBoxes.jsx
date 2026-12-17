import { useEffect, useRef } from 'react';
import { useLanguage } from '../../hooks/useLanguage';
import { OTP_LENGTH } from './otp';

/**
 * 6 ô nhập mã OTP, mỗi ô 1 số (dùng chung cho Đăng ký và Quên mật khẩu).
 * Hỗ trợ: tự nhảy ô khi gõ, Backspace lùi ô, phím ← →, dán cả 6 số một lần,
 * và điện thoại tự gợi ý mã từ SMS / email (autoComplete="one-time-code").
 * Props:
 * - digits: string[6]          - onChange(digits)
 * - onComplete(code): gọi khi vừa nhập đủ 6 số (tự gửi, khỏi bấm nút)
 * - invalid, disabled
 * - focusSignal: đổi giá trị (vd số đếm) -> con trỏ về ô đầu tiên (sau khi sai mã / gửi lại mã)
 */
function OtpBoxes({ digits, onChange, onComplete, invalid = false, disabled = false, focusSignal = 0 }) {
  const { t } = useLanguage();
  const inputsRef = useRef([]);

  const focusBox = (index) => inputsRef.current[Math.max(0, Math.min(OTP_LENGTH - 1, index))]?.focus();

  // Mở màn / được yêu cầu -> con trỏ vào ô đầu tiên
  useEffect(() => {
    inputsRef.current[0]?.focus();
  }, [focusSignal]);

  // Ghi 1 hoặc nhiều số bắt đầu từ ô index (nhiều số = dán / tự điền)
  const fillFrom = (index, text) => {
    const onlyDigits = text.replace(/\D/g, '');
    if (!onlyDigits) return;
    const next = [...digits];
    onlyDigits
      .slice(0, OTP_LENGTH - index)
      .split('')
      .forEach((digit, offset) => {
        next[index + offset] = digit;
      });
    onChange(next);
    if (!next.includes('')) onComplete?.(next.join(''));
    else focusBox(index + onlyDigits.length);
  };

  const handleChange = (index) => (event) => {
    const value = event.target.value;
    if (value === '') {
      const next = [...digits];
      next[index] = '';
      onChange(next);
      return;
    }
    fillFrom(index, value);
  };

  const handleKeyDown = (index) => (event) => {
    if (event.key === 'Backspace' && !digits[index] && index > 0) {
      event.preventDefault();
      const next = [...digits];
      next[index - 1] = '';
      onChange(next);
      focusBox(index - 1);
    }
    if (event.key === 'ArrowLeft') focusBox(index - 1);
    if (event.key === 'ArrowRight') focusBox(index + 1);
  };

  const handlePaste = (index) => (event) => {
    event.preventDefault();
    fillFrom(index, event.clipboardData.getData('text'));
  };

  return (
    // fieldset + legend: trình đọc màn hình đọc "Mã xác thực, 6 chữ số"
    <fieldset className="otp-field">
      <legend className="visually-hidden">{t('auth.otpLabel')}</legend>
      <div className="otp-boxes">
        {digits.map((digit, index) => (
          <input
            key={index}
            ref={(el) => {
              inputsRef.current[index] = el;
            }}
            className={`otp-box ${invalid ? 'otp-box--error' : ''}`}
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={index === 0 ? OTP_LENGTH : 1}
            autoComplete={index === 0 ? 'one-time-code' : 'off'}
            aria-label={t('auth.otpDigit', { index: index + 1, total: OTP_LENGTH })}
            aria-invalid={invalid ? 'true' : undefined}
            value={digit}
            onChange={handleChange(index)}
            onKeyDown={handleKeyDown(index)}
            onPaste={handlePaste(index)}
            onFocus={(event) => event.target.select()}
            disabled={disabled}
          />
        ))}
      </div>
    </fieldset>
  );
}

export default OtpBoxes;
