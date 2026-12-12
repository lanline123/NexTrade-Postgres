/**
* 拼团模块轮播/查看更多纯逻辑（与渲染分离供单测）。
*/

/** 轮播分页：style=7 每 3 个一页（同商品组件 style 7）。 */
export const chunkGrouponSwiper = <T,>(list: T[], perPage = 3): T[][] => {
const pages: T[][] = [];
for (let i = 0; i < list.length; i += perPage) {
pages.push(list.slice(i, i + perPage));
}
return pages;
};

/**
* 标题「查看更多」默认链接：未配 moreLink 时默认进拼团列表
* （有活动 ID 带 id 进当前活动列表，同 v6；无活动 ID 进
* /pages/groupon/list）。已配链接原样保留；showMore 开关仍由
* 标题设置控制。
*/
export const grouponTitleModule = (module: any) => {
const title = module?.title?? {};
const moreLink = title.moreLink;
const hasLink =
typeof moreLink === "string"
? Boolean(moreLink)
: Array.isArray(moreLink)
? moreLink.length > 0
: Boolean(moreLink?.path || moreLink?.link);
if (hasLink) return title;
const grouponPromotionId = module?.grouponActivityItem?.grouponPromotionId;
return {
...title,
moreLink: {
path: "default",
link: grouponPromotionId? `/pages/groupon/list?id=${grouponPromotionId}`: "/pages/groupon/list"
}
};
};
