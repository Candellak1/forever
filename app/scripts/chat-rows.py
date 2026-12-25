"""Verify that cached rows keep current handlers, neighbours and quotes."""
import os
from pathlib import Path
from paired import button, pair, send


def action(page, index, label):
    row = page.locator(".history .row-wrap").nth(index)
    row.locator(".bubble").click(button="right")
    page.locator(".menu-layer").get_by_text(label, exact=True).click()
    page.locator(".menu-layer").wait_for(state="detached")


def hold(page, index):
    row = page.locator(".history .bubble").nth(index)
    row.hover()
    page.mouse.down()
    page.wait_for_timeout(550)
    page.mouse.up()
    page.get_by_text("Выбрано: 1", exact=True).wait_for()
    assert not page.locator(".menu-layer").count()


with pair(webkit=bool(os.getenv("WEBKIT"))) as (a, b):
    send(a, "Первая строка")
    a.locator(".st.read").wait_for()
    b.locator(".bubble.first.last").wait_for()
    send(a, "Вторая строка")
    for page in (a, b):
        page.locator(".bubble.first:not(.last)").wait_for()
        page.locator(".bubble.last:not(.first)").wait_for()
    # Both gutters belong to the message, including the 12px history padding.
    for page, x in ((a, 4), (b, 371)):
        row = page.locator(".history .row").first
        row.hover()
        box = row.bounding_box()
        y = box["y"] + box["height"] / 2
        page.mouse.click(x, y)
        page.locator(".menu-preview").get_by_text("Первая строка", exact=True).wait_for()
        page.mouse.click(4, 10)
        page.locator(".menu-layer").wait_for(state="detached")
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x, y + 12, steps=4)
        page.mouse.up()
        page.wait_for_timeout(350)
        assert not page.locator(".menu-layer").count()
    print("Both row edges and drag suppression OK")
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
    hold(a, 1)
    button(a, "Поставить 🥰").click()
    a.locator(".selection-header").wait_for(state="detached")
    b.locator(".history .bubble").nth(1).click()
    b.locator(".reaction-summary").get_by_text("1 реакция").wait_for()
    assert not b.locator(".action-list").get_by_text("Изменить").count()
    b.locator(".action-list").get_by_text("Закрепить").click()
    a.locator(".pinned-bar").wait_for()
    a.evaluate("Object.defineProperty(navigator,'clipboard',{value:{writeText:async t=>window.copied=t}})")
    hold(a, 1)
    button(a, "Ещё действия").click()
    button(a, "Скопировать").click()
    assert a.evaluate("window.copied") == "Вторая строка"
    hold(a, 1)
    button(a, "Изменить").click()
    assert a.locator("textarea").first.input_value() == "Вторая строка"
    assert a.locator("textarea").first.evaluate("field => field === document.activeElement")
    button(a, "Отменить").click()
    hold(a, 2)
    assert not a.locator(".selection-header [aria-label=Изменить]").count()
    a.locator(".select-toggle").first.click()
    a.get_by_text("Выбрано: 2", exact=True).wait_for()
    assert not a.locator(".reaction-bar,.selection-header [aria-label=Ответить]").count()
    button(a, "Копировать выбранное").click()
    assert a.evaluate("window.copied") == "Вторая строка\nОтвет 🥰"
    hold(a, 2)
    a.locator(".select-toggle").first.click()
    button(a, "Удалить").click()
    assert not button(a, "Удалить у нас обоих").count()
    button(a, "Отмена").click()
    button(a, "Переслать").click()
    button(a, "Переслать в чат").click()
    for page in (a, b):
        page.locator(".forward-origin").nth(1).wait_for()
        forwarded = page.locator(".bubble:has(.forward-origin)")
        assert forwarded.count() == 2
        assert forwarded.first.locator(".text").inner_text() == "Вторая строка"
        assert forwarded.last.locator(".text").inner_text().startswith("Ответ")
        assert not forwarded.locator(".message-reaction,.reply-quote").count()
    print("grouping, reply, edit, reactions, selection, copy, pin, emoji, deletion and forwarding OK")
