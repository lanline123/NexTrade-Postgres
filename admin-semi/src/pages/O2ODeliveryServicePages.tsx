import { useEffect, useState } from 'react';
import {
  Banner,
  Button,
  Card,
  Input,
  InputNumber,
  Radio,
  RadioGroup,
  SideSheet,
  Spin,
  Switch,
  TabPane,
  Table,
  Tabs,
  Tag,
  Toast,
  Typography,
} from '@douyinfe/semi-ui';
import { IconInfoCircle, IconPlus } from '@douyinfe/semi-icons';
import DeliveryRadiusMap from '../components/DeliveryRadiusMap';
import SfCityDeliveryPanel from './SfCityDeliveryPanel';
import { apiGet, apiPost } from '../api';
import { useI18n } from '../i18n';
import './premium-o2o-settings.css';

const { Text } = Typography;

/* ==================================================================
   同城配送 / 上门服务 ×2（intraCityDeliveryManage / homeServiceManage）

   无 5.8.57 旧 Vue 源码；契约来源（双交叉验证）：
   1. 旧版前端 API/类型（java/view/admin/src/api/setting/intraCityDelivery.ts、
      homeService.ts 与 types/setting/intraCityDelivery.d.ts、homeService.d.ts）；
   2. 5.8.60 o2o_admin 打包产物（D:/tigshop/前端页面/5.8.60/o2o_admin/admin/assets）：
      - intraCityDeliveryManage → Index-DxS6HNBh.js + DeliverySettingsTab-CpxMLPEz.js
        + intraCityDelivery-CfD3lDKf.js（API chunk）
      - homeServiceManage → Index-BP1Dj6g3.js + serviceStaffConfig-Dd4b5rVi.js（API chunk）

   Rust 端点核对：
   - /o2o/intraCityDelivery/platformConfig/getConfig（GET，lowfreq_extra.rs h_12，
     cfg_get! o2oIntraCityDeliveryConfig）与
     /o2o/intraCityDelivery/platformConfig/saveConfig（POST h_13，cfg_set!）；
     另有门店级 /o2o/localDelivery/getConfig（o2o/local_delivery.rs，仅 GET）。
   - /o2o/homeService/getConfig（GET，o2o/home_service.rs，读 shop_home_service_config 表）
     与 /o2o/homeService/saveConfig（POST，lowfreq_extra.rs h_10，cfg_set!
     o2oHomeServiceConfig 写 config 表）——读写存储不一致，见 spec backendReady。
================================================================== */

/* ==================================================================
   1. 同城配送（IntraCityDelivery / intraCityDeliveryManage）
   平台同城配送总控：IntraCityPlatformConfig
   intraCityDeliveryEnabled / intraCitySelfDeliveryEnabled /
   intraCityThirdPartyDeliveryEnabled（0/1）+
   intraCityMinOrderAmountBasis 起送价计算口径（原版 v5.8.63：
   1=券后金额 / 2=商品原价；我方增 3=活动价、优惠券抵扣前
   现行口径为默认，缺省回 3 不改变存量门槛）
================================================================== */
interface IntraCityPlatformConfig {
  intraCityDeliveryEnabled?: number;
  intraCitySelfDeliveryEnabled?: number;
  intraCityThirdPartyDeliveryEnabled?: number;
  intraCityMinOrderAmountBasis?: number;
}

interface LocalDeliveryRule {
  distanceThreshold: number;
  distanceUnit: number;
  additionalFee: number;
  sortOrder?: number;
}

interface LocalDeliveryTimeSlot {
  start: string; // HH:mm
  end: string; // HH:mm
  capacity: number; // 每时段最大单量，0 = 不限量
}

interface LocalDeliveryConfig {
  enabled?: number;
  deliveryRadius?: number;
  minOrderAmount?: number;
  baseDeliveryFee?: number;
  distancePricingEnabled?: number;
  orderDispatchMode?: number;
  pickupPhotoEnabled?: number;
  deliveryCompletePhotoEnabled?: number;
  defaultServiceFeeType?: number;
  defaultServiceFeeValue?: number;
  distancePricingList?: LocalDeliveryRule[];
  // 送达时间选择（我方新增，论坛帖 467744）：开关默认关，开启后买家
  // 在同城配送结算时必须选择送达时段；timeSlots 为每日时段定义，
  // bookingDays 为含今天的可预约天数（1..7），cutoffMinutes 为当日
  // 时段提前截单分钟数（时段开始前不足该分钟数不可选）
  timeSlotEnabled?: number;
  timeSlots?: LocalDeliveryTimeSlot[];
  bookingDays?: number;
  cutoffMinutes?: number;
  // 超距也接（我方新增）：0-关闭（超配送半径下单拦截，默认），
  // 1-开启（超距订单照常接）
  allowOverRangeDelivery?: number;
}

interface MeituanPlatformConfig {
  meituanDeliveryEnabled?: number;
  meituanDeliveryAppKey?: string;
  meituanDeliveryAppSecret?: string;
  meituanDeliveryApiUrl?: string;
  meituanDeliveryRemark?: string;
}

const DEFAULT_MEITUAN: MeituanPlatformConfig = {
  meituanDeliveryEnabled: 0,
  meituanDeliveryAppKey: '',
  meituanDeliveryAppSecret: '',
  meituanDeliveryApiUrl: '',
  meituanDeliveryRemark: '',
};

// EP94/95 平台门店全 12 字段（FIX3-D：此前仅 6 项只读展示、saveStoreSelfOperated 无入口）
interface StoreSelfOperatedInfo {
  storeSelfOperatedName?: string;
  storeSelfOperatedLogo?: string;
  storeSelfOperatedRegion?: string;
  storeSelfOperatedAddress?: string;
  storeSelfOperatedLongitude?: string | number;
  storeSelfOperatedLatitude?: string | number;
  storeSelfOperatedPhone?: string;
  storeSelfOperatedDescription?: string;
  storeSelfOperatedStatus?: number;
  storeSelfOperatedContactJson?: string;
  storeSelfOperatedOpenCloseJson?: string;
  storeSelfOperatedTipsJson?: string;
}

const DEFAULT_INTRA_CITY: IntraCityPlatformConfig = {
  intraCityDeliveryEnabled: 1,
  intraCitySelfDeliveryEnabled: 1,
  intraCityThirdPartyDeliveryEnabled: 0,
  intraCityMinOrderAmountBasis: 3,
};

// 起送价口径归一：仅 1/2 为原版档位，其余（含缺失）回默认 3 现行口径
const normalizeMinOrderBasis = (value: unknown): number =>
  Number(value) === 1 ? 1 : Number(value) === 2 ? 2 : 3;

const DEFAULT_LOCAL_DELIVERY: LocalDeliveryConfig = {
  enabled: 0,
  deliveryRadius: 1,
  minOrderAmount: 0,
  baseDeliveryFee: 0,
  distancePricingEnabled: 0,
  orderDispatchMode: 1,
  pickupPhotoEnabled: 0,
  deliveryCompletePhotoEnabled: 0,
  defaultServiceFeeType: 0,
  defaultServiceFeeValue: 0,
  distancePricingList: [],
  timeSlotEnabled: 0,
  timeSlots: [],
  bookingDays: 2,
  cutoffMinutes: 30,
  allowOverRangeDelivery: 0,
};

export function IntraCityDelivery() {
  const { t } = useI18n();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [config, setConfig] = useState<IntraCityPlatformConfig>(DEFAULT_INTRA_CITY);
  const [activeTab, setActiveTab] = useState('delivery');
  const [local, setLocal] = useState<LocalDeliveryConfig>(DEFAULT_LOCAL_DELIVERY);
  const [store, setStore] = useState<StoreSelfOperatedInfo>({});
  const [storeSaving, setStoreSaving] = useState(false);
  const [thirdPartyVisible, setThirdPartyVisible] = useState(false);
  const [thirdPartyLoading, setThirdPartyLoading] = useState(false);
  const [thirdPartySaving, setThirdPartySaving] = useState(false);
  const [thirdPartyError, setThirdPartyError] = useState('');
  const [thirdPartyUnavailable, setThirdPartyUnavailable] = useState(false);
  const [meituan, setMeituan] = useState<MeituanPlatformConfig>(DEFAULT_MEITUAN);

  const toNumber = (value: unknown, fallback = 0) => {
    const num = Number(value);
    return Number.isNaN(num) ? fallback : num;
  };

  useEffect(() => {
    let alive = true;
    setLoading(true);
    Promise.all([
      apiGet<IntraCityPlatformConfig>('/o2o/intraCityDelivery/platformConfig/getConfig'),
      apiGet<LocalDeliveryConfig>('/o2o/localDelivery/getConfig'),
      apiGet<StoreSelfOperatedInfo>('/setting/config/storeSelfOperatedSettings').catch(() => ({})),
    ])
      .then(([platformRes, localRes, storeRes]) => {
        if (!alive) return;
        setConfig({
          ...DEFAULT_INTRA_CITY,
          ...(platformRes || {}),
          intraCityMinOrderAmountBasis: normalizeMinOrderBasis(
            platformRes?.intraCityMinOrderAmountBasis,
          ),
        });
        setLocal({
          ...DEFAULT_LOCAL_DELIVERY,
          ...(localRes || {}),
          deliveryRadius: toNumber(localRes?.deliveryRadius, 1),
          minOrderAmount: toNumber(localRes?.minOrderAmount, 0),
          baseDeliveryFee: toNumber(localRes?.baseDeliveryFee, 0),
          defaultServiceFeeType: Number(localRes?.defaultServiceFeeType) === 1 ? 1 : 0,
          defaultServiceFeeValue: toNumber(localRes?.defaultServiceFeeValue, 0),
          distancePricingList: Array.isArray(localRes?.distancePricingList)
            ? localRes.distancePricingList
            : [],
          timeSlotEnabled: Number(localRes?.timeSlotEnabled) === 1 ? 1 : 0,
          timeSlots: Array.isArray(localRes?.timeSlots)
            ? localRes.timeSlots.map((s) => ({
                start: String(s?.start || ''),
                end: String(s?.end || ''),
                capacity: toNumber(s?.capacity, 0),
              }))
            : [],
          bookingDays: toNumber(localRes?.bookingDays, 2),
          cutoffMinutes: toNumber(localRes?.cutoffMinutes, 30),
          allowOverRangeDelivery: Number(localRes?.allowOverRangeDelivery) === 1 ? 1 : 0,
        });
        setStore(storeRes || {});
      })
      .catch((error) =>
        alive && Toast.error({ content: error instanceof Error ? error.message : t('加载配置失败') }),
      )
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const updateLocal = (patch: Partial<LocalDeliveryConfig>) =>
    setLocal((prev) => ({ ...prev, ...patch }));

  const updateRule = (index: number, patch: Partial<LocalDeliveryRule>) => {
    setLocal((prev) => {
      const list = (prev.distancePricingList || []).slice();
      list[index] = { ...list[index], ...patch };
      return { ...prev, distancePricingList: list };
    });
  };

  const addRule = () => {
    setLocal((prev) => {
      const list = prev.distancePricingList || [];
      if (list.length >= 10) {
        Toast.error({ content: t('最多只能添加10条收费规则') });
        return prev;
      }
      return {
        ...prev,
        distancePricingList: [
          ...list,
          {
            distanceThreshold: 0,
            distanceUnit: 0,
            additionalFee: 0,
            sortOrder: list.length + 1,
          },
        ],
      };
    });
  };

  const removeRule = (index: number) => {
    setLocal((prev) => {
      const list = prev.distancePricingList || [];
      if (list.length <= 1) {
        Toast.warning({ content: t('最少需要添加一条收费规则') });
        return prev;
      }
      return { ...prev, distancePricingList: list.filter((_, i) => i !== index) };
    });
  };

  // 送达时段行编辑（我方新增，论坛帖 467744）
  const updateSlot = (index: number, patch: Partial<LocalDeliveryTimeSlot>) => {
    setLocal((prev) => {
      const list = (prev.timeSlots || []).slice();
      list[index] = { ...list[index], ...patch };
      return { ...prev, timeSlots: list };
    });
  };

  const addSlot = () => {
    setLocal((prev) => {
      const list = prev.timeSlots || [];
      if (list.length >= 10) {
        Toast.error({ content: t('最多只能添加10个送达时段') });
        return prev;
      }
      return { ...prev, timeSlots: [...list, { start: '09:00', end: '11:00', capacity: 0 }] };
    });
  };

  const removeSlot = (index: number) => {
    setLocal((prev) => ({
      ...prev,
      timeSlots: (prev.timeSlots || []).filter((_, i) => i !== index),
    }));
  };

  const openThirdPartyManage = async () => {
    setThirdPartyVisible(true);
    setThirdPartyLoading(true);
    setThirdPartyError('');
    setThirdPartyUnavailable(false);
    try {
      const res = await apiGet<MeituanPlatformConfig>('/o2o/meituanDelivery/platformConfig/getConfig');
      setMeituan({ ...DEFAULT_MEITUAN, ...(res || {}) });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      setThirdPartyUnavailable(true);
      setThirdPartyError(`${t('第三方配送配置接口暂未接入')}${message ? `：${message}` : ''}`);
    } finally {
      setThirdPartyLoading(false);
    }
  };

  const saveThirdPartyManage = async () => {
    if (thirdPartyUnavailable) {
      Toast.warning({ content: t('后端尚未提供第三方配送配置保存接口') });
      return;
    }
    setThirdPartySaving(true);
    try {
      await apiPost('/o2o/meituanDelivery/platformConfig/saveConfig', meituan);
      Toast.success({ content: t('保存成功') });
      setThirdPartyVisible(false);
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('保存失败') });
    } finally {
      setThirdPartySaving(false);
    }
  };

  // 平台门店（EP95 saveStoreSelfOperated）全量保存 12 字段
  const saveStore = async () => {
    for (const key of [
      'storeSelfOperatedContactJson',
      'storeSelfOperatedOpenCloseJson',
      'storeSelfOperatedTipsJson',
    ] as const) {
      const raw = String(store[key] || '').trim();
      if (raw) {
        try {
          JSON.parse(raw);
        } catch {
          Toast.error({ content: t('门店 JSON 字段格式不正确') });
          return;
        }
      }
    }
    setStoreSaving(true);
    try {
      await apiPost('/setting/config/saveStoreSelfOperated', {
        ...store,
        storeSelfOperatedStatus: Number(store.storeSelfOperatedStatus) === 0 ? 0 : 1,
      });
      Toast.success({ content: t('保存成功') });
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('保存失败') });
    } finally {
      setStoreSaving(false);
    }
  };

  const handleSave = async () => {
    if (Number(config.intraCitySelfDeliveryEnabled) !== 1 && Number(config.intraCityThirdPartyDeliveryEnabled) !== 1) {
      Toast.error({ content: t('商家自配送、第三方配送至少启用一项') });
      return;
    }
    if (Number(local.distancePricingEnabled) === 1 && (local.distancePricingList || []).length === 0) {
      Toast.error({ content: t('开启叠加溢价时，至少需要添加一条溢价规则') });
      return;
    }
    if (Number(local.timeSlotEnabled) === 1) {
      const slots = local.timeSlots || [];
      if (slots.length === 0) {
        Toast.error({ content: t('开启送达时间选择时，至少需要添加一个送达时段') });
        return;
      }
      const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;
      const invalid = slots.some(
        (s) => !timePattern.test(s.start || '') || !timePattern.test(s.end || '') || s.start >= s.end,
      );
      if (invalid) {
        Toast.error({ content: t('送达时段需为 HH:mm 格式且结束时间晚于开始时间') });
        return;
      }
    }
    setSaving(true);
    try {
      await apiPost('/o2o/intraCityDelivery/platformConfig/saveConfig', {
        intraCityDeliveryEnabled: Number(config.intraCityDeliveryEnabled) === 1 ? 1 : 0,
        intraCitySelfDeliveryEnabled: Number(config.intraCitySelfDeliveryEnabled) === 1 ? 1 : 0,
        intraCityThirdPartyDeliveryEnabled: Number(config.intraCityThirdPartyDeliveryEnabled) === 1 ? 1 : 0,
        intraCityMinOrderAmountBasis: normalizeMinOrderBasis(config.intraCityMinOrderAmountBasis),
      });
      await apiPost('/o2o/localDelivery/saveConfig', {
        ...local,
        enabled: 1,
        deliveryRadius: toNumber(local.deliveryRadius),
        minOrderAmount: toNumber(local.minOrderAmount),
        baseDeliveryFee: toNumber(local.baseDeliveryFee),
        distancePricingEnabled: Number(local.distancePricingEnabled) === 1 ? 1 : 0,
        orderDispatchMode: Number(local.orderDispatchMode) === 2 ? 2 : 1,
        pickupPhotoEnabled: Number(local.pickupPhotoEnabled) === 1 ? 1 : 0,
        deliveryCompletePhotoEnabled: Number(local.deliveryCompletePhotoEnabled) === 1 ? 1 : 0,
        defaultServiceFeeType: Number(local.defaultServiceFeeType) === 1 ? 1 : 0,
        defaultServiceFeeValue: toNumber(local.defaultServiceFeeValue),
        distancePricingList: (local.distancePricingList || []).map((rule, index) => ({
          ...rule,
          distanceThreshold: toNumber(rule.distanceThreshold),
          distanceUnit: toNumber(rule.distanceUnit),
          additionalFee: toNumber(rule.additionalFee),
          sortOrder: index + 1,
        })),
        timeSlotEnabled: Number(local.timeSlotEnabled) === 1 ? 1 : 0,
        timeSlots: (local.timeSlots || []).map((slot) => ({
          start: String(slot.start || ''),
          end: String(slot.end || ''),
          capacity: Math.max(0, Math.floor(toNumber(slot.capacity))),
        })),
        bookingDays: Math.min(7, Math.max(1, Math.floor(toNumber(local.bookingDays, 2)) || 2)),
        cutoffMinutes: Math.max(0, Math.floor(toNumber(local.cutoffMinutes, 30))),
        allowOverRangeDelivery: Number(local.allowOverRangeDelivery) === 1 ? 1 : 0,
      });
      Toast.success({ content: t('修改成功') });
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('保存失败') });
    } finally {
      setSaving(false);
    }
  };

  const selfEnabled = Number(config.intraCitySelfDeliveryEnabled) === 1;

  return (
    <div className="base-settings-list">
      <div className="auto-config-section">
        <h4>{t('同城配送功能')}<span className="auto-config-section-count">{t('{count} 项', { count: 1 })}</span></h4>
        <Text type="tertiary" size="small" style={{ display: 'block', marginBottom: 12 }}>{t('买家下单支持同城配送，商家可自行配送')}</Text>
        <div className="auto-config-field">
          <label>{t('同城配送功能')}</label>
          <div className="auto-config-control">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Switch
                aria-label={t('同城配送功能')}
                checked={Number(config.intraCityDeliveryEnabled) === 1}
                onChange={(checked) => setConfig({ ...config, intraCityDeliveryEnabled: checked ? 1 : 0 })}
              />
              <Tag color={Number(config.intraCityDeliveryEnabled) === 1 ? 'green' : 'grey'}>
                {Number(config.intraCityDeliveryEnabled) === 1 ? t('已开启') : t('已关闭')}
              </Tag>
            </div>
          </div>
        </div>
      </div>

      <Tabs
        type="line"
        activeKey={activeTab}
        onChange={(key) => setActiveTab(String(key))}
        style={{ marginBottom: 12 }}
      >
        <TabPane tab={t('配送设置')} itemKey="delivery" />
        <TabPane tab={t('自营门店配送')} itemKey="selfShop" />
      </Tabs>

      {activeTab === 'delivery' && (
        <div className="auto-config-section">
          <h4>{t('配送设置')}<span className="auto-config-section-count">{t('{count} 项', { count: 3 })}</span></h4>
          <Text type="tertiary" size="small" style={{ display: 'block', marginBottom: 12 }}>{t('商家自配送与第三方配送渠道。')}</Text>
          <div className="auto-config-field">
            <label>{t('商家自配送')}</label>
            <div className="auto-config-control">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Switch
                  aria-label={t('启用商家自配送')}
                  checked={selfEnabled}
                  onChange={(checked) => setConfig({ ...config, intraCitySelfDeliveryEnabled: checked ? 1 : 0 })}
                />
                <span>{selfEnabled ? t('已开启') : t('已关闭')}</span>
              </div>
              <p className="auto-config-field-help">
                {t('启用商家自配送：平台启用后，商家同城配送订单，可选用平台已配置的任意配送渠道完成发货。')}
              </p>
            </div>
          </div>
          <div className="auto-config-field">
            <label>{t('第三方配送')}</label>
            <div className="auto-config-control">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Switch
                  aria-label={t('启用第三方配送')}
                  checked={Number(config.intraCityThirdPartyDeliveryEnabled) === 1}
                  onChange={(checked) => setConfig({ ...config, intraCityThirdPartyDeliveryEnabled: checked ? 1 : 0 })}
                />
                <span>
                  {Number(config.intraCityThirdPartyDeliveryEnabled) === 1 ? t('已开启') : t('已关闭')}
                </span>
                <Button theme="borderless" type="primary" size="small" onClick={openThirdPartyManage}>
                  {t('第三方配送管理')}
                </Button>
              </div>
              <p className="auto-config-field-help">
                {t('启用第三方配送：开启后，将由第三方物流进行配送，配送产生的费用，将在门店余额中进行扣除。')}
              </p>
            </div>
          </div>
          <div className="auto-config-field">
            <label>{t('起送价计算口径')}</label>
            <div className="auto-config-control">
              <RadioGroup
                value={normalizeMinOrderBasis(config.intraCityMinOrderAmountBasis)}
                onChange={(event) =>
                  setConfig({ ...config, intraCityMinOrderAmountBasis: Number(event.target.value) })
                }
              >
                <Radio value={1}>{t('券后金额')}</Radio>
                <Radio value={2}>{t('商品原价')}</Radio>
                <Radio value={3}>{t('活动价（优惠券抵扣前）')}</Radio>
              </RadioGroup>
              <p className="auto-config-field-help">
                {t('同城配送逐店判断是否达到门店起送价的金额口径：券后金额为扣除优惠券后达到起送价才能下单；商品原价按商品原价合计判断，会员价、促销活动、优惠券均不参与起送门槛；活动价为促销后价格、优惠券抵扣前判断（现行口径，默认）。起送价金额仍在各门店同城配送配置中设置，此处只改计算口径。')}
              </p>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'selfShop' && (
        <>
          <div className="auto-config-section">
            <h4>{t('门店信息')}<span className="auto-config-section-count">{t('{count} 项', { count: 12 })}</span></h4>
            <Text type="tertiary" size="small" style={{ display: 'block', marginBottom: 12 }}>{t('平台自营门店信息，在此直接维护并保存。')}</Text>
            {(
              [
                ['storeSelfOperatedName', '门店名称'],
                ['storeSelfOperatedLogo', '门店Logo(URL)'],
                ['storeSelfOperatedRegion', '门店地域(地区ID,逗号分隔)'],
                ['storeSelfOperatedAddress', '门店地址'],
                ['storeSelfOperatedLongitude', '经度'],
                ['storeSelfOperatedLatitude', '纬度'],
                ['storeSelfOperatedPhone', '门店电话'],
                ['storeSelfOperatedDescription', '门店简介'],
                ['storeSelfOperatedContactJson', '联系方式(JSON)'],
                ['storeSelfOperatedOpenCloseJson', '营业时间(JSON)'],
                ['storeSelfOperatedTipsJson', '门店提示(JSON)'],
              ] as Array<[keyof StoreSelfOperatedInfo, string]>
            ).map(([key, label]) => (
              <div className="auto-config-field" key={key}>
                <label>{t(label)}</label>
                <div className="auto-config-control">
                  <Input
                    value={String(store[key] ?? '')}
                    onChange={(value) => setStore((current) => ({ ...current, [key]: value }))}
                  />
                </div>
              </div>
            ))}
            <div className="auto-config-field">
              <label>{t('门店状态')}</label>
              <div className="auto-config-control">
                <RadioGroup
                  value={Number(store.storeSelfOperatedStatus) === 0 ? 0 : 1}
                  onChange={(event) =>
                    setStore((current) => ({
                      ...current,
                      storeSelfOperatedStatus: Number(event.target.value),
                    }))
                  }
                >
                  <Radio value={1}>{t('开启')}</Radio>
                  <Radio value={0}>{t('关闭')}</Radio>
                </RadioGroup>
              </div>
            </div>
            <div className="auto-config-actions">
              <Button theme="solid" type="primary" loading={storeSaving} onClick={saveStore}>
                {t('保存门店信息')}
              </Button>
            </div>
          </div>

          <div className="auto-config-section">
            <h4>{t('自营门店配送')}<span className="auto-config-section-count">{t('{count} 项', { count: 9 })}</span></h4>
            <Text type="tertiary" size="small" style={{ display: 'block', marginBottom: 12 }}>{t('配送范围、费用与履约规则。')}</Text>
            <div className="auto-config-field">
              <label>{t('配送范围')}</label>
              <div className="auto-config-control">
                <DeliveryRadiusMap
                  center={
                    Number(store.storeSelfOperatedLongitude) && Number(store.storeSelfOperatedLatitude)
                      ? [Number(store.storeSelfOperatedLongitude), Number(store.storeSelfOperatedLatitude)]
                      : undefined
                  }
                  radius={Number(local.deliveryRadius) || 0}
                  onChangeRadius={(next) => updateLocal({ deliveryRadius: next })}
                />
                <p className="auto-config-field-help">
                  {t('拖动地图上的圆点可调整配送半径，收货地址在配送范围之外的买家将不可下单')}
                </p>
              </div>
            </div>
            <div className="auto-config-field">
              <label>{t('配送半径')}</label>
              <div className="pmo-form-row auto-config-control">
                <InputNumber
                  min={0}
                  value={local.deliveryRadius}
                  onChange={(value) => updateLocal({ deliveryRadius: toNumber(value) })}
                  style={{ width: 160 }}
                />
                <span className="pmo-unit">{t('米')}</span>
              </div>
            </div>
            <div className="auto-config-field">
              <label>{t('超距也接')}</label>
              <div className="auto-config-control">
                <Switch
                  checked={Number(local.allowOverRangeDelivery) === 1}
                  onChange={(checked) => updateLocal({ allowOverRangeDelivery: checked ? 1 : 0 })}
                />
                <p className="auto-config-field-help">
                  {t('默认关闭：收货地址超出配送半径时买家不可下单（无定位地址不拦截）；开启后超距订单照常接单')}
                </p>
              </div>
            </div>
            <div className="auto-config-field">
              <label>{t('发单模式')}</label>
              <div className="auto-config-control">
                <RadioGroup
                  value={local.orderDispatchMode}
                  onChange={(event) => updateLocal({ orderDispatchMode: Number(event.target.value) })}
                >
                  <Radio value={1}>{t('抢单模式')}</Radio>
                  <Radio value={2}>{t('手动派单')}</Radio>
                </RadioGroup>
              </div>
            </div>
            <div className="auto-config-field">
              <label>{t('取货时拍照')}</label>
              <div className="auto-config-control">
                <Switch
                  checked={Number(local.pickupPhotoEnabled) === 1}
                  onChange={(checked) => updateLocal({ pickupPhotoEnabled: checked ? 1 : 0 })}
                />
                <p className="auto-config-field-help">{t('开启后配送员取货时需拍照上传取货照片')}</p>
              </div>
            </div>
            <div className="auto-config-field">
              <label>{t('配送完成拍照')}</label>
              <div className="auto-config-control">
                <Switch
                  checked={Number(local.deliveryCompletePhotoEnabled) === 1}
                  onChange={(checked) => updateLocal({ deliveryCompletePhotoEnabled: checked ? 1 : 0 })}
                />
                <p className="auto-config-field-help">{t('开启后配送员完成订单需拍照上传送达照片')}</p>
              </div>
            </div>
            <div className="auto-config-field">
              <label>{t('骑手默认服务费')}</label>
              <div className="auto-config-control">
                <div className="pmo-form-row">
                  <RadioGroup
                    value={local.defaultServiceFeeType}
                    onChange={(event) => updateLocal({ defaultServiceFeeType: Number(event.target.value) })}
                  >
                    <Radio value={0}>{t('固定金额（元/件）')}</Radio>
                    <Radio value={1}>{t('按比例（%）')}</Radio>
                  </RadioGroup>
                  <InputNumber
                    min={0}
                    value={local.defaultServiceFeeValue}
                    onChange={(value) => updateLocal({ defaultServiceFeeValue: toNumber(value) })}
                    style={{ width: 140 }}
                  />
                </div>
                <p className="auto-config-field-help">
                  {t('配送完成时计入骑手钱包：商品/SKU 未单独设置服务费时按此门店默认计；平台设为总部统一配置时改按平台默认费率计。填 0 表示未设置')}
                </p>
              </div>
            </div>
            <div className="auto-config-field">
              <label>{t('起送价')}</label>
              <div className="auto-config-control">
                <div className="pmo-form-row">
                  <InputNumber
                    min={0}
                    value={local.minOrderAmount}
                    onChange={(value) => updateLocal({ minOrderAmount: toNumber(value) })}
                    style={{ width: 160 }}
                  />
                  <span className="pmo-unit">{t('元')}</span>
                </div>
                <p className="auto-config-field-help">
                  {t('按平台「起送价计算口径」判定的金额低于起送价时，买家不能下单')}
                </p>
              </div>
            </div>
            <div className="auto-config-field">
              <label>{t('基础运费')}</label>
              <div className="auto-config-control">
                <div className="pmo-form-row">
                  <InputNumber
                    min={0}
                    value={local.baseDeliveryFee}
                    onChange={(value) => updateLocal({ baseDeliveryFee: toNumber(value) })}
                    style={{ width: 160 }}
                  />
                  <span className="pmo-unit">{t('元')}</span>
                </div>
                <p className="auto-config-field-help">
                  {t('未开启叠加溢价时，所有订单统一使用基础运费')}
                </p>
              </div>
            </div>
            <div className="auto-config-field">
              <label>{t('送达时间选择')}</label>
              <div className="auto-config-control">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <Switch
                    checked={Number(local.timeSlotEnabled) === 1}
                    onChange={(checked) => updateLocal({ timeSlotEnabled: checked ? 1 : 0 })}
                  />
                  <span className="pmo-help">{t('开启后，买家同城配送下单时必须选择送达时段，商家按时段备货')}</span>
                </div>
                {Number(local.timeSlotEnabled) === 1 && (
                  <div className="pmo-pricing-block">
                    <div className="pmo-form-row">
                      <span>{t('可预约天数（含今天）')}</span>
                      <InputNumber
                        min={1}
                        max={7}
                        value={local.bookingDays}
                        onChange={(value) => updateLocal({ bookingDays: toNumber(value, 2) })}
                        style={{ width: 100 }}
                      />
                      <span>{t('天；当日时段提前')}</span>
                      <InputNumber
                        min={0}
                        value={local.cutoffMinutes}
                        onChange={(value) => updateLocal({ cutoffMinutes: toNumber(value, 30) })}
                        style={{ width: 100 }}
                      />
                      <span>{t('分钟截单（时段开始前不足该分钟数不可选）')}</span>
                    </div>
                    {(local.timeSlots || []).map((slot, index) => (
                      <div className="pmo-form-row" key={index}>
                        <span>{t('时段')}</span>
                        <Input
                          value={slot.start}
                          placeholder="09:00"
                          onChange={(value) => updateSlot(index, { start: value })}
                          style={{ width: 90 }}
                        />
                        <span>~</span>
                        <Input
                          value={slot.end}
                          placeholder="11:00"
                          onChange={(value) => updateSlot(index, { end: value })}
                          style={{ width: 90 }}
                        />
                        <span>{t('每时段最多')}</span>
                        <InputNumber
                          min={0}
                          value={slot.capacity}
                          onChange={(value) => updateSlot(index, { capacity: toNumber(value) })}
                          style={{ width: 100 }}
                        />
                        <span>{t('单（0 = 不限量）')}</span>
                        <Button theme="borderless" type="danger" size="small" onClick={() => removeSlot(index)}>
                          {t('删除')}
                        </Button>
                      </div>
                    ))}
                    <div>
                      <Button
                        icon={<IconPlus />}
                        theme="borderless"
                        type="primary"
                        disabled={(local.timeSlots || []).length >= 10}
                        onClick={addSlot}
                      >
                        {t('添加送达时段')}
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            </div>
            <div className="auto-config-field">
              <label>{t('叠加溢价')}</label>
              <div className="auto-config-control">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <Switch
                    checked={Number(local.distancePricingEnabled) === 1}
                    onChange={(checked) => updateLocal({ distancePricingEnabled: checked ? 1 : 0 })}
                  />
                  <span className="pmo-help">{t('最终费用 = 基础运费 + 叠加溢价')}</span>
                </div>
                {Number(local.distancePricingEnabled) === 1 && (
                  <div className="pmo-pricing-block">
                    {(local.distancePricingList || []).map((rule, index) => (
                      <div className="pmo-form-row" key={index}>
                        <span>{t('超过')}</span>
                        <InputNumber
                          min={0}
                          value={rule.distanceThreshold}
                          onChange={(value) => updateRule(index, { distanceThreshold: toNumber(value) })}
                          style={{ width: 100 }}
                        />
                        <span>{t('km，每增加')}</span>
                        <InputNumber
                          min={0}
                          value={rule.distanceUnit}
                          onChange={(value) => updateRule(index, { distanceUnit: toNumber(value) })}
                          style={{ width: 100 }}
                        />
                        <span>{t('km，配送费增加')}</span>
                        <InputNumber
                          min={0}
                          value={rule.additionalFee}
                          onChange={(value) => updateRule(index, { additionalFee: toNumber(value) })}
                          style={{ width: 100 }}
                        />
                        <span>{t('元')}</span>
                        <Button theme="borderless" type="danger" size="small" onClick={() => removeRule(index)}>
                          {t('删除')}
                        </Button>
                      </div>
                    ))}
                    <div>
                      <Button
                        icon={<IconPlus />}
                        theme="borderless"
                        type="primary"
                        disabled={(local.distancePricingList || []).length >= 10}
                        onClick={addRule}
                      >
                        {t('添加收费规则')}
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </>
      )}

      <div className="auto-config-actions">
        <Button theme="solid" type="primary" loading={saving} onClick={handleSave}>
          {t('提交')}
        </Button>
      </div>

      <SideSheet
        title={t('第三方配送管理')}
        visible={thirdPartyVisible}
        width={640}
        placement="right"
        className="third-party-sheet"
        bodyStyle={{ padding: 0, overflowY: 'auto' }}
        onCancel={() => setThirdPartyVisible(false)}
        footer={
          <div className="modal-footer">
            <Button onClick={() => setThirdPartyVisible(false)}>{t('取消')}</Button>
            <Button theme="solid" type="primary" loading={thirdPartySaving} disabled={thirdPartyUnavailable} onClick={saveThirdPartyManage}>
              {t('保存')}
            </Button>
          </div>
        }
      >
        {thirdPartyLoading ? (
          <div style={{ padding: 40, textAlign: 'center' }}>
            <Spin />
          </div>
        ) : (
          <div className="third-party-sheet__body">
            {thirdPartyError && <Banner type="danger" closeIcon={null} description={thirdPartyError} />}
            {thirdPartyUnavailable && <Banner type="warning" closeIcon={null} description={t('当前只能查看本地表单，保存按钮不可用：需后端补齐 /o2o/meituanDelivery/platformConfig 接口。')} />}
            <div className="pmo-form">
              <div className="pmo-section">
                <div className="pmo-section-title">{t('美团配送')}</div>
                <div className="pmo-form-row">
                  <span className="pmo-form-label">{t('启用美团配送')}</span>
                  <Switch
                    checked={Number(meituan.meituanDeliveryEnabled) === 1}
                    onChange={(checked) => setMeituan({ ...meituan, meituanDeliveryEnabled: checked ? 1 : 0 })}
                  />
                </div>
                <div className="pmo-form-row">
                  <span className="pmo-form-label">{t('AppKey')}</span>
                  <Input
                    value={meituan.meituanDeliveryAppKey || ''}
                    onChange={(value) => setMeituan({ ...meituan, meituanDeliveryAppKey: value })}
                    placeholder={t('请输入 AppKey')}
                  />
                </div>
                <div className="pmo-form-row">
                  <span className="pmo-form-label">{t('AppSecret')}</span>
                  <Input
                    mode="password"
                    value={meituan.meituanDeliveryAppSecret || ''}
                    onChange={(value) => setMeituan({ ...meituan, meituanDeliveryAppSecret: value })}
                    placeholder={t('请输入 AppSecret')}
                  />
                </div>
                <div className="third-party-sheet__tip">
                  <IconInfoCircle />
                  <span>{t('请前往美团配送技术服务合作中心，商家端的开发管理模块直接获取')}</span>
                </div>
                <div className="pmo-form-row">
                  <span className="pmo-form-label">{t('接口地址')}</span>
                  <Input
                    value={meituan.meituanDeliveryApiUrl || ''}
                    onChange={(value) => setMeituan({ ...meituan, meituanDeliveryApiUrl: value })}
                    placeholder={t('留空使用默认地址')}
                  />
                </div>
                <div className="pmo-form-row">
                  <span className="pmo-form-label">{t('备注')}</span>
                  <Input
                    value={meituan.meituanDeliveryRemark || ''}
                    onChange={(value) => setMeituan({ ...meituan, meituanDeliveryRemark: value })}
                    placeholder={t('选填')}
                  />
                </div>
              </div>
            </div>
          </div>
        )}
      </SideSheet>
      <SfCityDeliveryPanel />
    </div>
  );
}

/* ==================================================================
   2. 上门服务（HomeService / homeServiceManage）
   ShopHomeServiceConfigDetailVO / SaveParam：
   enabled / serviceRadius / homeFee / distancePricingEnabled / orderDispatchMode
   (1-抢单模式, 2-手动派单) / beforeServicePhotoEnabled / afterServicePhotoEnabled /
   distancePricingList[{ distanceThreshold, distanceUnit, additionalFee, sortOrder }]
================================================================== */
interface DistancePricingRule {
  distanceThreshold: number | string;
  distanceUnit: number | string;
  additionalFee: number | string;
  sortOrder?: number;
}

interface HomeServiceConfig {
  enabled?: number;
  serviceRadius?: number | string;
  homeFee?: number | string;
  distancePricingEnabled?: number;
  orderDispatchMode?: number;
  beforeServicePhotoEnabled?: number;
  afterServicePhotoEnabled?: number;
  defaultServiceFeeType?: number;
  defaultServiceFeeValue?: number | string;
  distancePricingList?: DistancePricingRule[];
}

const DEFAULT_HOME_SERVICE: HomeServiceConfig = {
  enabled: 0,
  serviceRadius: 5,
  homeFee: 0,
  distancePricingEnabled: 0,
  orderDispatchMode: 1,
  beforeServicePhotoEnabled: 0,
  afterServicePhotoEnabled: 0,
  defaultServiceFeeType: 0,
  defaultServiceFeeValue: 0,
  distancePricingList: [],
};

const toRuleNumber = (value: unknown, fallback = 0): number => {
  const num = Number(value);
  return Number.isNaN(num) ? fallback : num;
};

export function HomeService() {
  const { t } = useI18n();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [config, setConfig] = useState<HomeServiceConfig>(DEFAULT_HOME_SERVICE);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    apiGet<HomeServiceConfig>('/o2o/homeService/getConfig')
      .then((res) => {
        if (alive && res) {
          setConfig({
            ...DEFAULT_HOME_SERVICE,
            ...res,
            distancePricingList: Array.isArray(res.distancePricingList) ? res.distancePricingList : [],
          });
        }
      })
      .catch((error) =>
        alive && Toast.error({ content: error instanceof Error ? error.message : t('加载配置失败') }),
      )
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const updateRule = (index: number, patch: Partial<DistancePricingRule>) => {
    setConfig((prev) => {
      const list = (prev.distancePricingList || []).slice();
      list[index] = { ...list[index], ...patch };
      return { ...prev, distancePricingList: list };
    });
  };

  const addRule = () => {
    setConfig((prev) => {
      const list = prev.distancePricingList || [];
      if (list.length >= 10) {
        Toast.error({ content: t('最多只能添加10条收费规则') });
        return prev;
      }
      return {
        ...prev,
        distancePricingList: [...list, { distanceThreshold: '', distanceUnit: '', additionalFee: '' }],
      };
    });
  };

  const removeRule = (index: number) => {
    setConfig((prev) => ({
      ...prev,
      distancePricingList: (prev.distancePricingList || []).filter((_, i) => i !== index),
    }));
  };

  /** 校验对齐 5.8.60 Index-BP1Dj6g3.js 的提示文案 */
  const validate = (): string | null => {
    const list = config.distancePricingList || [];
    if (Number(config.distancePricingEnabled) === 1) {
      if (list.length < 1) return t('开启叠加溢价时，至少需要添加一条溢价规则');
      let previous = -Infinity;
      for (let index = 0; index < list.length; index += 1) {
        const rule = list[index];
        const threshold = toRuleNumber(rule.distanceThreshold, Number.NaN);
        const unit = toRuleNumber(rule.distanceUnit, Number.NaN);
        const fee = toRuleNumber(rule.additionalFee, Number.NaN);
        if (rule.distanceThreshold === '' || Number.isNaN(threshold) || threshold === 0) return t('请输入距离，距离不能为空或为0');
        if (index > 0 && threshold <= previous) return t('距离值必须大于前一条规则的值');
        const nextRaw = index < list.length - 1 ? list[index + 1].distanceThreshold : '';
        if (nextRaw !== '' && nextRaw !== undefined && nextRaw !== null && threshold >= toRuleNumber(nextRaw, Infinity)) {
          return t('距离值必须小于后一条规则的值');
        }
        previous = threshold;
        if (rule.distanceUnit === '' || Number.isNaN(unit) || unit === 0) return t('请输入距离单位，距离单位不能为空或为0');
        if (rule.additionalFee === '' || Number.isNaN(fee) || fee === 0) return t('请输入附加费用，附加费用不能为空或为0');
      }
    }
    return null;
  };

  const handleSave = async () => {
    const error = validate();
    if (error) {
      Toast.error({ content: error });
      return;
    }
    setSaving(true);
    try {
      await apiPost('/o2o/homeService/saveConfig', {
        enabled: Number(config.enabled) === 1 ? 1 : 0,
        serviceRadius: toRuleNumber(config.serviceRadius),
        homeFee: toRuleNumber(config.homeFee),
        distancePricingEnabled: Number(config.distancePricingEnabled) === 1 ? 1 : 0,
        orderDispatchMode: Number(config.orderDispatchMode) === 2 ? 2 : 1,
        beforeServicePhotoEnabled: Number(config.beforeServicePhotoEnabled) === 1 ? 1 : 0,
        afterServicePhotoEnabled: Number(config.afterServicePhotoEnabled) === 1 ? 1 : 0,
        defaultServiceFeeType: Number(config.defaultServiceFeeType) === 1 ? 1 : 0,
        defaultServiceFeeValue: toRuleNumber(config.defaultServiceFeeValue),
        distancePricingList: (config.distancePricingList || []).map((rule, index) => ({
          distanceThreshold: toRuleNumber(rule.distanceThreshold),
          distanceUnit: toRuleNumber(rule.distanceUnit),
          additionalFee: toRuleNumber(rule.additionalFee),
          sortOrder: index + 1,
        })),
      });
      Toast.success({ content: t('修改成功') });
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('保存失败') });
    } finally {
      setSaving(false);
    }
  };

  const pricingColumns = [
    {
      title: t('超过（公里）'),
      width: 160,
      render: (_: unknown, rule: DistancePricingRule, index: number) => (
        <InputNumber
          style={{ width: 120 }}
          min={0}
          placeholder={t('请输入距离')}
          value={rule.distanceThreshold === '' ? undefined : toRuleNumber(rule.distanceThreshold)}
          onChange={(next) => updateRule(index, { distanceThreshold: next === null || next === undefined ? '' : Number(next) })}
        />
      ),
    },
    {
      title: t('每增加（公里）'),
      width: 160,
      render: (_: unknown, rule: DistancePricingRule, index: number) => (
        <InputNumber
          style={{ width: 120 }}
          min={0}
          placeholder={t('请输入距离单位')}
          value={rule.distanceUnit === '' ? undefined : toRuleNumber(rule.distanceUnit)}
          onChange={(next) => updateRule(index, { distanceUnit: next === null || next === undefined ? '' : Number(next) })}
        />
      ),
    },
    {
      title: t('服务费增加（元）'),
      width: 170,
      render: (_: unknown, rule: DistancePricingRule, index: number) => (
        <InputNumber
          style={{ width: 120 }}
          min={0}
          placeholder={t('请输入附加费用')}
          value={rule.additionalFee === '' ? undefined : toRuleNumber(rule.additionalFee)}
          onChange={(next) => updateRule(index, { additionalFee: next === null || next === undefined ? '' : Number(next) })}
        />
      ),
    },
    {
      title: t('操作'),
      width: 90,
      render: (_: unknown, __: DistancePricingRule, index: number) => (
        <Button theme="borderless" type="danger" size="small" onClick={() => removeRule(index)}>
          {t('删除')}
        </Button>
      ),
    },
  ] as any;

  return (
    <Spin spinning={loading}>
      <div className="base-settings-list">
        <div className="auto-config-section">
          <h4>{t('上门服务功能')}<span className="auto-config-section-count">{t('{count} 项', { count: 1 })}</span></h4>
          <Text type="tertiary" size="small" style={{ display: 'block', marginBottom: 12 }}>{t('买家下单支持上门服务，门店服务人员可上门服务')}</Text>
          <div className="auto-config-field">
            <label>{t('上门服务功能')}</label>
            <div className="auto-config-control">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Switch
                  aria-label={t('上门服务功能')}
                  checked={Number(config.enabled) === 1}
                  onChange={(checked) => setConfig({ ...config, enabled: checked ? 1 : 0 })}
                />
                <Tag color={Number(config.enabled) === 1 ? 'green' : 'grey'}>
                  {Number(config.enabled) === 1 ? t('已开启') : t('已关闭')}
                </Tag>
              </div>
            </div>
          </div>
        </div>

        <div className="auto-config-section">
          <h4>{t('发单模式设置')}<span className="auto-config-section-count">{t('{count} 项', { count: 1 })}</span></h4>
          <Text type="tertiary" size="small" style={{ display: 'block', marginBottom: 12 }}>{t('上门服务订单的派单方式。')}</Text>
          <div className="auto-config-field">
            <label>{t('发单模式')}</label>
            <div className="auto-config-control">
              <RadioGroup
                value={Number(config.orderDispatchMode) === 2 ? 2 : 1}
                onChange={(e) => setConfig({ ...config, orderDispatchMode: Number(e.target.value) })}
              >
                <Radio value={1}>{t('抢单模式')}</Radio>
                <Radio value={2}>{t('手动派单')}</Radio>
              </RadioGroup>
              <p className="auto-config-field-help">
                {t('抢单模式：客户预约的订单，将在抢单大厅保留，由服务人员手动抢单进行服务')}
              </p>
            </div>
          </div>
        </div>

        <div className="auto-config-section">
          <h4>{t('服务信息设置')}<span className="auto-config-section-count">{t('{count} 项', { count: 2 })}</span></h4>
          <Text type="tertiary" size="small" style={{ display: 'block', marginBottom: 12 }}>{t('服务方与上门服务范围。')}</Text>
          <div className="auto-config-field">
            <label>{t('服务方')}</label>
            <div className="auto-config-control">{t('门店服务人员（门店地址以门店信息为准）')}</div>
          </div>
          <div className="auto-config-field">
            <label>{t('服务半径')}</label>
            <div className="auto-config-control">
              <div className="pmo-form-row">
                <InputNumber
                  style={{ width: 160 }}
                  min={1}
                  max={100}
                  value={toRuleNumber(config.serviceRadius)}
                  onChange={(next) => setConfig({ ...config, serviceRadius: Number(next ?? 0) })}
                />
                <span className="pmo-unit">{t('公里')}</span>
              </div>
              <p className="auto-config-field-help">
                {t('服务区域以门店为中心设置服务半径，若要修改地址，请前往门店设置--门店信息进行编辑修改；收货地址在服务范围之外的买家将不可下单。')}
              </p>
            </div>
          </div>
        </div>

        <div className="auto-config-section">
          <h4>{t('上门价格')}<span className="auto-config-section-count">{t('{count} 项', { count: 2 })}</span></h4>
          <Text type="tertiary" size="small" style={{ display: 'block', marginBottom: 12 }}>{t('上门服务费与距离溢价规则。')}</Text>
          <div className="auto-config-field">
            <label>{t('上门服务费')}</label>
            <div className="auto-config-control">
              <div className="pmo-form-row">
                <InputNumber
                  style={{ width: 160 }}
                  min={0}
                  placeholder={t('请输入上门费')}
                  value={toRuleNumber(config.homeFee)}
                  onChange={(next) => setConfig({ ...config, homeFee: Number(next ?? 0) })}
                />
                <span className="pmo-unit">{t('元')}</span>
              </div>
              <p className="auto-config-field-help">
                {t('商家未设置叠加溢价规则时，则所有订单统一上门服务费标准')}
              </p>
            </div>
          </div>
          <div className="auto-config-field">
            <label>{t('服务人员默认服务费')}</label>
            <div className="auto-config-control">
              <div className="pmo-form-row">
                <RadioGroup
                  value={Number(config.defaultServiceFeeType) === 1 ? 1 : 0}
                  onChange={(e) => setConfig({ ...config, defaultServiceFeeType: Number(e.target.value) })}
                >
                  <Radio value={0}>{t('固定金额（元/件）')}</Radio>
                  <Radio value={1}>{t('按比例（%）')}</Radio>
                </RadioGroup>
                <InputNumber
                  style={{ width: 140 }}
                  min={0}
                  value={toRuleNumber(config.defaultServiceFeeValue)}
                  onChange={(next) => setConfig({ ...config, defaultServiceFeeValue: Number(next ?? 0) })}
                />
              </div>
              <p className="auto-config-field-help">
                {t('服务完成时计入服务人员钱包：商品/SKU 未单独设置服务费时按此门店默认计；平台设为总部统一配置时改按平台默认费率计。填 0 表示未设置')}
              </p>
            </div>
          </div>
          <div className="auto-config-field">
            <label>{t('叠加溢价')}</label>
            <div className="auto-config-control">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Switch
                  aria-label={t('开启叠加溢价')}
                  checked={Number(config.distancePricingEnabled) === 1}
                  onChange={(checked) => setConfig({ ...config, distancePricingEnabled: checked ? 1 : 0 })}
                />
                <span className="pmo-help">
                  {t('商家可按服务半径设置叠加溢价规则，最终费用 = 上门费 + 溢价规则附加费')}
                </span>
              </div>
              {Number(config.distancePricingEnabled) === 1 && (
                <div className="pmo-pricing-block">
                  <Table
                    dataSource={config.distancePricingList || []}
                    rowKey={(row?: DistancePricingRule) =>
                      `${row?.distanceThreshold ?? 'x'}-${row?.distanceUnit ?? 'x'}`}
                    columns={pricingColumns}
                    pagination={false}
                    empty={t('暂无数据')}
                  />
                  <div style={{ marginTop: 8 }}>
                    <Button icon={<IconPlus />} theme="borderless" type="primary" onClick={addRule}>
                      {t('添加收费规则')}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="auto-config-section">
          <h4>{t('拍照要求')}<span className="auto-config-section-count">{t('{count} 项', { count: 2 })}</span></h4>
          <Text type="tertiary" size="small" style={{ display: 'block', marginBottom: 12 }}>{t('服务开始与完成时的拍照要求。')}</Text>
          <div className="auto-config-field">
            <label>{t('服务开始拍照')}</label>
            <div className="auto-config-control">
              <Switch
                aria-label={t('服务开始拍照')}
                checked={Number(config.beforeServicePhotoEnabled) === 1}
                onChange={(checked) => setConfig({ ...config, beforeServicePhotoEnabled: checked ? 1 : 0 })}
              />
              <p className="auto-config-field-help">
                {t('开启后服务人员开始服务时需要拍照上传服务前照片')}
              </p>
            </div>
          </div>
          <div className="auto-config-field">
            <label>{t('服务完成拍照')}</label>
            <div className="auto-config-control">
              <Switch
                aria-label={t('服务完成拍照')}
                checked={Number(config.afterServicePhotoEnabled) === 1}
                onChange={(checked) => setConfig({ ...config, afterServicePhotoEnabled: checked ? 1 : 0 })}
              />
              <p className="auto-config-field-help">
                {t('开启后服务人员完成订单需拍照上传服务完成后照片')}
              </p>
            </div>
          </div>
        </div>

        <div className="auto-config-actions">
          <Button theme="solid" type="primary" loading={saving} onClick={handleSave}>
            {t('提交')}
          </Button>
        </div>
      </div>
    </Spin>
  );
}
