import { useSeller } from '../../../../hooks/useSeller';
import ProductOptionFields from './ProductOptionFields';

export default function OptionManager({ product, onAction, busy }) {
  const { can } = useSeller();
  return <ProductOptionFields
    options={product.options}
    disabled={busy || !can('shop.product.update')}
    persisted
    usage={(type, value) => product.variants.filter(variant => variant.selections?.[type] === value.code).length}
    onAdd={(optionType, value) => onAction('valueAdd', { optionType, ...value })}
    onUpdate={(optionType, original, value) => onAction('valueUpdate', { optionType, valueId: original.id, ...value })}
    onRemove={(optionType, value) => onAction('valueDelete', { optionType, valueId: value.id })}
  />;
}
