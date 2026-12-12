import React, { useCallback, useEffect, useState } from 'react';
import { Button, Card, Input, Spin, TabPane, Tabs, Tag, Toast, Typography } from '@douyinfe/semi-ui';
import { apiGet, apiPost } from '../api';

/**
 * TDK 模板编辑面（原版有 · v6.0.1 BasicTab 模板区）。
 * 接口：GET /setting/seo/templates、POST /setting/seo/templates/save、
 * POST /setting/seo/preview（后端渲染预览，与店面同口径）。
 * 挂在 seoSettings 页通用配置表单之下；siteName/分享图与五类模板
 * 保存后 PC 全站消费（/api/sys/seo/templates），不再只写不读。
 */

const { Text } = Typography;
const { TextArea } = Input;

type TemplateType = 'product' | 'category' | 'article' | 'shop' | 'other';

interface SeoTemplate {
  title: string;
  description: string;
}

interface TemplateSettings {
  siteName: string;
  shareImage: string;
  shopTitle?: string;
  shopDesc?: string;
  templates: Record<TemplateType, SeoTemplate>;
}

interface PreviewResult {
  title: string;
  description: string;
  titleLength: number;
  descriptionLength: number;
  titleSource: string;
  descriptionSource: string;
}

const TYPE_LABELS: Record<TemplateType, string> = {
  product: '商品页',
  category: '分类页',
  article: '文章页',
  shop: '店铺页',
  other: '其他页',
};

/** 变量中文名（存储英文键，界面显示中文，同 v6 templateVariables）。 */
const VARIABLES: Record<TemplateType, Array<[string, string]>> = {
  product: [
    ['productName', '商品名称'],
    ['productDesc', '商品简介'],
    ['brandName', '品牌名称'],
    ['price', '价格'],
    ['categoryName', '分类名称'],
    ['shopName', '店铺名称'],
    ['siteName', '网站名称'],
  ],
  category: [
    ['categoryName', '分类名称'],
    ['categoryDesc', '分类描述'],
    ['siteName', '网站名称'],
  ],
  article: [
    ['articleTitle', '文章标题'],
    ['articleDesc', '文章描述'],
    ['siteName', '网站名称'],
  ],
  shop: [
    ['shopName', '店铺名称'],
    ['shopDesc', '店铺描述'],
    ['siteName', '网站名称'],
  ],
  other: [
    ['pageName', '页面名称'],
    ['siteName', '网站名称'],
  ],
};

const DEFAULT_TITLES: Record<TemplateType, string> = {
  product: '{productName} - {siteName}',
  category: '{categoryName} - {siteName}',
  article: '{articleTitle} - {siteName}',
  shop: '{shopName} - {siteName}',
  other: '{pageName} - {siteName}',
};

const DEFAULT_DESCRIPTIONS: Record<TemplateType, string> = {
  product: '{productDesc}',
  category: '{categoryDesc}',
  article: '{articleDesc}',
  shop: '{shopDesc}',
  other: '',
};

/** 预览示例变量（v6 previewSamples 口径的本地示例，不查库）。 */
const SAMPLE_VARS: Record<TemplateType, Record<string, string>> = {
  product: {
    productName: '退役动力电池模组',
    productDesc: '梯次利用电芯，容量充足，安全合规。',
    brandName: '示例品牌',
    price: '¥1,299.00',
    categoryName: '动力电池',
    shopName: '示例店铺',
  },
  category: { categoryName: '动力电池', categoryDesc: '退役动力电池分类页。' },
  article: { articleTitle: '电池回收指南', articleDesc: '退役电池回收流程说明。' },
  shop: { shopName: '示例店铺', shopDesc: '专注电池循环利用。' },
  other: { pageName: '搜索' },
};

const EMPTY: TemplateSettings = {
  siteName: '',
  shareImage: '',
  templates: {
    product: { title: '', description: '' },
    category: { title: '', description: '' },
    article: { title: '', description: '' },
    shop: { title: '', description: '' },
    other: { title: '', description: '' },
  },
};

export default function SeoTemplateEditor() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [settings, setSettings] = useState<TemplateSettings>(EMPTY);
  const [active, setActive] = useState<TemplateType>('product');
  const [preview, setPreview] = useState<PreviewResult | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiGet<TemplateSettings>('/setting/seo/templates');
      setSettings({ ...EMPTY, ...data, templates: { ...EMPTY.templates, ...(data?.templates || {}) } });
    } catch {
      Toast.error('SEO 模板加载失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const runPreview = useCallback(
    async (type: TemplateType, next: TemplateSettings) => {
      try {
        const result = await apiPost<PreviewResult>('/setting/seo/preview', {
          objectType: type,
          siteName: next.siteName,
          template: next.templates[type],
          variables: SAMPLE_VARS[type],
        });
        setPreview(result);
      } catch {
        setPreview(null);
      }
    },
    [],
  );

  useEffect(() => {
    if (!loading) void runPreview(active, settings);
    // 仅切页签/加载后预览；编辑时由「预览」按钮触发，避免逐字请求
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, loading]);

  const patchTemplate = (type: TemplateType, field: keyof SeoTemplate, value: string) => {
    setSettings((prev) => ({
      ...prev,
      templates: { ...prev.templates, [type]: { ...prev.templates[type], [field]: value } },
    }));
  };

  const insertVariable = (type: TemplateType, field: keyof SeoTemplate, name: string) => {
    const current = settings.templates[type][field];
    patchTemplate(type, field, `${current}{${name}}`);
  };

  const save = async () => {
    setSaving(true);
    try {
      const data = await apiPost<TemplateSettings>('/setting/seo/templates/save', {
        siteName: settings.siteName,
        shareImage: settings.shareImage,
        templates: settings.templates,
      });
      setSettings({ ...EMPTY, ...data, templates: { ...EMPTY.templates, ...(data?.templates || {}) } });
      Toast.success('SEO 模板已保存，PC 前台即时消费');
    } catch {
      Toast.error('SEO 模板保存失败');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Spin />;

  return (
    <Card title="TDK 模板与分享设置" style={{ marginTop: 16 }}>
      <div style={{ display: 'grid', gap: 12, maxWidth: 860 }}>
        <label>
          <Text strong>网站名称</Text>
          <Input
            value={settings.siteName}
            maxLength={60}
            placeholder="显示于各页标题末尾与分享卡片；留空回落商城名称"
            onChange={(value) => setSettings((prev) => ({ ...prev, siteName: value }))}
          />
        </label>
        <label>
          <Text strong>默认分享图</Text>
          <Input
            value={settings.shareImage}
            placeholder="对象无图时 og:image 兜底，建议 1200×630；留空回落站点图标"
            onChange={(value) => setSettings((prev) => ({ ...prev, shareImage: value }))}
          />
        </label>
        <Tabs activeKey={active} onChange={(key) => setActive(key as TemplateType)}>
          {(Object.keys(TYPE_LABELS) as TemplateType[]).map((type) => (
            <TabPane tab={TYPE_LABELS[type]} itemKey={type} key={type}>
              <div style={{ display: 'grid', gap: 12, paddingTop: 12 }}>
                <div>
                  <Text strong>标题模板</Text>
                  <Input
                    value={settings.templates[type].title}
                    maxLength={150}
                    placeholder={DEFAULT_TITLES[type]}
                    onChange={(value) => patchTemplate(type, 'title', value)}
                  />
                  <div style={{ marginTop: 6, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {VARIABLES[type].map(([name, label]) => (
                      <Tag key={name} onClick={() => insertVariable(type, 'title', name)} style={{ cursor: 'pointer' }}>
                        {label}
                      </Tag>
                    ))}
                  </div>
                </div>
                <div>
                  <Text strong>描述模板</Text>
                  <TextArea
                    value={settings.templates[type].description}
                    maxLength={400}
                    rows={3}
                    placeholder={DEFAULT_DESCRIPTIONS[type] || '留空时用首页描述'}
                    onChange={(value) => patchTemplate(type, 'description', value)}
                  />
                  <div style={{ marginTop: 6, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {VARIABLES[type].map(([name, label]) => (
                      <Tag key={name} onClick={() => insertVariable(type, 'description', name)} style={{ cursor: 'pointer' }}>
                        {label}
                      </Tag>
                    ))}
                  </div>
                </div>
                <Text type="tertiary">留空使用默认模板；对象自填 SEO 标题/描述时优先于模板。</Text>
              </div>
            </TabPane>
          ))}
        </Tabs>
        {preview ? (
          <Card title="搜索结果预览（示例数据）" type="inner">
            <div style={{ color: '#1a0dab', fontSize: 18 }}>{preview.title}</div>
            <div style={{ color: '#4d5156', marginTop: 4 }}>{preview.description}</div>
            <Text type="tertiary">
              标题显示长度 {preview.titleLength}/60 · 描述 {preview.descriptionLength}/160 · 来源{' '}
              {preview.titleSource}/{preview.descriptionSource}
            </Text>
          </Card>
        ) : null}
        <div style={{ display: 'flex', gap: 8 }}>
          <Button onClick={() => void runPreview(active, settings)}>预览</Button>
          <Button type="primary" loading={saving} onClick={() => void save()}>
            保存模板
          </Button>
        </div>
      </div>
    </Card>
  );
}
