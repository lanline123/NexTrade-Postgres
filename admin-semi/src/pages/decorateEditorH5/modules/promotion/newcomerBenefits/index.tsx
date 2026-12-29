import { registerModule } from "../../../contract/moduleRegistry";
import { createBenefits } from "../../../../../../../shared/newcomer-benefits/model";

registerModule({
    type: "newcomerBenefits",
    label: "新人专享福利",
    desc: "展示四款新人商品和多档优惠券，支持一键领取券包。",
    icon: '<i class="h5-mod-ico">🎁</i>',
    url: "mobilePromotion",
    platform: "mobile",
    preview: () => import("./Preview"),
    settings: () => import("./Settings"),
    getDefaultValue: createBenefits
});
