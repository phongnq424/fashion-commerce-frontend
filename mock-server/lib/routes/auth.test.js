import assert from 'node:assert/strict';
import { test } from 'node:test';
import { authRoutes } from './auth.js';

const route = (path) => authRoutes.find(([method, pattern]) => method === 'POST' && pattern === path)[2];
const valid = { displayName: 'Buyer', phone: '0901234567', password: 'abcdefghijkl1' };
const verified = (email) => {
  route('/auth/register/otp')({ body: { email } });
  return route('/auth/register/verify')({ body: { email, otp: '123456' } });
};

test('email and OTP steps do not create a user or collect a password', () => {
  const db = { users: [] };
  route('/auth/register/otp')({ db, body: { email: 'email-only@example.com' } });
  assert.equal(db.users.length, 0);
  const proof = route('/auth/register/verify')({ db, body: { email: 'email-only@example.com', otp: '123456' } });
  assert.equal(db.users.length, 0);
  assert.equal(proof.registrationToken.length, 43);
  assert.equal(proof.expiresIn, 600);
  assert.equal(proof.accessToken, undefined);
});

test('profile validation errors preserve verified email so the form can be corrected', () => {
  const db = { users: [] };
  const proof = verified('retry-profile@example.com');
  assert.throws(() => route('/auth/register')({ db, body: { ...valid, registrationToken: proof.registrationToken, password: 'Abc12345!', phone: '0123456789' } }), (error) => {
    assert.equal(error.status, 400);
    assert.equal(error.code, 'REQUEST_INVALID');
    assert.deepEqual(error.fieldErrors.map((item) => item.field).sort(), ['password', 'phone']);
    assert.ok(!JSON.stringify(error.fieldErrors).includes('Abc12345!'));
    return true;
  });
  const user = route('/auth/register')({ db, body: { ...valid, registrationToken: proof.registrationToken } });
  assert.equal(user.email, 'retry-profile@example.com');
  assert.equal(db.users.length, 1);
});

test('incorrect OTP cannot issue proof and a consumed OTP cannot be reused', () => {
  const email = 'otp-rules@example.com';
  route('/auth/register/otp')({ body: { email } });
  assert.throws(() => route('/auth/register/verify')({ body: { email, otp: '000000' } }),
    (error) => error.code === 'AUTH_OTP_INVALID_OR_EXPIRED');
  route('/auth/register/verify')({ body: { email, otp: '123456' } });
  assert.throws(() => route('/auth/register/verify')({ body: { email, otp: '123456' } }),
    (error) => error.code === 'AUTH_OTP_INVALID_OR_EXPIRED');
});

test('only the verified email can be registered and the proof is single-use', () => {
  const db = { users: [] };
  const proof = verified('owner@example.com');
  const body = { ...valid, registrationToken: proof.registrationToken, email: 'unverified@example.com' };
  assert.equal(route('/auth/register')({ db, body }).email, 'owner@example.com');
  assert.throws(() => route('/auth/register')({ db, body }),
    (error) => error.code === 'AUTH_REGISTRATION_TOKEN_INVALID_OR_EXPIRED');
  assert.equal(db.users.length, 1);
});

test('a duplicate phone can be corrected without verifying email again', () => {
  const db = { users: [{ email: 'existing@example.com', phone: valid.phone }] };
  const proof = verified('phone-retry@example.com');
  const body = { ...valid, registrationToken: proof.registrationToken };
  assert.throws(() => route('/auth/register')({ db, body }), (error) => error.code === 'AUTH_PHONE_EXISTS');
  assert.equal(route('/auth/register')({ db, body: { ...body, phone: '0912345678' } }).email, proof.email);
});

test('abandoned email verification expires without creating database users', () => {
  const db = { users: [] };
  const proof = verified('abandon@example.com');
  const realNow = Date.now;
  try {
    Date.now = () => realNow() + 601_000;
    assert.throws(() => route('/auth/register')({ db, body: { ...valid, registrationToken: proof.registrationToken } }),
      (error) => error.code === 'AUTH_REGISTRATION_TOKEN_INVALID_OR_EXPIRED');
  } finally {
    Date.now = realNow;
  }
  assert.equal(db.users.length, 0);
});

test('password reset verifies OTP before changing the password and consumes proof once', () => {
  const user = { id: 'buyer-1', email: 'reset@example.com', phone: '0901234567', status: 'ACTIVE', password: 'OldPassword123' };
  const db = { users: [user], sessions: [] };
  route('/auth/password-reset/otp')({ db, body: { identifier: user.email } });
  assert.throws(() => route('/auth/password-reset/verify')({ db, body: { identifier: user.email, otp: '000000' } }),
    (error) => error.code === 'AUTH_OTP_INVALID_OR_EXPIRED');
  assert.equal(user.password, 'OldPassword123');

  const proof = route('/auth/password-reset/verify')({ db, body: { identifier: user.email, otp: '123456' } });
  assert.equal(proof.resetToken.length, 43);
  assert.equal(user.password, 'OldPassword123');
  assert.throws(() => route('/auth/password-reset')({ db, body: { newPassword: 'NewPassword123' } }),
    (error) => error.code === 'AUTH_PASSWORD_RESET_TOKEN_INVALID_OR_EXPIRED');

  route('/auth/password-reset')({ db, body: { resetToken: proof.resetToken, newPassword: 'NewPassword123' } });
  assert.equal(user.password, 'NewPassword123');
  assert.throws(() => route('/auth/password-reset')({ db, body: { resetToken: proof.resetToken, newPassword: 'AnotherPassword123' } }),
    (error) => error.code === 'AUTH_PASSWORD_RESET_TOKEN_INVALID_OR_EXPIRED');
});

test('unknown account cannot verify password reset OTP', () => {
  const db = { users: [] };
  assert.deepEqual(route('/auth/password-reset/otp')({ db, body: { identifier: 'unknown@example.com' } }),
    { expiresIn: 300, resendAfter: 60 });
  assert.throws(() => route('/auth/password-reset/verify')({ db, body: { identifier: 'unknown@example.com', otp: '123456' } }),
    (error) => error.code === 'AUTH_OTP_INVALID_OR_EXPIRED');
});
