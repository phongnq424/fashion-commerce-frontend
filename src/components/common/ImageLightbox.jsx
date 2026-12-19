import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Icon from './Icon';
import { useLanguage } from '../../hooks/useLanguage';
import './ImageLightbox.css';

/**
 * Trình xem ảnh phóng to toàn màn hình (thẻ <dialog> gốc: Esc / bấm nền tối / nút ✕ để đóng).
 * - images: [{ src?, alt?, key?, resolve? }]
 *     src: link ảnh xem được ngay (http/https, link tương đối, blob:)
 *     resolve(): Promise<string> — ảnh RIÊNG TƯ: mỗi lần hiện thì xin link ký mới (link Backend chỉ sống 60 giây)
 * - index / onIndexChange: ảnh đang xem; nhiều ảnh -> có nút ‹ › và phím ← →
 * - onClose
 * Gắn vào <body> (portal) và chặn sự kiện lan ra ngoài, để dùng được cả bên trong <Dialog> khác
 * (Esc chỉ đóng trình xem ảnh, không đóng luôn hộp thoại đang mở bên dưới).
 */
function ImageLightbox({ images, index = 0, onIndexChange, onClose }) {
  const { t } = useLanguage();
  const dialogRef = useRef(null);
  const total = images?.length ?? 0;
  const position = Math.min(Math.max(index, 0), Math.max(total - 1, 0));
  const item = total ? images[position] : null;
  // Ảnh riêng tư: { key, url } — link ký của đúng ảnh đang xem; key khác -> đang tải
  const resolveKey = item?.resolve ? `${position}:${item.key ?? ''}` : null;
  const [resolved, setResolved] = useState(null);
  const [failedSrc, setFailedSrc] = useState(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => {
      if (dialog?.open) dialog.close();
    };
  }, []);

  useEffect(() => {
    if (!resolveKey) return undefined;
    let active = true;
    Promise.resolve()
      .then(() => item.resolve())
      .then((url) => active && setResolved({ key: resolveKey, url: url || null }))
      .catch(() => active && setResolved({ key: resolveKey, url: null }));
    return () => {
      active = false;
    };
    // item đổi danh tính mỗi lần trang cha vẽ lại; chỉ xin link mới khi đổi sang ảnh khác
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resolveKey]);

  const pending = Boolean(resolveKey) && resolved?.key !== resolveKey;
  const src = resolveKey ? (pending ? null : resolved.url) : item?.src || null;
  const failed = !pending && (!src || failedSrc === src);

  const go = (step) => {
    if (total > 1) onIndexChange?.((position + step + total) % total);
  };

  // Mở tab trước (đúng lúc bấm, để trình duyệt không chặn popup), rồi mới gán link (ảnh riêng tư xin link mới).
  const openOriginal = async () => {
    if (!item?.resolve) {
      window.open(src, '_blank', 'noopener,noreferrer');
      return;
    }
    const tab = window.open('', '_blank');
    if (tab) tab.opener = null;
    try {
      const url = await item.resolve();
      if (tab) tab.location.href = url;
    } catch {
      tab?.close();
    }
  };

  const stop = (event) => event.stopPropagation();

  return createPortal(
    <dialog
      ref={dialogRef}
      className="lightbox"
      aria-label={t('imageViewer.title')}
      onCancel={(event) => {
        event.preventDefault();
        stop(event);
        onClose?.();
      }}
      onClose={stop}
      onClick={(event) => {
        stop(event);
        // Bấm vào nền tối (ngoài ảnh và các nút) -> đóng
        if (event.target === event.currentTarget || event.target.classList?.contains('lightbox__stage')) onClose?.();
      }}
      onKeyDown={(event) => {
        stop(event);
        if (event.key === 'ArrowLeft') go(-1);
        if (event.key === 'ArrowRight') go(1);
      }}
    >
      <div className="lightbox__bar">
        <span className="lightbox__counter" aria-live="polite">
          {total > 1 ? t('imageViewer.counter', { index: position + 1, total }) : ''}
        </span>
        {!pending && !failed && (
          <button type="button" className="lightbox__action" onClick={openOriginal}>
            <Icon name="external" size={16} />
            <span>{t('imageViewer.openOriginal')}</span>
          </button>
        )}
        <button type="button" className="lightbox__icon" onClick={onClose} aria-label={t('common.close')}>
          <Icon name="close" size={22} />
        </button>
      </div>

      <div className="lightbox__stage">
        {pending ? (
          <span className="lightbox__status" role="status">
            <span className="lightbox__spinner" aria-hidden="true" />
            {t('common.loading')}
          </span>
        ) : failed ? (
          <span className="lightbox__status" role="alert">
            <Icon name="image" size={32} />
            {t('imageViewer.loadError')}
          </span>
        ) : (
          <img key={src} className="lightbox__image" src={src} alt={item?.alt ?? ''} onError={() => setFailedSrc(src)} />
        )}
      </div>

      {total > 1 && (
        <>
          <button type="button" className="lightbox__icon lightbox__nav lightbox__nav--prev" onClick={() => go(-1)} aria-label={t('imageViewer.prev')}>
            <Icon name="chevronLeft" size={26} />
          </button>
          <button type="button" className="lightbox__icon lightbox__nav lightbox__nav--next" onClick={() => go(1)} aria-label={t('imageViewer.next')}>
            <Icon name="chevronRight" size={26} />
          </button>
        </>
      )}
    </dialog>,
    document.body,
  );
}

export default ImageLightbox;
