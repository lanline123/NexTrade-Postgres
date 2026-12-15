import { useEffect, useMemo, useState } from 'react';
import { Button } from '@douyinfe/semi-ui';
import { apiGet, isDemo } from '../api';
import type { PageKey } from '../layout/AdminLayout';

/** 概览顶部保证金预警：平台管理员不展示；店铺/供应商待补缴金额>0时展示。 */
export function DepositWarningBanner({ onNavigate }: { onNavigate: (page: PageKey) => void }) {
  const [visible, setVisible] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => {
    if (isDemo()) return;
    const adminType = localStorage.getItem('adminType') || '';
    if (adminType === 'admin') return;
    if ((adminType === 'shop' || adminType === 'store') && localStorage.getItem('shopId') === '0') return;
    const owner = adminType === 'vendor' ? 'vendor' : 'shop';
    void apiGet<any>(`/merchant/capitalfund/deposit/${owner}/warning`)
      .then((res) => {
        if (!res?.needWarning) return;
        const joined = (res.messages || []).filter(Boolean).join('；');
        setMessage(joined || res.message || '店铺保证金待补缴，请及时处理');
        setVisible(true);
      })
      .catch(() => undefined);
  }, []);
  if (!visible) return null;
  return (
    <div className="deposit-warning-banner" role="alert">
      <span className="deposit-warning-icon">!</span>
      <span className="deposit-warning-text">{message}</span>
      <button type="button" className="deposit-warning-link" onClick={() => onNavigate('dashboardManage')}>去缴纳 &gt;</button>
      <button type="button" className="deposit-warning-close" aria-label="关闭" onClick={() => setVisible(false)}>×</button>
    </div>
  );
}

interface GuideItem { key: string; title: string; label: string; headline: string; desc: string; page: PageKey; action: string; done: boolean; }

/** 平台端概览设置引导：左侧完成清单，右侧当前项说明与跳转。 */
export function SettingsGuide({ onNavigate }: { onNavigate: (page: PageKey) => void }) {
  const [status, setStatus] = useState<Record<string, any>>({});
  const [activeKey, setActiveKey] = useState('');
  const [userSelected, setUserSelected] = useState(false);
  useEffect(() => {
    if (isDemo()) return;
    void apiGet<any>('/setting/config/checkConfigStatus').then((res) => setStatus(res || {})).catch(() => setStatus({}));
  }, []);
  const items = useMemo<GuideItem[]>(() => [
    { key: 'licensed', title: '授权信息', label: '授权信息', headline: '完善渠道授权信息，即可解锁平台全套产品应用能力', desc: '覆盖商品、订单、财务、营销、数据等全链路经营功能', page: 'licensed', action: '去设置', done: !!status.authorized },
    { key: 'shipping', title: '配送设置', label: '配送设置', headline: '物流发货配置', desc: '商家需配置快递接口设置，再针对已添加的物流公司进行同步或修改，确认无误后即可启用物流发货功能。', page: 'shippingTplManage', action: '去设置', done: !!status.deliveryConfigured },
    { key: 'payment', title: '支付设置', label: '支付设置', headline: '若要开启商城交易收款功能，需先行完成支付账号的申请与开通', desc: '再对收款相关参数进行配置，全部设置完成后即可启用商城交易收款服务', page: 'paymentSetting', action: '去设置', done: !!status.paymentConfigured },
    { key: 'product', title: '商品上架', label: '商品上架', headline: '将待售商品信息录入商城后台', desc: '完成编辑、定价、库存设置后一键上架，商品即可面向消费者开启售卖', page: 'products', action: '去设置', done: !!status.productOnline },
    { key: 'decorate', title: '商城装修', label: '商城装修', headline: '为线上商城打造专属视觉风格', desc: '精准展示品牌形象、爆款商品与营销活动。精致的商城页面，是提升用户好感度、促进转化重要手段', page: 'pcDecorate', action: '去装修', done: !!status.decorateConfigured },
    { key: 'service', title: '客服设置', label: '配置您的店铺客服', headline: '搭建客服体系', desc: '消费者可随时咨询商品详情、物流进度、售后政策等问题。客服体系，能有效打消购买顾虑，推动订单成交', page: 'kefuSetting', action: '去设置', done: !!status.customerServiceConfigured },
  ], [status]);
  const allDone = items.length > 0 && items.every((i) => i.done);
  useEffect(() => {
    if (!items.some((i) => i.key === activeKey)) {
      setActiveKey((items.find((i) => !i.done) || items[0])?.key || '');
    }
  }, [items, activeKey]);
  const current = items.find((i) => i.key === activeKey) || items[0];
  if (!current) return null;
  return (
    <div className="settings-guide">
      <div className="guide-menu">
        {items.map((item) => (
          <button
            type="button"
            key={item.key}
            className={`guide-menu-item${item.key === current.key && (!allDone || userSelected) ? ' active' : ''}`}
            onClick={() => { setUserSelected(true); setActiveKey(item.key); }}
          >
            <span>{item.title}</span>
            {item.done && <span className="guide-done" title="已完成">✓</span>}
          </button>
        ))}
      </div>
      <div className="guide-main">
        <div className="guide-content">
          <div className="guide-label">{current.label}{current.done ? ' · 已完成' : ''}</div>
          <div className="guide-title">{current.headline}</div>
          <div className="guide-desc">{current.desc}</div>
          <Button theme="solid" type="primary" className="guide-btn" onClick={() => onNavigate(current.page)}>{current.action}</Button>
        </div>
        <div className="guide-visual" aria-hidden="true">
          <div className="guide-visual-orbit" />
          <div className="guide-visual-card"><span>✓</span></div>
          <div className="guide-visual-lines"><i /><i /><i /></div>
        </div>
      </div>
    </div>
  );
}
