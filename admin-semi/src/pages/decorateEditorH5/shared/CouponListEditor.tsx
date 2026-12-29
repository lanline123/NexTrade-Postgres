import { useEffect, useState, type ReactNode } from "react";
import { Checkbox, Input, Modal, Spin, Pagination } from "@douyinfe/semi-ui";
import { apiGet } from "../../../api";
import { useI18n } from "../../../i18n";
import CollectionEditor from "./CollectionEditor";
import { useCouponInfoMap } from "./useCouponInfoMap";

interface Props {
    data: Record<string, any>;
    onChange: (patch: Record<string, any>) => void;
    max?: number;
    excluded?: number[];
    children?: (openPicker: () => void) => ReactNode;
}

export default function CouponListEditor({ data, onChange, max, excluded = [], children }: Props) {
    const { t } = useI18n();
    const coupons: Array<Record<string, any>> = Array.isArray(data?.coupons) ? data.coupons : [];
    const setList = (next: Array<Record<string, any>>) => onChange({ coupons: next });
    const { couponInfoMap, fetchCouponInfo, removeCouponInfo } = useCouponInfoMap();
    const [infoLoading, setInfoLoading] = useState(false);
    const [pickerOpen, setPickerOpen] = useState(false);
    const [pickerLoading, setPickerLoading] = useState(false);
    const [pickerRows, setPickerRows] = useState<Array<Record<string, any>>>([]);
    const [failed, setFailed] = useState(false);
    const [page, setPage] = useState(1);
    const [total, setTotal] = useState(0);
    const [pickerKeyword, setPickerKeyword] = useState("");
    const [checkedIds, setCheckedIds] = useState<number[]>([]);
    // 与原版一致：couponId 集合变化即拉取券面 info（immediate，含首次打开）
    const custom = !!children;
    const idsKey = coupons
        .map((c) => Number(c.couponId) || 0)
        .filter((id) => id > 0)
        .join(",");
    useEffect(() => {
        if (custom || !idsKey) return;
        let alive = true;
        setInfoLoading(true);
        fetchCouponInfo(idsKey.split(",").map(Number)).finally(() => {
            if (alive) setInfoLoading(false);
        });
        return () => {
            alive = false;
        };
    }, [idsKey, fetchCouponInfo, custom]);

    // 展示用 info：接口 map 优先；存量内嵌 info（旧编辑器写入）仅作显示兜底，不写回
    const displayInfo = (c: Record<string, any>) => couponInfoMap.get(Number(c.couponId)) || c.info || null;

    const openPicker = () => {
        setCheckedIds(coupons.map((c) => Number(c.couponId) || 0).filter((id) => id > 0));
        setPickerKeyword("");
        setPage(1);
        setPickerOpen(true);
    };

    useEffect(() => {
        if (!pickerOpen) return;
        let alive = true;
        setPickerLoading(true);
        setFailed(false);
        const timer = setTimeout(() => {
            apiGet<any>("/promotion/coupon/list", { page, pageSize: 100, keyword: pickerKeyword.trim() || undefined })
            .then((res: any) => {
                if (!alive) return;
                setPickerRows(res?.records || res?.list || []);
                setTotal(Number(res?.total) || 0);
            })
            .catch(() => {
                if (!alive) return;
                setPickerRows([]);
                setFailed(true);
            })
            .finally(() => {
                if (alive) setPickerLoading(false);
            });
        }, pickerKeyword ? 200 : 0);
        return () => {
            clearTimeout(timer);
            alive = false;
        };
    }, [pickerOpen, pickerKeyword, page]);

    // 弹窗确认 = 最终选中的完整列表（同原版 onCouponsSelected）：保留已存在券的 btnText，新券默认「立即领取」
    const confirmPicker = () => {
        const existingBtnText = new Map(coupons.map((c) => [Number(c.couponId), c.btnText]));
        const kept = coupons
            .filter((c) => checkedIds.includes(Number(c.couponId)))
            .map((c) => ({ couponId: Number(c.couponId), btnText: existingBtnText.get(Number(c.couponId)) || "立即领取" }));
        const keptIds = new Set(kept.map((c) => c.couponId));
        const added = checkedIds
            .filter(id => !keptIds.has(id))
            .map(couponId => ({ couponId, btnText: "立即领取" }));
        setList([...kept, ...added]);
        setPickerOpen(false);
    };

    const pickerFace = (r: Record<string, any>) =>
        Number(r.couponType) === 2 ? `${r.couponDiscount ?? "-"}折` : `¥${r.couponMoney ?? "-"}${Number(r.minOrderAmount) > 0 ? `（满${r.minOrderAmount}可用）` : "（无门槛）"}`;

    return (
        <div>
            {children ? children(openPicker) : <CollectionEditor title="优惠券" groups={coupons} addText="选择优惠券" onAdd={openPicker}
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
            </CollectionEditor>}
            <Modal title={max ? `${t("选择优惠券")} · ${checkedIds.length}/${max}` : t("选择优惠券")} visible={pickerOpen} onCancel={() => setPickerOpen(false)} onOk={confirmPicker} okText={t("确定")} cancelText={t("取消")} width="min(620px, 94vw)">
                <Input
                    value={pickerKeyword}
                    placeholder={t("搜索优惠券名称")}
                    showClear
                    style={{ width: "100%", marginBottom: 12 }}
                    onChange={(v: string) => { setPickerKeyword(v); setPage(1); }}
                />
                <Spin spinning={pickerLoading}>
                    <div key={page} style={{ maxHeight: "min(420px, 50vh)", overflowY: "auto", display: "flex", flexDirection: "column", gap: 6 }}>
                        {pickerRows.map((r) => {
                            const id = Number(r.couponId);
                            const unavailable = custom && (Number(r.isShow) === 0 || Number(r.enabledClickGet) === 0);
                            const reason = excluded.includes(id) ? "其他券位已使用" : unavailable ? "不可领取" : "";
                            const disabled = !checkedIds.includes(id) && (!!reason || (!!max && max > 1 && checkedIds.length >= max));
                            return (
                                <label key={id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 10px", background: checkedIds.includes(id) ? "#edf4ff" : "#f7f8fa", borderRadius: 8, cursor: disabled ? "not-allowed" : "pointer", opacity: disabled ? .65 : 1 }}>
                                    <Checkbox
                                        checked={checkedIds.includes(id)}
                                        disabled={disabled}
                                        onChange={(e: any) => setCheckedIds((prev) => (e?.target?.checked ? (max === 1 ? [id] : [...prev, id]) : prev.filter((x) => x !== id)))}
                                    />
                                    <span style={{ flex: 1, fontSize: 13, color: "#333" }}>{r.couponName || "-"}</span>
                                    <span style={{ fontSize: 12, color: "#999" }}>{reason ? t(reason) : pickerFace(r)}</span>
                                </label>
                            );
                        })}
                        {!pickerLoading && !pickerRows.length ? (
                            <div style={{ color: "#999", fontSize: 12, padding: 12 }}>{t(failed ? "优惠券加载失败，请重新搜索" : "暂无优惠券")}</div>
                        ) : null}
                    </div>
                </Spin>
                {total > 100 && <Pagination size="small" pageSize={100} currentPage={page} total={total} onPageChange={setPage} />}
            </Modal>
        </div>
    );
}
