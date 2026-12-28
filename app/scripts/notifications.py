"""Loopback action coverage with fake subscriptions. No push provider or real devices."""
import json
import os
from pathlib import Path
import shutil
import tempfile
import time
from uuid import uuid4

from playwright.sync_api import sync_playwright, expect
from history_fixture import ROOT, server_for

# Copy code only. The test transport writes event codes inside this temporary directory.
with tempfile.TemporaryDirectory() as folder, sync_playwright() as pw:
    root = Path(folder)
    (root/'server').mkdir()
    (root/'dist').symlink_to(ROOT/'dist')
    (root/'node_modules').symlink_to(ROOT/'node_modules')
    for file in (ROOT/'server').glob('*.mjs'):
        shutil.copy(file, root/'server')
    (root/'server/push.mjs').write_text("""
        import { appendFileSync } from 'node:fs'
        export const pushEndpoint = s => s
        export const readSubscription = s => s
        import { createHash } from 'node:crypto'
        export const subscriptionId = endpoint => createHash('sha256').update(endpoint).digest('hex')
        export const createPush = () => ({
          async send({endpoint}, payload) {
            appendFileSync('events', JSON.stringify([endpoint,payload])+'\\n')
            return 201
          }
        })
    """)
    with server_for([], root=root) as (base, keys):
        a, b = [pw.request.new_context(base_url=base+'/api/', extra_http_headers={'x-forever-key':key}) for key in keys]
        for client, device in [(a, 'first'), (b, 'second'), (b, 'other')]:
            assert client.put('push', data={'endpoint':device}).ok

        def post(client, route, **data):
            result = client.post(route, data={'opId':str(uuid4()), **data})
            assert result.ok, (result.status, route)
            return result.json()

        secret = 'Тестовое содержимое'
        msg = post(a, 'messages', text=secret)['message']
        mid = 'messages/'+msg['id']
        post(a, 'messages', text=secret, opId=msg['opId'])
        post(b, 'messages', text=secret, replyTo=msg['id'])
        for emoji in ['🤗', '✨', '✨']:
            post(b, mid+'/react', emoji=emoji)
        assert a.patch(mid, data={'text':secret+'!'}).ok
        post(b, mid+'/pin')
        post(b, mid+'/pin')
        post(a, 'messages', kind='gesture', gesture='hug', text=secret)
        post(a, 'messages', kind='gesture', gesture='openwhen', text=secret, topic=secret)
        audio = a.post('media', headers={'content-type':'audio/webm'}, data=b'sample').json()['mediaId']
        post(a, 'messages', kind='gesture', gesture='openwhen', mediaId=audio, topic=secret)
        assert b.post('messages', data=dict(kind='gesture', gesture='openwhen', mediaId=audio, opId=str(uuid4()))).status == 400
        assert a.post('messages', data=dict(kind='gesture', gesture='openwhen', opId=str(uuid4()))).status == 400
        post(b, 'mood', id='worried')
        post(b, 'mood', id='worried')
        post(b, 'mood', id=None)
        post(b, 'memories', text=secret)
        post(b, 'plans', title=secret, date='2030-01-02')
        assert b.put('meeting', data={'date':'2030-01-02'}).ok
        post(b, 'read', upTo=msg['seq'])
        assert b.delete('push', data={'endpoint':'other'}).ok
        time.sleep(1.6)
        events = [json.loads(line) for line in (root/'events').read_text().splitlines()]
        expected = {
            'first':['reply', 'reaction-added', 'reaction-changed', 'reaction-removed', 'pinned', 'unpinned',
                     'mood', 'mood-removed', 'memory', 'plan', 'meeting'],
            'second':['text', 'edited', 'gesture', 'letter', 'voice-letter'],
        }
        for device, event in events:
            assert device in expected and set(event) <= {'event', 'tab', 'female'}
            assert event['tab'] in ['home', 'memory', 'plans', 'chat']
            if event['event'].startswith('reaction-'):
                assert event['female'] is True
        for device, codes in expected.items():
            actual = [event['event'] for target, event in events if target == device]
            assert sorted(actual) == sorted(codes), actual
        assert secret not in json.dumps(events, ensure_ascii=False)
        print('Neutral events, reaction changes, private letter media, retries and unsubscribe OK')

        # A visible section acknowledges the update only on this device.
        browser = pw.chromium.launch(executable_path=os.getenv('CHROME_BIN'))
        page = browser.new_page(service_workers='block')
        page.set_default_timeout(10000)
        page.add_init_script("""localStorage.setItem('forever.gift.done','1')
          window.closedAlerts = []
          window.alerts = [
            {data:{tab:'chat',shownAt:Date.now()}}, {data:{tab:'chat'}},
            {data:{tab:'memory'}}, {data:{tab:'plans'}}, {tag:'forever-call'},
            {tag:'forever-push-test',data:{tab:'chat'}}, {data:{tab:'chat',shownAt:Date.now()+60000}}
          ].map((item,i)=>({...item,close:()=>closedAlerts.push(i)}))
          Object.defineProperty(navigator.serviceWorker, 'getRegistration', {value: async () => ({
            getNotifications: async () => alerts.filter((_,i)=>!closedAlerts.includes(i)),
            pushManager: {getSubscription: async () => ({endpoint:'second'})}
          })})""")
        page.goto(base+'/#key='+keys[1])
        page.locator('.splash-screen').wait_for(state='detached')
        page.locator('button.pulse-row').first.wait_for()
        assert b.put('push', data={'endpoint':'other'}).ok
        # A hold still animates both hearts. No push, no banner over chat.
        sender = browser.new_page(service_workers='block')
        sender.set_default_timeout(10000)
        sender.add_init_script("localStorage.setItem('forever.gift.done','1')")
        sender.goto(base+'/#key='+keys[0])
        sender.locator('.splash-screen').wait_for(state='detached')
        heart = sender.locator('[data-home-heart]')
        heart.focus()
        sender.keyboard.down('Enter')
        page.locator('[data-home-heart].active').wait_for()
        expect(page.locator('.touch-note')).to_contain_text('касается тебя ♡')
        expect(sender.locator('.touch-note')).to_contain_text('чувствует твоё касание')
        sender.keyboard.up('Enter')
        page.locator('[data-home-heart].active').wait_for(state='detached')
        expect(sender.locator('.touch-note')).to_have_text('')
        expect(page.locator('.touch-note')).not_to_contain_text('касается тебя')
        post(a, 'mood', id='grateful')
        page.locator('.pulse-row').get_by_text('Как хорошо, что ты есть').wait_for()
        post(a, 'memories', text=secret)
        page.wait_for_timeout(1500)
        assert page.evaluate('closedAlerts.length') == 0
        expect(page.locator('.tabbar .badge')).to_have_text('4')
        page.locator('.tabbar').get_by_text('Чат', exact=True).click()
        page.locator('.history').wait_for()
        page.wait_for_function('closedAlerts.length === 2')
        assert page.evaluate('closedAlerts') == [0,1]
        heart.focus()
        sender.keyboard.down('Enter')
        sender.locator('[data-home-heart].active').wait_for()
        page.wait_for_timeout(500)
        assert not page.locator('.touch-toast').count()
        sender.keyboard.up('Enter')
        post(a, mid+'/react', emoji='🤗')
        post(a, 'messages', text=secret)
        page.wait_for_timeout(1600)
        recent = [json.loads(line) for line in (root/'events').read_text().splitlines()[len(events):]]
        assert sorted((device, data['event']) for device, data in recent) == [
            ('other','memory'), ('other','mood'), ('other','reaction-added'), ('other','text'), ('second','memory')
        ], recent
        # A background chat must not consume a new message or dismiss its notification.
        reads = []
        page.on('request', lambda request: reads.append(True) if request.url.endswith('/api/read') else None)
        page.evaluate("""() => {
            Object.defineProperty(document, 'hidden', {value:true, configurable:true})
            document.dispatchEvent(new Event('visibilitychange'))
            alerts.push({data:{tab:'chat',shownAt:Date.now()},close:()=>closedAlerts.push(7)})
        }""")
        post(a, 'messages', text='Пока чат свёрнут')
        page.locator('.history').get_by_text('Пока чат свёрнут', exact=True).wait_for(state='attached')
        page.wait_for_timeout(200)
        assert not reads and page.evaluate('closedAlerts') == [0,1]
        page.route('**/api/read', lambda route: route.fulfill(status=503, json={}))
        with page.expect_response('**/api/read') as failed:
            page.evaluate("delete document.hidden; document.dispatchEvent(new Event('visibilitychange'))")
        assert failed.value.status == 503
        page.wait_for_timeout(200)
        assert page.evaluate('closedAlerts') == [0,1]
        page.unroute('**/api/read')
        page.evaluate("""navigator.serviceWorker.dispatchEvent(new MessageEvent('message',
              {data:{type:'forever-chat-notification'}}))""")
        page.wait_for_function('closedAlerts.includes(7)')
        assert page.evaluate('closedAlerts') == [0,1,7]
        page.get_by_role('button', name='Назад', exact=True).first.click()
        expect(page.locator('.tabbar .badge')).to_have_count(0)
        print('Unread counter, hidden chat, failed receipt, retry and selective dismissal OK')
        browser.close()
        print('Only the visible section on the active subscription suppresses push OK')
