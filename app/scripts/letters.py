"""Loopback test of sealed letters. Synthetic microphone, two temporary profiles."""
import os
from playwright.sync_api import sync_playwright, expect
from history_fixture import server_for
from fake_voice import install_mic

with server_for([]) as (base, keys), sync_playwright() as pw:
    browser = pw.webkit.launch() if os.getenv('WEBKIT') else pw.chromium.launch(executable_path=os.getenv('CHROME_BIN'))
    errors = []

    def client(index, width, theme):
        p = browser.new_page(viewport=dict(width=width, height=800), has_touch=True, is_mobile=True,
                             color_scheme=theme, service_workers='block', reduced_motion='reduce')
        p.set_default_timeout(10000)
        p.on('pageerror', lambda error: errors.append(str(error)))
        p.add_init_script("localStorage.setItem('forever.gift.done','1')")
        install_mic(p)
        p.goto(base + '/#key=' + keys[index])
        p.locator('.splash-screen').wait_for(state='detached')
        p.locator('button.pulse-row').first.wait_for()
        return p

    a, b = client(0, 320, 'light'), client(1, 396, 'dark')
    downloads = []
    b.on('request', lambda r: downloads.append(r.url) if '/api/media/' in r.url else None)
    a.locator('.tabbar').get_by_text('Любовь', exact=True).click()
    b.locator('.tabbar').get_by_text('Чат', exact=True).click()
    submit = a.locator('.letter-write .pill-btn')
    record = a.locator('.letter-write .memory-record')
    for caption in ['Текст внутри конверта', '']:
        a.locator('.openwhen-card').click()
        expect(submit).to_be_disabled()
        assert a.evaluate('!!window.testMic && navigator.mediaDevices.getUserMedia === testMic')
        if caption:
            record.click()
            a.get_by_label('Отменить запись').click()
            assert not a.evaluate('fakeMic.active')
            expect(submit).to_be_disabled()
            a.locator('.letter-text textarea').fill(caption)
        record.click()
        a.get_by_text('Завершить', exact=True).wait_for()
        expect(submit).to_be_disabled()
        a.wait_for_timeout(1200)
        a.get_by_text('Завершить', exact=True).click()
        a.locator('.letter-write audio').wait_for()
        assert not a.evaluate('fakeMic.active')
        assert a.locator('.letter-write').evaluate('el=>el.scrollWidth <= el.clientWidth')
        before = len(downloads)
        with a.expect_response(lambda r: r.url.endswith('/api/messages') and r.request.method=='POST') as sent:
            submit.click()
        data = sent.value.json()['message']
        assert data['mediaId'] and data['text'] == caption
        for p in (a, b):
            p.locator('.gesture-overlay').wait_for(state='detached')
        envelope = b.locator('#m-'+data['id']+' .gesture-inline')
        envelope.wait_for()
        if caption:
            assert caption not in b.locator('body').inner_text()
        assert len(downloads) == before
        envelope.click()
        player = b.locator('.letter-paper audio')
        player.wait_for()
        assert player.evaluate('el=>el.paused')
        assert len(downloads) == before+1
        if caption:
            expect(b.locator('.letter-paper-text')).to_have_text(caption)
        else:
            expect(b.locator('.letter-paper-text')).to_have_count(0)
        player.evaluate('el=>{window.letterAudio=el;el.muted=true;return el.play()}')
        b.wait_for_function('letterAudio.currentTime > 0')
        b.locator('.letter-paper .quiet-link').click()
        b.wait_for_function('!letterAudio.isConnected && letterAudio.paused')
        print('Recorded, sealed, played and stopped:', 'mixed' if caption else 'voice only')
    b.reload()
    b.locator('.splash-screen').wait_for(state='detached')
    b.locator('.tabbar').get_by_text('Любовь', exact=True).click()
    b.locator('.openwhen-card').click()
    expect(b.locator('.letter-row')).to_have_count(2)
    b.locator('.letter-row').first.click()
    b.locator('.letter-paper audio').wait_for()
    assert not errors, errors
    browser.close()
    print('Reopened from Love after reload OK')
