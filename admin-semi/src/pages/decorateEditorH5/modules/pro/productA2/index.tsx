import { registerModule } from "../../../contract/moduleRegistry";
import { cloneDeep, defaultProducts } from "../../../contract/sharedDefaults";
import { defaults } from "../../../../../../../shared/product-a2/feed";

registerModule({
    type: "productA2",
    label: "拾光好物",
    icon: '<i class="h5-mod-ico">🛍️</i>',
    url: "mobilePro",
    platform: "mobile",
    order: 9,
    preview: () => import("./Preview"),
    settings: () => import("./Settings"),
    getDefaultValue: () => cloneDeep({
        ...defaults, showSuggestions: 1, products: { ...defaultProducts, productSelectType: 4, productNumber: 12 }
    })
});
