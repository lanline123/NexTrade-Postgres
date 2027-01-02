export default function DeliveryVan() {
  return (
    <svg className="van" viewBox="0 0 360 224" aria-hidden="true">
<defs>
<linearGradient id="nt-van-cargo" x1="0" y1="0" x2=".6" y2="1"><stop stopColor="white" stopOpacity=".48"/><stop offset="1" stopColor="white" stopOpacity="0"/></linearGradient>
<linearGradient id="nt-van-cab" x1="0" y1="0" x2=".6" y2="1"><stop stopColor="white"/><stop offset="1" stopColor="#e1e6eb"/></linearGradient>
<linearGradient id="nt-van-glass" x2="1" y2=".6"><stop stopColor="#adbccd"/><stop offset="1" stopColor="#47566b"/></linearGradient>
<radialGradient id="nt-van-shadow"><stop stopColor="currentColor" stopOpacity=".32"/><stop offset="1" stopColor="currentColor" stopOpacity="0"/></radialGradient>
<g id="nt-van-wheel"><ellipse rx="17" ry="19" fill="#303744"/><ellipse cx="-5" rx="14" ry="18" fill="#485162"/><ellipse cx="-5" rx="9" ry="11" fill="url(#nt-van-cab)"/><ellipse cx="-5" rx="5" ry="6" fill="#9ea8b4"/></g>
</defs>
<g fill="currentColor" opacity=".072"><path d="M0 163H24V119H50V80H72V135H84V107H98V159H211V97H250V125H269V80H286V66H299V113H311V91H330V44H349V97H360V190Z"/></g>
<g fill="none" stroke="#fff" opacity=".8"><path d="M0 224L354 130M33 224L360 138M143 224L360 165M180 224L360 176M0 140L328 224M0 149L292 224"/><path d="M0 195L360 111" strokeWidth="4"/></g>
<ellipse cx="187" cy="176" rx="143" ry="30" fill="url(#nt-van-shadow)"/>
<path d="M22 107C52 29 104 31 178 47S255 57 281 29" fill="none" stroke="currentColor" opacity=".65" strokeWidth="1.7" strokeDasharray="4 6"/>
<g transform="translate(280 38) rotate(12)"><path d="M0 31C-5 24-21 7-21-5A21 21 0 1 1 21-5C21 7 6 24 0 31Z" fill="currentColor"/><path d="M0 31C-5 24-21 7-21-5A21 21 0 1 1 21-5C21 7 6 24 0 31Z" fill="url(#nt-van-cargo)"/><circle cy="-5" r="8" fill="white"/></g>
<g transform="translate(0 1)">
<path d="M70 150L265 128V149L158 182L70 162Z" fill="#4d5866"/>
<use href="#nt-van-wheel" x="86" y="156"/><use href="#nt-van-wheel" x="254" y="148"/>
<path d="M119 70L222 49Q228 48 235 51L292 69L185 95Z" fill="currentColor"/><path d="M119 70L222 49Q228 48 235 51L292 69L185 95Z" fill="white" opacity=".5"/>
<path d="M119 70L185 93V164L119 141Z" fill="currentColor"/><path d="M119 70L185 93V164L119 141Z" fill="#401e17" opacity=".12"/>
<path id="nt-van-panel" d="M185 93L292 69V141L185 169Z" fill="currentColor"/><use href="#nt-van-panel" fill="url(#nt-van-cargo)"/><path d="M185 93L292 69V141L185 169Z" fill="url(#nt-van-cargo)"/>
<path d="M185 162L292 134" stroke="#fff" strokeWidth="3" opacity=".55"/>
<g transform="translate(238 116) skewY(-14)" stroke="white" strokeWidth="2" fill="none" strokeLinejoin="round"><path d="M-14-9L0-16L14-9V8L0 16L-14 8ZM-14-9L0-1L14-9M0-1V16M-7-12L7-5V1"/><path d="M-32-3H-20M-27 4H-20"/></g>
<path d="M65 128L82 98Q85 92 94 90L123 84L170 99Q176 101 176 106V163L137 178L61 157V138Q61 133 65 128Z" fill="url(#nt-van-cab)"/>
<path d="M62 134L132 150V176L64 162Q60 161 60 156Z" fill="#fff"/><path d="M68 127L85 100Q87 98 92 99L137 110L122 139Z" fill="url(#nt-van-glass)"/>
<path d="M130 138L144 110L165 105V131Z" fill="url(#nt-van-glass)"/><path d="M158 138L165 136" stroke="#657384" strokeWidth="3" strokeLinecap="round"/>
<path d="M63 147L79 150M109 157L124 160" stroke="#ffba58" strokeWidth="5"/><path d="M84 153L103 157" stroke="#556275" strokeWidth="7"/>
<path d="M61 159L130 174L142 170" fill="none" stroke="#8995a2" strokeWidth="6" strokeLinejoin="round"/>
<use href="#nt-van-wheel" x="158" y="171"/><use href="#nt-van-wheel" x="261" y="145"/>
</g></svg>
  );
}
