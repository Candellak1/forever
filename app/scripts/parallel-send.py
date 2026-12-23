"""Loopback only. Hold a real video request midway while both profiles send text."""
from http.client import HTTPConnection
import json
import os
from time import monotonic
from urllib.parse import urlsplit

from paired import button, pair, send
from synthetic_video import record_clip


def check_order(page):
    page.wait_for_function("document.querySelectorAll('.row-wrap').length === 5")
    page.locator('.video-bubble').wait_for()
    rows = page.locator('.row-wrap')
    assert 'Первое' in rows.nth(0).inner_text()
    assert 'Второе' in rows.nth(1).inner_text()
    assert 'Ответ' in rows.nth(2).inner_text()
    assert rows.nth(3).locator('.video-bubble').count() == 1
    assert 'Подпись' in rows.nth(4).inner_text()
    return rows.evaluate_all("rows => rows.map(el => el.id)")


with pair(webkit=bool(os.getenv('WEBKIT'))) as (a, b):
    mime, clip = record_clip(a)
    video = {'name': 'clip.' + mime.split('/')[1], 'mimeType': mime, 'buffer': clip}
    origin = urlsplit(a.url)
    assert origin.hostname == '127.0.0.1'
    connection = HTTPConnection(origin.hostname, origin.port, timeout=5)
    pending = []
    attempts = []

    def upload(route):
        req = route.request
        attempts.append(req.headers['x-forever-operation'])
        if len(attempts) > 1:
            return route.continue_()
        # WebKit does not always expose a Blob body to Playwright. Replay the
        # fixture on the first attempt. The browser sends the retry itself,
        # and the server rejects any difference in bytes or MIME type.
        data = clip
        connection.putrequest('POST', '/api/media')
        for header in ['x-forever-key', 'x-forever-operation', 'content-type']:
            connection.putheader(header, req.headers[header])
        connection.putheader('content-length', str(len(data)))
        connection.endheaders()
        mid = len(data) // 2
        connection.send(data[:mid])
        pending.append((route, data[mid:]))

    a.route('**/api/media', upload)
    try:
        a.locator('.attach-btn').click()
        a.locator('.attach-menu input').first.set_input_files(video)
        a.locator('.thumb video').wait_for()
        send(a, 'Подпись')
        deadline = monotonic() + 5
        while not pending and monotonic() < deadline:
            a.wait_for_timeout(50)
        assert len(pending) == 1
        start = monotonic()
        send(a, 'Первое')
        send(a, 'Второе')
        b.get_by_text('Второе', exact=False).last.wait_for()
        send(b, 'Ответ')
        a.get_by_text('Ответ', exact=False).last.wait_for()
        assert b.locator('.row-wrap').count() == 3
        assert 'Подпись' not in b.locator('.history').inner_text()
        print(mime, 'two texts and reply before last chunk, ms', round(1000 * (monotonic() - start)))
        route, tail = pending.pop()
        connection.send(tail)
        reply = connection.getresponse()
        assert reply.status == 200
        saved = json.loads(reply.read())['mediaId']
        # Lose the first response after storage and verify a single replay.
        with a.expect_response(lambda r: r.url.endswith('/api/media')) as retry:
            route.abort()
        assert retry.value.json()['mediaId'] == saved
        assert len(attempts) == 2 and attempts[0] == attempts[1]
        b.get_by_text('Подпись', exact=False).last.wait_for()
        ids = check_order(b)
        a.wait_for_function("ids => Array.from(document.querySelectorAll('.row-wrap'), el => el.id).join() === ids.join()", arg=ids)
        assert check_order(a) == ids
        b.locator('.video-bubble').click()
        b.wait_for_function("document.querySelector('.viewer-stage video')?.currentTime > 0")
        b.keyboard.press('Escape')
        for page in [a, b]:
            page.reload()
            page.locator('.splash-screen').wait_for(state='detached')
            page.locator('.tabbar').get_by_text('Чат', exact=True).click()
            assert check_order(page) == ids
        print('caption after video, lost response, playback and matching histories after reload OK')
    finally:
        connection.close()

    if not os.getenv('WEBKIT'):
        # Offline sends (and their captions) must still replay in input order.
        a.unroute('**/api/media')
        a.context.set_offline(True)
        a.wait_for_function('!navigator.onLine')
        send(a, 'Без сети один')
        a.locator('.attach-btn').click()
        a.locator('.attach-menu input').last.set_input_files(
            {'name': 'demo.txt', 'mimeType': 'text/plain', 'buffer': b'fixture'})
        a.locator('.thumb').first.wait_for()
        send(a, 'Описание файла')
        send(a, 'Без сети два')
        a.wait_for_function("document.querySelectorAll('.row-wrap').length===9")
        assert b.locator('.row-wrap').count() == 5
        a.context.set_offline(False)
        b.wait_for_function("document.querySelectorAll('.row-wrap').length===9")
        for page in [a, b]:
            rows = page.locator('.row-wrap').all_text_contents()
            expected = ['Без сети один', 'demo.txt', 'Описание файла', 'Без сети два']
            assert all(text in row for text, row in zip(expected, rows[5:], strict=True))
        print('offline text, file, caption and second text delivered in input order')
