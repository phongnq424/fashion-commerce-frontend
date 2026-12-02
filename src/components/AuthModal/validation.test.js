import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registrationFieldErrors, validateNewPassword, validatePhone, validateRegistration } from './validation.js';

test('validate registration details using the real backend password and mobile rules', () => {
  const errors = validateRegistration({ name: 'Buyer', email: 'buyer@example.com', phone: '0123456789', password: 'Abc12345!' });
  assert.equal(errors.phone, 'auth.errors.phoneInvalid');
  assert.equal(errors.password, 'auth.errors.passwordWeak');
  for (const phone of ['0901234567', '84901234567', '+84901234567', '090 123.4567']) {
    assert.equal(validatePhone(phone), '');
  }
  assert.equal(validatePhone('0612345678'), 'auth.errors.phoneInvalid');
  assert.equal(validateNewPassword('abcdefghijkl1'), '');
});

test('password length counts Unicode code points and UTF-8 bytes, not JS length', () => {
  assert.equal(validateNewPassword('Abc123456789!' + 'ế'.repeat(25)), 'auth.errors.passwordTooLong');
  assert.equal(validateNewPassword('A1' + 'a'.repeat(70)), ''); // exactly 72 bytes
  assert.equal(validateNewPassword('A1' + 'a'.repeat(71)), 'auth.errors.passwordTooLong');
  assert.equal(validateNewPassword('ế'.repeat(11) + '1'), '');
  assert.equal(validateNewPassword('A1' + '😀'.repeat(5)), 'auth.errors.passwordWeak'); // 7 code points, 12 JS units
});

test('validate name and email length bounds', () => {
  const base = { name: 'A', email: 'buyer@example.com', phone: '0901234567', password: 'abcdefghijkl1' };
  assert.ok(Object.values(validateRegistration(base)).every((error) => !error));
  assert.equal(validateRegistration({ ...base, name: 'A'.repeat(121) }).name, 'auth.errors.nameTooLong');
  assert.equal(validateRegistration({ ...base, email: 'a'.repeat(310) + '@example.com' }).email, 'auth.errors.emailTooLong');
});

test('registration field errors return to the original fields without treating them as OTP errors', () => {
  assert.deepEqual(registrationFieldErrors({ code: 'REQUEST_INVALID', fieldErrors: [
    { field: 'password', code: 'StrongPassword', message: 'Password requires at least 12 characters' },
    { field: 'phone', code: 'Pattern', message: 'Invalid Vietnamese mobile number' },
    { field: 'displayName', code: 'Size', message: 'Must not exceed 120 characters' },
  ] }), { password: 'auth.errors.passwordRule', phone: 'auth.errors.phoneInvalid', name: 'auth.errors.nameTooLong' });
  assert.deepEqual(registrationFieldErrors({ code: 'AUTH_PHONE_EXISTS' }), { phone: 'auth.errors.phoneTaken' });
  assert.deepEqual(registrationFieldErrors({ code: 'REQUEST_INVALID', fieldErrors: [{ field: 'otp', code: 'Pattern' }] }), {});
  assert.deepEqual(registrationFieldErrors({ code: 'AUTH_OTP_INVALID_OR_EXPIRED' }), {});
  assert.deepEqual(registrationFieldErrors({ code: 'NETWORK_ERROR' }), {});
});
