import { registerModule } from "../../../contract/moduleRegistry";
import { createPromoTrio } from "../../../../../../../shared/promo-trio/model";

registerModule({
    type: "promoTrio",
    label: "好物三重奏",
    desc: "左侧主活动搭配两张小卡，支持自定义渐变色或上传背景图，每张卡可独立设置图片、文案和链接。",
    icon: '<i class="h5-mod-ico">🎁</i>',
    url: "mobilePromotion",
    platform: "mobile",
    preview: () => import("./Preview"),
    settings: () => import("./Settings"),
    getDefaultValue: createPromoTrio
});
