import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Button from '../../../components/common/Button';
import EmptyState from '../../../components/common/EmptyState';
import Icon from '../../../components/common/Icon';
import StatusBadge from '../../../components/common/StatusBadge';
import { useLanguage } from '../../../hooks/useLanguage';
import { useSeller } from '../../../hooks/useSeller';
import { useCategoryOptions } from '../../../services/seller/catalogOptions';
import {
  addOptionValue,
  addVariant,
  createProduct,
  deleteImage,
  deleteOptionValue,
  getShopProduct,
  publishProduct,
  reorderImages,
  setPrimaryImage,
  unpublishProduct,
  updateInventory,
  updateOptionValue,
  updateProduct,
  updateVariant,
  updateVariantOptions,
  updateVariantPrice,
  updateVariantPrices,
  updateImageColor,
  updateVariantStatus,
  uploadProductImage,
} from '../../../services/seller/sellerProductService';
import { formatDateTime, statusTone } from '../../../utils/status';
import { imageColorCode, imageColorValueId, validateVariantMatrix } from '../../../utils/productEditor';
import RequireShop from '../components/RequireShop';
import SellerPage from '../components/SellerPage';
import BasicInfoFields from './components/BasicInfoFields';
import ImageListEditor from './components/ImageListEditor';
import OptionManager from './components/OptionManager';
import VariantBuilder from './components/VariantBuilder';
import VariantTable from './components/VariantTable';

const EMPTY = { name: '', sellerProductCode: '', categoryId: '', targetGender: 'UNISEX', description: '', material: '', fitType: '', careInstructions: '' };

const ERROR_KEYS = {
  PRODUCT_VERSION_CONFLICT: 'seller.products.errors.versionConflict',
  PRODUCT_NOT_PUBLISHABLE: 'seller.products.errors.notPublishable',
  PRODUCT_SKU_DUPLICATED: 'seller.products.errors.skuDuplicated',
  PRODUCT_VARIANT_DUPLICATED: 'seller.products.errors.variantDuplicated',
  PRODUCT_SKU_EXISTS: 'seller.products.errors.skuDuplicated',
  PRODUCT_VARIANT_COMBINATION_EXISTS: 'seller.products.errors.variantDuplicated',
  PRODUCT_LAST_ACTIVE_VARIANT: 'seller.products.errors.lastVariant',
  PRODUCT_OPTION_VALUE_DUPLICATED: 'seller.optionManager.duplicated',
  PRODUCT_OPTION_VALUE_IN_USE: 'seller.optionManager.inUseError',
  PRODUCT_OPTION_VALUE_LAST: 'seller.optionManager.last',
  PRODUCT_OPTION_VALUE_LIMIT: 'seller.optionManager.limit',
  PRODUCT_MODERATION_LOCKED: 'seller.optionManager.moderationLocked',
  PRODUCT_PRIMARY_IMAGE_REQUIRED: 'seller.products.errors.primaryRequired',
  PRODUCT_PRICE_INVALID: 'seller.products.errors.price',
  PRODUCT_COMPARE_PRICE_INVALID: 'seller.products.errors.comparePrice',
  INVENTORY_BELOW_RESERVED: 'seller.products.errors.belowReserved',
  PRODUCT_IMAGE_COLOR_INVALID: 'seller.productForm.invalidImageColor',
};

const basicFrom = (product) => ({
  name: product.name,
  sellerProductCode: product.sellerProductCode ?? '',
  categoryId: product.categoryId,
  targetGender: product.targetGender,
  description: product.description,
  material: product.material ?? '',
  fitType: product.fitType ?? '',
  careInstructions: product.careInstructions ?? '',
});

function validateBasic(basic, t) {
  const errors = {};
  if (!basic.name.trim()) errors.name = t('seller.errors.required');
  if (!basic.categoryId) errors.categoryId = t('seller.errors.required');
  if (!basic.description.trim()) errors.description = t('seller.errors.required');
  return errors;
}

// ---------- TẠO MỚI ----------
function CreateForm({ shopId, onNotify }) {
  const { can } = useSeller();
  const { t } = useLanguage();
  const navigate = useNavigate();
  const categories = useCategoryOptions();
  const [basic, setBasic] = useState(EMPTY);
  const [autoSkuPrefix] = useState(() => `SP${crypto.randomUUID().replaceAll('-', '').slice(0, 16).toUpperCase()}`);
  const [images, setImages] = useState([]); // [{ id, url, primary }]
  const previews = useRef([]);
  useEffect(() => () => previews.current.forEach((url) => URL.revokeObjectURL(url)), []);
  const [matrix, setMatrix] = useState({ options: [], variants: [] });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const submit = async (publish) => {
    const next = validateBasic(basic, t);
    if (images.length === 0) next.images = t('seller.productForm.needImage');
    const matrixError = validateVariantMatrix(matrix);
    if (matrixError) next.variants = t(`seller.productForm.validation.${matrixError}`);
    const colorCodes = matrix.options.find(o => o.type === 'COLOR')?.values.map(c => c.code) ?? [];
    if (images.some(img => img.colorCode && !colorCodes.includes(img.colorCode))) next.images = t('seller.productForm.invalidImageColor');
    setErrors(next);
    if (Object.keys(next).length) {
      onNotify?.('warning', t('seller.productForm.fixErrors'));
      return;
    }
    setSaving(true);
    let created = null;
    try {
      created = await createProduct(shopId, {
        ...basic,
        sellerProductCode: basic.sellerProductCode.trim() || null,
        material: basic.material.trim() || null,
        fitType: basic.fitType.trim() || null,
        careInstructions: basic.careInstructions.trim() || null,
        brandId: null,
        sizeChart: null,
        options: matrix.options,
        variants: matrix.variants,
        images: [],
      });
      for (const [index, image] of images.entries()) {
        created = await uploadProductImage(shopId, created.id, image.file, {
          expectedVersion: created.version, altText: basic.name, sortOrder: index, primary: image.primary,
          colorValueId: imageColorValueId(image.colorCode, created),
        });
      }
      if (publish) await publishProduct(shopId, created.id, created.version);
      onNotify?.('success', t(publish ? 'seller.productForm.createdPublished' : 'seller.productForm.createdDraft'));
      navigate(`/seller/products/${created.id}`, { replace: true });
    } catch (error) {
      console.error(error);
      onNotify?.('error', t(ERROR_KEYS[error?.code] ?? 'account.actionError'));
      if (created) navigate(`/seller/products/${created.id}`, { replace: true });
    } finally {
      setSaving(false);
    }
  };

  const move = (id, dir) =>
    setImages((list) => {
      const index = list.findIndex((img) => img.id === id);
      const next = [...list];
      [next[index], next[index + dir]] = [next[index + dir], next[index]];
      return next;
    });

  return (
    <div className="seller-detail product-editor-layout">
      <div className="seller-detail__main">
        <section className="account-card">
          <h2 className="account-card__title seller-section-title">{t('seller.productForm.basicTitle')}</h2>
          <fieldset className="product-fieldset" disabled={saving}><BasicInfoFields value={basic} categories={categories} errors={errors} onChange={(key, value) => setBasic((b) => ({ ...b, [key]: value }))} /></fieldset>
        </section>
        <section className="account-card">
          <h2 className="account-card__title seller-section-title">{t('seller.productForm.variantsTitle')}</h2>
          <VariantBuilder productCode={basic.sellerProductCode || autoSkuPrefix} onChange={setMatrix} error={errors.variants} disabled={saving} />
        </section>
        <section className="account-card">
          <h2 className="account-card__title seller-section-title">{t('seller.productForm.imagesTitle')}</h2>
          <ImageListEditor
            images={images}
            busy={saving}
            colors={matrix.options.find(o => o.type === 'COLOR')?.values ?? []}
            error={errors.images}
            onColorChange={(id, colorCode) => setImages(list => list.map(img => img.id === id ? { ...img, colorCode } : img))}
            onAdd={(file, colorCode) => {
              const url = URL.createObjectURL(file);
              previews.current.push(url);
              setImages((list) => [...list, { id: crypto.randomUUID(), file, url, colorCode, primary: list.length === 0 }]);
            }}
            onRemove={(id) =>
              setImages((list) => {
                const next = list.filter((img) => img.id !== id);
                if (next.length && !next.some((img) => img.primary)) next[0] = { ...next[0], primary: true };
                return next;
              })
            }
            onPrimary={(id) => setImages((list) => list.map((img) => ({ ...img, primary: img.id === id })))}
            onMove={move}
          />
        </section>
      </div>
      <aside className="seller-detail__side product-side">
        <section className="account-card">
          <h2 className="account-card__title seller-section-title">{t('seller.productForm.publishTitle')}</h2>
          <p className="account-muted">{t('seller.productForm.publishHint')}</p>
          <div className="product-side__actions">
            <Button fullWidth disabled={saving || !can('shop.product.create') || !can('shop.product.publish')} onClick={() => submit(true)}>
              {t('seller.productForm.saveAndPublish')}
            </Button>
            <Button variant="outline" fullWidth disabled={saving || !can('shop.product.create')} onClick={() => submit(false)}>
              {t('seller.productForm.saveDraft')}
            </Button>
          </div>
        </section>
        <p className="seller-note">
          <Icon name="info" size={18} />
          <span>{t('seller.productForm.summary', { variants: matrix.variants.length, images: images.length })}</span>
        </p>
      </aside>
    </div>
  );
}

// ---------- SỬA ----------
function EditForm({ shopId, productId, onNotify }) {
  const { can } = useSeller();
  const { t, language } = useLanguage();
  const categories = useCategoryOptions();
  const [product, setProduct] = useState(null);
  const [status, setStatus] = useState('loading');
  const [basic, setBasic] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await getShopProduct(shopId, productId);
      setProduct(data);
      setBasic(basicFrom(data));
      setStatus('success');
    } catch (error) {
      setStatus(error?.status === 404 ? 'notFound' : 'error');
    }
  }, [shopId, productId]);

  useEffect(() => {
    load();
  }, [load]);

  // Gọi 1 API thay đổi -> nhận ProductResponse mới (version mới)
  const run = async (action, successKey) => {
    setBusy(true);
    try {
      const updated = await action();
      if (updated) setProduct(updated);
      if (successKey) onNotify?.('success', t(successKey));
      return true;
    } catch (error) {
      console.error(error);
      onNotify?.('error', t(ERROR_KEYS[error?.code] ?? 'account.actionError'));
      if (error?.code === 'PRODUCT_VERSION_CONFLICT') load();
      return false;
    } finally {
      setBusy(false);
    }
  };

  if (status === 'loading') return <div className="account-skeleton" />;
  if (status !== 'success') {
    return (
      <div className="account-card">
        <EmptyState
          tone={status === 'error' ? 'error' : 'default'}
          icon="hanger"
          title={status === 'error' ? t('account.loadError') : t('seller.productForm.notFound')}
          action={<Button as={Link} to="/seller/products" variant="outline">{t('seller.productForm.backToList')}</Button>}
        />
      </div>
    );
  }

  const v = product.version;
  const saveBasic = () => {
    const next = validateBasic(basic, t);
    setErrors(next);
    if (Object.keys(next).length) return;
    run(() => updateProduct(shopId, productId, { expectedVersion: v, ...basic }), 'seller.productForm.saved');
  };

  const sorted = [...product.images].sort((a, b) => a.sortOrder - b.sortOrder);
  const moveImage = (id, dir) => {
    const index = sorted.findIndex((img) => img.id === id);
    const order = [...sorted];
    [order[index], order[index + dir]] = [order[index + dir], order[index]];
    run(() => reorderImages(shopId, productId, { expectedVersion: v, items: order.map((img, i) => ({ imageId: img.id, sortOrder: i })) }));
  };

  const variantAction = async (type, variant, payload) => {
    if (type === 'bulkPrice') return run(() => updateVariantPrices(shopId, productId, { expectedVersion: v, ...payload }), 'seller.productForm.saved');
    if (type === 'price') return run(() => updateVariantPrice(shopId, productId, variant.id, { expectedVersion: v, ...payload }), 'seller.productForm.saved');
    if (type === 'status') return run(() => updateVariantStatus(shopId, productId, variant.id, { expectedVersion: v, ...payload }), 'seller.productForm.saved');
    if (type === 'info') return run(() => updateVariant(shopId, productId, variant.id, { expectedVersion: v, ...payload }), 'seller.productForm.saved');
    if (type === 'stock') return run(() => updateInventory(shopId, variant.id, payload), 'seller.inventory.saved');
    if (type === 'add') return run(() => addVariant(shopId, productId, { expectedVersion: v, ...payload }), 'seller.variantTable.added');
    // Backend không cho đổi size/màu của SKU đã tạo -> tạo SKU mới đúng phân loại, chuyển phần tồn
    // có thể bán sang, rồi tắt SKU cũ (giữ lại SKU cũ vì có thể đã nằm trong đơn hàng).
    if (type === 'valueAdd') return run(() => addOptionValue(shopId, productId, payload.optionType, { expectedVersion: v, ...payload }), 'seller.optionManager.added');
    if (type === 'valueUpdate') return run(() => updateOptionValue(shopId, productId, payload.optionType, payload.valueId, { expectedVersion: v, ...payload }), 'seller.productForm.saved');
    if (type === 'valueDelete') return run(() => deleteOptionValue(shopId, productId, payload.optionType, payload.valueId, v), 'seller.optionManager.deleted');
    if (type === 'options') {
      let fallback = false;
      const ok = await run(async () => {
        let updated;
        try {
          updated = await updateVariantOptions(shopId, productId, variant.id, { expectedVersion: v, selections: payload.selections });
        } catch (error) {
          if (error?.code !== 'PRODUCT_VARIANT_HAS_ORDERS') throw error;
          fallback = true;
          return null;
        }
        const info = payload.info;
        if (info.sellerSku !== variant.sellerSku || (info.barcode ?? null) !== (variant.barcode ?? null) || info.weightGrams !== variant.weightGrams) {
          try {
            updated = await updateVariant(shopId, productId, variant.id, { expectedVersion: updated.version, ...info });
          } catch (error) {
            load(); // phân loại đã đổi xong -> nạp lại cho khớp, rồi báo lỗi phần mã SKU
            throw error;
          }
        }
        return updated;
      }, null);
      if (!ok) return false;
      if (!fallback) {
        onNotify?.('success', t('seller.variantTable.optionsChanged'));
        return true;
      }
      // SKU đã bán: giữ SKU cũ cho lịch sử đơn/đổi trả, tạo SKU mới đúng phân loại.
      onNotify?.('warning', t('seller.variantTable.hasOrders'));
      return variantAction('change', variant, payload.create);
    }
    if (type === 'change') {
      return run(async () => {
        const created = await addVariant(shopId, productId, { expectedVersion: v, ...payload });
        try {
          if (variant.quantityOnHand > variant.quantityReserved) {
            const note = t('seller.variantTable.movedNote', { sku: payload.sellerSku });
            await updateInventory(shopId, variant.id, { quantityOnHand: variant.quantityReserved, reorderPoint: variant.reorderPoint, note });
          }
          if (variant.status === 'ACTIVE') {
            await updateVariantStatus(shopId, productId, variant.id, { expectedVersion: created.version, status: 'INACTIVE' });
          }
        } catch (error) {
          load(); // SKU mới đã tạo -> nạp lại để bảng khớp dữ liệu thật
          throw error;
        }
        return getShopProduct(shopId, productId);
      }, 'seller.variantTable.changed');
    }
    return Promise.resolve(false);
  };

  const canPublish = can('shop.product.publish') && ['DRAFT', 'ARCHIVED'].includes(product.status);

  return (
    <div className="seller-detail product-editor-layout">
      <div className="seller-detail__main">
        {product.status === 'REMOVED' && (
          <p className="seller-note seller-note--danger">
            <Icon name="alert" size={18} />
            <span>{t('seller.productForm.removedNote')}</span>
          </p>
        )}
        <section className="account-card">
          <h2 className="account-card__title seller-section-title">{t('seller.productForm.basicTitle')}</h2>
          <BasicInfoFields value={basic} categories={categories} errors={errors} onChange={(key, value) => setBasic((b) => ({ ...b, [key]: value }))} />
          <div className="seller-form__actions product-save">
            <Button variant="ghost" disabled={busy} onClick={() => setBasic(basicFrom(product))}>
              {t('seller.productForm.reset')}
            </Button>
            <Button disabled={busy || !can('shop.product.update')} onClick={saveBasic}>
              {t('seller.productForm.saveInfo')}
            </Button>
          </div>
        </section>
        <section className="account-card">
          <h2 className="account-card__title seller-section-title">{t('seller.productForm.imagesTitle')}</h2>
          <ImageListEditor
            images={sorted.map(img => ({ ...img, colorCode: imageColorCode(img, product) }))}
            colors={product.options.find(o => o.type === 'COLOR')?.values ?? []}
            busy={busy || !can('shop.product.update')}
            onColorChange={(id, colorCode) => run(() => updateImageColor(shopId, productId, id, { expectedVersion: v, colorValueId: imageColorValueId(colorCode, product) }), 'seller.productForm.saved')}
            onAdd={(file, colorCode) => run(() => uploadProductImage(shopId, productId, file, { expectedVersion: v, altText: product.name, sortOrder: sorted.length, primary: sorted.length === 0, colorValueId: imageColorValueId(colorCode, product) }), 'seller.productForm.imageAdded')}
            onRemove={(id) => run(() => deleteImage(shopId, productId, id, v), 'seller.productForm.imageRemoved')}
            onPrimary={(id) => run(() => setPrimaryImage(shopId, productId, id, v), 'seller.productForm.saved')}
            onMove={moveImage}
          />
        </section>
        <section className="account-card seller-card">
          <div className="seller-toolbar">
            <h2 className="account-card__title">{t('seller.productForm.variantsTitle')}</h2>
            <span className="seller-toolbar__count">{t('seller.products.variants', { active: product.variants.filter((x) => x.status === 'ACTIVE').length, total: product.variants.length })}</span>
          </div>
          <OptionManager product={product} busy={busy} onAction={(type, payload) => variantAction(type, null, payload)} />
          <VariantTable product={product} busy={busy} onAction={variantAction} />
        </section>
      </div>

      <aside className="seller-detail__side product-side">
        <section className="account-card">
          <h2 className="account-card__title seller-section-title">{t('seller.productForm.publishTitle')}</h2>
          <dl className="order-sum">
            <div>
              <dt>{t('seller.products.columns.status')}</dt>
              <dd>
                <StatusBadge tone={statusTone(product.status)}>{t(`seller.productStatus.${product.status}`)}</StatusBadge>
              </dd>
            </div>
            <div>
              <dt>{t('seller.productForm.version')}</dt>
              <dd>v{product.version}</dd>
            </div>
            {product.publishedAt && (
              <div>
                <dt>{t('seller.productForm.publishedAt')}</dt>
                <dd>{formatDateTime(product.publishedAt, language)}</dd>
              </div>
            )}
            <div>
              <dt>{t('seller.products.columns.updated')}</dt>
              <dd>{formatDateTime(product.updatedAt, language)}</dd>
            </div>
          </dl>
          <div className="product-side__actions">
            {canPublish && (
              <Button fullWidth disabled={busy} onClick={() => run(() => publishProduct(shopId, productId, v), 'seller.products.published')}>
                {t('seller.products.publish')}
              </Button>
            )}
            {can('shop.product.publish') && product.status === 'ACTIVE' && (
              <Button variant="outline" fullWidth disabled={busy} onClick={() => run(() => unpublishProduct(shopId, productId, v), 'seller.products.unpublished')}>
                {t('seller.products.unpublish')}
              </Button>
            )}
          </div>
          {canPublish && <p className="cell-sub">{t('seller.productForm.publishRule')}</p>}
        </section>
        <p className="seller-note">
          <Icon name="info" size={18} />
          <span>{t('seller.productForm.versionNote')}</span>
        </p>
      </aside>
    </div>
  );
}

/**
 * /seller/products/new          — Thêm sản phẩm (POST /shops/{shopId}/products, tạo xong là Bản nháp; có nút "Lưu & đăng bán")
 * /seller/products/:productId   — Sửa sản phẩm (mỗi phần lưu riêng bằng API tương ứng, kèm version)
 * Bố cục: [thông tin cơ bản / hình ảnh / phân loại & SKU] | [cột phải: trạng thái + nút đăng bán]
 */
function ProductEditorScreen({ onNotify }) {
  const { t } = useLanguage();
  const { productId } = useParams();
  const { shopId } = useSeller();
  const isNew = !productId;

  return (
    <SellerPage
      title={isNew ? t('seller.productForm.createTitle') : t('seller.productForm.editTitle')}
      subtitle={isNew ? t('seller.productForm.createSubtitle') : undefined}
      back={{ to: '/seller/products', label: t('seller.nav.products') }}
    >
      <RequireShop>
        {isNew ? <CreateForm key={shopId} shopId={shopId} onNotify={onNotify} /> : <EditForm key={`${shopId}-${productId}`} shopId={shopId} productId={productId} onNotify={onNotify} />}
      </RequireShop>
    </SellerPage>
  );
}

export default ProductEditorScreen;
