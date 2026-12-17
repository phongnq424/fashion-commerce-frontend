import { useEffect, useMemo, useState } from 'react';
import Button from '../../../../components/common/Button';
import Dialog from '../../../../components/common/Dialog';
import Input from '../../../../components/common/Input';
import Textarea from '../../../../components/common/Textarea';
import { useLanguage } from '../../../../hooks/useLanguage';
import { uploadReviewImage } from '../../../../services/myReviewService';
import { formatOptions } from '../../../../utils/status';
import ImageUploadField from '../../../../components/ImageUploadField/ImageUploadField';
import StarPicker from './StarPicker';

/**
 * Popup viết / sửa đánh giá cho 1 dòng hàng đã giao.
 * - item: OrderItemResponse (productName, options)
 * - review: ReviewResponse đã gửi trước đó (sửa) | null (viết mới)
 * - onSubmit({ rating, title, body, mediaKeys }) -> Promise
 */
function ReviewDialog({ open, item, review, onClose, onSubmit }) {
  const { t } = useLanguage();
  const [rating, setRating] = useState(5);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [mediaKeys, setMediaKeys] = useState([]);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (!open) return;
    setRating(review?.rating ?? 5);
    setTitle(review?.title ?? '');
    setBody(review?.body ?? '');
    setMediaKeys(review?.mediaKeys ?? []);
  }, [open, review]);

  // Ảnh tải qua API của Backend (gắn với dòng hàng đang đánh giá); key dạng cld:public:... gửi vào mediaKeys
  const upload = (file) => uploadReviewImage(item.id, file);
  // Khi sửa đánh giá: Backend trả mediaUrls cùng thứ tự với mediaKeys -> dùng để xem trước
  const previewUrls = useMemo(
    () => Object.fromEntries((review?.mediaKeys ?? []).map((key, index) => [key, review?.mediaUrls?.[index] ?? key])),
    [review],
  );

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (uploading) return;
    setSaving(true);
    try {
      await onSubmit({ rating, title, body, mediaKeys });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={review ? t('reviewForm.editTitle') : t('reviewForm.title')}
      description={item ? [item.productName, formatOptions(item.options)].filter(Boolean).join(' · ') : undefined}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form="review-form" disabled={saving || uploading || rating < 1}>
            {saving ? t('common.saving') : uploading ? t('imageUpload.uploading') : t('reviewForm.submit')}
          </Button>
        </>
      }
    >
      <form id="review-form" className="order-review-form" onSubmit={handleSubmit}>
        <StarPicker value={rating} onChange={setRating} />
        <Input
          label={t('reviewForm.headline')}
          value={title}
          maxLength={180}
          placeholder={t('reviewForm.headlinePlaceholder')}
          onChange={(event) => setTitle(event.target.value)}
        />
        <Textarea
          label={t('reviewForm.body')}
          value={body}
          maxLength={5000}
          rows={5}
          placeholder={t('reviewForm.bodyPlaceholder')}
          onChange={(event) => setBody(event.target.value)}
        />
        {/* Chỉ gắn khi popup mở: mở lại -> ô ảnh mới, không giữ ảnh đang tải dở của lần trước */}
        {open && (
          <ImageUploadField
            label={t('reviewForm.images')}
            value={mediaKeys}
            onChange={setMediaKeys}
            max={8}
            onBusyChange={setUploading}
            upload={upload}
            previewUrls={previewUrls}
          />
        )}
      </form>
    </Dialog>
  );
}

export default ReviewDialog;
