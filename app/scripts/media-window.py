"""Measure offscreen media with a synthetic album, chat and profile after npm run build."""
import io
import os
from pathlib import Path
import subprocess
import wave
from playwright.sync_api import sync_playwright
from synthetic_video import record_clip

dist = Path(__file__).resolve().parents[1] / "dist"
requests, errors = [], []
jpeg = subprocess.check_output(["node", "-e", """require('sharp')({create:{width:640,height:360,channels:3,background:'pink'}})
  .jpeg().toBuffer().then(data=>process.stdout.write(data))"""], cwd=dist.parent)
voice = io.BytesIO()
with wave.open(voice, 'wb') as sound:
    sound.setparams((1, 2, 8000, 0, 'NONE', ''))
    sound.writeframes(bytes(48000))


def serve(route):
    url = route.request.url
    if url.startswith(("blob:", "data:")):
        return route.continue_()
    if not url.startswith("http://localhost/"):
        return route.abort()
    path = url[17:]
    if path.startswith("api/media/"):
        key = path.split('/')[-1]
        requests.append(key)
        if key.startswith(("video", "circle")):
            return route.fulfill(content_type=video_type, body=video_data)
        if key.startswith("voice"):
            return route.fulfill(content_type="audio/wav", body=voice.getvalue())
        if key.startswith("file"):
            return route.fulfill(content_type="text/plain", body="synthetic file")
        return route.fulfill(content_type="image/jpeg", body=jpeg)
    file = (dist / (path.split('?')[0] or "index.html")).resolve()
    if file.is_relative_to(dist) and file.is_file():
        return route.fulfill(path=file)
    route.fulfill(status=404)


def loads(prefix):
    return [key for key in requests if key.startswith(prefix)]


with sync_playwright() as pw:
    browser = pw.webkit.launch() if os.getenv("WEBKIT") else pw.chromium.launch(executable_path=os.getenv("CHROME_BIN"))
    page = browser.new_page(viewport={"width": 375, "height": 812}, service_workers="block")
    page.set_default_timeout(10000)
    page.route("**/*", serve)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.add_init_script("""window.urls = new Set()
    const create = URL.createObjectURL, revoke = URL.revokeObjectURL
    URL.createObjectURL = b => {const u=create(b); urls.add(u); return u}
    URL.revokeObjectURL = u => {urls.delete(u); revoke(u)}
    localStorage.setItem('forever.gift.done','1')
    localStorage.setItem('forever.demo.shared',JSON.stringify({memories:[{
      id:'test',author:'a',text:'Фото',date:'2024-01-01',createdAt:1740000000000,
      mediaIds:Array.from({length:10},(_,i)=>'album'+i)}],plans:[],boxes:[]}))
    localStorage.setItem('forever.demo.chat', JSON.stringify(Array.from({length:10000},(_,i)=>{
      const kind=i<60?'file':i<120?'voice':i>=9900&&i<9906?(i%2?'circle':'video'):i%10===6?'photo':'text'
      return {id:'msg'+i,kind,author:i%2?'a':'b',text:'Test '+i,createdAt:1700000000000+60000*i,
        mediaId:kind==='text'?undefined:kind+i,duration:3,readBy:['a','b'],reactions:{},status:'sent'}
    })))""")
    page.goto('http://localhost/?season=snow')
    page.locator('.splash-screen').wait_for(state='detached')
    video_type, video_data = record_clip(page)
    page.locator('.tabbar').get_by_text('Память', exact=True).click()
    page.locator('.memory-grid .polaroid').first.click()
    page.locator('.carousel-slide img').first.wait_for()
    page.wait_for_timeout(650)
    originals = [k for k in loads('album') if '?' not in k]
    print('album open', len(originals))
    assert set(originals) == {'album0', 'album1'} and len(originals) == 2
    assert page.locator('.carousel-slide').count() == 10
    for target in [1, 5, 9, 0]:
        if target == 1:
            page.locator('.carousel-arrow.next').click()
        else:
            page.locator('.carousel-track').evaluate('(el,i) => el.scrollLeft = el.clientWidth * i', target)
        page.wait_for_function("""i => document.querySelectorAll('.carousel-dots i')[i].classList.contains('on')
          && document.querySelectorAll('.carousel-slide')[i].querySelector('img')?.naturalWidth === 640""", arg=target)
        page.wait_for_timeout(400)
        assert page.locator('.carousel-slide img').count() <= 3
        assert page.evaluate('urls.size') <= 4  # Three slides and the cover.
    before = len([k for k in loads('album') if '?' not in k])
    page.locator('.memory-expand.photo').click()
    page.locator('.viewer-stage img').wait_for()
    for target in range(1, 10):
        page.mouse.move(285, 380)
        page.mouse.down()
        page.mouse.move(90, 388, steps=4)
        page.mouse.up()
        page.wait_for_function("""i => {
          const photo = document.querySelector('.viewer-stage img')
          return document.querySelector('.viewer-gallery span').textContent === (i+1) + ' / 10'
            && photo?.naturalWidth === 640
            && photo.src === document.querySelectorAll('.carousel-slide')[i].querySelector('img')?.src
            && urls.size <= 4
        }""", arg=target)
    assert len([k for k in loads('album') if '?' not in k]) == before + 8
    page.keyboard.press('Escape')
    page.locator('.media-viewer').wait_for(state='detached')
    page.locator('.carousel-dots i:last-child.on').wait_for()
    print('Swiped through ten photos without duplicate loads or retained URLs')
    page.get_by_role('button', name='Закрыть', exact=True).click()
    page.locator('.memory-viewer').wait_for(state='detached')
    page.locator('.tabbar').get_by_text('Чат', exact=True).click()
    page.locator('.history').wait_for()
    page.wait_for_timeout(600)
    page.mouse.move(160, 400)
    for _ in range(3):
        for j in range(5):
            page.mouse.wheel(0, -1100)
            page.wait_for_timeout(220)
        page.wait_for_timeout(500)
        page.locator('.to-new').click()
        page.wait_for_timeout(1000)
    photos = loads('photo')
    print('chat photos', len(photos), 'unique', len(set(photos)))
    assert 5 < len(photos) == len(set(photos))
    assert all(url.endswith('?preview=1') for url in photos)
    page.evaluate(r'''() => {
        const original = window.fetch
        window.peak = 0
        let active = 0
        window.fetch = async (url, opts) => {
          if (!String(url).match(/media\/(circle|video)/)) return original(url, opts)
          window.peak = Math.max(window.peak, ++active)
          try {
            await new Promise(resolve => setTimeout(resolve, 100))
            return await original(url, opts)
          } finally { active-- }
        }
    }''')
    page.locator('.who-btn').click()

    def tab(label):
        page.locator('.profile-tabs button').filter(has_text=label).click()
        page.wait_for_timeout(850)

    page.wait_for_timeout(1500)
    print('profile video elements', page.locator('.media-tile video').count(), 'images', page.locator('.media-tile img').count())
    scroll = page.locator('.profile-scroll')
    assert page.evaluate('peak') <= 2
    assert page.locator('.media-tile-badge').count() == 6
    assert page.locator('.media-tile:has(.media-tile-badge) img').count() < 6
    scroll.evaluate('el => el.scrollTop = 350')
    page.wait_for_function("""() => document.querySelectorAll('.media-tile-badge').length === 6 &&
        document.querySelectorAll('.media-tile:has(.media-tile-badge) img').length === 6""")
    assert page.locator('.media-tile video').count() == 0
    print('peak parallel clip requests', page.evaluate('peak'))
    assert 0 < page.evaluate('peak') <= 2
    page.locator('.media-tile[aria-label="Видео"]').first.click()
    page.wait_for_function("document.querySelector('.viewer-stage video')?.currentTime > 0")
    page.locator('.viewer-top button').first.click()
    page.locator('.media-viewer').wait_for(state='detached')
    scroll.evaluate('el => el.scrollTop = 0')
    before = len(loads(('circle', 'video')))
    tab('Файлы')
    print('files', len(loads('file')))
    assert 0 < len(loads('file')) < 20
    with page.expect_download() as downloaded:
        page.locator('.profile-row .file-link').first.click()
    assert downloaded.value.path().read_bytes() == b'synthetic file'
    scroll.evaluate('el => el.scrollTop = el.scrollHeight')
    page.locator('.profile-row:last-child .file-link[href]').last.wait_for()
    assert 'file0' in loads('file')
    scroll.evaluate('el => el.scrollTop = 0')
    tab('Медиа')
    page.locator('.media-tile.is-circle img').first.wait_for()
    assert len(loads(('circle', 'video'))) == before
    tab('Голосовые')
    print('voice', len(loads('voice')), 'bars', page.locator('.profile-row .wave i').count())
    assert 0 < len(loads('voice')) < 20
    rows = page.locator('.profile-row')
    assert rows.count() == 60
    assert page.locator('.profile-row .wave i').count() < 800
    rows.nth(1).locator('.voice-play').click()
    page.wait_for_function("document.querySelector('.profile-row .playing audio')?.currentTime > 0")
    scroll.evaluate('el => el.scrollTop = el.scrollHeight')
    page.wait_for_function("document.querySelectorAll('.profile-row')[59].querySelector('audio')?.readyState > 0")
    assert rows.nth(1).locator('audio').evaluate("a => !a.paused")
    page.wait_for_function("document.querySelectorAll('.profile-row')[3].querySelector('audio')?.currentTime > 0")
    assert page.locator('.profile-row audio').count() < 22
    page.locator('.profile-bar button').click()
    page.locator('.chat-profile').wait_for(state='detached')
    page.locator('.chat-head [aria-label="Назад"]').click()
    page.wait_for_function('urls.size === 0')
    count = len(loads('photo'))
    page.locator('.tabbar').get_by_text('Чат', exact=True).click()
    page.locator('.photo-bubble').first.wait_for()
    assert len(loads('photo')) > count
    print('album navigation, posters, playback, download, voice chain, cleanup and fresh chat OK')
    assert not errors, errors
    browser.close()
