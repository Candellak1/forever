"""After npm run build, run with Python Playwright. Only loopback and generated profiles."""
import argparse
import os
from pathlib import Path

from playwright.sync_api import sync_playwright
from history_fixture import ROOT, server_for

PROBE = """
localStorage.setItem('forever.gift.done', '1')
window.WebSocket = class extends WebSocket {
  constructor(url) {
    super(url)
    window.socket = this
  }
}
window.pages = []
window.reads = window.sorts = window.shared = 0
const sort = Array.prototype.sort
Array.prototype.sort = function(...args) {
  if (this.length > 300) sorts++
  return sort.apply(this, args)
}
const observer = new MutationObserver(() => {
  if (!document.getElementById('m-last')) return
  window.latest ??= performance.now() - start
  const status = document.querySelector('.chat-head .who span')
  if (status && !status.textContent.trim()) {
    window.full = performance.now() - start
    observer.disconnect()
  }
})
observer.observe(document, {subtree:true, childList:true, characterData:true})
const original = window.fetch
window.fetch = async (url, opts) => {
  if (url === '/api/shared') shared++
  if (url === '/api/read') reads++
  if (!String(url).startsWith('/api/messages?')) return original(url, opts)
  window.start ??= performance.now()
  pages.push(url)
  const response = await original(url, opts)
  if (pages.length === window.hold) await new Promise(resolve => window.release = resolve)
  return response
}
"""


def history(count):
    return [dict(id='last' if i == count else f'm{i}', seq=i, opId=f'fixture-{i}', author='b',
                 kind='text', text=f'Строка {i}', createdAt=1700000000000 + i * 60000,
                 reactions={}, readBy=['a', 'b']) for i in range(1, count + 1)]


def client(browser, base, key, hold=0):
    page = browser.new_page(viewport={'width': 375, 'height': 812}, service_workers='block')
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.set_default_timeout(25000)
    page.add_init_script(f'window.hold={hold};' + PROBE)
    page.goto(f'{base}/?chat=1#key={key}')
    page.locator('#m-last').wait_for()
    return page, errors


def measure(browser, count, root):
    with server_for(history(count), root) as (base, keys):
        page, errors = client(browser, base, keys[0])
        page.wait_for_function('window.full > 0')
        result = page.evaluate("""() => {
          const sizes = performance.getEntriesByType('resource')
            .filter(r => r.name.includes('/api/messages?')).map(r => r.decodedBodySize)
          return {firstBytes:sizes[0], maxBytes:Math.max(...sizes), pages:pages.length,
            latestDOMms:Math.round(latest), syncedMs:Math.round(full), sorts}
        }""")
        print(count, result, flush=True)
        assert not errors, errors
        page.close()


def check(browser, interrupt):
    rows = history(5013)
    rows[0].update(text='Раннее совпадение', pinned=True)
    rows[1]['hiddenFor'] = ['a']
    rows[2]['readBy'] = ['b']
    rows[-1]['readBy'] = ['b']
    rows[-1]['replyTo'] = 'm1'
    rows[100:150] = [dict(m, text='🌙' * 4000) for m in rows[100:150]]
    with server_for(rows) as (base, keys):
        page, errors = client(browser, base, keys[0], 3 if interrupt else 2)
        def api(path, method='GET', data=None, user=0):
            r = page.request.fetch(base + '/api/messages' + path, method=method, data=data,
                                   headers={'x-forever-key':keys[user]})
            assert r.ok, r.status
            return r.json()

        page.wait_for_function('!!window.release')
        page.locator('.splash-screen').wait_for(state='detached')
        assert page.evaluate('reads === 0 && shared === 1')
        assert page.evaluate('pages[1].endsWith("before=4629")')
        if interrupt:
            page.evaluate('socket.close()')
            page.wait_for_function('socket.readyState === 3')
            api('/last', 'PATCH', {'text':'Правка без сети'}, 1)
            page.wait_for_function('window.full > 0')
            page.evaluate('release()')
            assert page.evaluate('pages[2] === pages[3] && pages.at(-1).includes("after=5013&")')
            assert 'Правка без сети' in page.locator('#m-last').inner_text()
        else:
            api('/m4629', 'PATCH', {'text':'Свежая правка'}, 1)
            page.locator('.history').dispatch_event('wheel')
            page.locator('.history').evaluate('el => el.scrollTop -= 250')
            page.wait_for_function('!!document.querySelector(".to-new")')
            page.wait_for_timeout(350)
            anchor = page.locator('#m-m5005')
            y = anchor.bounding_box()['y']
            assert 100 < y < 730, y
            page.evaluate("window.row = document.getElementById('m-last'); release()")
            page.wait_for_function('window.full > 0')
            page.wait_for_timeout(450)
            assert page.evaluate("row === document.getElementById('m-last')")
            assert abs(anchor.bounding_box()['y'] - y) < 3, (y, anchor.bounding_box())
        page.wait_for_function('reads === 1')
        assert page.locator('#m-last').count() == 1
        assert 'Раннее совпадение' in page.locator('#m-last .reply-quote').inner_text()
        page.locator('.pinned-bar').click()
        page.locator('#m-m1').wait_for()
        assert 'Раннее совпадение' in page.locator('#m-m1').inner_text()
        assert not page.locator('#m-m2').count()
        page.get_by_role('button', name='Ещё').click()
        page.get_by_text('Поиск по чату').click()
        page.locator('input[type=search]').fill('Правка без сети' if interrupt else 'Свежая правка')
        page.locator('.search-hit').wait_for()
        assert page.locator('.chat-search-count').inner_text() == '1 из 1'
        assert page.evaluate('reads') == 1
        # The unchanged delta after visibility recovery must not sort the history again.
        page.wait_for_timeout(400)
        before = page.evaluate('[sorts, pages.length]')
        page.evaluate("for(let i=0;i<2;i++) document.dispatchEvent(new Event('visibilitychange'))")
        page.wait_for_function('n => pages.length > n', arg=before[1])
        page.wait_for_timeout(300)
        assert page.evaluate('[sorts,pages.length]') == [before[0], before[1]+1]
        # A missed foreground event is recovered even when the socket stayed open.
        page.evaluate('window.receive = socket.onmessage; socket.onmessage = null')
        api('/m1', 'PATCH', {'text':'После возврата'}, 1)
        page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
        page.wait_for_function("document.querySelector('.pinned-bar').innerText.includes('После возврата')")
        page.evaluate('() => { socket.onmessage = receive }')
        legacy = api('?after=0')
        assert len(legacy['messages']) == len(rows)
        assert page.request.get(base + '/api/messages?pages=1&before=99999',
                                headers={'x-forever-key':keys[0]}).status == 400
        for after in (0, 1000):
            # A nonzero cursor must still return edits to very old messages.
            parts, cursor = [], ''
            while True:
                batch = api(f'?after={after}&pages=1' + cursor)
                parts[:0] = batch['messages']
                if not batch['before']:
                    break
                cursor = '&before=' + str(batch['before'])
            assert parts == [m for m in legacy['messages'] if m['seq'] > after]
            assert parts[0]['text'] == 'После возврата'
        parts = legacy['messages']
        assert set(parts[1]) == {'id', 'hidden', 'seq'}
        assert 'a' in parts[2]['readBy'] and 'a' in parts[-1]['readBy']
        assert not errors, errors
        print('resume' if interrupt else 'live edit and scroll', 'OK', page.evaluate('pages'))
        page.close()


if __name__ == '__main__':
    args = argparse.ArgumentParser()
    args.add_argument('--measure', type=int, nargs='+')
    args.add_argument('--root', type=Path, default=ROOT)
    options = args.parse_args()
    with sync_playwright() as pw:
        browser = pw.webkit.launch() if os.getenv('WEBKIT') else pw.chromium.launch(executable_path=os.getenv('CHROME_BIN'))
        if options.measure:
            for n in options.measure:
                measure(browser, n, options.root)
        else:
            for interrupted in (False, True):
                check(browser, interrupted)
        browser.close()
