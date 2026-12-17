import { useState } from 'react';
import Icon from './Icon';

function PrivateEvidence({ evidenceKey, loadUrl, label }) {
  const [error, setError] = useState('');
  if (/^https?:\/\//i.test(evidenceKey)) {
    return <a href={evidenceKey} target="_blank" rel="noreferrer"><img src={evidenceKey} alt={label} /></a>;
  }
  const open = async () => {
    const tab = window.open('', '_blank');
    setError('');
    try {
      const { url } = await loadUrl();
      if (tab) {
        tab.opener = null;
        tab.location = url;
      } else {
        setError('Trình duyệt đã chặn cửa sổ mới.');
      }
    } catch (cause) {
      tab?.close();
      setError(cause?.message || 'Không thể mở ảnh.');
    }
  };
  return <>
    <button type="button" className="account-link" onClick={open}><Icon name="image" size={18} />{label}</button>
    {error && <span role="alert">{error}</span>}
  </>;
}

export default PrivateEvidence;
