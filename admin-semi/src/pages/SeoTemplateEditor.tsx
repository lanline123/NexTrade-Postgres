import React, { useCallback, useEffect, useState } from 'react';
import { Button, Card, Input, TabPane, Tabs, Tag, TextArea, Toast, Typography } from '@douyinfe/semi-ui';
import { apiGet, apiPost } from '../api';
import AdminPage from '../framework/AdminPage';

/**
 * TDK 模板编辑面（原版有 · v6.0.1 BasicTab 模板区）。
 * 接口：GET /setting/seo/templates、POST /setting/seo/templates/save、
 * POST /setting/seo/preview（后端渲染预览，与店面同口径）。
 * 2026-12-16【我方改口径，用户令】从 SEO设置页下方拆出，独立三级
 * 入口「TDK与分享」（seoTdkManage）；siteName/分享图与五类模板
 * 保存后 PC 全站消费（/api/sys/seo/templates），不再只写不读。
 */

const cardStyle: React.CSSProperties = {
  borderRadius: 12,
  border: '1px solid var(--semi-color-border)',
  boxShadow: '0 1px 4px rgba(0,0,0,0.04)',
};

const fieldLabel: React.CSSProperties = { display: 'grid', gap: 6 };

const pillStyle: React.CSSProperties = {
  cursor: 'pointer',
  borderRadius: 999,
  padding: '2px 10px',
};

const { Text } = Typography;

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

  const lengthBar = (len: number, max: number) => (
    <div
      style={{
        width: 120,
        height: 6,
        borderRadius: 999,
        background: 'var(--semi-color-fill-0)',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          width: `${Math.min(100, Math.round((len / max) * 100))}%`,
          height: '100%',
          borderRadius: 999,
          background: len > max ? 'var(--semi-color-danger)' : 'var(--semi-color-success)',
        }}
      />
    </div>
  );

  return (
    <AdminPage variant="form" width="standard" state={loading ? 'loading' : 'ready'}>
      <div style={{ display: 'grid', gap: 16 }}>
        <Card title="基础分享" style={cardStyle}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
              gap: 16,
            }}
          >
            <label style={fieldLabel}>
              <Text strong>网站名称</Text>
              <Input
                value={settings.siteName}
                maxLength={60}
                placeholder="显示于各页标题末尾与分享卡片；留空回落商城名称"
                onChange={(value) => setSettings((prev) => ({ ...prev, siteName: value }))}
              />
              <Text type="tertiary" size="small">
                拼在各页标题末尾，分享卡片同步露出。
              </Text>
            </label>
            <label style={fieldLabel}>
              <Text strong>默认分享图</Text>
              <Input
                value={settings.shareImage}
                placeholder="对象无图时 og:image 兜底，建议 1200×630；留空回落站点图标"
                onChange={(value) => setSettings((prev) => ({ ...prev, shareImage: value }))}
              />
              <Text type="tertiary" size="small">
                页面/商品没图时，分享卡片兜底显示这张图。
              </Text>
            </label>
          </div>
          {settings.shareImage ? (
            <img
              src={settings.shareImage}
              alt="默认分享图预览"
              style={{
                marginTop: 12,
                width: 240,
                aspectRatio: '1200 / 630',
                objectFit: 'cover',
                borderRadius: 8,
                border: '1px solid var(--semi-color-border)',
              }}
            />
          ) : null}
        </Card>

        <Card title="页面模板" style={cardStyle}>
          <Tabs activeKey={active} onChange={(key) => setActive(key as TemplateType)}>
            {(Object.keys(TYPE_LABELS) as TemplateType[]).map((type) => (
              <TabPane tab={TYPE_LABELS[type]} itemKey={type} key={type}>
                <div style={{ display: 'grid', gap: 16, paddingTop: 12 }}>
                  <div style={fieldLabel}>
                    <Text strong>标题模板</Text>
                    <Input
                      value={settings.templates[type].title}
                      maxLength={150}
                      placeholder={DEFAULT_TITLES[type]}
                      onChange={(value) => patchTemplate(type, 'title', value)}
                    />
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                      <Text type="tertiary" size="small">
                        点变量插入：
                      </Text>
                      {VARIABLES[type].map(([name, label]) => (
                        <Tag
                          key={name}
                          color="blue"
                          onClick={() => insertVariable(type, 'title', name)}
                          style={pillStyle}
                        >
                          {label}
                        </Tag>
                      ))}
                    </div>
                  </div>
                  <div style={fieldLabel}>
                    <Text strong>描述模板</Text>
                    <TextArea
                      value={settings.templates[type].description}
                      maxLength={400}
                      rows={3}
                      placeholder={DEFAULT_DESCRIPTIONS[type] || '留空时用首页描述'}
                      onChange={(value: string) => patchTemplate(type, 'description', value)}
                    />
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                      <Text type="tertiary" size="small">
                        点变量插入：
                      </Text>
                      {VARIABLES[type].map(([name, label]) => (
                        <Tag
                          key={name}
                          color="blue"
                          onClick={() => insertVariable(type, 'description', name)}
                          style={pillStyle}
                        >
                          {label}
                        </Tag>
                      ))}
                    </div>
                  </div>
                  <Text type="tertiary" size="small">
                    留空使用默认模板；对象自填 SEO 标题/描述时优先于模板。
                  </Text>
                </div>
              </TabPane>
            ))}
          </Tabs>
        </Card>

        {preview ? (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
              gap: 16,
            }}
          >
            <Card title="搜索结果预览（示例数据）" style={cardStyle}>
              <div style={{ color: '#1a0dab', fontSize: 18, lineHeight: 1.4 }}>{preview.title}</div>
              <div style={{ color: '#4d5156', marginTop: 4, lineHeight: 1.6 }}>{preview.description}</div>
              <div style={{ display: 'grid', gap: 6, marginTop: 12 }}>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <Text type="tertiary" size="small">
                    标题 {preview.titleLength}/60
                  </Text>
                  {lengthBar(preview.titleLength, 60)}
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <Text type="tertiary" size="small">
                    描述 {preview.descriptionLength}/160
                  </Text>
                  {lengthBar(preview.descriptionLength, 160)}
                </div>
                <Text type="tertiary" size="small">
                  来源 {preview.titleSource}/{preview.descriptionSource}
                </Text>
              </div>
            </Card>
            <Card title="分享卡片预览" style={cardStyle}>
              <div
                style={{
                  border: '1px solid var(--semi-color-border)',
                  borderRadius: 12,
                  overflow: 'hidden',
                  maxWidth: 360,
                }}
              >
                {settings.shareImage ? (
                  <img
                    src={settings.shareImage}
                    alt="分享图"
                    style={{ width: '100%', aspectRatio: '1200 / 630', objectFit: 'cover', display: 'block' }}
                  />
                ) : (
                  <div
                    style={{
                      aspectRatio: '1200 / 630',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      background: 'var(--semi-color-fill-0)',
                    }}
                  >
                    <Text type="tertiary">未设分享图，回落站点图标</Text>
                  </div>
                )}
                <div style={{ padding: '10px 14px' }}>
                  <div style={{ fontWeight: 600, lineHeight: 1.4 }}>{preview.title}</div>
                  <div style={{ color: 'var(--semi-color-text-2)', marginTop: 2, lineHeight: 1.5 }}>
                    {preview.description}
                  </div>
                </div>
              </div>
            </Card>
          </div>
        ) : null}

        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <Button onClick={() => void runPreview(active, settings)}>预览</Button>
          <Button type="primary" loading={saving} onClick={() => void save()}>
            保存模板
          </Button>
        </div>
      </div>
    </AdminPage>
  );
}
