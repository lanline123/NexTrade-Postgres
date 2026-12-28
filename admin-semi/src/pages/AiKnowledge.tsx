import { useEffect, useState } from 'react';
import { Button, Switch, Toast } from '@douyinfe/semi-ui';
import { FolderCog, LockKeyhole, Plus, Upload } from 'lucide-react';
import ListPage from '../framework/ListPage';
import { StatusBadge, StatusFilter } from '../framework/ListControls';
import { confirmDelete } from '../framework/confirm';
import { apiGet, apiPost } from '../api';
import { useI18n } from '../i18n';
import AiUnmatchedPanel from './AiUnmatchedPanel';
import { ShopDataCard } from './AiShopDataTrial';
import { KnowledgeEditor, GroupManager, KnowledgeImport, type GroupRow, type KnowledgeRow } from './AiKnowledgeTools';
import './aiKnowledge.css';

export default function AiKnowledge() {
  const { t } = useI18n();
  const [tab, setTab] = useState('library');
  const [groups, setGroups] = useState<GroupRow[]>([]);
  const [groupError, setGroupError] = useState(false);
  const [version, setVersion] = useState(0);
  const [pending, setPending] = useState<number>();
  const [panel, setPanel] = useState<'groups' | 'import' | 'new' | KnowledgeRow | null>(null);
  const [switching, setSwitching] = useState<number[]>([]);
  const refresh = () => setVersion(v => v + 1);
  const close = () => setPanel(null);

  useEffect(() => {
    let active = true;
    apiGet<GroupRow[]>('/im/aiKefu/knowledge/group/list').then(rows => {
      if (active) { setGroups(rows); setGroupError(false); }
    }).catch(() => { if (active) setGroupError(true); });
    return () => { active = false; };
  }, [version]);

  useEffect(() => {
    if (tab !== 'library') return;
    let active = true;
    apiGet<{ pending: number }>('/im/aiKefu/unmatched/count')
      .then(data => { if (active) setPending(data.pending); })
      .catch(() => { if (active) setPending(undefined); });
    return () => { active = false; };
  }, [tab]);

  async function toggle(row: KnowledgeRow, enabled: boolean) {
    setSwitching(ids => [...ids, row.id]);
    try {
      await apiPost('/im/aiKefu/knowledge/updateStatus', { id: row.id, status: Number(enabled) });
      refresh();
      Toast.success(t(enabled ? '已启用条目' : '已停用条目'));
    } catch (error) {
      Toast.error(error instanceof Error ? error.message : t('操作失败'));
    } finally {
      setSwitching(ids => ids.filter(id => id !== row.id));
    }
  }

  function remove(row: KnowledgeRow) {
    confirmDelete({
      title: t('删除知识条目？'), content: row.question, okText: t('删除'),
      onOk: async () => {
        try {
          await apiPost('/im/aiKefu/knowledge/del', { id: row.id });
          refresh();
          Toast.success(t('删除成功'));
        } catch (e) { Toast.error(e instanceof Error ? e.message : t('删除失败')); }
      },
    });
  }

  return (
    <div className="ak-page">
      <header className="ak-header">
        <StatusFilter label={t('知识库管理')} value={tab} onChange={setTab} options={[
          { value: 'library', label: t('知识条目') },
          { value: 'pending', label: t('待补充问题'), count: pending },
          { value: 'shop', label: t('店铺资料') },
        ]} />
        {tab === 'library' && <div className="ak-actions">
          <Button icon={<FolderCog size={16} />} onClick={() => setPanel('groups')}>{t('分组管理')}</Button>
          <Button icon={<Upload size={16} />} onClick={() => setPanel('import')}>{t('批量导入')}</Button>
          <Button theme="solid" icon={<Plus size={17} />} onClick={() => setPanel('new')}>{t('新增条目')}</Button>
        </div>}
      </header>
      <div className="ak-library" hidden={tab !== 'library'}>
        {groupError && <div role="alert" className="ak-error">{t('分组加载失败')}
          <Button theme="borderless" onClick={refresh}>{t('重试')}</Button></div>}
        <ListPage<KnowledgeRow> api="/im/aiKefu/knowledge/list" rowKey="id" reloadVersion={version}
          actionWidth={134}
          filters={[
            { field: 'keyword', label: t('关键词'), type: 'input', placeholder: t('搜索问题或答案'), width: 260 },
            { field: 'groupId', label: t('分组'), type: 'select', placeholder: t('全部分组'), width: 158,
              options: [{ label: t('未分组'), value: 0 }, ...groups.map(g => ({
                label: g.name + (g.editable ? '' : ' · ' + t('平台')), value: g.id,
              }))] },
            { field: 'status', label: t('状态'), type: 'select', placeholder: t('全部状态'), width: 120,
              options: [{ label: t('启用'), value: 1 }, { label: t('停用'), value: 0 }] },
          ]}
          columns={[
            { title: t('问题与答案'), dataIndex: 'question', render: (_, row) => (
              <button type="button" className="ak-entry" onClick={() => setPanel(row)}>
                <strong>{row.question}</strong>
                <span>{row.answer}</span>
                {row.similarQuestions.length > 0 && <small>{t('相似问法')} · {row.similarQuestions.length}</small>}
              </button>
            ) },
            { title: t('分组'), dataIndex: 'groupName', width: 130,
              render: name => <span className="ak-group-name" title={name}>{name || t('未分组')}</span> },
            { title: t('发送方式'), dataIndex: 'sendMode', width: 126,
              render: mode => <StatusBadge tone={mode === 'verbatim' ? 'neutral' : 'info'}>
                {t(mode === 'verbatim' ? '原样发送' : 'AI 润色')}</StatusBadge> },
            { title: t('近30天命中'), dataIndex: 'hitCount30d', width: 112,
              render: count => <span className="ak-hits"><span className="ak-narrow">{t('近30天命中')} · </span>{Number(count || 0).toLocaleString()}</span> },
            { title: t('状态'), dataIndex: 'status', width: 90,
              render: (status, row) => row.editable
                ? <Switch aria-label={t(status ? '停用' : '启用') + ' ' + row.question} checked={status === 1}
                    loading={switching.includes(row.id)} onChange={next => void toggle(row, next)} />
                : <StatusBadge tone={status ? 'positive' : 'neutral'}>{t(status ? '启用' : '停用')}</StatusBadge> },
          ]}
          rowActions={row => row.editable ? <>
            <Button theme="borderless" size="small" onClick={() => setPanel(row)}>{t('编辑')}</Button>
            <Button theme="borderless" size="small" type="danger" onClick={() => remove(row)}>{t('删除')}</Button>
          </> : <Button theme="borderless" size="small" type="tertiary" icon={<LockKeyhole size={13} />}
              onClick={() => setPanel(row)}>{t('平台只读')}</Button>}
        />
      </div>
      {tab === 'pending' && <AiUnmatchedPanel groups={groups} onPending={setPending} onSupplemented={refresh} />}
      {tab === 'shop' && <ShopDataCard />}
      {panel === 'groups' && <GroupManager groups={groups} onChange={refresh} onClose={close} />}
      {panel === 'import' && <KnowledgeImport onChange={refresh} onClose={close} />}
      {panel && (panel === 'new' || typeof panel === 'object') &&
        <KnowledgeEditor row={panel === 'new' ? undefined : panel} groups={groups} onClose={close} onSaved={refresh} />}
    </div>
  );
}
