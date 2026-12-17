// Kiểm tra dữ liệu form tài khoản. Trả về KEY lỗi (vd 'auth.errors.emailInvalid'),
// giao diện dùng t(key) để hiện câu đúng ngôn ngữ. Không lỗi -> chuỗi rỗng ''.

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Số di động Việt Nam: 0xxxxxxxxx, 84xxxxxxxxx hoặc +84xxxxxxxxx.
const PHONE_PATTERN = /^(?:0|\+?84)[35789]\d{8}$/;

export function validateEmail(value) {
  if (!value.trim()) return 'auth.errors.emailRequired';
  if (value.trim().length > 320) return 'auth.errors.emailTooLong';
  if (!EMAIL_PATTERN.test(value.trim())) return 'auth.errors.emailInvalid';
  return '';
}

// Ô đăng nhập: chấp nhận EMAIL hoặc SỐ ĐIỆN THOẠI
export function validateIdentifier(value) {
  const trimmed = value.trim();
  if (!trimmed) return 'auth.errors.identifierRequired';
  const isEmail = EMAIL_PATTERN.test(trimmed);
  const isPhone = PHONE_PATTERN.test(trimmed.replace(/[\s.]/g, ''));
  return isEmail || isPhone ? '' : 'auth.errors.identifierInvalid';
}

export function validatePhone(value) {
  const digits = value.replace(/[\s.]/g, '');
  if (!digits) return 'auth.errors.phoneRequired';
  if (!PHONE_PATTERN.test(digits)) return 'auth.errors.phoneInvalid';
  return '';
}

// Khớp @StrongPassword: 12 code point, có chữ/số Unicode, tối đa 72 BYTE UTF-8.
export function validateNewPassword(value) {
  if (!value) return 'auth.errors.passwordRequired';
  if (new TextEncoder().encode(value).length > 72) return 'auth.errors.passwordTooLong';
  if (Array.from(value).length < 12 || !/\p{L}/u.test(value) || !/\p{Nd}/u.test(value)) return 'auth.errors.passwordWeak';
  return '';
}

export function validateRegistration({ name, email, phone, password }) {
  const trimmedName = name.trim();
  return {
    name: !trimmedName ? 'auth.errors.nameRequired' : trimmedName.length > 120 ? 'auth.errors.nameTooLong' : '',
    email: validateEmail(email),
    phone: validatePhone(phone),
    password: validateNewPassword(password),
  };
}

// Lỗi của dữ liệu đăng ký phải quay về đúng ô, không bị báo nhầm là OTP sai.
export function registrationFieldErrors(error) {
  const errors = {};
  const fields = { displayName: 'name', email: 'email', phone: 'phone', password: 'password' };
  const keys = {
    displayName: { Size: 'auth.errors.nameTooLong', default: 'auth.errors.nameRequired' },
    email: { Size: 'auth.errors.emailTooLong', NotBlank: 'auth.errors.emailRequired', default: 'auth.errors.emailInvalid' },
    phone: { NotBlank: 'auth.errors.phoneRequired', default: 'auth.errors.phoneInvalid' },
    password: { default: 'auth.errors.passwordRule' },
  };
  for (const item of error?.fieldErrors ?? []) {
    const field = fields[item.field];
    if (field) errors[field] = keys[item.field][item.code] ?? keys[item.field].default;
  }
  if (error?.code === 'AUTH_EMAIL_EXISTS') errors.email = 'auth.errors.emailTaken';
  if (error?.code === 'AUTH_PHONE_EXISTS') errors.phone = 'auth.errors.phoneTaken';
  if (error?.code === 'AUTH_PHONE_INVALID') errors.phone = 'auth.errors.phoneInvalid';
  return errors;
}

// Độ mạnh mật khẩu: 0 (chưa nhập) | 1 yếu | 2 trung bình | 3 mạnh
export function getPasswordStrength(value) {
  if (!value) return 0;
  let score = 0;
  if (Array.from(value).length >= 12) score += 1;
  if (/[a-z]/.test(value) && /[A-Z]/.test(value)) score += 1;
  if (/\d/.test(value)) score += 1;
  if (/[^a-zA-Z0-9]/.test(value)) score += 1;
  if (value.length >= 12) score += 1;
  if (score <= 2) return 1;
  if (score <= 3) return 2;
  return 3;
}

// Lỗi từ authService (error.code) -> key câu báo lỗi
export function serverErrorKey(error) {
  const map = {
    INVALID_CREDENTIALS: 'auth.errors.invalidCredentials',
    AUTH_INVALID_CREDENTIALS: 'auth.errors.invalidCredentials', // mã thật của Backend khi sai tài khoản / mật khẩu
    AUTH_ACCOUNT_SUSPENDED: 'market.errors.AUTH_ACCOUNT_SUSPENDED',
    BACKEND_UNREACHABLE: 'market.errors.BACKEND_UNREACHABLE',
    AUTH_UNAUTHORIZED: 'auth.errors.invalidCredentials',
    EMAIL_TAKEN: 'auth.errors.emailTaken',
    AUTH_EMAIL_EXISTS: 'auth.errors.emailTaken',
    AUTH_PHONE_EXISTS: 'auth.errors.phoneTaken',
    AUTH_PHONE_INVALID: 'auth.errors.phoneInvalid',
    AUTH_REGISTRATION_TOKEN_INVALID_OR_EXPIRED: 'auth.errors.registrationExpired',
    AUTH_REGISTRATION_IN_PROGRESS: 'auth.errors.registrationInProgress',
    AUTH_PASSWORD_RESET_TOKEN_INVALID_OR_EXPIRED: 'auth.errors.resetExpired',
    AUTH_OTP_TEMPORARILY_UNAVAILABLE: 'auth.errors.verificationUnavailable',
    OTP_INVALID: 'auth.errors.otpInvalid',
    OTP_EXPIRED: 'auth.errors.otpExpired',
    OTP_TOO_MANY_ATTEMPTS: 'auth.errors.otpTooMany',
    OTP_RESEND_TOO_SOON: 'auth.errors.otpResendTooSoon',
    AUTH_OTP_INVALID_OR_EXPIRED: 'auth.errors.otpInvalidOrExpired',
    AUTH_OTP_RESEND_TOO_SOON: 'auth.errors.otpResendTooSoon',
    AUTH_OTP_DAILY_LIMIT: 'auth.errors.otpDailyLimit',
    AUTH_OTP_DELIVERY_FAILED: 'auth.errors.otpDeliveryFailed',
    AUTH_EMAIL_NOT_CONFIGURED: 'auth.errors.otpDeliveryFailed',
    REQUEST_INVALID: 'auth.errors.requestInvalid',
  };
  if (error?.code === 'NETWORK_ERROR') return 'auth.errors.network';
  return map[error?.code] ?? 'auth.errors.server';
}
