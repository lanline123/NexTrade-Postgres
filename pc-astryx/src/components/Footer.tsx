import Link from 'next/link';

/**
 * 页脚视觉壳（线1 差距补齐）：结构/数值对齐现 PC PcFooter——
 * 帮助中心分类列（article/category/indexBzzxList）+ 底部导航
 * （getNav.bottomNav，竖线分隔）+ 友情链接 + 公司/许可证/ICP/公安备案/
 * 客服热线行 + 资质图。数据由根布局服务端取（与现 PC getFooterData 同源），
 * 此前 pc2 页脚只有一行写死链接 +「Astryx 版，并行验证中」。
 */
export interface FooterHelpCategory {
  name: string;
  href: string;
  articles: { title: string; href: string }[];
}
export interface FooterProps {
  helpCategories: FooterHelpCategory[];
  bottomNav: { name: string; href: string }[];
  friendLinks: { title: string; url: string }[];
  companyTxt: string;
  businessLicense: string;
  icp: string;
  icpUrl: string;
  policeNo: string;
  policeLink: string;
  mlpsNo: string;
  thirdPartyFilings: string[];
  phone: string;
  serviceTime: string;
  address: string;
  certImg: string;
  fallbackCopyright: string;
}

export default function Footer(props: FooterProps) {
  const {
    helpCategories, bottomNav, friendLinks, companyTxt, businessLicense,
    icp, icpUrl, policeNo, policeLink, mlpsNo, thirdPartyFilings,
    phone, serviceTime, address, certImg, fallbackCopyright,
  } = props;
  const hasCopyLine = Boolean(companyTxt || businessLicense || icp || mlpsNo || thirdPartyFilings.length || policeNo);
  return (
    <footer className="pc2-footer">
      {helpCategories.length ? (
        <div className="pc2-footer-help">
          <div className="pc2-wrap pc2-footer-help-in">
            {helpCategories.map((category, i) => (
              <div key={i} className="pc2-footer-col">
                <Link href={category.href} className="pc2-footer-col-title">{category.name}</Link>
                {category.articles.map((article, j) => (
                  <Link key={j} href={article.href}>{article.title}</Link>
                ))}
              </div>
            ))}
          </div>
        </div>
      ) : null}
      <div className="pc2-footer-bottom">
        <div className="pc2-wrap pc2-footer-in">
          {bottomNav.length ? (
            <nav className="pc2-footer-nav">
              {bottomNav.map((item, i) => (
                /^https?:\/\//i.test(item.href)
                  ? <a key={i} href={item.href} target="_blank" rel="nofollow noreferrer">{item.name}</a>
                  : <Link key={i} href={item.href}>{item.name}</Link>
              ))}
            </nav>
          ) : null}
          {friendLinks.length ? (
            <div className="pc2-footer-friendly">
              <span>友情链接：</span>
              {friendLinks.map((item, i) => (
                <a key={i} href={item.url} target="_blank" rel="nofollow noreferrer">{item.title}</a>
              ))}
            </div>
          ) : null}
          <div className="pc2-footer-copy">
            {hasCopyLine ? (
              <p>
                {companyTxt ? <span>{companyTxt}｜</span> : null}
                {businessLicense ? <span>增值电信业务经营许可证(ICP)：{businessLicense}｜</span> : null}
                {icp ? <a href={icpUrl} target="_blank" rel="nofollow noreferrer">{icp}</a> : null}
                {mlpsNo ? <span>｜{mlpsNo}</span> : null}
                {thirdPartyFilings.map((item, i) => <span key={i}>｜{item}</span>)}
                {policeNo ? <><span>｜</span><a href={policeLink} target="_blank" rel="nofollow noreferrer">{policeNo}</a></> : null}
              </p>
            ) : null}
            {phone || serviceTime || address ? (
              <p>
                {phone ? <span>客服热线：{phone}</span> : null}
                {serviceTime ? <span>客服时间：{serviceTime}</span> : null}
                {address ? <span>联系地址：{address}</span> : null}
              </p>
            ) : null}
            {!companyTxt && fallbackCopyright ? <p>{fallbackCopyright}</p> : null}
          </div>
          {certImg ? (
            <div className="pc2-footer-cert"><img src={certImg} alt="" /></div>
          ) : null}
        </div>
      </div>
    </footer>
  );
}
