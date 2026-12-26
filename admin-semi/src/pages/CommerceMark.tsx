/** 商城登录标识，渐变与后台选定的主色保持一致。 */
export default function CommerceMark() {
  return (
    <svg className="nt-commerce-mark" viewBox="0 0 100 88" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="nt-bag-face" x1=".2" y1="0" x2=".74" y2="1">
          <stop stopColor="var(--bag-light)" />
          <stop offset=".72" stopColor="currentColor" />
          <stop offset="1" stopColor="var(--bag-dark)" />
        </linearGradient>
        <linearGradient id="nt-bag-edge" x2="0" y2="1">
          <stop stopColor="currentColor" />
          <stop offset="1" stopColor="var(--bag-dark)" />
        </linearGradient>
      </defs>
      <g transform="rotate(-7 50 47)">
        <path d="M43 35V21a13 13 0 0 1 26 0v14" stroke="var(--bag-dark)" strokeWidth="5" />
        <path d="M24 26h53l4 46-13 5H23z" fill="var(--bag-dark)" />
        <path d="M67 28l10-2 5 42q1 5-4 6l-11 3z" fill="url(#nt-bag-edge)" />
        <path d="m72 72 4-31 1 24 5 6-14 6z" fill="white" opacity=".18" />
        <path d="M20 32q.4-5 6-5h39q5 0 5 5l2 39q.2 7-7 7H23q-7 0-6-7z" fill="url(#nt-bag-face)" />
        <path d="M20 32q.4-5 6-5h39q5 0 5 5" stroke="white" strokeOpacity=".65" strokeWidth="1.8" />
        <path d="M32 34V22a13 13 0 0 1 26 0v12" stroke="var(--bag-light)" strokeWidth="5" strokeLinecap="round" />
        <path d="M32 23a13 13 0 0 1 26 0" stroke="white" strokeOpacity=".36" strokeWidth="1.7" />
        <path d="M34 48c1 14 20 15 22 0" stroke="white" strokeWidth="4.6" strokeLinecap="round" />
      </g>
    </svg>
  );
}
