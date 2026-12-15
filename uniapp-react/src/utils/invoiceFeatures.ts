import { isB2B, isO2o, isOverseas, isS2b2c } from "@/utils";

/** Java v6 发票会员功能（抬头库/合并候选）开放的业务模式闸门。 */
export function supportsInvoiceMemberFeatures(): boolean {
    return isB2B() || isS2b2c() || isOverseas() || isO2o();
}
