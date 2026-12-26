import React from 'react';
import ReactDOM from 'react-dom/client';
// 2026-11-19 首屏优化第二轮：不再全量引入 semi.min.css（'@semi-css'）。Semi 各组件的
// 样式由组件 JS 自带、随其所在 chunk 输出，全量引入与之重复约 660KB raw（入口 CSS
// 因此膨胀到约 800KB）。vite.config 的 '@semi-css' alias 保留备用，不要恢复此 import，
// 否则 Semi 样式会回到双份下发。
import './styles.css';
// 框架皮对齐 Java admin（背景/顶栏/二级菜单）；置最后，覆盖此前的自行渐变与半透明开关口径。
import './styles/admin-java-shell.css';
import './styles/actions.css';
import './styles/forms.css';
import './styles/typography.css';
import './styles/feedback.css';
import App from './App';
import { I18nProvider } from './i18n';
import { applyAppearance, getStoredAppearance } from './theme';
import { applyCachedAdminFont } from './fontRegistry';
import { setupToast } from './framework/toastConfig';
import ServiceUnavailableGate from './components/ServiceUnavailableGate';
import {
  PageErrorBoundary,
  reloadOnceForChunkError,
} from './framework/PageErrorBoundary';

// 部署换包后旧入口的懒加载 chunk 已删、SPA 回退返回 index.html，
// 动态 import 失败即整页白屏（2026-12-18 后厨出单报告）。Vite 预加载
// 失败事件先拦：刷新一次拿新入口（守卫防死循环）；渲染期抛错由
// PageErrorBoundary 兜底，chunk 类错误同样自动刷新一次。
window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  reloadOnceForChunkError();
});

/**
 * 首帧就把外观（主题色 --primary / --primary-soft）落到 <html> 上。
 *
 * 装修编辑器的进入动画（DecorateLoading）用的是 var(--primary)，而 App 要等异步
 * /setting/config/globalSettings 返回后才 applyAppearance —— 硬刷新直达
 * ?page=pcDecorateEditor 时，动画会先用 styles.css 的默认色闪一下再跳成主题色。
 * 本地缓存是同步可读的，先应用一次即可消除这次跳变；随后服务端返回的真值会覆盖它。
 * 没有缓存时什么都不做，保持 styles.css 的既有默认色不变。
 */
const storedAppearance = getStoredAppearance();
if (storedAppearance) applyAppearance(storedAppearance);

// 后台字体同理：本地缓存的字体配置首帧应用（无缓存 = 系统字体零请求），
// 避免登录后拉配置才切换字体的闪动；服务端真值随后覆盖。
applyCachedAdminFont();

// Toast 全局标准配置（位置/时长/层级唯一收口，见 framework/toastConfig）。
setupToast();

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <PageErrorBoundary>
      <I18nProvider>
        <App />
        <ServiceUnavailableGate />
      </I18nProvider>
    </PageErrorBoundary>
  </React.StrictMode>,
);
