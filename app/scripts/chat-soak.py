"""Two local clients with paged history, live wallpaper and message effects."""
import argparse
import os
from pathlib import Path
from time import monotonic

from playwright.sync_api import sync_playwright

from history_fixture import ROOT, server_for
from paired import send
from stress import metrics

HISTORY = 10_000
PHRASES = ["люблю", "обнимаю", "поздравляю", "целую", "скучаю", "с новым годом"]
WORK = """
historySize => {
  const counts=window.work={sorts:0, segments:0, effectFrames:0, effectMs:0}
  // The driver waits for the animated button to settle before it clicks.
  // Measure the actual click through to the new read mark separately.
  const history=document.querySelector('.history')
  const receipts=window.receipts=[]
  document.addEventListener('click', event=>{
    if (!event.target.closest('[aria-label="Отправить"]')) return
    const start=performance.now()
    // The test alternates senders, so the previous last row is incoming.
    const observer=new MutationObserver(()=>{
      const rows=history.querySelectorAll('.row-wrap')
      if (!rows[rows.length-1]?.querySelector('.st.read')) return
      receipts.push(Math.round(performance.now()-start))
      observer.disconnect()
    })
    observer.observe(history,{subtree:true, childList:true, attributeFilter:['class']})
  },true)
  const sort=Array.prototype.sort
  Array.prototype.sort=function(...args) {
    if(this.length>=historySize && this[0]?.createdAt) counts.sorts++
    return sort.apply(this,args)
  }
  if (Intl.Segmenter) {
    const segment=Intl.Segmenter.prototype.segment
    Intl.Segmenter.prototype.segment=function(...args) {
      counts.segments++
      return segment.apply(this,args)
    }
  }
  // Time the same callback as graphics.py. This includes JS and submitting
  // commands to Canvas, not asynchronous rasterization or composition.
  const raf=requestAnimationFrame, callbacks=new WeakMap()
  window.requestAnimationFrame=cb=>{
    if (!callbacks.has(cb)) {
      const source=cb.toString()
      callbacks.set(cb,source.includes('fillText') && source.includes('clearRect') ? t=>{
        const start=performance.now()
        cb(t)
        counts.effectMs+=performance.now()-start
        counts.effectFrames++
      } : cb)
    }
    return raf(callbacks.get(cb))
  }
}
"""
START = """
() => {
  const intervals = []
  // Attribute each ten-message burst to its first phrase. It includes
  // delivery, typing and read receipts alongside any animation.
  const bursts = []
  window.markBurst = () => bursts.push({frames:0, over50:0})
  let longTasks=0, longestTask=0
  const record = entries => {
    for (const entry of entries) {
      longTasks++
      longestTask=Math.max(longestTask, entry.duration)
    }
  }
  let observer
  if (PerformanceObserver.supportedEntryTypes?.includes('longtask')) {
    observer=new PerformanceObserver(list=>record(list.getEntries()))
    observer.observe({entryTypes:['longtask']})
  }
  let last, handle, interaction=-Infinity, slowNearInput=0
  const mark=()=>{ interaction=performance.now() }
  const events=['focusin','input','pointerdown']
  for (const event of events) document.addEventListener(event, mark, true)
  function tick(now) {
    if (last !== undefined) {
      intervals.push(now-last)
      const burst=bursts.at(-1)
      if (burst) {
        burst.frames++
        if (now-last>50) burst.over50++
      }
      if (now-last>50 && interaction>=last-250) slowNearInput++
    }
    last=now
    handle=requestAnimationFrame(tick)
  }
  handle=requestAnimationFrame(tick)
  window.stopFrames=()=>{
    cancelAnimationFrame(handle)
    for (const event of events) document.removeEventListener(event, mark, true)
    if (observer) {
      record(observer.takeRecords())
      observer.disconnect()
    }
    intervals.sort((a,b)=>a-b)
    return {
      frames:intervals.length,
      p50ms:Math.round(intervals[Math.floor(intervals.length*.5)]*10)/10,
      p95ms:Math.round(intervals[Math.floor(intervals.length*.95)]*10)/10,
      over50:intervals.filter(t=>t>50).length,
      slowNearInput,
      bursts,
      maxMs:Math.round(intervals.at(-1)),
      ...(observer && {longTasks, longestTaskMs:Math.round(longestTask)})
    }
  }
}
"""


def run(browser, opt):
    total, rate, mobile = opt.messages, opt.rate, opt.mobile
    rows = [dict(id=f"m{i}", seq=i, author="b", kind="text", text=f"Строка {i}",
                 createdAt=1700000000000+i*60000, reactions={}, readBy=["a", "b"])
            for i in range(1, HISTORY+1)]
    rows[0]["pinned"] = True
    with server_for(rows, opt.root) as (base, keys):
        pages, errors, sessions = [], [], []
        for key in keys:
            page = browser.new_page(viewport={"width": 375, "height": 812}, service_workers="block",
                                    device_scale_factor=3 if mobile else 1, has_touch=mobile, is_mobile=mobile)
            page.set_default_timeout(15000)
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.add_init_script("localStorage.setItem('forever.gift.done','1')")
            page.goto(f"{base}/?chat=1&season=snow#key={key}")
            page.locator(".pinned-bar").wait_for()
            page.locator(".splash-screen").wait_for(state="detached")
            page.locator(".ambient").wait_for()
            if opt.hide_layer:
                # Control only: keep generation, drawing and the original clock.
                page.add_style_tag(content=".effect-layer {visibility:hidden!important}")
            pages.append(page)
            if not os.getenv("WEBKIT"):
                cdp = page.context.new_cdp_session(page)
                cdp.send("Performance.enable")
                cdp.send("Emulation.setCPUThrottlingRate", {"rate": rate})
                sessions.append(cdp)

        # A separate idle interval on the same screens helps distinguish
        # background animation cost from local input and incoming messages.
        for page in pages:
            page.evaluate(START)
        pages[0].wait_for_timeout(5000)
        for i, page in enumerate(pages):
            print("idle", i+1, page.evaluate("stopFrames()"), flush=True)
            if opt.measure_work:
                page.evaluate(WORK, HISTORY)
            page.evaluate(START)
        tasks = [metrics(cdp)["TaskDuration"] for cdp in sessions]
        start = monotonic()
        expected = []
        durations = []
        late = 0
        for i in range(total):
            sender, receiver = pages[i % 2], pages[1 - i % 2]
            if opt.interval_ms and i:
                delay = i * opt.interval_ms - (monotonic()-start)*1000
                if delay > 0:
                    sender.wait_for_timeout(delay)
                else:
                    late += 1
            if i % 10 == 0:
                for page in pages:
                    page.evaluate("markBurst()")
            effect = not opt.text_only and i % 10 == 0
            phrase = PHRASES[(i // 10) % len(PHRASES)] if effect else "Тест"
            text = f"{phrase} №{i+1}"
            began = monotonic()
            with sender.expect_response(lambda r: r.request.method == "POST" and
                                        r.url == base + "/api/messages") as sent:
                send(sender, text)
            assert sent.value.ok, sent.value.status
            mid = sent.value.json()["message"]["id"]
            expected.append((mid, text))
            selector = "#m-" + mid
            receiver.locator(selector).wait_for()
            assert text in receiver.locator(selector).inner_text()
            sender.locator(selector + " .st.read").wait_for()
            durations.append(round(1000*(monotonic()-began)))
            if effect:
                receiver.locator(".effect-layer").wait_for(state="attached")
                # The first client sends every tenth message in this scenario.
                assert sender.locator(".effect-layer").count() == 0
            assert not errors, errors
            if (i+1) % 30 == 0:
                print("delivered and read", i+1, "seconds", round(monotonic()-start, 1), flush=True)

        for page in pages:
            page.locator(".effect-layer").wait_for(state="detached")
        elapsed = monotonic() - start
        if opt.interval_ms:
            print("interval ms", opt.interval_ms, "missed starts", late, flush=True)
        durations.sort()
        print("driver fill to read ms p50/p95", durations[total//2], durations[int(total*.95)], flush=True)
        reports = [page.evaluate("stopFrames()") for page in pages]
        for i, stats in enumerate(reports):
            assert stats["frames"] > 0
            bursts = stats.pop("bursts")
            assert len(bursts) == (total+9)//10
            if sessions:
                task = metrics(sessions[i])["TaskDuration"] - tasks[i]
                stats["taskMsPerSecond"] = round(task*1000/elapsed)
            if opt.measure_work:
                counts = pages[i].evaluate("window.work")
                assert bool(counts["effectFrames"]) == (i == 1 and not opt.text_only)
                receipts = sorted(pages[i].evaluate("window.receipts"))
                assert len(receipts) == (total+1-i)//2
                if receipts:
                    print("click to read mark ms p50/p95", i+1, receipts[len(receipts)//2],
                          receipts[int(len(receipts)*.95)], flush=True)
                print("work", i+1, counts, flush=True)
            print("client", i+1, stats, flush=True)
            print("slow frames / frames by burst", " ".join(
                f"{'text' if opt.text_only else PHRASES[n % len(PHRASES)]}={b['over50']}/{b['frames']}"
                for n, b in enumerate(bursts)), flush=True)
        for i, page in enumerate(pages):
            result = page.request.get(base + f"/api/messages?after={HISTORY}",
                                      headers={"x-forever-key": keys[i]})
            assert result.ok, result.status
            messages = result.json()["messages"]
            assert [(m["id"], m["text"]) for m in messages] == expected
            assert all(set(m["readBy"]) == {"a", "b"} for m in messages)
            assert len({m["id"] for m in messages}) == total
            page.close()
        assert not errors, errors
        print("PASS", total, "messages in order, no duplicates, both clients read all")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--messages", type=int, default=120)
    parser.add_argument("--rate", type=int, default=1)
    parser.add_argument("--mobile", action="store_true", help="Mobile viewport with touch and DPR 3")
    parser.add_argument("--root", type=Path, default=ROOT)
    parser.add_argument("--interval-ms", type=int, default=0, help="Target start-to-start interval")
    parser.add_argument("--hide-layer", action="store_true", help="Diagnostic: hide the drawn canvas with CSS")
    parser.add_argument("--measure-work", action="store_true", help="Diagnostic: count sorts and segmentation, time effect callbacks")
    parser.add_argument("--text-only", action="store_true", help="Send neutral phrases without triggering effects")
    opt = parser.parse_args()
    if opt.messages < 1 or opt.rate < 1 or opt.interval_ms < 0 or (os.getenv("WEBKIT") and opt.rate != 1):
        parser.error("Use positive counts and rates. CPU throttling requires Chromium.")
    with sync_playwright() as pw:
        browser = pw.webkit.launch() if os.getenv("WEBKIT") else pw.chromium.launch(executable_path=os.getenv("CHROME_BIN"))
        run(browser, opt)
        browser.close()
