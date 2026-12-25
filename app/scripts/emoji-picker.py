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
