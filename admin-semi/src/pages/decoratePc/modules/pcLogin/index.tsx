import { registerPcModule, type ModuleDef } from '../../contract/pcModuleContract';

export const PC_LOGIN_DEFAULTS: Record<string, any> = {
  // 3 = 当前线上双栏扫码版。旧配置没有 loginModeVersion，前台按 3 兼容，
  // 后台载入时也迁移为 3，避免上线后线上登录页意外切回旧皮肤。
  loginMode: 3,
  loginModeVersion: 2,
  headerHeight: 70,
  logoWidth: 140,
  logoHeight: 40,
  headerShadow: true,
  showWelcome: true,
  backgroundPic: { picUrl: '', picThumb: '' },
  backgroundColor: '',
  warpHeight: 620,
};

const PC_LOGIN_MODULE_DEF: ModuleDef = {
  type: 'pcLogin',
  label: '登录页',
  group: 'pcLogin',
  hiddenInLibrary: false,
  defaults: () => ({ ...PC_LOGIN_DEFAULTS }),
  settings: [],
};

registerPcModule(PC_LOGIN_MODULE_DEF);
export default PC_LOGIN_MODULE_DEF;
