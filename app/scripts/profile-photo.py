"""Loopback only. Crop a synthetic photo, publish to a second profile and remove it."""
import base64
import os
from playwright.sync_api import sync_playwright, expect
from history_fixture import server_for


def client(browser, index, width, height):
    page = browser.new_page(viewport=dict(width=width, height=height), is_mobile=True, has_touch=True,
                            service_workers='block', reduced_motion='reduce')
    page.set_default_timeout(10000)
    page.add_init_script("localStorage.setItem('forever.gift.done','1')")
    page.goto(base + '/#key=' + keys[index])
    page.locator('.splash-screen').wait_for(state='detached')
    page.locator('.home-gear').wait_for()
    return page


def exercise(page, peer, portrait):
    # The upper/left third is red, the rest blue. At 2x we can crop into red alone.
    picture = page.evaluate("""portrait => {
        const c = document.createElement('canvas'), ctx = c.getContext('2d')
        c.width = portrait ? 1200 : 1800
        c.height = portrait ? 1800 : 1200
        ctx.fillStyle = 'blue'
        ctx.fillRect(0, 0, c.width, c.height)
        ctx.fillStyle = 'red'
        ctx.fillRect(0, 0, portrait ? 1200 : 600, portrait ? 600 : 1200)
        return c.toDataURL().split(',')[1]
    }""", portrait)
    photo = dict(name='test.png', mimeType='image/png', buffer=base64.b64decode(picture))
    uploads = []
    page.on('request', lambda r: uploads.append(r) if r.method == 'POST' and r.url.endswith('/api/media') else None)
    page.locator('.home-gear').click()
    picker = page.locator('.profile-photo-picker input')
    editor = page.locator('.avatar-editor')
    slider = editor.get_by_role('slider')
    picker.set_input_files(photo)
    expect(slider).to_be_enabled()
    editor.get_by_role('button', name='Увеличить').click()
    expect(slider).to_have_value('1.25')
    page.keyboard.press('Escape')
    expect(editor).to_have_count(0)
    expect(page.locator('.settings-screen')).to_be_visible()
    assert not uploads

    picker.set_input_files(photo)
    expect(slider).to_be_enabled()
    if page.context.browser.browser_type.name == 'chromium':
        area = editor.locator('.avatar-crop').bounding_box()
        touch = page.context.new_cdp_session(page)
        for event, distance in [('touchStart', 30), ('touchMove', 60), ('touchEnd', 0)]:
            points = [dict(x=area['x'] + area['width'] / 2 + sign * distance,
                           y=area['y'] + area['height'] / 2) for sign in (-1, 1)] if distance else []
            touch.send('Input.dispatchTouchEvent', dict(type=event, touchPoints=points))
        touch.detach()
        expect(slider).to_have_value('2')
    slider.fill('2')
    editor.get_by_text('Сбросить').click()
    expect(slider).to_have_value('1')
    slider.fill('2')
    area = editor.locator('.avatar-crop').bounding_box()
    x, y = area['x'] + 10, area['y'] + 10
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x + (0 if portrait else 2 * area['width']), y + (2 * area['height'] if portrait else 0), steps=6)
    page.mouse.up()
    previews = editor.locator('.avatar-previews img')
    expect(previews).to_have_count(2)
    for preview in previews.all():
        assert preview.evaluate('(img, axis) => parseFloat(img.style[axis]) === 0', 'top' if portrait else 'left')
    assert not uploads
    editor.get_by_text('Сохранить', exact=True).click()
    expect(editor).to_have_count(0)
    assert len(uploads) == 1 and uploads[0].headers['content-type'] == 'image/jpeg'
    page.locator('.settings-bar button').click()
    page.locator('.settings-screen').wait_for(state='detached')
    for tab, side in [(page, 'a'), (peer, 'b')]:
        avatar = tab.locator('.avatar-face.' + side + ' img')
        avatar.wait_for()
        assert avatar.evaluate("""async img => {
            await img.decode()
            const ctx = document.createElement('canvas').getContext('2d')
            ctx.drawImage(img, 0, 0, 4, 4)
            return img.naturalWidth === 512 && img.naturalHeight === 512
                && ctx.getImageData(2, 2, 1, 1).data[0] > 240
                && getComputedStyle(img).borderRadius === '50%'
        }""")
    peer.locator('.tabbar').get_by_text('Чат', exact=True).click()
    peer.locator('.head-avatar img').wait_for()
    expect(peer.locator('.head-avatar')).to_have_css('border-radius', '14px')
    peer.locator('.who-btn').click()
    peer.locator('.profile-avatar img').wait_for()
    peer.get_by_role('button', name='Назад к чату').click()
    peer.locator('.chat-profile').wait_for(state='detached')
    peer.get_by_role('button', name='Назад', exact=True).click()
    peer.locator('.avatar-face.b img').wait_for()
    page.reload()
    page.locator('.avatar-face.a img').wait_for()
    page.locator('.splash-screen').wait_for(state='detached')
    page.locator('.home-gear').click()
    page.get_by_text('Убрать фото', exact=True).click()
    expect(peer.locator('.avatar-face.b img')).to_have_count(0)
    expect(page.locator('.avatar-face.a img')).to_have_count(0)
    page.locator('.settings-bar button').click()
    page.locator('.settings-screen').wait_for(state='detached')


with server_for([]) as (base, keys), sync_playwright() as pw:
    chrome = pw.chromium.launch(executable_path=os.getenv('CHROME_BIN'))
    webkit = pw.webkit.launch()
    a = client(chrome, 0, 390, 844)
    b = client(webkit, 1, 320, 568)
    exercise(a, b, True)
    print('Chromium portrait, cancel, crop, sync and remove OK')
    exercise(b, a, False)
    print('WebKit landscape, cancel, crop, sync and remove OK')
    chrome.close()
    webkit.close()
