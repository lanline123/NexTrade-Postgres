/**
 * PC 装修模块 · pc-image-ad（Step 3 模块化：def 逐字拆自 PcDecorateEditor.tsx NEW_MODULE_DEFS（源行 610–655），合并线统一接线）
 */

import type { ModuleDef, PicItem } from '../../contract/pcModuleContract';
import { containerFields, demoPic, DEMO_PIC_1, DEMO_PIC_2, registerPcModule, standardFrame, standardTitle } from '../../contract/pcModuleContract';

const def: ModuleDef = {
  type: 'pc-image-ad', label: '图片广告', group: '图片与轮播',
  defaults: () => ({
    picType: 1,
    picList: [demoPic('1', DEMO_PIC_1, '演示图片1', '广告位1'), demoPic('2', DEMO_PIC_2, '演示图片2', '广告位2')],
    swiperPreView: 1, swiperPageColor: '#333333', imgPadding: 0, picPageType: 1, picRadioStyle: 1, isFluxWidth: 0,
    frame: standardFrame(),
    title: standardTitle(),
  }),
  settings: [
    { kind: 'radio', key: 'picType', label: '图片排版', section: '图片排版', hideLabel: true, iconRadio: true,
      // 原版 pc-image-ad/Settings.vue：el-radio-button 内为 ico-decorate 图标 + el-tooltip 文案；
      // 现走共享 TemplateIconRadio，图标改用其 TemplatePictogram 图谱名（与 H5 imageAd
      // 同字段同值口径一致：1 一行一个 up2end / 2 轮播 carousel / 5 一行两个 cuberow /
      // 6 一行三个 cuberow2 / 7 一行四个 cuberow1）
      optionIcons: { 1: 'up2end', 2: 'carousel', 5: 'cuberow', 6: 'cuberow2', 7: 'cuberow1' },
      options: [
        { label: '单列', value: 1 },
        { label: '轮播海报', value: 2 },
        { label: '双列', value: 5 },
        { label: '三列', value: 6 },
        { label: '四列', value: 7 },
      ] },
    { kind: 'picList', key: 'picList', label: '广告图片', section: '广告图片', hideLabel: true, picAddText: '添加图片',
      // 原版按 picType 显示不同提示文案（仅一行一个 / 轮播两种布局有提示）
      hintFor: (m) => {
        const picType = Number(m.picType);
        const size = picType === 2 ? '建议宽度至少 1500 px，图片高度保持一致。'
          : picType === 1 ? '建议宽度 1500 px，高度自适应。' : '';
        return `${size}长按卡片拖动排序，点击卡片编辑图片标题与链接。`;
      } },
    { kind: 'radio', key: 'picPageType', label: '指示器', section: '轮播设置', iconRadio: true, showIf: (m) => Number(m.picType) === 2,
      // 原版：el-radio-button + ico-decorate icon-dec-indicator-1/2/3 + el-tooltip「样式一/二/三」；
      // 图谱名 indicator-1/2/3 与 H5 imageAd 同字段同口径
      optionIcons: { 1: 'indicator-1', 2: 'indicator-2', 3: 'indicator-3' },
      options: [{ label: '样式一', value: 1 }, { label: '样式二', value: 2 }, { label: '样式三', value: 3 }] },
    { kind: 'color', key: 'swiperPageColor', label: '指示器颜色', section: '轮播设置', resetValue: '#333333', showIf: (m) => Number(m.picType) === 2 },
    { kind: 'select', key: 'swiperPreView', label: '每屏图片', section: '轮播设置', options: [1, 2, 3, 4].map((n) => ({ label: `${n} 张`, value: n })), showIf: (m) => Number(m.picType) === 2 },
    { kind: 'slider', key: 'imgPadding', label: '图片边距', section: '图片样式', max: 30 },
    { kind: 'radio', key: 'picRadioStyle', label: '图片边角', section: '图片样式', options: [{ label: '直角', value: 1 }, { label: '圆角', value: 2 }] },
    { kind: 'switch', key: 'isFluxWidth', label: 'PC 端通宽', section: '图片样式' },
    { kind: 'title', key: 'title', label: '标题设置', titleHideMoreType: true },
    // 原版 ModuleContainerSettings hide-horizontal-spacing：通宽排版时隐藏"左右边距"
    ...containerFields().map((f) =>
      f.key === 'frame.boxPadding' ? { ...f, showIf: (m: Record<string, any>) => Number(m.isFluxWidth) !== 1 } : f),
  ],
  summary: (m) => `模板${m.picType} · ${((m.picList || []) as PicItem[]).length} 图`,
};

registerPcModule(def);
export default def;
