import Link from 'next/link';
import { getFooterData } from '@/lib/api';
import { imageFormat } from '@/lib/image';
import { navLinkHref, sanitizeLinkUrl } from '@/lib/link';
import CookieSettingsLink from '@/components/CookieSettingsLink';

import { getServerT } from '@/i18n/server';
import { getServerTiming } from '@/lib/server-timing';

function articleHref(articleId: unknown): string {
  return `/article/issue/info?articleId=${encodeURIComponent(String(articleId ?? ''))}`;
}

export default async function PcFooter({ showFriendly = false }: { showFriendly?: boolean }) {
    const t = getServerT();
  // 会员页单独打点（阶段 0/1）：页脚取数耗时记入请求级 timing 收集器并打
  // 一行结构化日志（只有段名与毫秒，不含任何用户/业务数据）。
  const footerStartedAt = performance.now();
  const { config, bottomNav, friendLinks, helpCategories } = await getFooterData();
  const footerDur = Math.round((performance.now() - footerStartedAt) * 10) / 10;
  getServerTiming().mark('footer', footerDur);
  console.info(`[pc-server-timing] footer;dur=${footerDur}`);
  const icp = config?.shopIcpNo as string | undefined;
  const icpUrl = (config?.shopIcpNoUrl as string | undefined) || 'https://beian.miit.gov.cn/';
  const phone = config?.kefuPhone as string | undefined;
  const serviceTime = config?.kefuTime as string | undefined;
  const address = (config?.companyAddress || config?.kefuAddress) as string | undefined;
  const companyTxt = config?.shopCompanyTxt as string | undefined;
  const businessLicense = config?.businessLicense as string | undefined;
  const businessLicenseEnabled = Number(config?.businessLicenseEnabled ?? 1) === 1;
  const businessLicenseType = Array.isArray(config?.businessLicenseType) ? (config.businessLicenseType as string[]) : [];
  const licenseLabel = businessLicenseType.includes('icp') && businessLicenseType.includes('edi')
    ? t('增值电信业务经营许可证(ICP+EDI)：')
    : businessLicenseType.includes('edi')
      ? t('增值电信业务经营许可证(EDI)：')
      : '增值电信业务经营许可证(ICP)：';
  const policeNo = config?.shop110No as string | undefined;
  const policeLink = (config?.shop110Link as string | undefined) || 'https://beian.mps.gov.cn/#/query/webSearch';
  // 等保/第三方平台备案号【原版有·v6.0.1】：第三方多备案以中英文分号拆分展示
  const mlpsNo = config?.shopMlpsNo as string | undefined;
  const thirdPartyFilingList = String(config?.shopThirdPartyFilingNo || '')
    .split(/[；;]/)
    .map((item) => item.trim())
    .filter(Boolean);

  // 技术支持/资质公示图（对齐旧版 PageFooter imgUrl：poweredBy=1 用 poweredByLogo，否则 defaultTechSupport）
  const poweredBy = Number(config?.poweredBy ?? 0);
  const certImgUrl = poweredBy === 1
    ? String(config?.poweredByLogo || '')
    : sanitizeLinkUrl(String(config?.defaultTechSupport || ''));

  return (
    <footer className="pc-footer">
      {/* 语言/货币切换工具条已按需求移除（跨境版原有两个 PcLocaleSelect 并排悬浮在 footer 顶部） */}

      {helpCategories.length ? (
        <div className="pc-footer__help">
          <div className="pc-container pc-footer__help-inner">
            {helpCategories.map((category) => (
              <div key={category.articleCategoryId || category.categorySn} className="pc-footer__help-col">
                <Link href={`/article/issue?categoryId=${encodeURIComponent(String(category.categorySn || ''))}`} className="pc-footer__help-title">
                  {category.articleCategoryName}
                </Link>
                {(category.articles || []).map((article: any) => (
                  <Link key={article.articleId} href={articleHref(article.articleId)} className="pc-footer__help-link">
                    {article.articleTitle}
                  </Link>
                ))}
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <div className="pc-footer__bottom">
        <div className="pc-container pc-footer__inner">
          {bottomNav.length ? (
            <nav className="pc-footer__nav">
              {bottomNav.map((item, index) => {
                // 对象型装修链接全量解析 + 协议安全过滤（对齐旧版 CommonLink urlFormat）
                const href = navLinkHref(item) || '/';
                const external = /^https?:\/\//i.test(href);
                return external ? (
                  <a key={item.id || index} href={href} target="_blank" rel="nofollow noreferrer">
                    {item.title}
                  </a>
                ) : (
                  <Link key={item.id || index} href={href}>
                    {item.title}
                  </Link>
                );
              })}
            </nav>
          ) : null}

          {/* Cookie 设置入口（跨境演示站，对齐旧版 PageFooter） */}
          <CookieSettingsLink />

          {showFriendly && friendLinks.length ? (
            <div className="pc-footer__friendly">
              <span>{t('友情链接：')}</span>
              {friendLinks.map((item) => (
                <a key={item.linkId} href={item.linkUrl} target="_blank" rel="nofollow noreferrer">
                  {item.linkTitle}
                </a>
              ))}
            </div>
          ) : null}

          <div className="pc-footer__copy">
            <p>
              {companyTxt ? <span>{companyTxt}｜</span> : null}
              {businessLicenseEnabled && businessLicense ? <span>{licenseLabel}{businessLicense}｜</span> : null}
              {icp ? (
                <a href={icpUrl} target="_blank" rel="nofollow noreferrer">
                  {icp}
                </a>
              ) : null}
              {mlpsNo ? <span>｜{mlpsNo}</span> : null}
              {thirdPartyFilingList.map((item) => (
                <span key={item}>｜{item}</span>
              ))}
              {policeNo ? (
                <>
                  <span>｜</span>
                  <a href={policeLink} target="_blank" rel="nofollow noreferrer">{policeNo}</a>
                </>
              ) : null}
            </p>
            {phone || serviceTime || address ? (
              <p>
                {phone ? <span>客服热线：{phone}</span> : null}
                {serviceTime ? <span>客服时间：{serviceTime}</span> : null}
                {address ? <span>联系地址：{address}</span> : null}
              </p>
            ) : null}
            {companyTxt ? null : <p className="pc-footer__copyright">{t('万物新生 · 退役动力电池循环利用产业服务平台')}</p>}
          </div>

          {certImgUrl ? (
            <div className="pc-footer__cert-img">
              <div
                className="pc-footer__cert-bg"
                style={{ backgroundImage: `url(${imageFormat(certImgUrl)})` }}
              />
            </div>
          ) : null}
        </div>
      </div>
    </footer>
  );
}
