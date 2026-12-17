import { useEffect, useRef, useState } from "react";
import { Image, Swiper, SwiperItem, View } from "@tarojs/components";
import Taro from "@tarojs/taro";
import SwiperDots from "@/components/SwiperDots";
import { designPxToRpx, rpxToDevicePx } from "@/components/modules";
import { getElementRect, redirect } from "@/utils";
import { imageFormat, urlFormat } from "@/utils/format";
import { adColumns, adHeight, adPages } from "./carousel";

interface Picture {
    picUrl: string;
    picLink?: Parameters<typeof urlFormat>[0];
}

interface Props {
    module: Record<string, any>;
    variant: 1 | 2;
    pictures: Picture[];
    innerPadding: string;
}

function follow(pic: Picture) {
    if (pic.picLink) redirect({ url: urlFormat(pic.picLink) });
}

function Carousel({ module, variant, pictures, columns, innerPadding }: Props & { columns: number }) {
    const root = useRef<any>(null);
    const [size, setSize] = useState(() => {
        const viewport = Taro.getSystemInfoSync().windowWidth;
        return { width: viewport, viewport };
    });
    const [aspect, setAspect] = useState(0);
    const [current, setCurrent] = useState(0);

    useEffect(() => {
        let disposed = false;
        let request = 0;
        const measure = async () => {
            const ticket = ++request;
            const rect = await getElementRect(".image-ad-con", root.current);
            if (disposed || ticket !== request || !rect?.width) return;
            const viewport = Taro.getSystemInfoSync().windowWidth;
            const width = rect.width;
            setSize(prev => prev.width === width && prev.viewport === viewport ? prev : { width, viewport });
        };
        // The editor can resize a single module via its frame settings without resizing the window.
        const target = root.current?.querySelector?.(".image-ad-con");
        const observer = target && typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
        observer?.observe(target);
        void measure();
        Taro.onWindowResize(measure);
        return () => {
            disposed = true;
            observer?.disconnect();
            Taro.offWindowResize(measure);
        };
    }, []);

    const pages = adPages(pictures, columns);
    const padding = rpxToDevicePx((Number(module.imgPadding) || 0) * 2, size.viewport);
    const height = adHeight(size.width, columns, padding, aspect) + "px";
    const dotStyle = Number(module.picPageType) || 1;
    const renderImage = (pic: Picture, index: number) => (
        <View key={index} className="image-ad-item" style={{ height }}>
            <View className="item-content" style={"padding:" + designPxToRpx(module.imgPadding) + ";"} onClick={() => follow(pic)}>
                <View className="item-img-a">
                    <Image
                        style={{ width: "100%", height: "100%" }}
                        src={imageFormat(pic.picUrl)}
                        mode={variant === 1 && columns === 1 ? "aspectFit" : "scaleToFill"}
                        onLoad={event => {
                            // Ad 1 uses the tallest image, Ad 2 follows the first image.
                            if (variant === 2 && index !== 0) return;
                            // Taro H5 emits the rendered size, which is constrained by this very carousel.
                            const host = event.currentTarget as unknown as HTMLElement;
                            const img = host?.querySelector?.("img");
                            const ratio = img?.naturalWidth && img.naturalHeight
                                ? img.naturalHeight / img.naturalWidth
                                : Number(event.detail.height) / Number(event.detail.width);
                            if (Number.isFinite(ratio) && ratio > 0) setAspect(prev => Math.max(prev, ratio));
                        }}
                    />
                </View>
            </View>
        </View>
    );

    return (
        <View ref={root} className="image-ad-warp" style={innerPadding}>
            <View className="image-ad-con swiper-dots-anchor">
                <Swiper
                    className={dotStyle === 3 ? "uni-swiper-dot-box" : ""}
                    style={{ height }}
                    current={current}
                    circular={pages.length > 1}
                    autoplay={pages.length > 1}
                    interval={3000}
                    duration={500}
                    indicatorDots={false}
                    onChange={e => setCurrent(e.detail.current)}
                >
                    {pages.map((page, i) => (
                        <SwiperItem key={i}>
                            {columns === 1 ? renderImage(page[0], i) : (
                                <View className="swiper-main" style={{ height, gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
                                    {page.map((pic, j) => renderImage(pic, i * columns + j))}
                                </View>
                            )}
                        </SwiperItem>
                    ))}
                </Swiper>
                {(variant === 1 || Number(module.showIndicator ?? 1) === 1) && (
                    <SwiperDots count={pages.length} current={current} picPageType={dotStyle}
                        mode={dotStyle === 1 ? "default" : "dot"}
                        color={dotStyle === 3 ? "#fff" : ""} selectColor={module.swiperPageColor || "#333"}
                        onSelect={setCurrent} />
                )}
            </View>
        </View>
    );
}

export default function AdPictures({ module, variant, pictures, innerPadding }: Props) {
    if (Number(module.picType) === 2) {
        const columns = adColumns(module.swiperPreView, variant);
        // A different image set must not inherit the old maximum height or active slide.
        const key = JSON.stringify([columns, ...pictures.map(pic => pic.picUrl)]);
        return <Carousel key={key} module={module} innerPadding={innerPadding} variant={variant} pictures={pictures} columns={columns} />;
    }
    return (
        <View className="image-ad-warp" style={innerPadding}>
            <View className="image-ad-con">
                {pictures.map((pic, i) => (
                    <View className="image-ad-item" key={i}>
                        <View className="item-content" style={"padding:" + designPxToRpx(module.imgPadding) + ";"} onClick={() => follow(pic)}>
                            <View className="item-img-a">
                                <Image className="item-img" src={imageFormat(pic.picUrl)} mode="widthFix" />
                            </View>
                        </View>
                    </View>
                ))}
            </View>
        </View>
    );
}
