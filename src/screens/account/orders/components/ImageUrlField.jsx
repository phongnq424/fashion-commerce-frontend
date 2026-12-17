import { useEffect, useRef, useState } from 'react';
import Icon from '../../../../components/common/Icon';

function ImageUrlField({ label, value, onChange, upload, urls = [], max = 8 }) {
  const [previews, setPreviews] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const blobUrls = useRef([]);

  useEffect(() => () => {
    blobUrls.current.forEach((url) => globalThis.URL.revokeObjectURL(url));
  }, []);

  const add = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    event.target.value = '';
    if (!['image/jpeg', 'image/png'].includes(file.type) || file.size > 5 * 1024 * 1024) {
      setError('Chỉ hỗ trợ ảnh JPG/PNG tối đa 5 MB.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const result = await upload(file);
      const url = result.url || globalThis.URL.createObjectURL(file);
      if (url.startsWith('blob:')) blobUrls.current.push(url);
      setPreviews((old) => ({ ...old, [result.storageKey]: url }));
      onChange([...value, result.storageKey]);
    } catch (cause) {
      setError(cause?.message || 'Không thể tải ảnh lên.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="field">
      <span className="field__label">{label}</span>
      {value.length > 0 && (
        <ul className="image-urls">
          {value.map((key, index) => {
            const src = previews[key] || urls[index] || (/^https?:\/\//i.test(key) ? key : '');
            return (
              <li key={key} className="image-urls__item">
                {src ? <img src={src} alt="" /> : <Icon name="image" size={18} />}
                <button type="button" className="image-urls__remove" aria-label="Xóa ảnh"
                  onClick={() => onChange(value.filter((item) => item !== key))}>
                  <Icon name="close" size={14} />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {value.length < max && <input type="file" accept="image/jpeg,image/png" onChange={add} disabled={busy} aria-label={label} />}
      <p className={error ? 'field__error' : 'field__hint'} role={error ? 'alert' : undefined}>
        {error || (busy ? 'Đang tải lên…' : `JPG/PNG, tối đa 5 MB mỗi ảnh; tối đa ${max} ảnh.`)}
      </p>
    </div>
  );
}

export default ImageUrlField;
