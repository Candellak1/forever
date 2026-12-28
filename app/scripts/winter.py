"""Private gift smoke test. Run after npm run build on loopback with synthetic profiles."""
import os
import time
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from history_fixture import server_for
from fake_voice import install_mic
from synthetic_video import record_clip

with server_for([]) as (base, keys), sync_playwright() as pw:
    browser = pw.webkit.launch(executable_path=os.getenv('WEBKIT_BIN')) if os.getenv('WEBKIT') else pw.chromium.launch(executable_path=os.getenv('CHROME_BIN'))
    page = browser.new_page(viewport=dict(width=360, height=780), has_touch=True, is_mobile=True, service_workers='block')
    page.set_default_timeout(12000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.add_init_script("localStorage.setItem('forever.gift.done','1')")
    install_mic(page)
    page.goto(base + '/#key=' + keys[0])

    def api(who, path, method='GET', body=None):
        return page.request.fetch(base + '/api/' + path, method=method, headers={'x-forever-key': keys[who]}, data=body)

    def click(label):
        page.get_by_role('button', name=label, exact=True).click()

    assert api(1, 'admin/winter').status == 403
    assert api(1, 'winter').json()['gift'] is None
    page.locator('.splash-screen').wait_for(state='detached')
    click('Настройки')
    click('Управление Forever')
    click('Открыть мастерскую')
    editor = page.locator('.ny-editor')
    editor.locator('summary').first.click()
    mime, clip = record_clip(page)
    picture = (Path(__file__).parents[1] / 'src/app/winter/cabin.webp').read_bytes()
    editor.locator('input[type=file]').first.set_input_files([
        dict(name='1.webp', mimeType='image/webp', buffer=picture),
        dict(name='2.webm', mimeType=mime, buffer=clip)])
    expect(editor.locator('.ny-edit-shot')).to_have_count(2)
    editor.get_by_label('Масштаб видео').fill('135')
    for index in range(1, 4):
        editor.locator('summary').nth(index).click()
    for i, value in enumerate(['1\n2', '3', '4', '5']):
        editor.locator('details:not(:first-of-type) textarea').nth(i).fill(value)
    editor.get_by_label('Заголовок на фоне салюта').fill('Тестовый заголовок')
    editor.get_by_label('Фраза под заголовком').fill('Раз. Два. ♾️')
    editor.locator('summary').filter(has_text='Наш год').click()
    editor.get_by_label('История ·').fill('Раз.\nДва. | Три.')
    editor.get_by_label('Вместе с какого дня').fill('2026-12-30')
    notes = editor.locator('details').nth(1).locator('textarea')
    notes.fill('1\n---\n2\n\n3')
    click('Посмотреть баночку')
    expect(page.locator('.ny-slip')).to_have_text('1')
    page.locator('.ny-jar').tap()
    assert page.locator('.ny-slip').text_content() == '2\n\n3'
    click('Предыдущая записка')
    expect(page.locator('.ny-slip')).to_have_text('1')
    page.locator('.ny-note').tap()
    page.locator('.ny-note').tap()
    page.locator('.ny-tree').wait_for()
    page.locator('.ny .ny-close').click()
    notes.fill('1\n2')
    click('Посмотреть «Наш год»')
    pane = page.locator('.ny-window')
    expect(pane).to_have_attribute('data-phase', 'frozen')
    expect(page.locator('.ny-window-copy')).to_be_hidden()
    click('Стереть иней')
    expect(pane).to_have_attribute('data-phase', 'open')
    expect(page.locator('.ny-window-copy')).to_have_text('Раз.')
    click('Следующая фраза')
    expect(pane).to_have_attribute('data-phase', 'frozen')
    box = pane.bounding_box()
    page.mouse.move(box['x'] + 45, box['y'] + 110)
    page.mouse.down()
    page.mouse.move(box['x'] + 180, box['y'] + 130, steps=6)
    expect(pane).to_have_attribute('data-phase', 'wiping')
    page.mouse.up()
    expect(pane).to_have_attribute('data-phase', 'open')
    expect(page.locator('.ny-year-steps button').nth(1)).to_have_attribute('aria-current', 'step')
    expect(page.locator('.ny-window-copy em')).to_have_text('Три.')
    click('Следующая фраза')
    click('Стереть иней')
    expect(page.locator('.ny-window strong')).to_have_text('2')
    expect(page.locator('.ny-window-copy')).to_contain_text('дня вместе')
    click('Сначала')
    expect(page.locator('.ny-window-copy')).to_have_text('Раз.')
    click('Страница 3')
    click('Стереть иней')
    page.locator('.ny-window').tap()
    page.locator('.ny-tree').wait_for()
    page.locator('.ny .ny-close').click()
    page.locator('.ny').wait_for(state='detached')
    click('Записать голосовое')
    page.wait_for_timeout(1200)
    click('Завершить')
    editor.locator('.ny-voice').wait_for()
    letter = editor.locator('details').filter(has_text='Письмо, голос и музыка').locator('textarea')
    letter.fill('Строка для проверки. ' * 70)
    click('Посмотреть письмо')
    page.locator('.ny-envelope').tap()
    track = page.locator('.ny-letter .ny-voice audio')
    track.wait_for(state='attached')
    assert track.evaluate('el => el.paused')
    page.locator('.ny-letter .ny-voice button').click()
    page.wait_for_function("!document.querySelector('.ny-letter audio').paused")
    original = track.element_handle()
    click('Дальше')
    assert original.evaluate('el => el.isConnected')
    click('Предыдущая страница')
    page.locator('.ny .ny-close').click()
    page.locator('.ny-tree').wait_for()
    page.locator('.ny .ny-close').click()
    page.locator('.ny').wait_for(state='detached')
    assert original.evaluate('el => el.paused')
    letter.fill('3')
    click('Предпросмотр подарка')
    page.locator('.ny-door').click()
    click('Наши кадры')
    page.locator('.ny-open-photo img').wait_for()
    click('Открыть фото на весь экран')
    click('Приблизить фото')
    click('Вернуть масштаб')
    page.keyboard.press('Escape')
    expect(page.locator('.ny-photo-view')).to_have_count(0)
    expect(page.locator('.ny-row span')).to_have_text('1 / 2')
    click('Следующий кадр')
    film = page.locator('.ny-stack video')
    film.wait_for()
    assert film.evaluate('v => !v.controls')
    page.wait_for_function("""() => {
      const c = document.querySelector('.ny-stack .ny-film-backdrop')
      return c && c.width <= 160 && c.getContext('2d').getImageData(1,1,1,1).data[3] > 0
    }""")
    page.wait_for_function("() => document.querySelector('.ny-stack video')?.ended")
    expect(page.locator('.ny-row span')).to_have_text('2 / 2')
    assert film.evaluate('v => v.paused && !v.controls && v.currentTime > 0')
    page.locator('.ny-film-open').tap()
    page.wait_for_function("() => {const v = document.querySelector('.ny-stack video'); return v.controls && !v.paused}")
    page.locator('.ny .ny-close').click()
    page.locator('.ny-tree').wait_for()
    click('Две звезды')
    wish = page.locator('.ny-wish textarea')
    expect(page.locator('.ny-wish .ny-gold')).to_be_disabled()
    wish.fill('Предпросмотр')
    page.locator('.ny-wish .ny-link').tap()
    click('Две звезды')
    expect(wish).to_have_value('Предпросмотр')
    click('Загадать желание')
    click('Дальше')
    expect(page.locator('.ny-wishes article')).to_have_count(0)
    click('Узнать сейчас')
    expect(page.locator('.ny-wishes p')).to_have_text(['4', 'Предпросмотр'])
    page.locator('.ny-wish-heart').tap()
    page.locator('.ny-tree').wait_for()
    page.locator('.ny .ny-close').click()
    assert api(0, 'admin/winter').json()['draft'] == {}
    editor.get_by_label('Вместе с предыдущим фото').check()
    editor.get_by_label('Заголовок альбома').fill('Альбом')
    editor.get_by_label('Пустой снимок на 2027 год').fill('2027')
    click('Посмотреть альбом')
    expect(page.locator('.ny-row span')).to_have_text('1 / 1')
    click('Включить видео')
    expect(page.locator('.ny-exposure[data-active=true] video')).to_be_visible()
    click('Открыть снимок на 2027 год')
    expect(page.locator('.ny-new-print figcaption')).to_have_text('2027')
    click('Сначала')
    expect(page.locator('.ny-row span')).to_have_text('1 / 1')
    click('Открыть снимок на 2027 год')
    page.locator('.ny-close-print').tap()
    page.locator('.ny-tree').wait_for()
    page.locator('.ny .ny-close').click()
    click('Сохранить черновик')
    expect(editor.get_by_role('status')).to_have_text('Сохранено в черновиках')
    draft = api(0, 'admin/winter').json()['draft']
    assert draft['voice'] and not draft['scheduled'] and len(draft['album']) == 2
    assert draft['album'][1]['zoomPercent'] == 135 and 'zoomPercent' not in draft['album'][0]
    assert draft['album'][1]['paired'] and draft['albumFuture'] == '2027'
    assert draft['yearLines'] == ['Раз.', 'Два. | Три.'] and draft['yearStart'] == '2026-12-30'
    assert api(1, 'winter').json()['gift'] is None
    assets = [draft['voice']] + [shot['mediaId'] for shot in draft['album']]
    for mid in assets:
        assert api(0, 'media/' + mid).ok
        assert api(1, 'media/' + mid).status == 404
        assert api(0, 'admin/files/' + mid, 'DELETE').status == 409
    draft.update(openAt=int(time.time()*1000)+1200, scheduled=True)
    assert api(0, 'admin/winter', 'PUT', draft).ok
    assert api(1, 'winter').json()['gift'] is None
    assert api(1, 'winter/wish', 'POST', dict(wish='6')).status == 403
    time.sleep(1.3)
    gift = api(1, 'winter').json()['gift']
    assert gift['wish'] == '' and 'wishes' not in gift and 'reply' not in gift
    assert api(0, 'winter/wish', 'POST', dict(wish='6')).status == 403
    assert api(1, 'winter/wish', 'POST', dict(wish='  ')).status == 400
    assert api(1, 'winter/wish', 'POST', dict(wish='x' * 501)).status == 400
    page.reload()
    click('Память')
    page.locator('.ny-memory').click()
    click('Открыть дверь')
    click('Две звезды')
    expect(page.locator('.ny-inner')).to_contain_text('Твоя звезда уже горит')
    owner = page
    for mid in assets:
        assert api(1, 'media/' + mid).ok
    # Automatic steps must leave all personal media and the wish under user control.
    page = browser.new_page(viewport=dict(width=375, height=812), has_touch=True, is_mobile=True, service_workers='block')
    page.set_default_timeout(15000)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.add_init_script("localStorage.setItem('forever.gift.done','1')")
    page.goto(base + '/#key=' + keys[1])
    click('Открыть дверь')
    for toy in ('Наши кадры', 'Наш год', 'Записки', 'Письмо'):
        click(toy)
        if toy == 'Записки':
            expect(page.locator('.ny-slip')).to_have_text('1')
            click('Достать записку')
            expect(page.locator('.ny-slip')).to_have_text('2')
            click('Сначала')
            expect(page.locator('.ny-slip')).to_have_text('1')
            page.locator('.ny-note').tap()
            expect(page.locator('.ny-slip')).to_have_text('2')
            page.locator('.ny-jar').tap()
        elif toy == 'Письмо':
            page.locator('.ny-envelope').wait_for()
            page.wait_for_timeout(4200)
            expect(page.locator('.ny-paper')).to_have_count(0)
            click('Снять печать')
            expect(page.locator('.ny-paper p')).to_have_text('3')
            assert page.locator('.ny-voice audio').evaluate('el => el.paused')
            page.locator('.ny-signature').tap()
        else:
            page.locator('.ny-inner > .ny-link').last.click()
    click('Две звезды')
    expect(page.locator('.ny-wishes')).to_have_count(0)
    expect(owner.locator('.ny-wish textarea')).to_have_count(0)
    page.locator('.ny textarea').fill('6')
    click('Загадать желание')
    click('Узнать сейчас')
    expect(page.locator('.ny-wishes p')).to_have_text(['4', '6'])
    expect(owner.locator('.ny-wishes p')).to_have_text(['4', '6'])
    assert page.locator('.ny-wishes h3').all_text_contents() == owner.locator('.ny-wishes h3').all_text_contents()
    page.wait_for_timeout(4800)
    expect(page.locator('.ny-wishes')).to_be_visible()
    page.locator('.ny-inner > .ny-gold').filter(has_text='Вернуться к ёлке').click()
    page.locator('.ny-tree').wait_for()
    # Wait past the old 2.95 s auto-open delay. Unlocking is not viewing.
    page.wait_for_timeout(3600)
    house = page.locator('.ny-toy[aria-label="Наш домик"]')
    expect(house).to_be_visible()
    expect(house).to_have_attribute('aria-pressed', 'false')
    assert set(house.get_attribute('class').split()) == {'ny-toy'}
    expect(page.locator('.ny-toy.lit')).to_have_count(5)
    expect(page.locator('.ny-hold')).to_have_count(0)
    house.tap()
    page.locator('.ny-hold').wait_for()
    expect(page.locator('.ny-farewell')).to_have_text('5')
    page.locator('.ny-hold').click(delay=1750)
    expect(page.locator('.ny-final h2')).to_have_text('Тестовый заголовок')
    expect(page.locator('.ny-declaration')).to_have_text('Раз. Два.')
    expect(page.locator('.ny-declaration').get_by_role('img', name='Бесконечность')).to_be_visible()
    click('В наш дом')
    page.locator('.ny').wait_for(state='detached')
    assert api(1, 'winter/wish', 'POST', dict(wish='6')).ok
    assert api(1, 'winter/wish', 'POST', dict(wish='7')).status == 409
    assert 'reply' not in api(0, 'admin/winter').json()['draft']
    for who in (0, 1):
        assert api(who, 'winter').json()['gift']['wishes'] == ['4', '6']
    assert not errors, errors
    browser.close()
    print('Winter gift editor, preview, timed delivery, media access and immediate mutual reveal passed')
