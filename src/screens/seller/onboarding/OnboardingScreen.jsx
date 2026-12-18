import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import Button from '../../../components/common/Button';
import Dialog from '../../../components/common/Dialog';
import EmptyState from '../../../components/common/EmptyState';
import Icon from '../../../components/common/Icon';
import { useAuth } from '../../../hooks/useAuth';
import { useLanguage } from '../../../hooks/useLanguage';
import { useSeller } from '../../../hooks/useSeller';
import {
  acceptPolicy,
  completeOnboarding,
  configureShipping,
  getPolicies,
  onboardingProgress,
  savePickupAddress,
  saveTaxProfile,
  startOnboarding,
  submitIdentity,
  updateShopProfile,
} from '../../../services/seller/onboardingService';
import SellerPage from '../components/SellerPage';
import RegistrationNotice from '../components/RegistrationNotice';
import { clearOnboardingDraft, IdentityStep, readOnboardingDraft, PickupStep, PolicyStep, ShippingStep, ShopStep, TaxStep } from './OnboardingSteps';

const STEPS = ['shop', 'pickup', 'shipping', 'tax', 'identity', 'policies'];
// Các bước có form nhập tay -> có nút "Xoá nội dung bước này" và bản nháp tự lưu
const FORM_STEPS = ['shop', 'pickup', 'tax', 'identity'];

const ERROR_KEYS = {
  SHOP_CLOSED: 'seller.registration.SHOP_CLOSED.text',
  SHOP_OWNER_LIMIT_REACHED: 'seller.registration.SHOP_OWNER_LIMIT_REACHED.text',
  SELLER_ALREADY_APPROVED: 'seller.registration.SELLER_ALREADY_APPROVED.text',
  SELLER_ONBOARDING_ACTIVE_EXISTS: 'seller.registration.resumeExisting',
  IDENTITY_LEGAL_NAME_MISMATCH: 'seller.errors.nameMismatch',
  SELLER_TAX_PROFILE_INVALID: 'seller.errors.taxInvalid',
  SELLER_ONBOARDING_INCOMPLETE: 'seller.errors.incomplete',
  SELLER_ONBOARDING_NOT_EDITABLE: 'seller.errors.notEditable',
  SHIPPING_PROVIDER_REQUIRED: 'seller.errors.providerRequired',
};

/**
 * /seller/register — Đăng ký bán hàng (wizard 6 bước, bố cục: danh sách bước bên trái | form bên phải).
 *   1 Thông tin shop  2 Địa chỉ lấy hàng  3 Đơn vị vận chuyển  4 Thông tin thuế  5 Định danh CCCD  6 Chính sách & gửi duyệt
 * Mỗi bước lưu ngay lên backend (PUT tương ứng), nên thoát ra vào lại vẫn còn. Gửi duyệt -> /seller/register/status.
 */
function OnboardingScreen({ onNotify }) {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { onboarding, refreshOnboarding, refreshShops, registrationState } = useSeller();
  const progress = onboardingProgress(onboarding);
  const firstTodo = STEPS.find((step) => !progress[step]) ?? 'policies';
  const [step, setStep] = useState(onboarding ? firstTodo : 'shop');
  const [saving, setSaving] = useState(false);
  const [policies, setPolicies] = useState([]);
  // Bước đang ở chế độ "điền lại" (form bắt đầu trống). Backend không có API xoá hồ sơ: dữ liệu cũ
  // chỉ được thay khi lưu lại bước đó, nên rời trang giữa chừng thì hồ sơ đã lưu vẫn còn nguyên.
  const [blankSteps, setBlankSteps] = useState(() => new Set());
  const [resetKey, setResetKey] = useState(0);
  const [confirmRestart, setConfirmRestart] = useState(false);
  // Bước đang điền lại (form trống, chưa lưu lại) không tính là xong: bỏ dấu tích bên trái và
  // chặn gửi duyệt cho tới khi lưu lại (tránh gửi nhầm dữ liệu cũ mà người dùng định thay).
  // Đơn vị vận chuyển: bỏ hết tích (chưa lưu, nằm trong bản nháp) cũng tính là chưa điền
  const [shippingEmpty, setShippingEmpty] = useState(() => readOnboardingDraft(user, onboarding?.id, 'shipping')?.enabled?.length === 0);
  const unfilled = (key) => blankSteps.has(key) || (key === 'shipping' && shippingEmpty);
  const shownProgress = Object.fromEntries(Object.entries(progress).map(([key, ok]) => [key, ok && !unfilled(key)]));

  const loadPolicies = useCallback(async () => {
    if (onboarding?.id) setPolicies(await getPolicies(onboarding.id));
  }, [onboarding?.id]);

  useEffect(() => {
    if (step === 'policies') loadPolicies().catch(() => {});
  }, [step, loadPolicies]);

  if (registrationState === 'pending') return <Navigate to="/seller/register/status" replace />;
  if (!['available', 'draft'].includes(registrationState)) {
    return <SellerPage title={t('seller.onboarding.title')}><RegistrationNotice /></SellerPage>;
  }
  const editable = !onboarding || ['DRAFT', 'REJECTED'].includes(onboarding.status);
  if (!editable) {
    return (
      <SellerPage title={t('seller.onboarding.title')}>
        <div className="account-card">
          <EmptyState
            icon="doc"
            title={t('seller.onboarding.lockedTitle')}
            text={t('seller.onboarding.lockedText')}
            action={<Button as={Link} to="/seller/register/status">{t('seller.noShop.viewStatus')}</Button>}
          />
        </div>
      </SellerPage>
    );
  }

  // Lưu 1 bước rồi sang bước kế
  const run = async (action, next) => {
    const current = step;
    setSaving(true);
    try {
      await action();
      // Đã lưu lên backend -> bỏ bản nháp + thoát chế độ điền lại của bước này
      clearOnboardingDraft(user, onboarding?.id, current);
      if (current === 'shipping') setShippingEmpty(false);
      setBlankSteps((set) => {
        const copy = new Set(set);
        copy.delete(current);
        return copy;
      });
      await refreshOnboarding();
      onNotify?.('success', t('seller.onboarding.saved'));
      if (next) setStep(next);
    } catch (error) {
      console.error(error);
      if (['SHOP_CLOSED', 'SHOP_OWNER_LIMIT_REACHED', 'SELLER_ALREADY_APPROVED', 'SELLER_ONBOARDING_ACTIVE_EXISTS'].includes(error?.code)) {
        await Promise.allSettled([refreshOnboarding(), refreshShops()]);
      }
      onNotify?.('error', t(ERROR_KEYS[error?.code] ?? 'account.actionError'));
    } finally {
      setSaving(false);
    }
  };

  const nextOf = (current) => STEPS[STEPS.indexOf(current) + 1];
  const backOf = (current) => () => setStep(STEPS[STEPS.indexOf(current) - 1]);
  const id = onboarding?.id;

  // Gửi duyệt: ghi nhận các chính sách đã tích (chưa gửi trước đó) rồi mới hoàn tất hồ sơ
  const submit = async (checkedVersions = []) => {
    setSaving(true);
    try {
      const already = new Set(policies.filter((p) => p.accepted).map((p) => p.version));
      for (const version of checkedVersions) {
        if (!already.has(version)) await acceptPolicy(id, version);
      }
      await completeOnboarding(id);
      await refreshOnboarding();
      onNotify?.('success', t('seller.onboarding.submitted'));
      navigate('/seller/register/status');
    } catch (error) {
      console.error(error);
      onNotify?.('error', t(ERROR_KEYS[error?.code] ?? 'account.actionError'));
    } finally {
      setSaving(false);
    }
  };

  const stepIndex = STEPS.indexOf(step);
  const canClear = FORM_STEPS.includes(step) && (step === 'shop' || Boolean(onboarding));

  // Xoá nội dung bước đang mở: form trống + bỏ bản nháp (dữ liệu đã lưu chỉ bị thay khi bấm lưu)
  const clearStep = () => {
    clearOnboardingDraft(user, onboarding?.id, step);
    setBlankSteps((set) => new Set(set).add(step));
    setResetKey((k) => k + 1);
  };

  // Điền lại từ đầu: mọi bước có form đều trống, quay về bước 1
  const restart = () => {
    FORM_STEPS.forEach((item) => clearOnboardingDraft(user, onboarding?.id, item));
    setBlankSteps(new Set(FORM_STEPS));
    setResetKey((k) => k + 1);
    setStep('shop');
    setConfirmRestart(false);
  };

  return (
    <SellerPage
      title={t('seller.onboarding.title')}
      subtitle={t('seller.onboarding.subtitle')}
      back={{ to: '/seller', label: t('seller.nav.dashboard') }}
    >
      {onboarding?.status === 'REJECTED' && (
        <p className="seller-note seller-note--danger">
          <Icon name="alert" size={18} />
          <span>
            {t('seller.status.rejectedNote')}: <strong>{onboarding.reviewNote}</strong> — {t('seller.onboarding.fixAndResubmit')}
          </span>
        </p>
      )}

      <div className="wizard">
        <ol className="wizard__steps account-card">
          {STEPS.map((item, index) => {
            const done = shownProgress[item];
            const refilling = unfilled(item);
            const reachable = item === 'shop' || Boolean(onboarding);
            return (
              <li key={item}>
                <button
                  type="button"
                  className={`wizard__step ${item === step ? 'wizard__step--active' : ''} ${done ? 'wizard__step--done' : ''} ${refilling ? 'wizard__step--refilling' : ''}`}
                  aria-current={item === step ? 'step' : undefined}
                  disabled={!reachable}
                  onClick={() => setStep(item)}
                >
                  <span className="wizard__num">{done ? <Icon name="check" size={14} /> : index + 1}</span>
                  <span className="wizard__label">
                    {t(`seller.onboarding.steps.${item}`)}
                    <span className="cell-sub">{refilling ? t('seller.onboarding.refilling') : done ? t('seller.onboarding.done') : t(`seller.onboarding.stepHints.${item}`)}</span>
                  </span>
                </button>
              </li>
            );
          })}
          {onboarding && (
            <li className="wizard__restart">
              <button type="button" onClick={() => setConfirmRestart(true)}>
                <Icon name="refresh" size={16} />
                {t('seller.onboarding.restart')}
              </button>
            </li>
          )}
        </ol>

        <section className="account-card wizard__panel" aria-labelledby="wizard-step-title">
          <div className="wizard__head">
            <div>
              <p className="wizard__counter">{t('seller.onboarding.stepOf', { current: stepIndex + 1, total: STEPS.length })}</p>
              <h2 id="wizard-step-title" className="wizard__title">
                {t(`seller.onboarding.steps.${step}`)}
              </h2>
            </div>
            {canClear && (
              <button type="button" className="wizard__clear" onClick={clearStep}>
                <Icon name="trash" size={15} />
                {t('seller.onboarding.clearStep')}
              </button>
            )}
          </div>
          {blankSteps.has(step) && (
            <p className="wizard__draft wizard__draft--info">
              <Icon name="info" size={16} />
              <span>{t('seller.onboarding.blankNote')}</span>
            </p>
          )}
          <div className="wizard__body" key={`${step}-${onboarding?.updatedAt ?? 'new'}-${resetKey}`}>
            {step === 'shop' && (
              <ShopStep
                blank={blankSteps.has('shop')}
                onboarding={onboarding}
                saving={saving}
                onSave={(data) => run(() => (id ? updateShopProfile(id, data) : startOnboarding(data)), 'pickup')}
              />
            )}
            {step === 'pickup' && (
              <PickupStep blank={blankSteps.has('pickup')} onboarding={onboarding} saving={saving} onBack={backOf('pickup')} onSave={(data) => run(() => savePickupAddress(id, data), nextOf('pickup'))} />
            )}
            {step === 'shipping' && (
              <ShippingStep onEmptyChange={setShippingEmpty} onboarding={onboarding} saving={saving} onBack={backOf('shipping')} onSave={(data) => run(() => configureShipping(id, data), nextOf('shipping'))} />
            )}
            {step === 'tax' && (
              <TaxStep blank={blankSteps.has('tax')} onboarding={onboarding} saving={saving} onBack={backOf('tax')} onSave={(data) => run(() => saveTaxProfile(id, data), nextOf('tax'))} />
            )}
            {step === 'identity' && (
              <IdentityStep blank={blankSteps.has('identity')} onboarding={onboarding} saving={saving} onBack={backOf('identity')} onSave={(data) => run(() => submitIdentity(id, data), nextOf('identity'))} />
            )}
            {step === 'policies' && (
              <PolicyStep
                policies={policies}
                progress={shownProgress}
                saving={saving}
                onSubmit={submit}
                onBack={backOf('policies')}
                onGoto={setStep}
              />
            )}
          </div>
        </section>
      </div>

      <Dialog
        open={confirmRestart}
        onClose={() => setConfirmRestart(false)}
        size="sm"
        title={t('seller.onboarding.restartTitle')}
        description={t('seller.onboarding.restartText')}
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmRestart(false)}>
              {t('common.cancel')}
            </Button>
            <Button onClick={restart}>{t('seller.onboarding.restartConfirm')}</Button>
          </>
        }
      />
    </SellerPage>
  );
}

export default OnboardingScreen;
