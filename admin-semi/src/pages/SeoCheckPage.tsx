import { useSearchTab } from '../search/navigation';
import React, { useCallback, useEffect, useState } from 'react';
import {
  Button,
  Card,
  Descriptions,
  Form,
  Input,
  Pagination,
  Select,
  SideSheet,
  Spin,
  TabPane,
  Table,
  Tabs,
  Tag,
  Toast,
  Typography,
} from '@douyinfe/semi-ui';
import { apiGet, apiPost } from '../api';
import { useI18n } from '../i18n';

/**
 * 收录检查 / 内容排查（原版有 · v6.0.1，SeoIndexingService / SeoIssueService）。
 * 接口：GET /setting/seo/indexing、POST /setting/seo/indexing/check、
 * GET /setting/seo/issues（读 seo_issue 落表）、POST /setting/seo/issues/recheck、
 * GET /setting/seo/objectSeo、POST /setting/seo/saveObjectSeo（编辑抽屉直改）。
 * 检查目标为全局设置里的 PC 端域名（pcDomain）。
 */

const { Text } = Typography;

interface CheckItem {
  key: string;
  status: 'pass' | 'fail' | 'unchecked' | string;
  reason?: string;
}

interface IndexingOverview {
  pcDomain?: string;
  sitemapUrl?: string;
  robotsUrl?: string;
  counts?: Record<string, number>;
  issueCounts?: Record<string, number>;
}

interface IssueRow {
  objectType: string;
  objectId: number;
  name: string;
  sn?: string;
  issues: string[];
  seoIdentification?: string;
  seoTitle?: string;
  seoDescription?: string;
  url?: string;
  title?: string;
  titleLength?: number;
  descriptionLength?: number;
}

interface ObjectSeo {
  objectType: string;
  objectId: number;
  name: string;
  sn?: string;
  seoTitle?: string;
  seoDescription?: string;
  seoIdentification?: string;
  issues?: string[];
}

const CHECK_LABELS: Record<string, string> = {
  robots: 'robots.txt',
  sitemap: 'sitemap.xml',
  ssr: '首屏服务端输出（标题/描述）',
  notFound: '不存在商品返回 404',
  verification: '站长验证 meta',
  mobileRedirect: '移动端服务端跳转',
};

const ISSUE_LABELS: Record<string, string> = {
  no_title: '缺标题',
  duplicate_title: '标题重复',
  too_long: '标题/描述过长',
  no_description: '缺描述',
  no_keywords: '缺关键词',
  no_slug: '缺 SEO 链接',
};

const TYPE_LABELS: Record<string, string> = {
  product: '商品',
  category: '分类',
  article: '文章',
  brand: '品牌',
};

function statusTag(status: string) {
  if (status === 'pass') return <Tag color="green">通过</Tag>;
  if (status === 'fail') return <Tag color="red">不通过</Tag>;
  return <Tag color="grey">未检查</Tag>;
}

export default function SeoCheckPage() {
  const [tab, setTab] = useState('indexing');
  useSearchTab(setTab, ['indexing', 'issues']);
  const { t } = useI18n();
  const [overview, setOverview] = useState<IndexingOverview | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(false);
  const [checking, setChecking] = useState(false);
  const [checkResult, setCheckResult] = useState<{
    checkedAt?: string;
    reachable?: boolean;
    staticDeploy?: boolean;
    items?: CheckItem[];
  } | null>(null);

  const [objectType, setObjectType] = useState('product');
  const [issueType, setIssueType] = useState('');
  const [keyword, setKeyword] = useState('');
  const [issues, setIssues] = useState<IssueRow[]>([]);
  const [issueTotal, setIssueTotal] = useState(0);
  const [issuePage, setIssuePage] = useState(1);
  const [issuesLoading, setIssuesLoading] = useState(false);
  const [rechecking, setRechecking] = useState(false);
  const [drawerRow, setDrawerRow] = useState<IssueRow | null>(null);
  const [drawerData, setDrawerData] = useState<ObjectSeo | null>(null);
  const [drawerLoading, setDrawerLoading] = useState(false);
  const [drawerSaving, setDrawerSaving] = useState(false);

  const loadOverview = useCallback(async () => {
    setOverviewLoading(true);
    try {
      setOverview(await apiGet<IndexingOverview>('/setting/seo/indexing'));
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('加载收录概览失败') });
    } finally {
      setOverviewLoading(false);
    }
  }, [t]);

  const loadIssues = useCallback(async () => {
    setIssuesLoading(true);
    try {
      const res = await apiGet<{ records?: IssueRow[]; total?: number }>('/setting/seo/issues', {
        objectType,
        issueType: issueType || undefined,
        keyword: keyword || undefined,
        page: issuePage,
        size: 15,
      });
      setIssues(res?.records || []);
      setIssueTotal(Number(res?.total || 0));
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('加载内容排查失败') });
    } finally {
      setIssuesLoading(false);
    }
  }, [objectType, issueType, keyword, issuePage, t]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    void loadIssues();
  }, [loadIssues]);

  const runCheck = async () => {
    setChecking(true);
    try {
      const res = await apiPost<typeof checkResult>('/setting/seo/indexing/check');
      setCheckResult(res);
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('收录检查失败') });
    } finally {
      setChecking(false);
    }
  };

  const runRecheck = async () => {
    setRechecking(true);
    try {
      const res = await apiPost<{ totalIssues?: number }>('/setting/seo/issues/recheck');
      Toast.success({
        content: `${t('内容检查已重新计算')}（${t('问题标记')} ${res?.totalIssues ?? 0}）`,
      });
      setIssuePage(1);
      await Promise.all([loadIssues(), loadOverview()]);
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('重新检查失败') });
    } finally {
      setRechecking(false);
    }
  };

  const openDrawer = async (row: IssueRow) => {
    setDrawerRow(row);
    setDrawerData(null);
    setDrawerLoading(true);
    try {
      const data = await apiGet<ObjectSeo>('/setting/seo/objectSeo', {
        objectType: row.objectType,
        objectId: row.objectId,
      });
      setDrawerData(data);
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('加载 SEO 信息失败') });
      setDrawerRow(null);
    } finally {
      setDrawerLoading(false);
    }
  };

  const saveDrawer = async (values: Record<string, any>) => {
    if (!drawerRow) return;
    setDrawerSaving(true);
    try {
      await apiPost('/setting/seo/saveObjectSeo', {
        objectType: drawerRow.objectType,
        objectId: drawerRow.objectId,
        seoTitle: values.seoTitle || '',
        seoDescription: values.seoDescription || '',
        seoIdentification:
          drawerRow.objectType === 'article' ? undefined : values.seoIdentification || '',
      });
      Toast.success({ content: t('SEO 信息已保存') });
      setDrawerRow(null);
      setDrawerData(null);
      await Promise.all([loadIssues(), loadOverview()]);
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('保存 SEO 信息失败') });
    } finally {
      setDrawerSaving(false);
    }
  };

  const counts = overview?.counts || {};
  const issueCounts = overview?.issueCounts || {};

  return (
    <Tabs type="line" activeKey={tab} onChange={(key) => setTab(String(key))}>
      <TabPane tab={t('收录检查')} itemKey="indexing">
        <Spin spinning={overviewLoading}>
          <Card title={t('收录概览')} style={{ marginBottom: 16 }}>
            <Descriptions
              data={[
                { key: t('PC 端域名'), value: overview?.pcDomain || t('未配置（请在全局设置 / 域名设置里填写）') },
                { key: 'sitemap.xml', value: overview?.sitemapUrl || '-' },
                { key: 'robots.txt', value: overview?.robotsUrl || '-' },
                {
                  key: t('可索引数量'),
                  value: ['product', 'category', 'article', 'brand']
                    .map((k) => `${t(TYPE_LABELS[k])} ${counts[k] ?? 0}`)
                    .join(' · '),
                },
                {
                  key: t('内容问题对象'),
                  value: ['product', 'category', 'article']
                    .map((k) => `${t(TYPE_LABELS[k])} ${issueCounts[k] ?? 0}`)
                    .join(' · '),
                },
              ]}
            />
            <Button theme="solid" type="primary" loading={checking} onClick={runCheck} style={{ marginTop: 16 }}>
              {t('开始收录检查')}
            </Button>
            {checkResult?.checkedAt ? (
              <Text type="tertiary" style={{ marginLeft: 12 }}>
                {t('检查时间')}：{checkResult.checkedAt}
                {checkResult.reachable === false ? ` · ${t('无法访问店面')}` : ''}
                {checkResult.staticDeploy ? ` · ${t('疑似静态壳部署')}` : ''}
              </Text>
            ) : null}
          </Card>
          {checkResult?.items ? (
            <Card title={t('检查结果')}>
              <Table
                dataSource={checkResult.items}
                pagination={false}
                rowKey="key"
                columns={[
                  {
                    title: t('检查项'),
                    dataIndex: 'key',
                    render: (key: string) => t(CHECK_LABELS[key] || key),
                  },
                  { title: t('状态'), dataIndex: 'status', width: 120, render: statusTag },
                  { title: t('说明'), dataIndex: 'reason', render: (v: string) => v || '-' },
                ]}
              />
            </Card>
          ) : null}
        </Spin>
      </TabPane>
      <TabPane tab={t('内容排查')} itemKey="issues">
        <Card>
          <div style={{ display: 'flex', gap: 12, marginBottom: 16, flexWrap: 'wrap' }}>
            <Select
              value={objectType}
              style={{ width: 140 }}
              optionList={['product', 'category', 'article'].map((k) => ({
                label: t(TYPE_LABELS[k]),
                value: k,
              }))}
              onChange={(v) => {
                setObjectType(String(v));
                setIssuePage(1);
              }}
            />
            <Select
              value={issueType}
              style={{ width: 180 }}
              optionList={[
                { label: t('全部问题'), value: '' },
                ...Object.entries(ISSUE_LABELS).map(([value, label]) => ({ label: t(label), value })),
              ]}
              onChange={(v) => {
                setIssueType(String(v ?? ''));
                setIssuePage(1);
              }}
            />
            <Input
              value={keyword}
              placeholder={t('按名称 / 编号搜索')}
              style={{ width: 220 }}
              onChange={(v) => setKeyword(v)}
              onEnterPress={() => {
                setIssuePage(1);
                void loadIssues();
              }}
            />
            <Button onClick={() => void loadIssues()}>{t('查询')}</Button>
            <Button loading={rechecking} onClick={() => void runRecheck()}>
              {t('重新检查')}
            </Button>
          </div>
          <Spin spinning={issuesLoading}>
            <Table
              dataSource={issues}
              pagination={false}
              rowKey={(row?: IssueRow) => (row ? `${row.objectType}-${row.objectId}` : '')}
              columns={[
                {
                  title: t('对象'),
                  render: (_: unknown, row: IssueRow) => (
                    <div>
                      <div>{row.name || '-'}</div>
                      <Text type="tertiary" size="small">
                        {row.sn ? `${row.sn} · ` : ''}#{row.objectId}
                      </Text>
                    </div>
                  ),
                },
                {
                  title: t('问题'),
                  dataIndex: 'issues',
                  render: (list: string[]) => (
                    <span style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                      {(list || []).map((issue) => (
                        <Tag key={issue} color="orange">
                          {t(ISSUE_LABELS[issue] || issue)}
                        </Tag>
                      ))}
                    </span>
                  ),
                },
                {
                  title: t('标题（显示长度）'),
                  render: (_: unknown, row: IssueRow) =>
                    `${row.title || '-'}（${row.titleLength ?? 0}）`,
                },
                {
                  title: t('描述长度'),
                  dataIndex: 'descriptionLength',
                  width: 100,
                  render: (v: number) => v ?? 0,
                },
                {
                  title: t('SEO标题'),
                  dataIndex: 'seoTitle',
                  render: (v: string) => v || '-',
                },
                {
                  title: t('页面链接'),
                  render: (_: unknown, row: IssueRow) =>
                    row.url ? (
                      <a href={row.url} target="_blank" rel="noreferrer">
                        {row.seoIdentification || row.url}
                      </a>
                    ) : (
                      '-'
                    ),
                },
                {
                  title: t('操作'),
                  width: 90,
                  render: (_: unknown, row: IssueRow) => (
                    <Button theme="borderless" type="primary" onClick={() => void openDrawer(row)}>
                      {t('编辑')}
                    </Button>
                  ),
                },
              ]}
            />
            <Pagination
              total={issueTotal}
              pageSize={15}
              currentPage={issuePage}
              onPageChange={setIssuePage}
              style={{ marginTop: 16, justifyContent: 'flex-end' }}
            />
          </Spin>
        </Card>
      </TabPane>
      <SideSheet
        title={
          drawerRow
            ? `${t('编辑 SEO')} — ${t(TYPE_LABELS[drawerRow.objectType] || drawerRow.objectType)}`
            : t('编辑 SEO')
        }
        visible={Boolean(drawerRow)}
        width={640}
        onCancel={() => {
          setDrawerRow(null);
          setDrawerData(null);
        }}
        footer={null}
      >
        <Spin spinning={drawerLoading}>
          {drawerRow && drawerData ? (
            <Form
              key={`${drawerData.objectType}-${drawerData.objectId}`}
              labelPosition="top"
              initValues={{
                seoTitle: drawerData.seoTitle || '',
                seoDescription: drawerData.seoDescription || '',
                seoIdentification: drawerData.seoIdentification || '',
              }}
              onSubmit={(values) => void saveDrawer(values)}
            >
              <Descriptions
                data={[
                  { key: t('对象'), value: drawerData.name || '-' },
                  ...(drawerData.sn ? [{ key: t('编号'), value: drawerData.sn }] : []),
                  {
                    key: t('当前问题'),
                    value: (drawerData.issues || []).length
                      ? (drawerData.issues || []).map((i) => t(ISSUE_LABELS[i] || i)).join('、')
                      : t('无'),
                  },
                ]}
              />
              <Form.Input
                field="seoTitle"
                label={t('SEO标题')}
                placeholder={t('留空时使用名称（最多 150 个字符）')}
                maxLength={150}
                showClear
              />
              <Form.TextArea
                field="seoDescription"
                label={t('SEO描述')}
                placeholder={t('留空时使用对象描述（最多 400 个字符）')}
                maxLength={400}
                autosize={{ minRows: 3, maxRows: 6 }}
              />
              {drawerRow.objectType !== 'article' ? (
                <Form.Input
                  field="seoIdentification"
                  label={t('SEO标识')}
                  placeholder={t('小写字母、数字与中划线，留空清除')}
                  maxLength={80}
                  showClear
                />
              ) : null}
              <div className="modal-footer">
                <Button
                  onClick={() => {
                    setDrawerRow(null);
                    setDrawerData(null);
                  }}
                >
                  {t('取消')}
                </Button>
                <Button theme="solid" type="primary" htmlType="submit" loading={drawerSaving}>
                  {t('保存')}
                </Button>
              </div>
            </Form>
          ) : null}
        </Spin>
      </SideSheet>
    </Tabs>
  );
}
