import { useEffect, useRef, useState } from 'react';
import { Button, Input, Modal, Popconfirm, SideSheet, Spin, Switch, Toast } from '@douyinfe/semi-ui';
import { ArrowLeft, CircleAlert, ClipboardPaste, Copy, Eye, EyeOff, FileSpreadsheet, KeyRound, Pencil, Plus, RefreshCw, Search, Tickets, Trash2, Upload } from 'lucide-react';
import { apiGet, apiPost, apiUpload } from '../api';
import { ListPager } from '../framework/ListControls';
import { useI18n } from '../i18n';

type Card = {
  cardId: number;
  cardNumber: string;
  cardPwd: string;
  isUse: number;
  orderId: number;
  addTime: string;
};
type Group = { groupId: number; groupName: string };
type Draft = Pick<Card, 'cardNumber' | 'cardPwd' | 'isUse'> & { cardId?: number };

function CardPassword({ value }: { value: string }) {
  const { t } = useI18n();
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!shown) return;
    const timeout = window.setTimeout(() => setShown(false), 15000);
    return () => window.clearTimeout(timeout);
  }, [shown]);
  const label = shown ? t('隐藏') : t('查看');
  return <div className="ec-secret">
    <span>{shown ? value : '••••••'}</span>
    <Button size="small" theme="borderless" type="tertiary" aria-label={label} title={label}
      icon={shown ? <EyeOff size={16} /> : <Eye size={16} />} onClick={() => setShown(!shown)} />
  </div>;
}

export function ECardSwitch({ id, value, group = false, disabled, onSaved }: {
  id: number; value: number; group?: boolean; disabled: boolean; onSaved: () => void;
}) {
  const { t } = useI18n();
  const [saving, setSaving] = useState(false);
  const label = group ? t('启用分组') : t('是否使用');
  const change = async (checked: boolean) => {
    if (saving || disabled) return;
    setSaving(true);
    try {
      const ok = await apiPost<boolean | null>(group ? '/product/eCardGroup/updateField' : '/product/eCard/updateField',
        { id, field: 'isUse', val: checked ? 1 : 0 });
      if (ok === false) throw new Error(t('状态更新失败'));
      onSaved();
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('状态更新失败') });
    } finally {
      setSaving(false);
    }
  };
  return <Switch aria-label={label} checked={Number(value) === 1} disabled={disabled || saving}
    loading={saving} onChange={change} />;
}

type PasteRow = {
  lineNo: number; raw: string; name: string; pwd: string; auto: boolean; error: string;
};

function splitPasteLine(raw: string): string[] {
  const tab = raw.indexOf('\t');
  if (tab >= 0) return [raw.slice(0, tab).trim(), raw.slice(tab + 1).trim()];
  const line = raw.trim();
  const dash = line.match(/^(.*?)\s*-{2,}\s*(.*)$/);
  if (dash) return [dash[1].trim(), dash[2].trim()];
  for (const sep of ['|', ';', ',', '，', '；']) {
    const idx = line.indexOf(sep);
    if (idx >= 0) return [line.slice(0, idx).trim(), line.slice(idx + 1).trim()];
  }
  const space = line.match(/^(\S+)\s+(.+)$/);
  if (space) return [space[1], space[2].trim()];
  return [line];
}

function parsePasteText(text: string): { rows: PasteRow[]; emptyCount: number } {
  const rows: PasteRow[] = [];
  let emptyCount = 0;
  const seen = new Map<string, number>();
  text.split(/\r\n|\r|\n/).forEach((raw, i) => {
    if (!raw.trim()) { emptyCount += 1; return; }
    const parts = splitPasteLine(raw);
    const row: PasteRow = { lineNo: i + 1, raw, name: '', pwd: '', auto: false, error: '' };
    if (parts.length === 1) {
      row.name = row.pwd = parts[0];
      row.auto = true;
    } else {
      [row.name, row.pwd] = parts;
      if (!row.name) row.error = '名称为空';
      else if (!row.pwd) row.error = '密码为空';
    }
    if (Array.from(row.name).length > 255 || Array.from(row.pwd).length > 255) row.error = '超过 255 个字符';
    if (!row.error) {
      const key = row.name;
      const first = seen.get(key);
      if (first !== undefined) row.error = `与第 ${first} 行重复`;
      else seen.set(key, row.lineNo);
    }
    rows.push(row);
  });
  return { rows, emptyCount };
}

export function CardImport({ group, onClose, onChanged }: { group: Group; onClose: () => void; onChanged: () => void }) {
  const { t } = useI18n();
  const [paste, setPaste] = useState(false);
  const [text, setText] = useState('');
  const [file, setFile] = useState<File>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const [reveal, setReveal] = useState(false);
  const { rows, emptyCount } = parsePasteText(text);
  const valid = rows.filter(row => !row.error);
  const chooseFile = (pasting: boolean) => {
    setPaste(pasting);
    setReveal(false);
    setError('');
  };
  const choose = (next?: File) => {
    if (!next || busy) return;
    if (!/\.xlsx$/i.test(next.name)) {
      setFile(undefined);
      setError(t('请选择 .xlsx 文件'));
    } else { setFile(next); setError(''); }
  };
  const submit = async () => {
    if (busy) return;
    if (paste ? !valid.length : !file) return;
    setError('');
    setBusy(true);
    setDone(0);
    try {
      if (paste) {
        const failed = rows.filter(row => row.error);
        let rejectedCount = 0;
        let imported = 0;
        let requestError = '';
        for (let offset = 0; offset < valid.length; offset += 500) {
          const batch = valid.slice(offset, offset + 500);
          try {
            const rejected = await apiPost<number[]>('/product/eCard/batchCreate', {
              groupId: group.groupId,
              cards: batch.map(row => ({ cardNumber: row.name, cardPwd: row.pwd })),
            });
            if (!Array.isArray(rejected) || rejected.some(i => !Number.isInteger(i) || i < 0 || i >= batch.length)) {
              throw new Error(t('导入失败'));
            }
            const skipped = new Set(rejected);
            failed.push(...batch.filter((_, i) => skipped.has(i)));
            rejectedCount += skipped.size;
            imported += batch.length - skipped.size;
            setDone(offset + batch.length);
          } catch (e) {
            for (let i = offset; i < valid.length; i++) failed.push(valid[i]);
            requestError = e instanceof Error ? e.message : t('导入失败');
            break;
          }
        }
        if (failed.length) {
          setText(failed.sort((a, b) => a.lineNo - b.lineNo).map(row => row.raw).join('\n'));
          setError([
            t('已导入 {count} 条，请核对剩余内容。', { count: imported }),
            rejectedCount ? t('其中 {count} 条卡号已存在或内容无效。', { count: rejectedCount }) : '',
            requestError,
          ].filter(Boolean).join(' '));
          setReveal(false);
          if (imported) onChanged();
          return;
        }
      } else if (file) {
        const ok = await apiUpload('/product/eCardGroup/import', file, { groupId: String(group.groupId) });
        if (ok === false) throw new Error(t('导入失败'));
      }
      Toast.success(t('导入成功'));
      onChanged();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : t('导入失败'));
    } finally { setBusy(false); }
  };
  return <Modal visible title={t('批量导入电子卡券')} width="min(600px, 96vw)"
    onCancel={onClose} onOk={submit} confirmLoading={busy} okText={t('确认导入')}
    okButtonProps={{ disabled: paste ? !valid.length : !file }} cancelButtonProps={{ disabled: busy }}
    closeOnEsc={!busy} maskClosable={false} closable={!busy}>
    <div className="ec-import-form">
      <strong>{group.groupName}</strong>
      <div className="ec-import-modes">
        <button disabled={busy} aria-pressed={!paste} onClick={() => chooseFile(false)}>
          <FileSpreadsheet size={16} />{t('文件导入')}</button>
        <button disabled={busy} aria-pressed={paste} onClick={() => chooseFile(true)}>
          <ClipboardPaste size={16} />{t('多行粘贴导入')}</button>
      </div>
      {paste ? <>
        <p>{t('每行一张，名称和密码可用制表符、空格、连续短横线、竖线、逗号或分号分隔。仅填一项时，名称和密码相同。')}</p>
        <textarea rows={4} aria-label={t('多行粘贴导入')} spellCheck={false} autoComplete="off" disabled={busy}
          value={text} onChange={event => { setText(event.target.value); setError(''); }} />
        {!!rows.length && <>
          <div className="ec-parse-bar">
            <strong>{t('拆分预览')}</strong>
            <Button size="small" theme="borderless" onClick={() => setReveal(!reveal)}>{reveal ? t('隐藏密码') : t('显示密码')}</Button>
            <Button disabled={busy} size="small" theme="borderless" onClick={() => { setText(''); setError(''); setReveal(false); }}>{t('清空')}</Button>
          </div>
          <div className="ec-parse-table">
            <table><thead><tr><th>#</th><th>{t('卡券名称')}</th><th>{t('卡券密码')}</th><th>{t('状态')}</th></tr></thead>
              <tbody>{rows.map(row => <tr key={row.lineNo}>
                <td>{row.lineNo}</td><td>{row.name || '—'}</td><td>{reveal ? row.pwd : '••••••'}</td>
                <td className={row.error ? 'ec-invalid' : ''}>{row.error ? t(row.error) : row.auto ? t('自动补齐') : t('正常')}</td>
              </tr>)}</tbody>
            </table>
          </div>
          <small aria-live="polite">{busy ? <>
            {t('正在批量导入，共 {count} 条', { count: valid.length })}
            {valid.length > 500 && ` (${done} / ${valid.length})`}
          </> :
            t('可导入 {valid} 条，自动补齐 {auto} 条，跳过空行 {empty} 条，异常 {invalid} 条', {
              valid: valid.length, auto: valid.filter(row => row.auto).length, empty: emptyCount, invalid: rows.length - valid.length,
            })}</small>
        </>}
      </> : <>
        <p>{t('导入 .xlsx 文件时，首行为表头，第一列为卡券名称，第二列为卡券密码。')}</p>
        <input ref={fileInput} hidden type="file" accept=".xlsx" onChange={e => { choose(e.target.files?.[0]); e.target.value = ''; }} />
        <button className="ec-drop" disabled={busy} onClick={() => fileInput.current?.click()}
          onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); choose(e.dataTransfer.files[0]); }}>
          <FileSpreadsheet size={30} />{file ? file.name : t('选择或拖入 .xlsx 文件')}
        </button>
      </>}
      {error && <div role="alert">{error}</div>}
    </div>
  </Modal>;
}

export function ECardInventory({ group, readOnly, onBack }: { group: Group; readOnly: boolean; onBack: () => void }) {
  const { t } = useI18n();
  const [rows, setRows] = useState<Card[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [keyword, setKeyword] = useState('');
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [importing, setImporting] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const { groupId, groupName } = group;
  const refresh = () => setRevision(n => n + 1);
  const find = (value: string) => {
    setSearch(value);
    setKeyword(value.trim());
    setPage(1);
    refresh();
  };
  const add = () => setDraft({ cardNumber: '', cardPwd: '', isUse: 0 });
  useEffect(() => {
    let current = true;
    setLoading(true);
    setFailed(false);
    apiGet<{ records: Card[]; total: number }>('/product/eCard/list', { groupId, page, size: 10, keyword })
      .then(result => {
        if (!current) return;
        const last = Math.max(1, Math.ceil(result.total / 10));
        if (page > last) { setPage(last); return; }
        setRows(result.records ?? []);
        setTotal(result.total);
      })
      .catch(() => { if (current) setFailed(true); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [groupId, page, keyword, revision]);

  const copy = async (card: Card) => {
    try {
      await navigator.clipboard.writeText([card.cardNumber, card.cardPwd].join('\n'));
      Toast.success(t('已复制卡券名称和密码'));
    } catch { Toast.error(t('复制失败，请允许浏览器访问剪贴板')); }
  };
  const save = async () => {
    if (!draft || saving || readOnly) return;
    if (!draft.cardNumber.trim() || !draft.cardPwd.trim()) {
      Toast.error(t('请填写卡券名称和密码'));
      return;
    }
    setSaving(true);
    try {
      const ok = await apiPost(draft.cardId ? '/product/eCard/update' : '/product/eCard/create', { ...draft, groupId });
      if (ok === false) throw new Error(t('保存失败'));
      setDraft(null);
      Toast.success(t('保存成功'));
      if (draft.cardId) refresh(); else find('');
    } catch (e) {
      Toast.error(e instanceof Error ? e.message : t('保存失败'));
    } finally { setSaving(false); }
  };
  const remove = async (id: number) => {
    try {
      const ok = await apiPost('/product/eCard/del', { id });
      if (ok === false) throw new Error(t('删除失败'));
      Toast.success(t('删除成功'));
      refresh();
    } catch (e) { Toast.error(e instanceof Error ? e.message : t('删除失败')); }
  };
  return <div className="ec-inventory">
    <div className="ec-stock">
      <div className="ec-toolbar">
        <div className="ec-context">
          <button className="ec-return" aria-label={t('返回分组')} title={t('返回分组')} onClick={onBack}><ArrowLeft size={17} /></button>
          <h2 title={groupName}>{groupName}</h2>
          <span aria-live="polite" className="ec-quantity">{!loading && !failed ? total : '…'}</span>
          {readOnly && <span>{t('只读')}</span>}
        </div>
        <div className="ec-controls">
          <Input prefix={<Search size={16} />} placeholder={t('搜索卡券名称')} aria-label={t('卡券名称')} value={search}
            showClear onChange={value => { setSearch(value); if (!value && keyword) find(''); }} onEnterPress={() => find(search)} />
          <Button onClick={() => find(search)}>{t('搜索')}</Button>
          {keyword && <Button theme="borderless" onClick={() => find('')}>{t('重置')}</Button>}
        </div>
        <div className="ec-commands">
          <Button theme="borderless" type="tertiary" title={t('刷新')} aria-label={t('刷新')}
            icon={<RefreshCw size={16} />} disabled={loading} onClick={refresh} />
          {!readOnly && <>
            <Button icon={<Upload size={16} />} onClick={() => setImporting(true)}>{t('批量导入')}</Button>
            <Button theme="solid" icon={<Plus size={16} />} onClick={add}>{t('添加电子卡券')}</Button>
          </>}
        </div>
      </div>
      <Spin spinning={loading}>
        {failed || !rows.length ? <div className="ec-empty">
          {!loading && <>
            {failed ? <CircleAlert size={36} /> : <Tickets size={42} />}
            <strong>{failed ? t('加载失败') : keyword ? t('没有匹配的卡券') : t('分组内暂无卡券')}</strong>
            {failed ? <Button onClick={refresh}>{t('重新加载')}</Button> : keyword ?
              <Button onClick={() => find('')}>{t('清空筛选')}</Button> : !readOnly &&
              <Button onClick={() => setImporting(true)}>{t('批量导入电子卡券')}</Button>}
          </>}
        </div> : <>
          <div className="ec-stock-row ec-stock-labels">
            <span>{t('卡券名称')}</span><span>{t('卡券密码')}</span><span>{t('使用状态')}</span>
            <span>{t('创建时间')}</span><span>{t('操作')}</span>
          </div>
          {rows.map(card => {
            const locked = Number(card.orderId) > 0;
            return <div className="ec-stock-row" key={card.cardId}>
              <div className="ec-name"><span className="ec-symbol"><KeyRound size={17} /></span>
                <div><h3>{card.cardNumber}</h3><small>ID {card.cardId}</small></div>
              </div>
              <CardPassword key={revision + ':' + card.cardId} value={card.cardPwd} />
              <div className="ec-toggle" title={locked ? t('已绑定订单') : undefined}>
                <span>{Number(card.isUse) ? t('已使用') : t('未使用')}</span>
                <ECardSwitch id={card.cardId} value={card.isUse} disabled={readOnly || locked || loading} onSaved={refresh} />
              </div>
              <time>{card.addTime || '—'}</time>
              <div className="ec-actions">
                <Button theme="borderless" size="small" title={t('复制卡券名称和密码')} icon={<Copy size={14} />}
                  onClick={() => copy(card)}>{t('复制')}</Button>
                {!readOnly && !locked && <>
                  <Button theme="borderless" type="tertiary" size="small" icon={<Pencil size={14} />}
                    onClick={() => setDraft({ cardId: card.cardId, cardNumber: card.cardNumber, cardPwd: card.cardPwd, isUse: Number(card.isUse) })}>{t('编辑')}</Button>
                  <Popconfirm title={t('确定删除卡券「{name}」？', { name: card.cardNumber })} okType="danger" onConfirm={() => remove(card.cardId)}>
                    <Button className="ec-delete" theme="borderless" type="tertiary" size="small"
                      icon={<Trash2 size={15} />} aria-label={t('删除') + ' ' + card.cardNumber} title={t('删除')} />
                  </Popconfirm>
                </>}
              </div>
            </div>;
          })}
        </>}
      </Spin>
      {!failed && total > 10 && <ListPager page={page} pageSize={10} total={total} onChange={setPage} />}
    </div>
    {importing && !readOnly && <CardImport group={group} onClose={() => setImporting(false)} onChanged={() => find('')} />}
    {draft && !readOnly && <SideSheet visible width="min(460px,100vw)" closeOnEsc={!saving} maskClosable={false}
      closable={!saving} title={draft.cardId ? t('编辑电子卡券') : t('添加电子卡券')} onCancel={() => setDraft(null)}
      footer={<div className="ecg-footer">
        <Button disabled={saving} onClick={() => setDraft(null)}>{t('取消')}</Button>
        <Button theme="solid" loading={saving} onClick={save}>{t('保存')}</Button>
      </div>}>
      <div className="ec-card-form">
        <strong>{groupName}</strong>
        <label>{t('卡券名称')}<Input autoFocus maxLength={255} disabled={saving} value={draft.cardNumber}
          onChange={cardNumber => setDraft({ ...draft, cardNumber })} /></label>
        <label>{t('卡券密码')}<Input mode="password" autoComplete="new-password" maxLength={255} disabled={saving}
          value={draft.cardPwd} onChange={cardPwd => setDraft({ ...draft, cardPwd })} /></label>
        <div className="ecg-switch"><span>{t('已使用')}</span>
          <Switch checked={draft.isUse === 1} aria-label={t('已使用')} disabled={saving}
            onChange={checked => setDraft({ ...draft, isUse: checked ? 1 : 0 })} />
        </div>
      </div>
    </SideSheet>}
  </div>;
}
