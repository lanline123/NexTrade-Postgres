/**
 * 会员中心路由切换骨架（性能专项阶段 1，我方新增）：会员页 force-dynamic
 * 每次切换都是服务端往返，此前无 loading.tsx、点击后零反馈。骨架复用会员
 * 框架几何类（pc-member-topbar 顶栏行 + pc-member-shell 左 216px 导航列 +
 * 右内容区，见 globals.scss），占位块只用内联尺寸/底色，不顶布局；
 * 真实页到达后整块替换。登录/注册/找回/绑手机四页几何不同（无壳卡片页），
 * 各自 loading.tsx 用 auth 变体（居中卡片占位），不套会员壳骨架。
 */
const block = (height: number, width: string | number = '100%'): React.CSSProperties => ({
  height,
  width,
  borderRadius: 6,
  background: '#eef0f3',
});

export default function MemberLoadingSkeleton({ variant = 'shell' }: { variant?: 'shell' | 'auth' | 'content' }) {
  if (variant === 'auth') {
    return (
      <main aria-busy="true" style={{ display: 'flex', justifyContent: 'center', padding: '64px 16px 96px' }}>
        <div style={{ width: 420, maxWidth: '100%', display: 'grid', gap: 16 }}>
          <div style={block(36, '55%')} />
          <div style={block(44)} />
          <div style={block(44)} />
          <div style={block(44)} />
          <div style={block(16, '70%')} />
        </div>
      </main>
    );
  }
  if (variant === 'content') {
    // 阶段 2：框架持久化后 loading 只占右侧业务内容区，几何与 shell 变体右列一致。
    return (
      <div aria-busy="true" style={{ display: 'grid', gap: 16, alignContent: 'start' }}>
        <div style={block(28, '38%')} />
        <div style={block(120)} />
        <div style={block(120)} />
        <div style={block(88)} />
      </div>
    );
  }
  return (
    <main className="pc-member-page" aria-busy="true">
      <div className="pc-container pc-member-topbar">
        <div style={block(22, 180)} />
      </div>
      <div className="pc-container pc-member-shell">
        <div className="pc-member-nav" style={{ display: 'grid', gap: 14, alignContent: 'start' }}>
          {Array.from({ length: 9 }).map((_, index) => (
            <div key={index} style={{ ...block(18, index % 3 === 2 ? '62%' : '82%'), margin: '0 16px' }} />
          ))}
        </div>
        <div className="pc-member-shell__main" style={{ display: 'grid', gap: 16, alignContent: 'start' }}>
          <div style={block(28, '38%')} />
          <div style={block(120)} />
          <div style={block(120)} />
          <div style={block(88)} />
        </div>
      </div>
    </main>
  );
}

/**
 * 业务页数据加载骨架（性能专项阶段 4，我方新增）：路由 loading.tsx 只覆盖
 * RSC 到达前，页内客户端取数期此前多为整块空白/一行「加载中」。以下骨架
 * 几何对齐各页实际列表（尺寸取自对应 SCSS/组件内联值），只占内容区、
 * 不顶框架布局；aria-busy 供辅助技术感知，真实数据到达整块替换。
 */
const rows = (count: number) => Array.from({ length: count }, (_, index) => index);

/** 礼物列表：Semi Card（标题行+留言/状态行+订单行+56px 商品行+脚注），卡间距 16。 */
export function GiftListSkeleton() {
  return (
    <div aria-busy="true" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {rows(2).map((index) => (
        <div key={index} style={{ border: '1px solid #e8eaed', borderRadius: 6, padding: 20, display: 'grid', gap: 10 }}>
          <div style={block(22, '42%')} />
          <div style={block(16, '64%')} />
          <div style={block(16, '36%')} />
          <div style={{ ...block(16, '52%'), marginTop: 8 }} />
          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <div style={block(56, 56)} />
            <div style={{ flex: 1, display: 'grid', gap: 8 }}>
              <div style={block(16, '72%')} />
              <div style={block(14, '18%')} />
            </div>
          </div>
          <div style={block(14, '48%')} />
        </div>
      ))}
    </div>
  );
}

/** 账户安全：3 行 .col（高 60、间距 10，member-pages-security.scss），行内左标题右账号/动作。 */
export function SecurityFormSkeleton() {
  return (
    <div aria-busy="true">
      {rows(3).map((index) => (
        <div
          key={index}
          style={{
            height: 60,
            borderRadius: 6,
            background: 'rgb(247, 248, 252)',
            marginBottom: 10,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0 20px',
            boxSizing: 'border-box',
          }}
        >
          <div style={block(18, 72)} />
          <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
            <div style={block(16, 120)} />
            <div style={block(16, 36)} />
          </div>
        </div>
      ))}
    </div>
  );
}

/** 我的优惠券：两列栅格 gap16、券卡 min-height 108（member-pages-coupon.scss）。 */
export function CouponGridSkeleton() {
  return (
    <div aria-busy="true" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 16, gridColumn: '1 / -1' }}>
      {rows(4).map((index) => (
        <div key={index} style={{ minHeight: 108, border: '1px solid #e8eaed', borderRadius: 6, padding: 11, boxSizing: 'border-box', display: 'grid', gap: 10, alignContent: 'start' }}>
          <div style={block(28, '38%')} />
          <div style={block(16, '68%')} />
          <div style={block(14, '52%')} />
        </div>
      ))}
    </div>
  );
}

/** 地址列表：两列栅格 gap8、卡 padding15（member-pages-address.scss），卡高约 150。 */
export function AddressCardsSkeleton() {
  return (
    <div aria-busy="true" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8, gridColumn: '1 / -1' }}>
      {rows(4).map((index) => (
        <div key={index} style={{ border: '1px solid #e0e1e5', borderRadius: 4, padding: 15, boxSizing: 'border-box', display: 'grid', gap: 10, alignContent: 'start', minHeight: 150 }}>
          <div style={block(20, '56%')} />
          <div style={block(16, '88%')} />
          <div style={block(16, '64%')} />
          <div style={{ ...block(16, '34%'), marginTop: 12 }} />
        </div>
      ))}
    </div>
  );
}

/** 余额明细：行式列表（标题/时间两行 + 右侧金额），行高约 52。 */
export function BalanceRowsSkeleton() {
  return (
    <div aria-busy="true">
      {rows(5).map((index) => (
        <div key={index} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 0', borderBottom: '1px solid #f0f1f4' }}>
          <div style={{ display: 'grid', gap: 8, flex: 1 }}>
            <div style={block(16, '34%')} />
            <div style={block(14, '52%')} />
          </div>
          <div style={block(18, 72)} />
        </div>
      ))}
    </div>
  );
}
