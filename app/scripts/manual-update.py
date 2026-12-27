"""Exercise a real service worker across local deploys, optionally starting with a legacy build."""
import hashlib
import json
import os
import shutil
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright
from history_fixture import ROOT, server_for


def version(folder):
    return json.loads((folder / 'app-build.json').read_text())['version']


def publish(folder):
    (run / 'next').symlink_to(folder)
    os.replace(run / 'next', run / 'dist')


def changed_shell(folder, current):
    # Make a distinct release with the same UI and an independently verified index.
    shutil.copytree(current, folder, ignore=shutil.ignore_patterns('emoji'))
    shell = json.loads((folder / 'app-shell.json').read_text())
    target = hashlib.sha256(shell['version'].encode()).hexdigest()[:16]
    index = (folder / 'index.html').read_text().replace(shell['version'], target)
    (folder / 'index.html').write_text(index)
    shell.update(version=target, indexHash=hashlib.sha256(index.encode()).hexdigest())
    (folder / 'app-build.json').write_text(json.dumps(dict(
        version=target, notes='Обновили оформление чата.',
        changes='Чат. Новые реакции.\nФото. Удобные подписи.')))
    return shell


def loaded(page, build):
    page.locator(f'meta[name="forever-build"][content="{build}"]').wait_for(state='attached')
    page.locator('.splash-screen').wait_for(state='detached')
    page.wait_for_function('!!navigator.serviceWorker.controller')


def has_version(page, build):
    assert page.locator('meta[name=forever-build]').get_attribute('content') == build


def accepted(page, build):
    loaded(page, build)
    page.locator('.home-update').get_by_text('Forever обновлён', exact=False).wait_for()
    expect(page.locator('.home-update small')).to_contain_text(build[:8].upper())
    page.locator('.home-update .release-details').click()
    expect(page.locator('.release-changes h3, .release-changes li')).to_have_text(installed_changes)
    expect(page.locator('.release-changes ul').last).to_be_visible()
    expect(page.locator('#set-updates')).to_be_in_viewport()
    assert page.locator('#set-updates').evaluate('el => el.getBoundingClientRect().top') < 140
    page.locator('.settings-bar button').click()
    page.locator('.settings-screen').wait_for(state='detached')
    page.get_by_role('button', name='Готово', exact=True).click()
    wait_installed(page, build)


def wait_installed(page, build):
    page.wait_for_function("""async v => (await (await caches.match('/app-build.json',
        {cacheName:'forever-installed'}))?.text()) === 'forever-manual-'+v""", arg=build)


def exercise(browser, base, key):
    context = browser.new_context(viewport={'width': 375, 'height': 812}, has_touch=True, is_mobile=True)
    page = context.new_page()
    page.set_default_timeout(16000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.add_init_script('localStorage.setItem("forever.gift.done","1")')
    page.goto(base + '/#key=' + key)
    loaded(page, version(start))
    home = page.get_by_role('button', name='Настройки', exact=True)
    home.wait_for()
    if start != current:
        publish(current)
        page.reload()
        loaded(page, version(start))
        legacy = page.locator('.app-update, .home-update').get_by_role('button', name='Обновить')
        legacy.wait_for()
        has_version(page, version(start))
        # Older clients render the headings as ordinary lines before installing.
        if page.locator('.home-update .release-details').count():
            page.locator('.home-update .release-details').click()
            expect(page.locator('.release-changes h3, .release-changes li')).to_have_text(installed_changes)
            page.locator('.settings-bar button').click()
            page.locator('.settings-screen').wait_for(state='detached')
        legacy.click()
        accepted(page, version(current))
        print('legacy cold start stayed on previous build until tap, success acknowledged')
    else:
        wait_installed(page, version(current))
    home.click()
    status = page.locator('.set-update [role=status]')
    expect(status).to_have_text('Установлена последняя версия')
    expect(page.locator('.set-update b')).to_contain_text(version(current)[:8].upper())
    page.get_by_role('button', name='Проверить', exact=True).click()
    expect(status).to_have_text('Установлена последняя версия')
    page.context.set_offline(True)
    expect(status).to_contain_text('Нет сети')
    changes = page.locator('.release-changes')
    expect(changes.locator('ul').first).to_be_hidden()
    changes.locator('summary').click()
    expect(changes.locator('ul').first).to_be_visible()
    expect(changes.locator('h3, li')).to_have_text(installed_changes)
    changes.locator('summary').click()
    expect(changes.locator('ul').first).to_be_hidden()
    page.context.set_offline(False)
    expect(status).to_have_text('Установлена последняя версия')
    page.locator('.settings-bar button').click()
    page.locator('.settings-screen').wait_for(state='detached')
    target = changed_shell(run / 'future', current)
    manifest = run / 'future' / 'app-shell.json'
    manifest.write_text(json.dumps({**target, 'indexHash': '0' * 64}))
    publish(run / 'future')
    page.evaluate("window.dispatchEvent(new Event('focus'))")
    action = page.locator('.home-update').get_by_role('button', name='Обновить', exact=True)
    action.wait_for()
    page.locator('.home-greet + .home-update').wait_for()
    page.locator('.home-gear .update-dot').wait_for()
    page.get_by_text('Что нового', exact=True).click()
    expect(page.locator('.release-panel p')).to_have_text('Обновили оформление чата.')
    expect(changes.locator('ul').first).to_be_visible()
    expect(changes.locator('li')).to_have_text(['Чат. Новые реакции.', 'Фото. Удобные подписи.'])
    changes.locator('summary').click()
    expect(changes.locator('ul').first).to_be_hidden()
    assert not page.locator('.set-update').count()
    page.locator('.settings-bar button').click()
    page.locator('.settings-screen').wait_for(state='detached')
    for label in ('Любовь', 'Память', 'Планы'):
        page.locator('.tabbar').get_by_text(label, exact=True).click()
        expect(page.locator('.home-update, .app-update, .release-panel')).to_have_count(0)
    has_version(page, version(current))
    assert not page.evaluate('v=>caches.has("forever-manual-"+v)', target['version'])
    page.close()
    page = context.new_page()
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.set_default_timeout(16000)
    page.goto(base + '/?chat=1')
    loaded(page, version(current))
    page.locator('.who b').wait_for()
    expect(page.locator('.home-update, .app-update, .release-panel')).to_have_count(0)
    page.get_by_role('button', name='Назад', exact=True).click()
    action = page.locator('.home-update').get_by_role('button', name='Обновить', exact=True)
    action.wait_for()
    has_version(page, version(current))
    print('foreground and reopen in chat keep selected version')
    action.click()
    page.locator('.home-update').get_by_text('Не удалось обновить').wait_for()
    assert not page.evaluate('v=>caches.has("forever-manual-"+v)', target['version'])
    page.reload()
    loaded(page, version(current))
    page.get_by_role('button', name='Настройки', exact=True).click()
    expect(page.locator('.release-changes ul').first).to_be_hidden()
    action = page.get_by_role('button', name='Обновить Forever', exact=True)
    expect(action).to_have_count(1)
    manifest.write_text(json.dumps(target))
    action.click()
    accepted(page, target['version'])
    page.reload()
    loaded(page, target['version'])
    page.locator('.tabbar').wait_for()
    assert not page.locator('.home-update, .app-update, .update-dot').count()
    assert not errors, errors
    print('manual update, invalid shell recovery, offline state, receipt and restart OK')


with tempfile.TemporaryDirectory() as tmp:
    run = Path(tmp)
    current = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else ROOT / 'dist'
    installed_changes = json.loads((current / 'app-build.json').read_text())['changes'].strip().splitlines()
    installed_changes = [line for line in installed_changes if line]
    assert installed_changes
    start = Path(sys.argv[2]).resolve() if len(sys.argv) > 2 else current
    shutil.copytree(ROOT / 'server', run / 'server')
    (run / 'node_modules').symlink_to(ROOT / 'node_modules')
    publish(start)
    with server_for([], run) as (base, keys), sync_playwright() as pw:
        browser = pw.webkit.launch() if os.getenv('WEBKIT') else pw.chromium.launch(executable_path=os.getenv('CHROME_BIN'))
        exercise(browser, base, keys[0])
        browser.close()
