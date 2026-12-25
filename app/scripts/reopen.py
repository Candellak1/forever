"""Reopen while the session is stalled. Synthetic profiles and loopback only."""
import os
from playwright.sync_api import sync_playwright
from history_fixture import server_for

rows = [dict(id=f'item{i}', seq=i, author='b', kind='text', text=f'Запись {i}',
             createdAt=1700000000000 + i * 60000, reactions={}, readBy=['b']) for i in range(1, 4)]
rows[2]['hiddenFor'] = ['a']

with server_for(rows) as (base, keys), sync_playwright() as pw:
    webkit = bool(os.getenv('WEBKIT'))
    browser = pw.webkit.launch() if webkit else pw.chromium.launch(executable_path=os.getenv('CHROME_BIN'))
    page = browser.new_page(viewport={'width': 390, 'height': 820}, has_touch=True,
                            is_mobile=True, service_workers='block')
    page.set_default_timeout(9000)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.add_init_script("""
        if (location.protocol === 'http:') localStorage.setItem('forever.gift.done', '1')
        const original = window.fetch
        window.reads = 0
        window.fetch = async (url, opts) => {
            if (url === '/api/session' && sessionStorage.sleep)
                await new Promise(resolve => window.wake = resolve)
            if (url === '/api/read') reads++
            return original(url, opts)
        }
    """)
    if webkit:
        # Desktop WebKit reports zero even with Playwright touch events enabled.
        page.add_init_script("Object.defineProperty(navigator, 'maxTouchPoints', {value:5})")
    else:
        page.add_init_script("""window.pulses = []
            Object.defineProperty(navigator, 'vibrate', {value:p => (pulses.push(p), true)})""")
    page.goto(base + '/#key=' + keys[0])
    counter = page.locator('.home-counter:not(.empty)')
    date = counter.inner_text()
    page.locator('.splash-screen').wait_for(state='detached')
    heart = page.locator('[data-home-heart]')
    switch = page.locator('.heart-switch[switch]')
    heart.tap()
    if webkit:
        assert switch.count() and switch.evaluate('e => e.checked && e.switch')
        print('Direct WebKit switch tap OK', switch.bounding_box())
    else:
        heart.click(delay=400)
        assert page.evaluate('pulses.filter(Array.isArray).length') == 2
        print('Tap and hold vibration requests OK')
    page.locator('.home-gear').tap()
    page.get_by_text('Тактильный отклик', exact=True).tap()
    page.wait_for_function('!JSON.parse(localStorage["forever.prefs"]).haptics')
    page.evaluate('sessionStorage.sleep = "1"')
    page.goto('about:blank')
    headers = {'x-forever-key': keys[1]}
    api = base + '/api/messages'
    assert page.request.patch(api + '/item1', headers=headers, data={'text': 'Правка'}).ok
    assert page.request.delete(api + '/item2?scope=all', headers=headers).ok
    assert page.request.post(api, headers=headers, data={'opId': 'resume-test', 'text': 'Новое сообщение'}).ok

    page.goto(base + '/')
    page.wait_for_function('!!window.wake')
    assert counter.inner_text() == date
    page.locator('.splash-screen').wait_for(state='detached')
    heart.tap()
    assert not switch.count()
    page.locator('.tabbar').get_by_text('Чат').tap()
    status = page.locator('.chat-head .who span').first
    history = page.locator('.history')
    history.get_by_text('Запись 2', exact=False).first.wait_for()
    assert 'Запись 1' in history.inner_text() and 'Запись 3' not in history.inner_text()
    assert 'обновление' in status.inner_text() and page.evaluate('reads') == 0
    if not webkit:
        assert page.evaluate('pulses.length') == 0
    print('Saved date, preview, disabled haptics, no premature reads OK')
    page.locator('.field textarea').fill('Из очереди')
    page.get_by_role('button', name='Отправить', exact=True).tap()
    history.get_by_text('Из очереди', exact=False).first.wait_for()
    page.wait_for_timeout(350)
    page.goto(base + '/?chat=1')
    page.wait_for_function('!!window.wake')
    history.get_by_text('Из очереди', exact=False).first.wait_for()
    assert 'Запись 1' in history.inner_text() and page.evaluate('reads') == 0
    page.evaluate('wake()')
    history.get_by_text('Новое сообщение', exact=False).first.wait_for()
    page.wait_for_function('reads > 0')
    text = history.inner_text()
    assert 'Запись' not in text and text.count('Правка') == text.count('Новое сообщение') == 1
    assert 'обновление' not in status.inner_text()
    page.wait_for_function('!document.querySelector(".history [id^=m-local-]")')
    assert history.inner_text().count('Из очереди') == 1
    print('Reconciliation after edit, delete, queued and new message OK')
    page.wait_for_timeout(350)
    page.goto(base + '/?chat=1#key=' + keys[1])
    page.wait_for_function('!!window.wake')
    page.locator('.splash-screen').wait_for(state='detached')
    assert 'обновление' in status.inner_text() and not history.locator('.row-wrap').count()
    assert not errors, errors
    print('Separate profile OK')
    browser.close()
