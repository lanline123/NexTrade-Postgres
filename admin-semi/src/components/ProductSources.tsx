import { useEffect, useState } from 'react';
import {
  Check,
  ChevronRight,
  Cloud,
  KeyRound,
  RefreshCw,
  Search,
  Undo2,
  Warehouse,
} from 'lucide-react';
import { Button, Modal, Pagination, Toast } from '@douyinfe/semi-ui';
import { apiGet } from '../api';
import { useI18n } from '../i18n';
import {
  bindingFromApi,
  enabledSkus,
  summary,
  type Fields,
  type UpstreamBindingRow as Binding,
  type UpstreamPickerProduct,
} from './productEditorModel';
import { SupplyDialog, withStock } from './ProductSupply';
import SupplyOrder from './SupplyOrder';
import './ProductSources.css';

export type Candidate = {
  id: number;
  local: boolean;
  name: string;
  vendor: string;
  code: string;
  stock: number;
  cost?: number;
  disabled: boolean;
  repeat?: boolean;
};
const routeId = (b: Binding) =>
  b.localGroupId ? 'L' + b.localGroupId : 'U' + b.upstreamProductRef;
const keyOf = (x: Candidate) => (x.local ? 'L' : 'U') + x.id;
const routes = (v: Fields, key?: string) =>
  (v.bindings as Binding[])
    .filter((b) => b.enabled && !b.removed && b.skuKey === key)
    .sort((a, b) => a.sort - b.sort);
const head = (v: Fields, key?: string) => routes(v, key)[0] || routes(v)[0];
let serial = 0;
export function appendRoutes(v: Fields, targets: Fields[], item?: Candidate) {
  let bindings: Binding[] = [...v.bindings];
  const skuRows = v.skuRows.map((row: Fields) => ({ ...row }));
  const changes: Fields = { skuRows };
  for (const target of targets) {
    const key = target.key || undefined;
    const current = routes(v, key);
    if (item && current.some((b) => routeId(b) === keyOf(item))) continue;
    const existing = item && bindings.find((b) => b.skuKey === key && routeId(b) === keyOf(item));
    if (key) {
      const row = skuRows.find((r: Fields) => r.key === key);
      row.cardGroupId = 0;
      if (!item && v.productType === 3) row.skuStock = 0;
    } else {
      changes.cardGroupId = 0;
      if (!item && v.productType === 3) changes.productStock = 0;
    }
    if (!item) continue;
    const price = key ? target.skuPrice : summary(v).price;
    const data = {
      scope: key ? 'sku' : 'product',
      skuId: target.skuId,
      localGroupId: item.local ? item.id : undefined,
      upstreamProductRef: item.local ? 0 : item.id,
      upstreamName: item.name,
      displayName: target.skuValue || item.name,
      salePrice: price,
      costPriceUsdt: item.cost,
      upstreamStock: item.stock,
      sort: Math.max(0, ...current.map((b) => b.sort)) + 1,
    };
    const next = {
      ...bindingFromApi(data, 0),
      id: existing?.id,
      ...data,
      _key: existing?._key || 'route-' + ++serial,
      skuKey: key,
      enabled: true,
      changed: true,
      removed: false,
    };
    if (existing) bindings = bindings.map((b) => (b === existing ? next : b));
    else bindings.push(next);
  }
  return withStock(v, { ...changes, bindings });
}
export default function ProductSources({
  v,
  patch,
  focus,
  pricing,
  requested,
}: {
  requested?: { key: string };
  v: Fields;
  patch: (p: Fields) => void;
  focus: (key?: string) => void;
  pricing: () => void;
}) {
  const { t } = useI18n(),
    card = v.productType === 3,
    multi = v.skuType === 2;
  const skus = enabledSkus(v),
    base = { key: '', skuValue: '', skuPrice: summary(v).price, cardGroupId: v.cardGroupId };
  const rows: Fields[] = multi ? skus : [base];
  const [ids, pick] = useState<string[]>([]),
    [batch, many] = useState(false),
    [advanced, open] = useState(false);
  const [mode, filter] = useState(0),
    [keyword, search] = useState(''),
    [page, paginate] = useState(1),
    [source, vendor] = useState(0),
    [stockFilter, stockOnly] = useState<boolean>(),
    [sort, order] = useState('match');
  const only = stockFilter ?? (!card || mode === 2 || source > 0);
  const [reload, refresh] = useState(0),
    [groups, setGroups] = useState<Fields[]>([]),
    [products, setProducts] = useState<UpstreamPickerProduct[]>([]),
    [vendors, setVendors] = useState<{ id: number; name: string }[]>([]),
    [total, count] = useState(0);
  const [errors, fail] = useState<Record<string, string>>({}),
    [busy, loading] = useState(false),
    [undo, remember] = useState<Fields>(),
    [rate, exchange] = useState('');
  useEffect(() => {
    if (requested) {
      many(false);
      pick([requested.key]);
    }
  }, [requested]);
  const pending = rows.filter(
    (r) => !head(v, r.key || undefined) && !r.cardGroupId && !v.cardGroupId,
  );
  const keys = ids.filter((k) => !k || rows.some((r) => r.key === k));
  const targets: Fields[] = batch
    ? rows.filter((r) => keys.includes(r.key))
    : [
        keys[0] === ''
          ? base
          : rows.find((r) => r.key === keys[0]) || pending[0] || rows[0] || base,
      ];
  const one = targets.length === 1 ? targets[0] : undefined;
  const label = (r: Fields) =>
    r.key ? r.skuValue || t('未命名规格') : t(multi ? '商品默认' : '默认规格');
  const name = (b: Binding) => b.upstreamName || b.displayName;
  const group = (r: Fields) => groups.find((g) => g.groupId === (r.cardGroupId || v.cardGroupId));
  const size = 20;
  useEffect(() => {
    focus(one?.key || undefined);
    return () => focus(undefined);
  }, [one?.key, focus]);
  useEffect(() => {
    let live = true;
    const error = (key: string) => (e: Error) => {
      if (live) fail((old) => ({ ...old, [key]: e.message || t('加载失败') }));
    };
    fail({});
    setGroups([]);
    apiGet<{ id: number; name: string }[]>('/product/upstream/sources')
      .then((data) => {
        if (live) setVendors(data || []);
      })
      .catch(error('vendors'));
    if (card)
      (async () => {
        const items: Fields[] = [];
        for (let p = 1; live; p++) {
          const data = await apiGet<Fields>('/product/eCardGroup/list', { page: p, size: 100 });
          const list = data.records || data.list || [];
          items.push(...list);
          if (!list.length || items.length >= Number(data.total || 0)) break;
        }
        if (live) setGroups(items);
      })().catch(error('local'));
    return () => {
      live = false;
    };
  }, [card, reload, t]);
  useEffect(() => {
    let live = true;
    setProducts([]);
    count(0);
    loading(mode !== 1);
    if (mode === 1) return;
    const timer = setTimeout(() => {
      apiGet<Fields>('/product/upstream/products', {
        page,
        pageSize: size,
        sourceId: source || undefined,
        keyword: keyword.trim() || undefined,
        status: only ? 'in_stock' : undefined,
      })
        .then((data) => {
          if (!live) return;
          const items = data.records || data.list || (Array.isArray(data) ? data : []);
          setProducts(items);
          count(Number(data.total ?? items.length));
          fail((e) => ({ ...e, upstream: '' }));
        })
        .catch((e) => {
          if (live) fail((prev) => ({ ...prev, upstream: e.message || t('加载失败') }));
        })
        .finally(() => {
          if (live) loading(false);
        });
    }, 230);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [page, keyword, source, mode, only, reload, t]);
  const local: Candidate[] = groups
    .map((g) => ({
      id: g.groupId,
      local: true,
      name: g.groupName,
      vendor: t('本地卡券组'),
      code: String(g.groupId),
      repeat: g.deliveryType === 'link',
      stock: g.deliveryType === 'link' ? 999999 : Number(g.unusedCount ?? g.stock ?? 0),
      disabled: Number(g.isUse) !== 1,
    }))
    .filter(
      (x) =>
        [x.name, x.code].join(' ').toLowerCase().includes(keyword.trim().toLowerCase()) &&
        (!only || (x.stock > 0 && !x.disabled)),
    );
  const remote: Candidate[] = products.map((x) => ({
    id: x.id,
    local: false,
    name: x.nameZh || x.name || String(x.upstreamProductId),
    vendor: vendors.find((s) => s.id === x.sourceId)?.name || t('货源') + ' #' + x.sourceId,
    code: String(x.upstreamProductId ?? x.id),
    stock: Number(x.stock || 0),
    cost: x.priceUsdt == null ? undefined : Number(x.priceUsdt),
    disabled: x.enabled === false || Number(x.status) === 3,
  }));
  const match = (x: Candidate) =>
    Number(!!one?.skuValue && x.name.includes(one.skuValue)) +
    Number(!!v.productName && x.name.includes(v.productName));
  const list = [
    ...(mode !== 2 && !source && (mode === 1 || page === 1) ? local : []),
    ...(mode !== 1 ? remote : []),
  ].sort((a, b) =>
    sort === 'stock'
      ? b.stock - a.stock
      : sort === 'cost'
        ? (a.cost ?? Infinity) - (b.cost ?? Infinity)
        : match(b) - match(a),
  );
  const visible = mode === 1 ? list.slice((page - 1) * size, page * size) : list;
  const select = (id: string) =>
    pick(batch ? (keys.includes(id) ? keys.filter((x) => x !== id) : [...keys, id]) : [id]);
  const legacy =
    targets.some((r) => r.key && v.cardGroupId) || (!one?.key && skus.some((r) => r.cardGroupId));
  const own = one ? routes(v, one.key || undefined) : [];
  const inherited = !!one?.key && !own.length && !one.cardGroupId && routes(v).length > 0;
  const chain = inherited ? routes(v) : own;
  const apply = (edits: Fields) => {
    remember({
      before: {
        bindings: v.bindings,
        skuRows: v.skuRows,
        productStock: v.productStock,
        cardGroupId: v.cardGroupId,
      },
      after: edits.bindings,
      rows: edits.skuRows,
    });
    patch(edits);
  };
  function reorder(ordered: Binding[], removed?: Binding) {
    const bindings = (v.bindings as Binding[])
      .filter((b) => b !== removed || !!b.id)
      .map((b) => {
        if (b === removed) return { ...b, removed: true, changed: true };
        const index = ordered.indexOf(b);
        return index >= 0 && b.sort !== index + 1 ? { ...b, sort: index + 1, changed: true } : b;
      });
    apply(
      withStock(v, {
        bindings,
        ...(!one?.key && !ordered.length && card ? { productStock: 0 } : {}),
      }),
    );
  }
  function bind(item?: Candidate) {
    if (!targets.length) return;
    if ((legacy || targets.some((r) => r.cardGroupId)) && item) {
      Toast.warning(t('请先在供货顺序中转换原卡券组'));
      return;
    }
    if (item && targets.some((r) => !(Number(r.skuPrice) > 0))) {
      Toast.warning(t('请先在价格与库存中填写正数售价'));
      return;
    }
    const actions = targets.filter((r) => {
      return !item || !routes(v, r.key || undefined).some((b) => routeId(b) === keyOf(item));
    });
    if (!actions.length) return;
    if (
      item &&
      actions.some((r) => routes(v, r.key || undefined).some((b) => b.fulfillmentType === 'buff'))
    ) {
      Toast.warning(t('填单货源请在供货顺序中调整，以保留履约模板'));
      return;
    }
    const run = () => {
      apply(appendRoutes(v, actions, item));
      many(false);
      pick([actions[0].key]);
    };
    if (
      !item ||
      actions.length > 1 ||
      inherited ||
      (item?.cost != null &&
        +rate > 0 &&
        actions.some((r) => Number(r.skuPrice) < Number(item.cost) * Number(rate)))
    )
      Modal.confirm({
        title: t(item ? '确认绑定货源？' : '解除首选货源？'),
        content: (
          <>
            {actions.map(label).join('、')}
            <br />
            {item
              ? item.vendor + ' · ' + item.name + ' #' + item.code
              : t('解除后将优先使用备用货源或商品默认货源。')}
            <br />
            {item &&
              t(
                inherited
                  ? '添加后该规格将独立供货，不再沿用商品默认货源。'
                  : '已有货源会保留，新货源排在末尾。请确认售价和采购成本。',
              )}
          </>
        ),
        onOk: run,
      });
    else run();
  }
  const tile = (r: Fields) => {
    const b = head(v, r.key || undefined),
      old = group(r),
      selected = targets.some((a) => a.key === r.key);
    return (
      <button
        type="button"
        className="scTile"
        key={r.key}
        aria-pressed={selected}
        onClick={() => select(r.key)}
      >
        <span>
          <b>{label(r)}</b>
          <em>
            {r.isInquiry || v.isInquiry ? t('询价') : '¥' + Number(r.skuPrice || 0).toFixed(2)}
          </em>
          <i>{selected && <Check size={12} />}</i>
        </span>
        <small title={b ? name(b) : old?.groupName}>
          {b
            ? (r.key && !b.skuKey ? t('默认') + ' · ' : '') + name(b)
            : old?.groupName ||
              (r.cardGroupId || v.cardGroupId
                ? t('原卡券组') + ' #' + (r.cardGroupId || v.cardGroupId)
                : t('待绑定货源'))}
        </small>
        <strong>
          {b
            ? routes(v, b.skuKey).length +
              ' ' +
              t('个货源') +
              ' · ' +
              t('库存') +
              ' ' +
              Math.max(...routes(v, b.skuKey).map((x) => Number(x.upstreamStock || 0)))
            : old
              ? t('库存') +
                ' ' +
                (old?.deliveryType === 'link' ? t('可重复发放') : (old?.unusedCount ?? '—'))
              : t('从下方选择商品')}
        </strong>
      </button>
    );
  };
  return (
    <div className="pw-supply sc">
      <div className="scMeta">
        <span>{t('选择要绑定的规格')}</span>
        <small>
          {t('已绑定')} {rows.length - pending.length} / {rows.length}
        </small>
        <div className="scMeter">
          <i style={{ width: (100 * (rows.length - pending.length)) / (rows.length || 1) + '%' }} />
        </div>
        <button className="scText" onClick={pricing}>
          {t('管理规格')}
          <ChevronRight size={14} />
        </button>
        {rows.length > 1 && (
          <button
            className="scText"
            onClick={() => {
              many(!batch);
              pick(batch ? [] : one?.key ? [one.key] : []);
            }}
          >
            {t(batch ? '退出批量' : '批量绑定')}
          </button>
        )}
      </div>
      <div className="scTiles">
        {multi && !batch && tile(base)}
        {rows.map(tile)}
      </div>
      <div className="scInfo">
        <Warehouse size={15} />
        {t('可用库存')} {summary(v).stock} · {t('共用货源按同一库存计算')}
        {undo?.after === v.bindings && undo?.rows === v.skuRows && (
          <>
            <span role="status">{t('保存商品后生效')}</span>
            <button
              className="scText"
              onClick={() => {
                patch(undo!.before);
                remember(undefined);
              }}
            >
              <Undo2 size={14} />
              {t('撤销')}
            </button>
          </>
        )}
        {batch ? (
          <button
            className="scText"
            onClick={() => pick(keys.length === rows.length ? [] : rows.map((r) => r.key))}
          >
            {t(keys.length === rows.length ? '取消全选' : '全选规格')}
          </button>
        ) : (
          <>
            {one && one.cardGroupId > 0 && (
              <button className="scText scRemove" onClick={() => bind()}>
                {t('解除绑定')}
              </button>
            )}
            <button className="scText" onClick={() => open(true)}>
              {t('供货顺序与交付模板')}
            </button>
          </>
        )}
      </div>
      {!batch && one && !one.cardGroupId && !v.cardGroupId && (
        <SupplyOrder
          key={one.key}
          rows={chain}
          inherited={inherited}
          editDefault={() => pick([''])}
          change={reorder}
          repeat={(b) =>
            !!b.localGroupId &&
            groups.some((g) => g.groupId === b.localGroupId && g.deliveryType === 'link')
          }
        />
      )}
      <div className="scHead">
        <KeyRound size={18} />
        <h3>{t('货源库')}</h3>
        <button className="scText" onClick={() => refresh(reload + 1)}>
          <RefreshCw size={14} />
          {t('刷新')}
        </button>
        <span className="scTarget">
          {one ? t('添加到') + ' ' + label(one) : t('已选') + ' ' + targets.length}
        </span>
      </div>
      <div className="scFind">
        <label>
          <Search size={16} />
          <input
            aria-label={t('搜索货源')}
            value={keyword}
            onChange={(e) => {
              search(e.target.value);
              paginate(1);
            }}
            placeholder={t('搜索商品名、卡券组或上游 ID')}
          />
        </label>
        {mode !== 1 && (
          <select
            aria-label={t('供应商')}
            value={source}
            onChange={(e) => {
              vendor(+e.target.value);
              paginate(1);
            }}
          >
            <option value={0}>{t('全部供应商')}</option>
            {vendors.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        )}
        <select aria-label={t('货源排序')} value={sort} onChange={(e) => order(e.target.value)}>
          <option value="match">{t('本页匹配优先')}</option>
          <option value="stock">{t('本页库存优先')}</option>
          <option value="cost">{t('本页成本优先')}</option>
        </select>
      </div>
      <div className="scFilters">
        {card &&
          ['全部', '本地卡券组', '上游商品'].map((n, i) => (
            <button
              key={i}
              aria-pressed={mode === i}
              onClick={() => {
                filter(i);
                vendor(0);
                paginate(1);
              }}
            >
              {t(n)}
            </button>
          ))}
        <label>
          <input
            type="checkbox"
            checked={only}
            onChange={() => {
              stockOnly(!only);
              paginate(1);
            }}
          />
          {t('仅看有库存')}
        </label>
      </div>
      {mode !== 1 && (
        <label className="scRate">
          {t('毛利试算')} · 1 USDT ≈{' '}
          <input
            type="number"
            min="0"
            step="0.01"
            value={rate}
            onChange={(e) => exchange(e.target.value)}
            placeholder={t('输入汇率')}
          />{' '}
          {t('元，试算不修改商品成本')}
        </label>
      )}
      {Object.entries(errors)
        .filter(([k, e]) => e && (k === 'local' ? mode !== 2 : mode !== 1))
        .map(([k, e]) => (
          <div role="alert" key={k}>
            {e}
          </div>
        ))}
      {visible.map((x) => {
        const current =
          targets.length > 0 &&
          targets.every((r) => {
            return routes(v, r.key || undefined).some((b) => routeId(b) === keyOf(x));
          });
        const margin =
          x.cost != null && +rate > 0 && one?.skuPrice && !one.isInquiry && !v.isInquiry
            ? Number(one.skuPrice) - x.cost * Number(rate)
            : null;
        return (
          <div className={'scRow' + (current ? ' linked' : '')} key={keyOf(x)}>
            <div className={'scPass ' + (x.local ? 'tone2' : 'tone1')}>
              {x.local ? <KeyRound size={16} /> : <Cloud size={16} />}
              <b>{t(x.local ? '本地' : '上游')}</b>
            </div>
            <div className="scName">
              <b>{x.name}</b>
              {!!match(x) && <em>{t('匹配')}</em>}
              <small>
                {x.vendor} · #{x.code}
              </small>
            </div>
            <div className="scCost">
              <b>{x.cost == null ? '—' : x.cost + ' USDT'}</b>
              <small className={margin != null && margin < 0 ? 'negative' : ''}>
                {margin == null ? t('采购成本') : t('预计毛利') + ' ¥' + margin.toFixed(2)}
              </small>
            </div>
            <div className="scStock">
              <b>{x.repeat ? t('不限') : x.stock || t('缺货')}</b>
              <small>{t('可用库存')}</small>
            </div>
            <button
              className="scAction"
              disabled={!targets.length || x.disabled || current || (!x.local && !x.stock)}
              onClick={() => bind(x)}
            >
              {t(
                current
                  ? '已添加'
                  : x.disabled
                    ? '停用'
                    : batch
                      ? '批量添加'
                      : own.length
                        ? '加入备用'
                        : '设为主货源',
              )}
            </button>
          </div>
        );
      })}
      {busy && <div className="scEnd">{t('正在加载货源…')}</div>}
      {!busy && !visible.length && (
        <div className="scEmpty">
          {t('没有可选货源，请调整筛选或先启用对应分组。')}
          <Button
            onClick={() => {
              search('');
              vendor(0);
              stockOnly(false);
              paginate(1);
            }}
          >
            {t('清空筛选')}
          </Button>
        </div>
      )}
      {(mode === 1 ? local.length : total) > size && (
        <Pagination
          currentPage={page}
          pageSize={size}
          total={mode === 1 ? local.length : total}
          onPageChange={paginate}
        />
      )}
      {advanced && (
        <SupplyDialog
          values={v}
          initialTarget={one?.key || ''}
          patch={(p) => {
            patch(p);
            remember(undefined);
          }}
          close={() => open(false)}
        />
      )}
    </div>
  );
}
