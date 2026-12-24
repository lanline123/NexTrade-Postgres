import { expect, it } from "vitest";
import { recognizeAddress } from "./recognize";

const levels = async (ids: number[]) => {
    const regionName = ["山东省", "青岛市", "城阳区", "城阳街道"][ids.length];
    return regionName ? [{ regionId: ids.length + 1, regionName }] : [];
};

it("按地区树回填四级地址，保留门牌号", async () => {
    expect(await recognizeAddress("收件人：张三，手机：138 0000 1234，地址：山东青岛市城阳区城阳街道春光路9号", levels))
        .toMatchObject({ consignee: "张三", mobile: "13800001234", address: "春光路9号", regionIds: [1, 2, 3, 4] });
});

it("地区不明确时保留原文供人工选择", async () => {
    expect(await recognizeAddress("王五 13800001234 春光路9号", levels)).toMatchObject({ regionIds: [], address: "春光路9号" });
});
