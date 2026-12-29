import { useEffect, useState } from 'react';
import { Button, Select, SideSheet, Switch, Toast } from '@douyinfe/semi-ui';
import { ChevronRight, Monitor, Plus, Store, Trash2 } from 'lucide-react';
import { apiGet, apiPost } from '../api';
import { useI18n } from '../i18n';
import IcoPicker from '../components/IcoPicker';
import { type Authority, type Directory, validationError } from './authorityDirectory';

interface OptionNode {
  id?: number;
  authorityId?: number;
  name?: string;
  authorityName?: string;
  children?: OptionNode[];
}

function options(
  tree: OptionNode[],
  blocked: Set<number>,
  depth = 0,
): { value: number; label: string }[] {
  return tree.flatMap((node) => {
    const value = Number(node.authorityId ?? node.id);
    if (!value || blocked.has(value)) return [];
    return [
      { value, label: '　'.repeat(depth) + (node.authorityName ?? node.name ?? value) },
      ...options(node.children ?? [], blocked, depth + 1),
    ];
  });
}

export default function AuthorityEditor({
  record,
  index,
  close,
  saved,
}: {
  record: Authority;
  index: Directory;
  close: () => void;
  saved: (parentId: number) => void;
}) {
  const { t } = useI18n();
  const [form, setForm] = useState(record);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [tree, setTree] = useState<OptionNode[]>([]);
  const editing = !!record.authorityId;
  const locked = !editing && !record.parentId;
  const shop = record.adminType === 'shop';
  useEffect(() => {
    if (locked) return;
    let live = true;
    apiGet<OptionNode[]>('/authority/authority/getAllAuthority', { adminType: record.adminType })
      .then((nodes) => {
        if (live) setTree(nodes ?? []);
      })
      .catch((e) => {
        if (live) Toast.error(e.message);
      });
    return () => {
      live = false;
    };
  }, [locked, record.adminType]);
  const blocked = new Set(
    editing ? index.linearize([record]).map((item) => item.row.authorityId) : [],
  );
  const parents = [{ value: 0, label: t('顶级目录') }, ...options(tree, blocked)];
  if (record.parentId && !parents.some((item) => item.value === record.parentId)) {
    parents.push({
      value: record.parentId,
      label: index.byId.get(record.parentId)?.authorityName ?? String(record.parentId),
    });
  }
  function change(fields: Partial<Authority>) {
    setError('');
    setForm({ ...form, ...fields });
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    const { authorityId, hasChildren, ...fields } = form;
    const childAuth = form.childAuth.map((item) => ({
      authName: item.authName.trim(),
      authSn: item.authSn.trim(),
    }));
    const payload = {
      ...fields,
      authoritySn: form.authoritySn.trim(),
      authorityName: form.authorityName.trim(),
      childAuth,
    };
    const problem = validationError(
      { ...payload, authorityId },
      index.sorted,
      editing ? record : undefined,
    );
    if (problem) return setError(t(problem));
    if (childAuth.some((item) => !item.authName || !item.authSn))
      return setError(t('请完整填写细分权限'));
    if (new Set(childAuth.map((item) => item.authSn)).size !== childAuth.length)
      return setError(t('细分权限编码不能重复'));
    setSaving(true);
    try {
      if (editing) await apiPost('/authority/authority/update', { ...payload, authorityId });
      else await apiPost('/authority/authority/create', payload);
      Toast.success(editing ? t('更新成功') : t('创建成功'));
      saved(form.parentId);
    } catch (e) {
      setError(e instanceof Error ? e.message : t('保存失败'));
      setSaving(false);
    }
  }
  return (
    <SideSheet
      visible
      width="min(506px,100vw)"
      title={editing ? t('编辑权限') : record.parentId ? t('添加子目录') : t('添加权限')}
      onCancel={() => !saving && close()}
      maskClosable={false}
      footer={
        <div className="modal-footer">
          <Button onClick={close} disabled={saving}>
            {t('取消')}
          </Button>
          <Button theme="solid" form="authority-editor" htmlType="submit" loading={saving}>
            {t('保存')}
          </Button>
        </div>
      }
    >
      <form id="authority-editor" className="authority-editor" onSubmit={submit}>
        <div className="context">
          {shop ? <Store /> : <Monitor />}
          {shop ? t('店铺后台') : t('管理后台')}
          <ChevronRight />
          {parents.find((item) => item.value === form.parentId)?.label.trim()}
        </div>
        <label>
          {t('权限名称')} <em>*</em>
          <input
            autoFocus
            required
            maxLength={30}
            placeholder={t('请输入权限名称')}
            value={form.authorityName}
            onChange={(e) => change({ authorityName: e.target.value })}
          />
        </label>
        <label>
          {t('唯一编码')} <em>*</em>
          <input
            required
            maxLength={50}
            placeholder={t('仅限英文字母，如 productManage')}
            value={form.authoritySn}
            onChange={(e) => change({ authoritySn: e.target.value })}
          />
        </label>
        <div className="field">
          {t('上级目录')}
          <Select
            filter
            disabled={locked}
            aria-label={t('上级目录')}
            style={{ width: '100%' }}
            optionList={parents}
            value={form.parentId}
            onChange={(value) => change({ parentId: Number(value) })}
          />
        </div>
        <div className="pair">
          <div className="field">
            {t('权限图标')}
            <IcoPicker
              value={form.authorityIco}
              onChange={(authorityIco) => change({ authorityIco })}
            />
          </div>
          <label>
            {t('排序')}
            <input
              required
              type="number"
              min={-32768}
              max={32767}
              defaultValue={form.sortOrder}
              onChange={(e) => change({ sortOrder: Number(e.target.value) })}
            />
          </label>
        </div>
        <div className="visibility">
          {t('在菜单中显示')}
          <Switch
            size="small"
            aria-label={t('在菜单中显示')}
            checked={form.isShow === 1}
            onChange={(checked) => change({ isShow: checked ? 1 : 0 })}
          />
        </div>
        <div className="rightsHead">
          <b>{t('细分权限')}</b>
          <small>{form.childAuth.length}</small>
          <Button
            theme="borderless"
            icon={<Plus size={15} />}
            onClick={() => change({ childAuth: [...form.childAuth, { authName: '', authSn: '' }] })}
          >
            {t('添加细分权限')}
          </Button>
        </div>
        {!form.childAuth.length && <div className="blank">{t('暂未设置细分权限')}</div>}
        {form.childAuth.map((item, i) => (
          <div className="pair rightRow" key={i}>
            {(['authName', 'authSn'] as const).map((key) => {
              const label = key === 'authName' ? t('权限名称') : t('权限编码');
              return (
                <input
                  key={key}
                  aria-label={label + (i + 1)}
                  required
                  placeholder={label}
                  value={item[key]}
                  onChange={(e) =>
                    change({
                      childAuth: form.childAuth.map((part, j) =>
                        j === i ? { ...part, [key]: e.target.value } : part,
                      ),
                    })
                  }
                />
              );
            })}
            <Button
              type="tertiary"
              theme="borderless"
              aria-label={t('移除')}
              icon={<Trash2 size={16} />}
              onClick={() => change({ childAuth: form.childAuth.filter((_, j) => i !== j) })}
            />
          </div>
        ))}
        {error && <div role="alert">{error}</div>}
      </form>
    </SideSheet>
  );
}
