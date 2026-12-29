import { Image } from "@tarojs/components";
import { guestOrderService, serviceMatches, type MemberService } from "../../../../../../shared/memberServices";

export default function ServiceGlyph({ item }: { item: MemberService }) {
    const path = serviceMatches(item, guestOrderService.picTitle, guestOrderService.picLink)
        ? "M12 21H5V3h10l4 4v4 M14 3v5h5 M8 8h3 M8 12h3 M19 16a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M18 19l3.5 3.5"
        : serviceMatches(item, "我收到的礼物", "/pages/user/giftReceived")
            ? "M3 8h18v4H3z M5 12v9h14v-9 M12 8v13 M12 8C2 8 6-3 12 8C18-3 22 8 12 8"
            : serviceMatches(item, "我的买家秀", "/pages/buyerShow/myList")
                ? "M3 7h5l2-3h4l2 3h5v13H3z M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0"
                : "M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z";
    const src = "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#3475db" stroke-width="1.7" stroke-linejoin="round"><path d="${path}"/></svg>`);
    return <Image src={src} mode="aspectFit" style={{ width: "100%", height: "100%" }} />;
}
