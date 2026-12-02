import { useState } from 'react';
import Button from '../common/Button';
import Input from '../common/Input';
import FormAlert from './FormAlert';
import { useAuth } from '../../hooks/useAuth';
import { useLanguage } from '../../hooks/useLanguage';
import { serverErrorKey, validateEmail } from './validation';

/** Email-only step. No profile or password is collected before verification. */
function EmailForm({ initialEmail = '', onOtpSent, onSwitch, notice }) {
  const { t } = useLanguage();
  const { requestEmailVerification } = useAuth();
  const [email, setEmail] = useState(initialEmail);
  const [error, setError] = useState('');
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    const invalid = validateEmail(email);
    setError(invalid);
    if (invalid || submitting) return;
    setSubmitting(true);
    setServerError('');
    try {
      onOtpSent(await requestEmailVerification(email.trim()));
    } catch (failure) {
      setServerError(serverErrorKey(failure));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form className="auth-form" onSubmit={submit} noValidate>
      <FormAlert message={serverError ? t(serverError) : notice ? t(notice) : ''} />
      <Input type="email" name="email" label={t('auth.email')} placeholder={t('auth.emailPlaceholder')}
        autoComplete="email" maxLength={320} autoFocus value={email}
        onChange={(event) => { setEmail(event.target.value); setError(''); setServerError(''); }}
        error={error && t(error)} />
      <Button type="submit" fullWidth disabled={submitting}>
        {submitting ? t('auth.sending') : t('auth.sendVerificationCode')}
      </Button>
      <p className="auth-switch">{t('auth.haveAccount')}{' '}
        <button type="button" className="auth-link auth-link--strong" onClick={() => onSwitch('login')}>{t('auth.loginLink')}</button>
      </p>
    </form>
  );
}

export default EmailForm;
