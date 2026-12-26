/** 登录页的交易网络插画。几何图层随后台主题色变化。 */
export default function LoginIllustration() {
  return (
    <svg className="nt-access-art" viewBox="0 0 800 505" fill="none" aria-hidden="true">
      <defs>
        <pattern id="nt-grid" width="96" height="50" patternUnits="userSpaceOnUse" x="16" y="12">
          <path d="M0 25 48 0 96 25 48 50Z" stroke="currentColor" strokeWidth=".7" opacity=".15" />
        </pattern>
        <radialGradient id="nt-fade">
          <stop offset=".37" stopColor="white" />
          <stop offset="1" stopColor="white" stopOpacity="0" />
        </radialGradient>
        <mask id="nt-grid-mask"><ellipse cx="400" cy="263" rx="506" ry="268" fill="url(#nt-fade)" /></mask>
        <linearGradient id="nt-top" x1="0" y1="0" x2=".85" y2="1">
          <stop stopColor="#80e5ff" /><stop offset=".38" stopColor="currentColor" />
          <stop offset="1" stopColor="#1729be" />
        </linearGradient>
        <linearGradient id="nt-sheen" x2=".75" y2="1">
          <stop stopColor="white" stopOpacity=".7"/><stop offset=".56" stopColor="white" stopOpacity=".04"/>
          <stop offset="1" stopColor="#79dfff" stopOpacity=".4"/>
        </linearGradient>
        <linearGradient id="nt-edge">
          <stop stopColor="currentColor" /><stop offset=".12" stopColor="#1637b9" /><stop offset=".46" stopColor="#2141d9" />
          <stop offset=".5" stopColor="#5a9dff" /><stop offset=".56" stopColor="currentColor" /><stop offset="1" stopColor="#64ccff" />
        </linearGradient>
        <linearGradient id="nt-glass" x2=".35" y2="1">
          <stop stopColor="white" /><stop offset="1" stopColor="#c0dfff" stopOpacity=".86" />
        </linearGradient>
        <linearGradient id="nt-rim">
          <stop stopColor="#e6faff" /><stop offset=".2" stopColor="#93bfff" />
          <stop offset=".5" stopColor="white" /><stop offset=".8" stopColor="#92caff"/><stop offset="1" stopColor="white" />
        </linearGradient>
        <filter id="nt-shadow" x="-70%" y="-80%" width="240%" height="300%">
          <feGaussianBlur stdDeviation="15" />
        </filter>
        <path id="nt-plate" d="M-145-13-26-77Q0-91 26-77L145-13Q172 1 145 16L26 80Q0 94-26 80L-145 16Q-172 1-145-13Z"/>
        <path id="nt-side" d="M-158.5 1V23Q-158.5 31-145 38L-26 102Q0 116 26 102L145 38Q158.5 31 158.5 23V1Q158.5 9 145 16L26 80Q0 94-26 80L-145 16Q-158.5 9-158.5 1Z"/>
        <g id="nt-sheet">
          <use href="#nt-side" fill="url(#nt-rim)" stroke="white" strokeWidth="1.2" />
          <use href="#nt-plate" fill="url(#nt-glass)" stroke="white" strokeWidth="2"/>
          <use href="#nt-plate" transform="scale(.92)" stroke="white" strokeWidth="1.5" />
        </g>
        <g id="nt-tile">
          <use href="#nt-plate" transform="translate(0 54)" fill="currentColor" opacity=".26" filter="url(#nt-shadow)" />
          <use href="#nt-side" fill="url(#nt-rim)" stroke="white" strokeWidth="3" />
          <use href="#nt-plate" fill="white" stroke="white" strokeWidth="4" />
        </g>
        <g id="nt-pin">
          <ellipse rx="11" ry="6" fill="currentColor" fillOpacity=".15" />
          <ellipse rx="5" ry="3" fill="currentColor" stroke="white" strokeWidth="1.3" />
        </g>
      </defs>
      <g mask="url(#nt-grid-mask)">
        <path fill="url(#nt-grid)" d="M0 0H800V505H0Z"/>
        <g stroke="currentColor" strokeOpacity=".42" strokeWidth="1.5">
          <path d="M-40 109 148 207 249 154Q264 146 281 155L400 217 608 109 839 229" />
          <path d="M-35 363 130 277Q146 269 162 277L326 362Q342 370 358 362L442 318 613 407 817 301"/>
          <path d="M-50 186 121 275 291 186M147 437 392 309 601 200Q616 192 632 200L832 304" strokeDasharray="4 6" />
          <path d="M-7 420 203 310 400 207 643 334 830 237M44 111 211 25 400 123 575 32 790 144" />
        </g>
      </g>
      <use href="#nt-pin" x="148" y="207" /><use href="#nt-pin" x="248" y="154"/>
      <use href="#nt-pin" x="667" y="267" /><use href="#nt-pin" x="501" y="349"/>
      <use href="#nt-pin" x="309" y="352" /><use href="#nt-pin" x="580" y="124"/>
      <g transform="translate(400 259)">
        <use href="#nt-plate" transform="translate(0 68) scale(1.08)" fill="currentColor" opacity=".24" filter="url(#nt-shadow)" />
        <use href="#nt-sheet" transform="translate(0 33)" />
        <use href="#nt-plate" transform="translate(0 35) scale(.9)" fill="currentColor" opacity=".27" filter="url(#nt-shadow)" />
        <use href="#nt-sheet" transform="translate(0 -4)" />
        <use href="#nt-plate" transform="scale(.92)" fill="currentColor" opacity=".35" filter="url(#nt-shadow)" />
        <g className="nt-access-float">
          <g transform="translate(0 -60)">
            <use href="#nt-side" fill="url(#nt-edge)" stroke="#b2e6ff" />
            <use href="#nt-plate" fill="url(#nt-top)" stroke="#b9f4ff" strokeWidth="2" />
            <use href="#nt-plate" transform="scale(.97)" fill="url(#nt-sheen)" stroke="white" strokeOpacity=".45" />
            <path transform="matrix(1 .54 -1 .54 0 0)" d="M-44 42V-42H-20L22 6V-42H44V42H21L-22-7V42Z" fill="white" />
          </g>
        </g>
      </g>
      <g stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
        <g transform="translate(151 156)">
          <use href="#nt-tile" transform="scale(.42)" stroke="none" />
          <path d="m-19-6 19-10 19 10L0 5Zm0 0v16L0 20l19-10V-6M0 5v15M-9-11 10 0" />
        </g>
        <g transform="translate(625 133)">
          <use href="#nt-tile" transform="scale(.4)" stroke="none"/>
          <path d="M-16 2v10M-6-6V7M4-2v14M14-14V5" strokeWidth="6"/>
        </g>
        <g transform="translate(198 330)">
          <use href="#nt-tile" transform="scale(.46)" stroke="none"/>
          <path d="M-21-8Q-21-13-16-13H16Q21-13 21-8V11Q21 16 16 16H-16Q-21 16-21 11ZM-21-3H21M-13 7H-4"/>
        </g>
        <g transform="translate(611 319)">
          <use href="#nt-tile" transform="scale(.45)" stroke="none" />
          <path d="M-14-8H14L18 15Q0 20-18 15ZM-7-4V-10a7 7 0 0 1 14 0v6" />
        </g>
      </g>
    </svg>
  );
}
