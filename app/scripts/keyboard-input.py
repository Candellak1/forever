"""Check mobile text hints and focus after sending. The actual IME needs a phone."""
import os

from playwright.sync_api import sync_playwright
from history_fixture import server_for


with server_for([]) as (base, keys), sync_playwright() as pw:
    browser = (pw.webkit.launch() if os.getenv("WEBKIT") else
               pw.chromium.launch(executable_path=os.getenv("CHROME_BIN")))
    page = browser.new_page(viewport={"width": 390, "height": 470}, is_mobile=True,
                            has_touch=True, service_workers="block")
    page.set_default_timeout(8000)
    page.add_init_script("localStorage.setItem('forever.gift.done','1')")
    page.goto(base + "/?chat=1#key=" + keys[0])
    field = page.locator(".field textarea")
    page.locator(".splash-screen").wait_for(state="detached")
    field.tap()
    field.evaluate("""el => {
        window.blurs = 0
        el.addEventListener('blur', () => window.blurs++)
    }""")
    cases = [("Привет)", True), ("Ещё раз!)  ", True), ("Договорились", False),
             ("В 17:30", True), ("Цена 5 ₽", True), ("Да 😊", False), ("Увидимся?", True)]
    for i, (text, refresh) in enumerate(cases):
        field.fill(text)
        before = field.get_attribute("inputmode")
        page.get_by_role("button", name="Отправить", exact=True).tap()
        page.locator(".history .row-wrap").nth(i).wait_for()
        after = field.get_attribute("inputmode")
        assert after in (None, "text") and (after != before) == refresh, (text, before, after)
        assert field.evaluate("el => !el.value && el === document.activeElement && !window.blurs")
        assert page.locator(".history .row-wrap").count() == i + 1
    page.keyboard.insert_text("Строка")
    page.keyboard.press("Enter")
    assert field.input_value() == "Строка\n"
    print("Mobile text hints, uninterrupted focus and newline OK")
    browser.close()
