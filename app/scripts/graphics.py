"""Compare production builds locally with seeded particles and explicit frame times."""
import json, os, sys
from pathlib import Path
from statistics import median
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
def serve(route):
    url = route.request.url
    if not url.startswith('http://localhost/'):
        return route.abort()
    path = (dist / (url[17:].split('?')[0] or 'index.html')).resolve()
    if path.is_relative_to(dist) and path.is_file():
        return route.fulfill(path=path)
    route.fulfill(status=404)

init = """
localStorage.setItem('forever.gift.done','1')
localStorage.setItem('forever.prefs', JSON.stringify({theme:location.search.includes('dark')?'dark':'light', v:4}))
localStorage.setItem('forever.demo.chat', JSON.stringify(Array.from({length:32},(_,i)=>({
 id:'r'+i,author:i%2?'a':'b',kind:'text',text:'Строка '+i,createdAt:1700000000000+i*60000,
 readBy:['a','b'],reactions:{},status:'sent'
}))))
const random = Math.random, ctx = HTMLCanvasElement.prototype.getContext
let seed=1729
const rnd = window.skyRandom = () => (seed = Math.imul(1664525, seed)+1013904223 >>> 0) / 4294967296
HTMLCanvasElement.prototype.getContext = function(...args) {
 if(this.classList.contains('effect-layer')) {
   seed=1729
   Math.random=rnd
   queueMicrotask(()=>Math.random=random)
 }
 if(this.classList.contains('ambient')) {
   Math.random=window.skyRandom
   queueMicrotask(()=>Math.random=random)
 }
 return ctx.apply(this,args)
}
const raf=requestAnimationFrame
window.requestAnimationFrame = cb => {
 if (cb.toString().includes('fillText') && cb.toString().includes('clearRect')) {
   window.drawEffect=cb
   return 0
 }
 if (cb.toString().includes('clearRect') && cb.toString().includes('Math.hypot')) {
   window.drawSky=cb
   return 0
 }
 return raf(cb)
}
"""
effect_probe = """
for (const name of ['arc','fillText','fillRect']) {
 const proto=CanvasRenderingContext2D.prototype, draw=proto[name]
 proto[name]=function(...args){
   if(this.canvas.classList.contains('effect-layer')) window.draws++
   return draw.apply(this,args)
 }
}
"""
effect_frames = """
() => {
 const canvas=document.querySelector('.effect-layer'), g=canvas.getContext('2d')
 const pixels=[]
 window.draws=0
 for(let i=0;i<320;i++) {
   const next=window.drawEffect
   window.drawEffect=null
   next(10000000+i*1000/60)
   if(i%30===0 || !window.drawEffect) {
     const data=g.getImageData(0,0,canvas.width,canvas.height).data
     let h=0
     for(let j=0;j<data.length;j++) h=Math.imul(h,31)+data[j]|0
     pixels.push(h)
   }
   if(!window.drawEffect) return [i+1, pixels, draws]
 }
 throw Error('Effect never finished')
}"""
measure = """
() => {
 const canvas=document.querySelector('.ambient'), g=canvas.getContext('2d')
 const times=[], pixels=[]
 const prev=Math.random
 Math.random=window.skyRandom
 for(let n=0;n<11;n++){
   const start=performance.now()
   for(let i=0;i<240;i++) drawSky(10000000+(240*n+i)*1000/60)
   const data=g.getImageData(0,0,canvas.width,canvas.height).data
   times.push(performance.now()-start)
   let h=0
   for(let i=0;i<data.length;i++)h=Math.imul(h,31)+data[i]|0
   pixels.push(h)
 }
 Math.random=prev
 return [times.slice(1),pixels]
}"""
with sync_playwright() as pw:
    browser = pw.webkit.launch() if os.getenv('WEBKIT') else pw.chromium.launch(executable_path=os.getenv('CHROME_BIN'))
    builds = [Path(p).resolve() for p in sys.argv[1:]] or [root/'dist']
    for kind in ['snow','fireflies','petals','leaves','hearts']:
        reference=None
        for dist in builds:
            page=browser.new_page(viewport={'width':375,'height':812},device_scale_factor=2,service_workers='block')
            page.route('**/*',serve)
            page.add_init_script(init)
            page.goto('http://localhost/?chat=1&time=day&season='+kind+('&dark' if kind in ('fireflies','leaves') else ''))
            page.wait_for_function('!!window.drawSky',timeout=8000)
            times, hashes=page.evaluate(measure)
            assert len(set(hashes))>1
            if reference is None:
                reference=hashes
            print(kind,dist.name,'240 frames + readback ms',round(median(times),2),'matches',sum(x==y for x,y in zip(reference,hashes)),flush=True)
            assert hashes == reference, (kind, dist)
            page.close()
    references={}
    for dist in builds:
        # Give each build the same initial WebKit rasterizer state. Sharing
        # one warmed process can change antialiasing of rotated confetti.
        if os.getenv('WEBKIT') and len(builds) > 1:
            browser.close()
            browser = pw.webkit.launch()
        for phrase in ['люблю','целую','обнимаю','скучаю','поздравляю','с новым годом']:
            # Separate contexts keep demo replies and renderer state out of the next scene.
            page=browser.new_page(viewport={'width':375,'height':812},device_scale_factor=2,service_workers='block')
            page.route('**/*',serve)
            # Start both builds with the same unread incoming message.
            incoming = """
            const rows=JSON.parse(localStorage.getItem('forever.demo.chat'))
            rows.push({id:'incoming',author:'b',kind:'text',text:%s,createdAt:Date.now(),
              readBy:['b'],reactions:{},status:'sent'})
            localStorage.setItem('forever.demo.chat', JSON.stringify(rows))
            """ % json.dumps(phrase)
            page.add_init_script(init+effect_probe+incoming)
            page.goto('http://localhost/?chat=1&time=day&season=snow')
            page.locator('.history').wait_for()
            page.locator('.splash-screen').wait_for(state='detached')
            page.wait_for_function('!!window.drawEffect',timeout=4000)
            frames, hashes, draws=page.evaluate(effect_frames)
            assert len(set(hashes))>3 and hashes[-1]==0
            ref=references.setdefault(phrase,(frames,hashes,draws))
            print(phrase,dist.name,'frames',frames,'samples',len(hashes),'draws',draws,flush=True)
            assert (frames,hashes)==ref[:2] and draws<=ref[2], (phrase,dist,ref[1],hashes)
            if dist==builds[-1]:
                page.locator('.effect-layer').wait_for(state='detached',timeout=2000)
            page.close()
        page=browser.new_page(viewport={'width':375,'height':812},service_workers='block')
        page.route('**/*',serve)
        page.add_init_script("localStorage.setItem('forever.gift.done','1')")
        page.goto('http://localhost/')
        page.locator('.love-btn').wait_for()
        page.locator('.splash-screen').wait_for(state='detached')
        page.wait_for_timeout(600)
        if not os.getenv('WEBKIT'):
            client=page.context.new_cdp_session(page)
            client.send('Performance.enable')
            def layouts():
                return next(m['value'] for m in client.send('Performance.getMetrics')['metrics'] if m['name']=='LayoutCount')
            page.evaluate("document.getAnimations().find(a=>a.animationName==='love-sheen').currentTime=4900")
            first=layouts()
            page.wait_for_timeout(2000)
            print(dist.name,"layouts",layouts()-first,flush=True)
        page.locator('[data-home-heart]').hover()
        page.mouse.down()
        page.wait_for_timeout(450)
        assert page.locator('.touch-waves svg').count()==3
        page.mouse.up()
        page.locator('[data-home-heart]').click()
        assert page.locator('.heart-burst svg').count()==9
        page.close()
    for dist in builds:
        page=browser.new_page(viewport={'width':375,'height':812},service_workers='block')
        page.route('**/*',serve)
        page.add_init_script("""
        localStorage.setItem('forever.gift.done','1')
        const historySize=10000
        localStorage.setItem('forever.demo.chat', JSON.stringify(Array.from({length:historySize},(_,i)=>({
          id:'m'+i,author:i===1?'a':'b',kind:i<3?'gesture':'text',gesture:i<3?'flame':undefined,
          deleted:i===2,text:'Строка '+i,createdAt:1700000000000+i*60000,
          readBy:['a','b'],reactions:{},status:'sent'
        }))))
        window.reversals=0
        const reverse=Array.prototype.reverse
        Array.prototype.reverse=function(){
          if(this.length===historySize && this[0]?.id==='m0') window.reversals++
          return reverse.call(this)
        }
        """)
        page.goto('http://localhost/')
        page.locator('.love-btn').click()
        flame=page.locator('.flame-button')
        assert 'от тебя' in page.locator('.flame-card small').inner_text()
        flame.focus()
        page.keyboard.down('Space')
        page.wait_for_function("parseFloat(document.querySelector('.flame-button').style.getPropertyValue('--charge'))>0.1")
        page.keyboard.up('Space')
        page.wait_for_function("document.querySelector('.flame-button').style.getPropertyValue('--charge')==='0'")
        page.keyboard.down('Space')
        page.wait_for_function("JSON.parse(localStorage.getItem('forever.demo.chat')).at(-1)?.gesture==='flame'",polling=150,timeout=5000)
        page.keyboard.up('Space')
        assert page.evaluate("JSON.parse(localStorage.getItem('forever.demo.chat')).length")==10001
        print(dist.name,'flame cancel and send, history reversals',page.evaluate('reversals'),flush=True)
        if dist==builds[-1]:
            assert page.evaluate('reversals')==0
        page.close()
    browser.close()
