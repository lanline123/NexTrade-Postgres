import { registerModule } from "../../../contract/moduleRegistry";
import { defaults } from "../../../../../../../shared/aurora-header/model";

registerModule({
    type: "auroraHeader",
    label: "流光首屏",
    desc: "沉浸式轮播、三栏导航与热词搜索，按图切换深浅配色，滚动后吸顶。",
    icon: '<i class="h5-mod-ico">🌅</i>',
    url: "mobilePro",
    platform: "mobile",
    placement: "top",
    order: 1,
    preview: () => import("./Preview"),
    settings: () => import("./Settings"),
    getDefaultValue: defaults
});
