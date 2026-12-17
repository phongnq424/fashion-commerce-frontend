import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import Icon from '@shared/components/common/Icon';
import StatusBadge from '@shared/components/common/StatusBadge';
import { useLanguage } from '@shared/hooks/useLanguage';
import { getOrder } from '../../services/platformService';
import { formatAddressLine } from '@shared/services/addressService';
import { formatPrice } from '@shared/utils/format';
import { formatDateTime, formatOptions, statusTone } from '@shared/utils/status';
import AdminPage from '../components/AdminPage';
import { ListState, ShopCell, useShopDirectory } from '../components/AdminParts';
import './AdminOrderDetailScreen.css';

/**
 * /admin/orders/:orderId — Chi tiết đơn (GET /admin/orders/{id}).
 *   [ Tóm tắt: ngày đặt | thanh toán | trạng thái thanh toán | số shop | tổng tiền ]
 *   [ Đơn con theo shop (hàng + phí ship + giảm giá) ][ Người mua + Thanh toán ]
 */
function AdminOrderDetailScreen() {
  const { t, language } = useLanguage();
  const { orderId } = useParams();
  const [data, setData] = useState(null);
  const [status, setStatus] = useState('loading');
  const shops = useShopDirectory();
  const price = (v) => formatPrice(v ?? 0, language);

  const load = useCallback(async () => {
    setStatus('loading');
    try {
      setData(await getOrder(orderId));
      setStatus('success');
    } catch (error) {
      setStatus(error?.status === 403 ? 'forbidden' : 'error');
    }
  }, [orderId]);

  useEffect(() => {
    load();
  }, [load]);

  const back = { to: '/orders', label: t('market.admin.nav.orders') };
  if (status !== 'success') return <AdminPage title={t('market.admin.orders.title')} back={back}><section className="account-card"><ListState status={status} onRetry={load} /></section></AdminPage>;

  const order = data.order;
  const paymentStatus = order.payment?.status;
  const recipient = order.recipient ?? {};
  const itemCount = order.shops.reduce((sum, shop) => sum + shop.items.reduce((n, item) => n + item.quantity, 0), 0);

  return (
    <AdminPage
      title={order.orderNumber}
      back={back}
      badge={<StatusBadge tone={statusTone(order.status)}>{t(`orderStatus.${order.status}`, { defaultValue: order.status })}</StatusBadge>}
    >
      {/* Tóm tắt đơn: các chỉ số chính ngang hàng, tổng tiền nổi bật ở ô cuối */}
      <dl className="account-card order-facts">
        <Fact icon="calendar" label={t('seller.orders.columns.placedAt')}>{formatDateTime(order.placedAt, language)}</Fact>
        <Fact icon="card" label={t('checkout.stepPayment')}>
          {t(`market.paymentMethods.${order.paymentMethod}`, { defaultValue: order.paymentMethod })}
        </Fact>
        <Fact icon="wallet" label={t('market.admin.orders.paymentStatus')}>
          {paymentStatus ? (
            <StatusBadge tone={statusTone(paymentStatus)}>{t(`paymentStatus.${paymentStatus}`, { defaultValue: paymentStatus })}</StatusBadge>
          ) : (
            '—'
          )}
        </Fact>
        <Fact icon="store" label={t('admin.platform.shopRef.shopOrders')}>
          {order.shops.length} · {t('market.admin.orders.itemCount', { count: itemCount })}
        </Fact>
        <Fact icon="receipt" label={t('checkout.total')} total>{price(order.grandTotalMinor)}</Fact>
      </dl>

      <div className="admin-detail order-detail">
        <div className="admin-detail__main">
          {order.shops.length > 1 && (
            <p className="order-note">
              <Icon name="info" size={16} />
              <span>{t('admin.platform.shopRef.splitNote', { count: order.shops.length })}</span>
            </p>
          )}

          {order.shops.map((shop) => (
            <section key={shop.id} className="account-card order-shop">
              <header className="order-shop__head">
                <ShopCell shopId={shop.shopId} shops={shops} />
                <div className="order-shop__code">
                  <span className="order-shop__code-label">{t('admin.platform.shopRef.subOrder')}</span>
                  <code>{shop.shopOrderNumber}</code>
                  <StatusBadge tone={statusTone(shop.status)}>{t(`shopOrderStatus.${shop.status}`, { defaultValue: shop.status })}</StatusBadge>
                </div>
              </header>

              <ul className="order-items">
                {shop.items.map((item) => (
                  <li key={item.id} className="order-item">
                    <span className="order-item__thumb">
                      {item.imageUrl ? <img src={item.imageUrl} alt="" loading="lazy" /> : <Icon name="hanger" size={20} />}
                    </span>
                    <div className="order-item__info">
                      <p className="order-item__name">{item.productName}</p>
                      <p className="order-item__meta">
                        {[formatOptions(item.options), item.sellerSku && `SKU ${item.sellerSku}`].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                    <span className="order-item__qty">
                      {price(item.unitPriceMinor)} × {item.quantity}
                    </span>
                    <strong className="order-item__total">{price(item.lineTotalMinor)}</strong>
                  </li>
                ))}
              </ul>

              <dl className="order-shop__foot">
                <div><dt>{t('checkout.subtotal')}</dt><dd>{price(shop.itemsSubtotalMinor)}</dd></div>
                <div><dt>{t('checkout.shippingFee')}</dt><dd>{price(shop.shippingFeeMinor)}</dd></div>
                {shop.discountTotalMinor > 0 && (
                  <div className="is-discount"><dt>{t('market.checkout.shopDiscount')}</dt><dd>−{price(shop.discountTotalMinor)}</dd></div>
                )}
                <div className="is-total"><dt>{t('checkout.total')}</dt><dd>{price(shop.totalMinor)}</dd></div>
              </dl>
            </section>
          ))}
        </div>

        <aside className="admin-detail__side">
          <section className="account-card">
            <h2 className="account-card__title admin-section-title"><Icon name="user" size={18} />{t('market.admin.orders.buyer')}</h2>
            <ul className="order-contact">
              <li><Icon name="mail" size={16} /><span>{data.buyerEmail ?? '—'}</span></li>
              <li><Icon name="user" size={16} /><span><strong>{recipient.recipientName ?? '—'}</strong></span></li>
              <li><Icon name="phone" size={16} /><span>{recipient.recipientPhone ?? '—'}</span></li>
              <li><Icon name="mapPin" size={16} /><span>{formatAddressLine(recipient) || '—'}</span></li>
            </ul>
            {order.buyerNote && (
              <p className="order-buyer-note">
                <Icon name="chat" size={16} />
                <span>“{order.buyerNote}”</span>
              </p>
            )}
          </section>

          <section className="account-card">
            <h2 className="account-card__title admin-section-title"><Icon name="card" size={18} />{t('market.admin.orders.payment')}</h2>
            <dl className="order-money">
              <div><dt>{t('checkout.subtotal')}</dt><dd>{price(order.itemsSubtotalMinor)}</dd></div>
              <div><dt>{t('checkout.shippingFee')}</dt><dd>{price(order.shippingFeeMinor)}</dd></div>
              {order.discountTotalMinor > 0 && (
                <div className="is-discount"><dt>{t('market.checkout.discountTotal')}</dt><dd>−{price(order.discountTotalMinor)}</dd></div>
              )}
              {(order.appliedVouchers ?? []).length > 0 && (
                <div>
                  <dt>{t('market.admin.orders.vouchers')}</dt>
                  <dd className="order-money__codes">
                    {order.appliedVouchers.map((v) => <code key={v.code ?? v.voucherId}>{v.code}</code>)}
                  </dd>
                </div>
              )}
              <div className="is-total"><dt>{t('checkout.total')}</dt><dd>{price(order.grandTotalMinor)}</dd></div>
            </dl>
            {order.paidAt && (
              <p className="order-paid">
                <Icon name="check" size={14} />
                {t('market.admin.orders.paidAt', { time: formatDateTime(order.paidAt, language) })}
              </p>
            )}
          </section>
        </aside>
      </div>
    </AdminPage>
  );
}

function Fact({ icon, label, total = false, children }) {
  return (
    <div className={`order-fact${total ? ' order-fact--total' : ''}`}>
      <dt><Icon name={icon} size={14} />{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

export default AdminOrderDetailScreen;
