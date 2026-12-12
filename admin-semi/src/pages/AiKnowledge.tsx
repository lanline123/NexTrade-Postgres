/**
* AI 客服知识库管理（AI2，）。
*
* 后端契约（root/im/ai_knowledge）：
* - GET /im/aiKefu/knowledge/list?page&size&keyword&groupId&status
* - POST /im/aiKefu/knowledge/save | updateStatus | del
* - GET /im/aiKefu/knowledge/group/list；POST group/save | group/del
* - POST /im/aiKefu/knowledge/import（xlsx）| importText（粘贴 TSV）
* - GET /im/aiKefu/knowledge/importTemplate
*
* 作用域：平台账号管平台级条目；店铺账号管本店条目，平台条目只读展示
* （editable=false，编辑/删除/启停按钮不出现）。
*/
import { useCallback, useEffect, useState} from 'react';
import { Button, Input, Modal, Popconfirm, Space, Tag, TextArea, Toast, Typography} from '@douyinfe/semi-ui';
import ListPage from '../framework/ListPage';
import type { ColumnConfig} from '../framework/types';
import { apiDownload, apiGet, apiPost, apiUpload} from '../api';
import { useI18n} from '../i18n';
import AiUnmatchedPanel from './AiUnmatchedPanel';
import { ShopDataCard} from './AiShopDataTrial';

const { Text} = Typography;

interface KnowledgeRow {
id: number;
shopId: number;
groupId: number;
groupName: string;
question: string;
similarQuestions: string[];
answer: string;
sendMode: string;
status: number;
hitCount30d: number;
editable: boolean;
}

interface GroupRow {
id: number;
shopId: number;
name: string;
entryCount: number;
editable: boolean;
}

interface ImportResult {
created: number;
updated: number;
createdGroups: string[];
failed: Array<{ row: number; reason: string}>;
}

export default function AiKnowledge() {
const { t} = useI18n();
const [groups, setGroups] = useState<GroupRow[]>([]);
const [reloadKey, setReloadKey] = useState(0);
const [importOpen, setImportOpen] = useState(false);
const [pasteText, setPasteText] = useState('');
const [groupOpen, setGroupOpen] = useState(false);
const [newGroupName, setNewGroupName] = useState('');
const [editRequest, setEditRequest] = useState<KnowledgeRow | null>(null);

const loadGroups = useCallback(async () => {
try {
setGroups(await apiGet<GroupRow[]>('/im/aiKefu/knowledge/group/list'));
} catch {
setGroups([]);
}
}, []);

useEffect(() => {
void loadGroups();
}, [loadGroups, reloadKey]);

const refresh = () => setReloadKey((k) => k + 1);

const showImportResult = (r: ImportResult) => {
const failText = r.failed.length
? `，失败 ${r.failed.length} 行（${r.failed.slice(0, 3).map((f) => `第${f.row}行：${f.reason}`).join('；')}）`
: '';
Toast.success({
content: `导入完成：新建 ${r.created}、更新 ${r.updated}${failText}`,
});
setImportOpen(false);
refresh();
};

const onUpload = async (file: File) => {
try {
showImportResult(await apiUpload<ImportResult>('/im/aiKefu/knowledge/import', file));
} catch (e) {
Toast.error({ content: e instanceof Error? e.message: t('导入失败')});
}
};

const onPasteImport = async () => {
try {
showImportResult(
await apiPost<ImportResult>('/im/aiKefu/knowledge/importText', { text: pasteText}),
);
setPasteText('');
} catch (e) {
Toast.error({ content: e instanceof Error? e.message: t('导入失败')});
}
};

const toggleStatus = async (row: KnowledgeRow) => {
try {
await apiPost('/im/aiKefu/knowledge/updateStatus', {
id: row.id,
status: row.status === 1? 0: 1,
});
refresh();
} catch (e) {
Toast.error({ content: e instanceof Error? e.message: t('操作失败')});
}
};

const editableGroups = groups.filter((g) => g.editable);
const groupOptions = [
{ label: t('未分组'), value: 0},
...editableGroups.map((g) => ({ label: g.name, value: g.id})),
];

const columns: ColumnConfig<KnowledgeRow>[] = [
{
title: t('问题'),
dataIndex: 'question',
render: (v: string, row) => (
<Space>
<Text ellipsis={{ showTooltip: true}} style={{ maxWidth: 320}}>{v}</Text>
{row.shopId === 0 && <Tag color="blue">{t('平台')}</Tag>}
{row.sendMode === 'verbatim' && <Tag color="orange">{t('原样发送')}</Tag>}
</Space>
),
},
{ title: t('分组'), dataIndex: 'groupName', width: 130},
{
title: t('答案'),
dataIndex: 'answer',
render: (v: string) => (
<Text ellipsis={{ showTooltip: true}} style={{ maxWidth: 380}}>{v}</Text>
),
},
{ title: t('近30天命中'), dataIndex: 'hitCount30d', width: 110},
{
title: t('状态'),
dataIndex: 'status',
width: 90,
render: (v: number) => (v === 1? <Tag color="green">{t('启用')}</Tag>: <Tag>{t('停用')}</Tag>),
},
];

return (
<div>
<ShopDataCard />
<ListPage<KnowledgeRow>
key={reloadKey}
api="/im/aiKefu/knowledge/list"
rowKey="id"
actionWidth={190}
filters={[
{ field: 'keyword', label: t('关键词'), type: 'input', placeholder: t('问题或答案'), width: 260},
{
field: 'status',
label: t('状态'),
type: 'select',
options: [
{ label: t('启用'), value: 1},
{ label: t('停用'), value: 0},
],
},
]}
columns={columns}
toolbarExtra={
<Space>
<Button onClick={() => setGroupOpen(true)}>{t('分组管理')}</Button>
<Button onClick={() => void apiDownload('/im/aiKefu/knowledge/importTemplate', {}, 'ai-knowledge-template.xlsx')}>
{t('导入模板')}
</Button>
<Button onClick={() => setImportOpen(true)}>{t('批量导入')}</Button>
</Space>
}
showEdit={false}
editRequest={editRequest}
onEditRequestHandled={() => setEditRequest(null)}
rowActions={(row) =>
row.editable ? (
<Space spacing={2}>
<Button theme="borderless" size="small" onClick={() => setEditRequest(row)}>{t('编辑')}</Button>
<Button theme="borderless" size="small" onClick={() => void toggleStatus(row)}>
{row.status === 1 ? t('停用') : t('启用')}
</Button>
<Popconfirm title={t('确定删除？')} okType="danger" onConfirm={async () => { await apiPost('/im/aiKefu/knowledge/del', { id: row.id }); refresh(); }}>
<Button theme="borderless" type="danger" size="small">{t('删除')}</Button>
</Popconfirm>
</Space>
) : (
<Text type="tertiary">{t('平台条目')}</Text>
)
}
drawer={{
title: t('知识条目'),
addText: t('新增条目'),
width: 640,
createApi: '/im/aiKefu/knowledge/save',
updateApi: '/im/aiKefu/knowledge/save',
idField: 'id',
toPayload: (values) => ({
id: values.id || 0,
groupId: values.groupId || 0,
question: values.question || '',
similarQuestions: String(values.similarQuestions || '')
.split(/[｜|、\n]/)
.map((s: string) => s.trim())
.filter(Boolean),
answer: values.answer || '',
sendMode: values.sendMode || 'rewrite',
status: values.status === undefined? 1: values.status,
}),
sections: [
{
key: 'base',
title: t('问答'),
fields: [
{ field: 'question', label: t('问题'), required: true, placeholder: t('买家常问的问题，100字内')},
{
field: 'similarQuestions',
label: t('相似问法'),
type: 'textarea',
placeholder: t('用｜隔开，最多20条'),
},
{ field: 'answer', label: t('答案'), type: 'textarea', required: true},
{ field: 'groupId', label: t('分组'), type: 'select', options: groupOptions, initValue: 0},
{
field: 'sendMode',
label: t('发送方式'),
type: 'radio',
initValue: 'rewrite',
options: [
{ label: t('AI组织语言'), value: 'rewrite'},
{ label: t('精确命中原样发送'), value: 'verbatim'},
],
},
{
field: 'status',
label: t('状态'),
type: 'radio',
initValue: 1,
options: [
{ label: t('启用'), value: 1},
{ label: t('停用'), value: 0},
],
},
],
},
],
}}
/>

<Modal
title={t('批量导入知识条目')}
visible={importOpen}
onCancel={() => setImportOpen(false)}
footer={null}
width={640}
>
<Space vertical align="start" style={{ width: '100%'}}>
<Text type="tertiary">
{t('Excel 列：问题、相似问法（用｜隔开）、答案、分组；同问题更新、分组不存在自动建，最多500行。')}
</Text>
<label>
<input
type="file"
accept=".xlsx"
style={{ display: 'none'}}
onChange={(e) => {
const f = e.target.files?.[0];
if (f) void onUpload(f);
e.target.value = '';
}}
/>
<Button>{t('上传 Excel')}</Button>
</label>
<Text type="tertiary">{t('或粘贴文本：每行 问题⇥相似问法⇥答案⇥分组（Tab 分隔）')}</Text>
<TextArea
value={pasteText}
onChange={setPasteText}
rows={6}
placeholder={'退货运费谁承担\t退货邮费\t非质量问题由买家承担\t售后'}
/>
<Button type="primary" disabled={!pasteText.trim()} onClick={() => void onPasteImport()}>
{t('粘贴导入')}
</Button>
</Space>
</Modal>

<Modal
title={t('分组管理')}
visible={groupOpen}
onCancel={() => setGroupOpen(false)}
footer={null}
width={520}
>
<Space vertical align="start" style={{ width: '100%'}}>
{groups.map((g) => (
<Space key={g.id}>
<Text>{g.name}</Text>
<Text type="tertiary">{`${g.entryCount} ${t('条')}`}</Text>
{g.shopId === 0 && <Tag color="blue">{t('平台')}</Tag>}
{g.editable && (
<Popconfirm
title={t('删除分组？组内条目将回未分组')}
onConfirm={async () => {
await apiPost('/im/aiKefu/knowledge/group/del', { id: g.id});
refresh();
}}
>
<Button theme="borderless" size="small" type="danger">{t('删除')}</Button>
</Popconfirm>
)}
</Space>
))}
<Space>
<Input
value={newGroupName}
onChange={setNewGroupName}
placeholder={t('新分组名称')}
style={{ width: 220}}
/>
<Button
type="primary"
disabled={!newGroupName.trim()}
onClick={async () => {
try {
await apiPost('/im/aiKefu/knowledge/group/save', { id: 0, name: newGroupName});
setNewGroupName('');
refresh();
} catch (e) {
Toast.error({ content: e instanceof Error? e.message: t('操作失败')});
}
}}
>
{t('新建分组')}
</Button>
</Space>
</Space>
</Modal>
<AiUnmatchedPanel onSupplemented={refresh} />
</div>
);
}
