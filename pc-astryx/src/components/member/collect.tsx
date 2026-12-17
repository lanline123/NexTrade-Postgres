'use client';

/** 关注中心：心愿单 / 收藏店铺 / 浏览历史（原版有，接口照 pc-semi
 * CollectProductClient / CollectShopClient / BrowsingHistoryClient）。 */

import Link from 'next/link';
import MemberShell from '@/components/MemberShell';
import { apiPost } from '@/lib/api';
import { Msg, Pager, Section, State, money, useMsg, usePaged } from './kit';

function ProductGrid({ rows, ops }: { rows: any[]; ops: (r: any) => React.ReactNode }) {
  return (
    <div className="pc2-grid">
      {rows.map((p: any) => (
        <div key={p.productId} className="pc2-card">
          <Link href={`/product/${p.productId}`}>
            {(p.picThumb || p.picUrl) ? <img src={p.picThumb || p.picUrl} alt="" /> : null}
            <div className="pc2-card-body">
              <div className="pc2-card-name">{p.productName}</div>
              <div className="pc2-price">¥{money(p.productPrice ?? p.price)}</div>
              {p.virtualSales !== undefined && <div className="pc2-mem-muted">销量 {p.virtualSales ?? p.sales ?? 0}</div>}
            </div>
          </Link>
          <div className="pc2-mem-ops" style={{ padding: '0 12px 12px' }}>{ops(p)}</div>
        </div>
      ))}
    </div>
  );
}

export function CollectProduct() {
  const list = usePaged('user/collectProduct/list', {}, 15);
  const [msg, show] = useMsg();
  const act = async (path: string, body: any, ok: string, reload = false) => {
    try { await apiPost(path, body); show(ok); if (reload) list.reload(); }
    catch (e: any) { show(e?.message || '操作失败'); }
  };
  return (
    <MemberShell>
      <Section title="心愿单">
        <Msg msg={msg} />
        <State err={list.err} loading={list.loading} empty={!list.rows.length} emptyText="暂无收藏商品" />
        <ProductGrid rows={list.rows} ops={(p) => (<>
          <button onClick={() => act('cart/cart/addToCart', { id: p.productId, number: 1 }, '已加入购物车')}>加入购物车</button>
          <button className="danger" onClick={() => act('user/collectProduct/cancel', { productId: p.productId }, '已取消收藏', true)}>取消收藏</button>
        </>)} />
        <Pager page={list.page} total={list.total} size={15} onPage={list.setPage} />
      </Section>
    </MemberShell>
  );
}

export function CollectShop() {
  const list = usePaged('user/user/collectionShop', {}, 10);
  const [msg, show] = useMsg();
  const rows = list.rows.filter((r: any) => r.shop);
  const cancel = async (item: any) => {
    try {
      await apiPost('user/user/collectionShop/cancel', { id: item.collectId || item.id || 0, shopId: item.shop.shopId || 0 });
      show('已取消收藏'); list.reload();
    } catch (e: any) { show(e?.message || '操作失败'); }
  };
  return (
    <MemberShell>
      <Section title="收藏的店铺">
        <Msg msg={msg} />
        <State err={list.err} loading={list.loading} empty={!rows.length} emptyText="暂无收藏店铺" />
        {rows.map((item: any) => (
          <div key={item.collectId || item.id || item.shop.shopId} className="pc2-mem-card">
            <div className="pc2-mem-row" style={{ justifyContent: 'space-between' }}>
              <Link href={`/shop/${item.shop.shopId}`} className="pc2-mem-row">
                {item.shop.shopLogo ? <img src={item.shop.shopLogo} alt="" style={{ width: 48, height: 48, borderRadius: 8, objectFit: 'cover' }} /> : null}
                <b>{item.shop.shopTitle}</b>
              </Link>
              <span className="pc2-mem-ops">
                <Link href={`/shop/${item.shop.shopId}`}>进入店铺</Link>
                <button className="danger" onClick={() => cancel(item)}>取消收藏</button>
              </span>
            </div>
            {(item.shop.hotProduct || item.shop.newProduct || []).length > 0 && (
              <div className="pc2-mem-grid4" style={{ marginTop: 12 }}>
                {(item.shop.hotProduct || item.shop.newProduct).slice(0, 4).map((p: any) => (
                  <Link key={p.productId} href={`/product/${p.productId}`} className="pc2-card">
                    {p.picThumb ? <img src={p.picThumb} alt="" /> : null}
                    <div className="pc2-card-body"><div className="pc2-card-name">{p.productName}</div>
                      <div className="pc2-price">¥{money(p.productPrice)}</div></div>
                  </Link>
                ))}
              </div>
            )}
          </div>
        ))}
        <Pager page={list.page} total={list.total} size={10} onPage={list.setPage} />
      </Section>
    </MemberShell>
  );
}

export function BrowsingHistory() {
  const list = usePaged('user/user/historyProduct', {}, 20);
  const [msg, show] = useMsg();
  const act = async (path: string, body: any, ok: string, reload = false) => {
    try { await apiPost(path, body); show(ok); if (reload) list.reload(); }
    catch (e: any) { show(e?.message || '操作失败'); }
  };
  return (
    <MemberShell>
      <Section title="浏览历史" extra={list.rows.length ? (
        <button className="pc2-btn pc2-btn-ghost" style={{ padding: '6px 18px' }}
          onClick={() => { if (window.confirm('确认清空浏览历史？')) act('user/user/delHistoryProduct', { ids: list.rows.map((r: any) => r.productId) }, '已清空', true); }}>
          清空本页
        </button>
      ) : null}>
        <Msg msg={msg} />
        <State err={list.err} loading={list.loading} empty={!list.rows.length} emptyText="暂无浏览记录" />
        <ProductGrid rows={list.rows} ops={(p) => (<>
          <button onClick={() => act('cart/cart/addToCart', { id: p.productId, number: 1 }, '已加入购物车')}>加入购物车</button>
          <button className="danger" onClick={() => act('user/user/delHistoryProduct', { ids: [p.productId] }, '已删除足迹', true)}>删除</button>
        </>)} />
        <Pager page={list.page} total={list.total} size={20} onPage={list.setPage} />
      </Section>
    </MemberShell>
  );
}
