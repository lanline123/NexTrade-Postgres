export function memberChannels(config?: object | null) {
  const c = (config ?? {}) as Record<string, unknown>;
  const sms = Number(c.openMobileLogin ?? 1) === 1;
  const login = [
    Number(c.openUsernameLogin ?? 1) === 1 && '用户名',
    sms && '手机号',
    Number(c.openEmailLogin ?? 1) === 1 && '邮箱',
  ].filter(Boolean).join('/');
  const registrations = [
    { key: 'mobile', label: '手机注册', enabled: Number(c.openMobileRegister ?? 1) === 1 },
    { key: 'email', label: '邮箱注册', enabled: Number(c.openEmailRegister ?? 1) === 1 },
    { key: 'username', label: '用户名注册', enabled: Number(c.openUsernameRegister) === 1 },
  ] as const;
  return {
    sms,
    login,
    registrations: registrations.filter(item => item.enabled && !Number(c.shopRegClosed)),
  };
}

export const usernameRule = /^[A-Za-z][A-Za-z0-9_]{3,23}$/;
export const usernameHint = '4–24 位，以英文字母开头，仅限字母、数字和下划线';
