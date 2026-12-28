"""One phone for the first showing, then a shared keepsake. Synthetic profiles only."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from history_fixture import server_for

defer = os.getenv('DEFER_WISHES') == '1'
launch = os.getenv('WINTER_LAUNCH', 'now')

def check_wishes(tab):
    if defer:
        expect(tab.locator('.ny-sealed time')).to_be_visible()
        expect(tab.locator('.ny-wishes')).not_to_contain_text('Звезда А')
        expect(tab.locator('.ny-wishes')).not_to_contain_text('Звезда Б')
    else:
        expect(tab.locator('.ny-wishes p')).to_have_text(['Звезда А', 'Звезда Б'])

with server_for([]) as (base, keys), sync_playwright() as pw:
    browser = (pw.webkit.launch(executable_path=os.getenv('WEBKIT_BIN')) if os.getenv('WEBKIT') else
               pw.chromium.launch(executable_path=os.getenv('CHROME_BIN')))
    errors = []

    def window(index):
        page = browser.new_page(viewport=dict(width=412, height=915), has_touch=True, is_mobile=True,
                                reduced_motion='reduce', service_workers='block')
        page.set_default_timeout(12000)
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.add_init_script("localStorage.setItem('forever.gift.done','1')")
        page.goto(base + '/#key=' + keys[index])
        page.locator('.splash-screen').wait_for(state='detached')
        return page

    page = window(0)
    guest = window(1)

    def api(who, path, body=None):
        return page.request.fetch(base + '/api/' + path, method='POST' if body else 'GET',
                                  headers={'x-forever-key': keys[who]}, data=body)

    def click(label, target=page):
        target.get_by_role('button', name=label, exact=True).click()

    click('Настройки')
    click('Управление Forever')
    headings = page.locator('.admin-block h2')
    expect(headings.first).to_contain_text('Новогодний подарок')
    expect(page.get_by_role('heading', name='Подарок', exact=True)).to_have_count(0)
    click('Открыть мастерскую')
    editor = page.locator('.ny-editor')
    for i in range(4):
        editor.locator('summary').nth(i).click()
    pictures = Path(__file__).parents[1] / 'src/app/winter'
    editor.locator('input[type=file]').first.set_input_files([pictures / 'cabin.webp', pictures / 'room.webp'])
    expect(editor.locator('.ny-edit-shot')).to_have_count(2)
    for i, value in enumerate(['Записка', 'Письмо', 'Звезда А', 'Финал']):
        editor.locator('details:not(:first-of-type) textarea').nth(i).fill(value)
    downloads = []
    page.on('request', lambda request: downloads.append(request.url) if request.method == 'GET' else None)
    if launch == 'now':
        click('Показать вместе на этом телефоне')
    else:
        arm = 'Показать при следующем открытии'
        click(arm)
        expect(page.get_by_text('Всё готово', exact=True)).to_be_visible()
        expect(page.locator('.ny, .ny-editor, .app-shell')).to_have_count(0)
        assert api(1, 'winter').json()['gift'] is None
        if launch == 'resume':
            click('Отменить показ')
            page.reload()
            click('Настройки')
            click('Управление Forever')
            click('Открыть мастерскую')
            click(arm)
            expect(page.get_by_text('Всё готово', exact=True)).to_be_visible()
            page.evaluate("""() => {
                Object.defineProperty(document, 'hidden', { value:true, configurable:true })
                document.dispatchEvent(new Event('visibilitychange'))
            }""")
            expect(page.get_by_text('Всё готово', exact=True)).to_have_count(0)
            expect(page.locator('.ny')).to_have_count(0)
            page.evaluate("delete document.hidden; document.dispatchEvent(new Event('visibilitychange'))")
        else:
            assert launch == 'reload'
            page.reload()
        expect(page.locator('.ny')).to_be_visible()
        expect(page.locator('.ny-editor, .app-shell, .splash-screen')).to_have_count(0)
        print(launch, 'private launch OK')
    click('Открыть дверь')
    expect(page.locator('.ny-sound')).to_have_attribute('aria-pressed', 'true')
    click('Музыка')
    click('Две звезды')
    page.locator('.ny textarea').fill('Звезда Б')
    click('Загадать желание')
    expect(page.locator('.ny-wish-options button')).to_have_count(2)
    expect(page.locator('.ny-wishes article')).to_have_count(0)
    click('Через год' if defer else 'Узнать сейчас')
    check_wishes(page)
    page.locator('.ny-inner > .ny-gold').last.click()
    draft = api(0, 'admin/winter').json()['draft']
    revision = draft['revision']
    files = [base + '/api/media/' + shot['mediaId'] for shot in draft['album']]
    assert downloads.count(files[0]) == 1 and files[1] not in downloads
    share = 'admin/winter/present'
    assert api(1, share, {'revision': revision}).status == 403
    assert api(0, share, {'revision': revision - 1}).status == 409
    assert api(0, share, {'revision': revision, 'reply': ' '}).status == 400
    # A joint showing is still private, even if either user reopens the app.
    assert not draft['scheduled']
    assert api(1, 'admin/winter').status == 403
    for who in [0, 1]:
        assert api(who, 'winter').json()['gift'] is None
        fresh = window(who)
        click('Память', fresh)
        expect(fresh.locator('.memory-gift')).to_have_count(1)
        expect(fresh.locator('.memory-gift')).to_contain_text('Первый подарок')
        expect(fresh.locator('.ny-memory, .ny')).to_have_count(0)
        fresh.context.close()
    print('Draft only in owner workshop, no gift in either Memory before archiving OK')
    click('Закрыть подарок')
    click('Продолжить показ')
    for name in ['Письмо', 'Записки', 'Наши кадры', 'Наш год']:
        click(name)
        page.locator('.ny-overlay').wait_for()
        if name == 'Наши кадры':
            photo = page.locator('.ny-open-photo img')
            photo.wait_for()
            src = photo.get_attribute('src')
            page.wait_for_function('url => performance.getEntriesByName(url).length > 0', arg=files[1])
            click('Следующий кадр')
            expect(photo).not_to_have_attribute('src', src)
            photo.wait_for()
            assert [downloads.count(url) for url in files] == [1, 1]
        page.locator('.ny .ny-close').click()
        page.locator('.ny-tree').wait_for()
    expect(page.locator('.ny-toy.lit')).to_have_count(5)
    page.locator('.ny-picker').tap()
    choice = page.locator('.ny-choice').filter(has_text='Наш домик')
    expect(choice).to_have_attribute('aria-pressed', 'false')
    choice.tap()
    page.locator('.ny-hold').wait_for()
    page.locator('.ny .ny-close').tap()
    page.locator('.ny-tree').wait_for()
    expect(page.locator('.ny-toy.lit')).to_have_count(6)
    click('Наш домик')
    page.locator('.ny-hold').click(delay=1750)
    assert api(1, 'winter').json()['gift'] is None
    click('Сохранить в Памяти')
    page.locator('.ny').wait_for(state='detached')
    if launch != 'now':
        page.reload()
        page.locator('.app-shell').wait_for()
        expect(page.locator('.ny, .ny-handoff')).to_have_count(0)
    for who in [0, 1]:
        gift = api(who, 'winter').json()['gift']
        assert gift['together']
        if defer:
            assert gift['wishesAt'] > gift['openAt'] and not gift['wish']
            assert 'reply' not in gift and 'wishes' not in gift
        else:
            assert gift['wishes'] == ['Звезда А', 'Звезда Б']
    if defer:
        assert not api(0, 'admin/winter').json()['draft']['wish']
        assert api(1, 'winter/wish', {'wish': 'Звезда Б'}).status == 409
        assert api(1, 'winter/wish', {'wish': 'Звезда Б', 'defer': True}).json() == {'wishesAt': gift['wishesAt']}
    assert api(0, share, {'revision': revision}).status == 409
    guest.reload()
    guest.locator('.splash-screen').wait_for(state='detached')
    guest.wait_for_timeout(1450)
    expect(guest.locator('.ny')).to_have_count(0)
    for tab in [page, guest]:
        click('Память', tab)
        expect(tab.locator('.memory-gift')).to_have_count(2)
        tab.locator('.ny-memory').click()
        click('Открыть дверь', tab)
        click('Две звезды', tab)
        check_wishes(tab)
    assert not errors, errors
    print('Shared-screen gift, privacy, two wishes and replay passed')
    browser.close()
