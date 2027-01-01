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
vi.mock("@/components/deliveryLinks", () => ({ default: () => null }));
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
    it("opens a file only for a matching SKU", () => {
        render(<PaidReading {...props} isBuy={1} skuId={2} />);
        fireEvent.click(screen.getByText("附件"));
        expect(screen.getByText("练习.zip")).toBeTruthy();
    });
});
