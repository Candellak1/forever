import type { ReactNode } from 'react'
import { LOOP_PATH, MARK_HEART_PATH } from '../brand/Brand'
import './pictures.css'

// One drawing serves the picker, the chat history and the performance.
// Static SVG positions are the finished pose. Only the inner groups move.
const ink = '#673950', cream = '#fff6f9', plum = '#b95681', pink = '#f3c9db'
const berry = '#ef7196', honey = '#f6c95c', mint = '#69ad99', iris = '#b397d9'
const heart = 'M0 10C-4 7-13 1-13-5C-13-12-5-14 0-8C5-14 13-12 13-5C13 1 4 7 0 10Z'
const gleam = 'M0-12Q2-2 10 0Q2 2 0 12Q-2 2-10 0Q-2-2 0-12'
const line = { fill:'none', strokeLinecap:'round', strokeLinejoin:'round' } as const

function Part({ at, move, delay = 0, children }: { at?: string; move: string; delay?: number; children: ReactNode }) {
  return <g transform={at}><g className={'sign-' + move} style={delay ? { animationDelay: delay + 's' } : undefined}>{children}</g></g>
}
function Gem({ x, y, size = 1, delay = .7, tilt = 0, color = berry }: {
  x: number; y: number; size?: number; delay?: number; tilt?: number; color?: string
}) {
  return <Part at={`translate(${x} ${y}) rotate(${tilt}) scale(${size})`} move="pop" delay={delay}>
    <path d={heart} fill={plum} transform="translate(0 1.5)" />
    <path d={heart} fill={color} />
    <path d="M-9-5Q-9-8-6-8" {...line} stroke={cream} strokeWidth="2" />
  </Part>
}
function Lights({ points }: { points: number[][] }) {
  return <>{points.map(([x, y, size = 1], i) =>
    <Part key={i} at={`translate(${x} ${y}) scale(${size})`} move="shine" delay={.85 + .15*i}>
      <path d={gleam} fill={i === 1 ? '#ffa570' : honey} />
    </Part>)}</>
}
function Smile() {
  return <>
    <path d="M-20-4q4 7 9 0M11-4q4 7 9 0M-5 5q5 6 10 0" {...line} stroke={ink} strokeWidth="3.3" />
    <path d="M-25 4h5M20 4h5" {...line} stroke="#f68292" strokeWidth="7" />
  </>
}
function Cub({ coat = '#efb386', shade = '#cc805b' }: { coat?: string; shade?: string }) {
  return <>
    <path d="M-26-17a13 13 0 1 1 13-12h26a13 13 0 1 1 13 12" fill={coat} />
    <path d="M-31-28h1M30-28h1" stroke="#f49391" strokeWidth="13" strokeLinecap="round" />
    <ellipse cy="2" rx="39" ry="35" fill={shade}/>
    <ellipse cy="-1" rx="39" ry="34" fill={coat}/>
    <ellipse cy="12" rx="15" ry="13" fill="#fff1d9" />
    <path d="M-22-3q4 7 9 0M13-3q4 7 9 0M-7 14q4 4 7-1q3 5 7 1" {...line} stroke={ink} strokeWidth="3"/>
    <path d="M-5 7Q0 3 5 7Q0 17-5 7" fill={ink} />
    <path d="M-27 6h5M22 6h5" stroke="#f89190" strokeWidth="7" strokeLinecap="round" />
  </>
}
function Hug() {
  return <>
    {[false,true].map(right => <Part key={+right} at={right ? 'translate(200) scale(-1 1)' : undefined} move="hug">
      <path d="M29 163Q18 89 73 97Q101 99 104 172Q83 184 29 173" fill={right ? '#eba0b4' : '#dc966a'}/>
      <g transform="translate(62 91) rotate(12)"><Cub coat={right ? '#ffc4ce' : undefined} shade={right ? '#dc809b' : undefined}/></g>
      <ellipse cx="46" cy="170" rx="23" ry="12" fill={right ? '#ffc4ce' : '#efb386'}/>
    </Part>)}
    <Part move="wrap" at="translate(151 125)"><path d="M0 0Q-16 29-53 27" {...line} stroke="#ca758f" strokeWidth="27"/><path d="M0-3Q-16 25-53 23" {...line} stroke="#ffc4ce" strokeWidth="26"/></Part>
    <Part move="wrap" at="translate(46 124) scale(-1 1)" delay={.12}><path d="M0 0Q-20 27-66 16" {...line} stroke="#bc724f" strokeWidth="27"/><path d="M0-3Q-20 23-66 12" {...line} stroke="#f5bc8a" strokeWidth="26"/></Part>
    <Gem x={100} y={31} size={1.44}/><Lights points={[[33,36,.75],[163,33,.6]]}/>
  </>
}
function Kiss() {
  return <>
    <Part at="translate(97 113) rotate(-13)" move="kiss">
      <path d="M-78-7Q-41-12-24-34Q-12-42 0-30Q14-43 30-32Q50-13 78-7C47 6 51 39 0 42C-45 42-50 13-78-7" fill={plum} />
      <path d="M-78-7C-39-15-26-57 0-30C27-56 39-16 78-7Q30-4 0 0Q-40-7-78-7" fill="#f66c88"/>
      <path d="M-68-5Q-29 1 0 8Q28 0 68-5C51 6 39 34 0 35C-37 34-48 12-68-5" fill="#ff92aa"/>
      <path d="M-34-21Q-22-33-14-29M-29 15Q-22 21-10 22" {...line} stroke="#ffdada" strokeWidth="6"/>
    </Part>
    <Gem x={135} y={41} size={1.25} tilt={12} delay={.46}/><Gem x={166} y={61} size={.74} tilt={23} delay={.73} color="#ffafba"/>
    <Lights points={[[46,60],[156,141,.8],[179,117,.46]]}/>
  </>
}
function Heartbeat() {
  return <>
    <Part move="beat" at="translate(100 105)">
      <path d={heart} transform="scale(5.68)" fill="#d95f83"/>
      <path d={heart} transform="translate(0 -5) scale(5.68)" fill="#ff91aa"/>
      <path d={heart} transform="translate(0 -7) scale(4.35)" fill="#ffd1ca"/>
      <path d={heart} transform="translate(0 -8) scale(3.43)" fill={berry}/>
    </Part>
    <path className="sign-line" d="M18 96H65L78 80L92 120L107 63L122 109L133 96H182" stroke={cream} strokeWidth="6" {...line} pathLength="1"/>
    <Lights points={[[100,24,.7],[30,143,.8],[164,146]]}/>
  </>
}
function WithYou() {
  return <>
    {[false,true].map(right => <Part key={+right} at={right ? 'translate(140 144) scale(-1 1)' : 'translate(60 144)'} move="join">
      <path d="M-23 4Q3-23 8-46L25-81C30-91 40-89 40-78V-21Q40 7 13 17L-8 30Z" fill="#e69a75"/>
      <path d="M-24 0Q0-17 8-48L25-80Q29-86 34-82L19-34Q30-64 30-72Q38-83 39-70V-25Q40-4 21 5L-9 24Z" fill="#ffdbbb"/>
      <path d="M17-37L27-71Q31-82 38-76M7-28Q13-38 15-49" {...line} stroke="#da8e70" strokeWidth="3"/>
      <path d="M32-65L30-53" {...line} stroke="#fff1d9" strokeWidth="4"/>
      <g transform="translate(-16 12) rotate(-35)">
        <rect x="-24" y="-19" width="48" height="41" rx="10" fill={right ? iris : plum}/>
        <rect x="-24" y="-22" width="48" height="37" rx="10" fill={right ? '#cdb4ea' : '#ed94b2'}/>
        <path d="M12-17V10" {...line} stroke={cream} opacity=".7" strokeWidth="4"/>
        <path d={heart} fill={cream} transform="translate(-5 -3) scale(.67)"/>
      </g>
    </Part>)}
    <Gem x={100} y={33} size={1.9} delay={.65}/><Lights points={[[49,65,.82],[142,35],[152,74,.56]]}/>
  </>
}
function Tulip() {
  return <>
    <path d="M102 91Q97 130 102 176" {...line} stroke="#4b9486" strokeWidth="8"/>
    {[false,true].map(right => <Part key={+right} at={right ? 'translate(102 175) scale(-1 1)' : 'translate(102 175)'} move="leaf" delay={right ? .28 : .09}>
      <path d="M0 3C-40 5-64-23-66-61Q-19-60 0 3" fill={right ? mint : '#539580'}/>
      <path d="M0 3Q-53-15-66-61Q-23-58 0 3" fill={right ? '#a3d8ac' : '#84ccaa'}/>
    </Part>)}
    <Part at="translate(100 109)" move="grow">
      <path d="M-29-28Q-33-62 0-91Q32-69 29-24Z" fill={plum}/>
      <Part move="petal"><path d="M0 3Q-56-2-46-78Q4-64 20-9Z" fill="#fa849d"/></Part>
      <Part move="petal" at="scale(-1 1)"><path d="M-10 4Q-61-4-48-78Q4-58 17-7Z" fill="#ffb5b8"/></Part>
      <path d="M-12 3Q-48-6-46-48Q-9-38 22-1Q1 8-12 3" fill={berry}/>
      <path d="M-35-32Q-32-20-26-17" {...line} stroke="#ffe0ce" strokeWidth="5"/>
    </Part>
    <Gem x={149} y={28} size={.72} tilt={14}/><Lights points={[[36,76],[50,24,.62],[165,93,.83]]}/>
  </>
}
function Sun() {
  return <>
    <Part at="translate(100 100)" move="sun">
      {Array.from({ length: 12 }, (_, i) => <path key={i} d={i%2 ? 'M0-68V-77' : 'M0-69V-85'} transform={`rotate(${i*30})`} {...line} stroke={i%2 ? '#ffb873' : honey} strokeWidth="10"/>)}
    </Part>
    <Part at="translate(100 100)" move="pop" delay={.06}>
      <circle r="57" cy="4" fill="#efa354"/><circle r="57" fill="#ffcf62"/><circle r="49" cy="-4" fill="#ffde82"/>
      <path d="M-37-23Q-32-33-23-36" {...line} stroke="#fff1b7" strokeWidth="7"/>
      <g transform="translate(0 5) scale(1.46)"><Smile/></g>
    </Part>
    <Gem x={144} y={138} tilt={16} size={1.3}/>
  </>
}
function Envelope({ sealed = false }: { sealed?: boolean }) {
  return <>
    <Part move="bob" at={sealed ? 'translate(100 118) rotate(-8)' : 'translate(100 120)'}>
      <rect x="-73" y="-44" width="146" height="100" rx="13" fill={sealed ? '#926fb8' : plum}/>
      {!sealed && <>
        <path d="M-71-38L-9-90Q0-98 9-90L71-38L0 19Z" fill="#db759a"/>
        <Part move="letter">
          <rect x="-56" y="-78" width="112" height="97" rx="8" fill="#fff5df" stroke="#f6c7bc" strokeWidth="3"/>
          <path d="M-29-23H29M-18-11H18" stroke="#d99da6" strokeWidth="4" {...line}/>
          <Gem x={0} y={-49} size={1.6} delay={.66}/>
        </Part>
      </>}
      <path d="M-73-35L0 13L73-35V41Q73 51 62 51H-62Q-73 51-73 41Z" fill={sealed ? iris : '#ea8bad'}/>
      <path d="M-70 48L-8-2Q0-8 8-2L70 48Q67 51 61 51H-61Q-67 51-70 48" fill={sealed ? '#ceb3e9' : '#ffb2c4'}/>
      {sealed && <>
        <path d="M-72-38Q-71-44-62-44H62Q71-44 72-38L7 12Q0 18-7 12Z" fill="#ebd5fa"/>
        <Part at="translate(0 11)" move="pop" delay={.46}>
          <circle r="23" cy="3" fill={plum}/><circle r="23" fill={berry}/>
          <circle r="18" stroke={pink} strokeWidth="2" fill="none"/><path d={heart} fill={cream}/>
        </Part>
      </>}
    </Part>
    {sealed && <><Gem x={108} y={35} size={1.28} tilt={11}/><Gem x={75} y={53} tilt={-13} delay={.92} size={.74}/></>}
    <Lights points={[[28,47,.9],[163,36,.7],[179,59,.55]]}/>
  </>
}
function Wings({ violet = false }: { violet?: boolean }) {
  return <Part move="fly" delay={violet ? .05 : .31} at={violet ? 'translate(76 115) rotate(-13)' : 'translate(146 56) rotate(21) scale(.67)'}>
    {[false,true].map(right => <g key={+right} transform={right ? 'scale(-1 1)' : undefined}>
      <Part move="flutter" delay={violet ? .21 : .48}>
        <path d="M0 5C-39-22-58 17-38 34Q-12 48 0 5" fill={violet ? '#9366b6' : plum}/>
        <path d="M-3 10C-32 19-64-9-51-47Q-31-54-4-15Z" fill={violet ? iris : berry}/>
        <path d="M-9-2Q-41-8-43-36Q-25-30-9-2M-10 13Q-32 28-30 15Z" fill={violet ? '#e5cafe' : '#ffbdc3'}/>
        <circle cx="-31" cy="2" r="4" fill={cream}/><circle cx="-41" cy="-6" r="3" fill={cream}/>
      </Part>
    </g>)}
    <path d="M0-13Q-1-26-12-29M0-13Q1-26 12-29" {...line} stroke={ink} strokeWidth="3"/>
    <path d="M0-12V16" {...line} stroke={ink} strokeWidth="9"/>
    <path d={heart} fill={honey} transform="translate(0 1) scale(.61)"/>
  </Part>
}
function Butterflies() {
  return <>
    <path d="M22 172Q85 175 114 132C160 71 197 153 145 146" stroke={iris} strokeDasharray="2 8" strokeWidth="3.5" {...line}/>
    <Wings violet/><Wings/><Lights points={[[42,40,.8],[99,26,.6],[170,110,.75]]}/>
  </>
}
function Blanket() {
  return <>
    <rect x="34" y="46" width="132" height="130" rx="56" fill="#a88ac9"/>
    <rect x="39" y="36" width="122" height="105" rx="49" fill="#e1cef6"/>
    <g transform="translate(100 87) scale(1.13)"><Cub/></g>
    <Part move="tuck" at="translate(100 176)">
      <path d="M-69-62Q-71-84-50-76L66-31Q62 5 35 5H-36Q-69 2-69-30Z" fill={plum}/>
      <path d="M-69-61Q-71-84-50-76L66-31Q62 1 35 1H-36Q-69-2-69-34Z" fill="#db81a7"/>
      <path d="M-66-63L29-26" {...line} stroke={pink} strokeDasharray="6 8" strokeWidth="3"/>
      <path d="M-55-3Q-7-59 55-75Q71-80 71-62V-28Q70 4 35 4H-35Z" fill="#f3a5bd"/>
      <path d="M-55-4Q-4-60 61-69" {...line} stroke="#ffdada" strokeWidth="10"/>
      {[[-18,-14],[17,-28],[47,-45],[36,-11]].map(([x,y])=><path key={x} transform={`translate(${x} ${y}) scale(.54)`} d={heart} fill={cream}/>)}
    </Part>
    <path d="M141 11a21 21 0 1 0 26 26Q141 41 141 11" fill={honey}/>
    <Lights points={[[35,59,.75],[60,26,.65],[165,13,.44]]}/>
  </>
}
function Cheer() {
  return <>
    <path d="M45 167Q101 153 155 167" {...line} stroke={iris} strokeWidth="9"/>
    <Part move="bounce" at="translate(100 111)">
      <path d={heart} transform="scale(4.2)" fill={plum}/>
      <path d={heart} transform="translate(0 -5) scale(4.2)" fill="#f789a9"/>
      <g transform="translate(0 -4) scale(1.12)"><Smile/></g>
      {[false,true].map(right => <Part key={+right} move="cheer" at={right ? 'translate(40 0) scale(-1 1)' : 'translate(-40 0)'}>
        <path d="M0 0Q-26 10-28-29" stroke={plum} {...line} strokeWidth="10"/>
        <g transform="translate(-28 -40)">
          <path d="M0-28L7-14L22-20L17-6L30 1L15 8L20 21L5 16L-2 28L-9 14L-23 19L-17 5L-29-3L-14-10L-17-24L-5-17Z" fill={honey}/>
          <path d={gleam} fill={cream} transform="scale(1.3)"/>
        </g>
      </Part>)}
    </Part>
    <Lights points={[[70,32,.74],[103,44,.95],[132,23,.68]]}/>
  </>
}
function Proud() {
  return <>
    <Part move="medal" at="translate(100 22)">
      <path d="M-55 0H-19L18 76H-18Z" fill={plum}/><path d="M55 0H19L-18 76H18Z" fill={berry}/>
      <path d="M-41 0L-10 62M41 0L10 62" stroke={pink} strokeWidth="7"/>
      <circle cy="98" r="57" fill="#e39439"/><circle cy="93" r="57" fill={honey}/>
      <circle cy="93" r="47" fill="#ffdf90" stroke="#fff1b6" strokeWidth="4"/>
      <path d="M-37 84A39 39 0 0 1-13 57" {...line} stroke={cream} strokeWidth="5"/>
      <Gem x={0} y={97} size={2.25} delay={.64}/>
    </Part>
    <Lights points={[[34,82],[168,128,.94],[164,64,.75],[39,153,.65]]}/>
  </>
}
function Forever() {
  return <>
    <g transform="translate(20 49)">
      <path className="sign-line" d={LOOP_PATH} fill="none" stroke={plum} strokeWidth="14" strokeLinecap="round" pathLength="1"/>
      <path className="sign-line" d={LOOP_PATH} fill="none" stroke="#f090b3" strokeWidth="8" strokeLinecap="round" pathLength="1" transform="translate(0 -2)"/>
      <Part move="pop" at="translate(80 48)" delay={.91}>
        <path d={MARK_HEART_PATH} transform="translate(-80 -48)" fill="#ef658e" stroke={cream} strokeWidth="3"/>
        <path d="M-11-6Q-10-12-6-12" {...line} stroke={cream} strokeWidth="3"/>
      </Part>
    </g>
    <Gem x={66} y={48} tilt={-16} size={.83} delay={1.12}/><Gem x={143} y={153} tilt={15} size={.67} delay={1.25}/>
    <Lights points={[[22,61,.64],[127,47],[71,159,.83]]}/>
  </>
}
function Flame() {
  return <>
    <circle cx="100" cy="103" r="75" fill={honey} opacity=".2"/>
    <Part at="translate(100 170)" move="flame">
      <path d="M0 4C-72 4-77-61-41-98Q-41-73-24-68C-34-103 6-110-7-156Q43-134 40-77Q53-79 54-96C82-47 54 4 0 4" fill="#f48266"/>
      <path d="M0 2Q-53-3-39-59Q-27-43-17-45Q-24-68 9-101Q8-75 31-63Q66-5 0 2" fill="#ffbd56"/>
      <Gem x={0} y={-32} size={1.82} color="#fff4b7"/>
    </Part>
    <Lights points={[[39,61,.68],[155,48,.85],[124,17,.51]]}/>
  </>
}

// Keep the three original illustrations. Their motion uses the same lightweight
// timeline as the rest of the set, with no spring instances in the grid.
function Rainbow() {
  return <>
    {['#D98BAC', '#FFAE8D', honey, '#93CFBA', '#CDB4EA'].map((color, i) => {
      const r = 76 - i * 10
      return <path key={color} d={`M${100-r} 133a${r} ${r} 0 0 1 ${r*2} 0`} fill="none" stroke={color} strokeWidth="11"
        className="sign-line" pathLength="1" style={{animationDelay:.28+i*.06+'s'}}/>
    })}
    {[42,158].map((x,i) => <Part key={x} at={`translate(${x} 142) scale(${i ? -1 : 1} 1)`} move="cloud">
      <path d="M-19 20a18 18 0 0 1-3-36a23 23 0 0 1 44 0a18 18 0 0 1-3 36Z" fill={i ? pink : '#fbe4ef'} />
      <path d="M-15-3q4 6 8 0M7-3q4 6 8 0M-5 5q5 6 10 0" {...line} stroke={ink} strokeWidth="3" />
      <path d="M-21 5h4M17 5h4" stroke="#D98BAC" strokeWidth="6" strokeLinecap="round" />
    </Part>)}
    <Gem x={100} y={134} size={1.35} delay={1.05}/>
    <Lights points={[[45,50],[125,29],[163,61]]}/>
  </>
}
function Thinking() {
  return <>
    <Part move="pop" at="translate(48 164)"><circle r="6" fill={iris}/></Part>
    <Part move="pop" delay={.15} at="translate(66 146)"><circle r="10" fill={pink}/></Part>
    <Part move="thought" at="translate(100 80)" delay={.24}>
      <g transform="translate(-100 -80)">
        <path d="M50 119C9 117 6 65 43 58C41 30 74 13 96 30C118 7 158 24 155 55C197 62 192 122 149 120Q130 144 99 129Q66 145 50 119Z" fill="#cdb4ea"/>
        <path d="M47 111C13 103 11 64 46 58C47 31 73 18 96 35C119 11 152 28 152 56C194 66 181 117 146 111Q129 135 100 120Q68 138 47 111Z" fill={cream}/>
        <path d="M37 82Q38 72 49 70" {...line} stroke={pink} strokeWidth="6"/>
      </g>
      <Part move="beat" delay={.68}><Gem x={0} y={2} size={2.36} delay={.6} color="#ba5f8a"/></Part>
    </Part>
  </>
}
function Cottage() {
  return <>
    <Part move="rise">
      <rect x="131" y="46" width="21" height="46" rx="4" fill={plum}/>
      <path d="M39 98L100 47L161 98V164Q161 174 151 174H49Q39 174 39 164Z" fill={pink}/>
      <path d="M39 111L100 61L161 111V97L100 46L39 97Z" fill="#ebadca"/>
      <path d="M24 103L100 40L176 103" stroke={plum} {...line} strokeWidth="17"/>
      <path d="M24 99L100 36L176 99" stroke="#D98BAC" {...line} strokeWidth="11"/>
      <path d="M58 174V128a18 18 0 0 1 36 0V174Z" fill={plum}/>
      <circle cx="85" cy="147" r="3" fill={honey}/>
      <rect x="107" y="109" width="38" height="39" rx="6" fill={ink}/>
      <Part move="light" delay={.5}>
        <circle cx="126" cy="129" r="35" fill="#FFE08C" opacity=".36"/>
        <rect x="107" y="109" width="38" height="39" rx="6" fill="#FFDA7C"/>
      </Part>
      <path d="M126 109V148M107 128H145M105 149H147" stroke={cream} strokeWidth="5" strokeLinecap="round"/>
      <path d={heart} transform="translate(100 85)" fill={plum}/>
      <path d="M20 175a12 12 0 0 1 0-24a17 17 0 0 1 33 8q9 2 6 16ZM143 175a15 15 0 0 1 27-12q17-7 19 12Z" fill="#84B6A1"/>
    </Part>
    <Part at="translate(142 29) rotate(-10) scale(.64)" move="smoke" delay={.9}><path d={heart} fill="#ebadca"/></Part>
    <Part at="translate(164 15) rotate(12) scale(.91)" move="smoke" delay={1.22}><path d={heart} fill="#d98bac"/></Part>
  </>
}

const pictures = {
  hug: <Hug/>, kiss: <Kiss/>, heartbeat: <Heartbeat/>, withyou: <WithYou/>,
  tulip: <Tulip/>, sun: <Sun/>, letter: <Envelope/>, butterflies: <Butterflies/>,
  blanket: <Blanket/>, cheer: <Cheer/>, proud: <Proud/>, forever: <Forever/>,
  rainbow: <Rainbow/>, thinking: <Thinking/>, cottage: <Cottage/>,
  flame: <Flame/>, openwhen: <Envelope sealed/>,
}

export function Pictures({ id, play }: { id: keyof typeof pictures; play: boolean }) {
  return <svg viewBox="0 0 200 200" className="love-scene" data-play={play} aria-hidden="true">
    <ellipse cx="100" cy="182" rx="62" ry="7" fill="#ba5f8a" opacity=".14"/>
    {Object.hasOwn(pictures, id) ? pictures[id] : pictures.hug}
  </svg>
}
