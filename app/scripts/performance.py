"""Run after npm run build with Python Playwright. No server or real data."""
from pathlib import Path
from statistics import median
import sys, os, subprocess, io, wave, base64
from playwright.sync_api import sync_playwright

dist = Path(__file__).resolve().parents[1] / "dist"
count = int(sys.argv[1]) if len(sys.argv)>1 else 500
requests, errors = [], []
jpeg = subprocess.check_output(["node", "-e", """require('sharp')({create:{width:640,height:360,channels:3,background:'pink'}})
  .jpeg().toBuffer().then(data=>process.stdout.write(data))"""], cwd=dist.parent)

voice = io.BytesIO()
with wave.open(voice, 'wb') as sound:
    sound.setparams((1, 2, 8000, 0, 'NONE', ''))
    sound.writeframes(bytes(16000))

def serve(route):
    url = route.request.url
    if url.startswith(("blob:", "data:")):
        return route.continue_()
    if not url.startswith("http://localhost/"):
        return route.abort()
    path = url.split("?")[0][17:]
    if path.startswith("api/media/"):
        if "/clip" in url:
            return route.fulfill(content_type=video_type, body=video_data)
        if "/voice" in url:
            return route.fulfill(content_type="audio/wav", body=voice.getvalue())
        requests.append(url)
        return route.fulfill(content_type="image/jpeg", body=jpeg)
    file = (dist / (path or "index.html")).resolve()
    if file.is_relative_to(dist) and file.is_file():
        return route.fulfill(path=file)
    route.fulfill(status=404)

with sync_playwright() as pw:
    browser = pw.webkit.launch() if os.getenv("WEBKIT") else pw.chromium.launch(executable_path=os.getenv("CHROME_BIN"))
    page = browser.new_page(viewport={"width":375,"height":812}, service_workers="block")
    page.set_default_timeout(10000)
    page.route("**/*", serve)
    page.on("console", lambda m: print(m.text[:180],flush=True) if m.type=="error" else None)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.add_init_script("""localStorage.setItem('forever.gift.done','1')
    const n = %d
    const messages = location.search.includes('calendar=1')
      ? Array.from({length:20}, (_,i)=>({
          id:'day'+i, author:'b', kind:'text', text:'Строка '+i,
          createdAt:new Date(2024,0,1,0,i-16).getTime(),readBy:['a','b'],reactions:{},status:'sent'
        }))
      : Array.from({length:n}, (_,i)=>({
          id:'test'+i, author:i%%2?'a':'b', kind:location.search.includes('video=1')&&i===n-2?'video':i===2||i===100?'voice':i%%10===8?'photo':'text',
          mediaId:location.search.includes('video=1')&&i===n-2?'clip':i===2||i===100?'voice'+i:i%%10===8?'shot'+i:undefined, text:i===117?'Дальний результат':'Строка '+i, pinned:i===3,
          createdAt:Date.now()-(n-i)*60000-3*86400000,readBy:['a','b'],reactions:{},status:'sent'
        }))
    localStorage.setItem('forever.demo.chat', JSON.stringify(messages))""" % count)
    page.add_init_script("""window.framesDrawn = 0
    const clear = CanvasRenderingContext2D.prototype.clearRect
    CanvasRenderingContext2D.prototype.clearRect = function(...args) {
      if (this.canvas.classList.contains('ambient')) window.framesDrawn++
      return clear.apply(this,args)
    }""")
    page.goto("http://localhost/?chat=1")
    page.locator('.history').wait_for()
    page.locator('.splash-screen').wait_for(state="detached")
    page.wait_for_timeout(600)
    timings = page.evaluate("""async () => {
      const field=document.querySelector('textarea'), times=[]
      for(let i=0;i<9;i++){
        await new Promise(requestAnimationFrame)
        const start=performance.now()
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(field,'т'.repeat(i+1))
        field.dispatchEvent(new Event('input',{bubbles:true}))
        await new Promise(requestAnimationFrame)
        times.push(performance.now()-start)
      }
      return times
    }""")
    print(count, 'rows',page.locator('.row-wrap').count(),'requests',len(requests),'input→rAF ms',round(median(timings),1),errors,flush=True)
    def gap():
        return page.locator('.history').evaluate('el => el.scrollHeight - el.scrollTop - el.clientHeight')
    print('bottom',gap(),flush=True)
    assert abs(gap()) <= 2 and len(requests) < count // 10
    page.locator('.pinned-bar').click()
    page.wait_for_timeout(800)
    print('pin',page.locator('#m-test3').bounding_box(),flush=True)
    assert 80 < page.locator('#m-test3').bounding_box()['y'] < 730
    page.locator('.to-new').click()
    page.wait_for_timeout(1800)
    print('return',gap(),errors,flush=True)
    assert abs(gap()) <= 2
    assert all(url.endswith('?preview=1') for url in requests)
    print('photos',page.locator('.photo-bubble').count(),page.locator('.attachment-inline').count(),flush=True)
    page.locator('.photo-bubble').last.click()
    page.locator('.media-viewer').wait_for()
    page.locator('.media-viewer a[href]').wait_for()
    assert any('?preview' not in url for url in requests)
    page.wait_for_timeout(450)
    before = page.evaluate('framesDrawn')
    page.wait_for_timeout(450)
    assert before > 0 and page.evaluate('framesDrawn') == before
    assert page.locator('.sky-blob').first.evaluate('el => getComputedStyle(el).animationPlayState') == 'paused'
    page.mouse.move(160,320)
    page.mouse.down()
    page.mouse.move(160,510,steps=10)
    page.mouse.up()
    page.locator('.media-viewer').wait_for(state="detached")
    page.wait_for_timeout(200)
    assert page.evaluate('framesDrawn') > before
    print('covered 450ms: 0 frames, resumed', flush=True)
    page.locator('.calls [aria-label="Ещё"]').click()
    page.get_by_text("Поиск по чату",exact=True).click()
    page.locator('input[type=search]').fill('Дальний результат')
    page.wait_for_timeout(850)
    assert 60 < page.locator('#m-test117').bounding_box()['y'] < 730
    page.locator('input[type=search]').fill('')
    page.locator('.pinned-bar').click()
    page.wait_for_timeout(800)
    page.locator('#m-test2 .voice-play').click()
    page.wait_for_function("document.querySelector('#m-test100 audio')?.ended")
    page.wait_for_function("JSON.parse(localStorage.getItem('forever.seen') || '[]').includes('test100')")
    assert page.locator('#m-test100 audio').evaluate('el => el.ended')
    print('search and voice chain OK',flush=True)
    # Record an isolated colour swatch in the engine's own supported codec.
    video_uri = page.evaluate("""async () => {
      const canvas = document.createElement('canvas')
      canvas.width=320
      canvas.height=180
      const ctx = canvas.getContext('2d')
      const stream = canvas.captureStream(12)
      const recorder = new MediaRecorder(stream)
      const chunks = []
      recorder.ondataavailable = e => chunks.push(e.data)
      const result = new Promise(resolve => {
        recorder.onstop = () => {
          const reader = new FileReader()
          reader.onload = () => resolve(reader.result)
          reader.readAsDataURL(new Blob(chunks,{type:recorder.mimeType}))
        }
      })
      recorder.start()
      for (let i=0;i<20;i++) {
        ctx.fillStyle = i%2 ? 'pink':'plum'
        ctx.fillRect(0,0,320,180)
        await new Promise(resolve=>setTimeout(resolve,100))
      }
      recorder.stop()
      stream.getTracks().forEach(t=>t.stop())
      return result
    }""")
    video_type = video_uri[5:].split(';')[0]
    video_data = base64.b64decode(video_uri.split('base64,')[1])
    page.goto('http://localhost/?chat=1&video=1')
    page.locator('.video-bubble').last.click()
    page.wait_for_function("document.querySelector('.viewer-stage video')?.currentTime > 0")
    page.locator('.viewer-stage video').click()
    page.wait_for_function("document.querySelector('.viewer-stage video')?.paused")
    page.keyboard.press('Escape')
    page.locator('.media-viewer').wait_for(state="detached")
    print(video_type,'playback, pause and close OK', flush=True)
    # One author sends every minute. Midnight coincides with the block boundary.
    page.goto('http://localhost/?chat=1&calendar=1')
    page.locator('#m-day15 .bubble.last').wait_for()
    page.locator('#m-day16 .bubble.first').wait_for()
    assert page.locator('.day-pill').count() == 2
    assert '31 декабря' in page.locator('#m-day0 .day-pill').inner_text()
    assert '1 января' in page.locator('#m-day16 .day-pill').inner_text()
    assert page.locator('#m-day14 .bubble.last, #m-day17 .bubble.first').count() == 0
    print('local midnight and year boundary OK', flush=True)
    assert not errors, errors
    browser.close()
