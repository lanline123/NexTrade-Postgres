import { describe, expect, it} from "vitest";

import { chunkGrouponSwiper, grouponTitleModule} from "./grouponSwiper";

describe("groupon swiper ", () => {
it("每 3 个一页，余数单独一页", () => {
expect(chunkGrouponSwiper([1, 2, 3, 4, 5, 6, 7])).toEqual([[1, 2, 3], [4, 5, 6], [7]]);
expect(chunkGrouponSwiper([])).toEqual([]);
expect(chunkGrouponSwiper([1, 2])).toEqual([[1, 2]]);
});

it("未配 moreLink 默认进拼团列表（带活动 id / 无活动）", () => {
expect(
grouponTitleModule({ title: { showMore: 1, moreLink: []}, grouponActivityItem: { grouponPromotionId: 9}})
.moreLink
).toEqual({ path: "default", link: "/pages/groupon/list?id=9"});
expect(grouponTitleModule({ title: { showMore: 1}}).moreLink).toEqual({
path: "default",
link: "/pages/groupon/list"
});
});

it("已配 moreLink 原样保留", () => {
const title = { showMore: 1, moreLink: { path: "custom", appLink: "/pages/x"}};
expect(grouponTitleModule({ title, grouponActivityItem: { grouponPromotionId: 9}})).toBe(title);
});
});
