import { useEffect, useId, useRef, useState } from 'react';
import Button from '../../../components/common/Button';
import Icon from '../../../components/common/Icon';
import Input from '../../../components/common/Input';
import FieldSelect from '../../../components/common/FieldSelect';
import Textarea from '../../../components/common/Textarea';
import ZoomableImage from '../../../components/common/ZoomableImage';
import { STORAGE_KEYS } from '../../../constants/storageKeys';
import { useAuth } from '../../../hooks/useAuth';
import { sellerPolicyPage } from '../../../data/policyContent';
import { useLanguage } from '../../../hooks/useLanguage';
import { getProvinces } from '../../../services/locationService';
import { BUSINESS_TYPES, getOnboardingDocumentUrl, uploadApplicantShopImage, uploadOnboardingDocument } from '../../../services/seller/onboardingService';

// =====================================================================
// 6 BƯỚC ĐĂNG KÝ BÁN HÀNG. Mỗi bước: form riêng, bấm "Lưu & tiếp tục" -> onSave(dữ liệu đúng dạng request backend).
// Quy tắc kiểm tra lấy từ validation của backend (SellerOnboardingDtos.java).
// =====================================================================

const PHONE = /^\+?[0-9]{8,15}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const URL = /^(https?:\/\/|\/)\S+$/i;
const clean = (value) => String(value ?? '').replace(/[\s.]/g, '');

// ---------- Bản nháp form (chưa bấm lưu) ----------
// Lưu trên trình duyệt theo người dùng + hồ sơ + bước: thoát ra / tải lại trang vẫn điền tiếp được.
// Lưu bước thành công -> xoá bản nháp (dữ liệu đã nằm ở backend).
const userKeyOf = (user) => (user ? user.id ?? user.email ?? 'me' : 'guest');
const draftKey = (user, onboardingId, step) => `${STORAGE_KEYS.onboardingDraft}.${userKeyOf(user)}.${onboardingId ?? 'new'}.${step}`;

function readDraft(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export const readOnboardingDraft = (user, onboardingId, step) => readDraft(draftKey(user, onboardingId, step));

export function clearOnboardingDraft(user, onboardingId, step) {
  try {
    localStorage.removeItem(draftKey(user, onboardingId, step));
  } catch {
    /* bỏ qua */
  }
}

// Form trống: chuỗi -> ''; giữ nguyên các lựa chọn mặc định (vd. loại hình kinh doanh)
const blankOf = (initial, keep = []) =>
  Object.fromEntries(Object.entries(initial).map(([key, value]) => [key, keep.includes(key) || typeof value !== 'string' ? value : '']));

/**
 * useState cho form 1 bước, có bản nháp:
 *   initial  giá trị đã lưu trên backend;  blank  đang ở chế độ "điền lại" (bắt đầu từ form trống)
 *   -> { form, setForm, restored, discardDraft }
 */
function useDraftForm(step, onboardingId, initial, { blank = false, keep = [] } = {}) {
  const { user } = useAuth();
  const key = draftKey(user, onboardingId, step);
  const base = useRef(blank ? blankOf(initial, keep) : initial);
  const [state] = useState(() => readDraft(key));
  const [form, setForm] = useState(() => (state ? { ...base.current, ...state } : base.current));
  const [restored, setRestored] = useState(Boolean(state));

  useEffect(() => {
    try {
      if (JSON.stringify(form) === JSON.stringify(base.current)) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify(form));
    } catch {
      /* hết dung lượng / chế độ riêng tư: bỏ qua, form vẫn dùng được */
    }
  }, [form, key]);

  const discardDraft = () => {
    setForm(base.current);
    setRestored(false);
  };
  return { form, setForm, restored, discardDraft };
}

// Thông báo "Đã khôi phục nội dung bạn điền dở" + nút bỏ bản nháp
function DraftNote({ restored, onDiscard }) {
  const { t } = useLanguage();
  if (!restored) return null;
  return (
    <p className="wizard__draft">
      <Icon name="refresh" size={16} />
      <span>{t('seller.onboarding.draftRestored')}</span>
      <button type="button" onClick={onDiscard}>{t('seller.onboarding.draftDiscard')}</button>
    </p>
  );
}

function useProvinces() {
  const [provinces, setProvinces] = useState([]);
  useEffect(() => {
    getProvinces().then(setProvinces).catch(() => setProvinces([]));
  }, []);
  return provinces;
}

// Dòng nhắc "Ô có dấu * là bắt buộc" ở đầu mỗi bước
function RequiredNote() {
  const { t } = useLanguage();
  return (
    <p className="account-muted wizard__required-note">
      <span className="field__required">*</span> {t('market.onboarding.requiredNote')}
    </p>
  );
}

function StepFooter({ saving, onBack, label }) {
  const { t } = useLanguage();
  return (
    <div className="seller-form__actions wizard__footer">
      {onBack && (
        <Button variant="ghost" onClick={onBack}>
          <Icon name="chevronLeft" size={16} />
          {t('seller.onboarding.back')}
        </Button>
      )}
      <Button type="submit" disabled={saving}>
        {saving ? t('common.saving') : label ?? t('seller.onboarding.saveNext')}
      </Button>
    </div>
  );
}

// Chọn ảnh: khung xem trước (bấm để chọn) + nút Tải lên/Đổi ảnh + 1 dòng ghi chú ngắn.
// Ô file gốc của trình duyệt được ẩn đi (vẫn bấm/tab được qua <label>).
function ImageField({ label, hint, value, onChange, error, ratio = 'square', required = false, upload, previewUrl, loadPreview }) {
  const { t } = useLanguage();
  const inputId = useId();
  const [preview, setPreview] = useState('');
  const [busy, setBusy] = useState(false);
  const [uploadError, setUploadError] = useState('');
  useEffect(() => () => { if (preview.startsWith('blob:')) globalThis.URL.revokeObjectURL(preview); }, [preview]);
  const select = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    event.target.value = '';
    if (!['image/jpeg', 'image/png'].includes(file.type) || file.size > 5 * 1024 * 1024) {
      setUploadError(t('seller.imageField.invalid'));
      return;
    }
    setBusy(true);
    setUploadError('');
    try {
      const result = await upload(file);
      onChange(result.storageKey);
      setPreview(result.url || globalThis.URL.createObjectURL(file));
    } catch (cause) {
      setUploadError(cause?.message || t('seller.imageField.uploadError'));
    } finally {
      setBusy(false);
    }
  };
  const src = preview || previewUrl || (URL.test(value ?? '') ? value : '');
  const viewSaved = async () => {
    setBusy(true);
    setUploadError('');
    try {
      const result = await loadPreview();
      setPreview(result.url);
    } catch (cause) {
      setUploadError(cause?.message || t('seller.imageField.previewError'));
    } finally {
      setBusy(false);
    }
  };
  // Giấy tờ đã lưu là ảnh RIÊNG TƯ (link ký chỉ sống 60 giây): tự xin link để hiện ảnh xem trước,
  // và mỗi lần phóng to xin link mới.
  const savedPrivate = Boolean(loadPreview && value && !URL.test(value) && !preview.startsWith('blob:'));
  const savedResolve = savedPrivate ? async () => (await loadPreview())?.url : undefined;
  useEffect(() => {
    if (!loadPreview || !value || URL.test(value) || preview || previewUrl) return undefined;
    let active = true;
    loadPreview()
      .then((result) => active && result?.url && setPreview(result.url))
      .catch(() => {}); // không lấy được -> vẫn còn nút "Xem ảnh đã lưu" để thử lại
    return () => {
      active = false;
    };
    // loadPreview là hàm viết thẳng ở trang cha; chỉ tự tải lại khi đổi ảnh
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  const hasImage = Boolean(value || src);
  const message = error || uploadError;
  return (
    <div className={`image-field image-field--${ratio}${message ? ' is-error' : ''}`}>
      <span className="field__label" id={`${inputId}-label`}>
        {label}
        {required && <span className="field__required"> *</span>}
      </span>
      <div className="image-field__body">
        {src ? (
          // Đã có ảnh: bấm ảnh -> phóng to (đổi ảnh bằng nút "Đổi ảnh" bên cạnh)
          <div className={`image-field__preview image-field__preview--${ratio}${busy ? ' is-busy' : ''}`}>
            <ZoomableImage key={src} src={src} alt={label} resolve={savedResolve} />
            {busy && <span className="image-field__spinner" aria-hidden="true" />}
          </div>
        ) : (
          <label htmlFor={inputId} className={`image-field__preview image-field__preview--${ratio}${busy ? ' is-busy' : ''}`} title={hasImage ? t('seller.imageField.change') : t('seller.imageField.choose')}>
            <Icon name="image" size={22} />
            {busy && <span className="image-field__spinner" aria-hidden="true" />}
          </label>
        )}
        <div className="image-field__side">
          <label htmlFor={inputId} className="btn btn--outline btn--sm image-field__pick" aria-disabled={busy}>
            <Icon name="upload" size={14} />
            {busy ? t('seller.imageField.uploading') : hasImage ? t('seller.imageField.change') : t('seller.imageField.choose')}
          </label>
          <span className="image-field__hint">
            {hasImage && !busy ? (
              <>
                <Icon name="check" size={12} />
                {t('seller.imageField.selected')}
              </>
            ) : (
              hint || t('seller.imageField.hint')
            )}
          </span>
          {loadPreview && value && !src && (
            <button type="button" className="image-field__view" disabled={busy} onClick={viewSaved}>
              {t('seller.imageField.viewSaved')}
            </button>
          )}
        </div>
        <input
          id={inputId}
          className="image-field__input"
          type="file"
          accept="image/jpeg,image/png"
          onChange={select}
          disabled={busy}
          aria-labelledby={`${inputId}-label`}
        />
      </div>
      {message && <span className="field__error">{message}</span>}
    </div>
  );
}

export { ImageField };

// ---------- Bước 1: Thông tin shop ----------
export function ShopStep({ onboarding, saving, onSave, blank }) {
  const { t } = useLanguage();
  const shop = onboarding?.shop;
  const { form, setForm, restored, discardDraft } = useDraftForm('shop', onboarding?.id, {
    name: shop?.name ?? '',
    email: shop?.email ?? '',
    phone: shop?.phone ?? '',
    avatarKey: shop?.avatarKey ?? '',
    coverKey: shop?.coverKey ?? '',
    description: shop?.description ?? '',
  }, { blank });
  const [errors, setErrors] = useState({});
  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));

  const submit = (event) => {
    event.preventDefault();
    const next = {};
    if (!form.name.trim()) next.name = t('seller.errors.required');
    if (!EMAIL.test(form.email.trim())) next.email = t('seller.errors.email');
    if (!PHONE.test(clean(form.phone))) next.phone = t('seller.errors.phone');
    if (form.avatarKey && !URL.test(form.avatarKey) && !form.avatarKey.startsWith('cld:public:')) next.avatarKey = t('seller.errors.url');
    if (form.coverKey && !URL.test(form.coverKey) && !form.coverKey.startsWith('cld:public:')) next.coverKey = t('seller.errors.url');
    setErrors(next);
    if (Object.keys(next).length === 0) onSave({ ...form, phone: clean(form.phone) });
  };

  return (
    <form className="seller-form" onSubmit={submit} noValidate>
      <DraftNote restored={restored} onDiscard={discardDraft} />
      <RequiredNote />
      <Input required label={t('seller.fields.shopName')} value={form.name} maxLength={160} onChange={(e) => set('name')(e.target.value)} error={errors.name} />
      <div className="seller-form__row">
        <Input required label={t('seller.fields.email')} type="email" value={form.email} onChange={(e) => set('email')(e.target.value)} error={errors.email} />
        <Input required label={t('seller.fields.phone')} inputMode="tel" value={form.phone} onChange={(e) => set('phone')(e.target.value)} error={errors.phone} />
      </div>
      <div className="seller-form__row">
        <ImageField label={t('seller.fields.avatar')} hint={t('seller.fields.imageHint')} value={form.avatarKey} onChange={set('avatarKey')} error={errors.avatarKey} previewUrl={form.avatarKey && form.avatarKey === shop?.avatarKey ? shop?.avatarUrl : undefined} upload={(file) => uploadApplicantShopImage('logo', file)} />
        <ImageField label={t('seller.fields.cover')} hint={t('seller.fields.imageHint')} value={form.coverKey} onChange={set('coverKey')} error={errors.coverKey} ratio="wide" previewUrl={form.coverKey && form.coverKey === shop?.coverKey ? shop?.coverUrl : undefined} upload={(file) => uploadApplicantShopImage('banner', file)} />
      </div>
      <Textarea label={t('seller.fields.description')} value={form.description} maxLength={5000} rows={4} onChange={(e) => set('description')(e.target.value)} />
      <StepFooter saving={saving} />
    </form>
  );
}

// ---------- Bước 2: Địa chỉ lấy hàng ----------
export function PickupStep({ onboarding, saving, onSave, onBack, blank }) {
  const { t } = useLanguage();
  const provinces = useProvinces();
  const current = onboarding?.pickupAddresses?.[0];
  const { form, setForm, restored, discardDraft } = useDraftForm('pickup', onboarding?.id, {
    contactName: current?.contactName ?? '',
    contactPhone: current?.contactPhone ?? onboarding?.shop?.phone ?? '',
    provinceCode: current?.provinceCode ?? '',
    provinceName: current?.provinceName ?? '',
    wardName: current?.wardName ?? '',
    addressDetail: current?.addressDetail ?? '',
  }, { blank });
  const [errors, setErrors] = useState({});
  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));

  const submit = (event) => {
    event.preventDefault();
    const next = {};
    if (!form.contactName.trim()) next.contactName = t('seller.errors.required');
    if (!PHONE.test(clean(form.contactPhone))) next.contactPhone = t('seller.errors.phone');
    if (!form.provinceName) next.provinceName = t('seller.errors.required');
    if (!form.wardName.trim()) next.wardName = t('seller.errors.required');
    if (!form.addressDetail.trim()) next.addressDetail = t('seller.errors.required');
    setErrors(next);
    if (Object.keys(next).length === 0) onSave({ ...form, contactPhone: clean(form.contactPhone), wardCode: null, defaultPickup: true });
  };

  return (
    <form className="seller-form" onSubmit={submit} noValidate>
      <DraftNote restored={restored} onDiscard={discardDraft} />
      <p className="seller-note">
        <Icon name="info" size={18} />
        <span>{t('seller.onboarding.pickupNote')}</span>
      </p>
      <RequiredNote />
      <div className="seller-form__row">
        <Input required label={t('seller.fields.contactName')} placeholder={t('market.onboarding.placeholders.contactName')} value={form.contactName} onChange={(e) => set('contactName')(e.target.value)} error={errors.contactName} />
        <Input required label={t('seller.fields.phone')} inputMode="tel" value={form.contactPhone} onChange={(e) => set('contactPhone')(e.target.value)} error={errors.contactPhone} />
      </div>
      <div className="seller-form__row">
        <FieldSelect
          required
          label={t('seller.fields.province')}
          placeholder={t('addresses.choose')}
          options={provinces}
          value={provinces.find((p) => p.name === form.provinceName)?.id ?? ''}
          onChange={(id) => {
            const province = provinces.find((p) => p.id === id);
            setForm((f) => ({ ...f, provinceCode: id, provinceName: province?.name ?? '' }));
          }}
          error={errors.provinceName}
        />
        <Input required label={t('seller.fields.ward')} placeholder={t('market.onboarding.placeholders.ward')} value={form.wardName} onChange={(e) => set('wardName')(e.target.value)} error={errors.wardName} />
      </div>
      <Input required label={t('seller.fields.addressDetail')} placeholder={t('market.onboarding.placeholders.addressDetail')} value={form.addressDetail} onChange={(e) => set('addressDetail')(e.target.value)} error={errors.addressDetail} />
      <StepFooter saving={saving} onBack={onBack} />
    </form>
  );
}

// ---------- Bước 3: Đơn vị vận chuyển ----------
// onEmptyChange(true/false): báo cho màn hình cha khi bỏ hết lựa chọn -> cột bước bỏ dấu "đã xong"
export function ShippingStep({ onboarding, saving, onSave, onBack, onEmptyChange }) {
  const { t } = useLanguage();
  // Lựa chọn chưa lưu được giữ trong bản nháp: bỏ tích rồi chuyển bước, quay lại vẫn thấy đúng như lúc rời đi
  const { form, setForm, restored, discardDraft } = useDraftForm('shipping', onboarding.id, {
    enabled: onboarding.shippingProviders.filter((p) => p.enabled).map((p) => p.code),
  });
  const enabled = new Set(form.enabled);
  const toggle = (code) => {
    const next = new Set(enabled);
    if (next.has(code)) next.delete(code);
    else next.add(code);
    setForm({ enabled: [...next] });
    onEmptyChange?.(next.size === 0);
  };
  const discard = () => {
    discardDraft();
    onEmptyChange?.(onboarding.shippingProviders.every((p) => !p.enabled));
  };
  const [error, setError] = useState('');
  const pickup = onboarding.pickupAddresses[0];

  const submit = (event) => {
    event.preventDefault();
    if (!pickup) return setError(t('seller.onboarding.needPickup'));
    if (enabled.size === 0) return setError(t('seller.errors.providerRequired'));
    setError('');
    onSave({ pickupAddressId: pickup.id, providers: onboarding.shippingProviders.map((p) => ({ providerCode: p.code, enabled: enabled.has(p.code) })) });
  };

  return (
    <form className="seller-form" onSubmit={submit} noValidate>
      <DraftNote restored={restored} onDiscard={discard} />
      <p className="account-muted">
        {t('seller.onboarding.shippingNote')} <span className="field__required">*</span> {t('market.onboarding.chooseOneCarrier')}
      </p>
      <div className="check-cards">
        {onboarding.shippingProviders.map((provider) => (
          <label key={provider.code} className="check-card">
            <input
              type="checkbox"
              checked={enabled.has(provider.code)}
              disabled={!provider.available}
              onChange={() => toggle(provider.code)}
            />
            <span className="check-card__text">
              <strong>{provider.name}</strong>
              <span className="account-muted">{provider.description}</span>
            </span>
          </label>
        ))}
      </div>
      {error && (
        <p className="field__error" role="alert">
          <Icon name="alert" size={16} />
          {error}
        </p>
      )}
      <StepFooter saving={saving} onBack={onBack} />
    </form>
  );
}

// ---------- Bước 4: Thông tin thuế ----------
export function TaxStep({ onboarding, saving, onSave, onBack, blank }) {
  const { t } = useLanguage();
  const provinces = useProvinces();
  const tax = onboarding.taxProfile;
  const { form, setForm, restored, discardDraft } = useDraftForm('tax', onboarding.id, {
    businessType: tax?.businessType ?? 'INDIVIDUAL',
    legalName: tax?.legalName ?? '',
    businessName: tax?.businessName ?? '',
    legalRepresentativeName: tax?.legalRepresentativeName ?? '',
    taxCode: tax?.taxCode ?? '',
    businessRegistrationNumber: tax?.businessRegistrationNumber ?? '',
    issuedDate: tax?.issuedDate ?? '',
    issuedBy: tax?.issuedBy ?? '',
    provinceName: tax?.registeredAddress?.provinceName ?? onboarding.pickupAddresses[0]?.provinceName ?? '',
    wardName: tax?.registeredAddress?.wardName ?? onboarding.pickupAddresses[0]?.wardName ?? '',
    addressDetail: tax?.registeredAddress?.addressDetail ?? onboarding.pickupAddresses[0]?.addressDetail ?? '',
    invoiceEmail: tax?.invoiceEmail ?? onboarding.shop?.email ?? '',
    registrationDocumentKey: tax?.registrationDocumentKey ?? '',
  }, { blank, keep: ['businessType'] });
  const [errors, setErrors] = useState({});
  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));
  const type = form.businessType;
  const business = type !== 'INDIVIDUAL';

  const submit = (event) => {
    event.preventDefault();
    const next = {};
    const need = (key) => {
      if (!String(form[key] ?? '').trim()) next[key] = t('seller.errors.required');
    };
    if (type === 'ENTERPRISE') need('legalRepresentativeName');
    else need('legalName');
    if (business) ['businessName', 'businessRegistrationNumber', 'issuedDate', 'issuedBy', 'registrationDocumentKey'].forEach(need);
    if (!/^[0-9A-Za-z-]{8,32}$/.test(form.taxCode.trim())) next.taxCode = t('seller.errors.taxCode');
    if (!EMAIL.test(form.invoiceEmail.trim())) next.invoiceEmail = t('seller.errors.email');
    ['provinceName', 'wardName', 'addressDetail'].forEach(need);
    setErrors(next);
    if (Object.keys(next).length) return;
    const opt = (value) => (business && String(value ?? '').trim() ? String(value).trim() : null);
    onSave({
      businessType: type,
      legalName: type === 'ENTERPRISE' ? null : form.legalName.trim(),
      businessName: opt(form.businessName),
      legalRepresentativeName: type === 'ENTERPRISE' ? form.legalRepresentativeName.trim() : null,
      taxCode: form.taxCode.trim(),
      businessRegistrationNumber: opt(form.businessRegistrationNumber),
      issuedDate: business ? form.issuedDate : null,
      issuedBy: opt(form.issuedBy),
      registeredAddress: { provinceCode: null, provinceName: form.provinceName, wardCode: null, wardName: form.wardName.trim(), addressDetail: form.addressDetail.trim() },
      invoiceEmail: form.invoiceEmail.trim(),
      registrationDocumentKey: opt(form.registrationDocumentKey),
    });
  };

  return (
    <form className="seller-form" onSubmit={submit} noValidate>
      <DraftNote restored={restored} onDiscard={discardDraft} />
      <RequiredNote />
      <fieldset className="check-cards check-cards--row">
        <legend className="field__label">
          {t('seller.fields.businessType')}
          <span className="field__required" aria-hidden="true"> *</span>
        </legend>
        {BUSINESS_TYPES.map((value) => (
          <label key={value} className="check-card">
            <input type="radio" name="business-type" checked={type === value} onChange={() => set('businessType')(value)} />
            <span className="check-card__text">
              <strong>{t(`seller.businessTypes.${value}.title`)}</strong>
              <span className="account-muted">{t(`seller.businessTypes.${value}.hint`)}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <div className="seller-form__row">
        {type === 'ENTERPRISE' ? (
          <Input required label={t('seller.fields.legalRepresentative')} value={form.legalRepresentativeName} onChange={(e) => set('legalRepresentativeName')(e.target.value)} error={errors.legalRepresentativeName} />
        ) : (
          <Input required label={t(type === 'INDIVIDUAL' ? 'seller.fields.legalName' : 'seller.fields.householdOwner')} value={form.legalName} onChange={(e) => set('legalName')(e.target.value)} error={errors.legalName} />
        )}
        <Input required label={t('seller.fields.taxCode')} value={form.taxCode} onChange={(e) => set('taxCode')(e.target.value)} error={errors.taxCode} hint={t('seller.fields.taxCodeHint')} />
      </div>
      {business && (
        <>
          <div className="seller-form__row">
            <Input required label={t('seller.fields.businessName')} value={form.businessName} onChange={(e) => set('businessName')(e.target.value)} error={errors.businessName} />
            <Input required label={t('seller.fields.registrationNumber')} value={form.businessRegistrationNumber} onChange={(e) => set('businessRegistrationNumber')(e.target.value)} error={errors.businessRegistrationNumber} />
          </div>
          <div className="seller-form__row">
            <Input required label={t('seller.fields.issuedDate')} type="date" value={form.issuedDate} onChange={(e) => set('issuedDate')(e.target.value)} error={errors.issuedDate} />
            <Input required label={t('seller.fields.issuedBy')} value={form.issuedBy} onChange={(e) => set('issuedBy')(e.target.value)} error={errors.issuedBy} />
          </div>
          <ImageField required label={t('seller.fields.registrationDocument')} hint={t('seller.fields.imageHint')} value={form.registrationDocumentKey} onChange={set('registrationDocumentKey')} error={errors.registrationDocumentKey} ratio="wide" upload={(file) => uploadOnboardingDocument(onboarding.id, 'registration', file)} loadPreview={() => getOnboardingDocumentUrl(onboarding.id, 'registration')} />
        </>
      )}
      <h3 className="wizard__section-title">{t('seller.fields.registeredAddress')}</h3>
      <div className="seller-form__row">
        <FieldSelect
          required
          label={t('seller.fields.province')}
          placeholder={t('addresses.choose')}
          options={provinces}
          value={provinces.find((p) => p.name === form.provinceName)?.id ?? ''}
          onChange={(id) => set('provinceName')(provinces.find((p) => p.id === id)?.name ?? '')}
          error={errors.provinceName}
        />
        <Input required label={t('seller.fields.ward')} placeholder={t('market.onboarding.placeholders.ward')} value={form.wardName} onChange={(e) => set('wardName')(e.target.value)} error={errors.wardName} />
      </div>
      <Input required label={t('seller.fields.addressDetail')} placeholder={t('market.onboarding.placeholders.addressDetail')} value={form.addressDetail} onChange={(e) => set('addressDetail')(e.target.value)} error={errors.addressDetail} />
      <Input required label={t('seller.fields.invoiceEmail')} type="email" value={form.invoiceEmail} onChange={(e) => set('invoiceEmail')(e.target.value)} error={errors.invoiceEmail} />
      <StepFooter saving={saving} onBack={onBack} />
    </form>
  );
}

// ---------- Bước 5: Định danh CCCD ----------
export function IdentityStep({ onboarding, saving, onSave, onBack, blank }) {
  const { t } = useLanguage();
  const tax = onboarding.taxProfile;
  const expected = tax ? (tax.businessType === 'ENTERPRISE' ? tax.legalRepresentativeName : tax.legalName) : '';
  const id = onboarding.identityVerification;
  const { form, setForm, restored, discardDraft } = useDraftForm('identity', onboarding.id, {
    legalName: id?.legalName ?? expected ?? '',
    documentNumberLast4: id?.documentNumberLast4 ?? '',
    frontDocumentKey: id?.frontDocumentKey ?? '',
    backDocumentKey: id?.backDocumentKey ?? '',
    selfieDocumentKey: id?.selfieDocumentKey ?? '',
  }, { blank });
  const [errors, setErrors] = useState({});
  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));

  const submit = (event) => {
    event.preventDefault();
    const next = {};
    if (!form.legalName.trim()) next.legalName = t('seller.errors.required');
    if (!/^[0-9]{4}$/.test(form.documentNumberLast4)) next.documentNumberLast4 = t('seller.errors.last4');
    ['frontDocumentKey', 'backDocumentKey', 'selfieDocumentKey'].forEach((key) => {
      if (!form[key]?.startsWith('cld:private:')) next[key] = t('seller.errors.required');
    });
    setErrors(next);
    if (Object.keys(next).length === 0) onSave({ ...form, legalName: form.legalName.trim() });
  };

  if (!tax) {
    return (
      <p className="seller-note seller-note--warning">
        <Icon name="alert" size={18} />
        <span>{t('seller.onboarding.needTax')}</span>
      </p>
    );
  }

  return (
    <form className="seller-form" onSubmit={submit} noValidate>
      <DraftNote restored={restored} onDiscard={discardDraft} />
      <p className="seller-note">
        <Icon name="shield" size={18} />
        <span>{t('seller.onboarding.identityNote', { name: expected })}</span>
      </p>
      <RequiredNote />
      <div className="seller-form__row">
        <Input required label={t('seller.fields.idName')} value={form.legalName} onChange={(e) => set('legalName')(e.target.value)} error={errors.legalName} />
        <Input required label={t('seller.fields.idLast4')} inputMode="numeric" maxLength={4} value={form.documentNumberLast4} onChange={(e) => set('documentNumberLast4')(e.target.value.replace(/\D/g, ''))} error={errors.documentNumberLast4} hint={t('seller.fields.idLast4Hint')} />
      </div>
      <h3 className="wizard__section-title">{t('market.onboarding.idImages')}</h3>
      {/* Mỗi ảnh 1 hàng: ô link + khung xem trước CÙNG kích thước, cao bằng ô nhập -> 3 hàng thẳng nhau */}
      <div className="image-field-list">
        <ImageField required label={t('seller.fields.idFront')} value={form.frontDocumentKey} onChange={set('frontDocumentKey')} error={errors.frontDocumentKey} ratio="card" upload={(file) => uploadOnboardingDocument(onboarding.id, 'front', file)} loadPreview={() => getOnboardingDocumentUrl(onboarding.id, 'front')} />
        <ImageField required label={t('seller.fields.idBack')} value={form.backDocumentKey} onChange={set('backDocumentKey')} error={errors.backDocumentKey} ratio="card" upload={(file) => uploadOnboardingDocument(onboarding.id, 'back', file)} loadPreview={() => getOnboardingDocumentUrl(onboarding.id, 'back')} />
        <ImageField required label={t('seller.fields.selfie')} value={form.selfieDocumentKey} onChange={set('selfieDocumentKey')} error={errors.selfieDocumentKey} ratio="card" upload={(file) => uploadOnboardingDocument(onboarding.id, 'selfie', file)} loadPreview={() => getOnboardingDocumentUrl(onboarding.id, 'selfie')} />
      </div>
      <StepFooter saving={saving} onBack={onBack} />
    </form>
  );
}

// ---------- Bước 6: Chính sách & gửi duyệt ----------
// Tích / bỏ tích tự do. Chỉ khi bấm "Gửi hồ sơ duyệt" mới gửi các chính sách đã tích lên Backend
// (POST policy-acceptances, Backend không có API rút lại đồng ý) rồi mới gửi duyệt.
export function PolicyStep({ policies, progress, saving, onSubmit, onBack, onGoto }) {
  const { t } = useLanguage();
  const [checked, setChecked] = useState(() => new Set(policies.filter((p) => p.accepted).map((p) => p.version)));
  // Danh sách chính sách tải xong sau khi mở bước -> lấy lại các mục đã đồng ý trước đó
  useEffect(() => {
    setChecked((current) => new Set([...current, ...policies.filter((p) => p.accepted).map((p) => p.version)]));
  }, [policies]);
  const missing = Object.entries(progress).filter(([step, ok]) => !ok && step !== 'policies').map(([step]) => step);
  const requiredOk = policies.filter((p) => p.required).every((p) => checked.has(p.version));
  const toggle = (version) =>
    setChecked((current) => {
      const next = new Set(current);
      if (next.has(version)) next.delete(version);
      else next.add(version);
      return next;
    });

  return (
    <div className="seller-form">
      <p className="account-muted">
        {t('market.onboarding.policyHint')} <span className="field__required">*</span> {t('market.onboarding.policyRequired')}
      </p>
      <div className="check-cards">
        {policies.map((policy) => (
          <label key={policy.version} className="check-card">
            <input type="checkbox" checked={checked.has(policy.version)} disabled={saving} onChange={() => toggle(policy.version)} />
            <span className="check-card__text">
              <strong>
                {policy.title}
                {policy.required && <span className="field__required"> *</span>}
                {!policy.required && <span className="account-muted"> ({t('market.onboarding.optional')})</span>}
              </strong>
              <span className="account-muted">{t('seller.onboarding.policyVersion', { version: policy.version })}</span>
              {sellerPolicyPage(policy.version) && (
                <a href={sellerPolicyPage(policy.version).path} target="_blank" rel="noreferrer" className="account-link">
                  {t('policies.read')}
                </a>
              )}
            </span>
          </label>
        ))}
      </div>
      {!requiredOk && policies.length > 0 && (
        <p className="field__error" role="alert">
          <Icon name="alert" size={16} />
          {t('market.onboarding.acceptRequired')}
        </p>
      )}
      {missing.length > 0 && (
        <div className="seller-note seller-note--warning">
          <Icon name="alert" size={18} />
          <span>
            {t('seller.onboarding.missing')}{' '}
            {missing.map((step, i) => (
              <span key={step}>
                {i > 0 && ', '}
                <button type="button" className="text-btn" onClick={() => onGoto(step)}>
                  {t(`seller.onboarding.steps.${step}`)}
                </button>
              </span>
            ))}
          </span>
        </div>
      )}
      <div className="seller-form__actions wizard__footer">
        <Button variant="ghost" onClick={onBack}>
          <Icon name="chevronLeft" size={16} />
          {t('seller.onboarding.back')}
        </Button>
        <Button onClick={() => onSubmit([...checked])} disabled={saving || missing.length > 0 || !requiredOk}>
          {saving ? t('common.saving') : t('seller.onboarding.submit')}
        </Button>
      </div>
    </div>
  );
}
