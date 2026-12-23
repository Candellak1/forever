"""Measure reading 100 incoming messages in a 10k history on a disposable server."""
from contextlib import contextmanager
import json
import os
from pathlib import Path
import socket
import subprocess
import tempfile

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
COUNT = 10_000
UNREAD = 100
PROBE = """
localStorage.setItem('forever.gift.done', '1')
window.WebSocket = class extends WebSocket {
  constructor(url) {
    const target = new URL(url)
    if (window.legacy) target.searchParams.delete('readBatch')
    super(target)
    window.chatSocket = this
  }
}
window.measure = () => {
  const sort = Array.prototype.sort
  const report = window.report = {sorts:0, events:0, receipts:0, longFrames:0, ms:0}
  const ids = new Set()
  Array.prototype.sort = function(...args) {
    if (this.length === 10000) report.sorts++
    return sort.apply(this, args)
  }
  const receive = chatSocket.onmessage
  chatSocket.onmessage = function(event) {
    receive.call(this, event)
    const data = JSON.parse(event.data)
    if (data.type !== 'update' && data.type !== 'read-batch') return
    report.events++
    for (const m of data.messages ?? [data.message]) {
      if (m.readBy.includes('a')) ids.add(m.id)
    }
    report.receipts = ids.size
    report.ms = Math.round(performance.now() - start)
  }
  const start = performance.now()
  let prev = start
  function frame() {
    const now = performance.now()
    if (now - prev > 50) report.longFrames++
    prev = now
    if (report.receipts < 100 || now < start + report.ms + 400) requestAnimationFrame(frame)
    else window.finished = true
  }
  requestAnimationFrame(frame)
  document.querySelector('.tabbar .badge').closest('button').click()
}
"""


@contextmanager
def server_for(messages):
    with tempfile.TemporaryDirectory() as folder:
        with socket.socket() as sock:
            sock.bind(('127.0.0.1', 0))
            port = sock.getsockname()[1]
        env = dict(PATH=os.environ['PATH'], FOREVER_DATA=folder, FOREVER_HOST='127.0.0.1', PORT=str(port))
        subprocess.run(['node', 'server/setup.mjs'], cwd=ROOT, env=env, stdout=subprocess.DEVNULL, check=True)
        profiles = json.loads((Path(folder) / 'links.json').read_text())
        (Path(folder) / 'db.json').write_text(json.dumps(dict(seq=len(messages), messages=messages, media={})))
        server = subprocess.Popen(['node', 'server/index.mjs'], cwd=ROOT, env=env, stdout=subprocess.PIPE)
        try:
            assert server.stdout.readline() and server.poll() is None
            yield f'http://127.0.0.1:{port}', [profile['key'] for profile in profiles]
        finally:
            server.terminate()
            server.wait(timeout=5)


def run(browser, legacy):
    messages = [
        dict(id=f'test{i}', seq=i, author='b', kind='text', text=f'Строка {i}',
             createdAt=1700000000000 + i * 60000, reactions={},
             readBy=['b'] if i > COUNT - UNREAD else ['a', 'b'])
        for i in range(1, COUNT + 1)
    ]
    with server_for(messages) as (base, keys):
        page = browser.new_page(viewport={'width': 375, 'height': 812}, service_workers='block')
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.set_default_timeout(15000)
        page.add_init_script('window.legacy=' + json.dumps(legacy) + ';' + PROBE)
        if not os.getenv('WEBKIT'):
            session = page.context.new_cdp_session(page)
            session.send('Emulation.setCPUThrottlingRate', {'rate': 4})
        page.goto(f'{base}/#key={keys[0]}')
        page.locator('.splash-screen').wait_for(state='detached')
        page.locator('.tabbar .badge').wait_for()
        assert page.locator('.tabbar .badge').inner_text() == str(UNREAD)
        page.wait_for_timeout(500)
        page.evaluate('measure()')
        page.wait_for_function('window.finished')
        report = page.evaluate('report')
        print('legacy' if legacy else 'default', report)
        assert report['receipts'] == UNREAD
        page.locator('.chat-head [aria-label="Назад"]').click()
        page.locator('.tabbar').wait_for()
        assert not page.locator('.tabbar .badge').count()
        assert not errors, errors
        page.close()
        return report


def mixed_clients(browser):
    # The long multibyte messages exercise the UTF-8 byte limit independently
    # of the message count. One record is hidden only from the reader.
    messages = [
        dict(id=f'row{i}', seq=i, author='b', kind='text', text='Т' * 4000 if i <= 10 else f'Тест {i}',
             createdAt=1700000000000 + i * 60000, reactions={}, readBy=['b'])
        for i in range(1, 271)
    ]
    messages[0]['hiddenFor'] = ['a']
    with server_for(messages) as (base, keys):
        errors = []

        def client(index, legacy=False):
            page = browser.new_page(viewport={'width': 375, 'height': 812}, service_workers='block')
            page.on('pageerror', lambda e: errors.append(str(e)))
            page.set_default_timeout(12000)
            page.add_init_script('window.legacy=' + json.dumps(legacy) + ';' + PROBE)
            page.goto(f'{base}/#key={keys[index]}')
            page.locator('.splash-screen').wait_for(state='detached')
            page.locator('.tabbar').wait_for()
            page.evaluate("""() => {
                const socket = chatSocket, receive = socket.onmessage
                window.updates = []
                socket.onmessage = function(event) {
                  const data = JSON.parse(event.data)
                  if (data.type === 'read-batch' || data.type === 'update') {
                    updates.push({type:data.type, bytes:new TextEncoder().encode(event.data).length,
                      rows:data.messages ?? [data.message]})
                  }
                  receive.call(this, event)
                  if (window.drop && data.type === 'read-batch') {
                    socket.onmessage = null
                    socket.close()
                  }
                }
            }""")
            return page

        def api(index, path, body, method='POST'):
            response = reader.request.fetch(f'{base}/api/{path}', method=method, data=body,
                                            headers={'x-forever-key': keys[index]})
            assert response.ok, response.status
            return response.json()

        reader = client(0)
        older = client(0, legacy=True)
        sender = client(1)
        for page in [reader, older]:
            assert page.locator('.tabbar .badge').inner_text() == '269'
        sender.locator('.tabbar').get_by_text('Чат', exact=True).click()
        sender.locator('#m-row270 .st').wait_for()
        # Hold the HTTP edit reply while a newer receipt arrives by WebSocket.
        sender.evaluate("""() => {
            const original = window.fetch
            window.fetch = async (url, opts) => {
              const response = await original(url, opts)
              if (opts?.method === 'PATCH') {
                await new Promise(resolve => window.finishEdit = resolve)
              }
              return response
            }
        }""")
        sender.locator('#m-row270 .bubble').click(button='right')
        sender.get_by_text('Изменить', exact=True).click()
        sender.locator('textarea').fill('Отложенная правка')
        sender.get_by_role('button', name='Сохранить изменение').click()
        sender.wait_for_function('!!window.finishEdit')
        reader.wait_for_function("updates.length === 1")
        reader.evaluate('window.drop = true')
        # Drop the first reader after one batch. The older client stays online.
        api(0, 'read', {'upTo': 271})
        sender.locator('#m-row270 .st.read').wait_for()
        api(1, 'messages/row270', {'text': 'Правка'}, 'PATCH')
        sender.wait_for_function("document.querySelector('#m-row270').innerText.includes('Правка')")
        sender.evaluate('finishEdit()')
        sender.wait_for_timeout(250)
        new = api(1, 'messages', {'text': 'Новое', 'opId': 'read-test-new'})['message']
        api(0, 'read', {'upTo': 271})  # idempotent retry, must not read the new arrival
        sender.locator('#m-row270 .st.read').wait_for()
        assert 'Правка' in sender.locator('#m-row270').inner_text()
        sender.locator('#m-' + new['id'] + ' .st:not(.read)').wait_for()
        frames = sender.evaluate("updates.filter(f => f.type === 'read-batch')")
        assert max(f['bytes'] for f in frames) <= 64 * 1024
        assert max(len(f['rows']) for f in frames) == 128
        rows = [m for f in frames for m in f['rows']]
        assert [m['id'] for m in rows] == [m['id'] for m in messages]
        assert all(m['readBy'] == ['b', 'a'] and 'hiddenFor' not in m for m in rows)
        assert rows[0]['text'] == 'Т' * 4000
        older.wait_for_function('updates.length === 272')
        assert older.evaluate("updates.every(f => f.type === 'update')")
        assert older.evaluate('Object.keys(updates[1].rows[0]).sort()') == ['hidden', 'id', 'seq']
        assert older.evaluate('updates[1].rows[0].hidden')
        reader.wait_for_function("updates.length === 2 && chatSocket.readyState === 1 && "
                                 "document.querySelector('.tabbar .badge')?.textContent === '1'")
        assert reader.evaluate('updates[1].rows.length') < 10
        assert reader.evaluate('Object.keys(updates[1].rows[0]).sort()') == ['hidden', 'id', 'seq']
        assert older.locator('.tabbar .badge').inner_text() == '1'
        # Reload from saved history, then check an ordinary single receipt.
        reader.reload()
        reader.locator('.splash-screen').wait_for(state='detached')
        assert reader.locator('.tabbar .badge').inner_text() == '1'
        reader.locator('.tabbar .badge').click()
        reader.locator('#m-row270').wait_for()
        assert 'Правка' in reader.locator('#m-row270').inner_text()
        assert reader.locator('#m-row269').count() == 1
        sender.locator('#m-' + new['id'] + ' .st.read').wait_for()
        assert sender.evaluate("updates.at(-1).type === 'update'")
        assert not errors, errors
        print('mixed clients, hidden message, limits, disconnect, delayed edit, new arrival and reload OK')
        for page in [reader, older, sender]:
            page.close()


def demo(browser):
    with server_for([]) as (base, _):
        page = browser.new_page(viewport={'width': 375, 'height': 812}, service_workers='block')
        page.add_init_script("""
        localStorage.setItem('forever.gift.done', '1')
        localStorage.setItem('forever.demo.chat', JSON.stringify(Array.from({length:100}, (_, i) => ({
          id:'m'+i, author:'b', kind:'text', text:'Тест '+i, createdAt:1700000000000+i,
          readBy:['b'], reactions:{}, status:'sent'
        }))))
        window.writes = 0
        const write = Storage.prototype.setItem
        Storage.prototype.setItem = function(key, value) {
          if (key === 'forever.demo.chat') window.writes++
          return write.call(this, key, value)
        }
        """)
        page.goto(base)
        page.locator('.splash-screen').wait_for(state='detached')
        page.locator('.tabbar .badge').click()
        page.locator('.history').wait_for()
        page.wait_for_function("JSON.parse(localStorage.getItem('forever.demo.chat')).every(m => m.readBy.includes('a'))")
        assert page.evaluate('writes') == 1
        print('demo: 100 receipts persisted in one write')
        page.close()


with sync_playwright() as pw:
    browser = pw.webkit.launch() if os.getenv('WEBKIT') else pw.chromium.launch(executable_path=os.getenv('CHROME_BIN'))
    for legacy in (True, False):
        result = run(browser, legacy)
        assert result['events'] == result['sorts'] == (UNREAD if legacy else 1)
    mixed_clients(browser)
    demo(browser)
    browser.close()
