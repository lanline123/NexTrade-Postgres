/**
 * 装修模块样式（pc2dec- 前缀防全局撞车，与 globals.css 的 pc2- 同规）。
 * 版式结构对齐 pc-semi 各模块 DOM；皮肤对齐现 PC：品牌/价格色走后台
 * 主题变量（--pc2-brand/--pc2-price，根布局注入），卡片圆角 4 +
 * 1px 透明描边 hover 主题色，模块间距只由 frame 边距决定。
 * 由 Decorate.tsx 以 React 19 <style href precedence> 注入，同页去重。
 */
export const DECORATE_CSS = `
.pc2dec-module{margin-bottom:0}
.pc2dec-base{background:transparent}
.pc2dec-toast{position:fixed;left:50%;top:80px;transform:translateX(-50%);z-index:2000;background:#1a1a1a;color:#fff;padding:10px 20px;border-radius:8px;font-size:14px;box-shadow:0 8px 24px rgba(0,0,0,.18)}
.pc2dec-toast--error{background:#c0392b}
.pc2dec-swiper-nav{position:absolute;top:50%;transform:translateY(-50%);z-index:5;width:36px;height:36px;border-radius:50%;border:0;background:rgba(255,255,255,.9);box-shadow:0 2px 8px rgba(0,0,0,.15);font-size:22px;line-height:1;cursor:pointer;color:#333}
.pc2dec-swiper-nav--prev{left:8px}
.pc2dec-swiper-nav--next{right:8px}
.pc2dec-dots{display:flex;gap:6px;justify-content:center;padding:10px 0 2px}
.pc2dec-dots button{width:8px;height:8px;border-radius:50%;border:0;padding:0;background:#d5d8de;cursor:pointer}
.pc2dec-dots button.is-active{background:var(--dec-indicator-color,#333)}
.pc2dec-price{color:var(--pc2-price,#124dd8);font-weight:600}
.pc2dec-price__symbol{font-size:.72em}
/* 价格小数 .XX 与万/亿/K/M/B/起等后缀对齐商品分组基准：固定 14px/400，整数随价格字号（分组/商品走各自 price-dec 类，不受此影响） */
.pc2dec-price__dec{font-size:14px;font-weight:400}
.pc2dec-price-origin{color:#999;font-size:13px;margin-left:6px}
.pc2dec-buy-btn{display:inline-flex;align-items:center;justify-content:center;border:1px solid var(--pc2-brand,#1456f0);color:var(--pc2-brand,#1456f0);background:#fff;border-radius:16px;min-width:32px;height:32px;padding:0 12px;cursor:pointer;font-size:14px}
.pc2dec-buy-btn--2,.pc2dec-buy-btn--4,.pc2dec-buy-btn--7,.pc2dec-buy-btn--8,.pc2dec-buy-btn--17,.pc2dec-buy-btn--18{background:var(--pc2-brand,#1456f0);color:#fff}
.pc2dec-buy-btn--9,.pc2dec-buy-btn--13,.pc2dec-buy-btn--14{border-radius:50%;width:32px;padding:0;background:var(--pc2-brand-soft,#eef5ff);border-color:transparent}
.pc2dec-buy-btn.disabled,.pc2dec-buy-btn.is-disabled{opacity:.45;pointer-events:none}
.pc2dec-buy-btn__img{width:24px;height:24px;object-fit:contain}
.pc2dec-empty{text-align:center;color:#999;padding:32px 0;font-size:14px}
.pc2dec-skeleton-line{display:block;height:14px;border-radius:4px;background:linear-gradient(90deg,#f0f0f0,#e6e6e6,#f0f0f0);margin:8px 0}

/* 标题栏 */
.pc2dec-topbar{display:flex;align-items:center;justify-content:space-between;padding:10px;min-height:52px;box-sizing:border-box}
.pc2dec-topbar__left{display:flex;align-items:center;gap:10px;min-width:0}
.pc2dec-topbar--align-2{justify-content:center}
.pc2dec-topbar--align-2 .pc2dec-topbar__left{justify-content:center}
.pc2dec-topbar--align-3 .pc2dec-topbar__left{margin-left:auto}
.pc2dec-topbar--desc-below .pc2dec-topbar__left{flex-wrap:wrap}
.pc2dec-topbar--desc-below .pc2dec-topbar__desc{flex-basis:100%}
.pc2dec-topbar__icon{width:32px;height:32px;object-fit:contain}
.pc2dec-topbar__text{font-weight:700;line-height:32px;color:#2a3145}
.pc2dec-topbar--style-2 .pc2dec-topbar__text{border-left:4px solid var(--pc2-brand,#1456f0);padding-left:10px}
.pc2dec-topbar--style-3 .pc2dec-topbar__text{background:linear-gradient(transparent 62%,rgba(var(--general-rgb,20,86,240),.25) 62%)}
.pc2dec-topbar__desc{line-height:32px;color:#aaa;font-size:13px}
.pc2dec-topbar__more{font-size:13px;white-space:nowrap;display:inline-flex;align-items:center;gap:2px}
.pc2dec-modtitle{display:flex;align-items:center;justify-content:space-between;padding:10px;min-height:52px;box-sizing:border-box}
.pc2dec-modtitle__left{display:flex;align-items:center;gap:10px;min-width:0}
.pc2dec-modtitle__left--wrap{flex-wrap:wrap}
.pc2dec-modtitle__left--wrap .pc2dec-modtitle__desc{flex-basis:100%}
.pc2dec-modtitle--align-2{justify-content:center}
.pc2dec-modtitle--align-3 .pc2dec-modtitle__left{margin-left:auto}
.pc2dec-modtitle__icon{width:32px;height:32px;object-fit:contain}
.pc2dec-modtitle__text{font-weight:700;line-height:32px;color:#2a3145}
.pc2dec-modtitle--style-2 .pc2dec-modtitle__text{border-left:4px solid var(--pc2-brand,#1456f0);padding-left:10px}
.pc2dec-modtitle--style-3 .pc2dec-modtitle__text{background:linear-gradient(transparent 62%,rgba(var(--general-rgb,20,86,240),.25) 62%)}
.pc2dec-modtitle__desc{line-height:32px;color:#aaa;font-size:13px}
.pc2dec-modtitle__more{font-size:13px;white-space:nowrap}
.pc2dec-modtitle__countdown{display:flex;align-items:center;gap:4px;font-size:14px}
.pc2dec-modtitle__countdown-item{background:#1a1a1a;color:#fff;border-radius:4px;padding:2px 6px;font-weight:700;min-width:24px;text-align:center}

/* 图片广告 / 轮播 */
.pc2dec-image-ad{padding:var(--dec-box-padding-top,5px) var(--dec-box-padding,10px) var(--dec-box-padding-bottom,5px);background:var(--dec-bg-color,#fff);border-radius:var(--dec-box-radius,0)}
.pc2dec-image-ad__list{display:flex;flex-wrap:wrap;gap:var(--dec-item-gap,0)}
.pc2dec-image-ad__item{box-sizing:border-box}
.pc2dec-image-ad--layout-1 .pc2dec-image-ad__item{width:100%}
.pc2dec-image-ad--layout-5 .pc2dec-image-ad__item{width:calc(50% - var(--dec-item-gap,0px)/2)}
.pc2dec-image-ad--layout-6 .pc2dec-image-ad__item{width:calc(33.333% - var(--dec-item-gap,0px)*2/3)}
.pc2dec-image-ad--layout-7 .pc2dec-image-ad__item{width:calc(25% - var(--dec-item-gap,0px)*3/4)}
.pc2dec-image-ad__link{display:block;border-radius:var(--dec-item-radius,0);overflow:hidden}
.pc2dec-image-ad__image{width:100%;display:block}
.pc2dec-carousel{position:relative;overflow:hidden}
.pc2dec-carousel__viewport{overflow:hidden;touch-action:pan-y}
.pc2dec-carousel__track{display:flex;transition:transform .45s ease}
.pc2dec-carousel__track.is-dragging{transition:none}
.pc2dec-carousel__page{flex:0 0 100%;display:grid;gap:var(--dec-item-gap,0)}
.pc2dec-banner2{padding:var(--dec-box-padding-top,0) var(--dec-box-padding,0) var(--dec-box-padding-bottom,0);background:var(--dec-bg-color,transparent)}
.pc2dec-banner2__inner{position:relative;overflow:hidden;border-radius:var(--dec-box-radius,0);padding:0 var(--dec-inner-padding,0)}
.pc2dec-banner2__track{display:flex;gap:var(--dec-slide-gap,0);transition:transform .45s ease;touch-action:pan-y}
.pc2dec-banner2__track.is-dragging{transition:none}
.pc2dec-banner2__item{flex:0 0 auto;box-sizing:border-box}
.pc2dec-banner2__image{width:100%;display:block}
.pc2dec-group-banner{padding:var(--dec-box-padding-top,0) var(--dec-box-padding,0) var(--dec-box-padding-bottom,0);background:var(--dec-bg-color,transparent)}
.pc2dec-group-banner__inner{position:relative;overflow:hidden;border-radius:var(--dec-box-radius,0)}
.pc2dec-group-banner__track{display:flex;gap:var(--dec-slide-gap,30px);transition:transform .45s ease;touch-action:pan-y}
.pc2dec-group-banner__track.is-dragging{transition:none}
.pc2dec-group-banner__item{flex:0 0 auto;box-sizing:border-box}
.pc2dec-group-banner__link{display:block;border-radius:var(--dec-item-radius,0);overflow:hidden;height:var(--dec-slide-height,195px)}
.pc2dec-group-banner__image{width:100%;height:100%;object-fit:cover;display:block}

/* 图片导航 */
.pc2dec-image-nav{padding:var(--dec-box-padding-top,5px) var(--dec-box-padding,10px) var(--dec-box-padding-bottom,5px);background:var(--dec-bg-color,#fff);border-radius:var(--dec-box-radius,0)}
.pc2dec-image-nav__grid,.pc2dec-image-nav__page{display:grid;gap:var(--dec-item-gap,8px)}
.pc2dec-image-nav__item{background:var(--dec-content-bg,#fff);border-radius:var(--dec-item-radius,0)}
.pc2dec-image-nav__link{display:flex;flex-direction:column;align-items:center;gap:6px;padding:10px 4px;text-align:center}
.pc2dec-image-nav__icon img{width:48px;height:48px;object-fit:contain;display:block}
.pc2dec-image-nav__text{font-size:14px;color:#333}
.pc2dec-image-nav__carousel{position:relative}

/* 方图广告 */
.pc2dec-square .pc2dec-square__layout{display:grid;gap:var(--img-gap,0)}
.pc2dec-square__layout--5{grid-template-columns:1fr 1fr}
.pc2dec-square__layout--7{grid-template-columns:1fr}
.pc2dec-square__layout--6{grid-template-columns:1fr 1fr}
.pc2dec-square__grid2{display:grid;gap:var(--img-gap,0)}
.pc2dec-square__layout--7 .pc2dec-square__grid2{grid-template-columns:1fr 1fr}
.pc2dec-square__grid3{display:grid;grid-template-columns:1fr 1fr;gap:var(--img-gap,0)}
.pc2dec-square__cols{display:grid;gap:var(--img-gap,0)}
.pc2dec-square__cols--1{grid-template-columns:repeat(2,1fr)}
.pc2dec-square__cols--2{grid-template-columns:repeat(3,1fr)}
.pc2dec-square__cols--3{grid-template-columns:repeat(4,1fr)}
.pc2dec-square__cols--4{grid-template-columns:repeat(2,1fr)}
.pc2dec-square .item-content{display:block}
.pc2dec-square .item-img-a img{width:100%;height:100%;object-fit:cover;display:block}

/* 热区 */
.pc2dec-hotarea__item{position:relative}
.pc2dec-hotarea__img{width:100%;display:block}
.pc2dec-hotarea__link{position:absolute;cursor:pointer}
.pc2dec-hotarea__link span{display:none}

/* 快捷导航 */
.pc2dec-quick-nav{padding:var(--dec-box-padding-top,0) var(--dec-box-padding,0) var(--dec-box-padding-bottom,0);background:var(--dec-bg-color,transparent);border-radius:var(--dec-box-radius,0);overflow-x:auto}
.pc2dec-quick-nav__row{display:flex;flex-wrap:var(--dec-single-line,wrap);gap:var(--dec-item-gap,16px);justify-content:var(--dec-container-justify,flex-start);align-items:center}
.pc2dec-quick-nav__item{display:inline-flex;align-items:center;gap:var(--dec-icon-gap,6px);font-size:var(--dec-font-size,14px);color:var(--dec-text-color,#333);font-weight:var(--dec-font-weight,400);line-height:var(--dec-line-height,36px);white-space:nowrap}
.pc2dec-quick-nav__item:hover{color:var(--dec-hover-color,var(--pc2-brand,#1456f0))}
.pc2dec-quick-nav__icon{width:var(--dec-icon-size,18px);height:var(--dec-icon-size,18px);object-fit:contain}

/* 公告 / 标题 / 分隔 / 留白 */
.pc2dec-notice__item{display:flex;align-items:center;gap:8px;padding:0 14px;box-sizing:content-box}
.pc2dec-notice__ico img{width:100%;height:100%;object-fit:contain;display:block}
.pc2dec-title-empty{text-align:center;color:#bbb;padding:28px 0;font-size:14px}
.pc2dec-divider__line{height:100%;display:flex;align-items:center}
.pc2dec-divider__line .item-line{width:100%;border-top:1px solid #e5e5e5}
.pc2dec-divider .line-style-2 .item-line{border-top-style:dashed}
.pc2dec-divider .line-style-3 .item-line{border-top-style:dotted}
.pc2dec-divider .line-style-4 .item-line{border-top-width:2px}

/* 分类导航 */
.pc2dec-catnav__list{display:flex;overflow-x:auto;scrollbar-width:none;padding:8px 12px 16px;box-sizing:border-box}
.pc2dec-catnav__list::-webkit-scrollbar{display:none}
.pc2dec-catnav__item{flex:0 0 auto;text-align:center;padding:0 6px;box-sizing:border-box}
.pc2dec-catnav__image{aspect-ratio:1;display:flex;align-items:center;justify-content:center;background:#fafafa;border-radius:6px;overflow:hidden}
.pc2dec-catnav__image img{width:100%;height:100%;object-fit:cover}
.pc2dec-catnav__name{margin-top:8px;font-size:14px;color:#333;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pc2dec-catnav__wrap{position:relative}
.pc2dec-catnav3{position:relative;padding:var(--dec-box-padding-top,0) var(--dec-box-padding,0) var(--dec-box-padding-bottom,0);background:var(--dec-bg-color,rgba(0,0,0,.02))}
.pc2dec-catnav3__list{display:flex;overflow-x:auto;scrollbar-width:none;padding:8px 12px 16px;box-sizing:border-box;height:calc(var(--dec-box-height,352px) - 60px)}
.pc2dec-catnav3__list::-webkit-scrollbar{display:none}
.pc2dec-catnav3__item{flex:0 0 calc(100%/6);padding:0 6px;box-sizing:border-box;text-align:center}
.pc2dec-catnav3__image{border-radius:6px;overflow:hidden;background:#fff}
.pc2dec-catnav3__image img{width:100%;aspect-ratio:1;object-fit:cover;display:block}
.pc2dec-catnav3__name{margin-top:10px;font-size:15px;color:#222;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pc2dec-catnav3__desc{margin-top:4px;font-size:13px;color:#999;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}

/* 优惠券 */
.pc2dec-coupon{--dec-coupon-accent:var(--pc2-brand,#1456f0);--dec-coupon-surface:#fff5f5;--dec-coupon-radius:0}
.pc2dec-coupon__main{display:flex;gap:12px;align-items:stretch;padding:4px 10px 14px}
.pc2dec-coupon__stub{flex:0 0 120px;background:var(--dec-coupon-accent);color:#fff;border-radius:var(--dec-coupon-radius);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;padding:16px 8px}
.pc2dec-coupon__stub-zh{font-size:18px;font-weight:700;margin:0}
.pc2dec-coupon__stub-en{font-size:11px;letter-spacing:2px;margin:0;opacity:.85}
.pc2dec-coupon__stub-action{margin:6px 0 0;font-size:13px}
.pc2dec-coupon__list{flex:1;display:grid;grid-template-columns:repeat(var(--dec-coupon-cols,4),1fr);gap:12px}
.pc2dec-coupon__item{background:var(--dec-coupon-surface);border-radius:var(--dec-coupon-radius);padding:16px;display:flex;flex-direction:column;gap:6px}
.pc2dec-coupon__amount{color:#e1251b;font-size:28px;font-weight:800;line-height:1.1}
.pc2dec-coupon__amount-currency{font-size:16px}
.pc2dec-coupon__discount-unit{font-size:16px}
.pc2dec-coupon__name{margin:0;font-size:14px;color:#333}
.pc2dec-coupon__desc{margin:0;font-size:12px;color:#999}
.pc2dec-coupon__action{margin-top:auto;align-self:flex-start;border:0;background:var(--dec-coupon-accent);color:#fff;border-radius:16px;padding:6px 16px;font-size:13px;cursor:pointer}
.pc2dec-coupon__action.is-disabled{background:#ccc;cursor:default}
.pc2dec-coupon__more{align-self:center;font-size:13px;color:#666;white-space:nowrap}

/* 商品楼层通用卡 */
.pc2dec-goods{display:flex;flex-wrap:wrap}
.pc2dec-goods__item{box-sizing:border-box}
.pc2dec-goods__card{background:#fff;border:1px solid transparent;border-radius:4px;overflow:hidden;height:100%;display:flex;flex-direction:column;transition:border-color .3s}
.pc2dec-goods__card:hover{border-color:var(--main-bg,var(--general,#1456f0))}
.pc2dec-goods__image{position:relative}
.pc2dec-goods__image img{width:100%;aspect-ratio:1;object-fit:contain;display:block;background:#fafafa}
.pc2dec-goods__discount{position:absolute;left:0;top:10px;background:#e1251b;color:#fff;font-size:12px;padding:2px 8px;border-radius:0 10px 10px 0}
.pc2dec-goods__info{padding:10px 12px 4px;flex:1}
/* 标题对齐商品分组基准：2 行 line-height 1.5 + min-height 3em 占满，短标题不塌（秒杀/拼团共用） */
.pc2dec-goods__name{font-size:16px;line-height:1.5;min-height:3em;color:#19191b;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.pc2dec-goods__price-row{display:flex;align-items:center;justify-content:space-between;padding:6px 12px 12px;gap:8px}
.pc2dec-goods__price-stack{display:flex;align-items:baseline;flex-wrap:wrap}
.pc2dec-scroll-x{display:flex;overflow-x:auto;scrollbar-width:none}
.pc2dec-scroll-x::-webkit-scrollbar{display:none}
.pc2dec-scroll-x .pc2dec-goods__item{flex:0 0 auto}
.pc2dec-groupon-countdown{display:flex;justify-content:space-between;align-items:center;background:#fff1f1;color:#e1251b;font-size:12px;padding:6px 10px}
.pc2dec-groupon-tag{background:#e1251b;color:#fff;font-size:11px;border-radius:3px;padding:1px 5px;margin-right:6px}

/* pc-product */
.pc2dec-product__list{display:grid;grid-template-columns:repeat(var(--dec-columns,4),1fr);gap:calc(var(--dec-goods-padding,5px)*2)}
.pc2dec-product__card{background:#fff;border:1px solid transparent;border-radius:4px;overflow:hidden;display:flex;flex-direction:column;height:100%;transition:border-color .3s}
.pc2dec-product__card:hover{border-color:var(--main-bg,var(--general,#1456f0))}
.pc2dec-product__photo img{width:100%;aspect-ratio:1;object-fit:contain;display:block;background:#fafafa}
.pc2dec-product__photo:empty{aspect-ratio:1;background:#fafafa}
.pc2dec-product__info{padding:10px 12px 14px;display:flex;flex-direction:column;flex:1}
.pc2dec-product__name{font-size:13px;line-height:22px;min-height:22px;overflow:hidden;color:#19191b;display:-webkit-box;-webkit-line-clamp:1;-webkit-box-orient:vertical}
.pc2dec-product__brief{font-size:12px;color:#999;height:16px;line-height:16px;margin-top:6px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.pc2dec-product__sales{margin-top:6px;height:18px;font-size:14px;line-height:18px;color:#888b94;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.pc2dec-product__shop{margin-top:6px;font-size:14px;line-height:18px;font-weight:600;color:#269636;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.pc2dec-product__price-dec{font-size:14px;font-weight:400}
.pc2dec-product__bottom{display:flex;align-items:center;justify-content:space-between;margin-top:auto;padding-top:8px;gap:8px}
.pc2dec-inquiry-note{font-size:11px;color:#999;margin-left:6px}

/* 推荐 / 手动推荐 */
.pc2dec-recommend{padding:var(--dec-box-padding-top,0) var(--dec-box-padding,0) var(--dec-box-padding-bottom,0);background:var(--dec-bg-color,transparent);border-radius:var(--dec-box-radius,0)}
.pc2dec-recommend__list{display:grid}
.pc2dec-recommend__card{background:#fff;border:1px solid transparent;border-radius:4px;overflow:hidden;height:100%;display:flex;flex-direction:column;transition:border-color .3s}
.pc2dec-recommend__card:hover{border-color:var(--main-bg,var(--general,#1456f0))}
.pc2dec-recommend__pic img{width:100%;aspect-ratio:1;object-fit:contain;display:block;background:#fafafa}
/* 标题对齐商品分组基准：2 行 line-height 1.5 + min-height 3em 占满（content-box 使 min-height 只算文字区，padding-top 10 另计；推荐/手动推荐共用） */
.pc2dec-recommend__name{padding:10px 12px 0;font-size:16px;line-height:1.5;min-height:3em;box-sizing:content-box;overflow:hidden;color:#19191b;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.pc2dec-recommend__tag{background:var(--pc2-brand,#1456f0);color:#fff;font-size:11px;border-radius:3px;padding:1px 5px;margin-right:6px}
.pc2dec-recommend__price{padding:6px 12px;color:var(--pc2-price,#124dd8);font-size:22px;font-weight:600;line-height:22px}
.pc2dec-recommend__operate{display:flex;gap:8px;padding:0 12px 14px;margin-top:auto}
.pc2dec-recommend__detail,.pc2dec-recommend__buy{flex:1;text-align:center;border-radius:4px;padding:8px 0;font-size:14px;border:1px solid var(--pc2-brand,#1456f0);color:var(--pc2-brand,#1456f0);background:#fff;cursor:pointer}
.pc2dec-recommend__buy{background:var(--pc2-brand,#1456f0);color:#fff}
.pc2dec-recommend__buy.is-disabled{opacity:.45}
.pc2dec-recommend__end{text-align:center;color:#999;font-size:13px;padding:16px 0}
.pc2dec-recommend__loading{text-align:center;color:#999;padding:16px 0;font-size:13px}
.pc2dec-manual__title{font-size:20px;margin:0 0 16px;text-align:center}
.pc2dec-manual__list{display:grid;grid-template-columns:repeat(5,1fr);gap:14px;list-style:none;margin:0;padding:0}

/* 商品分组 */
.pc2dec-group{padding:var(--dec-box-padding-top,5px) var(--dec-box-padding,10px) var(--dec-box-padding-bottom,5px);background:var(--dec-module-bg,transparent)}
.pc2dec-group__container{background:var(--dec-content-bg,transparent);border-radius:var(--dec-content-radius,0);padding:var(--dec-content-padding-top,0) var(--dec-content-padding-lr,0) var(--dec-content-padding-bottom,0)}
.pc2dec-group__tabs-wrap{position:relative;display:flex;align-items:center;padding-left:var(--dec-tab-active-margin-l,0);padding-right:var(--dec-tab-active-margin-r,0)}
.pc2dec-group__tabs{display:flex;gap:var(--dec-tab-margin-lr,0);overflow-x:auto;scrollbar-width:none;flex:1}
.pc2dec-group__tabs::-webkit-scrollbar{display:none}
.pc2dec-group__tab{display:flex;align-items:center;cursor:pointer;flex:0 0 auto;position:relative}
.pc2dec-group__tab-line{position:absolute;left:0;width:1px;height:18px;background:var(--dec-tab-line-color,#dadada)}
.pc2dec-group__tab-content{display:flex;align-items:center;gap:6px;min-width:var(--dec-tab-title-min-width,80px);justify-content:center;padding:var(--dec-tab-title-padding-tb,8px) var(--dec-tab-title-padding-lr,12px);border-radius:var(--dec-tab-title-radius,4px);font-size:var(--dec-tab-title-size,14px);color:var(--dec-tab-title-color,#444)}
.pc2dec-group__tab--active .pc2dec-group__tab-content{background:var(--dec-tab-active-bg,#ffebf1);color:var(--dec-tab-title-active-color,#ff0f23);font-weight:700}
.pc2dec-group__tab-icon{width:20px;height:20px;object-fit:contain}
.pc2dec-group__arrow{cursor:pointer;padding:6px;color:#666}
.pc2dec-group__list{display:grid;gap:var(--dec-item-gap,3px);margin-top:20px}
.pc2dec-group__card{background:var(--dec-card-bg,#fff);border:1px solid transparent;border-radius:var(--dec-card-radius,4px);padding:var(--dec-card-padding,0);display:block;height:100%;box-sizing:border-box;transition:border-color .3s}
.pc2dec-group__card:hover{border-color:var(--main-bg,var(--general,#1456f0))}
.pc2dec-group__image img{width:100%;aspect-ratio:1;object-fit:contain;display:block;background:#fafafa;border-radius:var(--dec-card-radius,4px)}
.pc2dec-group__info{padding:10px var(--dec-info-padding-lr,3px) 12px}
.pc2dec-group__name{font-size:var(--dec-title-size,16px);font-weight:var(--dec-title-weight,400);color:var(--dec-title-color,#19191b);line-height:calc(1.45 + (var(--dec-title-rows,1) - 1) * 0.05);min-height:calc((2 - var(--dec-title-rows,1)) * 1.45em + (var(--dec-title-rows,1) - 1) * 3em);display:-webkit-box;-webkit-line-clamp:var(--dec-title-rows,1);-webkit-box-orient:vertical;overflow:hidden}
.pc2dec-group__sales{font-size:14px;line-height:18px;height:18px;color:#888b94;margin-top:4px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.pc2dec-group__tags{display:flex;gap:6px;flex-wrap:wrap;align-items:center;height:18px;overflow:hidden;margin-top:6px}
.pc2dec-group__tag{font-size:11px;color:#e1251b;border:1px solid #f3b8b8;border-radius:3px;padding:1px 5px}
.pc2dec-group__price-row{display:flex;align-items:center;justify-content:space-between;margin-top:8px;gap:8px}
.pc2dec-group__price{color:var(--dec-price-color,var(--pc2-price,#124dd8))}
.pc2dec-group__price-currency{font-size:var(--dec-price-currency-size,14px);margin-right:var(--dec-price-currency-gap,0px)}
.pc2dec-group__price-int{font-size:var(--dec-price-size,28px);font-weight:700}
.pc2dec-group__price-dec{font-size:14px;font-weight:400}
.pc2dec-group__price-origin{color:var(--dec-origin-price-color,#999);font-size:13px;margin-left:6px}
.pc2dec-group__shop{font-size:14px;line-height:18px;font-weight:600;color:#269636;margin-top:6px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}

/* Hero 首屏 */
.pc2dec-hero{padding:var(--dec-box-padding-top,0) var(--dec-box-padding,0) var(--dec-box-padding-bottom,0);background:var(--dec-bg-color,transparent);border-radius:var(--dec-box-radius,0)}
.pc2dec-hero__layout{display:grid;grid-template-columns:var(--dec-left-width,220px) 1fr var(--dec-right-width,260px);gap:var(--dec-gap,16px);align-items:stretch}
.pc2dec-hero__panel{background:var(--dec-panel-bg,#f5f6fa);border-radius:var(--dec-panel-radius,8px)}
.pc2dec-hero__left{background:var(--dec-left-bg,#fff);color:var(--dec-left-text-color,#333);padding:10px 0;overflow:hidden;display:flex;flex-direction:column;justify-content:flex-start}
.pc2dec-hero__cate-item{display:flex;align-items:center;gap:8px;padding:0 16px;height:calc(var(--dec-left-font-size,14px) + 14px);min-height:calc(var(--dec-left-font-size,14px) + 14px);margin-top:var(--dec-left-line-gap,3px);flex-shrink:0;cursor:pointer;font-size:var(--dec-left-font-size,14px)}
.pc2dec-hero__cate-item:first-child{margin-top:0}
.pc2dec-hero__cate-item.is-active{background:#f5f6fa;color:var(--pc2-brand,#1456f0)}
.pc2dec-hero__cate-icon{width:var(--dec-left-icon-size,18px);text-align:center;flex:0 0 var(--dec-left-icon-size,18px)}
.pc2dec-hero__cate-sep{margin:0 4px;color:#ccc}
.pc2dec-hero__center{display:flex;flex-direction:column;gap:var(--dec-gap,16px);min-width:0}
.pc2dec-hero__center-top{display:grid;grid-template-columns:1.6fr 1fr;gap:var(--dec-gap,16px)}
.pc2dec-hero__banner{position:relative;overflow:hidden;border-radius:var(--dec-banner-radius,12px);background:#eee;min-height:200px}
.pc2dec-hero__banner-track{display:flex;height:100%;transition:transform .45s ease;touch-action:pan-y}
.pc2dec-hero__banner-track.is-dragging{transition:none}
.pc2dec-hero__banner-slide{flex:0 0 100%}
.pc2dec-hero__banner-img{width:100%;height:100%;object-fit:cover;display:block;cursor:pointer}
.pc2dec-hero__banner-dots{position:absolute;left:0;right:0;bottom:10px;display:flex;gap:6px;justify-content:center}
.pc2dec-hero__banner-dot{width:8px;height:8px;border-radius:50%;background:rgba(255,255,255,.6);cursor:pointer}
.pc2dec-hero__banner-dot.is-active{background:#fff;width:20px;border-radius:4px}
.pc2dec-hero__promo-group{display:grid;grid-template-rows:1fr 1fr;gap:var(--dec-gap,16px)}
.pc2dec-hero__product-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:var(--dec-gap,16px)}
.pc2dec-hero__promo-card,.pc2dec-hero__channel-card{background:var(--dec-panel-bg,#f5f6fa);border-radius:var(--dec-card-radius,12px);padding:12px;cursor:pointer}
.pc2dec-hero__card-header{display:flex;align-items:center;gap:8px;margin-bottom:10px;min-height:20px}
.pc2dec-hero__card-title{font-size:var(--dec-title-size,14px);font-weight:700;color:var(--dec-title-color,#333);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pc2dec-hero__card-badge{color:#fff;font-size:11px;border-radius:8px;padding:2px 8px;white-space:nowrap}
.pc2dec-hero__card-products{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.pc2dec-hero__card-img-box{position:relative}
.pc2dec-hero__card-img{width:100%;aspect-ratio:1;object-fit:contain;border-radius:8px;display:block;background:#fff}
.pc2dec-hero__card-label{position:absolute;left:0;top:6px;font-size:11px;padding:2px 6px;border-radius:0 8px 8px 0}
.pc2dec-hero__card-price{margin-top:6px;color:var(--dec-price-color,var(--pc2-price,#124dd8));font-weight:600;font-size:14px}
.pc2dec-hero__right{display:flex;flex-direction:column;justify-content:flex-start;gap:var(--dec-gap,16px)}
.pc2dec-hero__user-card{padding:16px;background:var(--dec-user-card-bg,#fff);display:flex;flex-direction:column;justify-content:flex-start}
.pc2dec-hero__premium{border-radius:4px;padding:12px;color:#7a4b12;background:linear-gradient(120deg,#f7e3b8,#eed49a);cursor:pointer;display:flex;flex-direction:column;gap:2px;margin-bottom:14px}
.pc2dec-hero__premium-title{font-weight:700}
.pc2dec-hero__premium-desc{font-size:12px;opacity:.85}
.pc2dec-hero__user-top{display:flex;align-items:center;gap:12px}
.pc2dec-hero__avatar{width:48px;height:48px;border-radius:50%;object-fit:cover;background:#eee}
.pc2dec-hero__user-name{font-weight:700;font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:160px}
.pc2dec-hero__user-links{display:flex;gap:8px;font-size:12px;color:#666;margin-top:4px;align-items:center}
.pc2dec-hero__user-links .divider{width:1px;height:12px;background:#ddd}
.pc2dec-hero__assets{display:grid;grid-template-columns:repeat(3,1fr);text-align:center;margin-top:16px}
.pc2dec-hero__asset-num{font-weight:800;font-size:17px}
.pc2dec-hero__asset-label{font-size:12px;color:#999;margin-top:2px}
.pc2dec-hero__user-desc{margin-top:14px}
.pc2dec-hero__user-desc .title{font-weight:700}
.pc2dec-hero__user-desc .subtitle{font-size:12px;color:#999;margin-top:2px}
.pc2dec-hero__login-btn{display:block;text-align:center;background:var(--pc2-brand,#1456f0);color:#fff;border-radius:20px;padding:9px 0;margin-top:12px;font-size:14px}
.pc2dec-hero__actions{display:grid;grid-template-columns:repeat(4,1fr);text-align:center;margin-top:16px;font-size:12px;color:#555}
.pc2dec-hero__action-item{display:flex;flex-direction:column;gap:6px;align-items:center}
.pc2dec-hero__action-icon{font-style:normal;font-size:18px}
.pc2dec-hero__shops{padding:16px;display:flex;flex-direction:column;justify-content:flex-start}
.pc2dec-hero__shops-header{display:flex;justify-content:space-between;align-items:center}
.pc2dec-hero__shops-header .title{font-weight:700;display:flex;gap:8px;align-items:center}
.pc2dec-hero__shops-header .hot{color:#fff;font-size:11px;border-radius:8px;padding:2px 8px}
.pc2dec-hero__shops-header .more{font-size:12px;color:#666;cursor:pointer}
.pc2dec-hero__shop-list{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-top:14px;text-align:center;align-content:start;align-items:start}
.pc2dec-hero__shop-item{cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:flex-start}
.pc2dec-hero__shop-icon{width:44px;height:44px;object-fit:contain;border-radius:4px;background:#fff}
.pc2dec-hero__shop-enter{display:block;font-size:12px;margin-top:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pc2dec-hero__subcata{background:#fff;box-shadow:0 12px 32px rgba(0,0,0,.14);border-radius:0 12px 12px 0;overflow:auto}
.pc2dec-hero__sub-grid{display:grid;grid-template-columns:repeat(6,1fr);gap:14px;padding:18px}
.pc2dec-hero__sub-item{text-align:center;font-size:13px;color:#333}
.pc2dec-hero__sub-pic img{width:56px;height:56px;object-fit:contain}
.pc2dec-hero__sub-placeholder{width:56px;height:56px;background:#f5f5f5;border-radius:8px;margin:0 auto}

/* 原版独有：首屏 banner / 自定义广告 / 分类楼层 */
.pc2dec-banner-hero__row{display:grid;grid-template-columns:1fr 300px;gap:14px}
.pc2dec-banner-hero__main img{width:100%;display:block;border-radius:6px}
.pc2dec-banner-hero__rec{display:grid;grid-template-rows:repeat(3,1fr);gap:10px}
.pc2dec-banner-hero__rec img{width:100%;height:100%;object-fit:cover;border-radius:4px;display:block}
.pc2dec-banner-hero__icons{display:flex;gap:18px;justify-content:center;padding:14px 0 2px;text-align:center;font-size:13px;color:#444}
.pc2dec-banner-hero__icons p{margin:6px 0 0}
.pc2dec-custom1{display:grid;grid-template-columns:300px 1fr 1fr;gap:14px;background:#fff;border-radius:4px;padding:14px}
.pc2dec-custom1__left img{width:100%;height:100%;object-fit:cover;border-radius:4px;display:block}
.pc2dec-custom1 h4{margin:0 0 12px;font-size:16px}
.pc2dec-custom1__body{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.pc2dec-custom1__banner img{width:100%;border-radius:4px;display:block}
.pc2dec-custom1__rows{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:12px}
.pc2dec-custom1__row{display:flex;align-items:center;justify-content:space-between;gap:10px}
.pc2dec-custom1 .pro_tit{margin:0;font-size:14px;color:#222}
.pc2dec-custom1 .pro_sub_tit{margin:4px 0 0;font-size:12px;color:#999}
.pc2dec-custom1__life{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:12px}
.pc2dec-custom1__life a{position:relative;display:block}
.pc2dec-custom1__life img{width:100%;border-radius:4px;display:block}
.pc2dec-custom1__life .shp_p{position:absolute;left:10px;bottom:22px;margin:0;color:#fff;font-size:13px;text-shadow:0 1px 4px rgba(0,0,0,.4)}
.pc2dec-custom1__life .go{bottom:6px;font-weight:700}
.pc2dec-custom2{display:grid;grid-template-columns:1.7fr 1fr;gap:14px}
.pc2dec-custom2__main{display:grid;grid-template-columns:316px 1fr;gap:14px;border-radius:12px;padding:14px;color:#fff}
.pc2dec-custom2__left img{width:316px;height:450px;object-fit:cover;border-radius:4px;display:block}
.pc2dec-custom2__links{list-style:none;display:flex;flex-wrap:wrap;gap:8px;margin:12px 0 0;padding:0}
.pc2dec-custom2__links a{background:rgba(255,255,255,.18);color:#fff;font-size:12px;border-radius:12px;padding:4px 12px;display:inline-block}
.pc2dec-custom2__center{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.pc2dec-custom2__col{display:flex;flex-direction:column;gap:12px}
.pc2dec-custom2 .pro_shoppe,.pc2dec-custom2 .global_shoppe{background:#fff;border-radius:4px;padding:12px;color:#222;flex:1}
.pc2dec-custom2 .pro_tit{margin:0;font-size:14px}
.pc2dec-custom2 .pro_sub_tit{margin:4px 0 8px;font-size:12px;color:#999}
.pc2dec-custom2 .img{width:100%;border-radius:8px;display:block}
.pc2dec-custom2__cats{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:1fr 1fr;gap:12px}
.pc2dec-custom2__cats li{background:#fff;border-radius:4px;padding:12px}
.pc2dec-floor{background:#fff;border-radius:4px;overflow:hidden}
.pc2dec-floor__tit{display:flex;align-items:center;justify-content:space-between;padding:12px 16px;color:#fff}
.pc2dec-floor__tit h4{margin:0;font-size:17px}
.pc2dec-floor__tit a{color:#fff}
.pc2dec-floor__keywords{list-style:none;display:flex;gap:6px;margin:0;padding:0;font-size:13px}
.pc2dec-floor__body{display:grid;grid-template-columns:280px 1fr;min-height:320px}
.pc2dec-floor__slider{position:relative;overflow:hidden}
.pc2dec-floor__slide{position:absolute;inset:0;padding:18px;transition:opacity .5s}
.pc2dec-floor__slide .caption{font-size:16px;font-weight:700;margin:0}
.pc2dec-floor__slide .sub_tit{color:#888;font-size:13px;margin:6px 0 12px}
.pc2dec-floor__slide img{width:100%;border-radius:4px;display:block}
.pc2dec-floor__dots{position:absolute;left:0;right:0;bottom:12px;display:flex;gap:6px;justify-content:center;z-index:2}
.pc2dec-floor__dots span{width:8px;height:8px;border-radius:50%;background:#d5d8de;cursor:pointer}
.pc2dec-floor-wide{display:grid;grid-template-columns:260px 1fr 280px;background:#fff;border-radius:4px;overflow:hidden}
.pc2dec-floor-wide__left{padding:18px;color:#fff;text-align:center}
.pc2dec-floor-wide__left h4{margin:0;font-size:18px}
.pc2dec-floor-wide__left a{color:#fff}
.pc2dec-floor-wide__en{opacity:.85;font-size:13px}
.pc2dec-floor-wide__comment{margin-top:14px;text-align:left;font-size:13px}
.pc2dec-floor-wide__comment ul{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}
.pc2dec-floor-wide__center{padding:14px}
.pc2dec-floor-wide__keywords{list-style:none;display:flex;flex-wrap:wrap;gap:8px;margin:0 0 12px;padding:0;font-size:13px;color:#666}
.pc2dec-floor-wide__goods{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}
.pc2dec-floor-wide__hot{padding:14px;border-left:1px solid #f0f0f0}
.pc2dec-floor-wide__hot-tit{font-weight:700;margin:0 0 12px}
.pc2dec-floor-wide__rank{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:12px}
.pc2dec-floor-wide__rank a{display:flex;gap:10px;align-items:center}
.pc2dec-floor-wide__rank img{width:60px;height:60px;object-fit:cover;border-radius:8px}
/* 热门商品标题对齐商品分组基准：2 行 line-height 1.5 + min-height 3em 占满，短标题不塌、价格行不跳 */
.pc2dec-floor-wide__rank .pro_name{font-size:13px;line-height:1.5;min-height:3em;color:#333;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.pc2dec-special-swiper{position:relative;height:270px;margin-top:10px}
.pc2dec-special-swiper__slide{position:absolute;left:50%;transform:translateX(-50%);transition:all .4s;text-align:center}
.pc2dec-special-swiper__slide .caption{margin:0;font-weight:700;color:#fff}
.pc2dec-special-swiper__slide .sub_tit{margin:4px 0 8px;font-size:12px;color:rgba(255,255,255,.85)}
.pc2dec-special-swiper__slide img{border-radius:4px;object-fit:cover}
.pc2dec-special-swiper__nav{display:flex;justify-content:center;gap:16px;align-items:center;margin-top:6px;font-size:13px}
.pc2dec-special-swiper__nav .prev_btn,.pc2dec-special-swiper__nav .next_btn{cursor:pointer;width:24px;height:24px;border-radius:50%;background:rgba(255,255,255,.25);display:flex;align-items:center;justify-content:center}
.pc2dec-simple{background:#fff;border-radius:4px;padding:16px}
.pc2dec-simple__head{display:flex;justify-content:space-between;align-items:center;margin-bottom:14px}
.pc2dec-simple__tit{font-size:19px;font-weight:700}
.pc2dec-simple__more{font-size:13px;color:#666;display:inline-flex;align-items:center;gap:2px}
.pc2dec-simple__content{display:grid;gap:14px}
.pc2dec-simple__content--with-left{grid-template-columns:230px 1fr;gap:12px}
.pc2dec-simple__content--with-left .pc2dec-simple__pic img{height:210px;aspect-ratio:auto;object-fit:contain}
.pc2dec-simple__left img{width:100%;height:100%;object-fit:cover;border-radius:4px;display:block}
.pc2dec-simple__goods{display:grid;grid-template-columns:repeat(4,1fr);gap:14px}
.pc2dec-simple__item{display:block}
.pc2dec-simple__pic img{width:100%;aspect-ratio:1;object-fit:cover;border-radius:4px;display:block;background:#fafafa}
/* 标题对齐商品分组基准：2 行 line-height 1.5 + min-height 3em 占满；描述定高 18 占位，无描述留空行 */
.pc2dec-simple__name{font-size:14px;margin-top:8px;min-height:3em;overflow:hidden;line-height:1.5;color:#222;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.pc2dec-simple__desc{font-size:12px;color:#999;height:18px;line-height:18px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.pc2dec-simple__price-box{display:flex;align-items:baseline;gap:6px;margin-top:4px}
.pc2dec-pro-wrap .pro_tit{margin:0;font-size:14px;color:#222}
.pc2dec-pro-wrap .pro_sub_tit{margin:4px 0 8px;font-size:12px;color:#999}
.pc2dec-pro-wrap img{width:100%;border-radius:8px;display:block}
.pc2dec-pro-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;padding:14px}
`;
