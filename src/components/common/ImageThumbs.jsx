import ZoomableImage from './ZoomableImage';
import './ImageLightbox.css';

/**
 * Hàng ảnh thu nhỏ (ảnh đánh giá, ảnh đính kèm...). Bấm ảnh nào -> phóng to ảnh đó, xem tiếp bằng ‹ ›.
 * - urls: string[]   - alt: chữ mô tả (thêm số thứ tự)   - size: cạnh ô ảnh (px), mặc định 72
 */
function ImageThumbs({ urls, alt = '', size = 72, className = '' }) {
  const list = (urls ?? []).filter(Boolean);
  if (!list.length) return null;
  const gallery = list.map((src, index) => ({ src, alt: alt ? `${alt} ${index + 1}` : '' }));
  return (
    <ul className={`thumbs ${className}`.trim()} style={{ '--thumb-size': `${size}px` }}>
      {gallery.map((item, index) => (
        <li key={`${item.src}-${index}`} className="thumbs__item">
          <ZoomableImage src={item.src} alt={item.alt} loading="lazy" gallery={gallery} index={index} />
        </li>
      ))}
    </ul>
  );
}

export default ImageThumbs;
