"""Shared albums and moods with synthetic media on loopback. Run after npm run build."""
import base64
import io
import os
import wave
from uuid import uuid4

from playwright.sync_api import sync_playwright, expect
from history_fixture import server_for
from synthetic_video import record_clip

with server_for([]) as (base, keys), sync_playwright() as pw:
    browser = pw.webkit.launch() if os.getenv('WEBKIT') else pw.chromium.launch(executable_path=os.getenv('CHROME_BIN'))
    errors = []

    def client(index, width, theme):
        p = browser.new_page(viewport=dict(width=width, height=800), has_touch=True, is_mobile=True,
                             color_scheme=theme, service_workers='block')
        p.set_default_timeout(10000)
        p.on('pageerror', lambda error: errors.append(str(error)))
        p.add_init_script("""localStorage.setItem('forever.gift.done','1')
          window.testMic = async () => {
            const ctx = new AudioContext()
            const out = ctx.createMediaStreamDestination()
            const osc = ctx.createOscillator()
            osc.connect(out)
            osc.start()
            window.fakeMic = out.stream
            return out.stream
          }
          Object.defineProperty(MediaDevices.prototype, 'getUserMedia', { value: window.testMic })""")
        p.goto(base + '/#key=' + keys[index])
        p.locator('.splash-screen').wait_for(state='detached')
        p.locator('button.pulse-row').first.wait_for()
        return p

    a, b = client(0, 320, 'light'), client(1, 396, 'dark')
    a.locator('button.pulse-row').first.click()
    expect(a.locator('.mood-tile')).to_have_count(21)
    for retired in ['Дурачусь', 'Хочу поцелуй', 'Нужна поддержка']:
        assert retired not in a.locator('.mood-grid').inner_text()
    assert a.locator('.mood-grid').evaluate('el => el.scrollWidth <= el.clientWidth')
    for label in ['Как хорошо, что ты есть', 'Переживаю', 'Хочу поддержки']:
        a.get_by_role('radio', name=label).click()
        b.locator('.pulse-row').get_by_text(label, exact=True).wait_for()
        a.locator('.mood-sheet').wait_for(state='detached')
        a.locator('button.pulse-row').first.click()
        expect(a.locator('.mood-tile.on').get_by_text(label, exact=True)).to_be_visible()
        expect(a.locator('.mood-tile.on')).to_be_in_viewport()
    a.locator('.mood-clear').click()
    b.locator('.pulse-row').get_by_text('Хочу поддержки').wait_for(state='detached')
    a.locator('.mood-sheet').wait_for(state='detached')
    print('21 moods, partner sync, active tile and clear OK')

    def memory(page):
        page.locator('.tabbar').get_by_text('Память', exact=True).click()
        page.locator('.memory-add').wait_for()

    memory(a)
    memory(b)
    mime, clip = record_clip(a)
    video = dict(name='clip.'+mime.split('/')[1], mimeType=mime, buffer=clip)
    png = a.evaluate("""() => {
      const c=document.createElement('canvas')
      c.getContext('2d').fillRect(0,0,100,100)
      return c.toDataURL().split(',')[1]
    }""")
    photo = dict(name='photo.png', mimeType='image/png', buffer=base64.b64decode(png))
    silence = io.BytesIO()
    with wave.open(silence, 'wb') as sound:
        sound.setparams((1, 2, 8000, 0, 'NONE', ''))
        sound.writeframes(bytes(64000))
    audio = dict(name='voice.wav', mimeType='audio/wav', buffer=silence.getvalue())
    picker = a.locator('.memory-form input[type=file]')
    save = a.locator('.memory-form .pill-btn')
    a.locator('.memory-add').click()
    assert a.evaluate('!!window.testMic && navigator.mediaDevices.getUserMedia === window.testMic')
    a.locator('.memory-record').click()
    a.get_by_text('Завершить', exact=True).wait_for()
    a.get_by_label('Отменить запись').click()
    assert not a.evaluate("fakeMic.active")
    expect(save).to_be_disabled()
    a.locator('.memory-record').click()
    a.get_by_text('Завершить', exact=True).wait_for()
    a.wait_for_timeout(1200)
    a.get_by_text('Завершить', exact=True).click()
    a.locator('.memory-review audio').wait_for()
    assert not a.evaluate('fakeMic.active')
    save.click()
    b.locator('.memory-grid .polaroid').first.click()
    b.locator('.memory-player audio').wait_for()
    b.locator('.viewer-actions .pill-btn').click()
    print('Recorded draft, cancel, track release and standalone voice OK')

    a.locator('.memory-add').click()
    picker.set_input_files([photo, photo, video, audio, photo])
    expect(a.locator('.memory-shot img')).to_have_count(3)
    a.get_by_label('Убрать фото 2').click()
    a.locator('.memory-form textarea').fill('Летний день')
    save.click()
    expect(b.locator('.memory-grid .polaroid')).to_have_count(2)
    a.locator('.memory-form').wait_for(state='detached')
    a.wait_for_function("""() => {
      const row = document.querySelector('.memory-grid .stack')?.getBoundingClientRect()
      return row && row.top >= 0 && row.bottom < document.querySelector('.tabbar').getBoundingClientRect().top
    }""")
    b.reload()
    b.locator('.splash-screen').wait_for(state='detached')
    memory(b)
    b.locator('.memory-grid .polaroid', has_text='Летний день').click()
    expect(b.locator('.carousel-slide')).to_have_count(4)
    b.wait_for_function("document.querySelector('.carousel-slide img')?.naturalWidth > 0")
    for kind in ['video', 'audio']:
        b.locator('.carousel-arrow.next').click()
        player = b.locator('.memory-player ' + kind)
        player.wait_for()
        assert player.evaluate('el => el.paused')
        player.evaluate('el => {window.lastPlayer=el; el.muted=true; return el.play()}')
        b.wait_for_function('lastPlayer.currentTime > 0')
    b.locator('.carousel-arrow.next').click()
    b.wait_for_function('lastPlayer.paused && !lastPlayer.isConnected')
    b.wait_for_function("document.querySelector('.carousel-slide:last-child img')?.naturalWidth > 0")
    print('Mixed album, persisted order, manual playback, slide cleanup OK')

    def post(index, path, body, mime_type='application/json'):
        return a.request.post(base+'/api/'+path, headers={'x-forever-key':keys[index], 'content-type':mime_type}, data=body)

    private = post(0, 'media', audio['buffer'], audio['mimeType']).json()['mediaId']
    assert post(1, 'memories', dict(opId=str(uuid4()), mediaId=private)).status == 400
    assert post(0, 'memories', dict(opId=str(uuid4()), mediaIds=list(map(str, range(11))))).status == 400
    message = post(0, 'messages', dict(opId=str(uuid4()), kind='voice', mediaId=private, duration=4))
    assert message.ok
    payload = dict(opId=str(uuid4()), mediaId=private, mediaKinds=['photo'])
    saved = post(1, 'memories', payload).json()['memory']
    assert saved['mediaKinds'] == ['audio']
    assert post(1, 'memories', payload).json()['memory'] == saved
    assert not errors, errors
    browser.close()
    print('Access, limit, chat reuse, trusted types and retry OK')
