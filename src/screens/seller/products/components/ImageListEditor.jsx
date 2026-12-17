import { useState } from 'react';
import Icon from '../../../../components/common/Icon';
import { useLanguage } from '../../../../hooks/useLanguage';

/**
 * Quản lý ảnh sản phẩm: lưới ảnh (ảnh chính có nhãn), nút ★ đặt ảnh chính, ← → đổi thứ tự, ✕ xoá,
 * Chọn ảnh JPG/PNG để tải qua backend. Tối đa 30 ảnh.
 * - images: [{ id, url, primary }]
 * - onAdd(file), onRemove(id), onPrimary(id), onMove(id, -1 | 1)   - busy: đang lưu
 */
function ImageListEditor({ images, onAdd, onRemove, onPrimary, onMove, busy, error }) {
  const { t } = useLanguage();
  const [draftError, setDraftError] = useState('');

  const add = (file) => {
    if (!file) return;
    if (!['image/jpeg', 'image/png'].includes(file.type) || file.size === 0 || file.size > 5 * 1024 * 1024) {
      setDraftError(t('seller.productForm.imageFileInvalid'));
      return;
    }
    setDraftError('');
    onAdd(file);
  };

  return (
    <div className="image-editor">
      <ul className="image-editor__grid">
        {images.map((img, index) => (
          <li key={img.id} className={`image-editor__item ${img.primary ? 'image-editor__item--primary' : ''}`}>
            <img src={img.url} alt="" />
            {img.primary && <span className="image-editor__badge">{t('seller.productForm.primaryImage')}</span>}
            <div className="image-editor__tools">
              {!img.primary && (
                <button type="button" disabled={busy} onClick={() => onPrimary(img.id)} aria-label={t('seller.productForm.setPrimary')} title={t('seller.productForm.setPrimary')}>
                  <Icon name="star" size={14} />
                </button>
              )}
              <button type="button" disabled={busy || index === 0} onClick={() => onMove(img.id, -1)} aria-label={t('seller.productForm.moveLeft')}>
                <Icon name="chevronLeft" size={14} />
              </button>
              <button type="button" disabled={busy || index === images.length - 1} onClick={() => onMove(img.id, 1)} aria-label={t('seller.productForm.moveRight')}>
                <Icon name="chevronRight" size={14} />
              </button>
              <button type="button" disabled={busy} onClick={() => onRemove(img.id)} aria-label={t('common.delete')}>
                <Icon name="trash" size={14} />
              </button>
            </div>
          </li>
        ))}
        {images.length === 0 && (
          <li className="image-editor__empty">
            <Icon name="image" size={28} />
            <span>{t('seller.productForm.noImages')}</span>
          </li>
        )}
      </ul>
      {images.length < 30 && (
        <div className="image-urls__add">
          <input
            type="file"
            className="field__input"
            accept="image/jpeg,image/png"
            disabled={busy}
            aria-label={t('seller.productForm.addImage')}
            onChange={(e) => { add(e.target.files?.[0]); e.target.value = ''; }}
          />
        </div>
      )}
      {draftError || error ? (
        <p className="field__error" role="alert">
          <Icon name="alert" size={16} />
          {draftError || error}
        </p>
      ) : (
        <p className="field__hint">{t('seller.productForm.imageHint')}</p>
      )}
    </div>
  );
}

export default ImageListEditor;
