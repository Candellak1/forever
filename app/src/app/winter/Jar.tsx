// The lowest rolls stay in place as the stack empties. The fourth value selects the paper.
const stack = [
  [175,284,7,0], [112,265,24,1], [242,263,-27,0], [182,241,-16,2],
  [111,218,-62,0], [247,211,57,1], [179,199,24,0], [120,165,27,2],
  [228,159,-21,0], [175,145,-31,1], [142,119,9,0], [234,116,24,2],
]
const glass = 'M97 45V67C97 84 59 84 57 131Q53 201 59 274C61 300 69 307 91 312Q180 329 269 312C292 307 300 297 301 274Q307 201 303 131C301 84 263 84 263 67V45Z'
const heart = 'M0 21C-6 15 -26 2 -20 -10Q-13 -23 0 -11Q13 -23 20 -10C26 2 6 15 0 21Z'

function Definitions() {
  return <defs>
    <clipPath id="jar-wall"><path d={glass} /></clipPath>
    <linearGradient id="jar-tint">
      <stop stopColor="#fff0d3" stopOpacity=".76" /><stop offset=".04" stopColor="#eda984" stopOpacity=".3" />
      <stop offset=".1" stopColor="#ffe9d0" stopOpacity=".43" /><stop offset=".22" stopColor="#84445e" stopOpacity=".14" />
      <stop offset=".65" stopColor="#f9aa82" stopOpacity=".12" /><stop offset=".87" stopColor="#ffdeaa" stopOpacity=".4" />
      <stop offset=".96" stopColor="#89445e" stopOpacity=".23" /><stop offset="1" stopColor="#ffefdc" stopOpacity=".8" />
    </linearGradient>
    <linearGradient id="jar-edge" x2="0" y2="1">
      <stop stopColor="#fff9d8" /><stop offset=".17" stopColor="#ffb675" />
      <stop offset=".38" stopColor="#fff2df" /><stop offset=".69" stopColor="#e9b5b3" />
      <stop offset=".92" stopColor="#ffd994" /><stop offset="1" stopColor="#fff6ec" />
    </linearGradient>
    <linearGradient id="jar-gold" x2=".8" y2=".6">
      <stop stopColor="#ffb149" /><stop offset=".28" stopColor="#fffdda" />
      <stop offset=".51" stopColor="#ffba52" /><stop offset=".78" stopColor="#a94926" /><stop offset="1" stopColor="#ffe095" />
    </linearGradient>
    <linearGradient id="jar-satin" x2=".18" y2="1">
      <stop stopColor="#7b1839" /><stop offset=".23" stopColor="#ff7270" /><stop offset=".39" stopColor="#cf2e4a" />
      <stop offset=".79" stopColor="#8e0f32" /><stop offset="1" stopColor="#480e2b" />
    </linearGradient>
    {[['#fff6d8','#ffdb9e','#b36645'],['#ffccbc','#fa9386','#963249'],['#fff0ea','#ffc6aa','#c26c61']].map(([light,mid,shadow],i) =>
      <linearGradient id={'jar-sheet-' + i} key={i} x2="0" y2="1">
        <stop stopColor={mid} /><stop offset=".26" stopColor={light} /><stop offset=".68" stopColor={mid} /><stop offset="1" stopColor={shadow} />
      </linearGradient>)}
    <radialGradient id="jar-halo">
      <stop stopColor="#fff6a9" /><stop offset=".19" stopColor="#ffcb52" stopOpacity=".85" />
      <stop offset=".57" stopColor="#ff923e" stopOpacity=".32" /><stop offset="1" stopColor="#ff8739" stopOpacity="0" />
    </radialGradient>
    <g id="jar-bulb">
      <circle r="23" fill="url(#jar-halo)" /><circle r="4.3" fill="#ffffdd" /><circle r="2.8" fill="white" />
    </g>
    <path id="jar-star" d="M0 -12Q1 -1 8 0Q1 1 0 12Q-1 1 -8 0Q-1 -1 0 -12" fill="#fff5c3" />
  </defs>
}

function Scroll({ roll }: { roll: number[] }) {
  const [x,y,angle,paper] = roll
  return <g transform={`translate(${x} ${y}) rotate(${angle}) scale(${angle > 0 ? 1 : -1} 1)`}>
    <rect x="-52" y="-13" width="106" height="38" rx="14" fill="#431329" opacity=".35" />
    <path d="M-46 -17C-59 -16 -58 17 -46 17H46V-17Z" fill={`url(#jar-sheet-${paper})`} stroke="#9e553e" />
    <path d="M-54 -7Q-52 -16 -46 -16H44M-53 -4H37" stroke="#fff9d7" opacity=".66" fill="none" />
    <ellipse cx="46" rx="9" ry="17" fill="#fff0cd" stroke="#a4573f" />
    <ellipse cx="46" rx="6.6" ry="13.8" fill="#9d483c" />
    <path d="M48 13C37 10 41 -17 48 -10C55 -4 48 15 45 6Q43 1 47 -3" stroke="#ffca91" strokeWidth="2" fill="none" />
    <path d="M-6 -17Q-14 -4 -6 17H4Q-4 0 4 -17Z" fill="url(#jar-satin)" />
    <path d="M-5 -17Q-11 0 -5 17M3 -17Q-3 0 3 17" stroke="#ffca74" strokeWidth="1.3" fill="none" />
    <path d="M-6 -2C-28 -19 -23 0 -6 -2C13 -23 13 -2 -6 -2L-18 10M-6 -2L6 8" stroke="#ffe0a2" strokeWidth="2" fill="none" />
  </g>
}

function Garland() {
  return <>
    <path d="M94 51Q176 66 266 51V68Q180 84 94 68Z" fill="url(#jar-satin)" stroke="#ffaf81" />
    <path d="M95 53Q200 102 265 56M96 62Q160 92 266 45M202 74Q194 91 186 112" fill="none" stroke="url(#jar-gold)" strokeWidth="2.3" />
    {[[96,55],[117,66],[144,74],[174,79],[205,79],[236,72],[262,59],[218,64],[161,67]].map(([x,y],i) =>
      <g key={i} transform={`translate(${x} ${y})`}><use href="#jar-bulb" className="ny-twinkle" style={{animationDelay:-i*.71+'s'}} /></g>)}
    <g className="ny-pendant">
      <circle cx="186" cy="111" r="5" fill="none" stroke="#fff0a5" strokeWidth="2" />
      <g transform="translate(185 125) rotate(9)">
        <path d={heart} fill="url(#jar-satin)" stroke="url(#jar-gold)" strokeWidth="4.5" />
        <path d={heart} transform="scale(.81)" fill="none" stroke="#ffbf70" />
        <path d="M-13 -5Q-11 -11 -6 -8" fill="none" stroke="#fff3c0" strokeWidth="2.5" strokeLinecap="round" />
      </g>
    </g>
    <g transform="translate(111 63) rotate(-12)" fill="url(#jar-satin)" stroke="#ffaf7a" strokeWidth="1.2">
      <path d="M-3 -5C-52 2 -36 66 -73 74L-53 77L-49 90C-15 69 -32 23 5 7Z" />
      <path d="M7 -7C38 13 9 44 31 69L18 64L12 78C-10 51 24 31 -6 5Z" />
      <path d="M0 0C-34 -40 -60 -40 -55 -8S-32 19 0 6C42 37 61 24 56 -6S26 -18 0 0Z" />
      <path d="M-7 4Q-59 28 -52 -6Q-47 -14 -7 4M8 5Q53 38 55 9Q56 -4 8 5" fill="#67102a" />
      <path d="M-13 -9Q0 -13 10 -6L8 10Q-2 14 -11 9Z" />
    </g>
  </>
}

export function Jar({ remaining }: { remaining: number }) {
  return <svg viewBox="0 0 360 340" aria-hidden="true" className="ny-bottle">
    <Definitions />
    <path d={glass} fill="url(#jar-tint)" stroke="url(#jar-edge)" strokeWidth="3" />
    <ellipse cx="180" cy="289" rx="117" ry="26" fill="#673149" stroke="#ffe9a7" strokeWidth="2" opacity=".65" />
    <ellipse cx="180" cy="272" rx="131" ry="69" fill="url(#jar-halo)" opacity=".74" />
    <g clipPath="url(#jar-wall)">
      {stack.slice(0,remaining).map((roll,i) => <Scroll key={i} roll={roll} />)}
      {remaining > stack.length && <g transform="translate(324 55) scale(-.8 .8)">
        {stack.slice(0,remaining - stack.length).map((roll,i) => <Scroll key={i} roll={roll} />)}
      </g>}
      <path d={glass} fill="url(#jar-tint)" opacity=".6" />
      <g fill="#fff9e9">
        <path opacity=".58" d="M68 193Q61 118 82 109L98 99Q78 141 77 192ZM71 204L78 205L79 223L71 222Z" />
        <path opacity=".33" d="M279 103Q301 117 289 249Q291 135 268 96ZM84 142L91 126L87 194Z" />
        <path opacity=".47" d="M66 242Q56 302 105 301Q72 296 66 242M291 245Q293 296 269 298Q286 283 291 245" />
      </g>
      <path d="M67 298C101 321 262 322 293 295M79 94Q180 126 281 95" stroke="#fff8d8" opacity=".52" strokeWidth="2" fill="none" />
      {[[83,244],[151,224],[242,278],[276,180],[116,294],[251,117],[193,295]].map(([x,y],i) =>
        <g key={i} transform={`translate(${x} ${y}) scale(.7)`}><use href="#jar-bulb" /></g>)}
    </g>
    <path d="M90 33Q180 12 270 33V50Q180 69 90 50Z" fill="url(#jar-tint)" stroke="url(#jar-edge)" strokeWidth="2" />
    <ellipse cx="180" cy="33" rx="90" ry="12" fill="#512936" stroke="#ffebc1" strokeWidth="3" />
    <ellipse cx="180" cy="34" rx="82" ry="8" fill="url(#jar-halo)" stroke="#ffcc9e" />
    <path d="M103 35Q125 43 171 43M230 48L260 44" stroke="#fff" strokeWidth="3" fill="none" strokeLinecap="round" />
    {!remaining && <g className="ny-jar-finale" transform="translate(180 216)">
      <ellipse rx="101" ry="97" fill="url(#jar-halo)" opacity=".55" />
      <path d={heart} transform="scale(2.65)" fill="none" stroke="#ffaf43" strokeWidth="3" opacity=".45" />
      <path d={heart} transform="scale(2.65)" fill="none" stroke="#fffacc" strokeWidth=".95" pathLength="1" />
      {[[0,55],[-30,28],[-54,-5],[-42,-37],[0,-29],[39,-39],[55,-6],[29,29]].map(([x,y],i) =>
        <g key={i} transform={`translate(${x} ${y})`}><use href="#jar-bulb" /><use href="#jar-star" /></g>)}
    </g>}
    <Garland />
    {[[45,185,1],[308,101,.72],[322,222,1.3],[57,282,.6],[290,54,1.15],[154,18,.66],[114,169,.7],[216,247,.8]].map(([x,y,k],i) =>
      <g key={i} transform={`translate(${x} ${y}) scale(${k})`}>
        <use href="#jar-star" className="ny-twinkle" style={{animationDelay:-i*.4+'s'}} />
      </g>)}
  </svg>
}
