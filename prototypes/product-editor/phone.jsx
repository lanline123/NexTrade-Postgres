const spritePromise = new Promise((resolve) => {
  const img = new Image();
  img.onload = () => {
    const canvas = document.createElement('canvas');
    const n = Math.round(img.width / 3);
    canvas.width = canvas.height = n - 2;
    const ctx = canvas.getContext('2d');
    resolve(
      pics.map((_, i) => {
        ctx.drawImage(
          img,
          (i % 3) * n + 1,
          Math.floor(i / 3) * n + 1,
          n - 2,
          n - 2,
          0,
          0,
          n - 2,
          n - 2,
        );
        return canvas.toDataURL('image/webp', 0.94);
      }),
    );
  };
  img.src = document.querySelector('style').textContent.split('url(')[1].split(')')[0];
});
const ids = new Map();
function imageKey(p) {
  if (!ids.has(p)) ids.set(p, ids.size + 1);
  return ids.get(p);
}
function renderDraft(v, sprites) {
  const url = (p) => (typeof p === 'string' ? p : sprites[p]);
  const rows = active(v),
    multi = !!v.variants.length,
    related = v.related.map((id) => {
      const g = goods.find((x) => x.id === id);
      return {
        productId: id + 10,
        productName: g.name,
        productPrice: g.price,
        picUrl: url(id),
        picThumb: url(id),
      };
    });
  const picList = v.images.map((id) => ({ picUrl: url(id), picLarge: url(id) }));
  const item = {
    productId: 1,
    productStatus: +v.on,
    productType: v.kind + 1,
    productName: v.name || '未命名商品',
    productBrief: v.brief,
    productStock: multi ? totals(v).stock : Number(v.stock),
    productPrice: String(multi ? preferred(v)?.price || 0 : v.price || 0),
    marketPrice: v.market || '0',
    categoryId: 1 + v.related.reduce((acc, n) => acc * 10 + n + 1, 1),
    isInquiry: +!!v.ask,
    virtualSales: Number(v.sales),
    saleMode: +(v.sale === '预售模式'),
    isBuy: 0,
    fixedShippingType: v.shipping.includes('快递发货') && v.fee !== '运费模板' ? 1 : 2,
    fixedShippingFee: v.fee === '包邮' ? 0 : Number(v.feeNum),
    isLogistics: +v.shipping.includes('快递发货'),
    isShopPickup: +v.shipping.includes('门店自提'),
    isShopDelivery: +v.shipping.includes('同城配送'),
    noShipping: +!v.shipping.length,
    minBuyCount: +v.min || 0,
    limitNumber: +v.limit || 0,
    picUrl: picList[0]?.picUrl || '',
  };
  const attrList = {
    extra: [],
    normal: (v.params || [])
      .filter(([k, x]) => k && x)
      .map(([attrName, attrValue]) => ({ attrName, attrList: [{ attrName, attrValue }] })),
    spe: (v.axes || []).map((g) => ({
      attrName: g.name,
      attrList: g.choices.map((c) => ({
        attrName: g.name,
        attrValue: c.value,
        attributesId: Number(c.id.slice(1)),
        attrPic: url(c.meta.pic) || '',
        attrPicThumb: url(c.meta.pic) || '',
        attrPrice: 0,
      })),
    })),
  };
  const skuList = rows.map((r) => ({
    skuId: r.id,
    skuValue: r.skuData.map((d) => d.name + ':' + d.value).join('|'),
    skuData: r.skuData,
    skuPrice: r.price || '0',
    marketPrice: r.market || '0',
    isDefault: +(r === preferred(v)),
    skuStock: +r.stock,
    isInquiry: +!!(v.ask || r.ask),
  }));
  const serviceList = v.services.map((id) => {
    const [name, desc] = serviceOptions[id];
    return {
      productServiceId: id + 1,
      productServiceName: name,
      productServiceDesc: desc,
      icoImg: '',
    };
  });
  const descArr = v.blocks.map((b) =>
    b.pic != null ? { type: 'pic', pic: url(b.pic) } : { type: 'text', html: htmlOf(b) },
  );
  const skuKey = JSON.stringify([
    item.productName,
    item.productType,
    item.productPrice,
    item.marketPrice,
    item.productStock,
    item.minBuyCount,
    item.limitNumber,
    item.isLogistics,
    item.isShopDelivery,
    item.isShopPickup,
    imageKey(v.images[0]),
    skuList,
    v.axes?.map((g) => g.choices.map((c) => imageKey(c.meta.pic))),
  ]);
  const galleryKey = v.images.map(imageKey).join('-');
  return {
    item,
    attrList,
    skuList,
    defaultSkuId: preferred(v)?.id,
    serviceList,
    descArr,
    picList,
    related,
    skuKey,
    galleryKey,
  };
}
const locations = [
  '.product-area',
  '.pd-part-price',
  '.pd-detail-tabs',
  '.pd-part-service',
  '.pd-related',
  '.pd-part-delivery',
];
function Phone({ full = false, service = false, sku }) {
  const { v, jump, edit, tab, slide, toast, open } = use();
  const frame = ref(),
    [ready, done] = state(false),
    [images, setImages] = state();
  effect(() => {
    spritePromise.then(setImages);
  }, []);
  function bind() {
    const target = frame.current?.contentWindow;
    if (!target) return;
    target.booted = () => done(true);
    if (target.renderProduct) done(true);
  }
  effect(() => {
    if (!ready || !images) return;
    const target = frame.current.contentWindow;
    target.showHint = toast;
    target.jumpTo = (id) => {
      const map = {
        title: ['name', 0],
        brief: ['brief', 2],
        price: ['priceArea', 1],
        delivery: ['shipping', 5],
      };
      if (map[id]) jump(...map[id]);
    };
    target.renderProduct({ ...renderDraft(v, images), editKey: edit });
  }, [v, images, ready]);
  effect(() => {
    if (!ready || !images) return;
    const id = setTimeout(() => {
      const t = frame.current.contentWindow;
      const name = locations[tab];
      if (!full) t.document.querySelector('.nut-overlay')?.click();
      if (sku) t.showSpecs?.(sku);
      t.gotoProduct(t.document.querySelector(name) ? name : '.pd-part-sku');
      if (service) t.document.querySelector('.pd-services')?.click();
    }, 130);
    return () => clearTimeout(id);
  }, [tab, ready, images, edit]);
  effect(() => {
    if (ready && images) frame.current.contentWindow.gotoImage(slide);
  }, [slide, ready, images]);
  return (
    <iframe
      ref={frame}
      className="phone"
      title="商城 H5 商品详情"
      onLoad={bind}
      srcDoc={window.H5PAGE}
    />
  );
}
function Preview() {
  const { open, v, tab, jump, missing } = use();
  return (
    <aside>
      <div className="line previewtop">
        <h3>
          <Smartphone size={18} />
          商城预览 <i />
        </h3>
        <div className="row">
          <small>H5 · 标准版</small>
          <Btn
            icon={Maximize2}
            cls="icon"
            label="查看完整预览"
            onClick={() => open({ mode: 'preview' })}
          />
        </div>
      </div>
      <div className="screen">
        <Phone />
      </div>
      {missing.length ? (
        <div className="missing">
          待完善
          {missing.map(([key, name, i]) => (
            <button key={key} onClick={() => jump(key, i || 0)}>
              {name}
              <ChevronRight size={13} />
            </button>
          ))}
        </div>
      ) : (
        <div className="phoneNav">
          {['顶部', '规格', '服务', '推荐', '详情'].map((x, i) => (
            <button
              key={i}
              onClick={() => {
                const target = document.querySelector('.screen iframe').contentWindow;
                const dest = [
                  '.product-area',
                  '.pd-part-sku',
                  '.pd-part-service',
                  '.pd-related',
                  '.pd-detail-tabs',
                ][i];
                target.document.querySelector('.nut-overlay')?.click();
                if (target.document.querySelector(dest)) target.gotoProduct(dest);
                else jump(i === 2 ? 'services' : 'related', i === 2 ? 3 : 4);
              }}
            >
              {x}
            </button>
          ))}
        </div>
      )}
    </aside>
  );
}
