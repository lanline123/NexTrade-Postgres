import { useEffect, useRef, useState } from 'react';
import { Button, Modal, SideSheet, Spin, Switch, Toast } from '@douyinfe/semi-ui';
import { Check, KeyRound, FileText, Tickets } from 'lucide-react';
import { apiGet, apiPost } from '../api';
import { useI18n } from '../i18n';
import './ecard-group.css';

interface Draft {
  groupName: string;
  deliveryType: 'code' | 'link';
  linkUrl: string;
  remark: string;
  isUse: number;
  syncHistory: boolean;
}

const empty: Draft = { groupName: '', deliveryType: 'code', linkUrl: '', remark: '', isUse: 0, syncHistory: false };


export default function ECardGroupDrawer({ groupId, onClose, onSaved }: {
  groupId: number | 'new' | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useI18n();
  const editing = typeof groupId === 'number';
  const [initial, setInitial] = useState(empty);
  const [draft, setDraft] = useState(empty);
  const [loading, setLoading] = useState(false);
  const [retry, setRetry] = useState(0);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [validate, setValidate] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const shared = draft.deliveryType === 'link';
  const name = draft.groupName.trim();
  const content = draft.linkUrl.trim();
  const badName = !name || Array.from(name).length > 255;
  const badContent = shared && (!content || content.includes('\0') || new TextEncoder().encode(content).length > 8192);
  const dirty = (Object.keys(empty) as (keyof Draft)[]).some(key => draft[key] !== initial[key]);

  useEffect(() => {
    if (groupId === null) return;
    let active = true;
    setValidate(false);
    setError('');
    setLoading(editing);
    setInitial(empty);
    setDraft(empty);
    if (editing) {
      apiGet<Draft & { groupId: number }>('/product/eCardGroup/detail', { id: groupId }).then(row => {
        if (!active) return;
        if (row?.groupId !== groupId || !row.groupName || (row.deliveryType === 'link' && !row.linkUrl)) {
          throw new Error(t('分组详情不完整，请重新加载'));
        }
        const next = { ...empty, groupName: row.groupName, deliveryType: row.deliveryType ?? 'code',
          linkUrl: row.linkUrl ?? '', remark: row.remark ?? '', isUse: row.isUse };
        setInitial(next);
        setDraft(next);
        setLoading(false);
      }).catch(e => { if (active) setError(e.message || t('加载失败')); });
    }
    return () => { active = false; };
  }, [groupId, retry, editing, t]);

  function change(patch: Partial<Draft>) {
    setDraft(prev => ({ ...prev, ...patch }));
    setError('');
  }

  function cancel() {
    if (saving) return;
    if (!dirty) return onClose();
    Modal.confirm({ title: t('放弃未保存的修改？'), okText: t('放弃修改'), cancelText: t('继续编辑'),
      okType: 'danger', onOk: onClose });
  }

  async function save() {
    if (saving || loading || groupId === null) return;
    setValidate(true);
    if (badName || badContent) {
      form.current?.querySelector<HTMLElement>(badName ? '#ecard-name' : '#ecard-content')?.focus();
      return;
    }
    setSaving(true);
    setError('');
    const payload = {
      groupName: name, remark: draft.remark.trim(),
      ...(shared ? { linkUrl: content } : {}),
    };
    try {
      if (editing) {
        await apiPost('/product/eCardGroup/update', { ...payload, groupId, syncHistory: shared && draft.syncHistory });
      } else {
        await apiPost('/product/eCardGroup/create', { ...payload, isUse: draft.isUse });
      }
      Toast.success(t(editing ? '更新成功' : '创建成功'));
      onSaved();
    } catch (e) {
      const message = e instanceof Error ? e.message : '';
      setError(message.includes('EOF while parsing a value at line 1 column 0')
        ? t('服务器未收到完整的分组信息，请重新保存。') : message || t('保存失败'));
    } finally {
      setSaving(false);
    }
  }

  const options = [
    { type: 'code', Icon: KeyRound, label: t('独立卡密'), hint: t('每件商品发一张卡密') },
    { type: 'link', Icon: FileText, label: t('固定内容'), hint: t('每次发放相同内容') },
  ] as const;

  return <SideSheet visible={groupId !== null} width="min(600px, 100vw)" onCancel={cancel}
    closable={!saving} maskClosable={!saving} closeOnEsc={!saving}
    title={<span className="ecg-title"><Tickets size={22} />{t(editing ? '编辑电子卡券分组' : '添加电子卡券分组')}</span>}
    bodyStyle={{ padding: 0 }}
    footer={<div className="ecg-footer">
      {!loading && error && <div role="alert">{error}</div>}
      <Button disabled={saving} onClick={cancel}>{t('取消')}</Button>
      <Button theme="solid" loading={saving} disabled={loading || (editing && !dirty)} onClick={save}>{t('保存')}</Button>
    </div>}>
    {loading ? <div className="ecg-loading">{error ? <>
      <p role="alert">{error}</p><Button onClick={() => setRetry(v => v + 1)}>{t('重新加载')}</Button>
    </> : <Spin />}</div> :
    <form ref={form} className="ecg-form" noValidate onSubmit={event => { event.preventDefault(); void save(); }}>
      <fieldset disabled={saving}>
        <div>
          <label htmlFor="ecard-name">{t('分组名称')} <b>*</b></label>
          <input id="ecard-name" required autoFocus value={draft.groupName} aria-invalid={validate && badName}
            placeholder={t('例如：年度会员兑换券')} onChange={e => change({ groupName: e.target.value })} />
          {validate && badName && <small role="alert">{t(name ? '分组名称不能超过255个字符' : '请输入分组名称')}</small>}
        </div>
        <div>
          <div className="ecg-label">{t('发放方式')}<small>{t(editing ? '不可更改' : '创建后不可更改')}</small></div>
          <div className="ecg-options" role="radiogroup" aria-label={t('发放方式')}>
            {options.filter(item => !editing || item.type === draft.deliveryType).map(({ type, Icon, label, hint }) =>
              <label key={type} className="ecg-option">
                <input type="radio" name="delivery" disabled={editing} checked={draft.deliveryType === type}
                  onChange={() => change({ deliveryType: type })} />
                <Icon size={20} /><span>{label}<small>{hint}</small></span>
                {draft.deliveryType === type && <Check size={17} />}
              </label>)}
          </div>
        </div>
        {shared && <div>
          <label htmlFor="ecard-content">{t('发放内容')} <b>*</b></label>
          <textarea id="ecard-content" required rows={4} placeholder={t('填写兑换码、使用说明或网址，可分行输入')} value={draft.linkUrl}
            aria-invalid={validate && badContent} onChange={e => change({ linkUrl: e.target.value })} />
          {validate && badContent ? <small role="alert">{t('请填写有效内容，最多 8192 字节')}</small>
            : <small>{t('发货后，买家可在订单详情中查看并复制内容。')}</small>}
        </div>}
        {(!editing || shared) && <div className="ecg-switch">
          <span>{t(editing ? '同步历史订单' : '启用分组')}
            <small className={draft.syncHistory ? 'ecg-warning' : ''}>{editing
              ? t(draft.syncHistory ? '将替换此分组所有已发订单中的内容' : '仅用于后续发货，已发订单保留原内容')
              : t(draft.isUse ? '可在商品中绑定' : '暂不允许商品绑定')}</small>
          </span>
          <Switch aria-label={t(editing ? '同步历史订单' : '启用分组')} disabled={saving}
            checked={editing ? draft.syncHistory : draft.isUse === 1}
            onChange={v => change(editing ? { syncHistory: v } : { isUse: v ? 1 : 0 })} />
        </div>}
        <div>
          <label htmlFor="ecard-remark">{t('备注')}<small>{t('选填')}</small></label>
          <textarea id="ecard-remark" rows={3} placeholder={t('记录分组用途或适用范围')} value={draft.remark}
            onChange={e => change({ remark: e.target.value })} />
        </div>
      </fieldset>
    </form>}
  </SideSheet>;
}
