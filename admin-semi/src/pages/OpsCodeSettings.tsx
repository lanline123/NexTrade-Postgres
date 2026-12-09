/**
 * 运营代码与验证（设置 → SEO →「运营代码与验证」，论坛帖 477914 批次）。
 *
 * 平台管理员专属（后端端点挂 platform_only，非平台账号调用 403）：
 * - 站长验证（我方新增）：Google/Bing/百度/360/搜狗/神马六平台的 meta
 *   验证码 + 单个验证文件（文件名 + 内容，PC 前台在域名根路径托管，
 *   如 https://域名/baidu_verify_xxx.html）。PC 首页服务端渲染时输出
 *   对应 meta，改完保存后 PC 端缓存期内（≤5 分钟）生效。
 * - 第三方代码（我方新增）：headCode（头部代码）/ bodyCode（底部
 *   代码）两个 JS 代码位，统计代码（百度统计/CNZZ/GA 等）粘 bodyCode。
 *   代码在 PC 与 H5 全站页面原样执行——仅粘贴可信来源代码。
 * 客服 JS 代码位不在本页：在「客服设置」页（原版字段 kefuJavascript /
 * wapKefuJavascript，与客服类型并行生效）。
 *
 * 存储：config 表 opsCodeSettings 一行 JSON（GET/POST
 * /setting/config/opsCodeSettings | saveOpsCode）；全部留空 = 前台零
 * 注入零影响。保存经后端严格校验：验证文件名非法、或文件名与内容
 * 只填其一会被明确拒绝。
 *
 * 样式收敛（B 批）：整页转 AutoConfigPage 引擎 def。原页面手写样式里的
 * 写死色值（#fff/#e4e7ec/#444/#8a8f99/#b42318/#f0f1f2）全部是样式硬编码、
 * 非数据色值，转引擎后由引擎令牌接管；仅警告红字在 headCode renderer 内
 * 改用令牌 var(--semi-color-danger) 保留语义。前端先行校验（文件名规则 +
 * 文件名/内容同填同空）由 def.validate 逐字复刻。
 */
import type { ReactNode } from 'react';
import { Input, TextArea } from '@douyinfe/semi-ui';
import { useI18n } from '../i18n';
import AutoConfigPage, {
  type ConfigRendererContext,
} from './AutoConfigPage';

/** 与后端 is_valid_verify_file_name 同口径的前端先行校验（与原页面逐字一致）。 */
function verifyFileNameError(name: string): string | null {
  if (!name) return null;
  if (name.includes('/') || name.includes('\\') || name.includes('..')) {
    return '验证文件名不能包含路径';
  }
  if (!/^[A-Za-z0-9._-]+$/.test(name)) return '验证文件名只能含字母、数字、点、下划线、横线';
  const lower = name.toLowerCase();
  if (!(lower.endsWith('.html') || lower.endsWith('.txt')) || name.length <= 5) {
    return '验证文件名须以 .html 或 .txt 结尾';
  }
  return null;
}

/** 单行文本 renderer：保留原页面的 placeholder 与 420 宽（引擎默认 Input 无 placeholder 位）。 */
const textInputRenderer =
  (key: string, placeholder: string) =>
  ({ value, update }: ConfigRendererContext) => (
    <Input
      value={String(value ?? '')}
      style={{ width: 420 }}
      placeholder={placeholder}
      onChange={(next) => update(key, next)}
    />
  );

/** 验证文件内容：key 含 content 会命中引擎富文本启发式，必须用 renderer 固定为纯文本 TextArea。 */
function VerifyFileContentField({ value, update }: ConfigRendererContext) {
  return (
    <TextArea
      value={String(value ?? '')}
      style={{ width: 640 }}
      autosize={{ minRows: 3, maxRows: 8 }}
      placeholder="粘贴平台验证文件的完整内容"
      onChange={(next) => update('verifyFileContent', next)}
    />
  );
}

/** 头部代码：原页面的红色警告段随字段保留，颜色由写死 #b42318 换令牌 var(--semi-color-danger)。 */
function HeadCodeField({ value, update }: ConfigRendererContext) {
  return (
    <div>
      <p style={{ color: 'var(--semi-color-danger)', fontSize: 12, margin: '0 0 8px' }}>
        警告：粘贴到这里的代码将以原始形态直接在商城 PC 与 H5 的全站页面中执行（等同于站点级脚本权限）。
        只粘贴来自可信服务商（统计、客服、广告平台）的官方代码；填写错误或来源不可信的代码可能拖慢页面、
        窃取访客数据或破坏页面功能，保存前请确认来源。本页仅平台管理员可见可改。
      </p>
      <TextArea
        value={String(value ?? '')}
        style={{ width: 640 }}
        autosize={{ minRows: 4, maxRows: 12 }}
        placeholder={'粘贴需要尽早执行的代码，如 <script src="..."></script>'}
        onChange={(next) => update('headCode', next)}
      />
    </div>
  );
}

function BodyCodeField({ value, update }: ConfigRendererContext) {
  return (
    <TextArea
      value={String(value ?? '')}
      style={{ width: 640 }}
      autosize={{ minRows: 4, maxRows: 12 }}
      placeholder={'统计代码粘这里，如百度统计 / CNZZ / Google Analytics 的 <script> 代码'}
      onChange={(next) => update('bodyCode', next)}
    />
  );
}

const def: {
  title: string;
  getApi: string;
  saveApi: string;
  sections: Array<{ title: string; fields: string[] }>;
  labels: Record<string, string>;
  fieldHelp: Record<string, string>;
  defaults: Record<string, unknown>;
  renderers: Record<string, (context: ConfigRendererContext) => ReactNode>;
  validate: (values: Record<string, unknown>) => string | null;
} = {
  title: '运营代码与验证',
  getApi: '/setting/config/opsCodeSettings',
  saveApi: '/setting/config/saveOpsCode',
  sections: [
    {
      title: '站长验证（meta 标签）',
      fields: ['verifyGoogle', 'verifyBing', 'verifyBaidu', 'verify360', 'verifySogou', 'verifyShenma'],
    },
    { title: '站长验证（验证文件）', fields: ['verifyFileName', 'verifyFileContent'] },
    { title: '第三方代码', fields: ['headCode', 'bodyCode'] },
  ],
  labels: {
    verifyGoogle: 'Google',
    verifyBing: 'Bing',
    verifyBaidu: '百度',
    verify360: '360',
    verifySogou: '搜狗',
    verifyShenma: '神马',
    verifyFileName: '验证文件名',
    verifyFileContent: '验证文件内容',
    headCode: '头部代码（headCode）',
    bodyCode: '底部代码（bodyCode）',
  },
  fieldHelp: {
    verifyGoogle:
      '在各站长平台添加站点后选择「HTML 标签验证」，把平台给出的 meta 标签 content 值填到对应行；只填值本身，不要粘整段 <meta> 标签。保存后 PC 首页源码 <head> 中会出现对应 meta。Search Console「HTML 标签」给出的 content 值（google-site-verification）',
    verifyBing: 'Bing 网站管理员「XML 文件/元标记」给出的 content 值（msvalidate.01）',
    verifyBaidu: '百度搜索资源平台「HTML 标签验证」给出的 content 值（baidu-site-verification）',
    verify360: '360 站长平台给出的 content 值（360-site-verification）',
    verifySogou: '搜狗站长平台给出的 content 值（sogou_site_verification）',
    verifyShenma: '神马站长平台给出的 content 值（shenma-site-verification）',
    verifyFileName:
      '平台要求把验证文件放在域名根目录时用这一组：填写平台给出的文件名与文件内容，系统会在 https://你的域名/文件名 直接返回该内容（仅 PC 域名根路径，单个文件）。文件名只能是单个文件名（字母/数字/._-），以 .html 或 .txt 结尾；文件名与内容须同时填写或同时留空。',
    headCode: '在页面最前部执行（PC 为服务端渲染进首屏 HTML，H5 为启动后立即注入）',
    bodyCode:
      '在页面底部执行，统计类代码推荐放这里，不阻塞页面渲染。第三方客服的 JS 代码请到「客服设置」页填写（PC 端 / 移动端两份，与客服类型并行生效）；全部留空即不注入任何代码。',
  },
  defaults: {
    verifyGoogle: '',
    verifyBing: '',
    verifyBaidu: '',
    verify360: '',
    verifySogou: '',
    verifyShenma: '',
    verifyFileName: '',
    verifyFileContent: '',
    headCode: '',
    bodyCode: '',
  },
  renderers: {
    verifyGoogle: textInputRenderer('verifyGoogle', '粘贴平台给出的验证码值'),
    verifyBing: textInputRenderer('verifyBing', '粘贴平台给出的验证码值'),
    verifyBaidu: textInputRenderer('verifyBaidu', '粘贴平台给出的验证码值'),
    verify360: textInputRenderer('verify360', '粘贴平台给出的验证码值'),
    verifySogou: textInputRenderer('verifySogou', '粘贴平台给出的验证码值'),
    verifyShenma: textInputRenderer('verifyShenma', '粘贴平台给出的验证码值'),
    verifyFileName: textInputRenderer('verifyFileName', '如 baidu_verify_xxxx.html'),
    verifyFileContent: (context) => <VerifyFileContentField {...context} />,
    headCode: (context) => <HeadCodeField {...context} />,
    bodyCode: (context) => <BodyCodeField {...context} />,
  },
  validate: (values) => {
    const verifyFileName = String(values.verifyFileName ?? '');
    const verifyFileContent = String(values.verifyFileContent ?? '');
    const nameError = verifyFileNameError(verifyFileName.trim());
    if (nameError) return nameError;
    const hasName = verifyFileName.trim() !== '';
    const hasContent = verifyFileContent.trim() !== '';
    if (hasName !== hasContent) {
      return '验证文件名与验证文件内容必须同时填写（或同时留空）';
    }
    return null;
  },
};

/** AutoConfigPage 只对 labels/sections 做 t()，fieldHelp 需在页面侧翻译（原页面文案为中文原文，t() 后备即原文）。 */
const translateMap = (
  source: Record<string, string>,
  t: (key: string, params?: Record<string, string | number>) => string,
) =>
  Object.fromEntries(Object.entries(source).map(([key, value]): [string, string] => [key, t(value)]));

export default function OpsCodeSettings() {
  const { t } = useI18n();
  return (
    <AutoConfigPage
      title={def.title}
      getApi={def.getApi}
      saveApi={def.saveApi}
      sections={def.sections}
      labels={def.labels}
      fieldHelp={translateMap(def.fieldHelp, t)}
      defaults={def.defaults}
      renderers={def.renderers}
      validate={def.validate}
    />
  );
}
