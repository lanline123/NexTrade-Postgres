import { useState } from "react";
import { Image } from "@tarojs/components";

import { useConfigStore } from "@/store/config";
import { imageFormat } from "@/utils/format";

import guestAvatar from "./guest.jpg";
import memberAvatar from "./member.jpg";

interface Props {
    guest?: boolean;
    avatar?: string | null;
    className?: string;
}

export default function MemberAvatar({ guest, avatar, className }: Props) {
    const storageUrl = useConfigStore((s) => s.storageUrl);
    const defaultAvatar = useConfigStore((s) => s.defaultAvatar);
    const [failedSrc, setFailedSrc] = useState("");
    const path = !guest && typeof avatar === "string" ? avatar.trim() : "";
    // 相对路径等待存储域名就绪，避免将站点根路径的 404 误判为头像失效。
    const src = path && (storageUrl || /^(https?:|blob:|data:|file:)/i.test(path)) ? imageFormat(path) : "";
    const custom = src && src !== failedSrc && (!defaultAvatar || src !== imageFormat(defaultAvatar));
    const fallback = guest ? guestAvatar : memberAvatar;

    return <Image className={className} mode="aspectFill" src={custom ? src : fallback} onError={custom ? () => setFailedSrc(src) : undefined} />;
}
