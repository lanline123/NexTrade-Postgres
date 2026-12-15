import React, { useEffect, useState } from 'react';
import {
  Card,
  Row,
  Col,
  Button,
  Tabs,
  TabPane,
  Input,
  TextArea,
  InputNumber,
  Tag,
  Typography,
  Modal,
  Table,
  Spin,
  Space,
  Switch,
  Toast,
  Radio,
  RadioGroup,
  ColorPicker,
  Popconfirm,
} from '@douyinfe/semi-ui';
import { apiGet, apiPost } from '../api';
import { useI18n } from '../i18n';
import ListPage from '../framework/ListPage';
import { IconInfoCircle } from '@douyinfe/semi-icons';
import OptionSelectModal from '../components/OptionSelectModal';
import TemplateImportModal from '../components/TemplateImportModal';
import { LinkField, type LinkValue } from '../components/LinkPicker';
import { scheduleMobileEmbedPrefetch } from '../components/decorate/prefetchMobileEmbed';
import ImageUploader from '../components/ImageUploader';
import ColorField from '../components/ColorField';
import { toColorPickerValue } from '../utils/colorValue';
import type { ColumnConfig } from '../framework/types';
import { THEME_PALETTES } from './themePalettes';

const { Text, Title } = Typography;

function formatDecorateTime(value: any): string {
  if (value === undefined || value === null || value === '') return '--';
  const raw = Number(value);
  const date = Number.isFinite(raw)
    ? new Date(raw > 1e12 ? raw : raw * 1000)
    : new Date(String(value));
  if (Number.isNaN(date.getTime())) return String(value);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/* =========================================================================
 * 1. ThemeStyle (decorate0 主题风格)
 * 契约对齐: java/view/admin/src/views/decorate/themeStyle/Info.vue
 * ========================================================================= */
type ThemeVars = Record<string, string>;

const paletteVars = (item: Record<string, any>): ThemeVars => {
  const { themeId: _themeId, check: _check, ...vars } = item;
  return vars as ThemeVars;
};

function buildCustomVars(main: string, vice: string): ThemeVars {
  return {
    '--general': main,
    '--main-bg': main,
    '--main-bg-gradient': main,
    '--main-text': '#ffffff',
    '--vice-bg': vice,
    '--vice-text': main,
    '--icon': main,
    '--price': main,
    '--tag-text': main,
    '--tag-bg': vice,
    '--primary-light-3': main,
    '--primary-light-5': main,
    '--primary-light-7': vice,
    '--primary-light-8': vice,
    '--primary-light-9': vice,
    '--primary-dark-2': main,
    '--ump-main-bg': main,
    '--ump-main-text': '#ffffff',
    '--ump-vice-bg': vice,
    '--ump-vice-text': main,
    '--ump-icon': main,
    '--ump-price': main,
    '--ump-tag-text': main,
    '--ump-tag-bg': vice,
    '--ump-coupon-bg': '#ffffff',
    '--ump-border': vice,
    '--ump-start-bg': main,
    '--ump-end-bg': main,
  };
}

/* -------------------------------------------------------------------------
 * 主题风格预览（对齐原版 themeStyle/Info.vue 右侧「预览效果」构成）
 * 原版：三张 225×460 样机卡（商品详情 info / 购买规格 buy / 结算 check），
 * 底图为原版 admin 打包资源 temp1/2/3.jpg（真实页面截图），着色元素以绝对
 * 定位 + scale 变换叠加在截图对应位置上。截图未随原版源码快照提供
 * （快照仓与本机原版树均无 src/style/images 目录），故底图以同尺寸骨架
 * 样机（灰阶块/线示意页面结构）替代，叠加元素的坐标、缩放、字号与取色
 * 映射与原版逐项一致；日后找回原图，把骨架层换回 background-image 即可。
 * 取色映射（原版实证）：价格/配送文案/商品介绍/积分/余额 = --price；
 * 促销签与「加入购物车」= --vice-bg/--vice-text；角标与主按钮 = --main-bg/
 * --main-text；规格签 = 文字 --general + 描边 --main-bg + 底 #f7f8fa；
 * 「自营」签 = #fff 字 + --main-bg 底；库存「充足」恒 #39bf3e（原版写死）。
 * 示例数值与原版同：价格 ¥395.00（priceFormat(395)）、积分 6666、
 * 余额 29999、结算合计 ¥231.10（priceFormat(231.1)）。
 * ------------------------------------------------------------------------- */
function ThemePreview({ vars }: { vars: ThemeVars }) {
  const { t } = useI18n();
  const price: React.CSSProperties = { color: vars['--price'] };
  const main: React.CSSProperties = { color: vars['--main-text'], background: vars['--main-bg'] };
  const vice: React.CSSProperties = { color: vars['--vice-text'], background: vars['--vice-bg'] };
  const card: React.CSSProperties = {
    width: 225,
    height: 460,
    border: '1px solid #e0e0e0',
    position: 'relative',
    overflow: 'hidden',
    background: '#fff',
    flexShrink: 0,
  };
  const block: React.CSSProperties = { position: 'absolute', background: '#eef0f3' };
  const line = (width: number): React.CSSProperties => ({ position: 'absolute', height: 9, width, background: '#eceef1' });
  const overlay: React.CSSProperties = { position: 'absolute', display: 'flex', whiteSpace: 'nowrap' };
  const text: React.CSSProperties = { fontSize: 12 };
  const specChip: React.CSSProperties = {
    ...text,
    border: `0.78px solid ${vars['--main-bg']}`,
    color: vars['--general'],
    background: '#f7f8fa',
    padding: '5.45px 9.35px',
    borderRadius: 3.12,
    fontWeight: 500,
  };
  const pillBar = (right: number): React.CSSProperties => ({
    ...overlay,
    bottom: 4,
    right,
    borderRadius: 27,
    overflow: 'hidden',
    transform: 'scale(0.6667)',
    transformOrigin: 'bottom right',
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
      {/* 卡一 · 商品详情（原版 .card.info / temp1） */}
      <div style={card}>
        <div style={{ ...block, top: 0, left: 0, right: 0, height: 240, background: '#f2f3f5' }} />
        <div style={{ ...block, top: 84, left: 77, width: 72, height: 72, background: '#e2e5ea' }} />
        <div style={{ ...line(170), left: 12, top: 274 }} />
        <div style={{ ...line(120), left: 12, top: 292 }} />
        <div style={{ ...line(150), left: 12, top: 318 }} />
        <div style={{ ...block, left: 14, top: 350, width: 12, height: 12, background: '#e8eaed' }} />
        <div style={{ position: 'absolute', left: 12, right: 12, top: 408, height: 1, background: '#f0f0f0' }} />
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 40, background: '#fff', borderTop: '1px solid #f0f0f0' }} />
        <div style={{ ...block, left: 14, bottom: 11, width: 18, height: 18, borderRadius: '50%', background: '#fff', border: '1px solid #e8eaed' }} />
        <div style={{ ...block, left: 44, bottom: 11, width: 18, height: 18, borderRadius: '50%', background: '#fff', border: '1px solid #e8eaed' }} />

        <div style={{ ...overlay, left: 9, top: 245, transform: 'scale(0.8333)', transformOrigin: 'top left' }}>
          <span style={{ ...text, ...price, fontWeight: 700 }}>¥395.00</span>
        </div>
        <div style={{ ...overlay, left: 40, top: 350, transform: 'scale(0.5)', transformOrigin: 'top left' }}>
          <span style={{ ...text, ...price, fontWeight: 500 }}>{t('由本系统配送并提供售后服务')}</span>
        </div>
        <div style={{ ...overlay, left: 32, top: 385, gap: 8, transform: 'scale(0.5)', transformOrigin: 'top left' }}>
          <span style={{ ...text, ...vice, padding: '4px 12px' }}>{t('9折')}</span>
          <span style={{ ...text, ...vice, padding: '4px 12px' }}>{t('满100-10')}</span>
          <span style={{ ...text, ...vice, padding: '4px 12px' }}>{t('满300-40')}</span>
        </div>
        <div style={{ ...overlay, left: 40, top: 418, transform: 'scale(0.625)', transformOrigin: 'top left' }}>
          <span style={{ ...text, ...price, fontWeight: 500 }}>{t('商品介绍')}</span>
        </div>
        <div style={{ ...overlay, left: 54, top: 433, transform: 'scale(0.5833)', transformOrigin: 'top left' }}>
          <span style={{ ...text, ...main, padding: '0 1.71px', borderRadius: '50%', fontWeight: 500 }}>3</span>
        </div>
        <div style={pillBar(4)}>
          <span style={{ ...text, ...vice, padding: '9px 30px' }}>{t('加入购物车')}</span>
          <span style={{ ...text, ...main, padding: '9px 30px' }}>{t('立即购买')}</span>
        </div>
      </div>

      {/* 卡二 · 购买规格（原版 .card.buy / temp2） */}
      <div style={card}>
        <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 158, background: '#e9ebef' }} />
        <div style={{ ...block, top: 50, left: 88, width: 48, height: 48, background: '#dde1e7' }} />
        <div style={{ position: 'absolute', top: 158, left: 0, right: 0, bottom: 0, background: '#fff', borderTop: '1px solid #eeeeee' }} />
        <div style={{ ...block, left: 10, top: 168, width: 48, height: 48 }} />
        <div style={{ ...line(52), left: 12, top: 244 }} />
        <div style={{ ...line(40), left: 12, top: 271 }} />
        <div style={{ ...line(52), left: 12, top: 336 }} />
        <div style={{ ...line(40), left: 12, top: 402 }} />
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 40, background: '#fff', borderTop: '1px solid #f0f0f0' }} />

        <div style={{ ...overlay, left: 66, top: 176, transform: 'scale(0.8333)', transformOrigin: 'top left' }}>
          <span style={{ ...text, ...price, fontWeight: 700 }}>¥395.00</span>
        </div>
        <div style={{ ...overlay, left: 76, top: 267, transform: 'scale(0.6417)', transformOrigin: 'top left' }}>
          <span style={specChip}>{t('金色')}</span>
        </div>
        <div style={{ ...overlay, left: 9, top: 360.5, transform: 'scale(0.6417)', transformOrigin: 'top left' }}>
          <span style={specChip}>XS</span>
        </div>
        <div style={{ ...overlay, right: 5, top: 398, transform: 'scale(0.5833)', transformOrigin: 'top right' }}>
          <span style={{ ...text, color: '#39bf3e', fontWeight: 700 }}>{t('充足')}</span>
        </div>
        <div style={pillBar(2)}>
          <span style={{ ...text, ...vice, padding: '9px 55.5px' }}>{t('加入购物车')}</span>
          <span style={{ ...text, ...main, padding: '9px 55.5px' }}>{t('立即购买')}</span>
        </div>
      </div>

      {/* 卡三 · 结算（原版 .card.check / temp3） */}
      <div style={card}>
        <div style={{ ...line(90), left: 12, top: 18 }} />
        <div style={{ ...line(180), left: 12, top: 40 }} />
        <div style={{ ...line(150), left: 12, top: 58 }} />
        <div style={{ position: 'absolute', left: 0, right: 0, top: 84, height: 1, background: '#f0f0f0' }} />
        <div style={{ ...block, left: 10, top: 96, width: 56, height: 56 }} />
        <div style={{ ...line(120), left: 76, top: 100 }} />
        <div style={{ ...line(84), left: 76, top: 118 }} />
        <div style={{ ...line(60), left: 130, top: 158 }} />
        <div style={{ position: 'absolute', left: 0, right: 0, top: 196, height: 1, background: '#f0f0f0' }} />
        <div style={{ ...line(44), left: 16, top: 253 }} />
        <div style={{ ...line(44), left: 16, top: 276 }} />
        <div style={{ ...line(150), left: 16, top: 308 }} />
        <div style={{ ...line(120), left: 16, top: 332 }} />
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 40, background: '#fff', borderTop: '1px solid #f0f0f0' }} />

        <div style={{ ...overlay, left: 5, top: 102, transform: 'scale(0.5833)', transformOrigin: 'top left' }}>
          <span style={{ ...text, color: '#fff', background: vars['--main-bg'], padding: '1.71px 3.43px', borderRadius: 3.43 }}>{t('自营')}</span>
        </div>
        <div style={{ ...overlay, left: 58, top: 155.5, transform: 'scale(0.6667)', transformOrigin: 'top left' }}>
          <span style={{ ...text, ...price }}>¥395.00</span>
        </div>
        <div style={{ ...overlay, left: 74, top: 254.5, transform: 'scale(0.6667)', transformOrigin: 'top left' }}>
          <span style={{ ...text, ...price }}>6666</span>
        </div>
        <div style={{ ...overlay, left: 74, top: 277.5, transform: 'scale(0.6667)', transformOrigin: 'top left' }}>
          <span style={{ ...text, ...price }}>29999</span>
        </div>
        <div style={{ ...overlay, left: 6, bottom: 6, transform: 'scale(0.8333)', transformOrigin: 'bottom left' }}>
          <span style={{ ...text, ...price, fontWeight: 700 }}>¥231.10</span>
        </div>
        <div style={{ ...overlay, right: 8, bottom: 3, borderRadius: 27, overflow: 'hidden', transform: 'scale(0.6667)', transformOrigin: 'bottom right' }}>
          <span style={{ ...text, ...main, padding: '9px 30px' }}>{t('提交')}</span>
        </div>
      </div>
    </div>
  );
}

export function ThemeStyle() {
  const { t } = useI18n();
  const [mode, setMode] = useState<1 | 2>(1);
  const [themeId, setThemeId] = useState(0);
  const [vars, setVars] = useState<ThemeVars>(paletteVars(THEME_PALETTES[0] as any));
  const [customMain, setCustomMain] = useState('#4a90e2');
  const [customVice, setCustomVice] = useState('#D6E9FC');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importCode, setImportCode] = useState('');

  const load = () => {
    setLoading(true);
    apiGet<any>('/setting/config/themeStyleSettings')
      .then((result) => {
        const raw = result?.themeStyle;
        const parsed: ThemeVars = typeof raw === 'string' ? JSON.parse(raw) : raw || {};
        if (!parsed || !parsed['--main-bg']) return;
        const matched = THEME_PALETTES.find(
          (item) => (item as any)['--main-bg'] === parsed['--main-bg'] && (item as any)['--vice-bg'] === parsed['--vice-bg'],
        );
        setVars(parsed);
        setThemeId(matched ? Number((matched as any).themeId) : 0);
        setMode(matched ? 1 : 2);
        setCustomMain(parsed['--main-bg'] || '#4a90e2');
        setCustomVice(parsed['--vice-bg'] || '#D6E9FC');
      })
      .catch(() => undefined)
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  const pickPalette = (item: Record<string, any>) => {
    setMode(1);
    setThemeId(Number(item.themeId));
    setVars(paletteVars(item));
  };

  const changeCustom = (main: string, vice: string) => {
    setMode(2);
    setThemeId(0);
    setCustomMain(main);
    setCustomVice(vice);
    setVars(buildCustomVars(main, vice));
  };

  const save = async () => {
    setSaving(true);
    try {
      await apiPost('/setting/config/saveThemeStyle', { themeStyle: JSON.stringify({ ...vars, themeId }) });
      Toast.success(t('操作成功'));
      load();
    } catch (error) {
      Toast.error(error instanceof Error ? error.message : t('保存失败'));
    } finally {
      setSaving(false);
    }
  };

  const importCodeValue = () => {
    try {
      const parsed = JSON.parse(importCode);
      const next = parsed?.themeStyle ? JSON.parse(parsed.themeStyle) : parsed;
      if (!next || !next['--main-bg']) throw new Error(t('配色码格式不正确'));
      setVars(next as ThemeVars);
      setThemeId(Number(next.themeId) || 0);
      setMode(Number(next.themeId) ? 1 : 2);
      setCustomMain(next['--main-bg']);
      setCustomVice(next['--vice-bg'] || next['--main-bg']);
      setImportOpen(false);
      setImportCode('');
    } catch (error) {
      Toast.error(error instanceof Error ? error.message : t('配色码格式不正确'));
    }
  };

  return (
    <div style={{ padding: 20 }}>
      <Card title={t('主题风格')} loading={loading}>
        <div style={{ display: 'flex', gap: 32, flexWrap: 'wrap' }}>
          <div style={{ width: 520, borderRight: '1px solid #e0e0e0', paddingRight: 32 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
              <b>{t('配色方案')}</b>
              <RadioGroup value={mode} onChange={(e) => setMode(Number(e.target.value) as 1 | 2)}>
                <Radio value={1}>{t('系统配色')}</Radio>
                <Radio value={2}>{t('自定义配色')}</Radio>
              </RadioGroup>
            </div>

            {mode === 1 ? (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                {THEME_PALETTES.map((item) => {
                  const p = item as Record<string, any>;
                  const active = themeId === p.themeId;
                  return (
                    <div
                      key={p.themeId}
                      onClick={() => pickPalette(p)}
                      style={{
                        cursor: 'pointer',
                        display: 'flex',
                        boxSizing: 'border-box',
                        padding: 2,
                        border: `1px solid ${active ? '#0080f9' : 'transparent'}`,
                      }}
                    >
                      <div style={{ width: 24, height: 24, background: p['--main-bg'] }} />
                      <div style={{ width: 24, height: 24, background: p['--vice-bg'] }} />
                    </div>
                  );
                })}
              </div>
            ) : (
              <div style={{ display: 'flex', gap: 20 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {t('主题颜色')}
                  <ColorField value={customMain} onChange={(v) => changeCustom(v, customVice)} allowEmpty={false} />
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {t('辅助颜色')}
                  <ColorField value={customVice} onChange={(v) => changeCustom(customMain, v)} allowEmpty={false} />
                </label>
              </div>
            )}

            <Space style={{ marginTop: 20 }}>
              <Button onClick={() => setImportOpen(true)}>{t('导入配色码')}</Button>
              <Button theme="solid" type="primary" loading={saving} onClick={save}>{t('保存')}</Button>
            </Space>
          </div>

          <div style={{ flex: 1, minWidth: 360 }}>
            <h3 style={{ margin: '0 0 12px' }}>{t('预览效果')}</h3>
            <ThemePreview vars={vars} />
          </div>
        </div>
      </Card>

      <Modal title={t('导入配色码')} visible={importOpen} onCancel={() => setImportOpen(false)} onOk={importCodeValue}>
        <Text type="secondary">{t('请把配色码粘贴在此处')}</Text>
        <TextArea
          value={importCode}
          onChange={(v: string) => setImportCode(v)}
          autosize={{ minRows: 6, maxRows: 12 }}
          placeholder='{"--main-bg":"#4a90e2", ...}'
          style={{ marginTop: 8 }}
        />
      </Modal>
    </div>
  );
}

/* =========================================================================
 * 2. MobileDecoratePages (mobileDecorateManage 页面管理)
 * 契约对齐: java/view/admin/src/views/decorate/mobileDecorate/List.vue
 * 移动端按页面类型分 8 个页签（商城首页/分类页/个人中心页/自定义活动页/登录页/
 * 搜索页/商品详情页/店铺），每签只列该 pageType 的页面；新建带当前签 pageType；
 * 其中商城首页签与店铺签同为 pageType=1、靠 shop 口径拆分（见下方店铺页签说明）；
 * 默认页（isHome=1）有标记且不可删，可通过「更换」弹窗或行内「设为默认」
 * 调用 /decorate/decorate/setHome 切换（后端会先清同类型旧标记）。
 * 删除口径（对齐原版 List.vue + DeleteRecord + api/decorate/mobileDecorate.ts）：
 * 单删仅非默认页显示，确认文案「您确认要删除该数据吗？」→ POST /decorate/decorate/del；
 * 批量删除为工具栏勾选 + 确认「您确认要批量删除所选数据吗？」→
 * POST /decorate/decorate/batch {type:'del', ids}。
 * 【原版有·我方改口径】默认页批删护栏（用户 2026-11-19 拍板）：原版批删不排除
 * 默认页、后端 del/batch 亦无 isHome 护栏（原版 DecorateServiceImpl#del/batch 仅
 * super.del/super.batch + 失效首页缓存）；我方新增——默认页（isHome=1）行勾选框
 * 禁用、批删提交前混入默认页整批拦截并提示、后端 batch 对含默认页 id 的请求整批
 * 拒绝报错。单删后端仍无 isHome 校验（与原版一致，靠前端不显示入口），本次未动。
 * 字段口径：页面名称在列表 VO / 创建·更新 DTO 中均为 decorateTitle（接口无
 * decorateName 字段）；搜索走 keyword【我方新增扩展，用户 2026-11-19 要求】：
 * 原版只按 decorate_title 模糊匹配，现扩展为三路 OR——页面名称、店铺名称
 * （shop_title，排除 shop_id=0 脏标题行）、平台展示名（shop_id=0 按「平台」
 * 匹配）；搜索框标签随之改为「页面名称 / 店铺」。
 * 本页曾误用 decorateName，导致列表名称列恒走兜底文案、搜索无效、新建必报
 * 「装修页面名称不能为空」，2026-11-19 已全量修正（PC 自定义页同病同改）。
 * 【我方新增】店铺列 + 店铺并列页签（用户 2026-11-19 拍板、22:24 纠正）：
 * 原版 List.vue 全文无店铺列/筛选/页签（原版靠登录上下文单店铺运行）；
 * 我方平台账号列表跨店铺混排（商城首页 59 条 = 平台 3 条 + 56 家店铺各 1 条
 * 默认页）。2026-11-19 白天曾做成页签行店铺下拉筛选，用户 22:24 纠正：
 * 「把店铺页面从首页移出去，单独做成一个并列的标签店铺，不是制作成筛选
 * 项目」——现行口径：第 8 个并列页签「店铺」只列 pageType=1 且 shop_id!=0
 * 的商家店铺页（列表接口传 excludeShopId=0），「商城首页」签只列
 * pageType=1 且 shop_id=0 的平台页（传 shopId=0 精确过滤），其余页签不带
 * 任何店铺约束；店铺下拉已移除（不再调 shopOptions，该接口保留供他用）。
 * 列表「店铺」列保留（VO shopName，shop_id=0 显示「平台」，查不到名回退
 * 店铺 ID）。店铺签内不显示「新建页面」（店铺页随店铺开通自动生成，平台
 * 账号新建会落 shop_id=0 归属错误；增页走「复制」，复制沿用源行 shop_id）。
 * 店铺签内默认标记/更换弹窗文案用店铺口径（默认店铺页），不写死商城首页。
 * labels: 页面名称, 店铺, 发布状态, 更新时间, 操作
 * props: decorateId, decorateTitle, shopId, shopName, status, updateTime, bingdingH5Name
 * ========================================================================= */

type PageTab = {
  key: string;
  label: string;
  pageType: number;
  defaultName: string;
  /** 店铺口径：platform = 只列 shop_id=0 平台页；shop = 只列 shop_id!=0 店铺页；缺省不约束 */
  shopScope?: 'platform' | 'shop';
  /** 默认标记/弹窗的页签维度文案覆盖（如店铺签的「店铺页」），缺省按 pageType 推导 */
  defaultLabel?: string;
  /** 店铺签禁用新建（见文件头店铺页签说明） */
  hideCreate?: boolean;
};

const PAGE_TYPE_TABS: PageTab[] = [
  { key: 'home', label: '商城首页', pageType: 1, defaultName: '首页微页面', shopScope: 'platform' },
  { key: 'classify', label: '分类页', pageType: 4, defaultName: '分类页' },
  { key: 'user', label: '个人中心页', pageType: 2, defaultName: '个人中心页' },
  { key: 'activity', label: '自定义活动页', pageType: 3, defaultName: '活动页' },
  { key: 'login', label: '登录页', pageType: 5, defaultName: '登录页' },
  { key: 'search', label: '搜索页', pageType: 6, defaultName: '搜索页' },
  { key: 'productDetail', label: '商品详情页', pageType: 8, defaultName: '商品详情页' },
  { key: 'shop', label: '店铺', pageType: 1, defaultName: '店铺页', shopScope: 'shop', defaultLabel: '店铺页', hideCreate: true },
];

function pageTypeLabel(pageType?: number): string {
  return PAGE_TYPE_TABS.find((tab) => tab.pageType === pageType)?.label || '页面';
}

/**
 * 更换默认页弹窗（对齐 Java SwitchDefaultPage）：列同类型页面，选一个设为默认。
 * 样式与 PC 端「更换首页」完全一致——直接复用通用卡片式单选模块
 * components/OptionSelectModal（卡片单选 + 搜索 + 状态点标签 + 当前默认提示条），
 * 不再单独维护一套表格弹窗。
 */
function SwitchDefaultPageModal({
  visible,
  decorateType,
  pageType,
  currentId,
  shopId,
  pageLabel,
  onClose,
  onDone,
}: {
  visible: boolean;
  decorateType: number;
  pageType: number;
  currentId: number;
  /** 当前默认页所属店铺：候选必须同店铺（默认页是按店铺生效的）【我方新增】 */
  shopId?: number;
  /** 页签维度文案覆盖【我方新增】：店铺签传「店铺页」，标题/空态用店铺口径而非商城首页 */
  pageLabel?: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useI18n();
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [choice, setChoice] = useState<number | null>(null);

  useEffect(() => {
    if (!visible) return;
    setChoice(null);
    setLoading(true);
    apiGet<any>('/decorate/decorate/list', {
      decorateType,
      pageType,
      // 候选限同店铺【我方新增】：跨店铺混排时不把别家店的页列为候选
      ...(shopId !== undefined && shopId !== null ? { shopId } : {}),
      page: 1,
      size: 100,
    })
      .then((result) => {
        const list = Array.isArray(result) ? result : result?.records || result?.list || [];
        setRows(list);
      })
      .catch(() => setRows([]))
      .finally(() => setLoading(false));
  }, [visible, decorateType, pageType, shopId]);

  const pageName = (row: any) => row?.decorateTitle || row?.decorateName || row?.bingdingH5Name || t('首页微页面');
  const currentRow = rows.find((row) => row.decorateId === currentId);
  // 与 PC 端一致：候选不含当前默认页
  const candidates = rows.filter((row) => row.decorateId !== currentId);

  const confirmSwitch = async (id: number) => {
    try {
      await apiPost('/decorate/decorate/setHome', { id, pageType });
      Toast.success(t('设置成功'));
      onDone();
    } catch (error) {
      Toast.error(error instanceof Error ? error.message : t('设置失败'));
      throw error;
    }
  };

  return (
    <OptionSelectModal
      visible={visible}
      width={640}
      title={`${t('更换')}${pageLabel || pageTypeLabel(pageType)}`}
      subtitle={t('选择要设为默认的页面，确认后立即生效')}
      notice={
        currentRow ? (
          <>
            <IconInfoCircle />
            <span>
              {t('当前默认：')}
              <b>{pageName(currentRow)}</b>
            </span>
            <span className="osm-notice-sep" />
            <span>{t('新页面将立即替换当前默认')}</span>
          </>
        ) : null
      }
      options={candidates.map((row) => ({
        value: row.decorateId,
        label: pageName(row),
        description: row.updateTime ? t('更新于 {time}', { time: formatDecorateTime(row.updateTime) }) : undefined,
        tag: (
          <span className={`osm-status${Number(row.status) === 1 ? ' is-online' : ''}`}>
            <i />
            {Number(row.status) === 1 ? t('已发布') : t('未发布')}
          </span>
        ),
      }))}
      value={choice}
      onChange={(v) => setChoice(Number(v))}
      loading={loading}
      searchable
      emptyText={pageLabel ? t('暂无其他可更换的{label}', { label: pageLabel }) : t('暂无其他可更换的同类型页面')}
      searchPlaceholder={t('搜索页面名称')}
      confirmText={t('确定')}
      cancelText={t('取消')}
      onCancel={onClose}
      onConfirm={(v) => confirmSwitch(Number(v))}
    />
  );
}

export function MobileDecoratePageList({
  decorateType = 1,
  pageType,
  defaultName = '首页微页面',
  editPage = 'mobileDecorateEditor',
  returnPage,
  shopId,
  excludeShopId,
  defaultLabel,
  hideCreate,
}: {
  decorateType?: number;
  pageType?: number;
  defaultName?: string;
  editPage?: string;
  returnPage?: string;
  /** 店铺精确过滤【我方新增】：undefined = 不传 shopId；首页签传 0 只列平台页 */
  shopId?: number;
  /** 排除店铺【我方新增】：undefined = 不传；店铺签传 0 只列 shop_id!=0 的店铺页 */
  excludeShopId?: number;
  /** 默认标记/更换弹窗的页签维度文案覆盖【我方新增】：店铺签传「店铺页」 */
  defaultLabel?: string;
  /** 隐藏新建【我方新增】：店铺签为 true（ListPage 以 drawer 是否存在控制新建按钮） */
  hideCreate?: boolean;
} = {}) {
  const { t } = useI18n();
  const [listKey, setListKey] = useState(0);
  const [switchRow, setSwitchRow] = useState<any>(null);
  const refresh = () => setListKey((key) => key + 1);
  /** 「从模板导入」弹窗（模板平台 tpl.recy.cc，我方新增）：导入后新开编辑器编辑新页 */
  const [tplImportVisible, setTplImportVisible] = useState(false);

  const columns: ColumnConfig<any>[] = [
    { title: 'ID', dataIndex: 'decorateId', width: 70 },
    {
      title: t('页面名称'),
      dataIndex: 'decorateTitle',
      width: 210,
      render: (v: any, row: any) => (
        <Space>
          <span>{v || row?.bingdingH5Name || t(defaultName)}</span>
          {row?.isHome === 1 && (
            <Tag color="red" size="small">{defaultLabel ? `${t('默认')}${defaultLabel}` : `${t('默认')}${pageTypeLabel(pageType).replace(/页$/, '')}`}</Tag>
          )}
        </Space>
      ),
    },
    {
      // 店铺列【我方新增】：VO shopName 优先（shop_id=0 后端已置「平台」）；
      // 无名时回退店铺 ID，保证全部店铺混排时也能分清每行归属
      title: t('店铺'),
      dataIndex: 'shopName',
      width: 150,
      render: (v: any, row: any) => {
        if (v) return v;
        if (row?.shopId === 0) return t('平台');
        return row?.shopId !== undefined && row?.shopId !== null ? `${t('店铺')} ${row.shopId}` : '--';
      },
    },
    {
      title: t('发布状态'),
      dataIndex: 'status',
      width: 100,
      render: (s: any) => <Tag color={s === 1 ? 'green' : 'grey'}>{s === 1 ? t('已发布') : t('草稿')}</Tag>,
    },
    { title: t('更新时间'), dataIndex: 'updateTime', width: 170, render: (v: any) => formatDecorateTime(v) },
    ...(pageType === 1
      ? [
          {
            title: t('绑定H5页面'),
            dataIndex: 'bingdingH5Name',
            width: 140,
            render: (v: any) => v || '--',
          } as ColumnConfig<any>,
        ]
      : []),
  ];

  const setAsDefault = async (row: any) => {
    try {
      await apiPost('/decorate/decorate/setHome', { id: row.decorateId, pageType });
      Toast.success(t('设置成功'));
      refresh();
    } catch (error) {
      Toast.error(error instanceof Error ? error.message : t('设置失败'));
    }
  };

  const removeRow = async (row: any) => {
    try {
      await apiPost('/decorate/decorate/del', { id: row.decorateId });
      Toast.success(t('删除成功'));
      refresh();
    } catch (error) {
      Toast.error(error instanceof Error ? error.message : t('删除失败'));
    }
  };

  // 批量删除（对齐原版 List.vue 工具栏「批量删除」：勾选后 popconfirm 确认，
  // 调 batchSubmit('del', { ids }) → /decorate/decorate/batch {type:'del', ids}）
  const batchRemove = async (rows: any[], clear: () => void) => {
    // 【我方改口径护栏】默认页不可批删：正常路径下默认页行勾选框已禁用
    // （rowSelectable），此处为提交前兜底——混入默认页则整批拦截、不调接口，
    // 与后端 batch「含默认页整批拒绝」口径一致
    if (rows.some((row) => Number(row?.isHome) === 1)) {
      Toast.error(t('所选页面包含默认页，默认页不可删除，已取消本次批量删除'));
      return;
    }
    try {
      await apiPost('/decorate/decorate/batch', {
        type: 'del',
        ids: rows.map((row) => row.decorateId),
      });
      Toast.success(t('操作成功'));
      clear();
      refresh();
    } catch (error) {
      Toast.error(error instanceof Error ? error.message : t('删除失败'));
    }
  };

  return (
    <div>
      <ListPage
        key={`${listKey}-${shopId ?? 'all'}-${excludeShopId ?? 'none'}`}
        api="/decorate/decorate/list"
        query={{
          decorateType,
          ...(pageType ? { pageType } : {}),
          // 店铺口径【我方新增】：首页签 shopId=0 只列平台页；店铺签
          // excludeShopId=0 只列商家店铺页；其余页签两者都不传、不约束
          ...(shopId !== undefined ? { shopId } : {}),
          ...(excludeShopId !== undefined ? { excludeShopId } : {}),
        }}
        rowKey="decorateId"
        columns={columns}
        // 操作列有 4 个按钮（装修/复制/更换或设为默认/删除），实测内容约需
        // 266px；框架默认 160 放不下会把整表顶宽（线上实测溢出 56px、删除
        // 按钮被推出可视区并冒出表格横向滚动条），故按内容实宽申报
        actionWidth={280}
        showEdit={false}
        selectable
        rowSelectable={(row: any) => Number(row?.isHome) !== 1}
        batchActions={(rows, clear) => (
          <Popconfirm title={t('您确认要批量删除所选数据吗？')} onConfirm={() => batchRemove(rows, clear)}>
            <Button size="small" type="danger">
              {t('批量删除')}
            </Button>
          </Popconfirm>
        )}
        // 从模板导入【我方新增】：与「新建页面」同区位；店铺签 hideCreate 时同口径隐藏
        // （导入落页的店铺归属由创建链按租户解析，店铺签新建禁用理由同样适用）
        toolbarExtra={hideCreate ? undefined : (
          <Button size="small" onClick={() => setTplImportVisible(true)}>
            {t('从模板导入')}
          </Button>
        )}
        rowActions={(row: any) => (
          <Space>
            <Button
              theme="borderless"
              type="primary"
              size="small"
              onClick={() => {
                const idKey = (editPage === 'pcDecorateEditor' || editPage === 'mobileDecorateEditor') ? 'id' : 'decorateId';
                // 装修编辑器一律新开窗口（用户 2026-11-19 指令）：与 PC 装修列表「编辑」/自定义页「装修」
                // 既有的 window.open('_blank') 口径统一；编辑器内「返回」行为不变（仍跳回列表页）。
                window.open(`${window.location.origin}/admin/?page=${editPage}&${idKey}=${row.decorateId}${pageType ? `&pageType=${pageType}` : ''}${returnPage ? `&from=${returnPage}` : ''}`, '_blank');
              }}
            >
              {t('装修')}
            </Button>
            <Button
              theme="borderless"
              size="small"
              onClick={async () => {
                try {
                  await apiPost('/decorate/decorate/copy', { id: row.decorateId });
                  Toast.success(t('操作成功'));
                  refresh();
                } catch (error) {
                  Toast.error(error instanceof Error ? error.message : t('复制失败'));
                }
              }}
            >
              {t('复制')}
            </Button>
            {row.isHome === 1 && pageType !== 3 && pageType !== undefined && (
              <Button theme="borderless" size="small" onClick={() => setSwitchRow(row)}>
                {t('更换')}
              </Button>
            )}
            {row.isHome !== 1 && pageType !== undefined && (
              <Popconfirm title={t('确定设为默认页？')} onConfirm={() => setAsDefault(row)}>
                <Button theme="borderless" size="small">
                  {t('设为默认')}
                </Button>
              </Popconfirm>
            )}
            {row.isHome !== 1 && (
              <Popconfirm title={t('您确认要删除该数据吗？')} onConfirm={() => removeRow(row)}>
                <Button theme="borderless" type="danger" size="small">
                  {t('删除')}
                </Button>
              </Popconfirm>
            )}
          </Space>
        )}
        filters={[
          { field: 'keyword', label: t('页面名称 / 店铺'), type: 'input' },
        ]}
        drawer={hideCreate ? undefined : {
          title: t('新建移动端页面'),
          addText: t('新建页面'),
          width: 600,
          createApi: '/decorate/decorate/create',
          updateApi: '/decorate/decorate/update',
          // 新建直达编辑器新建模式（原版口径·模板库补齐）：原版移动端列表
          // 「添加页面」不预创建、直接进编辑器新建模式并自动弹模板库，创建
          // 延迟到编辑器首次保存；此前我方为抽屉填名预创建、模板无从选起。
          // 抽屉本身保留（行内编辑信息仍走 updateApi），仅新建按钮改道。
          ...(editPage === 'mobileDecorateEditor'
            ? {
                onCreateClick: () => {
                  window.open(
                    `${window.location.origin}/admin/?page=mobileDecorateEditor&pageType=${pageType ?? 1}`,
                    '_blank',
                  );
                },
              }
            : {}),
          toPayload: (values) => ({ ...values, decorateType, ...(pageType ? { pageType } : {}) }),
          sections: [
            {
              key: 'basic',
              title: t('基础信息'),
              fields: [
                { field: 'decorateTitle', label: t('页面名称'), type: 'input', required: true },
              ],
            },
          ],
        }}
      />
      <TemplateImportModal
        visible={tplImportVisible}
        platform="mobile"
        onClose={() => setTplImportVisible(false)}
        onImported={(info) => {
          setTplImportVisible(false);
          refresh();
          // 与行内「装修」按钮同口径拼编辑器地址并新开窗口
          const targetPage = editPage || 'h5DecorateEditor';
          const idKey = (targetPage === 'pcDecorateEditor' || targetPage === 'mobileDecorateEditor') ? 'id' : 'decorateId';
          window.open(
            `${window.location.origin}/admin/?page=${targetPage}&${idKey}=${info.decorateId}&pageType=${info.pageType}${returnPage ? `&from=${returnPage}` : ''}`,
            '_blank',
          );
        }}
      />
      {switchRow && pageType !== undefined && (
        <SwitchDefaultPageModal
          visible={Boolean(switchRow)}
          decorateType={decorateType}
          pageType={pageType}
          currentId={switchRow.decorateId}
          shopId={switchRow.shopId}
          pageLabel={defaultLabel}
          onClose={() => setSwitchRow(null)}
          onDone={() => {
            setSwitchRow(null);
            refresh();
          }}
        />
      )}
    </div>
  );
}

export function MobileDecoratePages(props: {
  decorateType?: number;
  pageType?: number;
  defaultName?: string;
  editPage?: string;
  returnPage?: string;
} = {}) {
  const { t } = useI18n();
  const [activeKey, setActiveKey] = useState('home');

  // 进入 H5 编辑器前预热：空闲时预取 /mobile/ 入口资源，同会话只跑一次（见 prefetchMobileEmbed）
  useEffect(() => {
    scheduleMobileEmbedPrefetch();
  }, []);

  // 外部固定 pageType 时不显示页签（与 Java hasFixedPageType 一致）
  if (props.pageType) {
    return <MobileDecoratePageList {...props} />;
  }

  const activeTab = PAGE_TYPE_TABS.find((tab) => tab.key === activeKey) || PAGE_TYPE_TABS[0];

  return (
    <div>
      {/* 8 个并列页签【我方新增店铺签】：第 8 签「店铺」与商城首页同为
          pageType=1，靠 shopScope 拆分（平台页 vs 商家店铺页）；页签行
          不再有店铺筛选下拉（用户 2026-11-19 22:24 纠正） */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 320 }}>
          <Tabs type="line" activeKey={activeKey} onChange={(key) => setActiveKey(String(key))}>
            {PAGE_TYPE_TABS.map((tab) => (
              <TabPane key={tab.key} tab={t(tab.label)} itemKey={tab.key} />
            ))}
          </Tabs>
        </div>
      </div>
      {activeTab.key === 'user' && (
        <div
          style={{
            margin: '12px 0',
            padding: '10px 14px',
            background: '#f0f5ff',
            border: '1px solid #d6e4ff',
            borderRadius: 6,
            color: '#1f2329',
            fontSize: 13,
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <span>{t('个人中心页签管理的是页面型个人中心装修；新版会员中心配置也可以在「会员首页」页完成。')}</span>
          <Button
            size="small"
            theme="borderless"
            type="primary"
            onClick={() => {
              window.location.href = `${window.location.origin}/admin/?page=mobileUserManage`;
            }}
          >
            {t('前往会员首页')}
          </Button>
        </div>
      )}
      <MobileDecoratePageList
        key={activeTab.key}
        decorateType={props.decorateType ?? 1}
        pageType={activeTab.pageType}
        defaultName={activeTab.defaultName}
        editPage={props.editPage}
        returnPage={props.returnPage}
        shopId={activeTab.shopScope === 'platform' ? 0 : undefined}
        excludeShopId={activeTab.shopScope === 'shop' ? 0 : undefined}
        defaultLabel={activeTab.defaultLabel}
        hideCreate={activeTab.hideCreate}
      />
    </div>
  );
}

/* =========================================================================
 * 3. MobileSplashAd (mobileSplashAdManage / mobileSplashAdManage2 开屏广告)
 * 契约对齐: java/view/admin/src/views/decorate/mobileDecorate/SplashAd.vue
 * labels: 开屏广告, 添加素材, 最大等待时长, 跳转
 * props: state, autoReturnGoods, materialImg, materialVideo, maxWaitTime, redirectType, redirectUrl
 * 2026-11-21 修复（论坛帖 847785757618364410）：redirectUrl 控件由手填文本框
 * 改回原版 SelectLink 口径的共享链接选择器（LinkField）——存储契约本就是
 * LinkType 对象（现网存量值为 {}），文本框既无法选分类/商品等系统链接，
 * 回显对象值还会坏值；前台 SplashAd 点击跳转（redirectType==1 时
 * urlFormat(redirectUrl) 后 navigateTo）与后端离散数据透传本已齐全，
 * 缺口仅在此配置控件。存量手填字符串按自定义链接（appLink=原串）回显，
 * 旧手填路径保存后仍可直达。
 * ========================================================================= */

/** 开屏跳转链接归一：存量对象原样喂选择器；手填遗留字符串包装为自定义链接对象（appLink 即原串，前台 urlFormat 的 custom 分支按 appLink 消费）。 */
function splashRedirectLinkValue(v: any): LinkValue {
  if (!v) return {};
  if (typeof v === 'string') {
    const s = v.trim();
    return s ? { path: 'custom', label: '自定义链接', name: s, link: s, appLink: s } : {};
  }
  return v as LinkValue;
}

export function MobileSplashAd() {
  const { t } = useI18n();
  const [config, setConfig] = useState<any>({
    state: 0,
    materialType: 0,
    materialImg: '',
    materialVideo: '',
    maxWaitTime: 5,
    redirectType: 0,
    redirectUrl: '',
  });
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = () => {
    setLoading(true);
    apiGet<any>('/decorate/decorateDiscrete/detail', { decorateSn: 'openAdvertising' })
      .then((result) => {
        const data = result?.data || result;
        if (data && typeof data === 'object') {
          setConfig((prev: any) => ({ ...prev, ...data }));
        }
      })
      .catch(() => undefined)
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  const save = async () => {
    // 对齐原版 redirectUrl 必填校验：选了「整体跳转」必须已选链接，否则前台点击无目标
    if (Number(config.redirectType) === 1 && Object.keys(splashRedirectLinkValue(config.redirectUrl)).length === 0) {
      Toast.error(t('请选择跳转链接'));
      return;
    }
    setSaving(true);
    try {
      await apiPost('/decorate/decorateDiscrete/update', {
        decorateSn: 'openAdvertising',
        decorateName: '开屏广告',
        data: config,
      });
      Toast.success(t('提交成功'));
      load();
    } catch (error) {
      Toast.error(error instanceof Error ? error.message : t('提交失败'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ padding: 20 }}>
      <Card title={t('开屏广告')} loading={loading}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
          <div style={{ display: 'flex', gap: 16 }}>
            <Text strong style={{ width: 140, flexShrink: 0 }}>{t('开屏广告')}</Text>
            <div>
              <RadioGroup value={config.state} onChange={(e) => setConfig({ ...config, state: Number(e.target.value) })}>
                <Radio value={1}>{t('开启')}</Radio>
                <Radio value={0}>{t('关闭')}</Radio>
              </RadioGroup>
              <div style={{ color: '#999', marginTop: 6 }}>
                {t('该功能仅支持微信小程序和 APP，开启进入商城首页时出现一段品牌图片/视频，等待播放后进入。')}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 16 }}>
            <Text strong style={{ width: 140, flexShrink: 0 }}>{t('添加素材')}</Text>
            <div style={{ flex: 1 }}>
              <RadioGroup
                value={config.materialType}
                disabled={config.state === 0}
                onChange={(e) => setConfig({ ...config, materialType: Number(e.target.value) })}
              >
                <Radio value={0}>{t('图片')}</Radio>
                <Radio value={1}>{t('视频')}</Radio>
              </RadioGroup>
              {config.materialType === 0 ? (
                <Input
                  value={config.materialImg}
                  disabled={config.state === 0}
                  onChange={(v: string) => setConfig({ ...config, materialImg: v })}
                  placeholder={t('建议尺寸 1080*1920，请输入图片 URL')}
                  style={{ marginTop: 10 }}
                />
              ) : (
                <Input
                  value={config.materialVideo}
                  disabled={config.state === 0}
                  onChange={(v: string) => setConfig({ ...config, materialVideo: v })}
                  placeholder={t('格式 mp4，请输入视频 URL')}
                  style={{ marginTop: 10 }}
                />
              )}
              <div style={{ color: '#999', marginTop: 6 }}>
                {config.materialType === 0
                  ? t('建议尺寸1080*1920，格式jpg/png/gif，单张图片文件大小限制以内')
                  : t('格式mp4，单个视频文件大小限制5M以内')}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
            <Text strong style={{ width: 140, flexShrink: 0 }}>{t('最大等待时长')}</Text>
            <span>{t('播放')}</span>
            <InputNumber
              value={config.maxWaitTime}
              disabled={config.state === 0}
              min={1}
              onChange={(v) => setConfig({ ...config, maxWaitTime: Number(v ?? 5) })}
              style={{ width: 100 }}
            />
            <span>{t('秒后自动进入商城首页')}</span>
          </div>

          <div style={{ display: 'flex', gap: 16 }}>
            <Text strong style={{ width: 140, flexShrink: 0 }}>{t('跳转')}</Text>
            <div style={{ flex: 1 }}>
              <RadioGroup
                value={config.redirectType}
                disabled={config.state === 0}
                onChange={(e) => setConfig({ ...config, redirectType: Number(e.target.value) })}
              >
                <Radio value={0}>{t('不跳转')}</Radio>
                <Radio value={1}>{t('整体跳转')}</Radio>
              </RadioGroup>
              {config.redirectType === 1 ? (
                <div style={{ marginTop: 10 }}>
                  <LinkField
                    value={splashRedirectLinkValue(config.redirectUrl)}
                    disabled={config.state === 0}
                    onChange={(link) => setConfig({ ...config, redirectUrl: link })}
                  />
                </div>
              ) : null}
            </div>
          </div>

          <div>
            <Button theme="solid" type="primary" loading={saving} onClick={save}>{t('提 交')}</Button>
          </div>
        </div>
      </Card>
    </div>
  );
}

/* =========================================================================
 * 4. MobileNav (mobileNavManage 主导航栏)
 * 契约对齐: java/view/admin/src/views/decorate/mobileDecorate/Nav.vue
 * labels: 导航名称, 发布状态, 更新时间, 操作
 * props: decorateId, status, updateTime
 * ========================================================================= */
type NavItem = {
  picTitle?: string;
  picUrl?: string;
  picThumb?: string;
  picActiveUrl?: string;
  picActiveThumb?: string;
  picLink?: any;
  /** 入口类型（我方新增）：'qrcode' = 扫码入口，缺省/'link' = 链接跳转 */
  entryType?: string;
  /** 二维码类型（我方新增）：'wecom' 企业微信 / 'official' 公众号 */
  qrType?: string;
  /** 二维码图片 URL（我方新增） */
  qrImage?: string;
};

type NavModule = {
  navName: string;
  backgroundColorType: number;
  backgroundColor: string;
  cornerStyle: number;
  iconColorType: number;
  selectedTextColor: string;
  unselectedTextColor: string;
  navList: NavItem[];
};

const defaultNavList: NavItem[] = [
  { picTitle: '首页', picLink: { link: '/', title: '首页' }, picUrl: '', picThumb: '', picActiveUrl: '', picActiveThumb: '' },
  { picTitle: '我的', picLink: { link: 'member', title: '会员中心' }, picUrl: '', picThumb: '', picActiveUrl: '', picActiveThumb: '' },
];

const newNavModule = (): NavModule => ({
  navName: '',
  backgroundColorType: 1,
  backgroundColor: '#FFFFFF',
  cornerStyle: 1,
  iconColorType: 1,
  selectedTextColor: '#FF1616',
  unselectedTextColor: '#757575',
  navList: defaultNavList.map((item) => ({ ...item })),
});

function MobileNavEditor({ id, onBack }: { id: number; onBack: () => void }) {
  const { t } = useI18n();
  const [module, setModule] = useState<NavModule>(newNavModule);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [activePreview, setActivePreview] = useState(0);
  // 预览框内扫码入口弹层（我方新增）：点击预览中的扫码项时展示，模拟前台弹窗
  const [qrPreview, setQrPreview] = useState<number | null>(null);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    apiGet<any>('/decorate/decorate/detail', { id, decorateType: 1, parentId: 0, localeId: 0 })
      .then((result) => {
        const data = result?.data || {};
        const navList = Array.isArray(data.navList) && data.navList.length ? data.navList : defaultNavList;
        setModule({ ...newNavModule(), ...data, navName: data.navName || result?.decorateTitle || '', navList });
      })
      .catch((error) => Toast.error(error instanceof Error ? error.message : t('加载失败')))
      .finally(() => setLoading(false));
  }, [id]);

  const updateItem = (index: number, patch: Partial<NavItem>) => {
    setModule((prev) => ({
      ...prev,
      navList: prev.navList.map((item, i) => (i === index ? { ...item, ...patch } : item)),
    }));
  };

  const removeItem = (index: number) => {
    setModule((prev) => ({ ...prev, navList: prev.navList.filter((_, i) => i !== index) }));
  };

  const save = async () => {
    if (!module.navName.trim()) {
      Toast.error(t('请填写导航名称'));
      return;
    }
    // 扫码入口（我方新增）：未上传二维码图的扫码项不允许发布
    if (module.navList.some((item) => item.entryType === 'qrcode' && !item.qrImage)) {
      Toast.error(t('扫码入口须上传二维码图'));
      return;
    }
    setSaving(true);
    try {
      let currentId = id;
      if (!currentId) {
        const created: any = await apiPost('/decorate/decorate/create', {
          decorateType: 1,
          pageType: 7,
          decorateTitle: module.navName,
        });
        currentId = Number(created?.decorateId || created?.id || 0);
        if (!currentId) throw new Error(t('创建失败'));
      }
      await apiPost('/decorate/decorate/publish', {
        id: currentId,
        parentId: 0,
        localeId: 0,
        data: module,
      });
      await apiPost('/decorate/decorate/updateField', {
        id: currentId,
        field: 'decorateTitle',
        val: module.navName,
      }).catch(() => undefined);
      Toast.success(t('保存并发布成功'));
      onBack();
    } catch (error) {
      Toast.error(error instanceof Error ? error.message : t('保存失败'));
    } finally {
      setSaving(false);
    }
  };

  const bg = module.backgroundColorType === 2 ? module.backgroundColor || '#FFFFFF' : '#FFFFFF';
  const radius = module.cornerStyle === 2 ? '16px 16px 0 0' : module.cornerStyle === 3 ? '24px 24px 0 0' : '0';
  const selectedColor = module.iconColorType === 2 ? module.selectedTextColor || '#FF1616' : '#FF1616';
  const unselectedColor = module.iconColorType === 2 ? module.unselectedTextColor || '#757575' : '#757575';

  const sectionTitle = (text: string) => (
    <div style={{ margin: '0 -20px 16px', background: '#f5f5f5', padding: '10px 20px' }}>
      <span style={{ borderLeft: '3px solid #155bd4', paddingLeft: 10, fontSize: 14, fontWeight: 600, color: '#1f2329', lineHeight: 1, display: 'inline-block' }}>{text}</span>
    </div>
  );
  const fieldRow = (label: string, control: React.ReactNode) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
      <span style={{ width: 96, flexShrink: 0, color: '#969799', fontSize: 14 }}>{label}</span>
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>{control}</div>
    </div>
  );

  return (
    <div style={{ display: 'flex', gap: 28, alignItems: 'flex-start' }}>
      {/* 左：现代手机框预览（点击菜单项可切换选中态预览） */}
      <div style={{ flexShrink: 0, position: 'sticky', top: 16 }}>
        <div style={{ width: 320, borderRadius: 44, background: '#101014', padding: 11, boxShadow: '0 18px 44px rgba(16,24,40,0.22), 0 2px 8px rgba(16,24,40,0.12)' }}>
          <div style={{ borderRadius: 34, overflow: 'hidden', background: '#f4f5f7', display: 'flex', flexDirection: 'column', height: 560, position: 'relative' }}>
            <div style={{ height: 34, background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 20px', fontSize: 11, color: '#333', flexShrink: 0 }}>
              <span style={{ fontWeight: 600 }}>9:41</span>
              <span style={{ position: 'absolute', left: '50%', transform: 'translateX(-50%)', top: 8, width: 84, height: 20, borderRadius: 10, background: '#101014' }} />
              <span style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
                <span style={{ width: 14, height: 8, border: '1px solid #333', borderRadius: 2, display: 'inline-block' }} />
              </span>
            </div>
            <div style={{ height: 42, background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 15, fontWeight: 600, color: '#1f2329', borderBottom: '1px solid #f0f0f2', flexShrink: 0 }}>{module.navName || t('主导航栏')}</div>
            <div style={{ flex: 1, padding: '14px 14px 10px', display: 'flex', flexDirection: 'column', gap: 10, overflow: 'hidden' }}>
              <div style={{ height: 92, borderRadius: 6, background: 'linear-gradient(120deg, #dbe7fd, #eef4ff)', flexShrink: 0 }} />
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, flexShrink: 0 }}>
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} style={{ height: 52, borderRadius: 6, background: '#fff' }} />
                ))}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} style={{ height: 118, borderRadius: 6, background: '#fff', padding: 8 }}>
                    <div style={{ height: 62, borderRadius: 6, background: '#eef1f5' }} />
                    <div style={{ height: 8, borderRadius: 4, background: '#e7eaee', marginTop: 8, width: '80%' }} />
                    <div style={{ height: 8, borderRadius: 4, background: '#f3d9d9', marginTop: 6, width: '45%' }} />
                  </div>
                ))}
              </div>
            </div>
            <div style={{ background: bg, borderRadius: radius, padding: '8px 6px 4px', display: 'flex', justifyContent: 'space-around', boxShadow: '0 -4px 16px rgba(16,24,40,0.06)', flexShrink: 0 }}>
              {module.navList.map((item, index) => {
                const active = index === activePreview;
                const src = active ? item.picActiveUrl || item.picUrl : item.picUrl;
                const isQr = item.entryType === 'qrcode';
                return (
                  <div key={index} onClick={() => { if (isQr) { setQrPreview(index); } else { setActivePreview(index); } }} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3, minWidth: 52, cursor: 'pointer', padding: '2px 0', position: 'relative' }}>
                    {src ? <img src={src} alt="" style={{ width: 24, height: 24, objectFit: 'contain' }} /> : <span style={{ width: 24, height: 24, borderRadius: 6, background: active ? '#fdecec' : '#eef1f5', display: 'inline-block' }} />}
                    {isQr ? <span style={{ position: 'absolute', top: 0, right: 6, width: 8, height: 8, borderRadius: '50%', background: '#792dff' }} /> : null}
                    <span style={{ fontSize: 11, color: active ? selectedColor : unselectedColor, fontWeight: active ? 600 : 400 }}>{item.picTitle || t('菜单')}</span>
                  </div>
                );
              })}
            </div>
            <div style={{ background: bg, display: 'flex', justifyContent: 'center', padding: '5px 0 7px', flexShrink: 0 }}>
              <span style={{ width: 110, height: 4, borderRadius: 2, background: 'rgba(16,16,20,0.25)' }} />
            </div>
            {qrPreview !== null && module.navList[qrPreview] ? (
              <div onClick={() => setQrPreview(null)} style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 5 }}>
                <div style={{ background: '#fff', borderRadius: 6, padding: '18px 18px 14px', width: 210, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 14, fontWeight: 600, color: '#1f2329' }}>{module.navList[qrPreview].picTitle || t('扫码')}</span>
                  <span style={{ fontSize: 11, color: '#792dff', background: '#f3efff', borderRadius: 6, padding: '2px 8px' }}>{module.navList[qrPreview].qrType === 'official' ? t('微信公众号') : t('企业微信')}</span>
                  {module.navList[qrPreview].qrImage ? <img src={module.navList[qrPreview].qrImage} alt="" style={{ width: 150, height: 150, objectFit: 'contain' }} /> : <span style={{ width: 150, height: 150, background: '#f2f4f8', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#969799', fontSize: 12 }}>{t('未上传二维码图')}</span>}
                  <span style={{ fontSize: 11, color: '#969799' }}>{t('长按识别二维码')}</span>
                </div>
              </div>
            ) : null}
          </div>
        </div>
        <div style={{ textAlign: 'center', color: '#969799', fontSize: 12, marginTop: 10 }}>{t('点击预览中的菜单可切换选中态')}</div>
      </div>

      {/* 右：分区卡片表单（对齐装修编辑器设置面板语言） */}
      <div style={{ flex: 1, minWidth: 0, background: '#fff', border: '1px solid #eef0f3', borderRadius: 6, padding: '4px 20px 20px', boxShadow: '0 1px 3px rgba(16,24,40,0.04)' }}>
        {loading ? <Spin /> : (
          <>
            {sectionTitle(t('基础设置'))}
            {fieldRow(t('导航名称'), <Input value={module.navName} maxLength={15} onChange={(v: string) => setModule({ ...module, navName: v })} style={{ width: 320 }} />)}
            {fieldRow(t('导航背景色'), <>
              <RadioGroup value={module.backgroundColorType} onChange={(e) => setModule({ ...module, backgroundColorType: Number(e.target.value) })}>
                <Radio value={1}>{t('系统色')}</Radio>
                <Radio value={2}>{t('自定义颜色')}</Radio>
              </RadioGroup>
              {module.backgroundColorType === 2 ? <ColorPicker value={toColorPickerValue(module.backgroundColor)} onChange={(v: any) => setModule({ ...module, backgroundColor: typeof v === 'string' ? v : v.hex })} /> : null}
            </>)}
            {fieldRow(t('背景圆角'), <RadioGroup value={module.cornerStyle} onChange={(e) => setModule({ ...module, cornerStyle: Number(e.target.value) })}>
              <Radio value={1}>{t('直角')}</Radio>
              <Radio value={2}>{t('圆角')}</Radio>
              <Radio value={3}>{t('大圆角')}</Radio>
            </RadioGroup>)}
            {fieldRow(t('文字配色'), <>
              <RadioGroup value={module.iconColorType} onChange={(e) => setModule({ ...module, iconColorType: Number(e.target.value) })}>
                <Radio value={1}>{t('系统配色')}</Radio>
                <Radio value={2}>{t('自定义配置')}</Radio>
              </RadioGroup>
              {module.iconColorType === 2 ? (
                <Space>
                  <span style={{ color: '#969799', fontSize: 13 }}>{t('选中')}</span><ColorPicker value={toColorPickerValue(module.selectedTextColor)} onChange={(v: any) => setModule({ ...module, selectedTextColor: typeof v === 'string' ? v : v.hex })} />
                  <span style={{ color: '#969799', fontSize: 13 }}>{t('未选')}</span><ColorPicker value={toColorPickerValue(module.unselectedTextColor)} onChange={(v: any) => setModule({ ...module, unselectedTextColor: typeof v === 'string' ? v : v.hex })} />
                </Space>
              ) : null}
            </>)}

            {sectionTitle(t('菜单设置'))}
            {module.navList.map((item, index) => (
              <div key={index} style={{ border: '1px solid #eef0f3', borderRadius: 6, padding: '12px 14px', marginBottom: 10, background: '#fbfcfd' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <span style={{ width: 22, height: 22, borderRadius: '50%', background: '#155bd4', color: '#fff', fontSize: 12, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{index + 1}</span>
                  <Input value={item.picTitle || ''} placeholder={t('菜单名称')} onChange={(v: string) => updateItem(index, { picTitle: v })} style={{ width: 150 }} />
                  <Button type="danger" theme="borderless" size="small" style={{ marginLeft: 'auto' }} disabled={module.navList.length <= 1} onClick={() => removeItem(index)}>{t('删除')}</Button>
                </div>
                {/* 入口类型（我方新增）：链接跳转 / 扫码入口（企微·公众号二维码） */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 10, flexWrap: 'wrap' }}>
                  <span style={{ color: '#969799', fontSize: 13 }}>{t('入口类型')}</span>
                  <RadioGroup value={item.entryType === 'qrcode' ? 'qrcode' : 'link'} onChange={(e) => updateItem(index, { entryType: e.target.value === 'qrcode' ? 'qrcode' : 'link', qrType: item.qrType || 'wecom' })}>
                    <Radio value="link">{t('链接跳转')}</Radio>
                    <Radio value="qrcode">{t('扫码入口')}</Radio>
                  </RadioGroup>
                </div>
                {item.entryType === 'qrcode' ? (
                  <div style={{ display: 'flex', gap: 28, marginTop: 10, flexWrap: 'wrap' }}>
                    <div>
                      <div style={{ color: '#969799', fontSize: 12, marginBottom: 5 }}>{t('二维码类型')}</div>
                      <RadioGroup value={item.qrType === 'official' ? 'official' : 'wecom'} onChange={(e) => updateItem(index, { qrType: e.target.value === 'official' ? 'official' : 'wecom' })}>
                        <Radio value="wecom">{t('企业微信')}</Radio>
                        <Radio value="official">{t('公众号')}</Radio>
                      </RadioGroup>
                    </div>
                    <div>
                      <div style={{ color: '#969799', fontSize: 12, marginBottom: 5 }}>{t('二维码图')}</div>
                      <ImageUploader
                        value={item.qrImage ? [item.qrImage] : []}
                        single
                        onChange={(urls) => updateItem(index, { qrImage: urls[0] || '' })}
                      />
                    </div>
                    <div style={{ fontSize: 12, color: '#969799', alignSelf: 'center', maxWidth: 280, lineHeight: 1.6 }}>{t('用户点击底部导航此项时弹出二维码大图，长按即可识别')}</div>
                  </div>
                ) : (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 10 }}>
                    <span style={{ color: '#969799', fontSize: 13 }}>{t('跳转链接')}</span>
                    <Input value={typeof item.picLink === 'string' ? item.picLink : item.picLink?.link || ''} placeholder={t('跳转链接')} onChange={(v: string) => updateItem(index, { picLink: { link: v, title: item.picTitle || '' } })} style={{ width: 260 }} />
                  </div>
                )}
                <div className="mobile-nav-compact" style={{ display: 'flex', gap: 28, marginTop: 10 }}>
                  <div>
                    <div style={{ color: '#969799', fontSize: 12, marginBottom: 5 }}>{t('未选中图标')}</div>
                    <ImageUploader
                      value={item.picUrl ? [item.picUrl] : []}
                      single
                      onChange={(urls) => updateItem(index, { picUrl: urls[0] || '', picThumb: urls[0] || '' })}
                    />
                  </div>
                  <div>
                    <div style={{ color: '#969799', fontSize: 12, marginBottom: 5 }}>{t('选中图标')}</div>
                    <ImageUploader
                      value={item.picActiveUrl ? [item.picActiveUrl] : []}
                      single
                      onChange={(urls) => updateItem(index, { picActiveUrl: urls[0] || '', picActiveThumb: urls[0] || '' })}
                    />
                  </div>
                </div>
              </div>
            ))}
            <Space>
              <Button disabled={module.navList.length >= 5} onClick={() => setModule({ ...module, navList: [...module.navList, { picTitle: '', picUrl: '', picActiveUrl: '', picLink: { link: '' } }] })}>{t('添加菜单')}</Button>
              <Button onClick={onBack}>{t('返回列表')}</Button>
              <Button theme="solid" type="primary" loading={saving} onClick={save}>{t('保存并发布')}</Button>
            </Space>
          </>
        )}
      </div>
    </div>
  );
}

export function MobileNav() {
  const { t } = useI18n();
  const [editId, setEditId] = useState<number | null>(null);
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  const load = () => {
    setLoading(true);
    apiGet<any>('/decorate/decorate/list', { decorateType: 1, pageType: 7, page: 1, size: 50 })
      .then((result) => setRows(result?.records || result?.list || []))
      .catch(() => setRows([]))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  if (editId !== null) {
    return <MobileNavEditor id={editId} onBack={() => { setEditId(null); load(); }} />;
  }

  return (
    <div>
      <Card>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 14 }}>
          <Space>
            <Button onClick={load} loading={loading}>{t('刷新')}</Button>
            <Button theme="solid" type="primary" onClick={() => setEditId(0)}>{t('新增导航')}</Button>
          </Space>
        </div>
        <Table
          dataSource={rows}
          rowKey="decorateId"
          pagination={false}
          columns={[
            { title: t('导航名称'), dataIndex: 'decorateTitle', render: (v: any, row: any) => v || row.decorateName || t('主导航栏') },
            { title: t('发布状态'), dataIndex: 'status', render: (v: any) => <Tag color={v === 1 ? 'green' : 'grey'}>{v === 1 ? t('已发布') : t('未发布')}</Tag> },
            { title: t('更新时间'), dataIndex: 'updateTime', render: (v: any) => formatDecorateTime(v) },
            {
              title: t('操作'),
              render: (_: any, row: any) => (
                <Space>
                  <Button theme="borderless" size="small" onClick={() => setEditId(Number(row.decorateId))}>{t('编辑')}</Button>
                  <Button theme="borderless" size="small" onClick={async () => { await apiPost('/decorate/decorate/copy', { id: row.decorateId }); Toast.success(t('操作成功')); load(); }}>{t('复制')}</Button>
                </Space>
              ),
            },
          ]}
        />
      </Card>
    </div>
  );
}

/* =========================================================================
 * 5. ClassifyDecorate (classifyManage 分类页)
 * 契约对齐: java/view/admin/src/views/decorate/mobileDecorate/Classify.vue
 * labels: 页面样式：
 * props: type
 * ========================================================================= */
export function ClassifyDecorate() {
  const { t } = useI18n();
  const [type, setType] = useState(1);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const base = import.meta.env.BASE_URL;

  const styles = [
    { value: 1, title: t('样式1'), img: `${base}admin-assets/classify1.png` },
    { value: 2, title: t('样式2'), img: `${base}admin-assets/classify2.png` },
    { value: 3, title: t('样式3'), img: `${base}admin-assets/classify3.png` },
  ];

  const load = () => {
    setLoading(true);
    apiGet<any>('/setting/config/categoryDecorateSettings')
      .then((result) => setType(Number(result?.productCategoryDecorateType) || 1))
      .catch(() => undefined)
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  const save = async (nextType = type) => {
    setSaving(true);
    try {
      await apiPost('/setting/config/saveCategoryDecorate', { productCategoryDecorateType: nextType });
      Toast.success(t('操作成功'));
      setType(nextType);
      load();
    } catch (error) {
      Toast.error(error instanceof Error ? error.message : t('保存失败'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ padding: 20 }}>
      <Card title={t('移动端分类页样式')} loading={loading}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 32 }}>
          {styles.map((item) => (
            <div key={item.value} style={{ width: 260, textAlign: 'center', cursor: 'pointer' }} onClick={() => setType(item.value)}>
              <img
                src={item.img}
                alt={item.title}
                style={{
                  width: '100%',
                  borderRadius: 6,
                  border: `2px solid ${type === item.value ? 'var(--semi-color-primary)' : '#eee'}`,
                  marginBottom: 10,
                }}
              />
              <div style={{ color: type === item.value ? 'var(--semi-color-primary)' : undefined }}>{item.title}</div>
            </div>
          ))}
        </div>
        <Space style={{ marginTop: 24 }}>
          <Button theme="solid" type="primary" loading={saving} onClick={() => save()}>{t('保 存')}</Button>
          <Button loading={saving} onClick={() => save(1)}>{t('重 置')}</Button>
        </Space>
      </Card>
    </div>
  );
}

/* =========================================================================
 * 6. MobileUserDecorate (mobileUserManage 会员首页)
 * 契约对齐: java/view/admin/src/views/decorate/mobileDecorate/user/User.vue
 * labels: 会员首页, 资产模块, 订单模块, 工具栏配置
 * ========================================================================= */
export function MobileUserDecorate() {
  const { t } = useI18n();
  const [toolList, setToolList] = useState<any[]>([
    { type: 'bannerList', label: '广告位', module: { bannerList: { picUrl: '' } } },
    { type: 'menus', label: '用户服务', module: { menuType: 1, menuList: [] } },
  ]);
  const [menus, setMenus] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  // EP58/59 useNewMemberCenter：1=新版个人中心 0=旧版（FIX3-D 补控件，此前保存写死 0）
  const [useNewMemberCenter, setUseNewMemberCenter] = useState(0);

  const bannerModule = toolList.find((item) => item.type === 'bannerList')?.module || { bannerList: { picUrl: '' } };
  const menuModule = toolList.find((item) => item.type === 'menus')?.module || { menuType: 1, menuList: [] };

  const setBanner = (picUrl: string) => {
    setToolList((prev) => prev.map((item) => item.type === 'bannerList' ? { ...item, module: { ...item.module, bannerList: { ...item.module?.bannerList, picUrl } } } : item));
  };
  const setMenusModule = (patch: Record<string, any>) => {
    setToolList((prev) => prev.map((item) => item.type === 'menus' ? { ...item, module: { ...item.module, ...patch } } : item));
  };

  const load = () => {
    setLoading(true);
    Promise.all([
      apiGet<any>('/decorate/decorateDiscrete/detail', { decorateSn: 'memberDecorate' }),
      apiGet<any>('/decorate/decorateDiscrete/memberDecorateData'),
      apiGet<any>('/setting/config/memberCenterDecorateSettings').catch(() => null),
    ])
      .then(([detail, data, memberCenter]) => {
        if (memberCenter) setUseNewMemberCenter(Number(memberCenter.useNewMemberCenter) === 1 ? 1 : 0);
        const remote = detail?.data;
        if (Array.isArray(remote) && remote.length) setToolList(remote);
        const list = data?.menus || data?.data?.menus || [];
        setMenus(Array.isArray(list) ? list : []);
      })
      .catch(() => undefined)
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  const save = async () => {
    setSaving(true);
    try {
      await apiPost('/decorate/decorateDiscrete/update', { decorateSn: 'memberDecorate', data: toolList });
      await apiPost('/setting/config/saveMemberCenterDecorate', { useNewMemberCenter });
      Toast.success(t(useNewMemberCenter === 1 ? '保存成功，已应用新版个人中心' : '保存成功，已应用旧版个人中心'));
    } catch (error) {
      Toast.error(error instanceof Error ? error.message : t('保存失败'));
    } finally {
      setSaving(false);
    }
  };

  const addMenu = (menu: any) => {
    const current = menuModule.menuList || [];
    if (current.some((item: any) => item.picTitle === menu.picTitle)) return;
    setMenusModule({ menuList: [...current, { ...menu }] });
  };
  const removeMenu = (index: number) => {
    const current = menuModule.menuList || [];
    setMenusModule({ menuList: current.filter((_: any, i: number) => i !== index) });
  };

  return (
    <div style={{ padding: 20 }}>
      <Card title={t('会员中心首页装修')} loading={loading}>
        <div style={{ display: 'flex', gap: 28, alignItems: 'flex-start' }}>
          <div style={{ width: 375, flexShrink: 0, border: '1px solid #e5e6eb', borderRadius: 6, overflow: 'hidden', background: 'linear-gradient(90deg,#fcf6fc,#f3f3fe)', padding: 8 }}>
            <div style={{ height: 120, borderRadius: 6, overflow: 'hidden', background: '#dfe7f5', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#98a2b3' }}>
              {bannerModule.bannerList?.picUrl ? <img src={bannerModule.bannerList.picUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : t('广告位')}
            </div>
            <div style={{ marginTop: 12, display: 'grid', gridTemplateColumns: menuModule.menuType === 2 ? 'repeat(3,1fr)' : 'repeat(4,1fr)', gap: 8 }}>
              {(menuModule.menuList || []).map((item: any, index: number) => (
                <div key={index} style={{ background: '#fff', borderRadius: 6, padding: '10px 4px', textAlign: 'center', fontSize: 12 }}>
                  {item.picUrl ? <img src={item.picUrl} alt="" style={{ width: 22, height: 22, objectFit: 'contain' }} /> : <div style={{ width: 22, height: 22, margin: '0 auto', background: '#eef1f5', borderRadius: 4 }} />}
                  <div style={{ marginTop: 6 }}>{item.picTitle || t('服务')}</div>
                </div>
              ))}
            </div>
          </div>

          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 600, marginBottom: 10 }}>{t('个人中心版本')}</div>
            <RadioGroup
              value={useNewMemberCenter}
              onChange={(e) => setUseNewMemberCenter(Number(e.target.value))}
              style={{ marginBottom: 18 }}
            >
              <Radio value={0}>{t('旧版个人中心（使用下方装修）')}</Radio>
              <Radio value={1}>{t('新版个人中心')}</Radio>
            </RadioGroup>
            <div style={{ fontWeight: 600, marginBottom: 10 }}>{t('广告图设置')}</div>
            <Input
              value={bannerModule.bannerList?.picUrl || ''}
              placeholder={t('广告图 URL')}
              onChange={setBanner}
              style={{ marginBottom: 18 }}
            />
            {bannerModule.bannerList?.picUrl ? <img src={bannerModule.bannerList.picUrl} alt="" style={{ maxWidth: 260, maxHeight: 140, objectFit: 'contain', marginBottom: 18 }} /> : null}

            <div style={{ fontWeight: 600, margin: '18px 0 10px' }}>{t('我的服务设置')}</div>
            <RadioGroup value={menuModule.menuType} onChange={(e) => setMenusModule({ menuType: Number(e.target.value) })}>
              <Radio value={1}>{t('列表版')}</Radio>
              <Radio value={2}>{t('九宫格版')}</Radio>
            </RadioGroup>

            <div style={{ fontWeight: 600, margin: '16px 0 8px' }}>{t('默认模块')}</div>
            <Space wrap>
              {menus.map((menu: any, index: number) => (
                <Tag key={index} style={{ cursor: 'pointer' }} onClick={() => addMenu(menu)}>{menu.picTitle}</Tag>
              ))}
            </Space>

            <div style={{ fontWeight: 600, margin: '16px 0 8px' }}>{t('已添加模块')}</div>
            <Space wrap>
              {(menuModule.menuList || []).map((item: any, index: number) => (
                <Tag key={index} onClose={() => removeMenu(index)} closable>{item.picTitle || t('模块')}</Tag>
              ))}
            </Space>

            <div style={{ marginTop: 22, display: 'flex', gap: 10 }}>
              <Button onClick={load}>{t('刷新')}</Button>
              <Button theme="solid" type="primary" loading={saving} onClick={save}>{t('保存')}</Button>
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}

/* =========================================================================
 * 7. MobileUserOverseas (mobileuserUserOverseasManage 会员首页海外版)
 * ========================================================================= */
export function MobileUserOverseas() {
  const { t } = useI18n();
  return (
    <div>
      <div style={{ padding: '16px 20px 0', color: '#646a73', fontSize: 13 }}>{t('海外版会员首页装修，配置与会员首页共用同一套数据。')}</div>
      <MobileUserDecorate />
    </div>
  );
}

/* =========================================================================
 * 8. MobileSearchStyle (mobileSearchStyleManage 搜索风格)
 * ========================================================================= */
export function MobileSearchStyle() {
  const { t } = useI18n();
  const [styleType, setStyleType] = useState(1);
  const [saving, setSaving] = useState(false);

  const load = () => {
    apiGet<any>('/setting/config/mobileSearchStyleSettings')
      .then((result) => setStyleType(Number(result?.mobileSearchStyleType) || 1))
      .catch(() => undefined);
  };

  useEffect(load, []);

  const save = async () => {
    setSaving(true);
    try {
      await apiPost('/setting/config/saveMobileSearchStyle', { mobileSearchStyleType: styleType });
      Toast.success(t('操作成功'));
      load();
    } catch (error) {
      Toast.error(error instanceof Error ? error.message : t('保存失败'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ padding: 20 }}>
      <Card title={t('移动端搜索风格')}>
        <div style={{ marginBottom: 20 }}>
          <Text strong style={{ display: 'block', marginBottom: 8 }}>{t('搜索框形状：')}</Text>
          <RadioGroup value={styleType} onChange={(e) => setStyleType(Number(e.target.value))}>
            <Radio value={1}>{t('圆角胶囊风格')}</Radio>
            <Radio value={2}>{t('直角极简风格')}</Radio>
          </RadioGroup>
        </div>
        <Button type="primary" loading={saving} onClick={save}>{t('保存配置')}</Button>
      </Card>
    </div>
  );
}

/* =========================================================================
 * 9. MobileCatNav (mobileCatNavManage 分类导航)
 * 契约对齐: java/view/admin/src/views/decorate/mobileCatNav/List.vue
 * labels: 首页分类栏名称, 分类颜色, 是否显示, 排序, 操作, 主导航, 顶部小导航, 底部导航, 侧边导航
 * props: categoryName, isShow, sortOrder
 * ========================================================================= */
export function MobileCatNav() {
  const { t } = useI18n();
  const columns: ColumnConfig<any>[] = [
    { title: t('首页分类栏名称'), dataIndex: 'categoryName', width: 200, render: (v: any, row: any) => v || `${t('分类')} ${row.categoryId || ''}` },
    {
      title: t('分类颜色'),
      dataIndex: 'catColor',
      width: 110,
      render: (c: any) => <div style={{ width: 22, height: 22, background: c || '#ff5000', borderRadius: 4, border: '1px solid #eee' }} />,
    },
    {
      title: t('是否显示'),
      dataIndex: 'isShow',
      width: 110,
      render: (v: any, row: any) => (
        <Switch
          size="small"
          checked={Number(v) === 1}
          onChange={async (checked) => {
            await apiPost('/decorate/mobileCatNav/updateField', {
              id: row.mobileCatNavId,
              field: 'isShow',
              val: checked ? 1 : 0,
            });
            Toast.success(t('操作成功'));
          }}
        />
      ),
    },
    {
      title: t('排序'),
      dataIndex: 'sortOrder',
      width: 110,
      render: (v: any, row: any) => (
        <InputNumber
          size="small"
          value={Number(v) || 0}
          style={{ width: 80 }}
          onChange={async (next) => {
            await apiPost('/decorate/mobileCatNav/updateField', {
              id: row.mobileCatNavId,
              field: 'sortOrder',
              val: Number(next ?? 0),
            });
            Toast.success(t('操作成功'));
          }}
        />
      ),
    },
  ];

  return (
    <div>
      <ListPage
        api="/decorate/mobileCatNav/list"
        rowKey="mobileCatNavId"
        columns={columns}
        filters={[{ field: 'categoryName', label: t('首页分类栏名称'), type: 'input' }]}
        drawer={{
          title: t('分类导航配置'),
          addText: t('添加首页分类栏'),
          width: 680,
          createApi: '/decorate/mobileCatNav/create',
          updateApi: '/decorate/mobileCatNav/update',
          detailApi: '/decorate/mobileCatNav/detail',
          deleteApi: '/decorate/mobileCatNav/del',
          idField: 'mobileCatNavId',
          toPayload: (values) => {
            const splitIds = (value: unknown) =>
              typeof value === 'string'
                ? value.split(/[,，\s]+/).map((item) => Number(item)).filter((item) => item > 0)
                : Array.isArray(value) ? value : [];
            const imgUrl = typeof values.imgUrl === 'string'
              ? values.imgUrl.split(/\s+/).map((item) => item.trim()).filter(Boolean)
              : values.imgUrl;
            return {
              ...values,
              categoryId: Number(values.categoryId) || 0,
              childCatIds: splitIds(values.childCatIds),
              brandIds: splitIds(values.brandIds),
              imgUrl: Array.isArray(imgUrl) ? imgUrl : [],
              isShow: Number(values.isShow) ? 1 : 0,
              sortOrder: Number(values.sortOrder) || 50,
            };
          },
          sections: [
            {
              key: 'basic',
              title: t('基础配置'),
              fields: [
                {
                  field: 'categoryId',
                  label: t('选择分类'),
                  type: 'select',
                  required: true,
                  optionsApi: '/product/category/list',
                  optionsParams: { page: 1, size: 300 },
                  optionLabel: 'categoryName',
                  optionValue: 'categoryId',
                },
                { field: 'catColor', label: t('分类颜色'), type: 'input', placeholder: '#FF5000' },
                { field: 'imgUrl', label: t('分类banner'), type: 'textarea', placeholder: t('每行一个图片 URL，建议比例 2:1') },
                { field: 'childCatIds', label: t('推荐子分类'), type: 'textarea', placeholder: t('分类ID，逗号分隔') },
                { field: 'brandIds', label: t('推荐品牌'), type: 'textarea', placeholder: t('品牌ID，逗号分隔') },
                { field: 'sortOrder', label: t('排序'), type: 'number' },
                { field: 'isShow', label: t('是否显示'), type: 'switch', initValue: 1 },
              ],
            },
          ],
        }}
      />
    </div>
  );
}

