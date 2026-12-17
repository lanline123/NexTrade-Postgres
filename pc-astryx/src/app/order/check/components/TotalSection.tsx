'use client';

// 订单详情金额区：全部数字来自后端 total（index/update/updateCoupon 重算回显），前端不自行算钱。
// 行口径对齐 pc-semi 右栏 money_info：商品总价/附加费用/余额/礼品卡/积分减免/共优惠/
// 商品总额/优惠券/其他优惠/运费（店铺明细）/税费/合计/预计获得积分/仍需支付。
import { money } from '@/lib/api';

interface Props {
  total: Record<string, any>;
  flowType: number;
  useBalance: number;
  needShipping: boolean;
  updating: boolean;
}

function Row({ label, value, red }: { label: string; value: string; red?: boolean }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 0', fontSize: 14 }}>
      <span style={{ color: '#666' }}>{label}</span>
      <span style={red ? { color: '#e1251b' } : undefined}>{value}</span>
    </div>
  );
}

export default function TotalSection({ total, flowType, useBalance, needShipping, updating }: Props) {
  const n = (k: string) => Number(total?.[k] || 0);
  // 预售定金（actualPayDepositAmount）口径不在本线范围，应付取 unpaidAmount（见报告未接通项）
  const payAmount = Number(total?.unpaidAmount ?? total?.paidAmount ?? 0);
  const storeFees = (total?.storeShippingFee && typeof total.storeShippingFee === 'object')
    ? Object.entries(total.storeShippingFee as Record<string, unknown>)
    : [];

  return (
    <section className="pc2-section">
      <h2>订单详情{updating && <span style={{ fontSize: 13, color: '#999', fontWeight: 400 }}>（金额重算中…）</span>}</h2>
      <Row label="商品总价：" value={`¥${money(total?.productAmount)}`} />
      {n('serviceFee') > 0 && <Row label="附加费用：" value={`¥${money(total.serviceFee)}`} />}
      {n('balance') > 0 && useBalance > 0 && <Row label="使用余额：" value={`-¥${money(total.balance)}`} red />}
      {n('giftCardAmount') > 0 && <Row label="使用礼品卡：" value={`-¥${money(total.giftCardAmount)}`} red />}
      {n('pointsAmount') > 0 && flowType !== 3 && <Row label="积分减免：" value={`-¥${money(total.pointsAmount)}`} red />}
      {n('discounts') > 0 && <Row label="共优惠" value={`-¥${money(total.discounts)}`} red />}
      {n('discountCouponAmount') > 0 && <Row label="优惠券" value={`-¥${money(total.discountCouponAmount)}`} red />}
      {n('discountDiscountAmount') > 0 && <Row label="其他优惠" value={`-¥${money(total.discountDiscountAmount)}`} red />}
      {needShipping && (
        <Row label="快递（运费）："
          value={n('shippingFee') > 0 ? `¥${money(total.shippingFee)}` : updating ? '-' : '包邮'} />
      )}
      {needShipping && storeFees.length > 0 && (
        <div style={{ color: '#999', fontSize: 12, padding: '2px 0 6px' }}>
          运费明细：
          {storeFees.map(([shopId, fee]) => (
            <span key={shopId} style={{ marginRight: 12 }}>
              {Number(shopId) === 0 ? '自营' : `店铺 ${shopId}`} ¥{money(fee)}
              {Number(fee) > 0 ? '' : '（包邮）'}
            </span>
          ))}
        </div>
      )}
      {n('taxRate') > 0 && <Row label="税费：" value={`¥${money(total.taxRateAmount)}`} />}
      {n('discountAfter') > 0 && <Row label="合计" value={`¥${money(total.discountAfter)}`} />}
      {n('orderSendPoint') > 0 && (
        <div style={{ color: '#999', fontSize: 13, paddingTop: 6 }}>
          *该订单完成后，您将预计获得 {n('orderSendPoint')} 积分
        </div>
      )}
      <div style={{
        display: 'flex', justifyContent: 'space-between', alignItems: 'baseline',
        borderTop: '1px solid #f0f0f0', marginTop: 12, paddingTop: 14,
      }}>
        <span style={{ fontSize: 15 }}>
          仍需支付：
          {flowType === 3 && total?.exchangePoints !== undefined && (
            <span style={{ color: '#e1251b', marginLeft: 8 }}>{total.exchangePoints} 积分 +</span>
          )}
        </span>
        <span className="pc2-price" style={{ fontSize: 26, marginTop: 0 }}>
          ¥{money(payAmount)}
        </span>
      </div>
    </section>
  );
}
