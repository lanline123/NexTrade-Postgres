import { useEffect, useRef, useState } from "react";
import { getProductsList } from "@/api/common";
import { moduleProductParams } from "../product/useModuleProducts";
import { orderProducts } from "../../../../../../shared/product-a2/feed";

type FeedState = { items: any[]; status: "loading" | "more" | "done" | "error" };

export function useProductFeed(source: Record<string, any>, shopId: number, promotions: boolean, mode: string) {
    const params = moduleProductParams(source, shopId, promotions);
    const unlimited = params && !params.ids && (source.productNumber === 0 || source.productNumber === "0");
    const key = JSON.stringify({ params, unlimited, mode });
    const [feed, setFeed] = useState<FeedState>({ items: [], status: "loading" });
    const next = useRef<() => void>(() => {});
    const sentinel = useRef<HTMLElement | null>(null);

    useEffect(() => {
        const { params, unlimited, mode } = JSON.parse(key);
        if (!params) {
            setFeed({ items: [], status: "done" });
            return;
        }
        const limit = unlimited ? Infinity : params.size || 20;
        // Keep the same page size on the final request so the server offset stays correct.
        const size = unlimited ? 20 : Math.min(limit, 100);
        const seen = new Set<string>();
        let items: any[] = [];
        let page = 1;
        let active = true;
        let busy = false;
        let done = false;
        const load = async () => {
            if (!active || busy || done) return;
            busy = true;
            setFeed({ items, status: "loading" });
            try {
                const result = await getProductsList({ ...params, page, size });
                if (!active) return;
                const records = Array.isArray(result.records) ? result.records : [];
                const fresh = records.filter(product => {
                    const id = String(product.productId);
                    if (seen.has(id)) return false;
                    seen.add(id);
                    return true;
                });
                // Sort only the new batch so cards already being read never jump.
                items = items.concat(orderProducts(fresh, mode).slice(0, limit - items.length));
                done = items.length >= limit || !fresh.length || records.length < size || page * size >= Number(result.total);
                page++;
                setFeed({ items, status: done ? "done" : "more" });
            } catch {
                if (active) setFeed({ items, status: "error" });
            } finally {
                busy = false;
            }
        };
        next.current = load;
        void load();
        return () => { active = false; };
    }, [key]);

    useEffect(() => {
        if (feed.status !== "more" || !sentinel.current || typeof IntersectionObserver === "undefined") return;
        const observer = new IntersectionObserver(entries => {
            if (entries.some(entry => entry.isIntersecting)) next.current();
        }, { rootMargin: "0px 0px 240px 0px" });
        observer.observe(sentinel.current);
        return () => observer.disconnect();
    }, [feed]);

    return { ...feed, sentinel, loadMore: () => next.current() };
}
