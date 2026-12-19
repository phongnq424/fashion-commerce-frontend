import Input from '../../../../components/common/Input';
import { useLanguage } from '../../../../hooks/useLanguage';
import { decimalInput, digits } from '../../../../utils/productEditor';

export default function PackagingFields({ value, onChange, error }) {
  const { t } = useLanguage();
  return (
    <div className="seller-form">
      <p className="field__label">{t('seller.productForm.packagingTitle')}</p>
      <p className="field__hint">{t('seller.productForm.packagingHint')}</p>
      <div className="seller-form__row seller-form__row--4">
        {['weightGrams', 'lengthCm', 'widthCm', 'heightCm'].map(key => (
          <Input key={key} label={t(`seller.productForm.${key === 'weightGrams' ? 'weight' : key}`)}
            inputMode={key === 'weightGrams' ? 'numeric' : 'decimal'} value={value[key] ?? ''}
            onChange={event => {
              const next = event.target.value.replace(',', '.');
              if (key === 'weightGrams') onChange(key, digits(next));
              else if (decimalInput(next)) onChange(key, next);
            }} />
        ))}
      </div>
      {error && <p className="field__error" role="alert">{error}</p>}
    </div>
  );
}
