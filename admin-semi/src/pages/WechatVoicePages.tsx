import { useState } from 'react';
import { Card, Row, Col, Button, Tag, Typography, Space, Switch, Toast } from '@douyinfe/semi-ui';
import { IconVolume2, IconSetting } from '@douyinfe/semi-icons';
import { useI18n } from '../i18n';
import ListPage from '../framework/ListPage';
import type { ColumnConfig } from '../framework/types';

const { Text } = Typography;

/* =========================================================================
 * 2. WechatKeywordReply (wechatKeywordReply 关键字回复)
 * 契约对齐: java/view/admin/src/views/setting/wechat/keywordReply/List.vue
 * labels: 规则名称, 关键词, 回复内容, 启用状态, 创建时间, 启用, 停用, 操作
 * props: ruleName, createdAt
 * ========================================================================= */
export function WechatKeywordReply() {
  const { t } = useI18n();
  const columns: ColumnConfig<any>[] = [
    {
      title: '规则名称',
      dataIndex: 'ruleName',
      width: 160,
      render: (val: any) => val || '--',
    },
    {
      title: '关键词',
      dataIndex: 'keywords',
      width: 220,
      render: (val: any) => {
        if (!val || !Array.isArray(val)) return '--';
        return val.map((k: any, i: number) => (
          <Tag key={i} style={{ marginRight: 4, marginBottom: 4 }}>
            {k.keyword || k.name || k}
          </Tag>
        ));
      },
    },
    {
      title: '回复内容',
      dataIndex: 'replyContent',
      width: 200,
      render: (val: any) => val || '--',
    },
    {
      title: '启用状态',
      dataIndex: 'isEnabled',
      width: 120,
      render: (val: any) => (
        <Tag color={val ? 'green' : 'grey'}>{val ? t('启用') : t('停用')}</Tag>
      ),
    },
    {
      title: '创建时间',
      dataIndex: 'createdAt',
      width: 170,
      render: (val: any) => val || '--',
    },
  ];

  return (
    <div className="wx-reply-page">
      <ListPage
        api="/wechat/keywordRule/list"
        rowKey="id"
        columns={columns}
        filters={[
          { field: 'ruleName', label: '规则名称', type: 'input' },
        ]}
        drawer={{
          title: '关键字回复规则',
          addText: '添加规则',
          width: 600,
          createApi: '/wechat/keywordRule/save',
          updateApi: '/wechat/keywordRule/save',
          deleteApi: '/wechat/keywordRule/del',
          sections: [
            {
              key: 'basic',
              title: '基础配置',
              fields: [
                {
                  field: 'ruleName',
                  label: t('规则名称'),
                  type: 'input',
                  required: true,
                },
                {
                  field: 'keywords',
                  label: t('关键词'),
                  type: 'input',
                  extraText: t('多个关键词用逗号隔开'),
                  required: true,
                },
                {
                  field: 'replyContent',
                  label: t('回复内容'),
                  type: 'textarea',
                  required: true,
                },
                {
                  field: 'replyMode',
                  label: t('回复方式'),
                  type: 'select',
                  options: [
                    { label: t('回复全部'), value: 1 },
                    { label: t('随机回复一条'), value: 2 },
                  ],
                },
                {
                  field: 'isEnabled',
                  label: t('启用状态'),
                  type: 'switch',
                  checkedText: t('启用'),
                  uncheckedText: t('停用'),
                },
              ],
            },
          ],
        }}
      />
    </div>
  );
}

/* =========================================================================
 * 3. WechatAutoReply (wechatAutoReply 自动回复设置)
 * 契约对齐: java/view/admin/src/views/setting/wechat/autoReply/Index.vue
 * labels: 被关注回复, 登录成功回复, 收到消息回复
 * ========================================================================= */
export { WechatAutoReply } from './WechatAutoReply';

/* =========================================================================
 * 4. VoiceBroadcast (voiceBroadcastManage 语音播报管理)
 * 契约对齐: java/view/admin/src/layouts/base/lib/src/VoiceBroadcast/VoiceBroadcastPanel.vue
 * labels: 语音播报设置, 新订单, 已付款订单, 售后申请, 订单取消, 客服消息, 弹窗显示, 试听, 搜索
 * props: msgType, title, content, createTime
 * ========================================================================= */
export function VoiceBroadcast() {
  const { t } = useI18n();
  const [switches, setSwitches] = useState({
    newOrder: true,
    paidOrder: true,
    afterSale: true,
    cancelOrder: true,
    kefuMsg: true,
    popupEnabled: true,
  });

  const onPreview = (label: string) => {
    if ('speechSynthesis' in window) {
      const u = new SpeechSynthesisUtterance(t('您有新的{label}，请及时处理', { label }));
      u.lang = 'zh-CN';
      window.speechSynthesis.speak(u);
    }
    Toast.info(t('正在试听：{label}语音播报', { label }));
  };

  const columns: ColumnConfig<any>[] = [
    { title: 'ID', dataIndex: 'id', width: 80 },
    {
      title: '消息类型',
      dataIndex: 'msgType',
      width: 140,
      render: (value: any) => {
        const map: Record<string, string> = {
          newOrder: '新订单',
          paidOrder: '已付款订单',
          afterSale: '售后申请',
          cancelOrder: '订单取消',
          kefuMsg: '客服消息',
        };
        return <Tag color="blue">{map[value] ? t(map[value]) : value || t('系统通知')}</Tag>;
      },
    },
    { title: '消息标题', dataIndex: 'title', width: 180 },
    { title: '消息内容', dataIndex: 'content', width: 300 },
    { title: '创建时间', dataIndex: 'createTime', width: 170 },
  ];

  return (
    <div>
      <Card title={t('语音播报设置')} style={{ marginBottom: 20 }}>
        <Row gutter={[24, 16]}>
          <Col span={8}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px', background: 'var(--semi-color-fill-0)', borderRadius: 6 }}>
              <Space>
                <IconVolume2 style={{ color: 'var(--semi-color-primary)' }} />
                <Text strong>{t('新订单语音播报')}</Text>
                <Button size="small" theme="borderless" onClick={() => onPreview(t('新订单'))}>{t('试听')}</Button>
              </Space>
              <Switch checked={switches.newOrder} onChange={(v) => setSwitches((s) => ({ ...s, newOrder: v }))} />
            </div>
          </Col>
          <Col span={8}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px', background: 'var(--semi-color-fill-0)', borderRadius: 6 }}>
              <Space>
                <IconVolume2 style={{ color: 'var(--semi-color-success)' }} />
                <Text strong>{t('已付款订单播报')}</Text>
                <Button size="small" theme="borderless" onClick={() => onPreview(t('已付款订单'))}>{t('试听')}</Button>
              </Space>
              <Switch checked={switches.paidOrder} onChange={(v) => setSwitches((s) => ({ ...s, paidOrder: v }))} />
            </div>
          </Col>
          <Col span={8}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px', background: 'var(--semi-color-fill-0)', borderRadius: 6 }}>
              <Space>
                <IconVolume2 style={{ color: 'var(--semi-color-warning)' }} />
                <Text strong>{t('售后申请语音播报')}</Text>
                <Button size="small" theme="borderless" onClick={() => onPreview(t('售后申请'))}>{t('试听')}</Button>
              </Space>
              <Switch checked={switches.afterSale} onChange={(v) => setSwitches((s) => ({ ...s, afterSale: v }))} />
            </div>
          </Col>
          <Col span={8}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px', background: 'var(--semi-color-fill-0)', borderRadius: 6 }}>
              <Space>
                <IconVolume2 style={{ color: 'var(--semi-color-danger)' }} />
                <Text strong>{t('订单取消语音播报')}</Text>
                <Button size="small" theme="borderless" onClick={() => onPreview(t('订单取消'))}>{t('试听')}</Button>
              </Space>
              <Switch checked={switches.cancelOrder} onChange={(v) => setSwitches((s) => ({ ...s, cancelOrder: v }))} />
            </div>
          </Col>
          <Col span={8}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px', background: 'var(--semi-color-fill-0)', borderRadius: 6 }}>
              <Space>
                <IconVolume2 style={{ color: 'var(--semi-color-info)' }} />
                <Text strong>{t('客服消息语音播报')}</Text>
                <Button size="small" theme="borderless" onClick={() => onPreview(t('客服消息'))}>{t('试听')}</Button>
              </Space>
              <Switch checked={switches.kefuMsg} onChange={(v) => setSwitches((s) => ({ ...s, kefuMsg: v }))} />
            </div>
          </Col>
          <Col span={8}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px', background: 'var(--semi-color-fill-0)', borderRadius: 6 }}>
              <Space>
                <IconSetting style={{ color: '#888' }} />
                <Text strong>{t('弹窗显示同步通知')}</Text>
              </Space>
              <Switch checked={switches.popupEnabled} onChange={(v) => setSwitches((s) => ({ ...s, popupEnabled: v }))} />
            </div>
          </Col>
        </Row>
      </Card>

      <ListPage
        api="/msg/adminMsg/list"
        rowKey="id"
        columns={columns}
        filters={[
          {
            field: 'msgType',
            label: '消息类型',
            type: 'select',
            options: [
              { label: '全部', value: '' },
              { label: '新订单', value: 'newOrder' },
              { label: '已付款订单', value: 'paidOrder' },
              { label: '售后申请', value: 'afterSale' },
              { label: '订单取消', value: 'cancelOrder' },
            ],
          },
        ]}
      />
    </div>
  );
}
