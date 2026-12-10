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
