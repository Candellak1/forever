"""Loopback only. Exercise a real upload using disposable profiles and track Blob URLs."""
from pathlib import Path
import json
import os
import socket
import subprocess
import tempfile
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
jpeg = subprocess.check_output(['node', '-e', """require('sharp')({
    create:{width:2048,height:1536,channels:3,background:'pink'}
}).jpeg().toBuffer().then(data=>process.stdout.write(data))"""], cwd=root)

with tempfile.TemporaryDirectory() as folder, sync_playwright() as pw:
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        port = sock.getsockname()[1]
    env = dict(PATH=os.environ['PATH'], FOREVER_DATA=folder, FOREVER_HOST='127.0.0.1', PORT=str(port))
    subprocess.run(['node','server/setup.mjs'], cwd=root, env=env, stdout=subprocess.DEVNULL, check=True)
    key = json.loads((Path(folder)/'links.json').read_text())[0]['key']
    server = subprocess.Popen(['node','server/index.mjs'],cwd=root,env=env,stdout=subprocess.PIPE)
    try:
        assert server.stdout.readline() and server.poll() is None
        browser = pw.webkit.launch() if os.getenv('WEBKIT') else pw.chromium.launch(executable_path=os.getenv('CHROME_BIN'))
        page = browser.new_page(viewport={'width':375,'height':812}, service_workers='block')
        errors=[]
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.set_default_timeout(12000)
        page.add_init_script("""localStorage.setItem('forever.gift.done','1')
        window.urls=new Set()
        const create = URL.createObjectURL, revoke=URL.revokeObjectURL
        URL.createObjectURL = blob => { const url=create(blob); urls.add(url); return url }
        URL.revokeObjectURL = url => { urls.delete(url); revoke(url) }""")
        page.goto(f'http://127.0.0.1:{port}/?chat=1#key={key}')
        page.locator('.history').wait_for()
        page.locator('.splash-screen').wait_for(state='detached')
        page.locator('.attach-btn').click()
        page.locator('.attach-menu input').first.set_input_files(dict(name='fixture.jpg',mimeType='image/jpeg',buffer=jpeg))
        page.route('**/api/media', lambda route: route.abort())
        # Wait for the abort itself before removing the interceptor. A request
        # event can arrive before route.abort() has run.
        with page.expect_event('requestfailed', predicate=lambda req: req.url.endswith('/api/media')):
            page.locator('[aria-label="Отправить"]').click()
        page.unroute('**/api/media')
        with page.expect_response(lambda r:r.url.endswith('/api/messages') and r.request.method=='POST') as sent:
            page.goto(f'http://127.0.0.1:{port}/?chat=1&retry=1')
        assert sent.value.ok
        page.locator('.splash-screen').wait_for(state='detached')
        page.locator('.photo-bubble img').wait_for()
        page.locator('.chat-head [aria-label="Назад"]').click()
        page.wait_for_function('window.urls.size===0')
        page.locator('.tabbar').get_by_text('Чат',exact=True).click()
        page.wait_for_function("document.querySelector('.photo-bubble img')?.naturalWidth===1024")
        for _ in range(5):
            page.locator('.photo-bubble').click()
            page.wait_for_function("document.querySelector('.viewer-stage img')?.naturalWidth===2048")
            page.mouse.move(160,280)
            page.mouse.down()
            page.mouse.move(160,340,steps=4)
            page.mouse.up()
            page.wait_for_timeout(300)
            assert page.locator('.viewer-stage').is_visible()
            page.keyboard.press('Escape')
            page.locator('.media-viewer').wait_for(state='detached')
            page.wait_for_function('window.urls.size===1')
        page.locator('.chat-head [aria-label="Назад"]').click()
        page.wait_for_function('window.urls.size===0')
        assert not errors, errors
        print('Resumed upload, 5 full-size opens, short swipes and URL cleanup OK')
        browser.close()
    finally:
        server.terminate()
        server.wait(timeout=5)
