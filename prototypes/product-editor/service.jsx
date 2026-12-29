const serviceOptions = [
  ['正品保障', '商品由品牌或授权渠道提供，支持核验。', ShieldCheck],
  ['全国联保', '凭有效购买凭证，在全国指定服务网点享受保修。', Store],
  ['极速发货', '现货订单付款后 24 小时内安排出库。', Truck],
  ['7 天无理由退货', '签收后 7 天内保持商品完好，符合条件可申请退货。', RotateCcw],
  ['运费说明', '运费由收货地址及配送方式决定，以结算页为准。', Package],
  ['售后支持', '遇到配对、使用或维修问题，可联系店铺客服。', House],
  ['价格保护', '符合条件的订单可在价格保护期内申请补差。', Tag],
  ['电子发票', '订单完成后，可在订单详情中申请开具。', FileText],
];
function Services() {
  const { v, patch, open } = use(),
    [q, search] = state(''),
    list = v.services,
    apply = (services) => patch({ services });
  const results = serviceOptions
    .map(([name, desc, I], i) => ({ name, desc, I, i }))
    .filter((x) => (x.name + x.desc).includes(q.trim()));
  function show() {
    if (window.innerWidth <= 800) {
      open({ mode: 'preview', service: true });
      return;
    }
    const target = document.querySelector('.screen iframe').contentWindow;
    target.document.querySelector('.pd-services')?.click();
  }
  return (
    <>
      <Panel
        id="f-services"
        cls="picked"
        title={
          <>
            服务说明<small>已选 {list.length} 项</small>
          </>
        }
        icon={ShieldCheck}
        extra={
          <Btn cls="light" disabled={!list.length} icon={Eye} onClick={show}>
            查看买家弹层
          </Btn>
        }
      >
        <div className="serviceStrip">
          {list.map((id, i) => {
            const [name, desc, I] = serviceOptions[id];
            return (
              <div
                key={id}
                className="chosen"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  if (e.dataTransfer.types.includes('service'))
                    apply(move(list, +e.dataTransfer.getData('service'), i));
                }}
              >
                <span
                  className="handle"
                  draggable
                  onDragStart={(e) => e.dataTransfer.setData('service', i)}
                >
                  <GripVertical size={16} />
                </span>
                <span className="svcIcon">
                  <I size={18} />
                </span>
                <div>
                  {name}
                  <small>{desc}</small>
                </div>
                <Order i={i} list={list} apply={apply} item="服务" />
              </div>
            );
          })}
          {!list.length && (
            <div className="noServices">从下方选取服务，买家可在详情页查看说明。</div>
          )}
        </div>
      </Panel>
      <Panel
        title="服务库"
        icon={Blocks}
        extra={
          <div className="row svcTools">
            <div className="control">
              <Search size={14} />
              <input placeholder="查找服务" value={q} onChange={(e) => search(e.target.value)} />
            </div>
            <Btn cls="link" icon={RotateCcw} onClick={() => apply([0, 1, 2])}>
              恢复默认
            </Btn>
          </div>
        }
      >
        <div className="svcGrid">
          {results.map(({ name, desc, I, i }) => (
            <button key={i} aria-pressed={list.includes(i)} onClick={() => apply(toggle(list, i))}>
              <I size={19} />
              <div>
                {name}
                <small>{desc}</small>
              </div>
              {list.includes(i) ? <CheckCircle2 size={18} /> : <Plus size={18} />}
            </button>
          ))}
        </div>
        {!results.length && <small>未找到匹配的服务</small>}
        <p className="hint">服务说明用于展示承诺。退货与货到付款规则在「销售设置」中单独配置。</p>
      </Panel>
    </>
  );
}
