"""Verify that cached rows keep current handlers, neighbours and quotes."""
import os
from pathlib import Path
from paired import button, pair, send


def action(page, index, label):
    row = page.locator(".history .row-wrap").nth(index)
    row.locator(".bubble").click(button="right")
    page.locator(".menu-layer").get_by_text(label, exact=True).click()
    page.locator(".menu-layer").wait_for(state="detached")


with pair(webkit=bool(os.getenv("WEBKIT"))) as (a, b):
    send(a, "Первая строка")
    a.locator(".st.read").wait_for()
    b.locator(".bubble.first.last").wait_for()
    send(a, "Вторая строка")
    for page in (a, b):
        page.locator(".bubble.first:not(.last)").wait_for()
        page.locator(".bubble.last:not(.first)").wait_for()
    action(b, 0, "Ответить")
    send(b, "Ответ 🥰")
    for page in (a, b):
        page.locator(".reply-quote").get_by_text("Первая строка", exact=True).wait_for()
        page.locator(".history .apple-emoji").wait_for()
    action(a, 0, "Изменить")
    a.locator("textarea").first.fill("Правка")
    button(a, "Сохранить изменение").click()
    for page in (a, b):
        page.locator(".reply-quote").get_by_text("Правка", exact=True).wait_for()
    b.locator(".history .bubble").first.dblclick()
    for page in (a, b):
        page.locator(".history [data-reaction]").wait_for()
    b.locator(".history [data-reaction]").click()
    a.locator(".history [data-reaction]").wait_for(state="detached")
    action(a, 1, "Выбрать")
    a.locator(".history .bubble").first.click()
    a.get_by_text("Выбрано: 2", exact=True).wait_for()
    button(a, "Отменить выбор").click()
    a.locator(".history .selected").wait_for(state="detached")
    button(a, "Назад").click()
    a.locator(".tabbar").wait_for()
    send(b, "❤️")
    mark = b.locator(".jumbo .st")
    mark.locator('path[fill="none"][stroke="currentColor"]').wait_for()
    outline = mark.locator("path").get_attribute("d")
    a.locator(".tabbar").get_by_text("Чат", exact=True).click()
    mark.locator('path[fill="currentColor"]').wait_for()
    assert mark.locator("path").get_attribute("d") == outline
    expected = 160 if (Path(__file__).resolve().parents[1] / "dist/emoji/apple-160").is_dir() else 64
    for page in (a, b):
        page.wait_for_function("width => document.querySelector('.jumbo .apple-emoji')?.naturalWidth === width", arg=expected)
    action(a, 0, "Удалить")
    button(a, "Удалить у нас обоих").click()
    for page in (a, b):
        page.locator(".reply-quote").get_by_text("Сообщение удалено", exact=True).wait_for()
        assert page.locator(".history .row-wrap").count() == 4
    print("grouping, reply, edit, reaction toggle, selection, emoji and deletion OK")
