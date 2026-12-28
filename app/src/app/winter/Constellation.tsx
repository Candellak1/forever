import { sampleCurve } from './curve'
import { useLayoutEffect, useRef } from 'react'

// From the notch through the gold star to the meeting point. The rose half mirrors it.
const arc = 'M200 77C182 47 142 24 109 74C65 136 160 178 200 213'
const atDistance = sampleCurve(arc)
const knots = [.11,.213,.48,.6,.73,.87]
const sparks = Array.from({length: 24}, (_,i) => {
  const angle = i * Math.PI / 12
  const reach = 42 + (i*37)%77
  return { x: Math.cos(angle)*reach, y: Math.sin(angle)*reach, size: i%3 ? 1.4 : 2.5 }
})
const clamp = (v: number) => Math.min(1, Math.max(0, v))

const points = knots.map(atDistance)
const curve = Array.from({length:161}, (_,i) => atDistance(i/160))

// Keep the moving trail on its own surface. Mutating a shared SVG definition
// would invalidate every instance of the heart and its glints each frame.
export function Constellation({ drawing }: { drawing: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const ctx = ref.current!.getContext('2d')
    if (!ctx) return
    const began = performance.now()
    const glint = new Path2D('M0 -10Q1 -1 8 0Q1 1 0 10Q-1 1 -8 0Q-1 -1 0 -10')
    const heart = new Path2D('M0 16C-37 -10 -7 -24 0 -8C7 -24 37 -10 0 16Z')
    const halo = (radius: number, color: string) => {
      const light = ctx.createRadialGradient(0,0,0,0,0,radius)
      light.addColorStop(0, '#fff')
      light.addColorStop(.18, color)
      light.addColorStop(.45, radius === 53 ? '#ff82b476' : '#ff962c4a')
      light.addColorStop(1, '#ff973000')
      return light
    }
    const gold = halo(19, '#ffd07a'), tip = halo(34, '#ffd07a'), rose = halo(53, '#ffcdd0')
    const dot = (x: number, y: number, size: number, color: string) => {
      ctx.beginPath()
      ctx.arc(x,y,size,0,2*Math.PI)
      ctx.fillStyle = color
      ctx.fill()
    }
    const star = (x: number, y: number, size: number, head = false) => {
      if (size <= 0) return
      ctx.save()
      ctx.translate(x,y)
      ctx.scale(size,size)
      ctx.fillStyle = head ? tip : gold
      ctx.fillRect(-34,-34,68,68)
      if (head) { dot(0,0,5,'#fff'); ctx.scale(1.7,1.7) }
      ctx.fillStyle = '#ffffeb'
      ctx.fill(glint)
      ctx.restore()
    }
    const stroke = (path: Path2D, color: string, width: number, alpha: number) => {
      ctx.strokeStyle = color
      ctx.lineWidth = width
      ctx.globalAlpha = alpha
      ctx.stroke(path)
    }
    let frame = 0
    const draw = (now: number) => {
      const ms = drawing ? now - began : 4500
      const t = clamp((ms - 610) / 2170)
      const progress = t - Math.sin(t * Math.PI * 2) * .027
      ctx.setTransform(3,0,0,3,0,0)
      ctx.clearRect(0,0,400,240)
      ctx.lineCap = ctx.lineJoin = 'round'
      const path = new Path2D()
      path.moveTo(200,77)
      for (let i=1; i<=progress*160; i++) path.lineTo(curve[i].x,curve[i].y)
      const head = atDistance(progress)
      path.lineTo(head.x,head.y)
      for (const right of [false,true]) {
        ctx.save()
        if (right) { ctx.translate(400,0); ctx.scale(-1,1) }
        const color = right ? '#ff9ab9' : '#ffbd56'
        if (progress > 0) {
          stroke(path,color,12,.14)
          stroke(path,color,5,.52)
          stroke(path,'#fffbe0',1.7,1)
        }
        points.forEach(({x,y},i) => {
          const lit = clamp((progress-knots[i]+.014)*9)
          star(x,y,clamp(lit*5) + Math.sin(lit*Math.PI)*.82)
        })
        if (progress>0 && progress<1) {
          for (let i=0; i<13 && progress>i*.009; i++) {
            const at = progress-i*.009
            const {x,y} = atDistance(at)
            const size = clamp(at*28) * clamp((1-progress)*24) * (1-i/13)
            if (!i) star(x,y,size,true)
            else dot(x,y,size*3,'#fffee6')
          }
        }
        ctx.restore()
      }
      const burst = clamp((ms-2740)/850)
      const beat = clamp((ms-2750)/630)
      ctx.globalAlpha = clamp((ms-350)/280)
      star(200,77,1)
      ctx.globalAlpha = 1
      if (beat>0) {
        star(200,213,clamp(beat*5)+.72*Math.sin(beat*Math.PI))
        const size = clamp(beat*3)+.36*Math.sin(beat*Math.PI)
        ctx.save()
        ctx.translate(200,120)
        ctx.scale(size,size)
        ctx.fillStyle = rose
        ctx.fillRect(-53,-53,106,106)
        ctx.fillStyle = '#fff0c9'
        ctx.fill(heart)
        ctx.restore()
      }
      if (burst>0 && burst<1) {
        ctx.globalAlpha = Math.sin(burst*Math.PI)
        const distance = 1-(1-burst)**2
        sparks.forEach(({x,y,size},i) => {
          dot(200+x*distance,120+y*distance+14*burst*burst,size,i%2 ? '#ffe49a' : '#ffe5eb')
        })
        ctx.globalAlpha = 1
      }
      if (ms<3600) frame = requestAnimationFrame(draw)
    }
    draw(began)
    return () => cancelAnimationFrame(frame)
  }, [drawing])

  return <canvas aria-hidden ref={ref} width={1200} height={720} style={{ objectFit:'contain', pointerEvents:'none' }} />
}
