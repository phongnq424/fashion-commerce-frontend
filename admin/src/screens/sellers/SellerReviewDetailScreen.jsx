import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import Button from '@shared/components/common/Button';
import Dialog from '@shared/components/common/Dialog';
import Icon from '@shared/components/common/Icon';
import StatusBadge from '@shared/components/common/StatusBadge';
import { useLanguage } from '@shared/hooks/useLanguage';
import { decideOnboarding, getOnboarding } from '../../services/platformService';
import { formatDateTime, statusTone } from '@shared/utils/status';
import AdminPage from '../components/AdminPage';
import { ListState, ReasonDialog, useErrorText } from '../components/AdminParts';

// Giấy tờ trong hồ sơ là "key" lưu trữ. Contract cho phép key là URL (http/https) — hoặc link tương đối
// "/api/v1/__mock/uploads/..." khi chạy BE giả — nên hiện thẳng thành ảnh.
const isLink = (value) => typeof value === 'string' && (/^https?:\/\//i.test(value) || value.startsWith('/'));
const isPdf = (value) => /\.pdf($|[?#])/i.test(value ?? '');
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
function DocTile({ label, value, shape = 'card', onOpen }) {
  const { t } = useLanguage();
  const [failed, setFailed] = useState(false);
  const link = isLink(value) ? value : null;

  let body;
  if (!value) {
    body = (
      <span className="doc-tile__empty">
        <Icon name="image" size={26} />
        {t('market.admin.sellerReviews.noImage')}
      </span>
    );
  } else if (link && !failed && !isPdf(link)) {
    body = (
      <button type="button" className="doc-tile__btn" onClick={() => onOpen({ label, src: link })} aria-label={`${label} — ${t('market.admin.sellerReviews.viewFull')}`}>
        <img src={link} alt={label} loading="lazy" onError={() => setFailed(true)} />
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
        {failed ? t('market.admin.sellerReviews.imageError') : link ? 'PDF' : value}
        {link && (
          <a href={link} target="_blank" rel="noreferrer" className="account-link">
            {t('market.admin.sellerReviews.openOriginal')}
          </a>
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
  const [preview, setPreview] = useState(null); // { label, src } ảnh đang phóng to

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
                  <DocTile label={t('market.admin.sellerReviews.front')} value={identity.frontDocumentKey} onOpen={setPreview} />
                  <DocTile label={t('market.admin.sellerReviews.back')} value={identity.backDocumentKey} onOpen={setPreview} />
                  <DocTile label={t('market.admin.sellerReviews.selfie')} value={identity.selfieDocumentKey} shape="portrait" onOpen={setPreview} />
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
                    <DocTile label={t('market.admin.sellerReviews.document')} value={tax.registrationDocumentKey} onOpen={setPreview} />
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
                {policies.map((policy) => <li key={policy}><Icon name="check" size={14} />{policy}</li>)}
              </ul>
            ) : <p className="account-muted">—</p>}
          </section>
        </aside>
      </div>

      <Dialog open={preview !== null} onClose={() => setPreview(null)} title={preview?.label} size="lg"
        footer={preview && <a href={preview.src} target="_blank" rel="noreferrer" className="btn btn--outline btn--sm">{t('market.admin.sellerReviews.openOriginal')}</a>}>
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
