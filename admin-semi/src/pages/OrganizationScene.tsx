/** Isometric storefront and offices in the current login theme. */
export default function OrganizationScene() {
  return (
    <svg className="org-scene" viewBox="0 0 320 136" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="org-glass" x1="0" y1="0" x2=".7" y2="1">
          <stop stopColor="white" /><stop offset="1" stopColor="var(--bag-light)" stopOpacity=".55" />
        </linearGradient>
        <linearGradient id="org-wall" x1=".15" y1="0" x2=".6" y2="1">
          <stop stopColor="var(--bag-light)" /><stop offset="1" stopColor="currentColor" />
        </linearGradient>
        <linearGradient id="org-side" x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="currentColor" /><stop offset="1" stopColor="var(--bag-dark)" />
        </linearGradient>
        <pattern id="org-grid" width="64" height="32" patternUnits="userSpaceOnUse">
          <path d="m0 0 64 32M64 0 0 32" stroke="currentColor" strokeOpacity=".12" strokeWidth=".8" />
        </pattern>
        <g id="org-tree">
          <ellipse rx="9" ry="4" fill="currentColor" opacity=".12" />
          <path d="M0 0v-10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          <path d="M0-5c-13 0-4-23 0-23S13-5 0-5" fill="url(#org-wall)" />
          <path d="M0-5c-12 0-4-23 0-23" fill="white" opacity=".26" />
        </g>
        <g id="org-office">
          <path d="m0 0 31-15 36 18-31 16z" fill="currentColor" opacity=".1" />
          <path d="M0 0v-61l28 14v61z" fill="url(#org-glass)" stroke="white" />
          <path d="M28 14v-61l23-12V2z" fill="url(#org-wall)" />
          <path d="m0-61 23-12 28 14-23 12z" fill="white" />
          <path d="m7-61 16-8 21 10-16 8z" fill="var(--wash)" />
          <path d="M6-51v44m8-40v44m8-40V1" stroke="currentColor" opacity=".36" strokeWidth="3" />
          <path d="M34-43V4m6-50V1m6-50v47" stroke="white" opacity=".58" strokeWidth="2" />
        </g>
      </defs>
      <path d="M0 89 162 8l158 79v49H0z" fill="url(#org-grid)" />
      <path d="m35 109 72-36 75 37 94-47 39 20" stroke="currentColor" opacity=".4" strokeDasharray="3 4" />
      <g fill="white" stroke="var(--bag-light)" strokeWidth="1.7">
        <circle cx="53" cy="100" r="3" /><circle cx="276" cy="63" r="3" />
      </g>
      <use href="#org-office" transform="translate(109 84) scale(.72)" opacity=".56" />
      <use href="#org-office" transform="translate(192 85)" opacity=".85" />
      <use href="#org-office" transform="translate(229 95) scale(.64)" opacity=".55" />
      <use href="#org-tree" transform="translate(101 97) scale(.75)" />
      <use href="#org-tree" transform="translate(261 106) scale(.85)" />
      <path d="m117 96 52-26 67 32-53 27z" fill="currentColor" opacity=".1" />
      <path d="m126 94 52-26 46 23v6l-52 26-46-23z" fill="var(--bag-light)" opacity=".55" />
      <path d="m126 94 52-26 46 23-52 26z" fill="white" />
      <path d="M135 93V58l38-19v35z" fill="url(#org-wall)" />
      <path d="M173 74V39l42 21v35z" fill="url(#org-side)" />
      <path d="M135 93V56l37 18v37z" fill="url(#org-glass)" />
      <path d="M172 111V74l43-21v37z" fill="url(#org-wall)" />
      <path d="m142 71 22 11v19l-22-11z" fill="url(#org-wall)" stroke="white" strokeWidth="2" />
      <path d="M153 77v18m29-7 22-11v18l-22 11z" stroke="white" strokeWidth="2" />
      <path d="m132 55 43-21 43 21-46 22z" fill="white" />
      <path d="m132 55 40 20 46-20v5l-46 21-40-20z" fill="url(#org-wall)" />
      <path d="m132 56 40 20-6 8-40-20z" fill="white" />
      {[0, 1, 2, 3, 4].map(i => (
        <g key={i} transform={`translate(${i * 8} ${i * 4})`}>
          <path d="m132 56 8 4-6 8v2q-4 4-8-4v-2z" fill={i % 2 ? 'white' : 'url(#org-wall)'} />
          <path d="m126 64 8 4v2q-4 4-8-4z" fill="var(--bag-dark)" opacity=".18" />
        </g>
      ))}
      <use href="#org-tree" transform="translate(220 105)" />
      <use href="#org-tree" transform="translate(119 106) scale(.6)" />
      <path d="M151 30v-9m-4.5 4.5h9m112 15v-7m-3.5 3.5h7" stroke="var(--bag-light)" strokeLinecap="round" strokeWidth="2" />
    </svg>
  );
}
