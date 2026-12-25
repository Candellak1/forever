"""After npm run build, verify the draft and recent emoji in two local profiles."""
import os
from pathlib import Path

from paired import button, pair


with pair(webkit=bool(os.getenv("WEBKIT"))) as (a, b):
    field = a.locator(".field textarea")
    field.fill("АБ")
    field.evaluate("el => el.setSelectionRange(1, 1)")
    button(a, "Эмодзи").click()
    recent = a.locator('.emoji-picker [data-index="0"] button')

    def order():
        return recent.evaluate_all("buttons => buttons.map(el => el.getAttribute('aria-label'))")

    recent.first.wait_for()
    original = order()
    for i in [3, 5, 3]:
        recent.nth(i).click()
        assert order() == original
    expected = 160 if (Path(__file__).resolve().parents[1] / "dist/emoji/apple-160").is_dir() else 64
    a.wait_for_function("""width => {
        const draft = document.querySelectorAll('.draft-layer img')
        const picker = document.querySelector('.emoji-grid img')
        return draft.length === 3 && [...draft, picker].every(img => img.naturalWidth === width)
    }""", arg=expected)
    assert field.input_value() == "А" + original[3] + original[5] + original[3] + "Б"
    button(a, "Стереть").click()
    assert field.input_value() == "А" + original[3] + original[5] + "Б"
    button(a, "Клавиатура").click()
    field.fill("Привет 👨‍👩‍👧‍👦")
    button(a, "Эмодзи").click()
    recent.first.wait_for()
    assert order()[:2] == [original[3], original[5]]
    button(a, "Стереть").click()
    assert field.input_value() == "Привет "
    recent.first.click()
    button(a, "Отправить").click()
    b.locator(".history .bubble .text").get_by_alt_text(original[3]).wait_for()
    assert field.input_value() == ""
    assert not a.locator(".draft-layer").count()
    print("Picker, draft, recents, grapheme deletion and delivery OK")

    button(a, "Эмодзи").click()
    hand = a.locator('[data-index="0"] [data-tone="🫶"]')
    hand.click(delay=570)
    shades = a.locator(".tone-strip button")
    shades.first.wait_for()
    assert shades.count() == 6 and not field.input_value()
    shades.nth(4).click()
    assert field.input_value() == "🫶🏾"
    a.locator('.draft-layer img[alt="🫶🏾"]').wait_for()
    button(a, "Стереть").click()
    assert not field.input_value()
    button(a, "Клавиатура").click()
    button(a, "Эмодзи").click()
    assert order()[0] == "🫶🏾" and "🫶" not in order()
    recent.first.click()
    button(a, "Отправить").click()
    message = b.locator('.history .jumbo img[alt="🫶🏾"]')
    message.wait_for()
    b.wait_for_function("width => document.querySelector('.history .jumbo img').naturalWidth === width", arg=expected)
    message.click()
    button(b, "Все реакции").click()
    button(b, "Поставить 🫶").first.click(delay=570)
    b.locator(".tone-strip button").nth(1).click()
    a.locator('.history .message-reaction img[alt="🫶🏻"]').wait_for()
    print("Tone hold, persistence, delivery, deletion and reaction OK")
