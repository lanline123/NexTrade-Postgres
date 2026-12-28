import { useRef, useState } from 'react';
import { Button, Input, Modal, Select, SideSheet, Switch, TextArea, Toast } from '@douyinfe/semi-ui';
import { Check, FileSpreadsheet, Folder, LockKeyhole, Pencil, Plus, Trash2, X } from 'lucide-react';
import { apiDownload, apiPost, apiUpload } from '../api';
import { confirmAction, confirmDelete } from '../framework/confirm';
import { StatusFilter } from '../framework/ListControls';
import { useI18n } from '../i18n';

type Entry = {
  question: string; answer: string; similarQuestions: string[];
  groupId: number; sendMode: string; status: number;
};
export type KnowledgeRow = Entry & {
  id: number; shopId: number; groupName: string; editable: boolean; hitCount30d: number;
};
export type GroupRow = { id: number; name: string; entryCount: number; editable: boolean };
export type KnowledgeDraft = { id: number; knowledge: Entry; fromServantReply: boolean };
type Actions = { onChange: () => void; onClose: () => void };
const base = '/im/aiKefu/knowledge/';
const blank: Entry = { question: '', answer: '', similarQuestions: [], groupId: 0, sendMode: 'rewrite', status: 1 };
const lengthOf = (value: string) => Array.from(value.trim()).length;

export function KnowledgeEditor({ row, draft, groups, onClose, onSaved }: {
  row?: KnowledgeRow; draft?: KnowledgeDraft; groups: GroupRow[]; onClose: () => void; onSaved: () => void;
}) {
  const { t } = useI18n();
  const original = draft?.knowledge ?? row ?? blank;
  const [values, setValues] = useState<Entry>(original);
  const [similar, setSimilar] = useState(original.similarQuestions.join('\n'));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const readOnly = !!row && !row.editable;
  const variants = [...new Set(similar.split(/[｜|\n]/).map(x => x.trim()).filter(x => x && x !== values.question.trim()))];
  const validation = lengthOf(values.question) > 100 ? t('问题最多 100 字')
    : lengthOf(values.answer) > 2000 ? t('答案最多 2000 字')
    : variants.length > 20 ? t('最多填写 20 条相似问法')
    : variants.some(v => lengthOf(v) > 100) ? t('每条相似问法最多 100 字') : '';
  const valid = !!values.question.trim() && !!values.answer.trim() && !validation;
  const patch = (data: Partial<Entry>) => { setValues(prev => ({ ...prev, ...data })); setError(''); };
  const title = readOnly ? '查看平台条目' : draft ? '补充答案' : row ? '编辑知识条目' : '新增知识条目';

  function cancel() {
    if (saving) return;
    const unchanged = (Object.keys(blank) as (keyof Entry)[]).every(key => values[key] === original[key]);
    if (readOnly || (similar === original.similarQuestions.join('\n') && unchanged)) {
      onClose();
      return;
    }
    confirmAction({ title: t('放弃未保存的修改？'), okText: t('放弃修改'), cancelText: t('继续编辑'), onOk: onClose });
  }

  async function save() {
    if (!valid || saving || readOnly) return;
    const knowledge = {
      id: row?.id ?? 0, question: values.question.trim(), answer: values.answer.trim(), similarQuestions: variants,
      groupId: values.groupId, sendMode: values.sendMode, status: values.status,
    };
    setSaving(true);
    try {
      if (draft) await apiPost('/im/aiKefu/unmatched/supplement', { id: draft.id, knowledge });
      else await apiPost(base + 'save', knowledge);
      Toast.success(t(draft ? '已转入知识库' : '保存成功'));
      onSaved();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : t('保存失败'));
    } finally { setSaving(false); }
  }

  return (
    <SideSheet visible title={t(title)} width="min(560px, 100vw)" onCancel={cancel}
      footer={<div className="modal-footer">
        <Button disabled={saving} onClick={cancel}>{t(readOnly ? '关闭' : '取消')}</Button>
        {!readOnly && <Button theme="solid" disabled={!valid} loading={saving} onClick={save}>
          {t(draft ? '保存并解决' : '保存条目')}</Button>}
      </div>}>
      <div className="ak-form">
        {draft?.fromServantReply && <div className="ak-note">{t('已填入脱敏后的客服回复，请核对后保存。')}</div>}
        <div><h4>{t('问题')}<small>{lengthOf(values.question)} / 100</small></h4>
          <Input aria-label={t('问题')} disabled={saving} readonly={readOnly} value={values.question}
            placeholder={t('例如，订单付款后多久发货？')} onChange={question => patch({ question })} />
        </div>
        <div><h4>{t('相似问法')}<small>{variants.length} / 20</small></h4>
          <TextArea aria-label={t('相似问法')} disabled={saving} readonly={readOnly} rows={3} value={similar}
            placeholder={t('每行一种问法，也可以用竖线分隔')} onChange={v => { setSimilar(v); setError(''); }} />
          <p>{t('每条最多 100 字，重复问法会自动合并。')}</p>
        </div>
        <div><h4>{t('答案')}<small>{lengthOf(values.answer)} / 2000</small></h4>
          <TextArea aria-label={t('答案')} disabled={saving} readonly={readOnly} rows={6} value={values.answer}
            placeholder={t('填写准确、完整的客服答复')} onChange={answer => patch({ answer })} />
        </div>
        <div><h4>{t('分组')}</h4>
          {readOnly ? row.groupName || t('未分组') : <Select aria-label={t('条目分组')} style={{ width: '100%' }}
            filter disabled={saving} value={values.groupId} onChange={v => patch({ groupId: Number(v) })}
            optionList={[{ value: 0, label: t('未分组') }, ...groups.filter(g => g.editable).map(g => ({ value: g.id, label: g.name }))]} />}
        </div>
        <div><h4>{t('发送方式')}</h4>
          <div className="ak-modes">
            {['rewrite', 'verbatim'].map(mode => (
              <button type="button" key={mode} aria-pressed={values.sendMode === mode} disabled={readOnly || saving}
                onClick={() => patch({ sendMode: mode })}>
                <strong>{t(mode === 'rewrite' ? 'AI 润色' : '原样发送')}</strong>
                <span>{t(mode === 'rewrite' ? '结合对话组织回答' : '精确匹配时直接发送答案')}</span>
              </button>
            ))}
          </div>
        </div>
        <h4>{t('启用条目')}<Switch aria-label={t('启用条目')} disabled={readOnly || saving} checked={values.status === 1}
          onChange={enabled => patch({ status: Number(enabled) })} /></h4>
        {validation && <div className="ak-error" role="alert">{validation}</div>}
        {error && <div className="ak-error" role="alert">{error}</div>}
      </div>
    </SideSheet>
  );
}

export function GroupManager({ groups, onChange, onClose }: Actions & { groups: GroupRow[] }) {
  const { t } = useI18n();
  const [id, setId] = useState(0);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const reset = () => { setId(0); setName(''); };
  async function change(remove?: GroupRow) {
    if (busy || (!remove && !name.trim())) return;
    setBusy(true);
    try {
      if (remove) await apiPost(base + 'group/del', { id: remove.id });
      else await apiPost(base + 'group/save', { id, name: name.trim() });
      if (!remove || remove.id === id) reset();
      onChange();
      Toast.success(t(remove ? '已删除分组' : '分组已保存'));
    } catch (e) { Toast.error(e instanceof Error ? e.message : t('操作失败')); }
    finally { setBusy(false); }
  }
  return (
    <Modal visible width="min(500px, 96vw)" title={t('分组管理')} footer={null} onCancel={onClose}>
      <div className="ak-group-edit">
        <Input value={name} maxLength={50} disabled={busy} onChange={setName} onEnterPress={() => void change()}
          aria-label={t('分组名称')} placeholder={t('输入分组名称，最多 50 字')} />
        <Button icon={id ? <Check size={15} /> : <Plus size={15} />} theme="solid" disabled={!name.trim()}
          loading={busy} onClick={() => void change()}>{t(id ? '保存' : '新建分组')}</Button>
        {!!id && <Button icon={<X size={15} />} aria-label={t('取消重命名')} onClick={reset} />}
      </div>
      <div className="ak-groups">
        {!groups.length && <p>{t('还没有分组，可以在上方创建。')}</p>}
        {groups.map(g => <div key={g.id}>
          <Folder size={17} /><strong>{g.name}</strong><span>{g.entryCount} {t('条')}</span>
          {g.editable ? <>
            <Button theme="borderless" disabled={busy} aria-label={t('重命名') + ' ' + g.name}
              icon={<Pencil size={15} />} onClick={() => { setName(g.name); setId(g.id); }} />
            <Button theme="borderless" type="danger" disabled={busy} aria-label={t('删除') + ' ' + g.name}
              icon={<Trash2 size={15} />} onClick={() => confirmDelete({
                title: t('删除分组？'), content: g.name + ' · ' + t('组内条目将移至未分组。'),
                okText: t('删除'), onOk: () => change(g),
              })} />
          </> : <span><LockKeyhole size={13} /> {t('平台只读')}</span>}
        </div>)}
      </div>
    </Modal>
  );
}

type ImportResult = {
  created: number; updated: number; createdGroups: string[]; failed: { row: number; reason: string }[];
};

export function KnowledgeImport({ onChange, onClose }: Actions) {
  const { t } = useI18n();
  const [method, setMethod] = useState('file');
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [result, setResult] = useState<ImportResult>();
  const input = useRef<HTMLInputElement>(null);
  const lines = text.split(/\r?\n/).filter(line => line.trim());
  const invalid = lines.findIndex(line => {
    const count = line.split('\t').length;
    return count < 3 || count > 4;
  });
  const hasHeader = lines[0]?.startsWith('问题\t相似问法\t答案');
  const textError = hasHeader ? t('请移除首行表头，只粘贴数据行。')
    : lines.length > 500 ? t('一次最多导入 500 行') : invalid >= 0
    ? t('第 {row} 行需要用 Tab 分隔为三到四列。', { row: invalid + 1 }) : '';
  const excel = method === 'file';
  function select(files: FileList) {
    if (busy || !files.length) return;
    const next = files[0];
    const message = files.length > 1 || !/\.xlsx$/i.test(next.name) ? t('请只选择一个 .xlsx 文件')
      : !next.size || next.size > 2 * 1024 * 1024 ? t('文件不能为空或超过 2 MB') : '';
    setError(message);
    setFile(message ? null : next);
  }
  async function run() {
    if (busy || (excel ? !file : !lines.length || textError)) return;
    setBusy(true);
    setError('');
    try {
      const report = excel ? await apiUpload<ImportResult>(base + 'import', file!)
        : await apiPost<ImportResult>(base + 'importText', { text });
      setResult(report);
      onChange();
    } catch (e) { setError(e instanceof Error ? e.message : t('导入失败')); }
    finally { setBusy(false); }
  }
  return (
    <Modal visible title={t(result ? '导入结果' : '批量导入知识条目')} width="min(580px, 96vw)"
      onCancel={() => { if (!busy) onClose(); }} maskClosable={false}
      footer={<div className="modal-footer">
        {!result && <Button disabled={busy} onClick={onClose}>{t('取消')}</Button>}
        <Button theme="solid" loading={busy} disabled={!result && (excel ? !file : !lines.length || !!textError)}
          onClick={result ? onClose : run}>{t(result ? '完成' : '开始导入')}</Button>
      </div>}>
      {result ? <div className="ak-report">
        <div>{[['新增', result.created], ['更新', result.updated], ['失败', result.failed.length]].map(([label, n]) =>
          <span key={label}>{t(String(label))}<strong>{n}</strong></span>)}</div>
        {!!result.createdGroups.length && <p>{t('新建分组')} · {result.createdGroups.join('、')}</p>}
        {!!result.failed.length && <ol>{result.failed.map(f => <li key={f.row}>
          {t('第 {row} 行', { row: excel ? f.row : f.row - 1 })} · {f.reason}
        </li>)}</ol>}
      </div> : <div className="ak-import">
        <StatusFilter label={t('导入方式')} value={method} options={[
          { value: 'file', label: t('Excel 文件') }, { value: 'text', label: t('粘贴文本') },
        ]} onChange={next => { if (!busy) { setMethod(next); setError(''); } }} />
        {excel ? <>
          <input ref={input} type="file" hidden accept=".xlsx" onChange={e => {
            if (e.target.files) select(e.target.files);
            e.target.value = '';
          }} />
          <button className="ak-drop" type="button" disabled={busy} onClick={() => input.current?.click()}
            onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); select(e.dataTransfer.files); }}>
            <FileSpreadsheet size={30} /><strong>{file?.name || t('拖放文件到这里，或点击选择')}</strong>
            <span>{file ? t('点击更换文件') : t('仅支持 .xlsx，最大 2 MB')}</span>
          </button>
          <Button theme="borderless" loading={downloading} onClick={async () => {
            setDownloading(true);
            try { await apiDownload(base + 'importTemplate', {}, 'ai-knowledge-template.xlsx'); }
            catch (e) { Toast.error(e instanceof Error ? e.message : t('下载失败')); }
            finally { setDownloading(false); }
          }}>{t('下载导入模板')}</Button>
        </> : <>
          <p>{t('从表格复制数据行，不含表头。按问题、相似问法、答案、分组的顺序粘贴，列之间用 Tab 分隔。')}</p>
          <TextArea rows={6} disabled={busy} value={text} onChange={v => { setText(v); setError(''); }}
            placeholder={'多久发货？\t什么时候发货｜何时发货\t付款后两天内发货\t物流'} />
          <small>{lines.length} / 500</small>
        </>}
        {(error || (!excel && textError)) && <p role="alert" className="ak-error">{error || textError}</p>}
        <div className="ak-note">{t('最多导入 500 行。同名问题会更新答案和相似问法。填写分组会更新归属，不存在的分组将自动创建。')}</div>
      </div>}
    </Modal>
  );
}
