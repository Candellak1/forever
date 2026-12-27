"""Private message bookmarks on two profiles and a second device. Run after npm run build."""
import os
from playwright.sync_api import expect, sync_playwright
from history_fixture import server_for

rows = [dict(id=f'm{i}', seq=i, author='b', kind='text', text=f'Запись {i}',
             createdAt=1700000000000 + i * 60000, readBy=['a', 'b'], reactions={})
        for i in range(1, 801)]
rows[-2].update(kind='gesture', gesture='openwhen', text='Текст внутри письма', topic='нужна поддержка')
rows[-1]['pinned'] = True


def favorites(page):
    page.locator('.calls [aria-label="Ещё"]').tap()
    page.locator('.call-list').get_by_text('Избранное', exact=True).tap()
    page.locator('.favorites').wait_for()


with server_for(rows) as (base, keys), sync_playwright() as pw:
    browser = pw.webkit.launch() if os.getenv('WEBKIT') else pw.chromium.launch(executable_path=os.getenv('CHROME_BIN'))
    errors = []

    def client(index, width):
        p = browser.new_page(viewport=dict(width=width, height=760), service_workers='block', is_mobile=True, has_touch=True)
        p.set_default_timeout(12000)
        p.on('pageerror', lambda error: errors.append(str(error)))
        p.add_init_script("localStorage.setItem('forever.gift.done','1')")
        p.goto(base + '/?chat=1#key=' + keys[index])
        p.locator('.splash-screen').wait_for(state='detached')
        p.locator('#m-m800').wait_for()
        return p

    a, other = client(0, 320), client(0, 390)

    def api(index, method, path, data=None, status=200):
        res = a.request.fetch(base + '/api/' + path, method=method, headers={'x-forever-key': keys[index]}, data=data)
        assert res.status == status, (path, res.status)
        return res.json()

    def ids(index):
        return api(index, 'POST', 'session', {})['favorites']['ids']

    favorites(other)
    other.locator('.favorites-empty').wait_for()
    a.locator('#m-m800 .bubble').tap()
    a.locator('.action-list').get_by_text('В избранное', exact=True).tap()
    expect(other.locator('.favorite-text')).to_have_text('Запись 800')
    assert ids(0) == ['m800'] and ids(1) == []
    expect(a.locator('.pinned-bar')).to_contain_text('Запись 800')
    api(0, 'PUT', 'messages/m800/favorite', {'saved': True})
    api(0, 'PUT', 'messages/m799/favorite', {'saved': True})
    api(0, 'PUT', 'messages/m1/favorite', {'saved': True})
    expect(other.locator('.favorite-row')).to_have_count(3)
    assert 'Текст внутри письма' not in other.locator('.favorites').inner_text()
    print('Personal list, sync, idempotency, pin and sealed letter OK')

    a.reload()
    a.locator('.splash-screen').wait_for(state='detached')
    a.locator('.tabbar').get_by_text('Чат', exact=True).tap()
    a.locator('.pinned-bar').wait_for()
    favorites(a)
    expect(a.locator('.favorite-row')).to_have_count(3)
    assert a.locator('.favorites').evaluate('el => el.scrollWidth <= el.clientWidth')
    a.locator('.favorite-link').first.tap()
    a.locator('.favorites').wait_for(state='detached')
    expect(a.locator('#m-m1')).to_be_in_viewport()
    api(1, 'PATCH', 'messages/m1', {'text': 'Обновлённая запись'})
    expect(other.locator('.favorite-text').first).to_have_text('Обновлённая запись')
    other.locator('.favorite-row .icon-btn').first.tap()
    expect(other.locator('.favorite-row')).to_have_count(2)
    expect(a.locator('#m-m1')).to_contain_text('Обновлённая запись')
    print('Reload, jump to old message, edit and unbookmark OK')

    api(1, 'PUT', 'messages/m800/favorite', {'saved': True})
    api(0, 'DELETE', 'messages/m800?scope=me')
    assert ids(0) == ['m799'] and ids(1) == ['m800']
    api(0, 'PUT', 'messages/m800/favorite', {'saved': True}, status=404)
    api(1, 'DELETE', 'messages/m799?scope=all')
    expect(other.locator('.favorites-empty')).to_be_visible()
    api(0, 'PUT', 'messages/m799/favorite', {'saved': True}, status=404)
    assert not errors, errors
    print('Independent removal, deleted and hidden messages OK')
    browser.close()
