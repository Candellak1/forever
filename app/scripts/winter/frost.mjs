// Bake the ice once, outside the viewer. Run with node scripts/winter/frost.mjs.
import sharp from 'sharp'
import { fileURLToPath } from 'node:url'

const width = 800, height = 1220
const tau = Math.PI * 2
let seed = 2027
const rand = () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296
const n = v => v.toFixed(1)
const svg = [`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
<defs>
<linearGradient id="glass" x2="0" y2="1">
 <stop stop-color="#6574a1"/><stop offset=".39" stop-color="#354972"/>
 <stop offset=".66" stop-color="#817ca0"/><stop offset="1" stop-color="#bad7e8"/>
</linearGradient>
<radialGradient id="mist"><stop stop-color="#a8e8ff" stop-opacity="0"/>
 <stop offset=".6" stop-color="#a8e8ff" stop-opacity=".04"/>
 <stop offset="1" stop-color="#def9ff" stop-opacity=".8"/></radialGradient>
${['#e3faff','#779ed7','#ffc09c','#fff6cb','#322952'].map((c,i) =>
  `<radialGradient id="light${i}"><stop stop-color="${c}"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`).join('')}
</defs><rect width="100%" height="100%" fill="url(#glass)"/>
<rect width="100%" height="100%" fill="url(#mist)"/>`]
function glow(x,y,r,i,a) {
  svg.push(`<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="url(#light${i})" opacity="${a}"/>`)
}
function path(d,stroke,w,a,fill='none') {
  svg.push(`<path d="${d}" stroke="${stroke}" stroke-width="${n(w)}" opacity="${a.toFixed(2)}" fill="${fill}"/>`)
}
// Warm lights diffused through the lower pane.
for (const [x,y] of [[400,735],[165,982],[650,982]]) {
  glow(x,y,224,4,.65)
  glow(x,y,162,2,.81)
  glow(x,y,78,3,.68)
}
for (let i=0;i<190;i++) {
  glow(rand()*width,rand()*height,45+rand()*185,i%2,.02+rand()*.1)
}
const white = '#f6ffff'
const pt = (x,y) => n(x)+' '+n(y)
const step = (x,y,a,l) => [x+Math.cos(a)*l,y+Math.sin(a)*l]
// Curving fern stems with tapered pairs of crystalline leaflets.
function fern(x,y,a,l,bend,level) {
  const count = level===2 ? 25 : 11
  let stem='M'+pt(x,y), veins=''
  for (let i=1;i<=count;i++) {
    const t=i/count
    a+=bend/count
    ;[x,y]=step(x,y,a,l/count)
    stem+='L'+pt(x,y)
    for (const side of [-1,1]) {
      const angle = a+side*(.35+.63*(1-t)+rand()*.15)
      const reach=l*(.11+.17*rand())*Math.pow(1-t,.56)
      if (level===2 && (i%2 || rand()<.4)) fern(x,y,angle,reach,-side*.54,1)
      const [u,v]=step(x,y,angle,reach)
      const [p,q]=step(x,y,angle+.105,reach*.43)
      veins+='M'+pt(x,y)+'L'+pt(p,q)+'L'+pt(u,v)+'Z'
    }
  }
  path(veins,white,.6,.24+.35*rand(),'#bfe4ff')
  path(stem,'#98c9f8',level===2?9:3,.18)
  path(stem,white,level===2?2.3:1.05,.78)
}
for(const mirror of [false,true]) {
  svg.push(mirror?'<g transform="translate(800 0) scale(-1 1)">':'<g>')
  for(let i=0;i<30;i++) fern(-6,180+rand()*1090,-1.34+rand()*2.2,45+rand()*138,rand()-.5,1)
  for(const [x,y,a,l,b] of [[-8,538,-1.45,409,1.96],[-8,655,-.91,278,.73],
    [-15,713,.5,269,-1.42],[110,1228,-1.97,463,1.48],[47,1230,-1.24,371,1.2],
    [279,1236,-1.8,221,.79],[380,0,2.1,279,-1.62],[95,158,.5,228,-.85]]) {
    fern(x,y,a+rand()*.21,l*(.8+rand()*.36),b,2)
  }
  svg.push('</g>')
}
function crystal(x,y,r,turn,opacity) {
  svg.push(`<g transform="translate(${x} ${y}) rotate(${turn}) scale(${r/100})" opacity="${opacity}">`)
  glow(0,0,132,0,.24)
  for(let i=0;i<6;i++) {
    svg.push(`<g transform="rotate(${i*60})" stroke-linejoin="round" stroke-linecap="round">`)
    path('M0 -12V-100 M-18 -89L0 -71L18 -89 M-25 -75L0 -50L25 -75 M-11 -98L0 -87L11 -98',white,2.1,.98)
    path('M0 -25L23 -40L17 -10Z M0 -54L4 -39L0 -27L-4 -39Z',white,1.8,.87,'#d7f0ff52')
    path('M0 -12L16 -28L10 -6Z M-16 -84V-95 M16 -84V-95 M-13 -65V-74 M13 -65V-74 M-8 -59H-17 M8 -59H17',white,1.4,.86)
    path('M0 -76L2 -63L0 -56L-2 -63Z M0 -111L2 -105L0 -101L-2 -105Z',white,1,.95,white)
    svg.push('</g>')
  }
  svg.push('</g>')
}
for(const [x,y,r] of [[182,376,43],[652,696,61],[294,1019,39],[553,209,46],[133,816,31],[637,1034,36],[329,274,18],[491,834,23]]) {
  crystal(x,y,r,rand()*60,.64)
}
glow(400,496,270,4,.33)
crystal(400,496,124,0,1)
glow(400,496,28,3,.7)
path('M400 504C377 488 396 483 400 493C404 483 423 488 400 504Z','#fff2c4',1,1,'#fff6d8')
for(let i=0;i<2300;i++) {
  const x = rand()*width, y = rand()*height, size=.45+rand()**5*2.7
  if(i%52===0) {
    glow(x,y,24,0,.42)
    path(`M${pt(x,y-11)}l1 10 7 1 -7 1 -1 10 -1 -10 -7 -1 7 -1Z`,white,.5,.9,white)
  }
  svg.push(`<circle cx="${n(x)}" cy="${n(y)}" r="${n(size)}" opacity="${n(rand()*.7)}" fill="#ffffff"/>`)
}
svg.push('</svg>')
const pixels = await sharp(Buffer.from(svg.join(''))).removeAlpha().raw().toBuffer()
for (let i=0;i<pixels.length;i+=3) {
  const grain=(rand()+rand()-1)*17
  for(let c=i;c<i+3;c++) pixels[c]=Math.max(0,Math.min(255,pixels[c]+grain))
}
await sharp(pixels,{raw:{width,height,channels:3}}).webp({quality:90})
  .toFile(fileURLToPath(new URL('../../src/app/winter/frost.webp',import.meta.url)))
