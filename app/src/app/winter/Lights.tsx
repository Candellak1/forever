import { useEffect, useRef } from 'react'
import { useReducedMotion } from 'motion/react'

// Bulbs in the original paintings, in image coordinates. Both canvases live
// inside the camera transform so light stays on the wires when the view travels.
const eaves = [
  [58,1098],[94,1083],[126,1069],[166,1056],[214,1028],[260,970],[300,912],[316,888],
  [360,820],[402,760],[433,725],[463,761],[492,796],[507,817],[550,882],[564,901],
  [594,941],[626,982],[653,1023],[665,1035],[710,1061],[753,1079],[786,1088],[806,1099],
  [332,1088],[360,1069],[387,1051],[437,1024],[511,1065],[545,1087],
]
const branches = [
  [438,362],[421,386],[478,384],[516,409],[527,445],[398,452],[375,461],[356,460],
  [488,498],[522,510],[554,512],[577,499],[623,568],[598,565],[467,617],[420,629],
  [389,627],[367,622],[319,592],[305,570],[287,567],[625,689],[660,693],[645,705],
  [613,721],[586,743],[582,806],[547,831],[518,839],[483,833],[426,824],[387,848],
  [353,859],[314,856],[278,839],[244,795],[225,796],[203,788],[272,788],[706,861],
  [724,894],[747,904],[741,969],[726,987],[694,1002],[641,988],[619,1028],[586,1061],
  [553,1083],[524,1094],[483,1103],[444,1104],[419,1098],[384,1082],[360,1054],[321,1051],
  [284,1021],[176,945],[155,943],[156,1092],[115,1116],[86,1135],[118,1151],[140,1204],
  [183,1246],[218,1267],[261,1289],[314,1297],[362,1289],[527,1292],[566,1307],[611,1316],
  [659,1312],[699,1293],[732,1266],[757,1226],[795,1222],[820,1209],[825,1130],[804,1130],
]
function ember() {
  const sprite = document.createElement('canvas')
  sprite.width = sprite.height = 128
  const paint = sprite.getContext('2d')!
  const halo = paint.createRadialGradient(64,64,0,64,64,64)
  halo.addColorStop(0, '#fff')
  halo.addColorStop(.065, '#fffada')
  halo.addColorStop(.11, '#ffd27ad9')
  halo.addColorStop(.24, '#ff9e3f80')
  halo.addColorStop(.5, '#ff781429')
  halo.addColorStop(1, '#ff680000')
  paint.fillStyle = halo
  paint.fillRect(0,0,128,128)
  return sprite
}

export function Lights({ tree = false, paused = false }: { tree?: boolean; paused?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const reduce = useReducedMotion()
  const origin = useRef(0)
  useEffect(() => {
    const canvas = ref.current!
    const ctx = canvas.getContext('2d')
    if (!ctx || reduce || paused) return
    // Soft glows need less resolution than the underlying artwork.
    const width = tree ? 899 : 874, height = tree ? 1750 : 1799
    ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0)
    const parent = canvas.parentElement!
    const sprite = ember()
    const bulbs = tree ? branches : eaves
    const lights = bulbs.map(([x,y],i) => ({
      x,y, phase: i * 2.4, speed: 1.65 + (i % 7) * .32,
      distance: tree ? Math.hypot(x - 452, y - 302) : Math.abs(x - 437) + Math.abs(y - 905) * .48,
    }))
    const glow = (x: number, y: number, r: number, alpha: number) => {
      ctx.globalAlpha = Math.min(1, alpha)
      ctx.drawImage(sprite,x-r,y-r,2*r,2*r)
    }
    const glint = (x: number, y: number, intensity: number) => {
      if (intensity < .06) return
      ctx.globalAlpha = intensity
      ctx.fillStyle = '#fff6c8'
      const l = intensity * 28
      ctx.beginPath()
      ctx.moveTo(x,y-l)
      for (const [dx,dy] of [[2,-2],[.7*l,0],[2,2],[0,l],[-2,2],[-.7*l,0],[-2,-2]]) ctx.lineTo(x+dx,y+dy)
      ctx.fill()
    }
    let frame = 0, last = 0, touch = -2000, tx = 0, ty = 0
    function respond(e: PointerEvent) {
      if (!e.isPrimary || e.button !== 0) return
      const rect = canvas.getBoundingClientRect()
      tx = (e.clientX - rect.left) * width / rect.width
      ty = (e.clientY - rect.top) * height / rect.height
      touch = performance.now()
    }
    if (tree) parent.addEventListener('pointerdown', respond)
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw)
      if (now - last < (now - touch < 850 ? 12 : 30)) return
      last = now
      if (!origin.current) origin.current = now
      const t = (now - origin.current) / 1000
      const age = Math.max(0, (now - touch) / 1000)
      ctx.clearRect(0,0,width,height)
      const wave = ((t + (tree ? 6.95 : 7.6)) % 8) * (tree ? 750 : 540)
      for (const {x,y,phase,speed,distance} of lights) {
        const pulse = .5 + .5 * Math.sin(speed*t + phase)
        const sweep = Math.max(0, 1 - Math.abs(wave - distance) / 175)
        const hit = age < .9 ? Math.max(0, 1 - Math.abs(Math.hypot(x-tx,y-ty) - age * 870) / 135) : 0
        const flare = Math.max(sweep, hit, Math.pow(pulse, 16) * .48)
        glow(x,y,25 + pulse*17 + flare*18,.1 + pulse * .55 + flare)
        glint(x,y,flare)
      }
      if (tree) {
        const star = .5 + .5 * Math.cos(t * 2.25 - 2.2)
        glow(452,302,135 + star*55,.52 + star*.38)
        glint(452,302,star)
        glow(784,527,92,.5 + .14 * Math.sin(t*7))
        glow(828,494,109,.56 + .15 * Math.cos(t*9))
        if (age < .9) {
          const fade = 1 - age/.9
          glow(tx,ty,164,fade)
          for (let i=0; i<17; i++) {
            const angle = 2.4*i
            const r = 62 + (1 - fade**3) * (54 + i%5 * 18)
            const x = tx + Math.sin(angle)*r, y = ty + Math.cos(angle)*r + 160*age*age
            glow(x,y,18*fade,fade)
            if (i%3 === 0) glint(x,y,fade*.7)
          }
        }
      } else {
        const breath = .5 + .5*Math.sin(t*2.15 - 1.1)
        glow(437,904,212,.21 + breath*.36)
        glow(312,1165,113,.65 + .16*Math.cos(t*3))
        glow(568,1165,113,.65 + .16*Math.sin(t*3))
        for (const [x,y] of [[198,104],[687,218],[88,323],[562,91],[274,562],[811,375],[185,441],[632,529]]) {
          glint(x,y,.62 * Math.pow(.5 + .5*Math.sin(t*1.6+x),4))
        }
      }
    }
    frame = requestAnimationFrame(draw)
    return () => {
      cancelAnimationFrame(frame)
      parent.removeEventListener('pointerdown', respond)
    }
  }, [tree, paused, reduce])
  return <canvas aria-hidden className="ny-lights" ref={ref} width={tree ? 450 : 437} height={tree ? 875 : 900} />
}
