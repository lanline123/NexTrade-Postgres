import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, it, expect, vi } from "vitest";
import PaidReading from "./PaidReading";
vi.mock("@tarojs/components", () => ({
    View: "div",
    Image: "img",
    Video: "video",
    RichText: "div",
}));
vi.mock("@/components/deliveryFiles", () => ({
    default: ({ files }: any) => files.map((f: any) => f.fileName).join(","),
}));
vi.mock("@/components/deliveryLinks", () => ({ default: ({ label }: any) => label || null }));
vi.mock("@/utils/i18n", () => ({ t: String }));
vi.mock("@/utils/format", () => ({ imageFormat: String }));
vi.mock("@/utils", () => ({ formatRichText: String }));
afterEach(cleanup);
const props = {
    paidContent: [
        {
            type: "unit",
            id: 1,
            title: "入门",
            ownedSkuIds: [1, 2],
            parts: [{ text: "前半段" }, { pic: true, src: "demo.png" }, { text: "后半段" }],
        },
        { type: "unit", id: 2, title: "附件", ownedSkuIds: [2], k: 2, fileId: 12 },
    ],
    deliveryFiles: [{ fileId: 12, fileName: "练习.zip" }] as any,
};
describe("paid units", () => {
    it("hides all sections and files for guests", () => {
        const { container } = render(<PaidReading {...props} isBuy={0} />);
        expect(container.textContent).not.toContain("入门");
        expect(container.textContent).not.toContain("练习.zip");
    });
    it("renders mixed content in order and excludes other file grants", () => {
        const { container } = render(<PaidReading {...props} isBuy={1} skuId={1} />);
        fireEvent.click(screen.getByText("入门"));
        expect(container.textContent).toContain("前半段后半段");
        expect(container.querySelector("img")).toBeTruthy();
        expect(container.textContent).not.toContain("练习.zip");
        expect(container.textContent).not.toContain("附件");
    });
    it("keeps inline resources ordered and private to their parent SKU", () => {
        const data = [props.paidContent[0], {...props.paidContent[1], k: 0, fileId: undefined, parts:[
            {text:"前文"}, {kind:"link",label:"参考网站",url:"https://example.org"},
            {kind:"file",fileId:12}, {text:"后文"}
        ]}];
        const page = (skuId:number) => <PaidReading {...props} paidContent={data} skuId={skuId} isBuy={1} />;
        const {container,rerender}=render(page(1));
        expect(container.textContent).not.toContain("练习.zip");
        rerender(page(2));
        expect(container.textContent).not.toContain("练习.zip");
        fireEvent.click(screen.getByText("附件"));
        expect(container.textContent).toContain("前文参考网站练习.zip后文");
        expect(container.textContent?.split("练习.zip")).toHaveLength(2);
    });
    it("opens a file only for a matching SKU", () => {
        render(<PaidReading {...props} isBuy={1} skuId={2} />);
        fireEvent.click(screen.getByText("附件"));
        expect(screen.getByText("练习.zip")).toBeTruthy();
    });
});
