import { useMemo } from "react";
import { View } from "@tarojs/components";

import { designPxToRpx } from "@/components/modules";

import "./index.scss";

interface Props {
    module: any;
    moduleIndex?: number;
    index?: number;
}

export default function WhiteBlank({ module }: Props) {
    const styleFormat = useMemo(() => {
        const raw = module?.blankHeight;
        const height = raw == null || raw === "" ? 30 : Number(raw);
        return {
            backgroundColor: `background-color: ${module?.backgroundColor || "transparent"};`,
            height: `height: ${designPxToRpx(Number.isFinite(height) ? Math.max(0, height) : 30)};`
        };
    }, [module]);

    return (
        <View className="module-ad-con decorate-white-blank">
            <View className="module-ad-content">
                <View style={styleFormat.backgroundColor + styleFormat.height} />
            </View>
        </View>
    );
}
