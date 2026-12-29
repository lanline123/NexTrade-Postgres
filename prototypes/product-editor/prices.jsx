import { choice, axis, rebuild, matrixError } from '../../admin-semi/src/components/skuMatrix';
const newRow = (v) => ({
  id: ++seq,
  price: v.price,
  stock: '0',
  market: v.market,
  cost: v.cost,
  sn: '',
  enabled: true,
  ask: false,
});
const active = (v) => v.variants.filter((r) => r.enabled);
const preferred = (v) => active(v).find((x) => x.id === v.preferred) || active(v)[0];
function grouped(v) {
  const axes = [
    {
      ...axis('颜色'),
      choices: ['云雾银', '曜石黑', '燕麦金'].map((x, i) => choice(x, { pic: [0, 4, 5][i] })),
    },
    { ...axis('套装'), choices: ['标准版', '收纳套装'].map((x) => choice(x)) },
  ];
  const variants = rebuild(
    [],
    axes.map((g) => ({ ...g, choices: [] })),
    axes,
    () => newRow(v),
  ).map((r, i) => ({
    ...r,
    price: i % 2 ? '959.00' : '899.00',
    market: i % 2 ? '1199' : '1099',
    cost: i % 2 ? '578' : '528',
    stock: [36, 20, 24, 12, 22, 14][i],
    sn: 'H1-' + ['SL', 'BK', 'GD'][i >> 1] + '-0' + (1 + (i % 2)),
  }));
  return { ...v, axes, variants };
}
function Single() {
  const { v } = use();
  return (
    <div className="grid prices">
      <Field
        k="price"
        label="销售价"
        required
        numeric
        prefix="¥"
        placeholder="0.00"
        disabled={v.ask}
      />
      {![2, 4, 5].includes(v.kind) && (
        <Field k="stock" label="库存" numeric placeholder="0" suffix={v.unit || '件'} />
      )}
      <Field k="market" label="市场价" prefix="¥" numeric placeholder="0.00" />
      <Field k="cost" label="成本价" prefix="¥" numeric placeholder="0.00" />
    </div>
  );
}
function totals(v) {
  const rows = active(v),
    prices = rows.filter((r) => !r.ask && !v.ask).map((r) => +r.price);
  const [lo, hi] = [Math.min(...prices), Math.max(...prices)];
  return {
    count: rows.length,
    stock: rows.reduce((s, r) => s + Number(r.stock || 0), 0),
    price: prices.length ? '¥' + lo + (hi !== lo ? ' – ' + hi : '') : rows.length ? '询价' : '—',
  };
}
function PriceSummary() {
  const { v, go } = use(),
    s = totals(v);
  return (
    <Panel
      title="价格与库存"
      icon={Tag}
      extra={
        <Btn cls="link" onClick={() => go(1)}>
          {v.variants.length ? '管理规格' : '设置多规格'}
          <ChevronRight size={15} />
        </Btn>
      }
    >
      {v.variants.length ? (
        <button className="skuSummary" onClick={() => go(1)}>
          <div>
            <small>销售价</small>
            <strong>{s.price}</strong>
          </div>
          <div>
            <small>库存合计</small>
            <strong>{s.stock}</strong>
          </div>
          <div>
            <small>{v.axes.map((g) => g.name).join(' × ')}</small>
            <strong>
              {s.count} <small>个在售规格</small>
            </strong>
          </div>
          <div className="stack">
            {v.axes
              .flatMap((g) => g.choices)
              .filter((c) => c.meta.pic != null)
              .slice(0, 4)
              .map((c) => (
                <Photo key={c.id} id={c.meta.pic} />
              ))}
          </div>
        </button>
      ) : (
        <Single />
      )}
    </Panel>
  );
}
const sources = [
  ['默认货源', '本地库存', '供应商 A · 自动发货', '供应商 B · 填单交付'],
  ['默认货源', '本地卡券 · 月卡', '本地卡券 · 年卡', '上游自动发卡'],
  ['默认礼品卡组', '礼品卡 · 100 元', '礼品卡 · 500 元'],
];
function sourcesFor(kind) {
  return kind === 1 ? sources[0] : kind === 2 ? sources[1] : kind >= 6 ? sources[2] : null;
}
function autoStock(v, row) {
  return (
    [2, 4, 5].includes(v.kind) ||
    (v.kind === 1 &&
      ((row.source && row.source !== '默认货源' ? row.source : v.source) || '').includes('供应商'))
  );
}
function InputCell({ label, value, set, type = 'number', disabled, placeholder }) {
  return (
    <input
      type={type}
      min={type === 'number' ? 0 : undefined}
      aria-label={label}
      value={value ?? ''}
      onChange={(e) => set(e.target.value)}
      placeholder={placeholder || '0'}
      disabled={disabled}
    />
  );
}
function Prices() {
  const { v, patch, open, toast } = use(),
    multi = !!v.variants.length,
    rows = v.variants,
    axes = v.axes || [],
    src = sourcesFor(v.kind);
  const [query, search] = state(''),
    [filter, select] = state('全部状态'),
    [batch, editBatch] = state(null),
    [expand, expandRow] = state(0),
    [undo, saveUndo] = state();
  const changeMode = (i) => {
    if (!!i === multi) return;
    if (!i) {
      const p = preferred(v);
      patch({
        axes: [],
        variants: [],
        cached: { axes, variants: rows, preferred: v.preferred },
        price: p?.price ?? v.price,
        stock: totals(v).stock,
        market: p?.market ?? v.market,
        cost: p?.cost ?? v.cost,
      });
    } else if (v.cached) patch(v.cached);
    else {
      const g = { ...axis('规格'), choices: [choice('标准款')] };
      patch({
        axes: [g],
        variants: rebuild([], [{ ...g, choices: [] }], [g], () => ({
          ...newRow(v),
          stock: v.stock,
        })),
      });
    }
    saveUndo(null);
    search('');
    select('全部状态');
    editBatch(null);
  };
  const update = (row, data) => {
    saveUndo(null);
    patch({ variants: rows.map((r) => (r === row ? { ...r, ...data } : r)) });
  };
  function regroup(next) {
    try {
      const result = rebuild(rows, axes, next, () => newRow(v));
      if (!result.length) return;
      const kept = new Set(result.map((r) => r.id)),
        lost = rows.filter((r) => !kept.has(r.id));
      if (!lost.length) saveUndo(null);
      if (lost.length) {
        saveUndo({ axes, variants: rows, preferred: v.preferred });
        toast('已移除 ' + lost.length + ' 个规格组合，可撤销');
      }
      patch({ axes: next, variants: result });
      return true;
    } catch (e) {
      toast(e.message);
    }
  }
  const group = (g, choices) => regroup(axes.map((x) => (x === g ? { ...x, choices } : x)));
  const modify = (g, c, data) =>
    group(
      g,
      g.choices.map((x) => (x === c ? { ...x, ...data } : x)),
    );
  function add(g, names = ['']) {
    let arr = names.map((s) => choice(s));
    const blank = g.choices.find((c) => !c.value.trim());
    if (blank && names[0] === '') arr = [blank];
    else if (!group(g, [...g.choices, ...arr])) return;
    requestAnimationFrame(() => document.querySelector('#c-' + arr.at(-1).id)?.focus());
  }
  const shown = rows.filter(
    (r) =>
      (filter === '全部状态' || (filter === '已启用') === r.enabled) &&
      [r.skuValue, r.sn, r.barcode].join(' ').toLowerCase().includes(query.trim().toLowerCase()),
  );
  const targets = shown.filter((x) => x.enabled);
  const labels = [
    ['price', '销售价'],
    ['stock', '库存'],
    ['market', '市场价'],
    ['cost', '成本价'],
  ];
  const s = totals(v),
    invalid = matrixError(axes);
  const runBatch = () => {
    const edits = Object.entries(batch).filter(([, x]) => x !== '');
    let count = 0;
    if (!edits.length || edits.some(([k, x]) => +x < 0 || (k === 'stock' && !Number.isInteger(+x))))
      return toast('请填写有效的批量数值');
    saveUndo({ axes, variants: rows, preferred: v.preferred });
    patch({
      variants: rows.map((r) => {
        if (!targets.includes(r)) return r;
        const updates = edits.filter(
          ([k]) => !(k === 'price' && (r.ask || v.ask)) && !(k === 'stock' && autoStock(v, r)),
        );
        if (updates.length) count++;
        return { ...r, ...Object.fromEntries(updates) };
      }),
    });
    editBatch(null);
    toast('已更新 ' + count + ' 个规格，可撤销');
  };
  return (
    <>
      <Panel
        title="价格与库存"
        icon={Layers3}
        id="f-priceArea"
        extra={<Segment list={['单规格', '多规格']} value={+multi} change={changeMode} />}
      >
        {multi ? (
          <>
            <div className="axes">
              {axes.map((g, i) => (
                <div
                  className="axis"
                  key={g.id}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    if (e.dataTransfer.types.includes('axis'))
                      regroup(move(axes, +e.dataTransfer.getData('axis'), i));
                  }}
                >
                  <div className="axisName">
                    <span
                      draggable
                      className="handle"
                      onDragStart={(e) => e.dataTransfer.setData('axis', i)}
                    >
                      <GripVertical size={16} />
                    </span>
                    <input
                      aria-label="规格名"
                      value={g.name}
                      placeholder="如 颜色"
                      onChange={(e) =>
                        regroup(axes.map((x) => (x === g ? { ...x, name: e.target.value } : x)))
                      }
                    />
                  </div>
                  <div className="values">
                    {g.choices.map((c, j) => (
                      <div
                        className="skuVal"
                        key={c.id}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={(e) => {
                          if (e.dataTransfer.types.includes(g.id))
                            group(g, move(g.choices, +e.dataTransfer.getData(g.id), j));
                        }}
                      >
                        <span
                          className="handle"
                          title="拖动排序"
                          draggable
                          onDragStart={(e) => e.dataTransfer.setData(g.id, j)}
                        >
                          <GripVertical size={13} />
                        </span>
                        <button
                          className="pickPic"
                          title="规格图片"
                          onClick={() =>
                            open({
                              mode: 'images',
                              limit: 1,
                              clearable: c.meta.pic != null,
                              done: (pics) => modify(g, c, { meta: { pic: pics[0] } }),
                            })
                          }
                        >
                          {c.meta.pic != null ? <Photo id={c.meta.pic} /> : <ImagePlus size={14} />}
                        </button>
                        <input
                          id={'c-' + c.id}
                          aria-label="规格值"
                          style={{
                            width: Math.min(
                              150,
                              Math.max(
                                40,
                                Array.from(c.value).reduce(
                                  (n, x) => n + (x.charCodeAt(0) > 255 ? 14 : 8),
                                  4,
                                ),
                              ),
                            ),
                          }}
                          placeholder="值"
                          value={c.value}
                          onChange={(e) => modify(g, c, { value: e.target.value })}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                              e.preventDefault();
                              add(g);
                            }
                          }}
                          onPaste={(e) => {
                            const parts = e.clipboardData
                              .getData('text')
                              .split(/[,，、\n\t]/)
                              .map((x) => x.trim())
                              .filter(Boolean);
                            if (parts.length > 1) {
                              e.preventDefault();
                              group(g, [
                                ...g.choices.filter((x) => x !== c || c.value.trim()),
                                ...parts.map((x) => choice(x)),
                              ]);
                            }
                          }}
                        />
                        {g.choices.length > 1 && (
                          <button
                            title="移除规格值"
                            onClick={() =>
                              group(
                                g,
                                g.choices.filter((x) => x !== c),
                              )
                            }
                          >
                            <X size={13} />
                          </button>
                        )}
                      </div>
                    ))}
                    <Btn cls="tiny addValue" onClick={() => add(g)} icon={Plus}>
                      添加值
                    </Btn>
                  </div>
                  {axes.length > 1 && (
                    <Btn
                      cls="icon del"
                      label="删除规格组"
                      icon={Trash2}
                      onClick={() => regroup(axes.filter((x) => x !== g))}
                    />
                  )}
                </div>
              ))}
              <div className="line axisEnd">
                <Btn
                  cls="link"
                  icon={Plus}
                  onClick={() => {
                    const g = axis();
                    if (regroup([...axes, g]))
                      requestAnimationFrame(() =>
                        document.querySelectorAll('.axisName input')[axes.length].focus(),
                      );
                  }}
                >
                  添加规格组
                </Btn>
                <small>回车连续添加，支持粘贴多个值、拖动排序和配图</small>
              </div>
            </div>
            {invalid && <p className="warning">{invalid}</p>}
            <div className="rollup">
              <span>
                启用{' '}
                <b>
                  {s.count} / {rows.length}
                </b>
              </span>
              <span>
                库存合计 <b>{s.stock}</b>
              </span>
              <span>
                售价 <b>{s.price}</b>
              </span>
              {undo && (
                <Btn
                  cls="link"
                  icon={Undo2}
                  onClick={() => {
                    patch(undo);
                    saveUndo(null);
                  }}
                >
                  撤销
                </Btn>
              )}
            </div>
          </>
        ) : (
          <Single />
        )}
        {src && (
          <div className="source">
            <Field
              label={v.kind >= 6 ? '默认礼品卡组' : '默认货源'}
              k="source"
              options={src.slice(1)}
            />
            <small>预览使用示例分组，不绑定实际货源。</small>
          </div>
        )}
        {[4, 5].includes(v.kind) && <p className="hint">库存按预约时段管理</p>}
      </Panel>
      {multi && (
        <Panel
          title={
            <>
              规格明细<small>{shown.length}</small>
            </>
          }
          icon={Warehouse}
          id="f-skus"
          cls="inventory"
          extra={
            <div className="skuTools">
              <div className="control">
                <Search size={14} />
                <input
                  placeholder="搜索规格或编码"
                  value={query}
                  onChange={(e) => search(e.target.value)}
                />
              </div>
              <select aria-label="筛选状态" value={filter} onChange={(e) => select(e.target.value)}>
                {['全部状态', '已启用', '已停用'].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
              <Btn
                cls="light"
                icon={SlidersHorizontal}
                onClick={() => editBatch(batch ? null : {})}
              >
                批量设置
              </Btn>
            </div>
          }
        >
          {batch && (
            <div className="batch">
              <div className="extraFields">
                {labels
                  .filter(([k]) => k !== 'stock' || ![2, 4, 5].includes(v.kind))
                  .map(([k, name]) => (
                    <label key={k}>
                      {name}
                      <InputCell
                        label={'批量' + name}
                        value={batch[k]}
                        set={(val) => editBatch({ ...batch, [k]: val })}
                        placeholder="保持不变"
                      />
                    </label>
                  ))}
              </div>
              <div className="line">
                <small>仅修改筛选中已启用的规格，跳过询价售价和自动库存</small>
                <div className="row">
                  <Btn cls="plain" onClick={() => editBatch(null)}>
                    取消
                  </Btn>
                  <Btn cls="primary" onClick={runBatch} disabled={!targets.length}>
                    应用到 {targets.length} 项
                  </Btn>
                </div>
              </div>
            </div>
          )}
          <div className="skuTable">
            <div className="skuLine heads">
              {['规格组合 · 点击试选', '售价 (¥)', '库存', 'SKU 编码', '启用', '默认', ''].map(
                (h) => (
                  <span key={h}>{h}</span>
                ),
              )}
            </div>
            {shown.map((r) => {
              const pic = axes
                .map((g, i) => g.choices.find((c) => c.id === r.choiceIds[i])?.meta.pic)
                .find((p) => p != null);
              const cell = (k, label, type = 'number', disabled = false) => (
                <InputCell
                  label={r.skuValue + label}
                  value={r[k]}
                  type={type}
                  set={(val) => update(r, { [k]: val })}
                  disabled={disabled}
                  placeholder={type === 'text' ? '自动生成' : '0'}
                />
              );
              return (
                <div key={r.id} className={'skuRow ' + (!r.enabled ? 'disabled' : '')}>
                  <div className="skuLine">
                    <button
                      className="skuName"
                      title="在商城中试选这个规格"
                      disabled={!r.enabled}
                      onClick={() => {
                        if (window.innerWidth <= 800) open({ mode: 'preview', sku: r.id });
                        else
                          document.querySelector('.screen iframe').contentWindow.showSpecs?.(r.id);
                      }}
                    >
                      {pic != null && <Photo id={pic} />}
                      <div>
                        {r.skuData[0].value || '—'}
                        <small>
                          {r.skuData
                            .slice(1)
                            .map((d) => d.value)
                            .join(' / ')}
                        </small>
                      </div>
                      <Eye size={13} />
                    </button>
                    {r.ask || v.ask ? <small>询价</small> : cell('price', '售价')}
                    {autoStock(v, r) ? (
                      <small>{[4, 5].includes(v.kind) ? '按预约' : '自动'}</small>
                    ) : (
                      cell('stock', '库存')
                    )}
                    {cell('sn', '编码', 'text')}
                    <Switch
                      label={r.skuValue + '启用'}
                      value={r.enabled}
                      change={(val) => update(r, { enabled: val })}
                    />
                    <input
                      type="radio"
                      name="defaultSku"
                      title="默认规格"
                      aria-label={r.skuValue + '默认'}
                      disabled={!r.enabled}
                      checked={preferred(v) === r}
                      onChange={() => patch({ preferred: r.id })}
                    />
                    <Btn
                      cls="icon"
                      icon={ChevronDown}
                      label="更多规格设置"
                      aria-expanded={expand === r.id}
                      onClick={() => expandRow(expand === r.id ? 0 : r.id)}
                    />
                    <div className="cellLabels">
                      <span>售价 (¥)</span>
                      <span>库存</span>
                      <span>SKU 编码</span>
                    </div>
                  </div>
                  {expand === r.id && (
                    <div className="extraFields">
                      {[
                        ['market', '市场价'],
                        ['cost', '成本价'],
                        ['barcode', '规格条码', 'text'],
                        ...(v.kind === 0
                          ? [
                              ['weight', '重量 (kg)'],
                              ['volume', '体积 (m³)'],
                            ]
                          : []),
                      ].map(([k, label, type]) => (
                        <label key={k}>
                          {label}
                          {cell(k, label, type)}
                        </label>
                      ))}
                      <label>
                        询价
                        <Switch
                          label="规格询价"
                          value={r.ask}
                          change={(x) => update(r, { ask: x })}
                        />
                      </label>
                      {src && (
                        <label>
                          {v.kind >= 6 ? '礼品卡组' : '货源与交付'}
                          <select
                            value={r.source || src[0]}
                            onChange={(e) => update(r, { source: e.target.value })}
                          >
                            {src.map((x) => (
                              <option key={x}>{x}</option>
                            ))}
                          </select>
                        </label>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
            {!shown.length && (
              <Btn
                cls="link"
                onClick={() => {
                  search('');
                  select('全部状态');
                }}
              >
                没有匹配的规格，清除筛选
              </Btn>
            )}
          </div>
        </Panel>
      )}
      <Panel title="购买限制与计价" icon={SlidersHorizontal}>
        <div className="grid">
          <Field k="min" numeric label="起售量" placeholder="不限" />
          <Field k="limit" numeric label="限购数量" placeholder="不限" />
          <Toggle k="ask" label="询价商品" />
          {!v.kind && <Toggle k="weigh" label="称重商品" />}
          {!v.kind && v.weigh && (
            <Field
              k="weightUnit"
              label="计价单位"
              options={['每 500 g', '每 1000 g', '每 250 g', '每 100 g']}
            />
          )}
        </div>
      </Panel>
    </>
  );
}
