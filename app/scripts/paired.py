"""Two disposable, isolated browser profiles on loopback. Fake devices only."""

import argparse
import json
import os
import secrets
import socket
import subprocess
import tempfile
from contextlib import contextmanager
from pathlib import Path
from time import monotonic

from playwright.sync_api import sync_playwright
from stress import ROOT, metrics

DEVICES = [
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
    "--mute-audio",
    "--autoplay-policy=no-user-gesture-required",
]

# Keep ICE local. Track capture lifetime and inbound packet counters, not content.
PROBE = """
localStorage.setItem('forever.gift.done','1')
window.tracks=[]
const getStream=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
navigator.mediaDevices.getUserMedia=async constraints=>{
  const stream=await getStream(constraints)
  window.tracks.push(...stream.getTracks())
  return stream
}
window.RTCPeerConnection=class extends RTCPeerConnection{
  constructor(options){super({...options,...window.iceConfig});window.peer=this}
}
window.frameCounts={base:0,call:0}
const clear=CanvasRenderingContext2D.prototype.clearRect
CanvasRenderingContext2D.prototype.clearRect=function(...args){
  if(this.canvas.classList.contains('ambient'))
    frameCounts[this.canvas.closest('.forever-call')?'call':'base']++
  return clear.apply(this,args)
}
window.stats=async()=>{
  const counts={audio:0,video:0,decoded:0,...frameCounts}
  for(const entry of (await peer.getStats()).values()){
    if(entry.type==='inbound-rtp'){
      counts[entry.kind]+=entry.packetsReceived
      counts.decoded+=entry.framesDecoded||0
    }
  }
  return counts
}
"""


@contextmanager
def local_ice():
    # Optional test-only relay package in a separate directory. Never use public ICE.
    folder = os.getenv("TEST_TURN_DIR")
    if not folder:
        yield {"iceServers": []}
        return
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    password = secrets.token_urlsafe(24)
    source = """
    const Turn=require('node-turn')
    const server=new Turn({
      listeningIps:['127.0.0.1'],relayIps:['127.0.0.1'],listeningPort:Number(process.env.PORT),
      authMech:'long-term',credentials:{fixture:process.env.TEST_PASS},realm:'localhost', debugLevel:'OFF'
    })
    server.start()
    console.log('ready')
    """
    relay = subprocess.Popen(
        ["node", "-e", source],
        cwd=folder,
        stdout=subprocess.PIPE,
        env={"PATH": os.environ["PATH"], "PORT": str(port), "TEST_PASS": password},
    )
    try:
        assert relay.stdout.readline() and relay.poll() is None
        yield {
            "iceTransportPolicy": "relay",
            "iceServers": [
                {
                    "urls": f"turn:127.0.0.1:{port}?transport=udp",
                    "username": "fixture",
                    "credential": password,
                }
            ],
        }
    finally:
        relay.terminate()
        relay.wait(timeout=5)


@contextmanager
def pair(*, webkit=False):
    with tempfile.TemporaryDirectory() as folder, sync_playwright() as pw, local_ice() as ice:
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        env = {
            "PATH": os.environ["PATH"],
            "FOREVER_DATA": folder,
            "FOREVER_HOST": "127.0.0.1",
            "PORT": str(port),
        }
        subprocess.run(
            ["node", "server/setup.mjs"], cwd=ROOT, env=env, stdout=subprocess.DEVNULL, check=True
        )
        profiles = json.loads((Path(folder) / "links.json").read_text())
        server = subprocess.Popen(
            ["node", "server/index.mjs"], cwd=ROOT, env=env, stdout=subprocess.PIPE
        )
        try:
            assert server.stdout.readline() and server.poll() is None
            browser = (
                pw.webkit.launch() if webkit
                else pw.chromium.launch(args=DEVICES, executable_path=os.getenv("CHROME_BIN"))
            )
            pages = []
            errors = []
            for profile in profiles:
                page = browser.new_page(
                    viewport={"width": 375, "height": 812}, service_workers="block"
                )
                page.on("pageerror", lambda e: errors.append(str(e)))
                page.set_default_timeout(12000)
                page.add_init_script("window.iceConfig=" + json.dumps(ice) + ";" + PROBE)
                page.goto(f"http://127.0.0.1:{port}/?chat=1#key={profile['key']}")
                pages.append(page)
            for page in pages:
                page.locator(".history").wait_for()
                page.locator(".splash-screen").wait_for(state="detached")
                page.wait_for_timeout(500)
            yield pages
            assert not errors, errors
            browser.close()
        finally:
            server.terminate()
            server.wait(timeout=5)


def button(page, name):
    return page.get_by_role("button", name=name, exact=True)


def calls(pages):
    a, b = pages
    cdp = a.context.new_cdp_session(a)
    cdp.send("Performance.enable")
    for video in (False, True):
        if video:
            a.locator('.calls [aria-label="Ещё"]').click()
            button(a, "Видеозвонок").click()
        else:
            button(a, "Позвонить").click()
        button(b, "Принять").click()
        for p in pages:
            p.wait_for_function("window.peer?.connectionState==='connected'")
            p.locator("time.call-clock").wait_for()
        a.wait_for_timeout(1400)
        t0 = monotonic()
        before = [p.evaluate("stats()") for p in pages]
        task = metrics(cdp)["TaskDuration"]
        a.wait_for_timeout(6500)
        task = metrics(cdp)["TaskDuration"] - task
        dt = monotonic() - t0
        print("video" if video else "audio", "caller main thread ms/s", round(task * 1000 / dt))
        for p, start in zip(pages, before):
            end = p.evaluate("stats()")
            diff = {k: end[k] - start[k] for k in end}
            print("inbound and animation deltas", diff)
            assert diff["audio"] > 0 and diff["call"] > 0 and diff["base"] == 0
            if video:
                assert diff["video"] > 0 and diff["decoded"] > 0
        button(a, "Выкл. микрофон").click()
        a.wait_for_function("tracks.some(t=>t.kind==='audio'&&t.readyState==='live'&&!t.enabled)")
        button(a, "Вкл. микрофон").click()
        a.wait_for_function("tracks.some(t=>t.kind==='audio'&&t.readyState==='live'&&t.enabled)")
        if video:
            button(a, "Выкл. камеру").click()
            a.wait_for_function("!tracks.some(t=>t.kind==='video'&&t.readyState==='live')")
            button(a, "Вкл. камеру").click()
            a.wait_for_function(
                "tracks.some(t=>t.kind==='video'&&t.readyState==='live'&&t.enabled)"
            )
            frames = b.evaluate("stats().then(s=>s.decoded)")
            b.wait_for_function("async n=>(await stats()).decoded>n+4", arg=frames)
            b.wait_for_function("document.querySelector('.call-tile.main video')?.videoWidth>0")
        button(a, "Свернуть звонок").click()
        button(a, "Вернуться к звонку").wait_for()
        a.wait_for_function("!document.documentElement.hasAttribute('data-covered')")
        assert a.locator(".call-season .ambient").count() == 0
        frames = a.evaluate("frameCounts.base")
        a.wait_for_function("n=>frameCounts.base>n+4", arg=frames)
        button(a, "Вернуться к звонку").click()
        button(a, "Завершить").click()
        for p in pages:
            p.wait_for_function(
                "peer.connectionState==='closed' && tracks.every(t=>t.readyState==='ended')"
            )
            p.locator(".forever-call").wait_for(state="detached")
            p.wait_for_function(
                'n=>document.querySelectorAll(".chat-call-entry").length===n', arg=2 if video else 1
            )
        print("both sides closed, all local tracks ended, one history entry each")


def send(page, text):
    page.locator("textarea").first.fill(text)
    button(page, "Отправить").click()


def network(pages):
    a, b = pages
    a.context.set_offline(True)
    a.wait_for_function("!navigator.onLine")
    queued = ["Первое сообщение", "Второе сообщение", "Третье сообщение"]
    for text in queued:
        send(a, text)
    a.wait_for_timeout(600)
    assert a.locator(".row-wrap").count() == 3
    assert b.locator(".row-wrap").count() == 0
    a.context.set_offline(False)
    b.wait_for_function("document.querySelectorAll('.row-wrap').length===3")
    for p in pages:
        rows = p.locator(".row-wrap").all_text_contents()
        assert len(rows) == len(queued) and all(text in row for text, row in zip(queued, rows))
    print("offline: 3 messages delivered in order")
    cdp = b.context.new_cdp_session(b)
    cdp.send("Network.enable")
    cdp.send(
        "Network.emulateNetworkConditions",
        {
            "offline": False,
            "latency": 550,
            "downloadThroughput": 64 * 1024,
            "uploadThroughput": 32 * 1024,
        },
    )
    with b.expect_response(
        lambda r: r.url.endswith("/api/messages") and r.request.method == "POST"
    ) as sent:
        start = monotonic()
        send(b, "Проверка с задержкой")
    assert sent.value.ok
    a.get_by_text("Проверка с задержкой", exact=False).last.wait_for()
    print("delayed network: send and confirmation ms", round(1000 * (monotonic() - start)))
    # Lose the upload response after the server has stored the photo. The
    # retry must use the same operation and leave one file and one message.
    photo = subprocess.check_output(
        [
            "node",
            "-e",
            """require('sharp')({
      create:{width:2048,height:1536,channels:3,background:'plum'}
    }).jpeg().toBuffer().then(data=>process.stdout.write(data))""",
        ],
        cwd=ROOT,
    )
    uploads = []

    def interrupt(route):
        reply = route.fetch()
        assert reply.ok
        uploads.append(reply.json()["mediaId"])
        if len(uploads) == 1:
            return route.abort()
        route.fulfill(response=reply)

    a.route("**/api/media", interrupt)
    a.locator(".attach-btn").click()
    a.locator(".attach-menu input").first.set_input_files(
        {"name": "fixture.jpg", "mimeType": "image/jpeg", "buffer": photo}
    )
    button(a, "Отправить").click()
    b.wait_for_function("document.querySelector('.photo-bubble img')?.naturalWidth===1024")
    assert len(uploads) == 2 and len(set(uploads)) == 1
    b.locator(".photo-bubble").click()
    b.wait_for_function("document.querySelector('.viewer-stage img')?.naturalWidth===2048")
    b.keyboard.press("Escape")
    b.locator(".media-viewer").wait_for(state="detached")
    for p in pages:
        assert p.locator(".photo-bubble").count() == 1
        assert p.locator(".row-wrap").count() == 5
    print("lost response: one retry, same media ID, 1 photo on both sides")
    # Reopening the app must not replay acknowledged messages.
    a.reload()
    a.locator(".splash-screen").wait_for(state="detached")
    # The initial chat deep link is consumed. Reload returns to Home.
    a.locator(".tabbar").get_by_text("Чат", exact=True).click()
    a.wait_for_function("document.querySelectorAll('.row-wrap').length===5")
    a.wait_for_timeout(1300)
    assert a.locator(".row-wrap").count() == b.locator(".row-wrap").count() == 5
    print("reopened: no duplicates")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("scenario", choices=["network", "calls"])
    args = parser.parse_args()
    with pair() as pages:
        (network if args.scenario == "network" else calls)(pages)
