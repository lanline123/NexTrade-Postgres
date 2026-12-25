'use client';

/**
 * 支付渠道页（路由 /order/{alipay,alipayf2f,wechat,epay,codepay,huifu,lakala,
 * paypal,stripe,yabanpay,yeepay,yunpay}?id=<orderId>）：逻辑口径移植 pc-semi
 * app/order/pay/PayChannelClient.tsx，视觉沿用 pc2- 样式。
 * - alipay：创建支付后后端返回自动提交表单 HTML → 写入容器并 submit（无 html 跳 url）
 * - paypal：跳 payInfo.url；stripe：url 跳转，否则 html 表单提交
 * - 其余二维码类：payInfo.codeUrl 出码（二维码图片走后端 common/util/qrCode，
 *   pc-astryx 未引入 qrcode 依赖，同登录页微信码范式），每 2s 轮询
 *   order/pay/checkStatus、最多 50 次，成功跳订单列表，超时提示刷新；
 *   只有收银台 url（聚合支付）时直接跳转；yeepay 保留收银台按钮 + 二维码双通道
 * - 预售定金：query.type=saleMode 时走 order/pay/createDepositPayment
 * - 金额：yunpay/yabanpay 顶部绑 totalAmount，其余绑 unpaidAmount（同 pc-semi）
 * - 渠道 payType 拼装（brandPayType）与 pc-semi 逐字同口径
 * 成功去向 pc-semi 为 /member/order/list，pc-astryx 现有订单页为 /member/order。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { apiGet, getToken, money } from '@/lib/api';

export type PayBrand =
  | 'alipay' | 'wechat' | 'paypal' | 'stripe' | 'huifu' | 'lakala'
  | 'yeepay' | 'yabanpay' | 'yunpay' | 'epay' | 'codepay' | 'alipayf2f';

interface PayOrder {
  orderSn?: string;
  unpaidAmount?: number | string;
  orderAmount?: number | string;
  totalAmount?: number | string;
  grouponPromotionRecordId?: number;
}

const BRAND_LABELS: Record<PayBrand, string> = {
  alipay: '支付宝支付',
  wechat: '微信支付',
  paypal: 'PayPal 支付',
  stripe: 'Stripe 支付',
  huifu: '汇付天下',
  lakala: '拉卡拉',
  yeepay: '易宝支付',
  yabanpay: 'YabandPay',
  yunpay: '云闪付',
  epay: '易支付',
  codepay: '码支付',
  alipayf2f: '支付宝（F2F)',
};

function brandPayType(brand: PayBrand, query: URLSearchParams): string {
  const type = (query.get('type') || '').toLowerCase();
  const payCode = (query.get('payCode') || '').trim();
  if (brand === 'alipay' || brand === 'wechat' || brand === 'paypal' || brand === 'stripe') return brand;
  if (brand === 'yabanpay') return `yabanpay_${type === 'alipay' ? 'alipay' : 'wechat'}`;
  if (brand === 'yunpay') return `yunpay_${type === 'alipay' ? 'alipay' : type === 'yunshanfu' ? 'yunshanfu' : 'wechat'}`;
  if (brand === 'alipayf2f') return payCode || 'alipayF2f';
  if (payCode) return payCode;
  return `${brand}${type === 'alipay' ? 'Alipay' : 'Wechat'}`;
}

/** 二维码图片由后端生成（data URL）；裸 base64 / http 地址兼容兜底（同登录页）。 */
async function qrImage(codeUrl: string): Promise<string> {
  const json = await fetch(`/api/common/util/qrCode?url=${encodeURIComponent(codeUrl)}`, {
    credentials: 'include',
  }).then((r) => r.json()).catch(() => ({}));
  const data = typeof json?.data === 'string' ? json.data : '';
  if (!data) return '';
  return data.startsWith('data:') || data.startsWith('http') ? data : `data:image/png;base64,${data}`;
}

export default function PayChannelClient({ brand }: { brand: PayBrand }) {
  const [order, setOrder] = useState<PayOrder>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [qr, setQr] = useState('');
  const [payUrl, setPayUrl] = useState('');
  const [expired, setExpired] = useState(false);
  const [isAlipay, setIsAlipay] = useState(false);
  const [queryType, setQueryType] = useState('');
  const formRef = useRef<HTMLDivElement>(null);
  const pollRef = useRef<{ timer: ReturnType<typeof setInterval> | null; count: number; inFlight: boolean; finished: boolean }>({
    timer: null, count: 0, inFlight: false, finished: false,
  });
  const brandLabel = BRAND_LABELS[brand];

  const channelTitle = brand === 'yunpay'
    ? queryType === 'alipay' ? '支付宝支付' : queryType === 'yunshanfu' ? '云闪付' : '微信支付'
    : brandLabel;
  const scanTip = brand === 'yunpay'
    ? queryType === 'alipay' ? '请使用支付宝扫一扫' : queryType === 'yunshanfu' ? '请使用云闪付扫一扫' : '请使用微信扫一扫'
    : isAlipay ? '请使用支付宝扫一扫' : '请使用微信扫一扫';

  const stopPoll = useCallback(() => {
    if (pollRef.current.timer) clearInterval(pollRef.current.timer);
    pollRef.current = { timer: null, count: 0, inFlight: false, finished: false };
  }, []);

  /** 支付状态轮询：2s × 50，带 in-flight / finished 去重（同 pc-semi）。 */
  const startPoll = useCallback(() => {
    stopPoll();
    const id = new URLSearchParams(window.location.search).get('id');
    pollRef.current.timer = setInterval(async () => {
      const state = pollRef.current;
      if (state.inFlight || state.finished) return;
      state.inFlight = true;
      state.count += 1;
      try {
        const status = await apiGet<number>('order/pay/checkStatus', { id });
        if (Number(status) === 1) {
          state.finished = true;
          stopPoll();
          window.location.href = '/member/order';
          return;
        }
      } catch {
        /* 忽略单次异常 */
      } finally {
        pollRef.current.inFlight = false;
      }
      if (pollRef.current.count >= 50 && !pollRef.current.finished) {
        pollRef.current.finished = true;
        stopPoll();
        setExpired(true);
      }
    }, 2000);
  }, [stopPoll]);

  const backToPay = useCallback(() => {
    stopPoll();
    const id = new URLSearchParams(window.location.search).get('id') || '';
    if (window.opener) {
      window.close();
      return;
    }
    window.location.href = `/order/pay?id=${id}`;
  }, [stopPoll]);

  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    const id = Number(query.get('id') || 0);
    if (!id) {
      setLoading(false);
      setError('缺少订单 ID');
      return;
    }
    if (!getToken()) {
      const redirect = `${window.location.pathname}${window.location.search}`;
      window.location.replace(`/login?redirect=${encodeURIComponent(redirect)}`);
      return;
    }
    const saleMode = query.get('type') === 'saleMode';
    const payType = brandPayType(brand, query);
    setIsAlipay(payType.toLowerCase().includes('alipay'));
    setQueryType((query.get('type') || '').toLowerCase());

    const createPay = () =>
      (saleMode
        ? apiGet<Record<string, any>>('order/pay/createDepositPayment', { id, type: payType })
        : apiGet<Record<string, any>>('order/pay/create', { id, type: payType, code: 'pc' })) as Promise<Record<string, any>>;

    const submitForm = (html: string): boolean => {
      const container = formRef.current;
      if (!container) return false;
      container.innerHTML = html;
      // 只提交本容器内的支付表单，不用 document.forms[0]（会误命中页面其他表单）。
      container.querySelector('form')?.submit();
      return true;
    };

    (async () => {
      try {
        const orderInfo = await apiGet<{ order?: PayOrder }>('order/pay/index', { id }).catch(() => null);
        if (orderInfo?.order) {
          setOrder(orderInfo.order);
          if (orderInfo.order.grouponPromotionRecordId) {
            window.location.replace(`/member/group/info?id=${orderInfo.order.grouponPromotionRecordId}`);
            return;
          }
        }

        const result = await createPay();
        const channel = (result?.payInfo || result || {}) as Record<string, any>;

        if (brand === 'alipay') {
          if (typeof channel.html === 'string' && channel.html) submitForm(channel.html);
          else if (typeof channel.url === 'string' && channel.url) window.location.href = channel.url;
          else setError('支付信息获取失败，请重试');
          return;
        }
        if (brand === 'paypal') {
          if (typeof channel.url === 'string' && channel.url) window.location.href = channel.url;
          else setError('支付信息获取失败，请重试');
          return;
        }
        if (brand === 'stripe') {
          if (typeof channel.url === 'string' && channel.url) window.location.href = channel.url;
          else if (typeof channel.html === 'string' && channel.html) submitForm(channel.html);
          else setError('支付信息获取失败，请重试');
          return;
        }

        // 二维码类渠道：聚合收银台只回 url 时必须直接跳转，不能当 codeUrl 出码。
        const cashierUrl = typeof channel.url === 'string' ? channel.url : '';
        const rawCodeUrl = typeof channel.codeUrl === 'string' ? channel.codeUrl : '';
        if (brand === 'yeepay') {
          if (cashierUrl) setPayUrl(cashierUrl);
          if (rawCodeUrl) {
            const img = await qrImage(rawCodeUrl);
            if (!img) { setError('获取支付二维码失败，请刷新重试'); return; }
            setQr(img);
          } else if (cashierUrl) {
            window.location.href = cashierUrl;
            return;
          } else {
            setError('获取支付二维码失败，请刷新重试');
            return;
          }
        } else if (rawCodeUrl) {
          const img = await qrImage(rawCodeUrl);
          if (!img) { setError('获取支付二维码失败，请刷新重试'); return; }
          setQr(img);
        } else if (cashierUrl) {
          window.location.href = cashierUrl;
          return;
        } else {
          setError('获取支付二维码失败，请刷新重试');
          return;
        }
        startPoll();
      } catch (err) {
        setError(err instanceof Error ? err.message : `${brandLabel}创建失败`);
      } finally {
        setLoading(false);
      }
    })();

    return () => stopPoll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [brand]);

  if (brand === 'alipay' || brand === 'paypal' || brand === 'stripe') {
    return (
      <section className="pc2-section" style={{ maxWidth: 640, margin: '40px auto', textAlign: 'center' }}>
        <h2>{brandLabel}</h2>
        {loading ? <p style={{ color: '#98a2b3', fontSize: 14 }}>正在跳转到支付页面...</p> : null}
        {error ? (
          <>
            <p style={{ color: '#e1251b', fontSize: 14 }}>{error}</p>
            <button type="button" className="pc2-btn pc2-btn-ghost" onClick={backToPay}>返回上一步</button>
          </>
        ) : null}
        <div ref={formRef} />
      </section>
    );
  }

  return (
    <div style={{ maxWidth: 720, margin: '0 auto' }}>
      <div style={{ fontSize: 14, marginBottom: 10 }}>
        订单提交成功，请尽快付款！订单号：{order.orderSn || '-'}
      </div>
      <div style={{ fontSize: 14, marginBottom: 16 }}>
        应付金额：
        <span className="pc2-price">
          ¥{money(brand === 'yunpay' || brand === 'yabanpay' ? order.totalAmount : (order.unpaidAmount ?? order.orderAmount))}
        </span>
      </div>
      <section className="pc2-section">
        <h2>{channelTitle}</h2>
        <div style={{ fontSize: 14, marginBottom: 14 }}>
          如果二维码已过期，点击
          <button type="button" onClick={() => window.location.reload()}
            style={{ border: 0, background: 'transparent', color: 'var(--pc2-brand)', cursor: 'pointer', fontSize: 14, padding: '0 2px' }}>
            刷新
          </button>
          重新获取二维码。
        </div>
        {qr && !expired ? (
          <img src={qr} alt={brandLabel} width={300} height={300} style={{ display: 'block', objectFit: 'contain' }} />
        ) : expired ? (
          <div style={{ color: '#98a2b3', fontSize: 14, margin: '24px 0' }}>
            支付已超时，
            <button type="button" onClick={() => window.location.reload()}
              style={{ border: 0, background: 'transparent', color: 'var(--pc2-brand)', cursor: 'pointer', fontSize: 14, padding: '0 2px' }}>
              点击刷新
            </button>
            重新支付
          </div>
        ) : (
          <div style={{ color: error ? '#e1251b' : '#98a2b3', fontSize: 14, margin: '24px 0' }}>
            {loading ? '正在获取二维码...' : error || '正在获取二维码...'}
          </div>
        )}
        {brand === 'yeepay' && payUrl ? (
          <button type="button" className="pc2-btn" style={{ margin: '12px 0' }}
            onClick={() => window.open(payUrl, '_blank')}>
            前往易宝收银台
          </button>
        ) : null}
        <div style={{ color: '#475467', fontSize: 14, lineHeight: '22px', marginTop: 12 }}>
          <div>{scanTip}</div>
          <div>扫描二维码支付</div>
        </div>
        <button type="button" onClick={backToPay}
          style={{ marginTop: 18, border: 0, background: 'transparent', color: 'var(--pc2-brand)', fontSize: 14, cursor: 'pointer', padding: 0 }}>
          &lt; 选择其他支付方式
        </button>
      </section>
    </div>
  );
}
