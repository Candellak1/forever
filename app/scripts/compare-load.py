"""Compare two local dist folders under the same desktop Chromium emulation."""

import argparse
import os
from pathlib import Path
from statistics import median
from time import monotonic

from playwright.sync_api import sync_playwright
from stress import ROOT, fixture, metrics

TRIAL = """
async kind=>{
  const field=document.querySelector('textarea')
  const next=()=>new Promise(requestAnimationFrame)
  const set=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set
  const samples=[]
  let prev=await next(), start=prev
  do {
    if(kind==='typing'){
      set.call(field,'т'.repeat(samples.length+1))
      field.dispatchEvent(new Event('input',{bubbles:true}))
    }
    const now=await next()
    samples.push(now-prev)
    prev=now
  } while (kind==='typing'?samples.length<24:prev-start<3500)
  return samples
}"""


def trial(page, cdp, kind):
    if kind == "scroll":
        page.mouse.move(160, 400)
        page.mouse.wheel(0, -1000)
        page.wait_for_timeout(450)
        created = page.evaluate("createdUrls")
    before = metrics(cdp)
    start = monotonic()
    if kind == "scroll":
        samples = page.evaluate("""async()=>{
          const el=document.querySelector('.history')
          const next=()=>new Promise(requestAnimationFrame), samples=[]
          const top=el.scrollTop
          let prev=await next(), start=prev
          while(prev-start<4000){
            el.scrollTop -= Math.min(120,(samples.at(-1)||17)*1.8)
            const now=await next()
            samples.push(now-prev)
            prev=now
          }
          if (top-el.scrollTop < 5000) throw new Error('Insufficient scrolling')
          return samples
        }""")
    else:
        samples = page.evaluate(TRIAL, kind)
    elapsed = monotonic() - start
    after = metrics(cdp)
    result = {
        "p50": round(median(samples), 1),
        "p95": round(sorted(samples)[int(len(samples) * 0.95)], 1),
        "over50": sum(t > 50 for t in samples),
        "frames": len(samples),
        "task_ms": round((after["TaskDuration"] - before["TaskDuration"]) * 1000),
        "wall_ms": round(elapsed * 1000),
        "layouts": int(after["LayoutCount"] - before["LayoutCount"]),
    }
    if kind == "scroll":
        result["new_urls"] = page.evaluate("createdUrls") - created
    return result


if __name__ == "__main__":
    args = argparse.ArgumentParser()
    args.add_argument("baseline", type=Path)
    args.add_argument("--candidate", type=Path, default=ROOT / "dist")
    args.add_argument("--scroll-only", action="store_true")
    args.add_argument("--count", type=int, default=300)
    args.add_argument("--rates", type=int, nargs="+", default=[1, 4, 6])
    opt = args.parse_args()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROME_BIN"))
        for rate in opt.rates:
            for name, dist in [
                ("baseline", opt.baseline.resolve()),
                ("candidate", opt.candidate.resolve()),
            ]:
                page = browser.new_page(
                    viewport={"width": 375, "height": 812}, service_workers="block"
                )
                errors = []
                page.on("pageerror", lambda e, sink=errors: sink.append(str(e)))
                cdp = page.context.new_cdp_session(page)
                cdp.send("Performance.enable")
                fixture(page, dist, opt.count)
                cdp.send("HeapProfiler.collectGarbage")
                warm = metrics(cdp)
                cdp.send("Emulation.setCPUThrottlingRate", {"rate": rate})
                page.wait_for_timeout(1000)
                print(
                    name,
                    rate,
                    "x",
                    "rows",
                    page.locator(".row-wrap").count(),
                    "urls",
                    page.evaluate("urls.size"),
                    "warm heap MiB",
                    round(warm["JSHeapUsedSize"] / 2**20, 2),
                    "nodes",
                    warm["Nodes"],
                )
                for kind in ["scroll"] if opt.scroll_only else ["idle", "typing", "scroll"]:
                    print(name, rate, "x", kind, trial(page, cdp, kind), flush=True)
                assert not errors, errors
                page.close()
        browser.close()
