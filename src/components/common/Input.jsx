import { useId } from 'react';
import Icon from './Icon';
import './Input.css';

/**
 * Ô nhập liệu có label, gợi ý và thông báo lỗi.
 * - hideLabel: ẩn label khỏi mắt nhưng vẫn giữ cho trình đọc màn hình (dùng cho SearchBar)
 * - error: chuỗi lỗi (đã dịch). Có lỗi -> viền đỏ + icon + chữ, không chỉ dựa vào màu.
 * - floating: nhãn nằm TRONG ô như chữ gợi ý, khi gõ thì thu nhỏ lên góc trên (dùng ở trang thanh toán).
 *   Khi bật, placeholder tự đặt là 1 dấu cách để CSS biết ô đang trống (:placeholder-shown).
 * - required: bắt buộc nhập -> hiện dấu * đỏ sau nhãn
 * - startIcon: tên icon (hoặc phần tử) hiển thị ở đầu ô, ví dụ 'mail', 'lock'
 * - endSlot: phần tử đặt ở cuối ô, ví dụ nút hiện/ẩn mật khẩu
 *   (không dùng chung với floating)
 */
function Input({
  label,
  hideLabel = false,
  floating = false,
  required = false,
  hint,
  error,
  id,
  className = '',
  startIcon,
  endSlot,
  ...rest
}) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const hintId = hint ? `${inputId}-hint` : undefined;
  const errorId = error ? `${inputId}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;

  const input = (
    <input
      id={inputId}
      className="field__input"
      required={required}
      aria-required={required || undefined}
      aria-invalid={error ? 'true' : undefined}
      aria-describedby={describedBy}
      {...rest}
      placeholder={floating ? ' ' : rest.placeholder}
    />
  );

  const hasAdornment = Boolean(startIcon || endSlot);
  const control = hasAdornment ? (
    <div
      className={['field__control', startIcon ? 'field__control--start' : '', endSlot ? 'field__control--end' : '']
        .filter(Boolean)
        .join(' ')}
    >
      {startIcon && (
        <span className="field__icon">
          {typeof startIcon === 'string' ? <Icon name={startIcon} size={20} /> : startIcon}
        </span>
      )}
      {input}
      {endSlot && <span className="field__end">{endSlot}</span>}
    </div>
  ) : (
    input
  );

  return (
    <div className={`field ${floating ? 'field--floating' : ''} ${error ? 'field--error' : ''} ${className}`}>
      <label htmlFor={inputId} className={hideLabel ? 'visually-hidden' : 'field__label'}>
        {label}
        {required && (
          <span className="field__required" aria-hidden="true">
            {' '}*
          </span>
        )}
      </label>
      {control}
      {hint && !error && (
        <p id={hintId} className="field__hint">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="field__error" role="alert">
          <Icon name="alert" size={16} />
          {error}
        </p>
      )}
    </div>
  );
}

export default Input;
