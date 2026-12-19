import { useState } from 'react';
import Icon from './Icon';
import ImageLightbox from './ImageLightbox';
import { useLanguage } from '../../hooks/useLanguage';
import './ImageLightbox.css';

/**
 * Ảnh thu nhỏ BẤM ĐỂ PHÓNG TO (mở ImageLightbox). Thay cho <img> ở mọi chỗ hiện ảnh người dùng tải lên.
 * - src: link ảnh thu nhỏ. Không có / ảnh lỗi -> ô xám có biểu tượng (không hiện chữ alt bị tràn)
 * - alt, className (cho nút bọc ngoài), imgClassName, loading
 * - gallery: [{ src?, alt?, key?, resolve? }] (tuỳ chọn) — cả bộ ảnh để xem lần lượt bằng ‹ ›; index: vị trí ảnh này
 * - resolve(): Promise<string> (tuỳ chọn) — ảnh riêng tư: xin link mới mỗi lần phóng to
 * - pending: đang xin link ảnh thu nhỏ -> ô xám nhấp nháy
 */
function ZoomableImage({ src, alt = '', className = '', imgClassName, loading, gallery, index = 0, resolve, pending = false }) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState(index);
  const [failedSrc, setFailedSrc] = useState(null);

  if (pending || !src || failedSrc === src) {
    return (
      <span
        className={`zoomable zoomable--empty ${pending ? 'zoomable--loading' : ''} ${className}`.trim()}
        role="img"
        aria-label={pending ? t('common.loading') : alt || t('imageViewer.unavailable')}
        title={pending ? undefined : t('imageViewer.unavailable')}
      >
        <Icon name="image" size={20} />
      </span>
    );
  }

  const images = gallery?.length ? gallery : [{ src, alt, resolve }];
  const label = alt ? `${alt} — ${t('imageViewer.zoom')}` : t('imageViewer.zoom');

  return (
    <>
      <button
        type="button"
        className={`zoomable ${className}`.trim()}
        aria-label={label}
        title={t('imageViewer.zoom')}
        onClick={(event) => {
          // Có thể nằm trong <label>/<a>/thẻ có onClick: chỉ phóng to, không kích hoạt thẻ cha
          event.preventDefault();
          event.stopPropagation();
          setCurrent(index);
          setOpen(true);
        }}
      >
        <img src={src} alt={alt} className={imgClassName} loading={loading} onError={() => setFailedSrc(src)} />
        <span className="zoomable__hint" aria-hidden="true">
          <Icon name="search" size={13} />
        </span>
      </button>
      {open && <ImageLightbox images={images} index={current} onIndexChange={setCurrent} onClose={() => setOpen(false)} />}
    </>
  );
}

export default ZoomableImage;
