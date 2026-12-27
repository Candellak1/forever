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
    for index in range(1, 4):
        editor.locator('summary').nth(index).click()
    for i, value in enumerate(['1\n2', '3', '4', '5']):
        editor.locator('textarea').nth(i).fill(value)
    click('Записать голосовое')
    page.wait_for_timeout(1200)
    click('Завершить')
    editor.locator('.ny-voice').wait_for()
    click('Предпросмотр подарка')
    page.locator('.ny-door').click()
    click('Наши кадры')
    page.locator('.ny-stack img').wait_for()
    click('Следующий кадр')
    page.locator('.ny-stack video').wait_for()
    page.locator('.ny .ny-close').click()
    page.locator('.ny-tree').wait_for()
    page.locator('.ny .ny-close').click()
    assert api(0, 'admin/winter').json()['draft'] == {}
    click('Сохранить черновик')
    expect(editor.get_by_role('status')).to_have_text('Сохранено в черновиках')
    draft = api(0, 'admin/winter').json()['draft']
    assert draft['voice'] and not draft['scheduled'] and len(draft['album']) == 2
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
    assert api(1, 'winter').json()['gift']['wish'] == ''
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
        if toy == 'Письмо':
            expect(page.locator('.ny-paper p')).to_have_text('3')
            assert page.locator('.ny-voice audio').evaluate('el => el.paused')
        page.locator('.ny-inner > .ny-link').last.click()
    click('Две звезды')
    page.locator('.ny textarea').fill('6')
    click('Запечатать желание')
    page.locator('.ny-hold').wait_for()
    page.locator('.ny-hold').click(delay=1750)
    click('В наш дом')
    page.locator('.ny').wait_for(state='detached')
    assert api(1, 'winter/wish', 'POST', dict(wish='6')).ok
    assert api(1, 'winter/wish', 'POST', dict(wish='7')).status == 409
    assert 'reply' not in api(0, 'admin/winter').json()['draft']
    assert api(0, 'winter').json()['gift']['sealed']
    assert not errors, errors
    browser.close()
    print('Winter gift editor, preview, timed delivery, media access and capsule passed')
