"""Shared albums and moods with synthetic media on loopback. Run after npm run build."""
import base64
import io
import os
import wave
from uuid import uuid4

from playwright.sync_api import sync_playwright, expect
from history_fixture import server_for
from fake_voice import install_mic
from synthetic_video import record_clip

with server_for([]) as (base, keys), sync_playwright() as pw:
    browser = pw.webkit.launch(executable_path=os.getenv('WEBKIT_BIN')) if os.getenv('WEBKIT') else pw.chromium.launch(executable_path=os.getenv('CHROME_BIN'))
    errors = []

    def client(index, width, theme):
        p = browser.new_page(viewport=dict(width=width, height=800), has_touch=True, is_mobile=True,
                             color_scheme=theme, service_workers='block')
        p.set_default_timeout(10000)
        p.on('pageerror', lambda error: errors.append(str(error)))
        p.add_init_script("localStorage.setItem('forever.gift.done','1')")
        install_mic(p)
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
    a.get_by_role('button', name='Новый альбом').click()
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

    a.get_by_role('button', name='Ещё воспоминание').click()
    picker.set_input_files([photo, photo, video, audio, photo])
    expect(a.locator('.memory-shot img')).to_have_count(3)
    a.wait_for_function("""() => [...document.querySelectorAll('.memory-shot img')].every(img =>
        img.naturalWidth > 0 && img.naturalWidth <= 288 && img.naturalHeight === img.naturalWidth)""")
    a.get_by_label('Убрать фото 2').click()
    a.locator('.memory-form textarea').fill('Летний день')
    a.get_by_role('button', name='Период').click()
    a.get_by_label('Начало', exact=True).fill('2024-07-12')
    a.get_by_label('Конец', exact=True).fill('2024-07-11')
    expect(save).to_be_disabled()
    a.get_by_label('Конец', exact=True).fill('2024-07-19')
    assert a.locator('.memory-form').evaluate('el => el.scrollWidth <= el.clientWidth')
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
    expect(b.locator('.memory-grid .stack .polaroid-date')).to_contain_text('19 июля')
    b.locator('.memory-grid .polaroid', has_text='Летний день').click()
    expect(b.locator('.memory-viewer .polaroid-date')).to_contain_text('12')
    expect(b.locator('.carousel-slide')).to_have_count(4)
    b.wait_for_function("document.querySelector('.carousel-slide img')?.naturalWidth > 0")
    fullscreen = b.locator('.media-viewer')
    photo_button = b.get_by_role('button', name='Открыть фото на весь экран')
    photo_button.click()
    b.wait_for_function("document.querySelector('.viewer-stage img')?.naturalWidth > 0")
    assert fullscreen.evaluate('el => el.clientWidth === innerWidth && el.clientHeight === innerHeight')
    expect(fullscreen.locator('.viewer-title b')).to_have_text('Летний день')
    expect(fullscreen.locator('.viewer-title span')).to_contain_text('19 июля')
    assert fullscreen.locator('a[download]').get_attribute('href') == b.locator('.carousel-slide img').first.get_attribute('src')
    counter = fullscreen.locator('.viewer-gallery span')
    prev_photo = fullscreen.get_by_role('button', name='Предыдущее фото')
    next_photo = fullscreen.get_by_role('button', name='Следующее фото')
    expect(counter).to_have_text('1 / 2')
    expect(prev_photo).to_be_disabled()
    first_url = fullscreen.locator('img').get_attribute('src')
    next_photo.click()
    expect(counter).to_have_text('2 / 2')
    expect(next_photo).to_be_disabled()
    b.wait_for_function("document.querySelector('.viewer-stage img')?.naturalWidth > 0")
    last_url = fullscreen.locator('img').get_attribute('src')
    assert first_url != last_url and last_url == fullscreen.locator('a[download]').get_attribute('href')
    expect(b.locator('.memory-player')).to_have_count(0)
    b.keyboard.press('ArrowLeft')
    expect(counter).to_have_text('1 / 2')
    expect(fullscreen.locator('img')).to_have_attribute('src', first_url)
    b.keyboard.press('ArrowRight')
    expect(counter).to_have_text('2 / 2')
    prev_photo.click()
    expect(counter).to_have_text('1 / 2')
    fullscreen.get_by_role('button', name='Закрыть').click()
    fullscreen.wait_for(state='detached')
    expect(b.locator('.memory-viewer')).to_be_visible()
    for kind in ['video', 'audio']:
        b.locator('.carousel-arrow.next').click()
        player = b.locator('.memory-player ' + kind)
        player.wait_for()
        assert player.evaluate('el => el.paused')
        player.evaluate('el => {window.lastPlayer=el; el.muted=true; return el.play()}')
        b.wait_for_function('lastPlayer.currentTime > 0')
        if kind == 'video':
            b.wait_for_function('lastPlayer.currentTime >= 0.3')
            b.get_by_role('button', name='Открыть видео на весь экран').click()
            b.wait_for_function("document.querySelector('.viewer-stage video')?.currentTime > lastPlayer.currentTime + 0.2")
            assert player.evaluate('el => el.paused')
            position = fullscreen.locator('video').evaluate('el => {el.pause(); return el.currentTime}')
            b.keyboard.press('Escape')
            fullscreen.wait_for(state='detached')
            assert player.evaluate('el => el === lastPlayer && el.paused')
            b.wait_for_function('time => Math.abs(lastPlayer.currentTime - time) < 0.12', arg=position)
            expect(b.locator('.carousel-dots i:nth-child(2)')).to_have_class('on')
        else:
            expect(b.locator('.memory-expand')).to_have_count(0)
    b.locator('.carousel-arrow.next').click()
    b.wait_for_function('lastPlayer.paused && !lastPlayer.isConnected')
    b.wait_for_function("document.querySelector('.carousel-slide:last-child img')?.naturalWidth > 0")
    photo_button.click()
    fullscreen.wait_for()
    expect(counter).to_have_text('2 / 2')
    prev_photo.click()
    expect(counter).to_have_text('1 / 2')
    b.go_back()
    fullscreen.wait_for(state='detached')
    expect(b.locator('.carousel-dots i:first-child')).to_have_class('on')
    b.wait_for_function("document.querySelector('.carousel-track').scrollLeft < 1")
    print('Fullscreen photo navigation, video, close, Escape, Back and slide position OK')
    print('Mixed album, persisted order, manual playback, slide cleanup OK')

    b.get_by_role('button', name='Дополнить альбом').click()
    expect(b.locator('.memory-shot:not(.add)')).to_have_count(4)
    expect(b.get_by_label('Начало', exact=True)).to_have_value('2024-07-12')
    b.locator('.memory-form input[type=file]').set_input_files([video, photo])
    expect(b.locator('.memory-shot:not(.add)')).to_have_count(6)
    b.get_by_label('Конец', exact=True).fill('2024-08-03')
    b.get_by_role('button', name='Сохранить изменения').click()
    b.locator('.memory-form').wait_for(state='detached')
    expect(a.locator('.polaroid-count')).to_have_text('6')
    expect(a.locator('.memory-grid .polaroid')).to_have_count(2)
    a.reload()
    a.locator('.splash-screen').wait_for(state='detached')
    memory(a)
    a.locator('.memory-grid .stack').click()
    expect(a.locator('.carousel-slide')).to_have_count(6)
    expect(a.locator('.memory-viewer .polaroid-date')).to_contain_text('августа')
    a.get_by_role('button', name='Дополнить альбом').click()
    a.get_by_role('button', name='Один день').click()
    save.click()
    expect(b.locator('.memory-grid .stack .polaroid-date')).not_to_contain_text('августа')
    expect(b.locator('.polaroid-count')).to_have_text('6')
    print('Second album, date range, partner additions, reload and single day OK')

    def post(index, path, body, mime_type='application/json'):
        return a.request.post(base+'/api/'+path, headers={'x-forever-key':keys[index], 'content-type':mime_type}, data=body)

    private = post(0, 'media', audio['buffer'], audio['mimeType']).json()['mediaId']
    for bad in [dict(date='2024-02-31'), dict(date='2024-02-28', endDate='2024-02-30'),
                dict(date='2024-12-03', endDate='2024-12-01')]:
        assert post(0, 'memories', dict(opId=str(uuid4()), text='test', **bad)).status == 400
    entry = post(0, 'memories', dict(opId=str(uuid4()), text='test', date='2023-12-31')).json()['memory']
    def amend(**values):
        return a.request.patch(base+'/api/memories/'+entry['id'], headers={'x-forever-key':keys[1]},
                               data=dict(revision=0, **values))
    assert amend(opId=str(uuid4()), mediaIds=[private]).status == 400
    change = dict(opId=str(uuid4()), endDate='2024-01-03')
    updated = amend(**change).json()['memory']
    assert updated['endDate'] == change['endDate'] and updated['author'] == entry['author']
    assert amend(**change).json()['memory'] == updated
    assert amend(opId=str(uuid4()), text='old').status == 409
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
