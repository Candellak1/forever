"""Loopback only. Real Chromium WebM recording, native and fallback playback, photo captions."""
import base64
import os
from playwright.sync_api import sync_playwright, expect
from history_fixture import server_for
from fake_voice import install_mic

with server_for([]) as (base, keys), sync_playwright() as pw:
    chrome = pw.chromium.launch(executable_path=os.getenv('CHROME_BIN'))
    webkit = pw.webkit.launch()
    errors = []

    def client(browser, index, width, theme):
        p = browser.new_page(viewport=dict(width=width, height=800), is_mobile=True, has_touch=True,
                             color_scheme=theme, service_workers='block', reduced_motion='reduce')
        p.set_default_timeout(12000)
        p.on('pageerror', lambda e: errors.append(str(e)))
        p.add_init_script("localStorage.setItem('forever.gift.done','1')")
        install_mic(p)
        p.goto(base + '/#key=' + keys[index])
        p.locator('.splash-screen').wait_for(state='detached')
        p.locator('.tabbar').get_by_text('Чат', exact=True).click()
        p.locator('.voice-gesture').wait_for()
        return p

    a = client(chrome, 0, 390, 'dark')
    b = client(webkit, 1, 320, 'light')
    # Model a recorder that only supports WebM, including on Chromium builds with AAC.
    a.evaluate("""() => {
        const can = MediaRecorder.isTypeSupported.bind(MediaRecorder)
        MediaRecorder.isTypeSupported = fmt => fmt.startsWith('audio/webm') && can(fmt)
    }""")
    a.locator('.voice-gesture').press('Enter')
    a.locator('.hold-voice.locked').wait_for()
    a.wait_for_timeout(2200)
    with a.expect_request('**/api/media') as req:
        a.locator('.voice-gesture').press('Enter')
    assert req.value.headers['content-type'] == 'audio/webm'
    audio = b.locator('.voice audio')
    audio.wait_for(state='attached')
    a.locator('.row .st.read').wait_for()
    expect(a.locator('.st.read path')).to_have_attribute('fill', 'currentColor')
    assert not a.locator('.st.heard').count()
    # Reject only the original object URL. The replacement must actually play.
    original = audio.evaluate("""el => {
        const native = el.play.bind(el), original = el.src
        el.play = () => el.src === original
            ? Promise.reject(new DOMException('unsupported', 'NotSupportedError')) : native()
        return original
    }""")
    b.locator('.voice-play').tap()
    b.wait_for_function("document.querySelector('.voice audio')?.currentTime > .1")
    assert audio.evaluate('el => el.src') != original
    assert audio.evaluate("""async el => {
        const res = await fetch(el.src)
        const pcm = new Int16Array(await res.arrayBuffer(), 44)
        return res.headers.get('content-type') === 'audio/wav' &&
            pcm.length > 24000 && pcm.some(n => Math.abs(n) > 100)
    }""")
    a.locator('.st.heard').wait_for()
    b.locator('.voice-play').tap()
    assert audio.evaluate('el => el.paused')
    print('WebM fallback plays in WebKit, pauses and sends a receipt')

    photo = a.evaluate("""() => {
        const c = document.createElement('canvas'), ctx = c.getContext('2d')
        c.width=640; c.height=480
        const gradient = ctx.createLinearGradient(0,0,640,480)
        gradient.addColorStop(0,'#51367a'); gradient.addColorStop(1,'#ffb5a3')
        ctx.fillStyle=gradient; ctx.fillRect(0,0,640,480)
        ctx.fillStyle='#ffedde'; ctx.beginPath(); ctx.arc(400,280,84,0,2*Math.PI); ctx.fill()
        ctx.fillStyle='#483466'; ctx.fillRect(0,329,640,151)
        return c.toDataURL().split(',')[1]
    }""")
    file = dict(name='sunset.png', mimeType='image/png', buffer=base64.b64decode(photo))
    def attach(files):
        a.locator('.attach-btn').click()
        a.locator('.attach-menu input').first.set_input_files(files)
        expect(a.locator('.thumb img')).to_have_count(len(files))

    attach([file])
    a.locator('textarea').first.fill('Какой закат!')
    with a.expect_response('**/api/messages') as res:
        a.get_by_role('button', name='Отправить', exact=True).click()
    message = res.value.json()['message']
    assert message['kind'] == 'photo' and message['mediaId'] and message['text'] == 'Какой закат!'
    a.locator('.thumb').wait_for(state='detached')
    for p in (a, b):
        bubble = p.locator('.captioned-photo')
        bubble.locator('.photo-bubble img').wait_for()
        expect(bubble.locator('.photo-caption .text')).to_have_text('Какой закат!')
        expect(bubble.locator('.meta')).to_have_count(1)
        expect(p.locator('.row-wrap')).to_have_count(2)
        assert bubble.evaluate("""el => {
            const box = el.getBoundingClientRect()
            const img = el.querySelector('.photo-bubble img').getBoundingClientRect()
            const caption = el.querySelector('.photo-caption').getBoundingClientRect()
            return el.scrollWidth <= el.clientWidth + 1 &&
                Math.abs(box.left - img.left) < 1 && Math.abs(box.right - img.right) < 1 &&
                Math.abs(box.top - img.top) < 1 && Math.abs(caption.top - img.bottom) < 1
        }""")
        if os.getenv('MEDIA_SHOTS'):
            p.wait_for_timeout(450)
            p.screenshot(path=os.path.join(os.environ['MEDIA_SHOTS'], 'out.png' if p == a else 'in.png'))
    a.locator('.photo-caption .text').click()
    a.locator('.menu-preview .menu-photo').wait_for()
    a.locator('.action-list').get_by_text('Изменить').click()
    a.locator('textarea').first.fill('Закат у моря')
    a.get_by_role('button', name='Сохранить изменение').click()
    expect(b.locator('.photo-caption .text')).to_have_text('Закат у моря')
    b.reload()
    b.locator('.splash-screen').wait_for(state='detached')
    if b.locator('.tabbar').count():
        b.locator('.tabbar').get_by_text('Чат', exact=True).click()
    expect(b.locator('.photo-caption .text')).to_have_text('Закат у моря')
    audio.wait_for(state='attached')
    audio.evaluate("""el => {
        const play = el.play.bind(el)
        el.play = () => {
            el.play = play
            return Promise.reject(new DOMException('gesture required', 'NotAllowedError'))
        }
    }""")
    b.locator('.voice-play').tap()
    expect(b.locator('.voice-hint')).to_have_text('Нажми ещё раз')
    b.locator('.voice-play').tap()
    b.wait_for_function("document.querySelector('.voice audio')?.currentTime > .1")
    print('Photo and caption share one message, editing, reload and playback retry OK')
    attach([file, file])
    a.locator('textarea').first.fill('Ещё два снимка')
    a.get_by_role('button', name='Отправить', exact=True).click()
    expect(b.locator('.photo-bubble')).to_have_count(3)
    expect(b.locator('.row-wrap')).to_have_count(4)
    expect(b.locator('.media-only .photo-bubble')).to_have_count(1)
    expect(b.locator('.photo-caption .text').last).to_have_text('Ещё два снимка')
    assert not errors, errors
    print('Multiple photos, single caption on the last one OK')
    chrome.close()
    webkit.close()
