import { useEffect, useRef, useState } from 'react';
import { View } from '@tarojs/components';
import DetailBody from './DetailBody';
import {
  cardDefaults as config,
  detailPresets,
  makeBlocks,
} from '../../../../shared/product-detail/layout';
import ProductNav from './src/productNav';
import ProductImgDecorate from './src/productImgDecorate';
import ProductTitleInfo from './src/productTitleInfo';
import DescriptionCard from './src/descriptionCard';
import ProductActionBar from './components/ProductActionBar';
import Specification from '@/components/product/specification';
import './index.scss';

const style = {
  '--product-page-bg': config.backgroundColor,
  '--product-content-bg': '#fff',
  '--product-title-color': config.titleColor,
  '--product-price-color': config.priceColor,
  '--product-market-price-color': config.marketPriceColor,
  '--general': '#eb6d31',
  '--main-bg': '#eb6d31',
  '--main-text': 'white',
  paddingBottom: '82px',
  background: config.backgroundColor,
  minHeight: '100vh',
};
const anchors = ['.product-area', '.pd-detail-tabs'];
function Body({ draft }) {
  const { item: product, attrList, skuList, picList, serviceList, descArr } = draft;
  const [target, setTarget] = useState({ id: 0 }),
    [selected, setSelected] = useState(0),
    [top, setTop] = useState(0),
    [detail, setDetail] = useState(true),
    [star, setStar] = useState(false);
  const spec = useRef(null);
  const [width, resize] = useState(window.innerWidth);
  useEffect(() => {
    const onResize = () => resize(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  const sku =
    skuList.find((s) => s.skuId === selected) || skuList.find((s) => s.isDefault) || skuList[0];
  const stock = sku?.skuStock ?? product.productStock,
    price = sku?.skuPrice ?? product.productPrice,
    market = sku?.marketPrice ?? product.marketPrice;
  const buy = () => spec.current?.handleShowPopup();
  const data = { product, attrList, serviceList, promotionList: [], shopInfo: {}, shopId: -1 };
  const blocks = makeBlocks(
    detailPresets[0].keys.filter(
      (key) =>
        !['coupon', 'activity', 'review', 'questions', 'afterSale', 'recommend'].includes(key),
    ),
  );
  useEffect(() => {
    const scroll = () =>
      setTop(
        Math.round(-document.querySelector('.product-detail-page').getBoundingClientRect().top),
      );
    document.addEventListener('scroll', scroll, true);
    window.showSpecs = (id) => {
      setTarget({ id });
      buy();
    };
    return () => document.removeEventListener('scroll', scroll, true);
  }, []);
  const prev = useRef({ key: draft.skuKey, target, defaultId: draft.defaultSkuId });
  const requestSku =
    prev.current.target !== target
      ? target.id
      : prev.current.defaultId !== draft.defaultSkuId
        ? draft.defaultSkuId
        : selected;
  useEffect(() => {
    if (prev.current.key !== draft.skuKey || prev.current.target !== target)
      spec.current?.refresh();
    prev.current = { key: draft.skuKey, target, defaultId: draft.defaultSkuId };
  }, [draft.skuKey, target]);
  return (
    <View className="product-detail-page product-detail-page--A1 pd-cards" style={style}>
      <ProductNav
        cards
        floating={top < 55}
        modelValue={top}
        anchors={anchors}
        layoutStyle="A1"
        activeModule={
          document.querySelector('.pd-detail-tabs')?.getBoundingClientRect().top < 70
            ? anchors[1]
            : anchors[0]
        }
        event={(s) => window.gotoProduct(s)}
      />
      <View className="productDetail-content productDetail-content--vortmall">
        <DetailBody
          cards
          preview
          blocks={blocks}
          config={config}
          style="A1"
          data={data}
          sku={sku?.skuData?.map((x) => x.value).join(' ') || '默认规格'}
          onSku={buy}
          image={
            <View className="product-area-wrapper">
              <View className="product-area">
                {picList.length ? (
                  <ProductImgDecorate
                    key={draft.galleryKey + width}
                    cards
                    imageMargin={0}
                    imageMode={2}
                    productInfo={product}
                    picList={picList}
                    videoList={[]}
                    productStock={stock}
                    detailLoaded
                  />
                ) : (
                  <View
                    style={{
                      height: '185px',
                      display: 'grid',
                      placeItems: 'center',
                      color: '#95a2b7',
                      fontSize: '14px',
                    }}
                  >
                    添加商品主图
                  </View>
                )}
              </View>
            </View>
          }
          price={
            <ProductTitleInfo
              samplePreview
              productPrice={price}
              productStock={stock}
              productOriginPrice={market}
              productInfo={{
                ...product,
                productId: 0,
                marketPrice: market,
                isInquiry: sku?.isInquiry || product.isInquiry,
              }}
              displayMode="price"
              layoutStyle="A1"
              priceColor={config.priceColor}
              marketPriceColor={config.marketPriceColor}
              soldCount={product.virtualSales}
              promotionList={[]}
            />
          }
          description={
            <View className="product-detail-area">
              <DescriptionCard
                modelValue={detail}
                onUpdateModelValue={setDetail}
                productType={product.productType}
                descArr={descArr}
                productId={1}
              />
            </View>
          }
        />
      </View>
      <ProductActionBar
        cards
        showService
        collected={star}
        onCollect={() => setStar(!star)}
        product={product}
        shopInfo={{}}
        productStock={stock}
        type=""
        detailLoaded
        cartCount={0}
        productId="1"
        layoutStyle="A1"
        decorateConfig={config}
        onShowSpecification={buy}
      />
      <Specification
        skuId={requestSku}
        ref={spec}
        purchaseSheet
        productId={1}
        type=""
        layoutStyle="A1"
        decorateConfig={config}
        onSendValue={(d) => {
          if (d.productSkuId) setSelected(d.productSkuId);
        }}
      />
    </View>
  );
}
export default function Page() {
  const [draft, update] = useState(null);
  useEffect(() => {
    window.renderProduct = (d) => {
      window.liveProduct = d;
      update(d);
    };
    window.booted?.();
  }, []);
  return draft ? <Body key={draft.editKey} draft={draft} /> : null;
}
