import { useId, useState } from 'react';
import Icon from '../../../../components/common/Icon';
import ZoomableImage from '../../../../components/common/ZoomableImage';
import { useLanguage } from '../../../../hooks/useLanguage';

const MAX_IMAGES = 30;
const MAX_BYTES = 5 * 1024 * 1024;
const ACCEPT = 'image/jpeg,image/png';

const ALL = '*'; // bộ lọc "Tất cả ảnh"; '' = ảnh chung; còn lại = mã màu
const colorOf = (img) => img.colorCode ?? '';

/**
 * Quản lý ảnh sản phẩm: lưới ảnh (ảnh chính có nhãn), nút ★ đặt ảnh chính, ← → đổi thứ tự, ✕ xoá.
 * LỌC THEO MÀU: chọn 1 màu -> lưới chỉ hiện ảnh của màu đó, ảnh tải lên lúc này tự gán màu đó;
 * "Tất cả ảnh" -> hiện hết, ảnh tải lên là ảnh chung.
 * Thêm ảnh: bấm hoặc KÉO THẢ vào vùng tải ảnh (chưa có ảnh) / ô "+ Thêm ảnh" cuối lưới. JPG/PNG ≤ 5 MB, tối đa 30 ảnh.
 * Mỗi lần thêm 1 ảnh: khi sửa sản phẩm, mỗi ảnh là 1 lần gọi API có kiểm tra phiên bản (expectedVersion).
 * - images: [{ id, url, primary, colorCode }]
 * - onAdd(file, colorCode), onRemove(id), onPrimary(id), onColorChange(id, colorCode)
 * - onMove(id, targetId): đổi chỗ 2 ảnh (ảnh liền kề trong danh sách ĐANG HIỆN)   - busy: đang lưu
 */
function ImageListEditor({ images, colors = [], onAdd, onRemove, onPrimary, onMove, onColorChange, busy, error }) {
  const { t } = useLanguage();
  const inputId = useId();
  const [draftError, setDraftError] = useState('');
  const [dragging, setDragging] = useState(false);
  const [filter, setFilter] = useState(ALL);
  const canAdd = images.length < MAX_IMAGES;

  // Màu đang lọc bị xoá khỏi sản phẩm -> quay về "Tất cả ảnh"
  const activeFilter = filter === ALL || filter === '' || colors.some((c) => c.code === filter) ? filter : ALL;
  const visible = activeFilter === ALL ? images : images.filter((img) => colorOf(img) === activeFilter);
  const uploadColor = activeFilter === ALL ? '' : activeFilter;
  const countOf = (code) => images.filter((img) => colorOf(img) === code).length;
  const labelOf = (code) => (code ? colors.find((c) => c.code === code)?.label ?? code : t('seller.productForm.generalImage'));
  // Bấm ảnh -> phóng to, xem lần lượt các ảnh đang hiện
  const gallery = visible.map((img, index) => ({ src: img.url, alt: `${t('imageViewer.productPhoto')} ${index + 1}` }));

  const add = (file) => {
    if (!file || busy || !canAdd) return;
    if (!ACCEPT.split(',').includes(file.type) || file.size === 0 || file.size > MAX_BYTES) {
      setDraftError(t('seller.productForm.imageFileInvalid'));
      return;
    }
    setDraftError('');
    onAdd(file, uploadColor);
  };

  // Kéo thả: vùng tải ảnh và ô "+ Thêm ảnh" dùng chung
  const dropProps = {
    onDragOver: (e) => {
      e.preventDefault();
      if (!busy) setDragging(true);
    },
    onDragLeave: () => setDragging(false),
    onDrop: (e) => {
      e.preventDefault();
      setDragging(false);
      add(e.dataTransfer.files?.[0]);
    },
  };
  const dropClass = `${dragging ? 'is-dragging' : ''} ${busy ? 'is-busy' : ''}`;

  return (
    <div className="image-editor">
      <p className="field__hint">{t('seller.productForm.colorImagesHint')}</p>
      {colors.length > 0 && (
        <div className="image-editor__filter">
          <label className="image-editor__upload-color">
            <span className="field__label">{t('seller.productForm.imageFilter')}</span>
            <select value={activeFilter} onChange={(e) => setFilter(e.target.value)}>
              <option value={ALL}>{t('seller.productForm.filterOption', { label: t('seller.productForm.allImages'), count: images.length })}</option>
              <option value="">{t('seller.productForm.filterOption', { label: t('seller.productForm.generalImage'), count: countOf('') })}</option>
              {colors.map((color) => (
                <option key={color.code} value={color.code}>{t('seller.productForm.filterOption', { label: color.label, count: countOf(color.code) })}</option>
              ))}
            </select>
          </label>
          <p className="field__hint">{t('seller.productForm.uploadTarget', { target: labelOf(uploadColor) })}</p>
        </div>
      )}
      {/* Input thật bị ẩn; các <label htmlFor> bên dưới mở hộp chọn tệp */}
      <input
        id={inputId}
        type="file"
        className="image-editor__input"
        accept={ACCEPT}
        disabled={busy || !canAdd}
        onChange={(e) => {
          add(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {images.length === 0 ? (
        <label htmlFor={inputId} className={`image-drop ${dropClass}`} {...dropProps}>
          <span className="image-drop__icon"><Icon name="upload" size={24} /></span>
          <span className="image-drop__title">{t('seller.productForm.imageDropTitle')}</span>
          <span className="image-drop__sub">{t('seller.productForm.imageDropSub')}</span>
          <span className="image-drop__button">{t('seller.productForm.chooseImage')}</span>
        </label>
      ) : (
        <>
        {visible.length === 0 && <p className="field__hint image-editor__empty">{t('seller.productForm.noImagesForFilter')}</p>}
        <ul className="image-editor__grid">
          {visible.map((img, index) => (
            <li key={img.id} className={`image-editor__item ${img.primary ? 'image-editor__item--primary' : ''}`}>
              <ZoomableImage src={img.url} alt={gallery[index].alt} gallery={gallery} index={index} />
              {img.primary && <span className="image-editor__badge">{t('seller.productForm.primaryImage')}</span>}
              <div className="image-editor__tools">
                {!img.primary && (
                  <button type="button" disabled={busy} onClick={() => onPrimary(img.id)} aria-label={t('seller.productForm.setPrimary')} title={t('seller.productForm.setPrimary')}>
                    <Icon name="star" size={14} />
                  </button>
                )}
                <button type="button" disabled={busy || index === 0} onClick={() => onMove(img.id, visible[index - 1].id)} aria-label={t('seller.productForm.moveLeft')}>
                  <Icon name="chevronLeft" size={14} />
                </button>
                <button type="button" disabled={busy || index === visible.length - 1} onClick={() => onMove(img.id, visible[index + 1].id)} aria-label={t('seller.productForm.moveRight')}>
                  <Icon name="chevronRight" size={14} />
                </button>
                <button type="button" disabled={busy} onClick={() => onRemove(img.id)} aria-label={t('common.delete')}>
                  <Icon name="trash" size={14} />
                </button>
              </div>
              {onColorChange && <label className="image-editor__color">
                <span className="visually-hidden">{t('seller.productForm.imageColor', { index: index + 1 })}</span>
                <select value={img.colorCode ?? ''} disabled={busy} onChange={e => onColorChange(img.id, e.target.value)}>
                  <option value="">{t('seller.productForm.generalImage')}</option>
                  {img.colorCode && !colors.some(c => c.code === img.colorCode) && <option value={img.colorCode} disabled>{t('seller.productForm.removedColor')}</option>}
                  {colors.map(color => <option key={color.code} value={color.code}>{color.label}</option>)}
                </select>
              </label>}
            </li>
          ))}
          {canAdd && (
            <li>
              <label htmlFor={inputId} className={`image-editor__add ${dropClass}`} {...dropProps}>
                <Icon name="plus" size={22} />
                <span>{t('seller.productForm.addImage')}</span>
              </label>
            </li>
          )}
        </ul>
        </>
      )}

      <div className="image-editor__footer">
        {draftError || error ? (
          <p className="field__error" role="alert">
            <Icon name="alert" size={16} />
            {draftError || error}
          </p>
        ) : (
          <p className="field__hint">{t('seller.productForm.imageHint')}</p>
        )}
        <span className="image-editor__count">{images.length}/{MAX_IMAGES}</span>
      </div>
    </div>
  );
}

export default ImageListEditor;
