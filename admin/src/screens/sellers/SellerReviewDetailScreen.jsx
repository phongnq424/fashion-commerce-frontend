import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import Button from '@shared/components/common/Button';
import Dialog from '@shared/components/common/Dialog';
import Icon from '@shared/components/common/Icon';
import StatusBadge from '@shared/components/common/StatusBadge';
import { useLanguage } from '@shared/hooks/useLanguage';
import { decideOnboarding, getOnboarding, getOnboardingDocumentUrl } from '../../services/platformService';
import { formatDateTime, statusTone } from '@shared/utils/status';
import { sellerPolicyPage } from '@shared/data/policyContent';
import { SHOP_URL } from '../../constants/shop';
import AdminPage from '../components/AdminPage';
import { ListState, ReasonDialog, useErrorText } from '../components/AdminParts';

// Giấy tờ trong hồ sơ là "key" lưu trữ. Contract cho phép key là URL (http/https) — hoặc link tương đối
// "/api/v1/__mock/uploads/..." khi chạy BE giả — nên hiện thẳng thành ảnh.
const isLink = (value) => typeof value === 'string' && (/^https?:\/\//i.test(value) || value.startsWith('/'));
// BE thật lưu giấy tờ ở Cloudinary chế độ riêng tư: key "cld:private:..." không mở trực tiếp được,
// phải xin link ký tạm (hết hạn sau 60 giây) qua GET /admin/seller-onboardings/{id}/documents/{kind}/url.
const isPrivateKey = (value) => typeof value === 'string' && value.startsWith('cld:private:');
const isPdf = (value) => /\.pdf($|[?#])/i.test(value ?? '');

// Mở tab trước (đúng lúc bấm, để trình duyệt không chặn popup), rồi mới gán link ký vừa xin được.
async function openInNewTab(getUrl) {
  const tab = window.open('', '_blank');
  if (tab) tab.opener = null;
  try {
    const url = await getUrl();
    if (tab) tab.location.href = url;
    else window.open(url, '_blank', 'noopener,noreferrer');
  } catch (error) {
    tab?.close();
    throw error;
  }
}
const normalize = (text) => (text ?? '').normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();

/** Lưới nhãn / giá trị: nhãn nhỏ màu nhạt ở trên, giá trị đậm ở dưới. rows: [{ label, value, wide }] */
function Fields({ rows }) {
  return (
    <dl className="review-fields">
      {rows.map(({ label, value, wide }) => (
        <div key={label} className={`review-fields__item ${wide ? 'review-fields__item--wide' : ''}`}>
          <dt>{label}</dt>
          <dd>{value === null || value === undefined || value === '' ? <span className="review-fields__empty">—</span> : value}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * Ô ảnh giấy tờ (CCCD mặt trước / sau, ảnh chân dung, giấy đăng ký...).
 * Bấm vào ảnh -> mở ảnh lớn. Không có ảnh / ảnh lỗi / file PDF -> ô thông báo + link mở file.
 */
function DocTile({ label, value, kind, resolve, shape = 'card', onOpen, onError }) {
  const { t } = useLanguage();
  const [failed, setFailed] = useState(false);
  const [signed, setSigned] = useState(null); // { key, url } — link ký của key riêng tư hiện tại
  const privateKey = isPrivateKey(value);

  useEffect(() => {
    if (!privateKey) return undefined;
    let active = true;
    resolve(kind)
      .then((media) => active && setSigned({ key: value, url: media?.url ?? null }))
      .catch(() => active && setSigned({ key: value, url: null }));
    return () => {
      active = false;
    };
  }, [privateKey, resolve, kind, value]);

  const pending = privateKey && signed?.key !== value;
  const link = isLink(value) ? value : privateKey && !pending ? signed.url : null;
  const pdf = isPdf(value) || isPdf(link);
  // Link ký chỉ sống 60 giây -> mỗi lần phóng to / mở file xin link mới
  const freshUrl = async () => (privateKey ? (await resolve(kind)).url : link);
  const open = async () => {
    try {
      onOpen({ label, src: await freshUrl(), refresh: privateKey ? freshUrl : null });
    } catch (error) {
      onError?.(error);
    }
  };
  const openOriginal = () => openInNewTab(freshUrl).catch((error) => onError?.(error));

  let body;
  if (!value) {
    body = (
      <span className="doc-tile__empty">
        <Icon name="image" size={26} />
        {t('market.admin.sellerReviews.noImage')}
      </span>
    );
  } else if (pending) {
    body = (
      <span className="doc-tile__empty">
        <Icon name="image" size={26} />
        {t('common.loading')}
      </span>
    );
  } else if (link && !failed && !pdf) {
    body = (
      <button type="button" className="doc-tile__btn" onClick={open} aria-label={`${label} — ${t('market.admin.sellerReviews.viewFull')}`}>
        <img src={link} alt={label} loading={privateKey ? 'eager' : 'lazy'} onError={() => setFailed(true)} />
        <span className="doc-tile__zoom" aria-hidden="true">
          <Icon name="search" size={16} />
          {t('market.admin.sellerReviews.viewFull')}
        </span>
      </button>
    );
  } else {
    body = (
      <span className="doc-tile__empty">
        <Icon name="doc" size={26} />
        {failed || (privateKey && !link) ? t('market.admin.sellerReviews.imageError') : pdf ? 'PDF' : value}
        {(link || privateKey) && (
          <button type="button" className="account-link" onClick={openOriginal}>
            {t('market.admin.sellerReviews.openOriginal')}
          </button>
        )}
      </span>
    );
  }

  return (
    <figure className={`doc-tile doc-tile--${shape}`}>
      <div className="doc-tile__frame">{body}</div>
      <figcaption>{label}</figcaption>
    </figure>
  );
}

/** /seller-reviews/:id (app quản trị) — Xem toàn bộ hồ sơ và Duyệt / Từ chối (POST /admin/seller-onboardings/{id}/decision). */
function SellerReviewDetailScreen({ onNotify }) {
  const { t, language } = useLanguage();
  const { onboardingId } = useParams();
  const navigate = useNavigate();
  const errorText = useErrorText();
  const [row, setRow] = useState(null);
  const [status, setStatus] = useState('loading');
  const [deciding, setDeciding] = useState(null); // 'APPROVED' | 'REJECTED'
  const [preview, setPreview] = useState(null); // { label, src, refresh } ảnh đang phóng to
  const resolveDocument = useCallback((kind) => getOnboardingDocumentUrl(onboardingId, kind), [onboardingId]);
  const documentError = useCallback((error) => onNotify?.('error', errorText(error)), [onNotify, errorText]);
  const docProps = { resolve: resolveDocument, onOpen: setPreview, onError: documentError };

  const load = useCallback(async () => {
    setStatus('loading');
    try {
      setRow(await getOnboarding(onboardingId));
      setStatus('success');
    } catch (error) {
      setStatus(error?.status === 403 ? 'forbidden' : 'error');
    }
  }, [onboardingId]);

  useEffect(() => {
    load();
  }, [load]);

  const decide = async ({ reason }) => {
    try {
      await decideOnboarding(onboardingId, { decision: deciding, note: reason });
      onNotify?.('success', t(deciding === 'APPROVED' ? 'market.admin.sellerReviews.approved' : 'market.admin.sellerReviews.rejected'));
      setDeciding(null);
      navigate('/seller-reviews');
    } catch (error) {
      onNotify?.('error', errorText(error));
    }
  };

  const back = { to: '/seller-reviews', label: t('market.admin.nav.sellerReviews') };
  if (status !== 'success') return <AdminPage title={t('market.admin.sellerReviews.detail')} back={back}><section className="account-card"><ListState status={status} onRetry={load} /></section></AdminPage>;

  const shop = row.shop ?? {};
  const tax = row.taxProfile;
  const identity = row.identityVerification;
  const address = tax?.registeredAddress ?? {};
  const pickups = row.pickupAddresses ?? [];
  const carriers = (row.shippingProviders ?? []).filter((provider) => provider.enabled);
  const policies = row.acceptedPolicyVersions ?? [];
  const taxName = tax?.legalName ?? tax?.legalRepresentativeName;
  // Họ tên trên CCCD so với họ tên khai ở hồ sơ thuế -> gợi ý cho người duyệt
  const nameMatches = identity?.legalName && taxName ? normalize(identity.legalName) === normalize(taxName) : null;
  const partStatus = (value) =>
    value ? <StatusBadge tone={statusTone(value)}>{t(`market.admin.sellerReviews.partStatus.${value}`, { defaultValue: value })}</StatusBadge> : null;
  const businessType = tax?.businessType ? t(`seller.businessTypes.${tax.businessType}.title`, { defaultValue: tax.businessType }) : null;

  return (
    <AdminPage
      title={shop.name ?? t('market.admin.sellerReviews.detail')}
      back={back}
      badge={<StatusBadge tone={statusTone(row.status)}>{t(`seller.onboardingStatus.${row.status}`, { defaultValue: row.status })}</StatusBadge>}
      actions={
        row.status === 'PENDING_REVIEW' && (
          <>
            <Button variant="outline" className="btn--danger-outline" onClick={() => setDeciding('REJECTED')}>{t('market.admin.reject')}</Button>
            <Button onClick={() => setDeciding('APPROVED')}><Icon name="check" size={16} />{t('market.admin.approve')}</Button>
          </>
        )
      }
    >
      {row.reviewNote && <p className="admin-note admin-note--warning"><Icon name="info" size={18} /><span>{row.reviewNote}</span></p>}

      {/* Tóm tắt shop */}
      <section className="account-card review-hero">
        <span className="review-hero__logo" aria-hidden="true">
          {shop.avatarUrl ? <img src={shop.avatarUrl} alt="" /> : (shop.name ?? '?').trim().charAt(0).toUpperCase()}
        </span>
        <div className="review-hero__main">
          <p className="review-hero__name">{shop.name}</p>
          {shop.slug && <p className="review-hero__slug">trendylab.vn/shop/{shop.slug}</p>}
          {shop.description && <p className="review-hero__desc">{shop.description}</p>}
        </div>
        <ul className="review-hero__meta">
          <li><Icon name="mail" size={16} /><span>{shop.email ?? '—'}</span></li>
          <li><Icon name="phone" size={16} /><span>{shop.phone ?? '—'}</span></li>
          <li><Icon name="clock" size={16} /><span>{t('market.admin.sellerReviews.submittedAt')}: {formatDateTime(row.submittedAt, language)}</span></li>
        </ul>
      </section>

      <div className="review-layout">
        <div className="review-layout__main">
          {/* Định danh: ảnh CCCD hiện trực tiếp */}
          <section className="account-card review-card">
            <header className="review-card__head">
              <h2 className="account-card__title admin-section-title"><Icon name="user" size={18} />{t('market.admin.sellerReviews.identity')}</h2>
              {partStatus(identity?.status)}
            </header>
            {identity ? (
              <>
                <Fields rows={[
                  {
                    label: t('market.admin.sellerReviews.idName'),
                    value: identity.legalName && (
                      <span className="review-name">
                        {identity.legalName}
                        {nameMatches === true && <span className="review-match review-match--ok"><Icon name="check" size={14} />{t('market.admin.sellerReviews.nameMatch')}</span>}
                        {nameMatches === false && <span className="review-match review-match--bad"><Icon name="alert" size={14} />{t('market.admin.sellerReviews.nameMismatch')}</span>}
                      </span>
                    ),
                  },
                  { label: t('market.admin.sellerReviews.last4'), value: identity.documentNumberLast4 && <span className="review-mono">•••• •••• {identity.documentNumberLast4}</span> },
                ]} />
                <div className="doc-gallery">
                  <DocTile label={t('market.admin.sellerReviews.front')} value={identity.frontDocumentKey} kind="front" {...docProps} />
                  <DocTile label={t('market.admin.sellerReviews.back')} value={identity.backDocumentKey} kind="back" {...docProps} />
                  <DocTile label={t('market.admin.sellerReviews.selfie')} value={identity.selfieDocumentKey} kind="selfie" shape="portrait" {...docProps} />
                </div>
                <p className="review-hint"><Icon name="shield" size={16} />{t('market.admin.sellerReviews.checkHint')}</p>
              </>
            ) : <p className="account-muted">—</p>}
          </section>

          {/* Thuế */}
          <section className="account-card review-card">
            <header className="review-card__head">
              <h2 className="account-card__title admin-section-title"><Icon name="doc" size={18} />{t('market.admin.sellerReviews.tax')}</h2>
              {partStatus(tax?.status)}
            </header>
            {tax ? (
              <>
                <Fields rows={[
                  { label: t('market.admin.sellerReviews.businessType'), value: businessType && <span className="review-chip">{businessType}</span> },
                  { label: t('seller.fields.taxCode'), value: tax.taxCode && <span className="review-mono">{tax.taxCode}</span> },
                  { label: t('seller.fields.legalName'), value: taxName },
                  { label: t('seller.fields.businessName'), value: tax.businessName },
                  { label: t('seller.fields.registrationNumber'), value: tax.businessRegistrationNumber },
                  { label: t('seller.fields.invoiceEmail'), value: tax.invoiceEmail },
                  { label: t('seller.fields.registeredAddress'), value: [address.addressDetail, address.wardName, address.provinceName].filter(Boolean).join(', '), wide: true },
                ]} />
                {tax.registrationDocumentKey && (
                  <div className="doc-gallery doc-gallery--single">
                    <DocTile label={t('market.admin.sellerReviews.document')} value={tax.registrationDocumentKey} kind="registration" {...docProps} />
                  </div>
                )}
              </>
            ) : <p className="account-muted">—</p>}
          </section>
        </div>

        <aside className="review-layout__side">
          <section className="account-card review-card">
            <h2 className="account-card__title admin-section-title"><Icon name="mapPin" size={18} />{t('market.admin.sellerReviews.pickup')}</h2>
            {pickups.length ? pickups.map((a) => (
              <div key={a.id} className="review-address">
                <p className="review-address__who"><strong>{a.contactName}</strong><span>{a.contactPhone}</span></p>
                <p className="account-muted">{[a.addressDetail, a.wardName, a.provinceName].filter(Boolean).join(', ')}</p>
              </div>
            )) : <p className="account-muted">—</p>}
            <p className="review-subtitle">{t('market.admin.sellerReviews.carriers')}</p>
            {carriers.length ? (
              <ul className="review-chips">
                {carriers.map((provider) => <li key={provider.code} className="review-chip"><Icon name="truck" size={14} />{provider.name}</li>)}
              </ul>
            ) : <p className="account-muted">—</p>}
          </section>

          <section className="account-card review-card">
            <h2 className="account-card__title admin-section-title"><Icon name="shield" size={18} />{t('market.admin.sellerReviews.policies')}</h2>
            {policies.length ? (
              <ul className="review-policies">
                {policies.map((policy) => {
                  const page = sellerPolicyPage(policy);
                  return (
                    <li key={policy}>
                      <Icon name="check" size={14} />
                      {page ? (
                        <span>
                          <a href={`${SHOP_URL}${page.path}`} target="_blank" rel="noreferrer" className="account-link">{t(page.titleKey)}</a>
                          <span className="cell-sub">{policy}</span>
                        </span>
                      ) : policy}
                    </li>
                  );
                })}
              </ul>
            ) : <p className="account-muted">—</p>}
          </section>
        </aside>
      </div>

      <Dialog open={preview !== null} onClose={() => setPreview(null)} title={preview?.label} size="lg"
        footer={preview && (
          <button type="button" className="btn btn--outline btn--sm"
            onClick={() => openInNewTab(preview.refresh ?? (async () => preview.src)).catch(documentError)}>
            {t('market.admin.sellerReviews.openOriginal')}
          </button>
        )}>
        {preview && <img src={preview.src} alt={preview.label} className="doc-preview" />}
      </Dialog>

      <ReasonDialog
        open={deciding !== null}
        title={t(deciding === 'APPROVED' ? 'market.admin.sellerReviews.approveTitle' : 'market.admin.sellerReviews.rejectTitle')}
        confirmLabel={t(deciding === 'APPROVED' ? 'market.admin.approve' : 'market.admin.reject')}
        danger={deciding === 'REJECTED'}
        requireReason={deciding === 'REJECTED'}
        onClose={() => setDeciding(null)}
        onConfirm={decide}
      />
    </AdminPage>
  );
}

export default SellerReviewDetailScreen;
