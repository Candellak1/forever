"""Bake the static sky at three aspect ratios. Run with Python Playwright and Node 24+."""
import base64
from pathlib import Path
import subprocess
from playwright.sync_api import sync_playwright

here = Path(__file__).resolve().parent
output = here.parents[1] / "src/app/winter"
source = subprocess.check_output(
    ["node", "--input-type=module", "-e",
     "import {paintLake} from './wishLake.ts'; console.log(paintLake.toString())"],
    cwd=here, text=True,
)
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="chrome")
    page = browser.new_page(device_scale_factor=2)
    page.set_content("<canvas></canvas>")
    page.add_script_tag(content=source)
    for name, width, height in [("tall", 414, 862), ("portrait", 510, 560), ("wide", 860, 528)]:
        data = page.evaluate("""([width,height]) => {
          const canvas = document.querySelector('canvas')
          canvas.style.width = width + 'px'
          canvas.style.height = height + 'px'
          paintLake(canvas)
          return canvas.toDataURL('image/webp', .94)
        }""", [width, height])
        assert data.startswith("data:image/webp;base64,")
        (output / f"lake-{name}.webp").write_bytes(base64.b64decode(data.split(",")[1]))
    browser.close()
