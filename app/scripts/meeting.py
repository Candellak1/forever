"""Loopback only. Two profiles, shared meeting date and automatic voice receipts."""
import io
import os
import wave
from playwright.sync_api import sync_playwright, expect
from history_fixture import server_for

silence = io.BytesIO()
with wave.open(silence, 'wb') as sound:
    sound.setparams((1, 2, 8000, 0, 'NONE', ''))
    sound.writeframes(bytes(32000))

voice = dict(id='sample', seq=1, author='b', kind='voice', text='', duration=2, mediaId='voice',
             createdAt=1700000000000, readBy=['a', 'b'], reactions={})
with server_for([voice]) as (base, keys), sync_playwright() as pw:
    browser = pw.webkit.launch() if os.getenv('WEBKIT') else pw.chromium.launch(executable_path=os.getenv('CHROME_BIN'))
    errors = []

    def client(index, width, theme):
        p = browser.new_page(viewport={'width': width, 'height': 820}, has_touch=True, is_mobile=True,
                             color_scheme=theme, service_workers='block')
        p.set_default_timeout(8000)
        p.on('pageerror', lambda e: errors.append(str(e)))
        p.route('**/api/media/voice*', lambda r: r.fulfill(content_type='audio/wav', body=silence.getvalue()))
        p.add_init_script("""localStorage.setItem('forever.gift.done','1')
            localStorage.setItem('forever.prefs', JSON.stringify({v:4,heard:false}))""")
        p.goto(base + '/#key=' + keys[index])
        p.locator('.splash-screen').wait_for(state='detached')
        p.locator('.home-counter:not(.empty)').wait_for()
        assert not p.locator('.meeting-chip').count()
        return p

    a, b = client(0, 320, 'light'), client(1, 390, 'dark')
    together = b.locator('.home-counter').inner_text()
    headers = {'x-forever-key': keys[0]}
    assert a.request.put(base + '/api/meeting', headers=headers, data={'date': '2030-02-31'}).status == 400
    a.locator('.tabbar').get_by_text('Планы').tap()
    a.locator('.meeting-row').tap()
    field = a.locator('.sheet-panel input[type=date]')
    date = a.evaluate("""() => {
        const d = new Date()
        d.setDate(d.getDate()+23)
        return [d.getFullYear(), d.getMonth()+1, d.getDate()].map(x=>String(x).padStart(2,'0')).join('-')
    }""")
    field.fill(date)
    a.get_by_role('button', name='Добавить отсчёт').tap()
    expect(b.locator('.meeting-chip')).to_have_text('23 дня до встречи')
    a.locator('.tabbar').get_by_text('Мы').tap()
    for p in (a, b):
        expect(p.locator('.meeting-chip')).to_have_text('23 дня до встречи')
        assert p.evaluate('document.documentElement.scrollWidth <= innerWidth')
        if os.getenv('SHOTS'):
            p.screenshot(path=os.environ['SHOTS'] + '/' + str(p.viewport_size['width']) + '.png')
    b.reload()
    b.locator('.splash-screen').wait_for(state='detached')
    b.locator('.meeting-chip').tap()
    edit = b.locator('.sheet-panel input[type=date]')
    assert edit.input_value() == date
    edit.fill(edit.get_attribute('min'))
    b.get_by_role('button', name='Сохранить', exact=True).tap()
    expect(a.locator('.meeting-chip')).to_have_text('Встреча сегодня')
    # Simulate waking on the following local day. The other profile stays on the meeting date.
    tomorrow = b.evaluate("new Date(new Date().setHours(36, 0, 0, 0)).toISOString()")
    b.clock.set_fixed_time(tomorrow)
    b.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    expect(b.locator('.meeting-chip')).to_have_count(0)
    expect(a.locator('.meeting-chip')).to_have_text('Встреча сегодня')
    a.locator('.meeting-chip').tap()
    a.get_by_role('button', name='Убрать отсчёт').tap()
    a.get_by_role('button', name='Убрать', exact=True).tap()
    for p in (a, b):
        expect(p.locator('.meeting-chip')).to_have_count(0)
        expect(p.locator('.home-counter')).to_have_count(1)
    expect(a.locator('.home-counter')).to_have_text(together)
    assert a.request.get(base + '/api/shared', headers=headers).json()['meetingDate'] is None
    print('Shared countdown, input validation, edit, reload, removal and unchanged anniversary OK')

    a.locator('.home-gear').tap()
    a.get_by_text('Эффекты на слова', exact=True).wait_for()
    assert not a.get_by_text('Сообщать о прослушивании').count()
    a.locator('.settings-screen').get_by_role('button', name='Назад').tap()
    for p in (a, b):
        p.locator('.tabbar').get_by_text('Чат').tap()
    b.locator('#m-sample').wait_for()
    assert not b.locator('#m-sample .heard').count()
    a.locator('#m-sample .voice-play').tap()
    b.locator('#m-sample .heard').wait_for()
    assert not errors, errors
    print('Voice receipt on playback with legacy disabled preference OK')
    browser.close()
