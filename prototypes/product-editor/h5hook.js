// The iframe runs offline. Disable access to live checkout, login and navigation.
const notify = () => window.showHint?.('这是本地预览，不会发起交易或跳转商城');
document.addEventListener(
  'click',
  (e) => {
    const block = e.target.closest(
      '.nav-left,.nav-collect,.nav-more,.product-action-icons .label:not(:has(.pd-star)),.sku-popup-footer,.purchase-address,a,.pd-related-item',
    );
    if (block) {
      e.stopImmediatePropagation();
      e.preventDefault();
      notify();
      return;
    }
    const id = e.target.closest('[data-detail-block]')?.dataset.detailBlock;
    if (
      !e.target.closest('.tig-popup,.specification,.product-service-sheet') &&
      ['title', 'price', 'brief', 'delivery'].includes(id)
    )
      window.jumpTo?.(id);
  },
  true,
);
window.gotoProduct = (s, behavior = 'smooth') => {
  const el = document.querySelector(s);
  if (!el) return;
  const box = document.querySelector('.taro_page');
  const area = box && box.scrollHeight > box.clientHeight + 1 ? box : document.scrollingElement;
  const y = s === '.product-area' ? 0 : area.scrollTop + el.getBoundingClientRect().top - 51;
  area.scrollTo({ top: y, behavior });
};
window.gotoImage = (index) => {
  const sw = document.querySelector('.decorate-swiper .swiper-container,.decorate-swiper .swiper');
  const api = sw?.swiper;
  if (api?.slideToLoop) api.slideToLoop(index);
  else if (api?.slideTo) api.slideTo(index + 1);
  else document.querySelector('.decorate-swiper')?.setAttribute('current', String(index));
};

window.process = { env: { NODE_ENV: 'production', TARO_ENV: 'h5' } };
for (const method of ['replaceState', 'pushState']) {
  const original = history[method].bind(history);
  history[method] = (data, title, url) =>
    original(data, title, url?.includes('#') ? 'about:srcdoc#' + url.split('#')[1] : undefined);
}
