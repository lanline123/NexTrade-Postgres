import { useEffect, useMemo, useState } from 'react';
import { Avatar, Button, Empty, Input, Modal, Pagination, Spin, Tag, Toast } from '@douyinfe/semi-ui';
import { IconSearch } from '@douyinfe/semi-icons';
import { apiGet, apiPost, setToken } from '../api';
import { useI18n } from '../i18n';
import { recordOrganization } from '../pages/organizationPreferences';

/**
 * 选择组织弹窗 —— 复刻跨境版 components/merchant/src/IndexSelectShop.vue。
 *
 * 数据源：GET  /adminapi/merchant/shop/myShop?organizationPicker=true
 *   按当前账号的有效绑定分页，支持组织名称和 ID 搜索。
 * 切换：  POST /adminapi/merchant/shop/choose
 *   入参 { adminType, id }（Rust LoginChooseParam），返回 { shopView, authorities }
 * 新建：  POST /adminapi/merchant/shop/create        （店铺 shopType=1 / 门店 shopType=2）
 *         POST /adminapi/supplyChain/supplier/create （供应商）
 *   仅店铺管理员可见按钮：checkIsAdmin 为 true 且 adminType==='shop'
 *
 * 选中后：
 *   1. 先调 choose 让后端确认身份并下发权限位
 *   2. 写 localStorage adminType / shopId / vendorId / shopType
 *   3. 整页 reload，菜单权限由 App 按新身份重新拉取（对齐原版 location.reload）
 */

interface ShopRow {
  shopId: number;
  shopTitle: string;
  shopType?: number;
  shopLogo?: string | null;
}

interface VendorRow {
  vendorId: number;
  vendorName: string;
  gysLogo?: string | null;
}

interface UserInfo {
  adminId?: number;
  username?: string;
  adminType?: string;
  avatar?: string | null;
}

interface MyShopResult {
  shop?: { records?: ShopRow[]; total?: number };
  vendor?: { records?: VendorRow[] };
  userinfo?: UserInfo;
}

interface SelectShopModalProps {
  visible: boolean;
  onClose: () => void;
}

export default function SelectShopModal({ visible, onClose }: SelectShopModalProps) {
  const { t } = useI18n();
  const [loading, setLoading] = useState(false);
  const [shopList, setShopList] = useState<ShopRow[]>([]);
  const [vendorList, setVendorList] = useState<VendorRow[]>([]);
  const [userinfo, setUserinfo] = useState<UserInfo>({});
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [reload, setReload] = useState(0);
  const [failed, setFailed] = useState(false);
  const pageSize = 12;
  const [switching, setSwitching] = useState(false);
  /** 新建态：'' 列表态；'shop' 新建店铺；'store' 新建门店；'vendor' 新建供应商 */
  const [createMode, setCreateMode] = useState<'' | 'shop' | 'store' | 'vendor'>('');
  const [createName, setCreateName] = useState('');
  const [creating, setCreating] = useState(false);
  /** 是否店铺管理员 —— 决定「新建店铺 / 新建门店」按钮是否显示（对齐原版 checkIsAdmin） */
  const [isShopAdmin, setIsShopAdmin] = useState(false);

  const adminType = (() => {
    try {
      return localStorage.getItem('adminType') || '';
    } catch {
      return '';
    }
  })();
  /** 当前组织类型：1=店铺 2=门店 3=自提点（原版 getShopType()） */
  const currentShopType = (() => {
    try {
      return Number(localStorage.getItem('shopType')) || 0;
    } catch {
      return 0;
    }
  })();

  useEffect(() => {
    if (!visible) return;
    let active = true;
    setLoading(true);
    setFailed(false);
    const timer = window.setTimeout(() => {
      apiGet<MyShopResult>('/merchant/shop/myShop', {
        organizationPicker: true, page, size: pageSize, keyword: keyword.trim(),
      }).then(result => {
        if (!active) return;
        if (!result?.shop) throw new Error();
        setShopList(result.shop.records || []);
        setTotal(result.shop.total || 0);
        setVendorList(result.vendor?.records || []);
        setUserinfo(result.userinfo || {});
      }).catch(() => {
        if (!active) return;
        setShopList([]);
        setVendorList([]);
        setTotal(0);
        setFailed(true);
      }).finally(() => { if (active) setLoading(false); });
    }, keyword ? 220 : 0);
    return () => { active = false; window.clearTimeout(timer); };
  }, [visible, keyword, page, reload]);

  useEffect(() => {
    if (!visible) return;
    setKeyword('');
    setCreateMode('');
    setCreateName('');
    setPage(1);
    // 原版 IndexSelectShop onMounted：检查当前账号是否店铺管理员
    apiGet<{ isAdmin?: boolean }>('/merchant/adminUserShop/checkIsAdmin')
      .then((result) => setIsShopAdmin(result?.isAdmin === true))
      .catch(() => setIsShopAdmin(false));
  }, [visible]);

  /** 原版 canShowCreateShopBtn / canShowCreateStoreBtn */
  const canShowCreateShopBtn = adminType === 'shop' && currentShopType === 1 && isShopAdmin;
  const canShowCreateStoreBtn = adminType === 'shop' && currentShopType === 2 && isShopAdmin;

  /**
   * 新建店铺 / 门店 / 供应商（对齐原版 IndexSelectShop::onSubmit）。
   * 店铺走 shopType=1，门店走 shopType=2，供应商走 supplyChain/supplier/create。
   */
  const submitCreate = async () => {
    const name = createName.trim();
    if (!name) {
      Toast.warning(
        createMode === 'vendor'
          ? t('供应商名称不能为空')
          : createMode === 'store'
            ? t('门店名称不能为空')
            : t('店铺名称不能为空'),
      );
      return;
    }
    setCreating(true);
    try {
      if (createMode === 'vendor') {
        await apiPost('/supplyChain/supplier/create', { vendorName: name });
      } else if (createMode === 'store') {
        await apiPost('/merchant/shop/create', { shopTitle: name, shopType: 2 });
      } else {
        await apiPost('/merchant/shop/create', { shopTitle: name, shopType: 1 });
      }
      Toast.success(t('创建成功'));
      setCreateMode('');
      setCreateName('');
      // 原版 emit('changeShopList') → 重新拉一次列表
      setPage(1);
      setKeyword('');
      setReload(n => n + 1);
    } catch (error) {
      Toast.error((error as Error)?.message || t('创建失败'));
    } finally {
      setCreating(false);
    }
  };

  const normalized = keyword.trim().toLocaleLowerCase();
  const match = (name?: string) =>
    !normalized || String(name ?? '').toLocaleLowerCase().includes(normalized);

  const showAdmin = page === 1 && userinfo.adminType === 'admin' && match(`${t('管理后台')} ${userinfo.username ?? ''}`);
  const filteredVendors = useMemo(() => vendorList.filter((item) => match(item.vendorName)), [vendorList, normalized]);
  const hasResults = showAdmin || shopList.length > 0 || filteredVendors.length > 0;
  /** 原版 showSearchEmpty：仅「已输入关键词且无任何结果」时才显示搜索空态；
   *  列表本身为空（未输入关键词）时不显示，原版该语境下列表区留空 */
  const showSearchEmpty = normalized.length > 0 && !hasResults;

  /**
   * 切换组织。对齐跨境版 SelectShop.vue::toIndex / utils/util.ts。
   *
   * pos 入口语义（原版 utils/util.ts:302-304）：
   *   「localStorage 跨标签页共享，只能存门店真实身份；
   *     收银台的 pos 身份由 request 按路径逐请求施加」
   *   → 即 posEntry 时 adminType 仍写 shop，只是切换后跳 /pos 而不是后台首页。
   *
   * choose 接口入参是 `{ adminType, id }`（Rust LoginChooseParam / Java LoginChooseDTO），
   * 注意不是 `{ type, shopId }` —— 传错字段后端不报错但也不会真正切换（shopView 恒 false）。
   */
  const switchTo = async (id: number, type: 'admin' | 'shop' | 'store' | 'vendor', posEntry = false) => {
    setSwitching(true);
    const realType = posEntry ? 'shop' : type;
    try {
      // 1) 先让后端确认身份并下发该组织的权限位（原版 toIndex 第一步也是走这个接口）
      const chosen = await apiPost<{ shopView?: boolean; authorities?: string[]; accessToken?: string }>(
        '/merchant/shop/choose',
        { adminType: realType, id: realType === 'admin' ? '' : String(id) },
      );

      // 2) 写本地身份（与原版 toIndex 一致：先清 shopId/vendorId 再按类型回填）
      localStorage.setItem('adminType', realType);
      localStorage.removeItem('shopId');
      localStorage.removeItem('vendorId');
      localStorage.removeItem('shopTitle');
      localStorage.removeItem('shopType');
      if (realType === 'shop' || realType === 'store') {
        localStorage.setItem('shopId', String(id));
        const hit = shopList.find((item) => item.shopId === id);
        if (hit?.shopTitle) localStorage.setItem('shopTitle', hit.shopTitle);
        // shopType 供原版 getShopType() 语义使用，也决定「新建店铺/门店」按钮显隐
        localStorage.setItem('shopType', String(hit?.shopType ?? (realType === 'store' ? 2 : 1)));
      }
      if (realType === 'vendor') {
        localStorage.setItem('vendorId', String(id));
      }
      // 后端下发的权限位缓存起来，供菜单/按钮级权限使用
      if (Array.isArray(chosen?.authorities)) {
        localStorage.setItem('admin_authorities', JSON.stringify(chosen.authorities));
      }
      if (typeof chosen?.shopView === 'boolean') {
        localStorage.setItem('admin_shop_view', chosen.shopView ? '1' : '0');
      }
      // 后端在店铺视角校验通过后换发带店铺作用域的新令牌：存下它，
      // 后续请求才真正以所选店铺作用域运行（无作用域的旧令牌调店铺
      // 接口会被后端的 fail-closed 守卫拒绝）。平台视角不下发，跳过。
      if (chosen?.accessToken) {
        setToken(chosen.accessToken);
      }

      // 3) 切换组织后重新计时，避免「新订单」角标沿用上一个组织的窗口
      if (userinfo.adminId) {
        recordOrganization(userinfo.adminId, realType === 'admin' || realType === 'vendor' ? realType : 'shop:' + id);
      }
      localStorage.setItem('lastOpenTime', String(Math.floor(Date.now() / 1000)));
      onClose();

      // 4) POS 收银台入口（对齐原版 toIndex 的 posEntry 分支语义）
      //
      //    独立 POS 应用部署在站点根路径 /pos，由后台「收银工作台」
      //    （pos0 → PosWorkbench）负责跳转；这里切到工作台页。
      if (posEntry) {
        window.location.replace(`${window.location.pathname}?page=pos0`);
        return;
      }
      // 5) 普通切换：整页重载，菜单权限由 App 按新身份重新拉取（对齐原版 location.reload）
      window.location.reload();
    } catch (error) {
      setSwitching(false);
      Toast.error((error as Error)?.message || t('切换组织失败'));
    }
  };

  const labelOfShopType = (shopType?: number) => {
    if (shopType === 2) return { text: t('门店'), color: 'green' as const };
    if (shopType === 3) return { text: t('自提点'), color: 'orange' as const };
    return { text: t('店铺'), color: 'blue' as const };
  };

  return (
    <Modal
      title={
        createMode === 'shop'
          ? t('新增店铺')
          : createMode === 'store'
            ? t('新增门店')
            : createMode === 'vendor'
              ? t('新增供应商')
              : t('选择组织')
      }
      visible={visible}
      onCancel={onClose}
      footer={null}
      width={880}
      bodyStyle={{ padding: '0 20px 20px' }}
    >
      {createMode === '' ? (
        <>
          <div className="select-shop-head">
            <Input
              prefix={<IconSearch />}
              value={keyword}
              placeholder={t('搜索组织名称或 ID')}
              showClear
              onChange={value => { setPage(1); setKeyword(value); }}
              style={{ width: 300 }}
            />
          </div>

          <Spin spinning={loading}>
            <div className="select-shop-list" key={page}>
              {failed ? (
                <Empty description={t('组织列表加载失败')}>
                  <Button onClick={() => setReload(n => n + 1)}>{t('重试')}</Button>
                </Empty>
              ) : !loading && showSearchEmpty ? (
                <Empty description={t('暂无搜索结果')} style={{ padding: 60 }} />
              ) : (
                <>
                  {showAdmin && (
                    <button
                      type="button"
                      className="select-shop-item"
                      disabled={switching || loading}
                      onClick={() => void switchTo(0, 'admin')}
                    >
                      <Avatar color="blue" size="large">管</Avatar>
                      <div className="select-shop-name">
                        <span className="select-shop-title">
                          {t('管理后台')}
                          {userinfo.username ? `（${userinfo.username}）` : ''}
                        </span>
                      </div>
                    </button>
                  )}
                  {shopList.map((item) => {
                    const label = labelOfShopType(item.shopType);
                    return (
                      <div className="select-shop-cell" key={`shop-${item.shopId}`}>
                        <button
                          type="button"
                          className="select-shop-item"
                          disabled={switching || loading}
                          onClick={() => void switchTo(item.shopId, item.shopType === 2 ? 'store' : 'shop')}
                        >
                          {item.shopLogo ? (
                            <img className="select-shop-logo" src={item.shopLogo} alt="" />
                          ) : (
                            <Avatar color="blue" size="large">店</Avatar>
                          )}
                          <div className="select-shop-name">
                            <Tag color={label.color} size="small">{label.text}</Tag>
                            <span className="select-shop-title">{item.shopTitle}</span>
                          </div>
                        </button>
                        {/* POS 收银台入口（对齐原版 toIndex 的 posEntry 分支）：
                            以店铺真实身份进入收银台，不改变后台身份语义 */}
                        <button
                          type="button"
                          className="select-shop-pos-btn"
                          disabled={switching || loading}
                          title={t('以该店铺身份进入收银台')}
                          onClick={() => void switchTo(item.shopId, 'shop', true)}
                        >
                          {t('进入收银台')}
                        </button>
                      </div>
                    );
                  })}
                  {filteredVendors.map((item) => (
                    <button
                      type="button"
                      key={`vendor-${item.vendorId}`}
                      className="select-shop-item"
                      disabled={switching || loading}
                      onClick={() => void switchTo(item.vendorId, 'vendor')}
                    >
                      {item.gysLogo ? (
                        <img className="select-shop-logo" src={item.gysLogo} alt="" />
                      ) : (
                        <Avatar color="purple" size="large">供</Avatar>
                      )}
                      <div className="select-shop-name">
                        <Tag color="purple" size="small">{t('供应商')}</Tag>
                        <span className="select-shop-title">{item.vendorName}</span>
                      </div>
                    </button>
                  ))}
                </>
              )}
            </div>
          </Spin>
          {total > pageSize && (
            <Pagination currentPage={page} pageSize={pageSize} total={total} onPageChange={setPage}
              style={{ justifyContent: 'center', marginTop: 16 }} />
          )}

          {/* 新建入口：仅店铺管理员可见（对齐原版 canShowCreateShopBtn / canShowCreateStoreBtn） */}
          {(canShowCreateShopBtn || canShowCreateStoreBtn) && (
            <div className="select-shop-create-btns">
              {canShowCreateShopBtn && (
                <Button type="primary" onClick={() => setCreateMode('shop')}>
                  {t('新建店铺')}
                </Button>
              )}
              {canShowCreateStoreBtn && (
                <Button type="primary" onClick={() => setCreateMode('store')}>
                  {t('新建门店')}
                </Button>
              )}
            </div>
          )}
        </>
      ) : (
        /* 新建态表单（对齐原版 IndexSelectShop 的 createMode 分支） */
        <div className="select-shop-create">
          <div className="select-shop-create-row">
            <span className="select-shop-create-label">
              {createMode === 'vendor'
                ? t('供应商名称')
                : createMode === 'store'
                  ? t('门店名称')
                  : t('店铺名称')}
            </span>
            <Input
              value={createName}
              onChange={setCreateName}
              onEnterPress={() => void submitCreate()}
              placeholder={
                createMode === 'vendor'
                  ? t('供应商名称不能为空')
                  : createMode === 'store'
                    ? t('门店名称不能为空')
                    : t('店铺名称不能为空')
              }
              style={{ width: 320 }}
            />
          </div>
          <div className="select-shop-create-btns">
            <Button type="primary" loading={creating} onClick={() => void submitCreate()}>
              {t('创建')}
            </Button>
            <Button
              onClick={() => {
                setCreateMode('');
                setCreateName('');
              }}
            >
              {t('取消')}
            </Button>
          </div>
        </div>
      )}

      {switching && (
        <div className="select-shop-switching">
          <Button loading type="primary">{t('正在切换组织')}</Button>
        </div>
      )}
    </Modal>
  );
}
