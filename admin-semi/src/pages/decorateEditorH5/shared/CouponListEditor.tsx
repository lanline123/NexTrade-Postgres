import { useEffect, useState } from "react";
import { Checkbox, Input, Modal, Spin } from "@douyinfe/semi-ui";
import { apiGet } from "../../../api";
import { useI18n } from "../../../i18n";
import CollectionEditor from "./CollectionEditor";
import { useCouponInfoMap } from "./useCouponInfoMap";

interface Props {
    data: Record<string, any>;
    onChange: (patch: Record<string, any>) => void;
    max?: number;
    excluded?: number[];
}

export default function CouponListEditor({ data, onChange, max, excluded = [] }: Props) {
    const { t } = useI18n();
    const coupons: Array<Record<string, any>> = Array.isArray(data?.coupons) ? data.coupons : [];
    const setList = (next: Array<Record<string, any>>) => onChange({ coupons: next });
    const { couponInfoMap, fetchCouponInfo, removeCouponInfo } = useCouponInfoMap();
    const [infoLoading, setInfoLoading] = useState(false);
    const [pickerOpen, setPickerOpen] = useState(false);
    const [pickerLoading, setPickerLoading] = useState(false);
    const [pickerRows, setPickerRows] = useState<Array<Record<string, any>>>([]);
    const [pickerKeyword, setPickerKeyword] = useState("");
    const [checkedIds, setCheckedIds] = useState<number[]>([]);
    // 与原版一致：couponId 集合变化即拉取券面 info（immediate，含首次打开）
    const idsKey = coupons
        .map((c) => Number(c.couponId) || 0)
        .filter((id) => id > 0)
        .join(",");
    useEffect(() => {
        if (!idsKey) return;
        let alive = true;
        setInfoLoading(true);
        fetchCouponInfo(idsKey.split(",").map(Number)).finally(() => {
            if (alive) setInfoLoading(false);
        });
        return () => {
            alive = false;
        };
    }, [idsKey, fetchCouponInfo]);

    // 展示用 info：接口 map 优先；存量内嵌 info（旧编辑器写入）仅作显示兜底，不写回
    const displayInfo = (c: Record<string, any>) => couponInfoMap.get(Number(c.couponId)) || c.info || null;

    const openPicker = () => {
        setCheckedIds(coupons.map((c) => Number(c.couponId) || 0).filter((id) => id > 0));
        setPickerKeyword("");
        setPickerOpen(true);
    };

    useEffect(() => {
        if (!pickerOpen) return;
        let alive = true;
        setPickerLoading(true);
        apiGet<any>("/promotion/coupon/list", { page: 1, size: 100, keyword: pickerKeyword || undefined })
            .then((res: any) => {
                if (alive) setPickerRows(res?.records || res?.list || []);
            })
            .catch(() => {
                if (alive) setPickerRows([]);
            })
            .finally(() => {
                if (alive) setPickerLoading(false);
            });
        return () => {
            alive = false;
        };
    }, [pickerOpen, pickerKeyword]);

    // 弹窗确认 = 最终选中的完整列表（同原版 onCouponsSelected）：保留已存在券的 btnText，新券默认「立即领取」
    const confirmPicker = () => {
        const existingBtnText = new Map(coupons.map((c) => [Number(c.couponId), c.btnText]));
        const kept = coupons
            .filter((c) => checkedIds.includes(Number(c.couponId)))
            .map((c) => ({ couponId: Number(c.couponId), btnText: existingBtnText.get(Number(c.couponId)) || "立即领取" }));
        const keptIds = new Set(kept.map((c) => c.couponId));
        const added = (max ? checkedIds : pickerRows.map(r => Number(r.couponId)).filter(id => checkedIds.includes(id)))
            .filter(id => !keptIds.has(id))
            .map(couponId => ({ couponId, btnText: "立即领取" }));
        setList([...kept, ...added]);
        setPickerOpen(false);
    };

    const pickerFace = (r: Record<string, any>) =>
        Number(r.couponType) === 2 ? `${r.couponDiscount ?? "-"}折` : `¥${r.couponMoney ?? "-"}${Number(r.minOrderAmount) > 0 ? `（满${r.minOrderAmount}可用）` : "（无门槛）"}`;

    return (
        <div>
            <CollectionEditor title="优惠券" groups={coupons} addText="选择优惠券" onAdd={openPicker}
                onChange={next => {
                    for (const coupon of coupons) {
                        if (!next.includes(coupon)) removeCouponInfo(Number(coupon.couponId));
                    }
                    setList(next);
                }}
                itemTitle={coupon => displayInfo(coupon)?.couponName || t("优惠券") + " #" + coupon.couponId}>
                {coupon => {
                    const info = displayInfo(coupon);
                    return <p className="ad-hint">{info ? pickerFace(info) : t(infoLoading ? "加载中…" : "信息缺失")}</p>;
                }}
            </CollectionEditor>
            <Modal title={t("选择优惠券")} visible={pickerOpen} onCancel={() => setPickerOpen(false)} onOk={confirmPicker} okText={t("确定")} cancelText={t("取消")} width={700}>
                <Input
                    value={pickerKeyword}
                    placeholder={t("搜索优惠券名称")}
                    showClear
                    style={{ width: "100%", marginBottom: 12 }}
                    onChange={(v: string) => setPickerKeyword(v)}
                />
                <Spin spinning={pickerLoading}>
                    <div style={{ maxHeight: 420, overflowY: "auto", display: "flex", flexDirection: "column", gap: 6 }}>
                        {pickerRows.map((r) => {
                            const id = Number(r.couponId);
                            return (
                                <label key={id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 10px", background: "#f7f8fa", borderRadius: 4, cursor: "pointer" }}>
                                    <Checkbox
                                        checked={checkedIds.includes(id)}
                                        disabled={excluded.includes(id) || (!!max && max > 1 && checkedIds.length >= max && !checkedIds.includes(id))}
                                        onChange={(e: any) => setCheckedIds((prev) => (e?.target?.checked ? (max === 1 ? [id] : [...prev, id]) : prev.filter((x) => x !== id)))}
                                    />
                                    <span style={{ flex: 1, fontSize: 13, color: "#333" }}>{r.couponName || "-"}</span>
                                    <span style={{ fontSize: 12, color: "#999" }}>{pickerFace(r)}</span>
                                </label>
                            );
                        })}
                        {!pickerLoading && !pickerRows.length ? (
                            <div style={{ color: "#999", fontSize: 12, padding: 12 }}>{t("暂无优惠券")}</div>
                        ) : null}
                    </div>
                </Spin>
            </Modal>
        </div>
    );
}
