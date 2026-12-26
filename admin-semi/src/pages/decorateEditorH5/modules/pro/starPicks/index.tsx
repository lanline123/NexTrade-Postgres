import { registerModule } from "../../../contract/moduleRegistry";
import { createStarPicks } from "../../../../../../../shared/star-picks/model";

registerModule({
    type: "starPicks",
    label: "星选橱窗",
    desc: "上排两款主推，下排三款精选。可分别设置商品图、卖点、优惠和跳转链接。",
    icon: '<i class="h5-mod-ico">⭐</i>',
    url: "mobilePro",
    platform: "mobile",
    order: 11,
    preview: () => import("./Preview"),
    settings: () => import("./Settings"),
    getDefaultValue: createStarPicks
});
