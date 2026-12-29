// 购物车可跨页面恢复。密码只留在表单，付款授权仅保留在当前标签页。
const cartKey = 'nt.pc.guest.cart';
const grantKey = 'nt.pc.guest.grant';
export const hasGuestCart = () => typeof window !== 'undefined' && !!localStorage.getItem(cartKey);
export const guestGrant = () => typeof window !== 'undefined' ? sessionStorage.getItem(grantKey) || undefined : undefined;

export async function guestEnabled() {
  try {
    const r = await fetch('/api/guest/enabled', { cache: 'no-store' });
    return (await r.json()).data === true;
  } catch { return false; }
}

let opening: Promise<string> | undefined;
async function cartSession() {
  const saved = localStorage.getItem(cartKey);
  if (saved) return saved;
  if (!opening) {
    opening = fetch('/api/guest/session', { method: 'POST' }).then(r => r.json()).then(result => {
      if (!result.data || result.code !== 0) throw new Error(result.msg || result.message || '请先登录');
      localStorage.setItem(cartKey, result.data);
      return String(result.data);
    }).finally(() => { opening = undefined; });
  }
  return opening;
}

export async function shopFetch(url: string, options: RequestInit = {}, retry = true): Promise<Response> {
  if (typeof window === 'undefined' || localStorage.getItem('accessToken')) return fetch(url, options);
  const path = url.split('?')[0];
  const cart = /^\/api\/(cart\/cart|order\/check|user\/address)\//.test(path);
  const pay = /^\/api\/(order\/pay\/(index|getPayLog|checkStatus|create|createDepositPayment)|user\/order\/detail|user\/order\/offlinePaymentClaim\/(detail|submit))$/.test(path);
  if (!cart && !pay) return fetch(url, options);
  if (path === '/api/cart/cart/list' && !hasGuestCart()) {
    if (!await guestEnabled()) throw new Error('请先登录');
    return Response.json({ code: 0, data: { cartList: [], total: {} } });
  }
  const token = cart ? await cartSession() : guestGrant();
  if (!token) throw new Error('请先查询游客订单');
  const headers = new Headers(options.headers);
  headers.set('Authorization', 'Guest ' + token);
  const response = await fetch(url.replace('/api/', '/api/guest/'), { ...options, headers, cache: 'no-store' });
  if (cart) {
    const result = await response.clone().json().catch(() => null);
    if (result?.code === 4101) {
      localStorage.removeItem(cartKey);
      if (retry && (path.endsWith('/list') || path.endsWith('/addToCart'))) return shopFetch(url, options, false);
    }
    if (result?.data?.guestGrant) sessionStorage.setItem(grantKey, result.data.guestGrant);
  }
  return response;
}

export interface GuestCredentials { contact: string; password: string }
export interface DigitalAccess {
  mode: 'sealed' | 'opened' | 'gift';
  paid: boolean;
  ready: boolean;
  giftStatus?: number;
}
export interface GuestOrder {
  digitalAccess?: DigitalAccess;
  orderId: number; rootId: number; orderSn: string; orderStatusName: string; payStatusName: string;
  totalAmount: string; addTime: string; trackingNo: string; logisticsName: string; toPay: boolean;
  items: Array<{ productName: string; quantity: number; virtualSample?: string; deliveryFiles?: {fileName: string; url?: string}[]; upstream?: {contents: string[]; resultText: string; fulfillUrl: string}; eCard?: Array<{linkUrl?: string; cardNumber?: string; cardPassword?: string; cardPwd?: string}> }>;
}
export async function guestAction(path: 'orders' | 'claim' | 'password', body: object) {
  if (path === 'orders' && !('before' in body && body.before)) sessionStorage.removeItem(grantKey);
  const token = localStorage.getItem('accessToken');
  const response = await fetch('/api/guest/' + path, {
    method: 'POST', cache: 'no-store', body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
  });
  const result = await response.json();
  if (result.code !== 0) throw new Error(result.msg || result.message || '操作失败，请重试');
  if (result.data?.guestGrant) sessionStorage.setItem(grantKey, result.data.guestGrant);
  else sessionStorage.removeItem(grantKey);
  return result.data;
}
