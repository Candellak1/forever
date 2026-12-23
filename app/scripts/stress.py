"""Loopback-free synthetic chat. Run after npm run build with Python Playwright."""

import argparse
import base64
import os
import subprocess
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
INIT = """
localStorage.setItem('forever.gift.done','1')
window.urls=new Set()
window.createdUrls=0
const create=URL.createObjectURL, revoke=URL.revokeObjectURL
URL.createObjectURL=b=>{const url=create(b); urls.add(url);window.createdUrls++;return url}
URL.revokeObjectURL=u=>{urls.delete(u); revoke(u)}
const n=Number(new URLSearchParams(location.search).get("n"))||1000
localStorage.setItem('forever.demo.chat',JSON.stringify(Array.from({length:n},(_,i)=>{
 const kind=i===n-2?'video':i%10===6?'photo':'text'
 return {id:'m'+i,kind,author:i%2?'a':'b',text:'Проверка '+i,createdAt:1700000000000+i*60000,
  mediaId:kind==='text'?undefined:kind+i,readBy:['a','b'],reactions:{},status:'sent'}
})))
"""


def fixture(page, dist, count=1000):
    clip = page.evaluate("""async () => {
      const c=document.createElement('canvas'), ctx=c.getContext('2d')
      c.width=640;c.height=360
      const stream=c.captureStream(20), r=new MediaRecorder(stream), data=[]
      r.ondataavailable=e=>data.push(e.data)
      const done=new Promise(resolve=>r.onstop=()=>{
        const reader=new FileReader()
        reader.onload=()=>resolve(reader.result)
        reader.readAsDataURL(new Blob(data,{type:r.mimeType}))
      })
      r.start()
      for(let i=0;i<30;i++){
        ctx.fillStyle='hsl('+i*3+',50%,75%)';ctx.fillRect(0,0,640,360)
        await new Promise(resolve=>setTimeout(resolve,50))
      }
      r.stop();stream.getTracks().forEach(t=>t.stop())
      return done
    }""")
    video = base64.b64decode(clip.split("base64,")[1])
    images = {
        size: subprocess.check_output(
            [
                "node",
                "-e",
                f"""require('sharp')({{
        create:{{width:{size},height:{size * 3 // 4},channels:3,background:'pink'}}
      }}).jpeg().toBuffer().then(data=>process.stdout.write(data))""",
            ],
            cwd=ROOT,
        )
        for size in (1024, 2048)
    }

    def serve(route):
        url = route.request.url
        if url.startswith(("blob:", "data:")):
            return route.continue_()
        if not url.startswith("http://localhost/"):
            return route.abort()
        name = url[17:].split("?")[0]
        if name.startswith("api/media/video"):
            return route.fulfill(content_type=clip[5:].split(";")[0], body=video)
        if name.startswith("api/media/photo"):
            return route.fulfill(
                content_type="image/jpeg", body=images[1024 if "?preview=1" in url else 2048]
            )
        file = (dist / (name or "index.html")).resolve()
        if file.is_relative_to(dist) and file.is_file():
            return route.fulfill(path=file)
        return route.fulfill(status=404)

    page.route("**/*", serve)
    page.add_init_script(INIT)
    page.goto(f"http://localhost/?chat=1&season=snow&n={count}")
    page.locator(".history").wait_for()
    page.locator(".splash-screen").wait_for(state="detached")
    page.wait_for_timeout(800)


def metrics(cdp):
    return {m["name"]: m["value"] for m in cdp.send("Performance.getMetrics")["metrics"]}


def cycle(page, i):
    field = page.locator("textarea").first
    field.fill("Набираю сообщение " + str(i))
    field.fill("")
    page.mouse.move(160, 400)
    page.mouse.wheel(0, -2300)
    page.wait_for_timeout(950)
    page.locator(".to-new").click()
    page.wait_for_timeout(900)
    for selector, ready in [
        (
            ".photo-bubble:not(.video-bubble)",
            "document.querySelector('.viewer-stage img')?.naturalWidth===2048",
        ),
        (".video-bubble", "document.querySelector('.viewer-stage video')?.currentTime>0"),
    ]:
        page.locator(selector).last.click()
        page.wait_for_function(ready)
        page.wait_for_function("document.documentElement.hasAttribute('data-covered')")
        before = page.evaluate("skyFrames")
        page.wait_for_timeout(750)
        assert page.evaluate("skyFrames") == before, (i, selector)
        page.keyboard.press("Escape")
        page.locator(".media-viewer").wait_for(state="detached")
        page.wait_for_function("n=>skyFrames>n", arg=before)
    page.locator('.chat-head [aria-label="Назад"]').click()
    for tab in ["Память", "Планы", "Любовь", "Мы"]:
        page.locator(".tabbar").get_by_text(tab, exact=True).click()
        page.wait_for_timeout(480)
    page.locator("[data-home-heart]").click()
    page.wait_for_timeout(1600)
    page.wait_for_function("window.urls.size===0")
    assert page.locator("video,audio,.media-viewer,.row-wrap,.effect-layer").count() == 0


def soak(page, cdp, seconds, errors):
    page.evaluate("""() => {
      window.skyFrames=0
      const clear=CanvasRenderingContext2D.prototype.clearRect
      CanvasRenderingContext2D.prototype.clearRect=function(...args) {
        if (this.canvas.classList.contains('ambient')) skyFrames++
        return clear.apply(this,args)
      }
    }""")
    start = time.monotonic()
    i = 0
    sample = 0
    while True:
        i += 1
        cycle(page, i)
        elapsed = time.monotonic() - start
        if elapsed >= sample or elapsed >= seconds:
            sample_data = page.evaluate("({urls:urls.size, created:createdUrls, elements:document.getElementsByTagName('*').length})")
            if cdp:
                cdp.send("HeapProfiler.collectGarbage")
                m = metrics(cdp)
                sample_data.update(heapMiB=round(m["JSHeapUsedSize"] / 2**20, 2),
                                   nodes=m["Nodes"], listeners=m["JSEventListeners"])
            print("cycle", i, "seconds", round(elapsed), sample_data, flush=True)
            sample = elapsed + 60
        assert not errors, errors
        page.locator(".tabbar").get_by_text("Чат", exact=True).click()
        page.wait_for_timeout(1200)
        # Return a primitive. Holding a handle to the history would keep its
        # detached subtree alive and distort later garbage collection samples.
        page.wait_for_function("!!document.querySelector('.history')")
        assert not errors, errors
        if elapsed >= seconds:
            break
    print("PASS", i, "cycles", round(time.monotonic() - start), "seconds")


if __name__ == "__main__":
    args = argparse.ArgumentParser()
    args.add_argument("--seconds", type=int, default=1200)
    options = args.parse_args()
    with sync_playwright() as pw:
        webkit = bool(os.getenv("WEBKIT"))
        browser = pw.webkit.launch() if webkit else pw.chromium.launch(executable_path=os.getenv("CHROME_BIN"))
        page = browser.new_page(viewport={"width": 375, "height": 812}, service_workers="block")
        page.set_default_timeout(10000)
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        cdp = None
        if not webkit:
            cdp = page.context.new_cdp_session(page)
            cdp.send("Performance.enable")
        fixture(page, ROOT / "dist")
        soak(page, cdp, options.seconds, errors)
        browser.close()
