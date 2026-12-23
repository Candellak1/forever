"""Measure retained chat state on a disposable server. Run from app after a build."""
import argparse
import os
from pathlib import Path
import subprocess

from playwright.sync_api import sync_playwright
from history_fixture import ROOT, server_for
from stress import metrics

PROBE = """
localStorage.setItem('forever.gift.done','1')
window.urls = new Set()
const create = URL.createObjectURL, revoke = URL.revokeObjectURL
URL.createObjectURL = blob => { const url=create(blob); urls.add(url); return url }
URL.revokeObjectURL = url => { urls.delete(url); revoke(url) }
"""


def sample(page, session, stage):
    page.wait_for_timeout(500)
    counts = page.evaluate("""() => ({
      slots:document.querySelectorAll('.history [data-start], .history [data-group]').length,
      rows:document.querySelectorAll('.row-wrap').length, urls:urls.size
    })""")
    if session:
        session.send('HeapProfiler.collectGarbage')
        m = metrics(session)
        counts.update(heapMiB=round(m['JSHeapUsedSize'] / 2**20, 2),
                      nodes=m['Nodes'], listeners=m['JSEventListeners'])
    print(stage, counts, flush=True)
    return counts


def travel(page):
    # Cross multiple groups by ordinary scrolling, not just instant search jumps.
    report = page.evaluate("""async () => {
      const root = document.querySelector('.history')
      root.dispatchEvent(new WheelEvent('wheel', {bubbles:true}))
      const next = () => new Promise(requestAnimationFrame)
      let blanks = 0, distance = 0
      const groups = new Set()
      for (let i=0; i<500; i++) {
        const before = root.scrollTop
        root.scrollTop -= 112
        distance += before - root.scrollTop
        await next()
        const block = document.elementFromPoint(150, 400)?.closest('[data-start]')
        if (!block?.childElementCount) blanks++
        else groups.add(block.closest('[data-group]')?.dataset.group)
      }
      return {blanks, distance, groups:groups.size}
    }""")
    print('scroll', report, flush=True)
    assert report['groups'] >= 3 and not report['blanks'], report
    page.evaluate("document.querySelector('.pinned-bar').click()")
    page.wait_for_function("document.querySelector('#m-m2 img')?.naturalWidth===1024")
    page.evaluate("document.querySelector('#m-m2 .photo-bubble').click()")
    page.wait_for_function("document.querySelector('.viewer-stage img')?.naturalWidth===2048")
    page.evaluate("""() => {
      const root = document.querySelector('.history')
      root.scrollTop = root.scrollHeight
    }""")
    page.wait_for_timeout(600)
    assert page.evaluate("document.querySelector('.viewer-stage img')?.naturalWidth===2048")
    page.keyboard.press('Escape')
    page.wait_for_function("!document.querySelector('#m-m2') && urls.size===1")
    print('offscreen viewer retained until close, then released', flush=True)


def run(browser, options, count):
    rows = [dict(id=f'm{i}', seq=i, opId=f'fixture-{i}', author='b',
                 kind='text', text=f'Строка {i}', createdAt=1700000000000 + i * 60000,
                 reactions={}, readBy=['a', 'b']) for i in range(1, count+1)]
    rows[0].update(pinned=True, text='Первая строка')
    rows[-2].update(kind='photo', mediaId='fixture', text='')
    rows[-1]['replyTo'] = 'm1'
    if options.scroll:
        rows[1].update(kind='photo', mediaId='fixture-first', text='')
    images = {size:subprocess.check_output(['node','-e',f"""require('sharp')({{
      create:{{width:{size},height:{size*3//4},channels:3,background:'pink'}}
      }}).jpeg().toBuffer().then(data=>process.stdout.write(data))"""], cwd=ROOT)
              for size in (1024, 2048)}
    with server_for(rows, options.root) as (base, keys):
        page = browser.new_page(viewport={'width':375, 'height':812}, service_workers='block')
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.add_init_script(PROBE)
        page.route('**/api/media/fixture*', lambda route: route.fulfill(
            content_type='image/jpeg', body=images[1024 if '?preview=1' in route.request.url else 2048]))
        page.set_default_timeout(15000)
        session = None
        if not os.getenv('WEBKIT'):
            session = page.context.new_cdp_session(page)
            session.send('Performance.enable')
        page.goto(f'{base}/?chat=1#key={keys[0]}')
        page.locator('.splash-screen').wait_for(state='detached')
        page.wait_for_function('selector => !!document.querySelector(selector)', arg='.pinned-bar')
        page.wait_for_function('selector => !!document.querySelector(selector)', arg='.photo-bubble img')
        # Return only primitives. DevTools can retain inspected elements and
        # their detached chat trees across cycles when measuring the heap.
        initial = sample(page, session, str(count))
        home = None
        for i in range(options.cycles):
            for _ in range(3):
                page.evaluate('selector => document.querySelector(selector).click()', '.photo-bubble')
                page.wait_for_function("document.querySelector('.viewer-stage img')?.naturalWidth===2048")
                page.keyboard.press('Escape')
                page.locator('.media-viewer').wait_for(state='detached')
                page.wait_for_function('urls.size===1')
            page.evaluate('selector => document.querySelector(selector).click()', '.reply-quote')
            page.wait_for_function('selector => !!document.querySelector(selector)', arg='#m-m1')
            page.wait_for_timeout(700)
            assert 75 < page.evaluate("document.querySelector('#m-m1').getBoundingClientRect().top") < 730
            page.evaluate('selector => document.querySelector(selector).click()', '.to-new')
            page.wait_for_timeout(900)
            gap = page.evaluate("() => { const el = document.querySelector('.history'); return el.scrollHeight - el.scrollTop - el.clientHeight }")
            assert abs(gap) <= 2, gap
            page.evaluate('selector => document.querySelector(selector).click()', '.chat-head [aria-label="Назад"]')
            for tab in ['Память', 'Планы', 'Любовь', 'Мы']:
                page.evaluate("name => [...document.querySelectorAll('.tabbar button')].find(el => el.innerText.includes(name)).click()", tab)
                page.wait_for_timeout(350)
            page.wait_for_function('urls.size===0')
            assert not page.locator('video,audio,.media-viewer').count()
            previous = home
            home = sample(page, session, f'home {i+1}')
            assert not home['slots'] and not home['rows'] and not home['urls']
            if session and previous:
                assert home['nodes'] <= previous['nodes'] + 5, (previous, home)
                assert home['listeners'] <= previous['listeners'] + 2, (previous, home)
            page.evaluate("() => [...document.querySelectorAll('.tabbar button')].find(el => el.innerText.includes('Чат')).click()")
            page.wait_for_function('selector => !!document.querySelector(selector)', arg='.photo-bubble img')
            current = sample(page, session, f'chat {i+1}')
            assert current['slots'] <= initial['slots'] + 32
        if options.scroll:
            travel(page)
        assert not errors, errors
        page.close()


if __name__ == '__main__':
    args = argparse.ArgumentParser()
    args.add_argument('--scroll', action='store_true')
    args.add_argument('--root', type=Path, default=ROOT)
    args.add_argument('--count', type=int, nargs='+', default=[10000])
    args.add_argument('--cycles', type=int, default=3)
    options = args.parse_args()
    with sync_playwright() as pw:
        browser = pw.webkit.launch() if os.getenv('WEBKIT') else pw.chromium.launch(executable_path=os.getenv('CHROME_BIN'))
        for count in options.count:
            run(browser, options, count)
        browser.close()
