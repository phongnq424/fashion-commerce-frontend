import { useEffect, useState } from 'react';
import ZoomableImage from './ZoomableImage';

// Key xem được ngay: link http/https, link tương đối của BE giả ("/api/v1/__mock/uploads/..."), blob:
const isLink = (value) => typeof value === 'string' && (/^(https?:|blob:)/i.test(value) || value.startsWith('/'));

/** 1 ảnh minh chứng: key riêng tư (cld:private:...) -> xin link ký tạm để hiện ảnh thu nhỏ. */
function EvidenceThumb({ evidenceKey, resolve, alt, gallery, index }) {
  const link = isLink(evidenceKey);
  const [signed, setSigned] = useState(null); // { key, url }

  useEffect(() => {
    if (link) return undefined;
    let active = true;
    resolve()
      .then((url) => active && setSigned({ key: evidenceKey, url: url || null }))
      .catch(() => active && setSigned({ key: evidenceKey, url: null }));
    return () => {
      active = false;
    };
    // resolve là hàm viết thẳng ở trang cha (đổi mỗi lần vẽ lại); chỉ xin lại khi đổi ảnh
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [link, evidenceKey]);

  const pending = !link && signed?.key !== evidenceKey;
  const src = link ? evidenceKey : pending ? null : signed.url;
  return <ZoomableImage src={src} pending={pending} alt={alt} gallery={gallery} index={index} />;
}

/**
 * Ảnh minh chứng trả hàng (người mua / người bán). Ảnh lưu RIÊNG TƯ: Backend chỉ cấp link ký sống 60 giây,
 * nên ảnh thu nhỏ xin link khi hiện, và mỗi lần phóng to lại xin link mới.
 * - keys: evidenceKeys   - loadUrl(index) -> Promise<{ url }>   - label: chữ mô tả ảnh
 */
function EvidenceGallery({ keys, loadUrl, label, className = '' }) {
  if (!keys?.length) return null;
  const resolverAt = (index) => async () => (await loadUrl(index))?.url;
  const gallery = keys.map((key, index) => ({
    key,
    alt: `${label} ${index + 1}`,
    ...(isLink(key) ? { src: key } : { resolve: resolverAt(index) }),
  }));
  return (
    <ul className={`image-urls ${className}`.trim()}>
      {keys.map((key, index) => (
        <li key={key} className="image-urls__item">
          <EvidenceThumb evidenceKey={key} resolve={resolverAt(index)} alt={gallery[index].alt} gallery={gallery} index={index} />
        </li>
      ))}
    </ul>
  );
}

export default EvidenceGallery;
