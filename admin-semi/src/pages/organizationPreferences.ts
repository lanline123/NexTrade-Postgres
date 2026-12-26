// 本机偏好只保存组织标识，名称、类型和准入资格始终由服务端返回。
export interface OrganizationPreferences {
  favorites: string[];
  recent: string[];
  preferred: string;
}

const valid = (value: unknown): value is string =>
  typeof value === 'string' && /^(admin|vendor|shop:\d+)$/.test(value);
const keys = (value: unknown): string[] => Array.isArray(value) ? [...new Set(value.filter(valid))] : [];

export function organizationPreferences(id?: number): OrganizationPreferences {
  const empty = { favorites: [], recent: [], preferred: '' };
  if (!id) return empty;
  try {
    const data = JSON.parse(localStorage.getItem('nt:orgPrefs:' + id) || '{}');
    const last = localStorage.getItem('nt:lastOrg:' + id);
    return {
      favorites: keys(data.favorites),
      recent: keys([last, ...keys(data.recent)]).slice(0, 10),
      preferred: valid(data.preferred) ? data.preferred : '',
    };
  } catch { return empty; }
}

export function saveOrganizationPreferences(id: number, prefs: OrganizationPreferences) {
  localStorage.setItem('nt:orgPrefs:' + id, JSON.stringify(prefs));
}

export function recordOrganization(id: number, key: string) {
  try {
    const prefs = organizationPreferences(id);
    prefs.recent = [key, ...prefs.recent.filter(k => k !== key)].slice(0, 10);
    saveOrganizationPreferences(id, prefs);
    localStorage.removeItem('nt:lastOrg:' + id);
  } catch { /* 记录最近访问失败不应中断登录。 */ }
}

export function organizationOrder(prefs: OrganizationPreferences, tab: string) {
  if (tab === 'recent') return prefs.recent;
  if (tab === 'favorites') return prefs.favorites;
  return [...new Set([prefs.preferred, ...prefs.favorites, ...prefs.recent].filter(Boolean))];
}
