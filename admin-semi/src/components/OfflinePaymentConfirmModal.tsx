/**
* 确认收款弹窗：订单列表/详情与财务审核页共用。
*
* - 买家已申报（待审核认款单）：展示申报信息，走 audit 通过/驳回；
* - 买家未申报 / 已驳回：走 registerPreview 预览本期应收后登记入账
* （金额固定本期应收不可改，收款方式/转账时间必填，付款人/账号/
* 流水号/凭证/备注选填，凭证最多 3 张经私有通道直传不进素材中心）。
*
* 入口显隐由后端 availableActions.confirmOfflinePayment 下发，本组件
* 只按传入的 claimId/claimStatus 分流；作用域与状态门由后端强制。
*/
import { useEffect, useState, type ReactNode} from 'react';
import {
Button,
DatePicker,
Image,
Input,
Modal,
Radio,
RadioGroup,
Select,
Space,
Spin,
TextArea,
Toast,
Typography,
} from '@douyinfe/semi-ui';
import { apiGet, apiPost, certFileSrc} from '../api';
import { formatMoney} from '../framework/valueFormat';
import { useI18n} from '../i18n';
import CertImageUpload from './CertImageUpload';

const { Text} = Typography;

interface ClaimInfo {
claimId?: number;
orderSn?: string;
claimedAmount?: number | string;
payStageName?: string;
transferTime?: string | number;
payerName?: string;
payerAccount?: string;
bankSerialNo?: string;
voucherUrls?: string[];
statusName?: string;
sourceName?: string;
payMethodName?: string;
rejectReason?: string | null;
}

interface RegisterPreview {
orderId: number;
orderSn?: string;
payStageName?: string;
dueAmount?: number | string;
pendingClaimId?: number;
}

const PAY_METHOD_OPTIONS = [
{ value: 'bank_transfer', label: '银行转账'},
{ value: 'alipay', label: '支付宝'},
{ value: 'wechat', label: '微信'},
{ value: 'cash', label: '现金'},
{ value: 'other', label: '其他'},
];

const formatTimeValue = (value: unknown) => {
const n = Number(value);
if (!Number.isFinite(n) || n <= 0) return value? String(value): '--';
const d = new Date(n < 1e12? n * 1000: n);
const pad = (v: number) => String(v).padStart(2, '0');
return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
};

function Field({ label, required, children}: { label: string; required?: boolean; children: ReactNode}) {
return (
<div style={{ display: 'flex'}}>
<span style={{ width: 110, textAlign: 'right', paddingRight: 12, paddingTop: 6, flexShrink: 0}}>
{required? <span style={{ color: 'var(--semi-color-danger)'}}>* </span>: null}
{label}
</span>
<div style={{ flex: 1, minWidth: 0}}>{children}</div>
</div>
);
}

export default function OfflinePaymentConfirmModal({
orderId,
claimId,
claimStatus,
onClose,
onSaved,
}: {
orderId: number;
/** 最新认款单 ID（无认款单传 0/undefined，走登记） */
claimId?: number;
/** 最新认款单状态：0 待审核走审核，其余走登记 */
claimStatus?: number | null;
onClose: () => void;
onSaved: () => void;
}) {
const { t} = useI18n();
const auditMode = Boolean(claimId) && Number(claimStatus) === 0;
const [loading, setLoading] = useState(true);
const [submitting, setSubmitting] = useState(false);
const [claim, setClaim] = useState<ClaimInfo | null>(null);
const [preview, setPreview] = useState<RegisterPreview | null>(null);
const [loadError, setLoadError] = useState('');
// 审核态
const [result, setResult] = useState<1 | 2>(1);
const [rejectReason, setRejectReason] = useState('');
// 登记态
const [payMethod, setPayMethod] = useState('bank_transfer');
const [transferTime, setTransferTime] = useState<Date | null>(new Date());
const [payerName, setPayerName] = useState('');
const [payerAccount, setPayerAccount] = useState('');
const [bankSerialNo, setBankSerialNo] = useState('');
const [voucherUrls, setVoucherUrls] = useState<string[]>([]);
const [remark, setRemark] = useState('');

useEffect(() => {
let alive = true;
setLoading(true);
const request = auditMode
? apiGet<ClaimInfo>('/order/offlinePaymentClaim/detail', { claimId}).then((data) => {
if (alive) setClaim(data || null);
})
: apiGet<RegisterPreview>('/order/offlinePaymentClaim/registerPreview', { orderId}).then(
(data) => {
if (alive) setPreview(data || null);
},
);
request
.catch((error: any) => {
if (alive) setLoadError(error?.message || t('获取收款信息失败'));
})
.finally(() => {
if (alive) setLoading(false);
});
return () => {
alive = false;
};
// eslint-disable-next-line react-hooks/exhaustive-deps
}, [orderId, claimId, auditMode]);

const submit = async () => {
setSubmitting(true);
try {
if (auditMode) {
const pass = result === 1;
if (!pass &&!rejectReason.trim()) {
Toast.error({ content: t('请填写驳回原因')});
return;
}
await apiPost('/order/offlinePaymentClaim/audit', {
claimId,
pass,
...(pass
? { auditRemark: remark.trim() || undefined}
: { rejectReason: rejectReason.trim()}),
});
Toast.success({ content: pass? t('已确认收款'): t('已驳回')});
} else {
if (!transferTime) {
Toast.error({ content: t('请填写转账时间')});
return;
}
await apiPost('/order/offlinePaymentClaim/register', {
orderId,
amount: preview?.dueAmount,
payMethod,
transferTime: Math.floor(transferTime.getTime() / 1000),
payerName: payerName.trim() || undefined,
payerAccount: payerAccount.trim() || undefined,
bankSerialNo: bankSerialNo.trim() || undefined,
voucherUrls: voucherUrls.length? voucherUrls: undefined,
remark: remark.trim() || undefined,
});
Toast.success({ content: t('已登记并确认收款')});
}
onSaved();
} catch (error: any) {
Toast.error({ content: error?.message || t('操作失败')});
} finally {
setSubmitting(false);
}
};

const infoRows: Array<{ label: string; value: ReactNode}> = auditMode
? claim
? [
{ label: t('订单号'), value: claim.orderSn || '--'},
{ label: t('认款状态'), value: claim.statusName || t('待审核')},
{
label: t('付款金额'),
value: `${formatMoney(claim.claimedAmount)}${claim.payStageName? `（${t(claim.payStageName)}）`: ''}`,
},
{ label: t('转账时间'), value: formatTimeValue(claim.transferTime)},
{
label: t('付款人姓名/账号'),
value: `${claim.payerName || '--'}${claim.payerAccount? ` / ${claim.payerAccount}`: ''}`,
},
{ label: t('转账流水号'), value: claim.bankSerialNo || '--'},
{
label: t('付款凭证'),
value: (claim.voucherUrls || []).length? (
<Space spacing={8} wrap>
{(claim.voucherUrls || []).map((url) => (
<Image
key={url}
src={certFileSrc(url)}
width={72}
height={72}
style={{ objectFit: 'cover', borderRadius: 4}}
/>
))}
</Space>
): (
'--'
),
},
]
: []
: preview
? [
{ label: t('订单号'), value: preview.orderSn || '--'},
{
label: t('本期应收'),
value: `${formatMoney(preview.dueAmount)}${preview.payStageName? `（${t(preview.payStageName)}）`: ''}`,
},
]
: [];

return (
<Modal
title={t('确认收款')}
visible
width={620}
onCancel={onClose}
footer={
<Space>
<Button onClick={onClose}>{t('取消')}</Button>
<Button
theme="solid"
type="primary"
loading={submitting}
disabled={loading || Boolean(loadError)}
onClick={submit}
>
{auditMode? t('提交'): t('登记并确认收款')}
</Button>
</Space>
}
>
<Spin spinning={loading}>
{loadError? (
<Text type="danger">{loadError}</Text>
): (
<>
{infoRows.length? (
<div
style={{
background: 'var(--semi-color-fill-0)',
borderRadius: 6,
padding: 16,
marginBottom: 16,
display: 'flex',
flexDirection: 'column',
gap: 8,
}}
>
{infoRows.map((row) => (
<div key={row.label} style={{ display: 'flex'}}>
<span style={{ width: 130, flexShrink: 0, color: 'var(--semi-color-text-2)'}}>
{row.label}：
</span>
<span style={{ flex: 1, minWidth: 0, wordBreak: 'break-all'}}>{row.value}</span>
</div>
))}
</div>
): null}

{auditMode? (
<div style={{ display: 'flex', flexDirection: 'column', gap: 12}}>
<Field label={t('审核结果')} required>
<RadioGroup
value={result}
onChange={(event: any) => setResult(Number(event.target.value) === 2? 2: 1)}
>
<Radio value={1}>{t('通过')}</Radio>
<Radio value={2}>{t('驳回')}</Radio>
</RadioGroup>
</Field>
{result === 1? (
<Field label={t('备注')}>
<TextArea
rows={3}
maxCount={500}
placeholder={t('请输入备注（选填）')}
value={remark}
onChange={setRemark}
/>
</Field>
): (
<Field label={t('驳回原因')} required>
<TextArea
rows={3}
maxCount={500}
placeholder={t('请输入驳回原因')}
value={rejectReason}
onChange={setRejectReason}
/>
</Field>
)}
</div>
): (
<div style={{ display: 'flex', flexDirection: 'column', gap: 12}}>
<Field label={t('收款方式')} required>
<Select
value={payMethod}
onChange={(value: any) => setPayMethod(String(value))}
optionList={PAY_METHOD_OPTIONS.map((o) => ({...o, label: t(o.label)}))}
style={{ width: 220}}
/>
</Field>
<Field label={t('转账时间')} required>
<DatePicker
type="dateTime"
format="yyyy-MM-dd HH:mm:ss"
style={{ width: 240}}
value={transferTime || undefined}
onChange={(next: any) => setTransferTime(next? new Date(next): null)}
/>
</Field>
<Field label={t('付款人姓名')}>
<Input value={payerName} onChange={setPayerName} maxLength={100} placeholder={t('选填')} />
</Field>
<Field label={t('付款账号')}>
<Input value={payerAccount} onChange={setPayerAccount} maxLength={100} placeholder={t('选填')} />
</Field>
<Field label={t('转账流水号')}>
<Input value={bankSerialNo} onChange={setBankSerialNo} maxLength={100} placeholder={t('选填')} />
</Field>
<Field label={t('收款凭证')}>
<CertImageUpload value={voucherUrls} onChange={setVoucherUrls} max={3} />
</Field>
<Field label={t('备注')}>
<TextArea
rows={3}
maxCount={500}
placeholder={t('请输入备注（选填）')}
value={remark}
onChange={setRemark}
/>
</Field>
</div>
)}
</>
)}
</Spin>
</Modal>
);
}
