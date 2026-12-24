import { useDidShow, useRouter } from "@tarojs/taro";
import { useEffect, useRef, useState } from "react";
import { Text, View } from "@tarojs/components";
import Taro from "@tarojs/taro";

import { getMyMerchant } from "@/api/user/merchantEnter";
import FixedPlaceholder from "@/components/tig/tig-fixed-placeholder/FixedPlaceholder";
import TigButton from "@/components/tig/tig-button/TigButton";
import TigCheckbox from "@/components/tig/tig-checkbox/TigCheckbox";
import TigLayout from "@/components/tig/tig-layout/TigLayout";
import { useConfigStore } from "@/store/config";
import { t } from "@/utils/i18n";
import { usePageGuards } from "@/utils/pageMixin";

import "./principalType.scss";

/**
 * 选择主体类型（自旧 pages/user/merchantEnter/principalType.vue 逐行移植）
 * - 个人开关 personApplyEnabled=1 时才展示个人类型
 * - onShow 查询已有申请：未重新申请则直接 redirect 到入驻表单；重新申请则记录 id
 * - 必须勾选协议后才能进入下一步
 */
export default function MerchantPrincipalType() {
    usePageGuards();

    const router = useRouter();
    const personApplyEnabled = useConfigStore((s) => s.personApplyEnabled);

    const [type, setType] = useState(() => (useConfigStore.getState().personApplyEnabled === 1 ? 1 : 2));
    const [isReapply, setIsReapply] = useState(false);
    const isReapplyRef = useRef(false);
    const idRef = useRef(0);
    const [isChecked, setIsChecked] = useState(false);
    const [loaded, setLoaded] = useState(false);

    const getMyMerchantData = async () => {
        try {
            const result: any = await getMyMerchant();
            if (result && Object.keys(result).length > 0) {
                if (!isReapplyRef.current) {
                    Taro.redirectTo({
                        url: `/pages/user/merchantEnter/index?id=${result.merchantApplyId}&type=${result.type}`
                    });
                } else {
                    idRef.current = result.merchantApplyId;
                }
            }
        } catch (error: any) {
            Taro.showToast({
                title: error.message,
                icon: "none"
            });
        } finally {
            setLoaded(true);
        }
    };

    const handleAffirm = () => {
        if (!isChecked) {
            Taro.showToast({
                title: t("请先阅读并同意协议"),
                icon: "none"
            });
            return;
        }

        if (idRef.current > 0 && isReapply) {
            Taro.navigateTo({
                url: `/pages/user/merchantEnter/index?id=${idRef.current}&type=${type}&isReapply=${isReapply}`
            });
            return;
        }
        Taro.navigateTo({
            url: `/pages/user/merchantEnter/index?type=${type}`
        });
    };

    const handleLink = () => {
        Taro.navigateTo({
            url: "/pages/user/merchantEnter/agreement"
        });
    };

    // 旧 onLoad：带 type 参数视为重新申请
    useEffect(() => {
        if (router.params && router.params.type) {
            isReapplyRef.current = true;
            setIsReapply(true);
        }
        // 对应旧 onLoad，仅执行一次
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // 旧 onShow：每次展示都查询已有申请
    useDidShow(() => {
        void getMyMerchantData();
    });

    useEffect(() => {
        if (personApplyEnabled !== 1 && type === 1) setType(2);
    }, [personApplyEnabled, type]);

    const options = [
        { id: 1, title: t("个人"), detail: t("使用个人身份信息入驻"), icon: "icon-geren" },
        { id: 2, title: t("企业"), detail: t("适用于持有企业营业执照的公司"), icon: "icon-qiye" },
        { id: 3, title: t("个体工商户"), detail: t("适用于持有个体工商户营业执照的经营者"), icon: "icon-dianpu" }
    ].filter((item) => item.id !== 1 || personApplyEnabled === 1);

    return (
        <TigLayout title={t("商家入驻")} needSafeBottom={false}>
            {loaded && (
                <View className="merchant-principal">
                    <View className="principal-progress">
                        {[t("选择主体"), t("填写资料"), t("提交审核")].map((label, index) => (
                            <View key={label}><Text>{index + 1}</Text>{label}</View>
                        ))}
                    </View>
                    <View className="principal-heading">{t("选择入驻主体")}</View>
                    <View className="principal-hint">{t("请根据实际经营身份选择，后续将填写对应的入驻资料。")}</View>
                    {options.map((item) => (
                        <View key={item.id} className={`principal-option${type === item.id ? " active" : ""}`} onClick={() => setType(item.id)}>
                            <Text className={`principal-icon iconfont-h5 ${item.icon}`} />
                            <View className="principal-info">
                                <View>{item.title}</View>
                                <View className="principal-hint">{item.detail}</View>
                            </View>
                            <View className="principal-radio" />
                        </View>
                    ))}
                    <FixedPlaceholder height={194} border={false} backgroundColor="#fff">
                        <View className="principal-actions">
                            <View className="principal-agreement">
                                <TigCheckbox checked={isChecked} iconSize="32rpx" onUpdateChecked={setIsChecked} />
                                <Text onClick={() => setIsChecked(!isChecked)}>{t("我已阅读并同意")}</Text>
                                <Text className="principal-link" onClick={handleLink}>《{t("商户入驻协议")}》</Text>
                            </View>
                            <TigButton shape="circle" onClick={handleAffirm}>{t("下一步")}</TigButton>
                        </View>
                    </FixedPlaceholder>
                </View>
            )}
        </TigLayout>
    );
}
