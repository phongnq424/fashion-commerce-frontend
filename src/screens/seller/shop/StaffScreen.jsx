import { useCallback, useEffect, useState } from 'react';
import Button from '../../../components/common/Button';
import Dialog from '../../../components/common/Dialog';
import Icon from '../../../components/common/Icon';
import Input from '../../../components/common/Input';
import StatusBadge from '../../../components/common/StatusBadge';
import { useAuth } from '../../../hooks/useAuth';
import { useLanguage } from '../../../hooks/useLanguage';
import { useSeller } from '../../../hooks/useSeller';
import { ASSIGNABLE_ROLES, getMembers, inviteMember, removeMember } from '../../../services/seller/staffService';
import { formatDateTime, statusTone } from '../../../utils/status';
import RequireShop from '../components/RequireShop';
import SellerPage from '../components/SellerPage';

import { fetchAllSlices } from '../../../services/seller/constants';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const ERROR_KEYS = {
  SHOP_MEMBER_EXISTS: 'seller.staff.errors.exists',
  SHOP_ROLE_INVALID: 'seller.staff.errors.roles',
  SHOP_OWNER_ROLE_LOCKED: 'seller.staff.errors.ownerLocked',
};

function StaffTable({ shopId, onNotify }) {
  const { t, language } = useLanguage();
  const { user } = useAuth();
  const { can } = useSeller();
  const [members, setMembers] = useState([]);
  const [dialog, setDialog] = useState(null); // { type: invite|remove, member }
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setMembers((await fetchAllSlices((page) => getMembers(shopId, page))).items);
  }, [shopId]);

  useEffect(() => {
    load().catch((error) => console.error(error));
  }, [load]);

  const open = (type, member = null) => {
    setDialog({ type, member });
    setEmail('');
  };

  const run = async (action, successKey) => {
    setBusy(true);
    try {
      await action();
      onNotify?.('success', t(successKey));
      setDialog(null);
      return true;
    } catch (error) {
      console.error(error);
      onNotify?.('error', t(ERROR_KEYS[error?.code] ?? 'account.actionError'));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    const { type, member } = dialog;
    if (type === 'invite') {
      if (!EMAIL.test(email.trim())) return onNotify?.('warning', t('seller.errors.email'));
      if (await run(() => inviteMember(shopId, { email, roles: ['SHOP_STAFF'] }), 'seller.staff.toast.invited')) load();
    }
    if (type === 'remove' && (await run(() => removeMember(shopId, member.memberId), 'seller.staff.toast.removed'))) load();
    return undefined;
  };

  const me = (member) => member.email.toLowerCase() === user?.email?.toLowerCase();

  return (
    <>
      <section className="account-card seller-card">
        <div className="seller-toolbar">
          <h2 className="account-card__title">{t('seller.staff.listTitle', { count: members.length })}</h2>
          <div className="seller-toolbar__count staff-actions">
            <Button size="sm" disabled={!can('shop.staff.invite')} onClick={() => open('invite')}>
              + {t('seller.staff.invite')}
            </Button>
          </div>
        </div>
        <div className="seller-table-wrap">
          <table className="seller-table">
            <thead>
              <tr>
                <th>{t('seller.staff.columns.member')}</th>
                <th>{t('seller.staff.roles')}</th>
                <th>{t('seller.products.columns.status')}</th>
                <th>{t('seller.staff.columns.joined')}</th>
                <th className="actions">{t('seller.products.columns.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {members.map((member) => {
                const owner = member.roles.includes('SHOP_OWNER');
                return (
                  <tr key={member.memberId}>
                    <td>
                      <div className="cell-product">
                        <span className="seller-avatar" style={{ width: 36, height: 36 }} aria-hidden="true">
                          {member.displayName.charAt(0).toUpperCase()}
                        </span>
                        <span>
                          <strong>{member.displayName}</strong>
                          {me(member) && <span className="cell-sub">{t('seller.staff.you')}</span>}
                          <span className="cell-sub">{member.email}</span>
                        </span>
                      </div>
                    </td>
                    <td>
                      <div className="role-chips">
                        {member.roles.map((role) => (
                          <span key={role} className={`role-chip ${role === 'SHOP_OWNER' ? 'role-chip--owner' : ''}`}>
                            {t(`seller.roles.${role}`)}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td>
                      <StatusBadge tone={statusTone(member.status)}>{t(`seller.memberStatus.${member.status}`)}</StatusBadge>
                    </td>
                    <td>{member.joinedAt ? formatDateTime(member.joinedAt, language) : t('seller.staff.invitedOn', { date: formatDateTime(member.createdAt, language) })}</td>
                    <td className="actions">
                      {!owner && !me(member) && (
                        <>
                          <button type="button" className="text-btn text-btn--danger" disabled={!can('shop.staff.remove')} onClick={() => open('remove', member)}>
                            {member.status === 'INVITED' ? t('seller.staff.revoke') : t('seller.staff.remove')}
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="account-card">
        <h2 className="account-card__title seller-section-title">
          <Icon name="shield" size={18} />
          {t('seller.staff.rolesGuide')}
        </h2>
        <dl className="info-list">
          {['SHOP_OWNER', ...ASSIGNABLE_ROLES.map((r) => r.code)].map((code) => (
            <div key={code} className="info-list__row">
              <dt>{t(`seller.roles.${code}`)}</dt>
              <dd>{t(`seller.roleHints.${code}`)}</dd>
            </div>
          ))}
        </dl>
      </section>

      <Dialog
        open={dialog !== null}
        onClose={() => setDialog(null)}
        size={dialog?.type === 'invite' ? 'md' : 'sm'}
        title={dialog ? t(`seller.staff.dialogs.${dialog.type}`, { name: dialog.member?.displayName ?? '' }) : ''}
        description={dialog?.type === 'remove' ? t('seller.staff.removeText') : undefined}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDialog(null)}>
              {t('common.cancel')}
            </Button>
            <Button className={dialog?.type === 'remove' ? 'btn--danger' : ''} disabled={busy} onClick={submit}>
              {busy ? t('common.saving') : t(`seller.staff.confirm.${dialog?.type ?? 'invite'}`)}
            </Button>
          </>
        }
      >
        {dialog?.type === 'invite' && (
          <div className="seller-form">
            <Input label={t('seller.fields.email')} type="email" value={email} placeholder="nhanvien@gmail.com" hint={t('seller.staff.inviteHint')} onChange={(e) => setEmail(e.target.value)} />
            <p className="account-muted">{t('seller.roleHints.SHOP_STAFF')}</p>
          </div>
        )}
      </Dialog>
    </>
  );
}

/**
 * /seller/staff — Nhân viên shop (GET /shops/{shopId}/members):
 * mời nhân viên bằng email và xoá / thu hồi lời mời; nhân viên tự rời shop ở danh sách shop.
 */
function StaffScreen({ onNotify }) {
  const { t } = useLanguage();
  const { shopId } = useSeller();
  return (
    <SellerPage title={t('seller.staff.title')} subtitle={t('seller.staff.subtitle')}>
      <RequireShop>
        <StaffTable key={shopId} shopId={shopId} onNotify={onNotify} />
      </RequireShop>
    </SellerPage>
  );
}

export default StaffScreen;
