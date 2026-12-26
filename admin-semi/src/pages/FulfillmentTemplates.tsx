import { useEffect, useState } from 'react';
import {
  Button,
  Checkbox,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Select,
  Space,
  Table,
  Tag,
  Toast,
  Typography,
} from '@douyinfe/semi-ui';
import { IconPlus, IconSearch } from '@douyinfe/semi-icons';
import { apiGet, apiPost, isDemo } from '../api';
import { useI18n } from '../i18n';
import {
  blank,
  channels,
  timings,
  useTemplates,
  type Template,
} from '../components/fulfillmentTemplateModel';

export default function FulfillmentTemplates() {
  const { t } = useI18n();
  const { rows, error, loading, reload } = useTemplates();
  const [tab, switchTab] = useState(false),
    [filter, setFilter] = useState<Filter>('all');
  const go = (show: boolean, id: Filter = 'all') => {
    switchTab(show);
    setFilter(id);
  };
  const [query, setQuery] = useState('');
  const [timing, setTiming] = useState('all');
  const filtered = rows.filter(
    (row) =>
      (timing === 'all' || modes(row).includes(timing as Mode)) &&
      [row.name, ...row.labels].some((text) =>
        text.toLowerCase().includes(query.trim().toLowerCase()),
      ),
  );
  const [draft, setDraft] = useState<Template>();
  const [saving, setSaving] = useState(false);
  const patch = (change: Partial<Template>) =>
    setDraft((current) => current && { ...current, ...change });
  const submit = async (item: Template, del = false) => {
    if (saving) return;
    if (isDemo()) {
      Toast.info(t('演示模式不支持保存'));
      return;
    }
    if (!del && !modes(item).length) return Toast.warning('请至少选择一种填写方式');
    if (!del && modes(item).includes('link') && !item.channels.length)
      return Toast.warning('请选择链接发送渠道');
    if (
      !del &&
      (!item.name.trim() ||
        item.labels.some((label) => !label.trim()) ||
        !(item.quota > 0) ||
        !Number.isInteger(item.days) ||
        item.days < 0 ||
        (modes(item).includes('link') && !item.channels.length))
    ) {
      Toast.warning(t('请填写名称、字段、正数额度并选择发送渠道'));
      return;
    }
    setSaving(true);
    try {
      await apiPost(
        '/product/upstream/template/' + (del ? 'del' : 'save'),
        del
          ? { id: item.id }
          : { ...item, name: item.name.trim(), labels: item.labels.map((s) => s.trim()) },
      );
      setDraft(undefined);
      reload();
      Toast.success(t(del ? '已删除' : '已保存'));
    } catch (e) {
      Toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <section
      style={{
        display: 'grid',
        gap: 18,
        minWidth: 0,
        background: 'var(--semi-color-bg-2)',
        borderRadius: 10,
        padding: 22,
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <div>
          <Typography.Title heading={5}>{t('填单模板')}</Typography.Title>
          {!tab && (
            <Typography.Text type="tertiary" size="small">
              {t('在商品规格中选择模板即可使用。修改或删除模板不影响已关联的商品和历史订单。')}
            </Typography.Text>
          )}
        </div>
        {!tab && (
          <Button theme="solid" icon={<IconPlus />} onClick={() => setDraft(fresh())}>
            {t('新建模板')}
          </Button>
        )}
      </div>
      <style>{recordStyles}</style>
      <nav className="fr-tabs">
        <button className={!tab ? 'active' : ''} onClick={() => go(false)}>
          模板管理<i>{rows.length}</i>
        </button>
        <button className={tab ? 'active' : ''} onClick={() => go(true)}>
          填写记录
        </button>
      </nav>
      {tab ? (
        <Records templates={rows} filter={filter} setFilter={setFilter} />
      ) : (
        <>
          <Space wrap>
            <Input
              prefix={<IconSearch />}
              showClear
              style={{ width: 240 }}
              value={query}
              onChange={setQuery}
              placeholder={t('搜索模板名称或字段')}
            />
            <Select
              style={{ width: 164 }}
              value={timing}
              onChange={(v) => setTiming(String(v))}
              optionList={[
                { label: t('全部填写方式'), value: 'all' },
                ...Object.entries(timings).map(([value, name]) => ({ value, label: t(name) })),
              ]}
            />
          </Space>
          {error && (
            <div role="alert">
              {error} <Button onClick={reload}>{t('重试')}</Button>
            </div>
          )}
          <Table<Template>
            rowKey="id"
            loading={loading}
            dataSource={filtered}
            scroll={{ x: 990 }}
            pagination={filtered.length > 10 ? { pageSize: 10 } : false}
            empty={t(rows.length ? '没有匹配的模板' : '暂无模板，请先新建填单模板')}
            columns={[
              {
                title: t('模板名称'),
                dataIndex: 'name',
                width: 164,
                render: (name) => <strong>{name}</strong>,
              },
              {
                title: t('填写方式'),
                dataIndex: 'timing',
                width: 280,
                render: (_, r) => (
                  <Space wrap>
                    {modes(r).map((k) => (
                      <Tag
                        key={k}
                        color={k === 'link' ? 'violet' : k === 'after' ? 'green' : 'blue'}
                      >
                        {timings[k]}
                      </Tag>
                    ))}
                  </Space>
                ),
              },
              { title: t('填写字段'), render: (_, r) => r.labels.join(' / ') },
              { title: t('每件额度'), dataIndex: 'quota', width: 92 },
              {
                title: t('有效期'),
                width: 96,
                render: (_, r) => (!late(r) ? '—' : r.days ? r.days + t('天') : t('不限')),
              },
              {
                title: t('发送渠道'),
                width: 172,
                render: (_, r) =>
                  modes(r).includes('link')
                    ? r.channels.map((k) => t(channels[k as keyof typeof channels] || k)).join('、')
                    : '—',
              },
              {
                title: t('操作'),
                fixed: 'right',
                width: 218,
                render: (_, r) => (
                  <Space spacing={0}>
                    <Button theme="borderless" onClick={() => go(true, r.id)}>
                      填写记录
                    </Button>
                    <Button theme="borderless" onClick={() => setDraft(r)}>
                      {t('编辑')}
                    </Button>
                    <Popconfirm title={t('确定删除模板？')} onConfirm={() => submit(r, true)}>
                      <Button type="danger" theme="borderless" disabled={saving}>
                        {t('删除')}
                      </Button>
                    </Popconfirm>
                  </Space>
                ),
              },
            ]}
          />
        </>
      )}
      {draft && (
        <Editor
          d={draft}
          patch={patch}
          close={() => setDraft(undefined)}
          save={() => submit(draft)}
          saving={saving}
        />
      )}
    </section>
  );
}
import {
  IconArrowUp,
  IconArrowDown,
  IconTick,
  IconLink,
  IconEdit,
  IconList,
} from '@douyinfe/semi-icons';
import DeleteIcon from '../components/DeleteIcon';
type Mode = Template['timing'];
const modes = (d: Template) => d.modes || [d.timing],
  late = (d: Template) => modes(d).some((k) => k !== 'before');
const fresh = (): Template => ({ ...blank, modes: ['before', 'after', 'link'] });
const toggle = (a: string[], k: string) => (a.includes(k) ? a.filter((x) => x !== k) : [...a, k]);
function Editor({
  d,
  patch,
  close,
  save,
  saving,
}: {
  d: Template;
  patch: (v: Partial<Template>) => void;
  close: () => void;
  save: () => void;
  saving: boolean;
}) {
  const selected = modes(d),
    has = (k: Mode) => selected.includes(k),
    before = has('before'),
    after = has('after'),
    link = has('link'),
    later = late(d);
  const [filled, setFilled] = useState(true);
  const done = before && (!later || filled),
    dest = d.channels.map((k) => channels[k as keyof typeof channels]).join('、');
  const [advanced, setAdvanced] = useState(false),
    [literal, setLiteral] = useState('');
  const parts = d.parts ?? [...d.labels.flatMap((_, i) => [i, ' ']), '@qty'];
  const labelOf = (x: string | number) =>
    typeof x === 'number'
      ? d.labels[x] || '字段 ' + (x + 1)
      : x === '@qty'
        ? '次数'
        : x === ' '
          ? '空格'
          : x;
  const sample = parts
    .map((x) =>
      typeof x === 'number'
        ? d.labels[x] === '邀请码'
          ? 'XXXXX'
          : d.labels[x] === '所在区服'
            ? '一区'
            : x
              ? '示例' + (x + 1)
              : 'XXXXX'
        : x === '@qty'
          ? d.quota
          : x,
    )
    .join('');
  const invalid = !parts.some((x) => typeof x === 'number');
  const reveal = () =>
    requestAnimationFrame(() => {
      const el = document.querySelector('.ft-main');
      if (el) el.scrollTop = el.scrollHeight;
    });
  const move = (i: number, j: number) => {
    const labels = [...d.labels];
    [labels[i], labels[j]] = [labels[j], labels[i]];
    patch({ labels, parts: d.parts?.map((x) => (x === i ? j : x === j ? i : x)) });
  };
  const remove = (i: number) => {
    const a = d.parts?.slice();
    if (a)
      for (let k = a.length - 1; k >= 0; k--)
        if (a[k] === i) {
          if (a[k + 1] === ' ') a.splice(k, 2);
          else if (a[k - 1] === ' ') a.splice(k - 1, 2);
          else a.splice(k, 1);
        }
    patch({
      labels: d.labels.filter((_, j) => j !== i),
      parts: a?.map((x) => (typeof x === 'number' && x > i ? x - 1 : x)),
    });
  };
  const append = (x: string | number) => {
    patch({ parts: [...parts, x] });
    reveal();
  };
  const steps = [
    [
      '结账时',
      before
        ? done
          ? '买家已填完，等待付款。'
          : '买家可以跳过，先付款。'
        : '直接付款，无需填写。',
    ],
    [
      '付款成功',
      done
        ? '使用已填信息履约，无需再次填写。'
        : after
          ? '订单详情显示「去填写」入口。'
          : link
            ? '自动生成专属填写链接。'
            : '请先选择填写方式。',
    ],
    ...(link
      ? [
          [
            '履约链接',
            done
              ? '已填完，不生成或发送链接。'
              : dest
                ? '通过' + dest + '发送。'
                : '请至少选择一个发送渠道。',
          ],
        ]
      : []),
    ...(!done && later
      ? [
          [
            '提交成功',
            after && link ? '订单入口和链接同时关闭，只履约一次。' : '关闭填写入口，开始履约。',
          ],
        ]
      : []),
  ];
  return (
    <Modal
      visible
      width="min(960px,96vw)"
      title={d.id ? '编辑填单模板' : '新建填单模板'}
      maskClosable={false}
      onCancel={close}
      onOk={save}
      okText="保存模板"
      confirmLoading={saving}
      okButtonProps={{ disabled: invalid || !selected.length || (link && !dest) }}
    >
      <style>{styles}</style>
      <div className="ft-grid">
        <div className="ft-main">
          <div className="ft-row">
            <label style={{ flex: 1 }}>
              模板名称
              <Input
                autoFocus
                maxLength={80}
                placeholder="例如：游戏账号充值"
                value={d.name}
                onChange={(name) => patch({ name })}
              />
            </label>
            <label>
              每件额度
              <InputNumber
                min={1}
                precision={0}
                style={{ width: 104 }}
                value={d.quota}
                onChange={(n) => patch({ quota: Number(n) })}
              />
            </label>
          </div>
          <div className="ft-heading">
            填写方式<small>可多选，买家只需填一次</small>
          </div>
          <div className="ft-options">
            {(Object.keys(timings) as Mode[]).map((k, i) => {
              const Icon = [IconEdit, IconList, IconLink][i];
              return (
                <button
                  key={k}
                  type="button"
                  aria-pressed={has(k)}
                  onClick={() => {
                    const a = (Object.keys(timings) as Mode[]).filter((x) =>
                      toggle(selected, k).includes(x),
                    );
                    patch({ modes: a, timing: a[0] });
                  }}
                >
                  <Icon size="large" />
                  <span>{has(k) && <IconTick />}</span>
                  <b>{timings[k]}</b>
                  <small>{['结账页填写', '订单详情补填', '付款后自动发送'][i]}</small>
                </button>
              );
            })}
          </div>
          {!selected.length && (
            <div role="alert" style={{ color: '#bf422e' }}>
              请至少选择一种填写方式
            </div>
          )}
          {link && (
            <div className="ft-send">
              发送到
              {Object.entries(channels).map(([k, v]) => (
                <Checkbox
                  key={k}
                  checked={d.channels.includes(k)}
                  onChange={() => patch({ channels: toggle(d.channels, k) })}
                >
                  {v}
                </Checkbox>
              ))}
              {!dest && <small style={{ color: '#bf422e' }}>至少选一项</small>}
            </div>
          )}
          <div className="ft-heading">
            买家填写的内容<small>{d.labels.length} / 10</small>
            <Button
              size="small"
              theme="borderless"
              icon={<IconPlus />}
              disabled={d.labels.length >= 10}
              onClick={() => patch({ labels: [...d.labels, ''] })}
            >
              添加字段
            </Button>
          </div>
          {d.labels.map((v, i) => (
            <div className="ft-field" key={i}>
              <small>{i + 1}</small>
              <Input
                value={v}
                maxLength={60}
                placeholder="输入字段名称，如 所在区服"
                onChange={(v) => patch({ labels: d.labels.map((s, j) => (j === i ? v : s)) })}
              />
              <Button
                theme="borderless"
                type="tertiary"
                title="上移"
                disabled={!i}
                icon={<IconArrowUp />}
                onClick={() => move(i, i - 1)}
              />
              <Button
                theme="borderless"
                type="tertiary"
                title="下移"
                disabled={i === d.labels.length - 1}
                icon={<IconArrowDown />}
                onClick={() => move(i, i + 1)}
              />
              <Button
                title="删除字段"
                type="tertiary"
                theme="borderless"
                disabled={d.labels.length === 1}
                aria-label="删除字段"
                icon={<DeleteIcon />}
                onClick={() => remove(i)}
              />
            </div>
          ))}
          <div className="ft-quick">
            {['充值账号', '所在区服', '角色 ID', '邀请码', '手机号']
              .filter((x) => !d.labels.includes(x))
              .map((x) => (
                <button
                  key={x}
                  disabled={d.labels.length >= 10}
                  onClick={() => patch({ labels: [...d.labels, x] })}
                >
                  ＋ {x}
                </button>
              ))}
          </div>
          {later && (
            <div className="ft-exp">
              付款后填写期限
              <InputNumber
                min={0}
                precision={0}
                style={{ width: 92 }}
                suffix="天"
                value={d.days}
                onChange={(n) => patch({ days: Number(n) })}
              />
              <small>0 表示不限时</small>
            </div>
          )}
          <div className="ft-advanced">
            <button
              className="ft-open"
              aria-expanded={advanced}
              onClick={() => {
                setAdvanced(!advanced);
                if (!advanced) reveal();
              }}
            >
              <b>高级选项</b>
              <small>上游 API 提交格式</small>
              <span>
                {d.parts ? '已自定义' : '默认格式'}　{advanced ? '收起 ∧' : '展开 ∨'}
              </span>
            </button>
            {advanced && (
              <div className="ft-builder">
                <div className="ft-bar">
                  <b>拼接顺序</b>
                  <small>点击下方选项，按顺序追加</small>
                  <button onClick={() => patch({ parts: [] })}>清空</button>
                  <button onClick={() => patch({ parts: undefined })}>恢复默认</button>
                </div>
                <div className="ft-parts">
                  {parts.map((x, i) => (
                    <button
                      key={i}
                      title="点击移除此项"
                      className={typeof x === 'number' ? 'field' : x === '@qty' ? 'qty' : 'literal'}
                      onClick={() => patch({ parts: parts.filter((_, j) => i !== j) })}
                    >
                      {labelOf(x)}　×
                    </button>
                  ))}
                  {!parts.length && <small>在下方依次点击，组合提交内容</small>}
                </div>
                <div className="ft-add ft-buyer">
                  <small>买家字段</small>
                  {d.labels.map((v, i) =>
                    v.trim() ? (
                      <button key={i} onClick={() => append(i)}>
                        {v.trim()}
                      </button>
                    ) : null,
                  )}
                  {!d.labels.some((v) => v.trim()) && <small>请先在上方设置字段名称</small>}
                </div>
                <div className="ft-add ft-system">
                  <small>系统变量</small>
                  <button onClick={() => append('@qty')}>次数</button>
                  <small>每件额度 × 购买数量</small>
                </div>
                <div className="ft-add">
                  <small>分隔符</small>
                  {[' ', '|', ',', '-'].map((x) => (
                    <button key={x} onClick={() => append(x)}>
                      {labelOf(x)}
                    </button>
                  ))}
                </div>
                <div className="ft-add">
                  <small>固定文字</small>
                  <Input
                    size="small"
                    style={{ width: 190 }}
                    value={literal}
                    maxLength={60}
                    placeholder="固定文字或其他分隔符"
                    onChange={setLiteral}
                  />
                  <button
                    disabled={!literal || /[{}]/.test(literal) || literal === '@qty'}
                    onClick={() => {
                      append(literal);
                      setLiteral('');
                    }}
                  >
                    插入文字
                  </button>
                </div>
                {invalid && (
                  <div role="alert" style={{ color: '#bf422e' }}>
                    请插入至少一个买家填写的字段。
                  </div>
                )}
                <div className="ft-output">
                  <small>API 提交预览 · 购买 1 件</small>
                  <code>{JSON.stringify({ orders_text: sample })}</code>
                </div>
              </div>
            )}
          </div>
        </div>
        <aside>
          <div className="ft-heading">买家流程预览</div>
          {before && later && (
            <div className="ft-switch">
              {['付款前已填', '付款前未填'].map((x, i) => (
                <button key={x} aria-pressed={filled === !i} onClick={() => setFilled(!i)}>
                  {x}
                </button>
              ))}
            </div>
          )}
          {steps.map(([title, desc], i) => (
            <div key={title} className="ft-step">
              <i>{i + 1}</i>
              <b>{title}</b>
              <p>{desc}</p>
            </div>
          ))}
          <div className="ft-note">
            <b>提交预览 · 1 件</b>
            <p>{parts.map(labelOf).join(' + ')}</p>
            <code>{sample || '—'}</code>
            {link && <small>链接持有人可提交。请确认发送渠道，客服也能看到聊天中的链接。</small>}
          </div>
        </aside>
      </div>
    </Modal>
  );
}
const styles = `
.ft-grid{display:grid;grid-template-columns: minmax(0,1fr) 286px;gap:26px;max-height:calc(90vh - 156px);overflow:auto;color:#1b2b45;font-size:14px;padding:3px 3px 8px}
.ft-grid small,.ft-grid p{font-size:13px;font-weight:400;color:#697a92;line-height:1.6}
.ft-main{min-width:0}.ft-row,.ft-heading,.ft-field,.ft-send,.ft-exp,.ft-quick{display:flex;align-items:center;gap:12px}
.ft-row label{display:grid;gap:9px;font-weight:600;min-width:0}.ft-heading{font-size:15px;font-weight:600;margin:23px 0 12px}.ft-heading button{margin-left:auto}
.ft-options{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
.ft-grid button{cursor:pointer;font:inherit}.ft-options button{background:white;border:1px solid #dfe5ed;border-radius:10px;padding:13px;text-align:left;color:#536683;position:relative}
.ft-options button>span:nth-child(2){position:absolute;top:13px;right:13px;border:1px solid #ced7e4;width:16px;height:16px;border-radius:5px;display:grid;place-items:center}
.ft-options button[aria-pressed=true]>span:nth-child(2){background:#2165ed;color:white;border-color:#2165ed}
.ft-options button[aria-pressed=true],.ft-options button:hover{border-color:#3979f6;color:#195add;background:#f3f7ff}
.ft-options b{display:block;margin:9px 0 2px}.ft-send{padding:14px 0 0;gap:18px;flex-wrap:wrap}
.ft-field{gap:4px;margin:7px 0}.ft-field small{width:24px}.ft-quick{gap:7px;flex-wrap:wrap;margin:11px 0 0 24px}.ft-quick button{background:#f3f6fa;color:#506480;font-size:12px;padding:5px 9px;border:none;border-radius:6px}.ft-quick button:hover{color:#145cda}
.ft-exp{margin-top:20px;padding-top:16px;border-top:1px solid #edf0f5}.ft-grid aside{background:#f6f8fc;padding:20px;border-radius:12px;align-self:start;position:sticky;top:0}.ft-grid aside .ft-heading{margin:0 0 17px}
.ft-switch{background:#e8edf5;display:flex;padding:3px;border-radius:8px;margin-bottom:22px}.ft-switch button{flex:1;background:none;border:0;color:#586982;padding:7px 0;border-radius:6px;font-size:13px}.ft-switch button[aria-pressed=true]{background:white;color:#175de7;box-shadow:0 1px 3px #1538731a;font-weight:600}
.ft-step{position:relative;padding:0 0 17px 32px}.ft-step i{position:absolute;left:0;top:0;font:600 12px/21px Arial;border-radius:50%;background:#dfebff;color:#215cce;width:21px;text-align:center}.ft-step:has(+.ft-step):before{content:'';position:absolute;left:10px;top:25px;bottom:4px;width:1px;background:#d7e1f3}.ft-grid p{margin:4px 0 0;overflow-wrap:anywhere}.ft-note{border-top:1px solid #e1e7f1;padding-top:15px}.ft-note small{display:block;margin-top:12px;font-size:12px}
@media(max-width:800px){.ft-grid{grid-template-columns:1fr}.ft-options button{padding:9px}.ft-options small{display:none}.ft-options b{font-size:12px}.ft-send{gap:8px}.ft-grid aside{position:static}}
.ft-grid{height:min(594px,calc(92dvh - 150px));max-height:none;grid-template-rows:minmax(0,1fr);overflow:hidden;gap:16px}
.ft-main,.ft-grid aside{overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#d6dfec transparent;min-height:0}
.ft-main{padding:1px 12px 8px 1px;scrollbar-gutter:stable}.ft-grid aside{position:static;align-self:stretch}
.ft-advanced{margin-top:16px;border-top:1px solid #e6ecf4}
.ft-advanced button{background:none;color:#2564d9;border:0;padding:0;cursor:pointer;font-size:13px}
.ft-advanced button:disabled{opacity:.45;cursor:default}
.ft-advanced .ft-open,.ft-bar,.ft-add,.ft-parts,.ft-example{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.ft-advanced .ft-open{width:100%;padding:16px 0;color:#253550;font-size:14px}
.ft-open span,.ft-bar b{margin-right:auto}.ft-open span{margin:0 0 0 auto;color:#3768b8;font-size:13px}
.ft-builder{background:#f7f9fc;padding:15px;border-radius:10px;display:grid;gap:12px}
.ft-parts{border:1px solid #dfe6ef;border-radius:8px;padding:10px;background:white;min-height:32px;gap:6px}
.ft-parts button,.ft-add button{padding:5px 8px;border-radius:5px;max-width:100%;overflow-wrap:anywhere;white-space:pre-wrap;background:#e8f0ff}.ft-parts .qty{background:#dff6f1;color:#087364}.ft-parts .literal,.ft-add button{background:#edf1f7;color:#486080}
.ft-add{gap:6px}.ft-add>small:first-child{width:64px}.ft-buyer button{color:#185bcf;background:#e5efff}.ft-system button{color:#087364;background:#dff6f1}.ft-add button:hover,.ft-parts button:hover{background:#dce7fe;color:#1650cc}
.ft-example{justify-content:space-between;font-size:13px;border-top:1px solid #e0e6f0;padding-top:12px}.ft-example small,.ft-output small{display:block;font-size:12px}
.ft-output code,.ft-note code{display:block;margin-top:6px;white-space:pre-wrap;overflow-wrap:anywhere;font:14px/1.5 Consolas,monospace;color:#164bc2;background:white;padding:9px;border-radius:6px}
@media(max-width:800px){.ft-grid{overflow:auto;grid-template-rows:auto auto}.ft-main,.ft-grid aside{overflow:visible}.ft-main{padding-right:0}}
`;

type Filter = number | string;
type Values = Record<string, unknown>;
type RecordSource = {
  logId: number;
  id: string;
  uid: number;
  buyer: string;
  productId: number;
  product: string;
  skuData: string;
  skuId: number;
  quantity: number;
  snapshot?: {
    form_schema: string;
    submit_template: string;
    quota_per_unit: string;
    display_name: string;
  };
  values: Values;
  state: string;
  time: number;
  error: string;
  editable: boolean;
  submissions: {
    id: number;
    values: Values;
    time: number;
    state: string;
    error: string;
    text: string;
  }[];
};
const stateLabels: Record<string, string> = {
  pending_purchase: '待提交',
  failed: '提交失败',
  processing: '处理中',
  purchasing: '处理中',
  completed: '已完成',
  manual: '待核对',
  awaiting_payment: '待付款',
};
const stateColor: Record<string, 'orange' | 'red' | 'blue' | 'green' | 'grey'> = {
  待提交: 'orange',
  提交失败: 'red',
  处理中: 'blue',
  已完成: 'green',
  待核对: 'orange',
  待付款: 'grey',
};
function decode<T>(s: string | undefined, fallback: T): T {
  try {
    return s ? (JSON.parse(s) ?? fallback) : fallback;
  } catch {
    return fallback;
  }
}
function expandRecord(r: RecordSource) {
  const schema = decode<{
    fields?: { key: string; label: string }[];
    templateId?: number;
    templateName?: string;
    fixedQuantity?: boolean;
    multiRow?: boolean;
  }>(r.snapshot?.form_schema, {});
  const format = decode<{ lineTemplate?: string }>(r.snapshot?.submit_template, {}).lineTemplate;
  const skuData = decode<{ value?: string; attrValue?: string }[]>(r.skuData, []);
  const sku =
    (Array.isArray(skuData)
      ? skuData
          .map((x) => x.value || x.attrValue)
          .filter(Boolean)
          .join(' / ')
      : '') || (r.skuId ? 'SKU #' + r.skuId : '单规格');
  const lines = r.submissions.length
    ? r.submissions
    : (Array.isArray(r.values?.rows) ? r.values.rows : [r.values]).map(
        (values: Values, i: number) => ({
          values,
          id: -i,
          time: r.time,
          state: r.state,
          error: r.error,
          text: '',
        }),
      );
  return lines.map((line) => {
    const raw: Values = line.values || {};
    const fields = schema.fields?.length
      ? schema.fields
      : Object.keys(raw)
          .filter((k) => !k.startsWith('_'))
          .map((key) => ({ key, label: key }));
    const keys = fields.map((f) => f.key),
      original = (raw._original as Values) || raw;
    const quota = Number(r.snapshot?.quota_per_unit || 1);
    return {
      ...r,
      key: r.logId + '-' + line.id,
      sku,
      buyer: r.buyer || '用户 ' + r.uid,
      template: schema.templateId || 0,
      name: schema.templateName || '历史表单',
      labels: fields.map((f) => f.label),
      keys,
      original: keys.map((k) => String(original[k] ?? '')),
      values: keys.map((k) => String(raw[k] ?? '')),
      previous: r.values,
      quota,
      format,
      text: line.text,
      via: line.id > 0 ? '付款后 / 链接' : String(raw._via || '付款前'),
      time: new Date(Number(raw._time || line.time) * 1000).toLocaleString('zh-CN'),
      status: stateLabels[line.state] || line.state,
      submitted: raw._editedAt
        ? new Date(Number(raw._editedAt) * 1000).toLocaleString('zh-CN')
        : '',
      error: line.error,
      editable:
        r.editable &&
        !!schema.fixedQuantity &&
        !schema.multiRow &&
        !r.submissions.length &&
        !!format,
    };
  });
}
type Entry = ReturnType<typeof expandRecord>[number];
const canEdit = (r: Entry) => r.editable;
function previewLine(r: Entry, values: string[]) {
  const vars: Record<string, string> = Object.fromEntries(r.keys.map((k, i) => [k, values[i]]));
  vars.quantity = String(r.quota * r.quantity);
  return r.text || r.format?.replace(/\{([^{}]+)\}/g, (_, k: string) => vars[k] || '') || '—';
}
function Records({
  templates,
  filter,
  setFilter,
}: {
  templates: Template[];
  filter: Filter;
  setFilter: (value: Filter) => void;
}) {
  const [data, update] = useState<Entry[]>([]),
    [loading, setLoading] = useState(false),
    [busy, setBusy] = useState(false),
    [cursor, setCursor] = useState(0),
    [version, reload] = useState(0);
  useEffect(() => {
    let live = true;
    setLoading(true);
    apiGet<RecordSource[]>('/product/upstream/template/records', { before: cursor })
      .then((rows) => {
        if (!live) return;
        update((old) => [...(cursor ? old : []), ...rows.flatMap(expandRecord)]);
        setMore(rows.length === 100 ? rows[rows.length - 1].logId : 0);
      })
      .catch((e) => {
        if (live) Toast.error(e.message);
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [cursor, version]);
  const [more, setMore] = useState(0);
  const refresh = () => {
    setCursor(0);
    reload((v) => v + 1);
  };
  const [productId, setProduct] = useState<Filter>('all'),
    [q, search] = useState(''),
    [status, setStatus] = useState('all'),
    [active, open] = useState<Entry | null>(null),
    [values, edit] = useState<string[]>([]),
    [confirm, review] = useState(false);
  const list = data.filter(
    (r) =>
      (productId === 'all' || r.productId === productId) &&
      (filter === 'all' || r.template === filter) &&
      (status === 'all' || r.status === status) &&
      [r.buyer, r.uid, r.id, r.product, r.sku, ...r.original, ...r.values]
        .join(' ')
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
  );
  const choices = new Map([
    ...data.map((r) => [r.template, r.name] as const),
    ...templates.map((t) => [t.id!, t.name] as const),
  ]);
  const clean = values.map((v) => v.trim()),
    editable = active && canEdit(active),
    close = () => {
      open(null);
      review(false);
    };
  const send = async () => {
    if (!active || busy || !editable || clean.some((v) => !v)) return;
    if (!confirm) {
      review(true);
      return;
    }
    if (isDemo()) {
      Toast.info('演示模式不支持提交');
      return;
    }
    setBusy(true);
    try {
      await apiPost('/product/upstream/template/correct', {
        logId: active.logId,
        previous: active.previous,
        values: Object.fromEntries(active.keys.map((k, i) => [k, clean[i]])),
      });
      Toast.success('已提交给上游');
      close();
    } catch (e) {
      Toast.error((e as Error).message);
      close();
    } finally {
      refresh();
      setBusy(false);
    }
  };
  return (
    <>
      <div className="fr-tools">
        <Input
          style={{ width: 300 }}
          prefix={<IconSearch />}
          showClear
          placeholder="搜索商品、规格、买家、订单号或填写内容"
          value={q}
          onChange={search}
        />
        <Select
          filter
          style={{ width: 180 }}
          value={productId}
          onChange={(v) => setProduct(v as Filter)}
          optionList={[
            { label: '全部商品', value: 'all' },
            ...[...new Map(data.map((r) => [r.productId, r.product]))].map(([value, label]) => ({
              value,
              label,
            })),
          ]}
        />
        <Select
          style={{ width: 164 }}
          value={filter}
          onChange={(v) => setFilter(v as Filter)}
          optionList={[
            { label: '全部模板', value: 'all' },
            ...[...choices].map(([value, label]) => ({ value, label })),
          ]}
        />
        <Select
          style={{ width: 142 }}
          value={status}
          onChange={(v) => setStatus(String(v))}
          optionList={[
            { label: '全部状态', value: 'all' },
            ...Object.keys(stateColor).map((value) => ({ value, label: value })),
          ]}
        />
        <Button
          theme="borderless"
          onClick={() => {
            search('');
            setProduct('all');
            setFilter('all');
            setStatus('all');
          }}
        >
          重置
        </Button>
        <small style={{ marginLeft: 'auto' }}>
          <Button size="small" theme="borderless" onClick={refresh}>
            刷新
          </Button>{' '}
          共 {list.length} 条
        </small>
      </div>
      <Table<Entry>
        loading={loading}
        rowKey="key"
        dataSource={list}
        pagination={list.length > 15 ? { pageSize: 15 } : false}
        scroll={{ x: 1121 }}
        empty="暂无匹配的填写记录"
        columns={[
          {
            title: '买家',
            width: 155,
            render: (_, r) => (
              <div className="fr-buyer">
                <span>{r.buyer[0]}</span>
                <div>
                  <b>{r.buyer}</b>
                  <small>ID {r.uid}</small>
                </div>
              </div>
            ),
          },
          {
            title: '商品 / 规格',
            width: 170,
            render: (_, r) => (
              <div className="fr-meta">
                <b>{r.product}</b>
                <small>{r.sku}</small>
              </div>
            ),
          },
          {
            title: '模板 / 订单号',
            width: 188,
            render: (_, r) => (
              <div className="fr-meta">
                {r.name}
                <small>{r.id}</small>
              </div>
            ),
          },
          {
            title: '填写内容',
            width: 236,
            render: (_, r) => (
              <div className="fr-values">
                {r.labels.map((k, i) => (
                  <div key={i}>
                    <span>{k}</span>
                    {r.values[i]}
                  </div>
                ))}
              </div>
            ),
          },
          {
            title: '填写时间',
            width: 128,
            render: (_, r) => (
              <div className="fr-meta">
                {r.time}
                <small>{r.via}</small>
              </div>
            ),
          },
          {
            title: '提交状态',
            width: 116,
            render: (_, r) => (
              <div className="fr-meta">
                <Tag color={stateColor[r.status]}>{r.status}</Tag>
                {r.submitted && <small>已修改</small>}
              </div>
            ),
          },
          {
            title: '操作',
            fixed: 'right',
            width: 128,
            render: (_, r) => (
              <Button
                theme="borderless"
                onClick={() => {
                  open(r);
                  edit([...r.values]);
                  review(false);
                }}
              >
                {canEdit(r) ? '核对并提交' : '查看详情'}
              </Button>
            ),
          },
        ]}
      />
      {!!more && (
        <Button loading={loading} onClick={() => setCursor(more)}>
          加载更早的记录
        </Button>
      )}
      {active && (
        <Modal
          visible
          maskClosable={false}
          width="min(660px,95vw)"
          title={confirm ? '确认提交给上游' : editable ? '核对填写内容' : '填写记录详情'}
          onCancel={() => {
            if (!busy) close();
          }}
          footer={
            <Space>
              <Button
                type="tertiary"
                theme="light"
                onClick={() => (confirm ? review(false) : close())}
              >
                {confirm ? '返回修改' : editable ? '取消' : '关闭'}
              </Button>
              {editable && (
                <Button
                  loading={busy}
                  theme="solid"
                  disabled={clean.some((v) => !v)}
                  onClick={send}
                >
                  {confirm ? '确认提交上游' : '下一步，核对提交'}
                </Button>
              )}
            </Space>
          }
        >
          <div className="fr-body">
            <div className="fr-info">
              <div>
                <b>{active.buyer}</b>　ID {active.uid}
                <div style={{ marginTop: 10 }}>
                  <b>{active.product}</b>　{active.sku}
                </div>
                <small>
                  {active.name} · {active.via}填写
                </small>
              </div>
              <div style={{ textAlign: 'right' }}>
                <Tag color={stateColor[active.status]}>{active.status}</Tag>
                <small>{active.id}</small>
              </div>
            </div>
            {active.error && !confirm && <div className="fr-error">{active.error}</div>}
            <div className="fr-line fr-head">
              <span>字段</span>
              <span>买家原始填写</span>
              <span>
                {editable && !confirm ? '修改后提交' : editable ? '本次提交' : '已提交内容'}
              </span>
            </div>
            {active.labels.map((k, i) => (
              <div key={i} className="fr-line">
                <b>{k}</b>
                <span>{active.original[i]}</span>
                {editable && !confirm ? (
                  <Input
                    aria-label={k}
                    value={values[i]}
                    validateStatus={clean[i] ? undefined : 'error'}
                    onChange={(v) => edit(values.map((old, j) => (j === i ? v : old)))}
                  />
                ) : (
                  <span style={{ color: clean[i] === active.original[i] ? 'inherit' : '#155ee7' }}>
                    {clean[i]}
                  </span>
                )}
              </div>
            ))}
            <div className="fr-output">
              <b>上游提交内容</b>
              <small>
                每件额度 {active.quota} × {active.quantity} 件
              </small>
              <code>{previewLine(active, clean)}</code>
            </div>
            <small>
              {editable
                ? '确认后将向上游发起真实采购，并保留买家原始填写内容。'
                : (active.submitted ? '修改于 ' + active.submitted + '。' : '') +
                  '订单' +
                  active.status +
                  '，已关闭重复提交入口。'}
            </small>
          </div>
        </Modal>
      )}
    </>
  );
}
const recordStyles = `
.fr-tabs,.fr-tools,.fr-buyer,.fr-info{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.fr-tabs{border-bottom:1px solid #e6eaf1;gap:28px}.fr-tabs button{border:0;background:none;font:500 14px inherit;font-size:14px;color:#56647b;cursor:pointer;padding:0 2px 13px;border-bottom:3px solid transparent}.fr-tabs button.active{border-color:#2165fa;color:#165dff;font-weight:600}.fr-tabs i{font:12px Arial;background:#eef3fb;padding:3px 6px;border-radius:5px;margin-left:7px}
.fr-buyer>span{display:grid;place-items:center;width:34px;height:34px;border-radius:50%;background:#e8f0ff;color:#2464d9;font-weight:600}.fr-meta small,.fr-buyer small,.fr-body small,.fr-tools small{display:block;color:#78879c;font-size:12px;margin-top:5px}.fr-values{line-height:1.9;overflow-wrap:anywhere}.fr-values span{display:inline-block;width:74px;color:#718199;font-size:13px}
.fr-body{font-size:14px;color:#20304a;max-height:65vh;overflow:auto}.fr-info{justify-content:space-between;padding:15px;background:#f5f8fc;border-radius:10px}.fr-error{margin-top:14px;padding:11px 14px;color:#a9520b;border-radius:7px;background:#fff5e6}.fr-line{display:grid;grid-template-columns:16% 36% 1fr;gap:14px;padding:13px 0;align-items:center;border-bottom:1px solid #edf0f5;overflow-wrap:anywhere}.fr-head{font-size:13px;color:#708198;margin-top:10px}.fr-output{margin:18px 0 12px}.fr-output small{float:right;margin:0}.fr-output code{display:block;white-space:pre-wrap;overflow-wrap:anywhere;padding:14px;background:#f0f5ff;color:#185bcc;border-radius:8px;margin-top:10px}
`;
