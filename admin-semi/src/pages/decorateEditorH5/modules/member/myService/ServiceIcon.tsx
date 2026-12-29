import { useState } from "react";
import { Camera, CircleHelp, Coins, FileSearch, Gift, LayoutGrid, MapPin, MessagesSquare, ReceiptText, Share2, UserRound, UsersRound } from "lucide-react";
import { guestOrderService, serviceMatches, type MemberService } from "../../../../../../../shared/memberServices";
import { imageFormat } from "../../../shared/format";

const icons = new Map([
    ["账号管理", UserRound], ["收货地址", MapPin], ["消息中心", MessagesSquare], ["帮助中心", CircleHelp],
    ["分销员中心", Share2], ["积分商城", Coins], ["发票管理", ReceiptText], ["我的拼团", UsersRound]
]);

export default function ServiceIcon({ item }: { item: MemberService }) {
    const src = imageFormat(item.picUrl || item.picThumb);
    const [failed, setFailed] = useState("");
    if (src && failed !== src) return <img alt="" draggable={false} src={src} onError={() => setFailed(src)} />;
    const Icon = serviceMatches(item, guestOrderService.picTitle, guestOrderService.picLink) ? FileSearch
        : serviceMatches(item, "我收到的礼物", "/pages/user/giftReceived") ? Gift
        : serviceMatches(item, "我的买家秀", "/pages/buyerShow/myList") ? Camera : icons.get(item.picTitle || "") || LayoutGrid;
    return <Icon size="78%" strokeWidth={1.8} aria-hidden />;
}
