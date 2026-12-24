import { registerModule } from "../../../contract/moduleRegistry";
import { createShowcase } from "../../../../../../../shared/goods-showcase/model";

registerModule({
    type: "goodsShowcase",
    label: "好物橱窗",
    icon: '<i class="h5-mod-ico">🛍️</i>',
    url: "mobilePro",
    platform: "mobile",
    order: 10,
    preview: () => import("./Preview"),
    settings: () => import("./Settings"),
    getDefaultValue: createShowcase
});
