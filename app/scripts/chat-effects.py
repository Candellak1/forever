"""Verify word effects with two isolated profiles and a real local WebSocket."""
import os

from paired import button, pair, send


def starts(page):
    return page.evaluate("window.effectStarts")


def probe(page):
    page.evaluate("""() => {
      window.effectStarts=0
      const get=HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext=function(...args) {
        if (this.classList.contains('effect-layer')) window.effectStarts++
        return get.apply(this,args)
      }
    }""")


def enter(page):
    page.locator(".tabbar").get_by_text("Чат", exact=True).click()
    page.locator(".history").wait_for()


with pair(webkit=bool(os.getenv("WEBKIT"))) as (a, b):
    for page in (a, b):
        probe(page)
    for i, phrase in enumerate(["Люблю", "Скучаю", "Обнимаю", "Целую", "Поздравляю", "С новым годом"]):
        sender, receiver = (a, b) if i % 2 == 0 else (b, a)
        before, target = starts(sender), starts(receiver) + 1
        send(sender, phrase)
        receiver.wait_for_function("n => window.effectStarts === n", arg=target)
        sender.locator(".row-wrap.out").last.locator(".st.read").wait_for()
        assert starts(sender) == before
    assert starts(a) == starts(b) == 3

    button(b, "Назад").click()
    b.locator(".tabbar").wait_for()
    send(a, "Люблю тебя")
    b.locator(".tabbar .badge").wait_for()
    b.wait_for_timeout(1800)  # Beyond the old 1.5 s cutoff for opening chat.
    enter(b)
    b.wait_for_function("window.effectStarts === 4")
    a.locator(".row-wrap.out").last.locator(".st.read").wait_for()
    button(b, "Назад").click()
    enter(b)
    send(a, "Привет")
    b.get_by_text("Привет", exact=True).wait_for()
    assert starts(a) == 3 and starts(b) == 4

    b.evaluate("localStorage.setItem('forever.prefs', JSON.stringify({v:4,effects:false}))")
    b.goto(b.url.split('?')[0] + '?chat=1')
    b.locator(".history").wait_for()
    b.locator(".splash-screen").wait_for(state="detached")
    probe(b)
    send(a, "Очень скучаю")
    b.get_by_text("Очень скучаю", exact=True).wait_for()
    a.locator(".row-wrap.out").last.locator(".st.read").wait_for()
    assert starts(a) == 3 and starts(b) == 0
    print("Six incoming effects, delayed opening, no sender or history replay, local opt-out OK")
