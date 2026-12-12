import { useEffect, useState } from 'react';
import { Banner, Button, Input, Select, Switch, Toast } from '@douyinfe/semi-ui';
import { apiGet, apiPost } from '../api';
import { useI18n } from '../i18n';
import SfRiderActions from '../components/SfRiderActions';

/* ==================================================================
   顺丰同城配送配置面（carrier_type=3，原版有 v5.8.67）
   - 平台配置：/o2o/sfDelivery/getPlatformConfig|savePlatformConfig
     （config 键 sfDelivery*；devKey 回显脱敏、留空不修改）
   - 店铺配置：/o2o/sfDelivery/getShopConfig|saveShopConfig
     （shop_sf_delivery_config；bindStatus 0未开通 1已开通 2不可用
      3审核中 4提交中）
   顺丰 API 客户端自研、未经真实商户凭据联调；未启用/无凭据时
   呼叫骑手返回明确关闭提示。
================================================================== */

interface SfPlatformConfig {
  enabled?: number;
  devId?: string;
  devKeyConfigured?: boolean;
  apiUrl?: string;
  remark?: string;
  supplierId?: string;
}

interface SfShopConfig {
  shopId?: number;
  enabled?: number;
  sfShopId?: string;
  sfShopName?: string;
  sfShopType?: number;
  productType?: number;
  bindStatus?: number;
  bindRemark?: string;
  outShopId?: string;
  submittedShopName?: string;
  submittedCityName?: string;
  submittedAddress?: string;
  submittedContactName?: string;
  submittedContactPhone?: string;
}

export default function SfCityDeliveryPanel() {
  const { t } = useI18n();
  const [platform, setPlatform] = useState<SfPlatformConfig>({});
  const [devKey, setDevKey] = useState('');
  const [shop, setShop] = useState<SfShopConfig>({});
  const [saving, setSaving] = useState(false);
  // FIX2-B 手动呼叫区：按商城订单号定位派送单呼叫/取消/查状态。
  const [callOrderIdText, setCallOrderIdText] = useState('');
  const [callOrderId, setCallOrderId] = useState<number | undefined>(undefined);

  useEffect(() => {
    apiGet<SfPlatformConfig>('/o2o/sfDelivery/getPlatformConfig')
      .then((res) => setPlatform(res || {}))
      .catch(() => setPlatform({}));
    apiGet<SfShopConfig>('/o2o/sfDelivery/getShopConfig')
      .then((res) => setShop(res || {}))
      .catch(() => setShop({}));
  }, []);

  const savePlatform = async () => {
    setSaving(true);
    try {
      await apiPost('/o2o/sfDelivery/savePlatformConfig', {
        enabled: Number(platform.enabled) === 1 ? 1 : 0,
        devId: platform.devId || '',
        devKey,
        apiUrl: platform.apiUrl || '',
        remark: platform.remark || '',
        supplierId: platform.supplierId || '',
      });
      setDevKey('');
      Toast.success({ content: t('顺丰同城平台配置已保存') });
    } catch (e) {
      Toast.error({ content: e instanceof Error ? e.message : t('保存失败') });
    } finally {
      setSaving(false);
    }
  };

  const saveShop = async () => {
    setSaving(true);
    try {
      await apiPost('/o2o/sfDelivery/saveShopConfig', {
        enabled: Number(shop.enabled) === 1 ? 1 : 0,
        sfShopId: shop.sfShopId || '',
        sfShopName: shop.sfShopName || '',
        sfShopType: shop.sfShopType,
        productType: shop.productType,
        bindStatus: shop.bindStatus ?? 0,
        bindRemark: shop.bindRemark || '',
        outShopId: shop.outShopId || '',
        submittedShopName: shop.submittedShopName || '',
        submittedCityName: shop.submittedCityName || '',
        submittedAddress: shop.submittedAddress || '',
        submittedContactName: shop.submittedContactName || '',
        submittedContactPhone: shop.submittedContactPhone || '',
      });
      Toast.success({ content: t('顺丰同城店铺配置已保存') });
    } catch (e) {
      Toast.error({ content: e instanceof Error ? e.message : t('保存失败') });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="pmo-form">
      <div className="pmo-section">
        <div className="pmo-section-title">{t('顺丰同城配送')}</div>
        <Banner
          type="info"
          closeIcon={null}
          description={t('备货完成后可呼叫顺丰同城骑手上门取货，费用以顺丰同城实际扣费为准。未启用或未配置凭据时呼叫将提示关闭，不会发单。')}
        />
        <div className="pmo-form-row">
          <span className="pmo-form-label">{t('平台启用顺丰同城')}</span>
          <Switch
            checked={Number(platform.enabled) === 1}
            onChange={(checked) => setPlatform({ ...platform, enabled: checked ? 1 : 0 })}
          />
        </div>
        <div className="pmo-form-row">
          <span className="pmo-form-label">{t('开发者ID（devId）')}</span>
          <Input
            value={platform.devId || ''}
            onChange={(value) => setPlatform({ ...platform, devId: value })}
            placeholder={t('顺丰同城开放平台开发者ID')}
          />
        </div>
        <div className="pmo-form-row">
          <span className="pmo-form-label">{t('开发者密钥（devKey）')}</span>
          <Input
            mode="password"
            value={devKey}
            onChange={setDevKey}
            placeholder={platform.devKeyConfigured ? t('已配置，留空不修改') : t('请输入开发者密钥')}
          />
        </div>
        <div className="pmo-form-row">
          <span className="pmo-form-label">{t('接口地址')}</span>
          <Input
            value={platform.apiUrl || ''}
            onChange={(value) => setPlatform({ ...platform, apiUrl: value })}
            placeholder={t('留空使用默认地址')}
          />
        </div>
        <div className="pmo-form-row">
          <span className="pmo-form-label">{t('供应商ID')}</span>
          <Input
            value={platform.supplierId || ''}
            onChange={(value) => setPlatform({ ...platform, supplierId: value })}
            placeholder={t('选填')}
          />
        </div>
        <div className="pmo-form-row">
          <span className="pmo-form-label">{t('备注')}</span>
          <Input
            value={platform.remark || ''}
            onChange={(value) => setPlatform({ ...platform, remark: value })}
            placeholder={t('选填')}
          />
        </div>
        <Button loading={saving} onClick={savePlatform}>
          {t('保存平台配置')}
        </Button>
      </div>

      <div className="pmo-section">
        <div className="pmo-section-title">{t('本店顺丰同城')}</div>
        <div className="pmo-form-row">
          <span className="pmo-form-label">{t('本店启用顺丰运力')}</span>
          <Switch
            checked={Number(shop.enabled) === 1}
            onChange={(checked) => setShop({ ...shop, enabled: checked ? 1 : 0 })}
          />
        </div>
        <div className="pmo-form-row">
          <span className="pmo-form-label">{t('顺丰店铺ID')}</span>
          <Input
            value={shop.sfShopId || ''}
            onChange={(value) => setShop({ ...shop, sfShopId: value })}
            placeholder={t('顺丰同城分配的门店ID')}
          />
        </div>
        <div className="pmo-form-row">
          <span className="pmo-form-label">{t('顺丰店铺名称')}</span>
          <Input
            value={shop.sfShopName || ''}
            onChange={(value) => setShop({ ...shop, sfShopName: value })}
            placeholder={t('选填')}
          />
        </div>
        <div className="pmo-form-row">
          <span className="pmo-form-label">{t('开通状态')}</span>
          <Select
            value={shop.bindStatus ?? 0}
            onChange={(value) => setShop({ ...shop, bindStatus: Number(value) })}
            optionList={[
              { value: 0, label: t('未开通') },
              { value: 1, label: t('已开通') },
              { value: 2, label: t('不可用') },
              { value: 3, label: t('审核中') },
              { value: 4, label: t('提交中') },
            ]}
          />
        </div>
        <div className="pmo-form-row">
          <span className="pmo-form-label">{t('提交门店名称')}</span>
          <Input
            value={shop.submittedShopName || ''}
            onChange={(value) => setShop({ ...shop, submittedShopName: value })}
            placeholder={t('选填')}
          />
        </div>
        <div className="pmo-form-row">
          <span className="pmo-form-label">{t('提交城市')}</span>
          <Input
            value={shop.submittedCityName || ''}
            onChange={(value) => setShop({ ...shop, submittedCityName: value })}
            placeholder={t('选填')}
          />
        </div>
        <div className="pmo-form-row">
          <span className="pmo-form-label">{t('提交门店地址')}</span>
          <Input
            value={shop.submittedAddress || ''}
            onChange={(value) => setShop({ ...shop, submittedAddress: value })}
            placeholder={t('选填')}
          />
        </div>
        <div className="pmo-form-row">
          <span className="pmo-form-label">{t('联系人')}</span>
          <Input
            value={shop.submittedContactName || ''}
            onChange={(value) => setShop({ ...shop, submittedContactName: value })}
            placeholder={t('选填')}
          />
        </div>
        <div className="pmo-form-row">
          <span className="pmo-form-label">{t('联系电话')}</span>
          <Input
            value={shop.submittedContactPhone || ''}
            onChange={(value) => setShop({ ...shop, submittedContactPhone: value })}
            placeholder={t('选填')}
          />
        </div>
        <Button loading={saving} onClick={saveShop}>
          {t('保存店铺配置')}
        </Button>
      </div>

      <div className="pmo-section">
        <div className="pmo-section-title">{t('呼叫顺丰骑手')}</div>
        <Banner
          type="info"
          closeIcon={null}
          description={t('输入商城订单号后查看该单顺丰同城状态；未启用或未配置凭据时按钮置灰并提示原因，不会发单。订单详情内亦可直接呼叫。')}
        />
        <div className="pmo-form-row">
          <span className="pmo-form-label">{t('商城订单号（ID）')}</span>
          <Input
            value={callOrderIdText}
            onChange={setCallOrderIdText}
            placeholder={t('请输入订单ID')}
            style={{ width: 220 }}
          />
          <Button
            onClick={() => {
              const id = Number(callOrderIdText.trim());
              if (!Number.isSafeInteger(id) || id <= 0) {
                Toast.warning({ content: t('请输入正确的订单ID') });
                return;
              }
              setCallOrderId(id);
            }}
          >
            {t('查询')}
          </Button>
        </div>
        <SfRiderActions key={callOrderId || 'none'} orderId={callOrderId} />
      </div>
    </div>
  );
}
