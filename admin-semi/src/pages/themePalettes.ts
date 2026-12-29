// 编号用于保存和导入，展示顺序可按色系调整。
function shade(hex: string, amount: number) {
  const target = amount < 0 ? 0 : 255;
  const channels = [1, 3, 5].map(i => {
    const value = parseInt(hex.slice(i, i + 2), 16);
    return Math.round(value + (target - value) * Math.abs(amount)).toString(16).padStart(2, '0');
  });
  return '#' + channels.join('').toUpperCase();
}

function palette(themeId: number, name: string, buy: [string, string], cart: [string, string],
  price: string, tagBg: string, tagText: string, promo = buy) {
  const [start, main] = buy;
  const [cartStart, vice] = cart;
  const white = '#FFFFFF';
  return { themeId, name, vars: {
    '--general': main,
    '--main-bg': main,
    '--main-bg-gradient': start,
    '--main-text': white,
    '--vice-bg': vice,
    '--vice-text': white,
    '--product-cart-bg': `linear-gradient(to right, ${cartStart}, ${vice})`,
    '--product-buy-bg': `linear-gradient(to right, ${start}, ${main})`,
    '--product-cart-text': white,
    '--product-cart-border': 'none',
    '--icon': promo[1],
    '--price': price,
    '--tag-text': tagText,
    '--tag-bg': tagBg,
    '--primary-light-3': shade(main, 0.3),
    '--primary-light-5': shade(main, 0.5),
    '--primary-light-7': shade(main, 0.7),
    '--primary-light-8': shade(main, 0.8),
    '--primary-light-9': shade(main, 0.9),
    '--primary-dark-2': shade(main, -0.2),
    '--ump-main-bg': promo[1],
    '--ump-main-text': white,
    '--ump-vice-bg': tagBg,
    '--ump-vice-text': tagText,
    '--ump-icon': promo[1],
    '--ump-price': price,
    '--ump-tag-text': tagText,
    '--ump-tag-bg': tagBg,
    '--ump-coupon-bg': shade(tagBg, 0.55),
    '--ump-border': shade(tagText, 0.72),
    '--ump-start-bg': promo[0],
    '--ump-end-bg': promo[1],
  } };
}

// 购买与加购渐变、价格、标签底色与文字。促销条默认沿用购买渐变。
export const THEME_PALETTES = [
  palette(1, '晴海远帆', ['#376DE2', '#2349B8'], ['#219AC1', '#147AA8'], '#2255BE', '#E1F1FF', '#23548F'),
  palette(7, '雨过天青', ['#138984', '#086462'], ['#47AB92', '#218976'], '#08756C', '#DCF5ED', '#146453'),
  palette(12, '月下紫藤', ['#8258CA', '#5936A1'], ['#AC71BD', '#8553AA'], '#7842AD', '#F1E8FC', '#66368C'),
  palette(4, '蔷薇晨露', ['#D6447A', '#AD2458'], ['#E57586', '#C84F70'], '#C4265D', '#FFE6EE', '#A02752'),
  palette(2, '海棠映霞', ['#E8384B', '#C31936'], ['#F4754D', '#DC493A'], '#D62436', '#FFE7E3', '#A92C28'),
  palette(13, '朱砂描金', ['#B42B2D', '#83172A'], ['#C18A41', '#A76624'], '#B52529', '#F9EBD6', '#864820'),
  palette(3, '柿子初红', ['#E95F21', '#C43A13'], ['#F28A31', '#DB601D'], '#D04416', '#FFE8D9', '#A03813'),
  // 原版橙光流金的主辅色独立于按钮渐变端点，保留已发布的完整色值。
  { themeId: 14, name: '橙光流金', vars: {
    '--general': '#EC6629',
    '--main-bg': '#EC6629',
    '--main-bg-gradient': '#EF843C',
    '--main-text': '#FFFFFF',
    '--vice-bg': '#F5BA5E',
    '--vice-text': '#FFFFFF',
    '--product-cart-bg': 'linear-gradient(to right, #F6C76D, #F2AD50)',
    '--product-buy-bg': 'linear-gradient(to right, #EF843C, #EC5F31)',
    '--product-cart-text': '#FFFFFF',
    '--product-cart-border': 'none',
    '--icon': '#EC6629',
    '--price': '#E45720',
    '--tag-text': '#B94815',
    '--tag-bg': '#FFF1E6',
    '--primary-light-3': '#F29469',
    '--primary-light-5': '#F6B394',
    '--primary-light-7': '#F9D1BF',
    '--primary-light-8': '#FBE0D4',
    '--primary-light-9': '#FDF0EA',
    '--primary-dark-2': '#BD5221',
    '--ump-main-bg': '#EC6629',
    '--ump-main-text': '#FFFFFF',
    '--ump-vice-bg': 'linear-gradient(to right, #F6C76D, #F2AD50)',
    '--ump-vice-text': '#FFFFFF',
    '--ump-icon': '#EC6629',
    '--ump-price': '#E45720',
    '--ump-tag-text': '#B94815',
    '--ump-tag-bg': '#FFF1E6',
    '--ump-coupon-bg': '#FFFAF3',
    '--ump-border': '#FAD6AE',
    '--ump-start-bg': '#EF843C',
    '--ump-end-bg': '#EC5F31',
  } },
  palette(16, '桂花蜜橙', ['#D68016', '#B4520E'], ['#D49C36', '#B0771E'], '#BC570C', '#FFF0CB', '#87500C'),
  palette(10, '琥珀拿铁', ['#95613F', '#693B2B'], ['#BC906B', '#986749'], '#994B27', '#F7EADC', '#75432D'),
  palette(9, '青梅煎茶', ['#729128', '#466816'], ['#A0A438', '#788622'], '#56751D', '#EEF3D6', '#495F16'),
  palette(8, '松间听泉', ['#207650', '#0C483E'], ['#529882', '#307865'], '#146C4D', '#E0F1E7', '#20583F'),
  palette(17, '蓝湾落日', ['#236591', '#123D67'], ['#DD6C44', '#C54C2A'], '#BF4827', '#FFE9D9', '#903A20', ['#DD6C44', '#C54C2A']),
  palette(6, '曜夜流金', ['#383434', '#171619'], ['#C19446', '#9B6B26'], '#A36519', '#F9EED4', '#79501A', ['#B78839', '#96601C']),
  palette(18, '桑葚玫瑰', ['#903761', '#5E2049'], ['#C56B78', '#A44A61'], '#A62E59', '#F9E4ED', '#79234C'),
  palette(5, '墨岩赤焰', ['#424958', '#232A38'], ['#E65647', '#C43332'], '#D2372C', '#FFE5DE', '#A32C22', ['#E65647', '#C43332']),
  palette(11, '星河银灰', ['#344766', '#18253E'], ['#8394AB', '#5D6F8A'], '#354F78', '#E7EDF6', '#374B69'),
  palette(15, '暮云鎏金', ['#5F6072', '#454655'], ['#C1A47D', '#AA8961'], '#D9551B', '#FDEDE4', '#A44114', ['#EE7B39', '#E96528']),
];
