import { useEffect, useId, useRef, useState } from 'react';
import Icon from '../common/Icon';
import ZoomableImage from '../common/ZoomableImage';
import { useLanguage } from '../../hooks/useLanguage';
import { uploadImage } from '../../services/uploadService';
import { ACCEPTED_IMAGE_TYPES } from '../../utils/imageFile';
import './ImageUploadField.css';

let nextId = 0;
// Mã lỗi có câu thông báo riêng (i18n imageUpload.errors.*); lỗi khác -> UPLOAD_FAILED
const ERROR_CODES = ['IMAGE_TYPE', 'IMAGE_TOO_LARGE', 'IMAGE_UNREADABLE', 'UPLOAD_NOT_CONFIGURED', 'UPLOAD_FAILED', 'NETWORK_ERROR'];
// Mã lỗi của API upload Backend -> mã lỗi hiển thị ở trên
const BACKEND_ERROR_CODES = {
  IMAGE_SIZE_INVALID: 'IMAGE_TOO_LARGE',
  IMAGE_FORMAT_INVALID: 'IMAGE_TYPE',
  MEDIA_STORAGE_UNAVAILABLE: 'UPLOAD_NOT_CONFIGURED',
};

// Mặc định: tải qua uploadService, key chính là link ảnh
async function defaultUpload(file) {
  const url = await uploadImage(file);
  return { key: url, url };
}

/**
 * Chọn ẢNH TỪ MÁY (hoặc kéo thả vào khung) -> tải lên -> giữ lại đường link ảnh.
 * Dùng cho ảnh minh chứng khi trả hàng, ảnh khi đánh giá sản phẩm.
 * Props:
 * - label, hint (tuỳ chọn)
 * - value: string[]  key ảnh đã tải xong (gửi vào field *Keys của Backend)   - onChange(string[])
 * - upload(file) -> Promise<{ key, url }> (tuỳ chọn): cách tải ảnh lên, mặc định qua uploadService (key = link).
 *   url = null (ảnh riêng tư) -> xem trước bằng chính file trên máy
 * - previewUrls: { [key]: url } (tuỳ chọn) — link xem ảnh cho các key có sẵn (vd. khi sửa đánh giá)
 * - max: số ảnh tối đa (backend: 8)
 * - onBusyChange(bool): đang có ảnh tải lên -> form nên khoá nút Gửi
 */
function ImageUploadField({ label, hint, value, onChange, max = 8, onBusyChange, upload = defaultUpload, previewUrls }) {
  const { t } = useLanguage();
  const inputId = useId();
  const valueRef = useRef(value);
  const [pending, setPending] = useState([]); // [{ id, file, preview, status: 'uploading' | 'error', error }]
  const [message, setMessage] = useState('');
  const [dragging, setDragging] = useState(false);
  const [uploadedUrls, setUploadedUrls] = useState({}); // key -> url của ảnh vừa tải trong phiên này
  const urlOf = (key) => uploadedUrls[key] ?? previewUrls?.[key] ?? key;

  valueRef.current = value;
  const uploading = pending.some((item) => item.status === 'uploading');
  const room = max - value.length - pending.length;

  useEffect(() => {
    onBusyChange?.(uploading);
  }, [uploading, onBusyChange]);

  // Rời trang -> giải phóng ảnh xem trước
  const pendingRef = useRef(pending);
  pendingRef.current = pending;
  const uploadedUrlsRef = useRef(uploadedUrls);
  uploadedUrlsRef.current = uploadedUrls;
  useEffect(
    () => () => {
      pendingRef.current.forEach((item) => URL.revokeObjectURL(item.preview));
      Object.values(uploadedUrlsRef.current).forEach((url) => url.startsWith('blob:') && URL.revokeObjectURL(url));
    },
    [],
  );

  const startUpload = async (entry) => {
    setPending((list) => list.map((item) => (item.id === entry.id ? { ...item, status: 'uploading', error: '' } : item)));
    try {
      const { key, url } = await upload(entry.file);
      setUploadedUrls((map) => ({ ...map, [key]: url || entry.preview }));
      const next = [...valueRef.current, key];
      valueRef.current = next;
      onChange(next);
      if (url) URL.revokeObjectURL(entry.preview); // không có link xem -> giữ ảnh xem trước (giải phóng khi xoá / rời trang)
      setPending((list) => list.filter((item) => item.id !== entry.id));
    } catch (error) {
      console.warn('[Upload] Không tải được ảnh', error);
      const mapped = BACKEND_ERROR_CODES[error?.code] ?? error?.code;
      const code = ERROR_CODES.includes(mapped) ? mapped : 'UPLOAD_FAILED';
      setPending((list) => list.map((item) => (item.id === entry.id ? { ...item, status: 'error', error: code } : item)));
    }
  };

  const addFiles = (fileList) => {
    const files = Array.from(fileList ?? []);
    if (!files.length) return;
    setMessage('');
    const accepted = files.filter((file) => ACCEPTED_IMAGE_TYPES.includes(file.type));
    if (accepted.length < files.length) setMessage(t('imageUpload.errors.IMAGE_TYPE'));
    if (accepted.length > room) setMessage(t('imageUpload.tooMany', { max }));
    const entries = accepted.slice(0, Math.max(0, room)).map((file) => ({
      id: `upload-${(nextId += 1)}`,
      file,
      preview: URL.createObjectURL(file),
      status: 'uploading',
      error: '',
    }));
    if (!entries.length) return;
    setPending((list) => [...list, ...entries]);
    entries.forEach(startUpload);
  };

  const removePending = (entry) => {
    URL.revokeObjectURL(entry.preview);
    setPending((list) => list.filter((item) => item.id !== entry.id));
  };

  const removeUploaded = (key) => {
    if (uploadedUrls[key]?.startsWith('blob:')) URL.revokeObjectURL(uploadedUrls[key]);
    const next = valueRef.current.filter((item) => item !== key);
    valueRef.current = next;
    onChange(next);
  };

  // Bấm ảnh đã tải -> phóng to, xem lần lượt cả bộ
  const gallery = value.map((key, index) => ({ src: urlOf(key), alt: `${label} ${index + 1}` }));

  const handleDrop = (event) => {
    event.preventDefault();
    setDragging(false);
    if (room > 0) addFiles(event.dataTransfer.files);
  };

  return (
    <div className="field image-upload">
      <span className="field__label" id={`${inputId}-label`}>
        {label}
      </span>

      <ul className="image-upload__grid" aria-labelledby={`${inputId}-label`}>
        {value.map((key, index) => (
          <li key={key} className="image-upload__item">
            <ZoomableImage src={urlOf(key)} alt={`${label} ${index + 1}`} gallery={gallery} index={index} />
            <button
              type="button"
              className="image-upload__remove"
              aria-label={t('imageUpload.remove')}
              title={t('imageUpload.remove')}
              onClick={() => removeUploaded(key)}
            >
              <Icon name="close" size={14} />
            </button>
          </li>
        ))}

        {pending.map((entry) => (
          <li key={entry.id} className={`image-upload__item is-${entry.status}`}>
            <img src={entry.preview} alt="" />
            {entry.status === 'uploading' ? (
              <span className="image-upload__overlay" role="status">
                <span className="image-upload__spinner" aria-hidden="true" />
                <span className="visually-hidden">{t('imageUpload.uploading')}</span>
              </span>
            ) : (
              <button
                type="button"
                className="image-upload__overlay image-upload__retry"
                onClick={() => startUpload(entry)}
                title={t(`imageUpload.errors.${entry.error}`)}
              >
                <Icon name="refresh" size={18} />
                <span>{t('imageUpload.retry')}</span>
              </button>
            )}
            <button
              type="button"
              className="image-upload__remove"
              aria-label={t('imageUpload.remove')}
              title={t('imageUpload.remove')}
              onClick={() => removePending(entry)}
            >
              <Icon name="close" size={14} />
            </button>
          </li>
        ))}

        {room > 0 && (
          <li>
            <label
              htmlFor={inputId}
              className={`image-upload__pick ${dragging ? 'is-dragging' : ''}`}
              onDragOver={(event) => {
                event.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={handleDrop}
            >
              <Icon name="image" size={22} />
              <span>{value.length + pending.length ? t('imageUpload.chooseMore') : t('imageUpload.choose')}</span>
              <span className="image-upload__count">
                {value.length + pending.length}/{max}
              </span>
            </label>
          </li>
        )}
      </ul>

      <input
        id={inputId}
        type="file"
        accept={ACCEPTED_IMAGE_TYPES.join(',')}
        multiple
        className="visually-hidden"
        onChange={(event) => {
          addFiles(event.target.files);
          event.target.value = ''; // chọn lại đúng file vừa xoá vẫn được
        }}
      />

      {pending
        .filter((entry) => entry.status === 'error')
        .slice(0, 1)
        .map((entry) => (
          <p key={entry.id} className="field__error" role="alert">
            <Icon name="alert" size={16} />
            {t(`imageUpload.errors.${entry.error}`)}
          </p>
        ))}
      {message ? (
        <p className="field__error" role="alert">
          <Icon name="alert" size={16} />
          {message}
        </p>
      ) : (
        <p className="field__hint">{hint ?? t('imageUpload.hint', { max })}</p>
      )}
    </div>
  );
}

export default ImageUploadField;
