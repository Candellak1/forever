"""Full-screen gestures on loopback. Run after npm run build, WEBKIT=1 for WebKit."""
import os
from uuid import uuid4

from playwright.sync_api import sync_playwright
from history_fixture import server_for

signs = ['hug', 'kiss', 'heartbeat', 'hands', 'tulip', 'sun', 'letter', 'butterflies',
         'blanket', 'cheer', 'withyou', 'proud', 'forever', 'rainbow', 'thinking', 'cottage',
         'tea', 'miss', 'umbrella', 'flame', 'openwhen']
rows = [dict(id=f'm{i}', seq=i, author='b', kind='text', text=f'Строка {i}',
             createdAt=1700000000000 + i * 60000, readBy=['a', 'b'], reactions={})
        for i in range(1, 10001)]
rows[0]['pinned'] = True


def close(page):
    page.locator('.gesture-overlay').last.evaluate('el => el.click()')
    page.wait_for_function("!document.querySelector('.gesture-backdrop,.gesture-overlay')")


def check(page, received):
    page.wait_for_function("""() => {
      const current = [...document.querySelectorAll('.gesture-overlay')].at(-1)
      const bits = current?.querySelectorAll('.gesture-burst span')
      return bits?.length === 22 && [...bits].every(b => b.getAnimations().length === 2)
        && parseFloat(getComputedStyle(bits[0]).opacity) > 0
    }""")
    layer = page.locator('.gesture-overlay').last
    assert layer.locator('.gesture-big-from').count() == int(received)
    assert layer.locator('.gesture-stage .love-scene').count() == 1
    assert layer.locator('.gesture-shock i').count() == 3
    assert page.locator('.gesture-rays').count() == 1


with server_for(rows) as (base, keys), sync_playwright() as pw:
    browser = (pw.webkit.launch(executable_path=os.getenv('WEBKIT_BIN')) if os.getenv('WEBKIT') else
               pw.chromium.launch(executable_path=os.getenv('CHROME_BIN')))
    errors = []
    p = browser.new_page(viewport={'width': 375, 'height': 812}, device_scale_factor=3,
                         is_mobile=True, has_touch=True, service_workers='block', color_scheme='light')
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.set_default_timeout(10000)
    p.add_init_script("localStorage.setItem('forever.gift.done','1')")
    p.add_init_script("""localStorage.setItem('forever.love.pins', JSON.stringify(['hands']))""")
    p.goto(base + '/?chat=1#key=' + keys[0])
    p.locator('.pinned-bar').wait_for()
    p.locator('.splash-screen').wait_for(state='detached')

    def receive(sign):
        response = p.request.post(base + '/api/messages', headers={'x-forever-key': keys[1]},
                                  data=dict(kind='gesture', gesture=sign, text='Тест ' + sign,
                                            topic='тест', opId=str(uuid4())))
        assert response.ok
        phrase = 'Открой, когда тест' if sign == 'openwhen' else 'Тест ' + sign
        p.wait_for_function("""phrase => [...document.querySelectorAll('.gesture-big-phrase')]
          .at(-1)?.textContent === phrase""", arg=phrase)

    for i, sign in enumerate(signs):
        if i == 7:
            p.emulate_media(color_scheme='dark')
            p.wait_for_function("document.documentElement.dataset.theme === 'dark'")
        receive(sign)
        check(p, True)
        if sign not in ('hands', 'tea', 'miss', 'umbrella'):
            assert p.locator('.gesture-stage .love-scene').last.get_attribute('data-play') == 'true'
        if sign == 'withyou':
            assert p.locator('.gesture-big-title').last.text_content().split() == ['Я', 'с', 'тобой']
        if sign == 'hands':
            assert p.locator('.gesture-big-title').last.text_content().split() == ['Держу', 'за', 'руку']
        if sign == 'openwhen':
            assert 'Тест openwhen' not in p.locator('.gesture-overlay').text_content()
        if sign == 'hug':
            p.evaluate("window.light = document.querySelector('.gesture-rays')")
            receive('kiss')
            assert p.evaluate("light === document.querySelector('.gesture-rays')")
            check(p, True)
        close(p)
        if sign == 'umbrella':
            row = p.locator('.history .row').last
            row.scroll_into_view_if_needed()
            box = row.bounding_box()
            p.touchscreen.tap(370, box['y'] + box['height'] / 2)
            p.locator('.menu-preview').get_by_text('Тест umbrella', exact=True).wait_for()
            p.touchscreen.tap(4, 10)
            p.locator('.menu-layer').wait_for(state='detached')
        print(sign, 'OK')

    for via_home, title in [(False, 'Поцелуй'), (False, 'Я с тобой'), (True, 'Цветочек')]:
        if via_home:
            p.get_by_role('button', name='Назад', exact=True).first.click()
            p.locator('.love-btn').click()
            p.locator('.openwhen-card').click()
            p.locator('.letter-row').first.click()
            assert p.locator('.letter-paper-text').text_content() == 'Тест openwhen'
            p.locator('.letter-paper button').click()
            p.locator('.letter-reader').wait_for(state='detached')
            p.locator('.openwhen-tabs').get_by_text('Написать').click()
            p.locator('.letter-text textarea').fill('Тест исходящего письма')
            p.locator('.letter-write .pill-btn').click()
            check(p, False)
            assert 'Тест исходящего письма' not in p.locator('.gesture-overlay').text_content()
            close(p)
            p.locator('.love-sheet').wait_for(state='detached')
        else:
            p.locator('.love-shortcut').click()
        p.locator('.love-card-title').first.wait_for()
        titles = p.locator('.love-card-title').all_text_contents()
        assert len(titles) == len(set(titles)) == 15
        assert {'Всё будет хорошо', 'Думаю о тебе', 'Ты мой домик', 'Горжусь тобой'}.issubset(titles)
        assert not {'Чаёк', 'Скучаю', 'Под зонтом', 'Держу за руку', 'Сладких снов'}.intersection(titles)
        assert p.locator('.love-pinned .love-card-title').all_text_contents() == ['Я с тобой']
        p.locator('.love-card-title', has_text=title).first.click()
        if title == 'Я с тобой':
            phrase = p.locator('.love-preview textarea')
            assert phrase.input_value() == 'Даже на расстоянии я рядом с тобой ❤️'
            assert phrase.evaluate('el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight + 1')
            p.locator('.love-preview-art').click()
            phrase.fill('Тест подписи')
        p.locator('.love-actions .pill-btn').click()
        check(p, False)
        p.locator('.history').wait_for()
        if title == 'Я с тобой':
            assert p.locator('.gesture-big-phrase').last.text_content() == 'Тест подписи'
        close(p)
    p.locator('.gesture-inline').last.click()
    check(p, False)
    p.wait_for_function("!document.querySelector('.gesture-backdrop,.gesture-overlay')")
    p.emulate_media(reduced_motion='reduce')
    p.reload()
    p.locator('.splash-screen').wait_for(state='detached')
    p.locator('.tabbar').get_by_text('Чат', exact=True).click()
    p.locator('.pinned-bar').wait_for()
    for sign in ['withyou', 'rainbow', 'thinking', 'cottage']:
        receive(sign)
        assert p.locator('.gesture-burst,.gesture-rays,.gesture-shock').count() == 0
        assert p.locator('.gesture-stage .love-scene').last.evaluate('el => !el.getAnimations({subtree:true}).length')
        close(p)
    assert not errors, errors
    browser.close()
    print('Outgoing from chat and Love, replay, timeout, reduced motion OK')
