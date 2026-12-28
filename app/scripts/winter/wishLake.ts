// Paint the shore once per size. The moving stars and the constellation live above it.
export function paintLake(canvas: HTMLCanvasElement) {
  const context = canvas.getContext('2d')
  if (!context || !canvas.clientWidth || !canvas.clientHeight) return
  const ctx = context
  const ratio = Math.min(2, window.devicePixelRatio || 1, 1800 / canvas.clientWidth)
  canvas.width = Math.round(canvas.clientWidth * ratio)
  canvas.height = Math.round(canvas.clientHeight * ratio)
  // 600 drawing units high. Keep the peaks and firs at the edges on every screen.
  const scale = canvas.height / 600
  const w = canvas.width / scale, mid = w / 2, shore = 426
  ctx.scale(scale, scale)
  let seed = 2027
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  function glow(x: number, y: number, size: number, color: string) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, size)
    g.addColorStop(0, color)
    g.addColorStop(1, color.slice(0,7) + '00')
    ctx.fillStyle = g
    ctx.fillRect(x-size,y-size,size*2,size*2)
  }
  const sky = ctx.createLinearGradient(0,0,0,shore)
  sky.addColorStop(0,'#100e29')
  sky.addColorStop(.38,'#251d52')
  sky.addColorStop(.71,'#614183')
  sky.addColorStop(.9,'#d67592')
  sky.addColorStop(1,'#ffd9a1')
  ctx.fillStyle = sky
  ctx.fillRect(0,0,w,600)
  glow(mid,439,180,'#ffc784cb')

  // A diagonal milky way with knots of violet haze and fine star dust.
  for (let i=0; i<270; i++) {
    const x = random() * w
    const y = 282 - (x-mid)*.68 + (random()+random()-1)*125
    glow(x,y,18+random()*84, ['#da80ff12','#9cbfff19','#ffafa610','#28184625'][i%4])
  }
  for (let i=0; i<2300; i++) {
    const x = random()*w
    const y = i%2 ? random()*394 : 282-(x-mid)*.68+(random()+random()-1)*116
    const r = .28 + Math.pow(random(), 9) * 1.38
    if (r > 1.4 && y>110) glow(x,y,8,'#ffc29277')
    ctx.fillStyle = i%3 ? '#fff1db' : '#cddfff'
    ctx.globalAlpha = (y<110 ? .4 : 1)*(.22+random()*.72) * Math.max(0,Math.min(1,(395-y)/75))
    ctx.beginPath()
    ctx.arc(x,y,r*.72,0,Math.PI*2)
    ctx.fill()
    if (i%83 === 0 && y > 114) {
      ctx.fillRect(x-.48,y-4,.96,8)
      ctx.fillRect(x-2.8,y-.48,5.6,.96)
    }
  }
  ctx.globalAlpha = 1

  // Broken ridgelines with snow catching the light on the lake side.
  for (const [layer, color] of ['#97618c','#603f71','#362859'].entries()) {
    let noise = 0
    const hills: number[] = []
    for (let x=0; x<w; x++) {
      const t = x/w
      const peak = Math.abs(t-.52)*2
      noise = noise*.92 + (random()-.5)*3
      const y = 401 + layer*11 - peak*(91-layer*19) + noise +
        (9*Math.sin(29*t+layer*2)+11*Math.cos(17*t-layer*4)+6*Math.sin(62*t))*(.4+peak)
      hills.push(y)
    }
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.moveTo(0,shore)
    hills.forEach((y,x) => ctx.lineTo(x,y))
    ctx.lineTo(w,shore)
    ctx.fill()
    ctx.fillStyle = ['#ffc9ca8a','#df94c291','#a074ae6b'][layer]
    for (let x=7; x<w-7; x++) {
      const dir = x<mid ? 1 : -1
      const slope = hills[x+dir*6] - hills[x-dir*6]
      const h = Math.max(0,slope*.9+random()*3)
      ctx.beginPath()
      ctx.moveTo(x,hills[x])
      ctx.lineTo(x+2,hills[x+2])
      ctx.lineTo(x-dir*h*.6,hills[x]+h*1.7)
      ctx.fill()
    }
  }

  for (let x=0; x<w; x+=1.4) {
    const y = Math.min(shore,422-Math.abs(x/mid-1)*38+Math.sin(x*.038)*4-random()*9)
    ctx.fillStyle = '#211836'
    ctx.beginPath()
    ctx.moveTo(x,y)
    ctx.lineTo(x-3,shore)
    ctx.lineTo(x+3,shore)
    ctx.fill()
  }
  for (let i=0; i<54; i++) {
    const x = mid + (random()-.5)*w*.67
    if (Math.abs(x-mid)<w*.1) continue
    const y = 409+random()*15
    glow(x,y,6,'#ff923994')
    ctx.fillStyle = '#ffdb91'
    ctx.fillRect(x,y,1+random()*2,1.8)
  }
  glow(mid,shore,50,'#ffd390db')
  // Reflected strips of the actual sky, offset slightly by ripples.
  for (let y=shore; y<600; y++) {
    const d = y-shore
    ctx.drawImage(canvas,0,Math.floor((shore-2-d*.93)*scale),canvas.width,2,
      (random()-.5)*(7+d*.24),y,w,1.4)
  }
  const lake = ctx.createLinearGradient(0,shore,0,600)
  lake.addColorStop(0,'#52265533')
  lake.addColorStop(.55,'#321a48a6')
  lake.addColorStop(1,'#1c102fff')
  ctx.fillStyle = lake
  ctx.fillRect(0,shore,w,600-shore)
  for (let i=0; i<880; i++) {
    const d = random()*149
    const warm = i<380
    const x = mid + (random()+random()-1)*(warm ? 22+d*.53 : w*.7)
    ctx.fillStyle = warm ? '#ffde9e' : '#fcb4d3'
    ctx.globalAlpha = (1-d/150)*random()*(warm ? .95 : .56)
    ctx.fillRect(x,shore+d,1+random()*(3+d*.14),.6+random()*1.25)
  }
  ctx.globalAlpha = 1

  // Snow-covered branches, with the larger trees framing the foreground.
  function fir(x: number, foot: number, height: number, near: boolean) {
    ctx.save()
    ctx.translate(x,foot)
    ctx.scale(height/100,height/100)
    ctx.fillStyle = near ? '#130d28' : '#241739'
    ctx.beginPath()
    ctx.moveTo(0,-102)
    ctx.lineTo(1.7,0)
    ctx.lineTo(-1.7,0)
    ctx.fill()
    for (let j=0; j<18; j++) {
      for (const side of [-1,1]) {
        const y = -100+j*4.9
        const reach = (2+j*1.1)*(.64+random()*.54)*side
        const bend = 4+random()*6
        ctx.beginPath()
        ctx.moveTo(0,y)
        ctx.quadraticCurveTo(reach*.38,y+bend*.8,reach,y+bend)
        for (let i=10;i>=0;i--) ctx.lineTo(reach*i/10,y+bend+random()*4+(.4-i/10)*1.5)
        ctx.fillStyle = near ? '#130e28' : '#241936'
        ctx.fill()
        ctx.beginPath()
        ctx.moveTo(0,y)
        ctx.quadraticCurveTo(reach*.54,y+bend*.81,reach,y+bend)
        for (let i=8;i>=0;i--) {
          const t = i/8
          ctx.lineTo(t*reach,y+bend*t+random()*2.2+1.6)
        }
        ctx.fillStyle = side*(mid-x)>0 ? '#a486b9a6' : '#60578a9e'
        ctx.fill()
      }
    }
    ctx.restore()
  }
  for (const side of [-1,1]) {
    for(let i=0;i<36;i++) {
      const t = .42+random()*.58
      fir(mid+side*t*mid,440+t*26,13+Math.pow(t,3)*random()*142,false)
    }
    for (let j=0;j<2;j++) {
      ctx.beginPath()
      const x = (t: number) => mid+side*w*t
      const y = 436+j*54
      const end = .23 + random()*.06
      ctx.moveTo(x(.52),y-6)
      ctx.bezierCurveTo(x(.42),y+9,x(.35),y+4,x(.32),y+17)
      ctx.bezierCurveTo(x(.29),y+22,x(end),y+22,x(end),y+27)
      ctx.bezierCurveTo(x(end),y+32,x(.4),y+31,x(.52),y+70)
      const snow = ctx.createLinearGradient(0,y,0,y+44)
      snow.addColorStop(0,j ? '#675681' : '#aa8bb2')
      snow.addColorStop(.68,j ? '#423965' : '#716494')
      snow.addColorStop(1,'#291d42')
      ctx.fillStyle = snow
      ctx.fill()
      ctx.strokeStyle = '#dbbddea6'
      ctx.stroke()
      for (let k=0;k<14;k++) {
        const t = end+.023+random()*.2
        fir(x(t),y+24,(t-end)*(120+random()*100),false)
      }
    }
    for (let i=0;i<14;i++) {
      const t=.6+random()*.4
      fir(mid+side*t*mid,555+random()*50,(t-.48)*(340+random()*384),true)
    }
  }
}
