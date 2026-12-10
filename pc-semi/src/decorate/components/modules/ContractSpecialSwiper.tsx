'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { imageFormat } from '@/lib/image';
import { urlFormat } from '@/lib/link';
import FormatPrice from '@/components/FormatPrice';
import { useTranslation } from 'react-i18next';
import { Container } from './shared';

export type SlideStyle = {
  width: string;
  height: string;
  left: string;
  top: string;
  opacity: number;
  zIndex: number;
};

/** 旧版 defaultStyles（SpecialSwiper.vue:59-66）。 */

export const SWIPER_BASE_STYLE: SlideStyle = {
  width: '195px',
  height: '225px',
  left: '0px',
  top: '0px',
  opacity: 1,
  zIndex: 100,
};

/**
 * 旧版 updateSlideStyles（SpecialSwiper.vue:67-99）逐行照抄：
 * 当前张 195×225 居中；前一张 155×225 / left 20 / top -18 / 0.5；后一张 175×225 / left 10 / top -10 / 0.8；其余透明。
 */

export function swiperSlideStyles(count: number, current: number): SlideStyle[] {
  const out: SlideStyle[] = [];
  for (let index = 0; index < count; index += 1) {
    if (index === current) {
      out[index] = { ...SWIPER_BASE_STYLE };
    } else if (index === current - 1 || (current === 0 && index === count - 1)) {
      out[index] = { width: '155px', height: '225px', left: '20px', top: '-18px', opacity: 0.5, zIndex: 80 };
    } else if (index === current + 1 || (current === count - 1 && index === 0)) {
      out[index] = { width: '175px', height: '225px', left: '10px', top: '-10px', opacity: 0.8, zIndex: 90 };
    } else {
      out[index] = { ...SWIPER_BASE_STYLE, opacity: 0, zIndex: 0 };
    }
  }
  return out;
}

/**
 * 旧版 components/swiper/SpecialSwiper.vue —— 模板里写作 <SwiperSpecialSwiper>，
 * 靠 Nuxt 的目录前缀（components/swiper/）自动注册，所以按组件名 grep 旧仓库搜不到。
 * 130×130 三张图层叠轮播，3 秒自动切换、悬停暂停（SpecialSwiper.vue:1-22 / 126-133）。
 */

export function ContractSpecialSwiper({ slides, activeColor }: { slides: any[]; activeColor?: string }) {
  const { t } = useTranslation();
  const list = Array.isArray(slides) ? slides : [];
  const [current, setCurrent] = useState(0);
  const timer = useRef<number | undefined>(undefined);

  const stopAutoPlay = () => {
    if (timer.current !== undefined) {
      window.clearInterval(timer.current);
      timer.current = undefined;
    }
  };
  const startAutoPlay = () => {
    stopAutoPlay();
    if (list.length > 1) {
      timer.current = window.setInterval(() => {
        setCurrent((prev) => (prev + 1 + list.length) % list.length);
      }, 3000);
    }
  };

  useEffect(() => {
    setCurrent(0);
    startAutoPlay();
    return stopAutoPlay;
    // 只在张数变化时重建定时器（旧版 slides 是 props 静态值）
  }, [list.length]);

  const navigate = (direction: number) => {
    if (!list.length) return;
    setCurrent((prev) => (prev + direction + list.length) % list.length);
  };

  const styles = swiperSlideStyles(list.length, current);

  return (
    <div className="floor-slider" onMouseOver={stopAutoPlay} onMouseOut={startAutoPlay}>
      <ul className="slides">
        {list.map((slide: any, index: number) => (
          <li key={index} className="slide" style={styles[index]}>
            <a className="a-cat" title="" href={urlFormat(slide?.picLink) || '#'} target="_blank" rel="noreferrer">
              <p className="caption" style={activeColor ? { color: activeColor } : undefined}>{slide?.picTitle}</p>
              <p className="sub_tit">{slide?.picDesc ? t(slide.picDesc) : ''}</p>
              <img
                src={imageFormat(slide?.picUrl || slide?.picThumb || '')}
                alt={slide?.picTitle || ''}
                height={130}
                width={130}
              />
            </a>
            <div className="color_mask_4 color_mask" style={{ opacity: 0 }} />
          </li>
        ))}
      </ul>
      <div className="turn_show">
        <div className="prev_btn" onClick={() => navigate(-1)}>&lt;</div>
        <div className="show_num">
          <span>{current + 1}</span> / <em>{list.length}</em>
        </div>
        <div className="next_btn" onClick={() => navigate(1)}>&gt;</div>
      </div>
    </div>
  );
}

/* ============ 旧版 components/home/CatProductWide.vue（pcCatProductWide） ============ */

/**
 * pcCatProductWide —— 逐字照抄 components/home/CatProductWide.vue:2-95（旧版无媒体查询）：
 *   .floor-wide__box > .mod_index_floor
 *     .left_con（linear-gradient(30deg, color, color2)）
 *       h4 > a.acea-row.row-center-wrapper（标题 + i.iconfont-pc.icon-yuanjiaojiantouyou.f10.ml10）
 *       p.en_tit + <SwiperSpecialSwiper> + .comment.acea-row.row-middle（.comment_left.icon-pinlun + .comment_list > ul > li.ellipsis）
 *     .center_con
 *       .keywords > ul.acea-row.row-middle > li（childCategoryList 前 8 个，竖线分隔）
 *       .center_goods > .acea-row > .pro_wrap（picList2 前 6 张：p.pro_tit + p.pro_sub_tit + span.pic-img-box--small > img.pro_image）
 *     .hot_con
 *       p.hot_tit + .rank_list > ul > li > a.pro_img.acea-row.row-between
 *         > span.pro_image_wrap（img.pro_image 60×60 + 可选 img.product-style-border）
 *         > .rank_detail（p.pro_name.line2 [+ span.presale-text] + <FormatPrice class="pro_price">）
 * 旧版此模块没有 TotalContainer 包裹，所以这里也不加 Container。
 */
