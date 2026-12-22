"""After npm run build, exercise opaque overlays and photo editors on loopback."""
import os
import subprocess

from paired import ROOT, button, pair

# Never request real devices. A colour swatch stands in for camera frames.
PROBE = """
window.urls = new Set()
const create = URL.createObjectURL, revoke = URL.revokeObjectURL
URL.createObjectURL = b => {const u=create(b); urls.add(u); return u}
URL.revokeObjectURL = u => {urls.delete(u); revoke(u)}
window.copies = 0
window.writes = 0
const draw = CanvasRenderingContext2D.prototype.drawImage
CanvasRenderingContext2D.prototype.drawImage = function(...args) {
  if (this.canvas.width === 640 && args[0] instanceof HTMLVideoElement) copies++
  return draw.apply(this,args)
}
const setAttr = Element.prototype.setAttribute
Element.prototype.setAttribute = function(key, value) {
  if (key === 'stroke-dasharray' && this.closest('.shape-progress')) writes++
  return setAttr.call(this,key,value)
}
navigator.mediaDevices.getUserMedia = async () => {
  const c=document.createElement('canvas'), ctx=c.getContext('2d')
  c.width=640; c.height=480
  const stream=c.captureStream(25), track=stream.getVideoTracks()[0]
  tracks.push(track)
  const timer=setInterval(()=>{
    if (track.readyState==='ended') return clearInterval(timer)
    ctx.fillStyle='hsl('+Math.floor(performance.now()/10)%360+',50%,75%)'
    ctx.fillRect(0,0,c.width,c.height)
  },40)
  return stream
}
"""


def sky(page, covered):
    page.wait_for_function(
        "expected => document.documentElement.hasAttribute('data-covered') === expected",
        arg=covered,
    )
    start = page.evaluate("frameCounts.base")
    if covered:
        page.wait_for_timeout(450)
        assert page.evaluate("frameCounts.base") == start
    else:
        page.wait_for_function("n => frameCounts.base > n + 4", arg=start)


def photo_edits(page):
    jpeg = subprocess.check_output(
        ["node", "-e", """require('sharp')({
          create:{width:720,height:540,channels:3,background:'plum'}
        }).jpeg().toBuffer().then(data=>process.stdout.write(data))"""], cwd=ROOT,
    )
    files = [{"name": f"test{i}.jpg", "mimeType": "image/jpeg", "buffer": jpeg} for i in range(3)]

    def replace(selector):
        field = page.locator(selector + " input[type=file]")
        image = page.locator(selector + " img")
        for file in files[:2]:
            previous = image.get_attribute("src") if image.count() else None
            field.set_input_files(file)
            page.wait_for_function("""([selector,old])=>{
                const img=document.querySelector(selector+' img')
                return img?.naturalWidth && img.src!==old && urls.has(img.src) && urls.size===1
            }""", arg=[selector, previous])

    def clean():
        page.wait_for_function("urls.size === 0")

    page.locator(".home-gear").click()
    sky(page, True)
    for selector, expected in [(".home-shell .sky-blob", "paused"), (".in-preview .sky-blob", "running")]:
        assert page.locator(selector).first.evaluate("el=>getComputedStyle(el).animationPlayState") == expected
    page.locator(".theme-card.t-dark").click()
    page.wait_for_function("document.documentElement.dataset.theme==='dark'")
    sky(page, True)
    page.locator(".settings-admin-entry").click()
    replace(".admin-photo")
    button(page, "Без фото").click()
    clean()
    replace(".admin-photo")
    page.locator(".admin-screen .settings-bar button").click()
    page.locator(".admin-screen").wait_for(state="detached")
    clean()
    sky(page, True)
    page.locator(".settings-bar button").click()
    sky(page, False)
    page.locator(".tabbar").get_by_text("Память", exact=True).click()
    page.locator(".our-photo-empty").click()
    replace(".box-form")
    page.locator(".sheet-head button").click()
    clean()
    # Hold the first decode until the form has disappeared. No remaining file
    # should be decoded and the temporary source must still be released.
    page.locator(".memory-add").click()
    page.evaluate("""()=>{
      const decode=HTMLImageElement.prototype.decode
      window.decoded=0
      HTMLImageElement.prototype.decode=async function(){
        if (++decoded===1) await new Promise(resolve=>window.finishDecode=resolve)
        return decode.call(this)
      }
      window.restoreDecode=()=>{HTMLImageElement.prototype.decode=decode}
    }""")
    page.locator(".memory-form input[type=file]").set_input_files(files)
    page.wait_for_function("!!window.finishDecode")
    page.locator(".sheet-head button").click()
    page.locator(".sheet-backdrop").wait_for(state="detached")
    page.evaluate("finishDecode()")
    clean()
    assert page.evaluate("decoded") == 1
    page.evaluate("restoreDecode()")
    for save in [False, True]:
        page.locator(".memory-add").click()
        page.locator(".memory-form input[type=file]").set_input_files(files)
        page.wait_for_function("""()=>urls.size===3 &&
          [...document.querySelectorAll('.memory-shot img')].filter(i=>i.naturalWidth).length===3""")
        if save:
            button(page, "Убрать фото 2").click()
            page.wait_for_function("urls.size===2")
            prior = page.evaluate("[...urls]")
            button(page, "Сохранить в Память").click()
            page.locator(".memory-grid .polaroid").first.click()
            assert page.locator(".carousel-slide").count() == 2
            page.wait_for_function("old => old.every(u=>!urls.has(u))", arg=prior)
            button(page, "Закрыть").click()
        else:
            page.locator(".sheet-head button").click()
            clean()
        page.locator(".sheet-backdrop").wait_for(state="detached")
    page.locator(".tabbar").get_by_text("Чат", exact=True).click()
    clean()
    print("settings, theme, admin, replacement, cancellation, removal and save OK")


def capture(page):
    page.locator(".who-btn").click()
    sky(page, True)
    button(page, "Назад к чату").click()
    sky(page, False)
    page.locator(".attach-btn").click()
    page.locator(".attach-option.camera").click()
    page.wait_for_function("document.querySelector('.camera-full video')?.currentTime > 0")
    sky(page, True)
    button(page, "Закрыть камеру").click()
    sky(page, False)
    page.locator("textarea").first.click()
    button(page, "Видеокружок").click()
    button(page, "Запись").click()
    page.wait_for_function("copies>10 && writes>10")
    button(page, "Пауза").click()
    button(page, "Продолжить").wait_for()
    page.wait_for_timeout(250)
    preview = page.locator(".camera-stage video")
    start = preview.evaluate("v=>v.currentTime")
    page.evaluate("copies=writes=0")
    page.wait_for_timeout(1000)
    assert page.evaluate("[copies,writes]") == [0, 0]
    assert preview.evaluate("v=>v.currentTime") > start
    button(page, "Продолжить").click()
    page.wait_for_function("copies>10 && writes>10")
    button(page, "Отправить кружок").click()
    page.wait_for_function("tracks.every(t=>t.readyState==='ended')")
    print("profile, camera, recording pause, live preview, resume and track cleanup OK")


with pair(webkit=bool(os.getenv("WEBKIT"))) as (page, partner):
    page.add_init_script(PROBE)
    page.reload()
    page.locator(".splash-screen").wait_for()
    sky(page, True)
    page.locator(".splash-screen").click()
    sky(page, False)
    page.locator(".splash-screen").wait_for(state="detached")
    photo_edits(page)
    capture(page)
    partner.wait_for_function("document.querySelector('.circle-bubble video')?.currentTime > 0")
    partner.locator(".who-btn").click()
    sky(partner, True)
    partner.wait_for_function("document.querySelector('.circle-bubble video')?.paused")
    button(partner, "Назад к чату").click()
    sky(partner, False)
    partner.wait_for_function("document.querySelector('.circle-bubble video')?.paused === false")
    print("circle received, paused behind profile and resumed OK")
