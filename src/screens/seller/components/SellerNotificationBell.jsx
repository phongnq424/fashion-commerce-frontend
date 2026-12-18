import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Icon from '../../../components/common/Icon';
import { useLanguage } from '../../../hooks/useLanguage';
import { useNotifications } from '../../../hooks/useNotifications';
import {
  getNotificationIcon,
  getNotificationLink,
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../../../services/notificationService';
import { formatDateTime, formatRelative } from '../../../utils/status';
import '../../../components/layout/NotificationBell.css';

const LIMIT = 8;

/**
 * Chuông thông báo trên thanh trên của Kênh Người Bán: số chưa đọc + bảng xổ xuống 8 thông báo mới nhất
 * (đánh giá mới, trả hàng, vận đơn, giải ngân...). Bấm 1 thông báo: đánh dấu đã đọc rồi mở trang liên quan.
 * Số chưa đọc dùng chung NotificationProvider với chuông bên trang mua sắm.
 */
function SellerNotificationBell() {
  const { t, language } = useLanguage();
  const navigate = useNavigate();
  const { unreadCount, refreshUnread, setUnreadCount } = useNotifications();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState(null); // null = đang tải
  const [failed, setFailed] = useState(false);
  const ref = useRef(null);

  // Mỗi lần mở bảng thì tải lại danh sách và số chưa đọc
  useEffect(() => {
    if (!open) return undefined;
    let active = true;
    setFailed(false);
    refreshUnread();
    getNotifications({ limit: LIMIT })
      .then((page) => active && setItems(page.items))
      .catch((error) => {
        console.error(error);
        if (active) setFailed(true);
      });
    const close = (event) => !ref.current?.contains(event.target) && setOpen(false);
    const onKey = (event) => event.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', onKey);
    return () => {
      active = false;
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, refreshUnread]);

  const openItem = (notification) => {
    if (!notification.readAt) {
      setItems((current) => current?.map((item) => (item.id === notification.id ? { ...item, readAt: new Date().toISOString() } : item)));
      setUnreadCount(Math.max(0, unreadCount - 1));
      markNotificationRead(notification.id).catch(() => refreshUnread());
    }
    setOpen(false);
    const link = getNotificationLink(notification);
    if (link) navigate(link);
  };

  const readAll = async () => {
    try {
      await markAllNotificationsRead();
      const now = new Date().toISOString();
      setItems((current) => current?.map((item) => ({ ...item, readAt: item.readAt ?? now })));
      setUnreadCount(0);
    } catch (error) {
      console.error(error);
    }
  };

  return (
    <div className="seller-noti" ref={ref}>
      <button
        type="button"
        className="icon-btn noti-bell"
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={`${t('notifications.title')} — ${t('notifications.unreadLabel', { count: unreadCount })}`}
        onClick={() => setOpen((v) => !v)}
      >
        <Icon name="bell" />
        {unreadCount > 0 && (
          <span className="noti-bell__badge" aria-hidden="true">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>
      {open && (
        <div className="seller-noti__panel" role="dialog" aria-label={t('notifications.title')}>
          <div className="seller-noti__head">
            <strong>{t('notifications.title')}</strong>
            <button type="button" className="seller-noti__action" onClick={readAll} disabled={unreadCount === 0}>
              {t('notifications.readAll')}
            </button>
          </div>
          {failed ? (
            <p className="seller-noti__state">{t('account.loadError')}</p>
          ) : items === null ? (
            <p className="seller-noti__state" role="status">{t('common.loading')}</p>
          ) : items.length === 0 ? (
            <p className="seller-noti__state">{t('notifications.empty')}</p>
          ) : (
            <ul className="noti-list seller-noti__list">
              {items.map((item) => (
                <li key={item.id}>
                  <button type="button" className={`noti ${item.readAt ? '' : 'noti--unread'}`} onClick={() => openItem(item)}>
                    <span className="noti__icon" aria-hidden="true">
                      <Icon name={getNotificationIcon(item.type)} size={18} />
                    </span>
                    <span className="noti__body">
                      <span className="noti__title">
                        {!item.readAt && <span className="visually-hidden">{t('notifications.unread')}: </span>}
                        {item.title}
                      </span>
                      <span className="noti__text">{item.body}</span>
                      <time className="noti__time" dateTime={item.createdAt} title={formatDateTime(item.createdAt, language)}>
                        {formatRelative(item.createdAt, language)}
                      </time>
                    </span>
                    {!item.readAt && <span className="noti__dot" aria-hidden="true" />}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <Link to="/account/notifications" className="seller-noti__footer" onClick={() => setOpen(false)}>
            {t('seller.notifications.viewAll')}
          </Link>
        </div>
      )}
    </div>
  );
}

export default SellerNotificationBell;
