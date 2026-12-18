'use client';

/**
 * pc-cat-product-simple（原版独有分类楼层·简约）：products 取数配置
 * （catProductSimpleConfig 归一）、title、moreLink、baseStyle=2 左大图 +
 * 右侧商品网格；无商品整块隐藏。
 */
import { catProductSimpleConfig } from '../contract';
import { FormatPrice, navHref, picSrc, urlFormat, useDecorateProductList, type ModuleProps } from '../shared';

export function CatProductSimple({ module, initialData }: ModuleProps) {
  const config = catProductSimpleConfig(module);
  const { products } = useDecorateProductList(config, 4, module.shopId, initialData);
  const titleRaw = module.title;
  const titleText =
    typeof titleRaw === 'string'
      ? titleRaw
      : Number(titleRaw?.showTitle ?? 1) === 0
        ? ''
        : titleRaw?.titleText || titleRaw?.title || '';
  const baseStyle = Number(module.baseStyle);
  const pics: any[] = module.picList || [];
  const firstPic = pics[0];

  if (!products.length) return null;

  return (
    <div className="pc2dec-simple">
      <div className="pc2dec-simple__head">
        <div className="pc2dec-simple__tit">{titleText}</div>
        <a className="pc2dec-simple__more" href={navHref(module.moreLink) || '#'} target="_blank" rel="noreferrer">
          更多
          <svg width="15" height="17" viewBox="0 0 1024 1024">
            <path
              d="M329.354 820.029c-6.006 6.002-9.38 14.144-9.38 22.635s3.374 16.633 9.38 22.635c12.508 12.483 32.761 12.483 45.269 0l341.333-340.821c6.003-5.994 9.376-14.13 9.376-22.613s-3.373-16.619-9.376-22.613l-341.333-341.888c-12.508-12.483-32.761-12.483-45.269 0-6.006 6.002-9.38 14.144-9.38 22.635s3.374 16.633 9.38 22.635l318.72 319.232-318.72 318.165z"
              fill="#000000"
              fillOpacity="0.2"
            />
          </svg>
        </a>
      </div>
      <div className={`pc2dec-simple__content${baseStyle === 2 ? ' pc2dec-simple__content--with-left' : ''}`}>
        {baseStyle === 2 ? (
          <div className="pc2dec-simple__left">
            {firstPic ? (
              <a href={navHref(firstPic.picLink) || '#'} target="_blank" rel="noreferrer">
                <img src={picSrc(firstPic)} alt={titleText} />
              </a>
            ) : null}
          </div>
        ) : null}
        <div className="pc2dec-simple__goods">
          {products.map((item: any) => (
            <a className="pc2dec-simple__item" key={item.productId} href={urlFormat({ path: 'product', seoLink: item.seoLink, sn: item.productSn })} target="_blank" rel="noreferrer">
              <div className="pc2dec-simple__pic">
                <img src={picSrc(item)} alt={item.productName || ''} />
              </div>
              <div className="pc2dec-simple__name">{item.productName}</div>
              {/* 描述定高占位：无描述留空行（同商品模块 brief 口径，productBrief 优先、brief 回退） */}
              <div className="pc2dec-simple__desc" aria-hidden={!(item.productBrief || item.brief) ? true : undefined}>
                {item.productBrief || item.brief || ''}
              </div>
              <div className="pc2dec-simple__price-box">
                <FormatPrice value={item.productPrice} fontSize="16px" />
                {item.marketPrice && Number(item.marketPrice) > 0 ? <FormatPrice value={item.marketPrice} displayPrice /> : null}
              </div>
            </a>
          ))}
        </div>
      </div>
    </div>
  );
}
