'use client';

/**
 * PC 收银台（路由 /order/pay?id=<orderId>）：逻辑口径移植 pc-semi
 * src/components/PayClient.tsx，视觉沿用 pc2- 样式。
 * - 支付方式按 paymentList 白名单过滤（源码 PAYMENT_ICON_MAP 渠道集），
 *   stripe/antom/xendit 仅跨境站展示，applepay 仅支持 Apple Pay 的 Safari 展示；
 *   默认选中微信（列表含微信恒选微信，否则第一个）
 * - 去付款：applepay 内联 ApplePaySession；stripe/antom/xendit 创建会话后按
 *   payInfo.url/html 重定向；其余渠道新开 /order/{channel} 渠道页
 *   （wechat/alipay/paypal/yabanpay/yunpay/huifu/lakala/yeepay/epay/codepay/alipayf2f）
 * - 线下支付（payTypeId>=3 且非 premium）：offlinePaymentList 说明 Tab + 付款确认
 *   （转账时间/付款人/流水号/凭证 ≤5 张单张 ≤2MB，上传 user/user/uploadImg，
 *   提交 user/order/offlinePaymentClaim/submit，修改前读 .../detail）
 * - 预售定金：type=saleMode 或 presaleInfo（saleMode=2 且 presaleStatus≠1）走
 *   order/pay/createDepositPayment，并透传渠道页 type=saleMode
 * - 收银台页本身不轮询（轮询在渠道页）；Apple Pay 授权后兜底轮询 5×2s
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { apiGet, apiPost, getToken, money } from '@/lib/api';

type PaymentMethod = string | { type?: string; name?: string; typeName?: string };

interface PayOrder {
  orderId?: number;
  orderSn?: string;
  shopName?: string;
  unpaidAmount?: number | string;
  orderAmount?: number | string;
  payTypeId?: number;
  offlinePaymentClaimStatus?: number;
  grouponPromotionRecordId?: number;
  presaleInfo?: { saleMode?: number; presaleStatus?: number };
}

interface PayInfo {
  order?: PayOrder;
  paymentList?: PaymentMethod[];
  offlinePaymentList?: Record<string, string>;
}

interface OfflineClaim {
  claimId?: number;
  transferTime?: number;
  payerName?: string;
  bankSerialNo?: string;
  voucherUrls?: string[];
  status?: number;
}

const REDIRECT_PAY_TYPES = ['stripe', 'antom', 'xendit'];
/** 跨境版 PC 恒为海外站（同 pc-semi），可用环境变量覆盖调试。 */
const IS_OVERSEAS = process.env.NEXT_PUBLIC_PC_OVERSEAS !== '0';

const KNOWN_CHANNEL_TYPES = new Set([
  'wechat', 'alipay', 'paypal', 'yabanpaywechat', 'yabanpayalipay',
  'yunpaywechat', 'yunpayalipay', 'yunpayyunshanfu', 'stripe', 'antom', 'xendit',
  'huifuwechat', 'huifualipay', 'lakalawechat', 'lakalaalipay',
  'yeepaywechat', 'yeepayalipay', 'epayalipay', 'epaywechat', 'epayqq',
  'codepayalipay', 'codepaywechat', 'codepayqq', 'alipayf2f', 'applepay',
]);

const CHANNEL_LABELS: Record<string, string> = {
  wechat: '微信支付', alipay: '支付宝', paypal: 'PayPal', stripe: 'Stripe',
  xendit: 'Xendit', antom: 'Antom', yunpay: '云闪付', yeepay: '易宝支付',
  lakala: '拉卡拉', huifu: '汇付天下', yabanpay: 'YabandPay', epay: '易支付',
  codepay: '码支付', alipayf2f: '支付宝（F2F)', applepay: 'Apple Pay',
};

const OFFLINE_TABS: Array<{ key: string; label: string }> = [
  { key: 'thirdPartyPaymentTransfer', label: '第三方支付转账' },
  { key: 'offlinePayBank', label: '银行汇款' },
  { key: 'offlinePayCompany', label: '企业汇款' },
  { key: 'otherPaymentRemittance', label: '其他汇款方式' },
];

const OFFLINE_IMAGE_TYPES = /^image\/(png|jpe?g|gif|webp|tiff)$/i;
const OFFLINE_MAX_FILES = 5;
const OFFLINE_MAX_SIZE = 2 * 1024 * 1024;

function canUseApplePay(): boolean {
  try {
    const AP = typeof window !== 'undefined' ? (window as any).ApplePaySession : null;
    return !!AP && typeof AP.canMakePayments === 'function' && AP.canMakePayments();
  } catch {
    return false;
  }
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function formatTransferTime(timestamp?: number | string): string {
  if (!timestamp) return '';
  const date = new Date(Number(timestamp) * 1000);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function parseTransferTime(value?: string): number {
  if (!value) return 0;
  const time = new Date(`${value.replace(/-/g, '/')}:00`).getTime();
  return Number.isNaN(time) ? 0 : Math.floor(time / 1000);
}

function localNowForInput(): string {
  const now = new Date();
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

function channelLabel(type: string): string {
  const lower = type.toLowerCase();
  if (lower === 'alipayf2f') return CHANNEL_LABELS.alipayf2f;
  if (lower.includes('qq')) return 'QQ钱包';
  if (lower.includes('wechat')) return CHANNEL_LABELS.wechat;
  if (lower.includes('alipay')) return CHANNEL_LABELS.alipay;
  if (lower.includes('yunshanfu')) return '云闪付';
  if (CHANNEL_LABELS[lower]) return CHANNEL_LABELS[lower];
  const brand = lower.replace(/(wechat|alipay)$/, '');
  return CHANNEL_LABELS[brand] || brand || type;
}

/** 渠道页链接（同 pc-semi buildPayLink；白名单渠道均有渠道页或走重定向）。 */
function buildPayLink(payType: string, orderId: number, saleMode: boolean): string | null {
  const typeParam = `&type=${saleMode ? 'saleMode' : ''}`;
  switch (payType.toLowerCase()) {
    case 'wechat': return `/order/wechat?id=${orderId}${typeParam}`;
    case 'alipay': return `/order/alipay?id=${orderId}${typeParam}`;
    case 'paypal': return `/order/paypal?id=${orderId}${typeParam}`;
    case 'yabanpaywechat': return `/order/yabanpay?type=wechat&id=${orderId}${saleMode ? '&saleMode=1' : ''}`;
    case 'yabanpayalipay': return `/order/yabanpay?type=alipay&id=${orderId}${saleMode ? '&saleMode=1' : ''}`;
    case 'yunpaywechat': return `/order/yunpay?type=wechat&id=${orderId}${saleMode ? '&saleMode=1' : ''}`;
    case 'yunpayalipay': return `/order/yunpay?type=alipay&id=${orderId}${saleMode ? '&saleMode=1' : ''}`;
    case 'yunpayyunshanfu': return `/order/yunpay?type=yunshanfu&id=${orderId}${saleMode ? '&saleMode=1' : ''}`;
    case 'huifuwechat':
    case 'huifualipay': return `/order/huifu?payCode=${payType}&id=${orderId}${typeParam}`;
    case 'lakalawechat':
    case 'lakalaalipay': return `/order/lakala?payCode=${payType}&id=${orderId}${typeParam}`;
    case 'yeepaywechat':
    case 'yeepayalipay': return `/order/yeepay?payCode=${payType}&id=${orderId}${typeParam}`;
    case 'epayalipay':
    case 'epaywechat':
    case 'epayqq': return `/order/epay?payCode=${payType}&id=${orderId}${typeParam}`;
    case 'codepayalipay':
    case 'codepaywechat':
    case 'codepayqq': return `/order/codepay?payCode=${payType}&id=${orderId}${typeParam}`;
    case 'alipayf2f': return `/order/alipayf2f?payCode=${payType}&id=${orderId}${typeParam}`;
    default: return null;
  }
}

function normalizePaymentMethods(
  list: PaymentMethod[] | undefined,
  applePayAvailable: boolean,
): Array<{ type: string; label: string }> {
  return (list || [])
    .map((item) => {
      if (typeof item === 'string') return { type: item, label: channelLabel(item) };
      const type = String(item?.type || '');
      return { type, label: item?.name || item?.typeName || channelLabel(type) };
    })
    .filter((item) => {
      if (!item.type) return false;
      const lower = item.type.toLowerCase();
      if (!KNOWN_CHANNEL_TYPES.has(lower)) return false;
      if (REDIRECT_PAY_TYPES.includes(lower) && !IS_OVERSEAS) return false;
      if (lower === 'applepay') return applePayAvailable;
      return true;
    });
}

export default function PayPage() {
  const [info, setInfo] = useState<PayInfo | null>(null);
  const [payType, setPayType] = useState('');
  const [loading, setLoading] = useState(true);
  const [paying, setPaying] = useState(false);
  const [applePaying, setApplePaying] = useState(false);
  const [appleSupported, setAppleSupported] = useState(false);
  const [saleMode, setSaleMode] = useState(false);
  const [isPremiumOrder, setIsPremiumOrder] = useState(false);
  const [err, setErr] = useState('');
  const [notice, setNotice] = useState('');
  const [offlineTab, setOfflineTab] = useState('');
  const [claimOpen, setClaimOpen] = useState(false);
  const [claimSubmitting, setClaimSubmitting] = useState(false);
  const [claimUploading, setClaimUploading] = useState(false);
  const [claimTransferTime, setClaimTransferTime] = useState('');
  const [claimPayerName, setClaimPayerName] = useState('');
  const [claimBankSerialNo, setClaimBankSerialNo] = useState('');
  const [claimVouchers, setClaimVouchers] = useState<string[]>([]);
  const orderIdRef = useRef(0);
  const vouchersRef = useRef<string[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { vouchersRef.current = claimVouchers; }, [claimVouchers]);

  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    const orderId = Number(query.get('id') || 0);
    orderIdRef.current = orderId;
    setAppleSupported(canUseApplePay());
    setSaleMode(query.get('type') === 'saleMode');
    setIsPremiumOrder(query.get('orderType') === 'premiumMember' || query.get('premium') === '1');
    if (!getToken()) {
      const redirect = `${window.location.pathname}${window.location.search}`;
      window.location.replace(`/login?redirect=${encodeURIComponent(redirect)}`);
      return;
    }
    if (!orderId) {
      setLoading(false);
      setErr('缺少订单 ID');
      return;
    }
    apiGet<PayInfo>('order/pay/index', { id: orderId })
      .then((result) => {
        setInfo(result);
        const order = result.order || {};
        if (order.grouponPromotionRecordId) {
          window.location.replace(`/member/group/info?id=${order.grouponPromotionRecordId}`);
          return;
        }
        if (Number(order.presaleInfo?.saleMode) === 2 && Number(order.presaleInfo?.presaleStatus) !== 1) {
          setSaleMode(true);
        }
        const methods = normalizePaymentMethods(result.paymentList, canUseApplePay());
        const wechatMethod = methods.find((method) => method.type.toLowerCase() === 'wechat');
        setPayType(wechatMethod?.type || methods[0]?.type || '');
        const offlineKeys = result.offlinePaymentList || {};
        const firstTab = OFFLINE_TABS.find((tab) => typeof offlineKeys[tab.key] === 'string' && offlineKeys[tab.key]);
        setOfflineTab(firstTab?.key || '');
      })
      .catch((error) => {
        setErr(error instanceof Error ? error.message : '订单支付信息加载失败');
      })
      .finally(() => setLoading(false));
  }, []);

  const createPay = useCallback(
    (type: string) =>
      (saleMode
        ? apiGet<Record<string, any>>('order/pay/createDepositPayment', { id: orderIdRef.current, type })
        : apiGet<Record<string, any>>('order/pay/create', { id: orderIdRef.current, type, code: 'pc' })) as Promise<Record<string, any>>,
    [saleMode],
  );

  const pollApplePaid = useCallback(
    (maxAttempts = 5) =>
      new Promise<boolean>((resolve) => {
        let count = 0;
        let finished = false;
        const timer = setInterval(async () => {
          if (finished) return;
          count += 1;
          try {
            const status = await apiGet<number>('order/pay/checkStatus', { id: orderIdRef.current });
            if (Number(status) === 1) {
              finished = true;
              clearInterval(timer);
              resolve(true);
              return;
            }
          } catch {
            /* ignore */
          }
          if (count >= maxAttempts && !finished) {
            finished = true;
            clearInterval(timer);
            resolve(false);
          }
        }, 2000);
      }),
    [],
  );

  /** Apple Pay 内联支付（同 pc-semi launchApplePay）。 */
  const launchApplePay = useCallback(() => {
    if (applePaying) return;
    if (!canUseApplePay()) {
      setErr('当前环境不支持 Apple Pay（仅 Safari / Apple 设备可用）');
      return;
    }
    const order = info?.order || {};
    const AP = (window as any).ApplePaySession;
    const request = {
      countryCode: 'CN',
      currencyCode: 'CNY',
      supportedNetworks: ['visa', 'masterCard', 'chinaUnionPay'],
      merchantCapabilities: ['supports3DS'],
      total: { label: order.shopName || order.orderSn || 'Apple Pay', amount: String(order.unpaidAmount ?? 0) },
    };
    let session: any;
    try {
      session = new AP(3, request);
    } catch {
      setErr('Apple Pay 拉起失败');
      return;
    }
    setApplePaying(true);
    let paySn = '';
    session.onvalidatemerchant = async (event: any) => {
      try {
        const created = await createPay('applepay');
        paySn = created?.payInfo?.applePay?.paySn;
        if (!paySn) throw new Error('Apple Pay 支付流水创建失败');
        const result = await apiPost<any>('order/pay/applepay/validateMerchant', { paySn, id: orderIdRef.current, validationURL: event.validationURL });
        session.completeMerchantValidation(result?.merchantSession ?? result);
      } catch (error) {
        session.abort();
        setApplePaying(false);
        setErr(error instanceof Error ? error.message : 'Apple Pay 商户验证失败');
      }
    };
    session.onpaymentauthorized = async (event: any) => {
      try {
        const confirmation = await apiPost<any>('order/pay/applepay/confirm', { paySn, id: orderIdRef.current, token: JSON.stringify(event.payment?.token ?? event.payment) });
        if (confirmation?.status !== 'success') throw new Error(confirmation?.message || '请在订单中确认支付结果');
        session.completePayment(AP.STATUS_SUCCESS);
        const paid = await pollApplePaid();
        setApplePaying(false);
        if (paid) window.location.href = '/member/order';
        else setNotice('支付处理中，请稍后在订单中查看支付结果');
      } catch (error) {
        session.completePayment(AP.STATUS_FAILURE);
        setApplePaying(false);
        setErr(error instanceof Error ? error.message : 'Apple Pay 支付失败');
      }
    };
    session.oncancel = () => setApplePaying(false);
    try {
      session.begin();
    } catch {
      setApplePaying(false);
      setErr('Apple Pay 拉起失败');
    }
  }, [applePaying, createPay, info, pollApplePaid]);

  /** 重定向类支付（stripe / antom / xendit）：url 跳转，html 表单提交兜底。 */
  const handleRedirectPay = useCallback(async (payTypeValue: string) => {
    if (paying) return;
    setPaying(true);
    setErr('');
    try {
      const result = await createPay(payTypeValue);
      const payInfo = (result?.payInfo || {}) as Record<string, any>;
      if (typeof payInfo.url === 'string' && payInfo.url) {
        window.location.href = payInfo.url;
        return;
      }
      if (typeof payInfo.html === 'string' && payInfo.html) {
        const container = document.createElement('div');
        document.body.appendChild(container);
        container.innerHTML = payInfo.html;
        container.querySelector('form')?.submit();
        return;
      }
      setErr('支付信息获取失败，请重试');
    } catch (error) {
      setErr(error instanceof Error ? error.message : '该订单金额未满足该支付方式的最低金额要求,请选择其他支付');
    } finally {
      setPaying(false);
    }
  }, [createPay, paying]);

  const pay = () => {
    if (!payType) return setErr('请选择支付方式');
    setErr('');
    const lower = payType.toLowerCase();
    if (lower === 'applepay') return launchApplePay();
    const link = buildPayLink(payType, orderIdRef.current, saleMode);
    if (link) {
      window.open(link, '_blank');
      return;
    }
    if (REDIRECT_PAY_TYPES.includes(lower)) void handleRedirectPay(payType);
  };

  // ---- 线下支付认款 ----
  const loadOfflineClaimDetail = useCallback(async (): Promise<OfflineClaim | null> => {
    try {
      const claim = await apiGet<OfflineClaim | null>('user/order/offlinePaymentClaim/detail', { orderId: orderIdRef.current });
      if (claim && typeof claim === 'object') return claim;
    } catch {
      /* 未提交认款 */
    }
    return null;
  }, []);

  const openOfflineClaim = async () => {
    const status = Number(info?.order?.offlinePaymentClaimStatus);
    if (status === 0) {
      setNotice('您已提交汇款凭证，等待财务人员核对流水，我们尽快完成审核。');
      return;
    }
    setClaimTransferTime('');
    setClaimPayerName('');
    setClaimBankSerialNo('');
    setClaimVouchers([]);
    if (status === 2) {
      const claim = await loadOfflineClaimDetail();
      if (claim) {
        setClaimTransferTime(formatTransferTime(claim.transferTime));
        setClaimPayerName(claim.payerName || '');
        setClaimBankSerialNo(claim.bankSerialNo || '');
        setClaimVouchers(Array.isArray(claim.voucherUrls) ? claim.voucherUrls : []);
      }
    }
    setClaimOpen(true);
  };

  const uploadVoucher = async (file: File) => {
    if (!OFFLINE_IMAGE_TYPES.test(file.type)) return setErr('不支持上传此文件格式');
    if (file.size > OFFLINE_MAX_SIZE) return setErr('只能上传2M以内的图片');
    if (vouchersRef.current.length >= OFFLINE_MAX_FILES) return setErr('最多上传5张');
    setClaimUploading(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const token = getToken();
      const response = await fetch('/api/user/user/uploadImg', {
        method: 'POST',
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        body: form,
      });
      const json: any = await response.json().catch(() => ({}));
      const picUrl = json?.data?.picUrl || json?.data?.url;
      if (!response.ok || (json.code !== undefined && json.code !== 0) || !picUrl) {
        throw new Error(json?.msg || json?.message || '图片上传失败');
      }
      setClaimVouchers((list) => {
        const next = list.length >= OFFLINE_MAX_FILES ? list : [...list, String(picUrl)];
        vouchersRef.current = next;
        return next;
      });
    } catch (error) {
      setErr(error instanceof Error ? error.message : '图片上传失败');
    } finally {
      setClaimUploading(false);
    }
  };

  const submitOfflineClaim = async () => {
    if (!parseTransferTime(claimTransferTime)) return setErr('请选择转账时间');
    if (!claimPayerName.trim()) return setErr('请输入付款人姓名');
    if (!claimVouchers.length) return setErr('付款凭证必传');
    setClaimSubmitting(true);
    setErr('');
    try {
      await apiPost('user/order/offlinePaymentClaim/submit', {
        orderId: Number(info?.order?.orderId || orderIdRef.current),
        transferTime: parseTransferTime(claimTransferTime),
        payerName: claimPayerName.trim(),
        bankSerialNo: claimBankSerialNo.trim(),
        voucherUrls: claimVouchers,
      });
      setNotice('提交成功，等待财务审核');
      setClaimOpen(false);
      window.location.href = '/member/order';
    } catch (error) {
      setErr(error instanceof Error ? error.message : '提交失败');
    } finally {
      setClaimSubmitting(false);
    }
  };

  if (loading) return <div className="pc2-empty">订单支付信息加载中...</div>;

  const order = info?.order || {};
  const payTypeId = Number(order.payTypeId || 0);
  const offlineMode = payTypeId >= 3 && !isPremiumOrder;
  const offlineEntries = OFFLINE_TABS.filter((tab) => typeof (info?.offlinePaymentList || {})[tab.key] === 'string');
  const activeOffline = offlineEntries.find((tab) => tab.key === offlineTab) || offlineEntries[0];
  const methods = normalizePaymentMethods(info?.paymentList, appleSupported);
  const claimStatus = Number(order.offlinePaymentClaimStatus);
  const claimButtonText = claimStatus === 2 ? '修改申请' : claimStatus === 0 ? '认款详情' : '付款完成';

  return (
    <section className="pc2-section">
      <h2>收银台{saleMode ? '（预售定金）' : ''}</h2>
      <div style={{ marginBottom: 16 }}>
        订单 {order.orderSn || orderIdRef.current} · 应付{' '}
        <span className="pc2-price">¥{money(order.unpaidAmount ?? order.orderAmount)}</span>
      </div>
      {notice && <div style={{ color: '#1a9e54', marginBottom: 12, fontSize: 14 }}>{notice}</div>}
      {err && <div role="alert" style={{ color: '#e1251b', marginBottom: 12, fontSize: 14 }}>{err}</div>}

      {!offlineMode && (
        <>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 20 }}>
            {methods.map((method) => (
              <button key={method.type} type="button" onClick={() => setPayType(method.type)}
                style={{
                  padding: '12px 24px', borderRadius: 10, cursor: 'pointer', background: '#fff', fontSize: 15,
                  border: payType === method.type ? '2px solid var(--pc2-brand)' : '1px solid #ddd',
                }}>
                {method.type.toLowerCase() === 'alipayf2f' && <img src="/payment_method_alipayf2f.png" alt="" width={28} height={28} style={{ verticalAlign: 'middle', marginRight: 8 }} />}
                {method.label}
              </button>
            ))}
            {methods.length === 0 && <div style={{ color: '#98a2b3', fontSize: 14 }}>暂无可用支付方式</div>}
          </div>
          <button type="button" className="pc2-btn" disabled={!payType || paying || applePaying} onClick={pay}>
            {paying || applePaying ? '处理中…' : saleMode ? '支付定金' : '立即支付'}
          </button>
        </>
      )}

      {offlineMode && (
        <div>
          <div className="pc2-tabs">
            {offlineEntries.map((tab) => (
              <a key={tab.key} href="#" className={activeOffline?.key === tab.key ? 'on' : ''}
                onClick={(event) => { event.preventDefault(); setOfflineTab(tab.key); }}>
                {tab.label}
              </a>
            ))}
          </div>
          {activeOffline ? (
            <div style={{ whiteSpace: 'pre-wrap', fontSize: 14, color: '#344054', marginBottom: 16 }}
              dangerouslySetInnerHTML={{ __html: String((info?.offlinePaymentList || {})[activeOffline.key] || '') }} />
          ) : null}
          <button type="button" className="pc2-btn" onClick={() => void openOfflineClaim()}>
            {claimButtonText}
          </button>

          {claimOpen && (
            <div style={{ marginTop: 20, display: 'flex', flexDirection: 'column', gap: 12, maxWidth: 520 }}>
              <label style={{ fontSize: 14 }}>
                转账时间
                <input className="pc2-input" type="datetime-local" max={localNowForInput()}
                  value={claimTransferTime.replace(' ', 'T')}
                  onChange={(event) => setClaimTransferTime(event.target.value.replace('T', ' '))} />
              </label>
              <input className="pc2-input" placeholder="付款人姓名" aria-label="付款人姓名"
                value={claimPayerName} onChange={(event) => setClaimPayerName(event.target.value)} />
              <input className="pc2-input" placeholder="银行流水号（选填）" aria-label="银行流水号"
                value={claimBankSerialNo} onChange={(event) => setClaimBankSerialNo(event.target.value)} />
              <div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
                  {claimVouchers.map((url, index) => (
                    <span key={`${url}-${index}`} style={{ position: 'relative', display: 'inline-block' }}>
                      <img src={url} alt="付款凭证" style={{ width: 72, height: 72, objectFit: 'cover', borderRadius: 8 }} />
                      <button type="button" aria-label="删除凭证"
                        onClick={() => setClaimVouchers((list) => list.filter((_, i) => i !== index))}
                        style={{
                          position: 'absolute', top: -6, right: -6, width: 20, height: 20, borderRadius: 10,
                          border: 0, background: '#e1251b', color: '#fff', cursor: 'pointer', lineHeight: '20px',
                        }}>
                        ×
                      </button>
                    </span>
                  ))}
                </div>
                <input ref={fileInputRef} type="file" accept="image/png,image/jpeg,image/gif,image/webp,image/tiff"
                  style={{ display: 'none' }}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) void uploadVoucher(file);
                    event.target.value = '';
                  }} />
                <button type="button" className="pc2-btn pc2-btn-ghost" disabled={claimUploading}
                  onClick={() => fileInputRef.current?.click()}>
                  {claimUploading ? '上传中…' : `上传付款凭证（${claimVouchers.length}/${OFFLINE_MAX_FILES}）`}
                </button>
              </div>
              <div style={{ display: 'flex', gap: 12 }}>
                <button type="button" className="pc2-btn" disabled={claimSubmitting}
                  onClick={() => void submitOfflineClaim()}>
                  {claimSubmitting ? '提交中…' : '提交认款'}
                </button>
                <button type="button" className="pc2-btn pc2-btn-ghost" onClick={() => setClaimOpen(false)}>
                  取消
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
