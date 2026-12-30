"""Render the Bella Italia desktop showcase.

Start the Vite server first (npm run dev -- --host 127.0.0.1), then run:
  python scripts/render-desktop-demo.py --url http://127.0.0.1:5173
Requires Python Playwright, a Chromium installation, and ffmpeg on PATH.
Use --chromium /path/to/chromium to select an existing browser.
"""
import argparse
import subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument("--url", default="http://127.0.0.1:5173")
parser.add_argument("--chromium")
args = parser.parse_args()

root = Path(__file__).resolve().parents[1]
output = root / "public" / "chatbot-demo-desktop.mp4"
poster = root / "public" / "chatbot-demo-desktop-poster.jpg"
fps = 24
duration = 11

with sync_playwright() as p:
    browser = p.chromium.launch(
        executable_path=args.chromium,
        headless=True,
        args=["--no-sandbox"],
    )
    page = browser.new_page(
        viewport={"width": 1280, "height": 720}, device_scale_factor=1.5
    )
    page.goto(f"{args.url.rstrip('/')}/restaurant-demo/desktop?frame=0", wait_until="networkidle")
    page.locator("main[data-render-time]").wait_for()
    page.evaluate("document.fonts.ready")

    def seek(ms):
        page.evaluate(
            "(ms) => window.dispatchEvent(new CustomEvent('bella-render-frame', { detail: ms }))",
            ms,
        )
        page.wait_for_function(
            "(ms) => document.querySelector('main[data-render-time]')?.dataset.renderTime === String(ms)",
            arg=ms,
        )

    seek(10000)
    page.screenshot(path=str(poster), type="jpeg", quality=94)
    encoder = subprocess.Popen([
        "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
        "-f", "image2pipe", "-framerate", str(fps), "-vcodec", "mjpeg", "-i", "-",
        "-an", "-c:v", "libx264", "-preset", "fast", "-crf", "20", "-threads", "4",
        "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(output)
    ], stdin=subprocess.PIPE)
    try:
        for index in range(fps * duration):
            seek(round(index * 1000 / fps))
            encoder.stdin.write(page.screenshot(type="jpeg", quality=92))
            if index % fps == 0:
                print(f"Rendered second {index // fps + 1}/{duration}", flush=True)
        encoder.stdin.close()
        if encoder.wait() != 0:
            raise RuntimeError("ffmpeg failed")
    finally:
        if encoder.poll() is None:
            encoder.kill()
        browser.close()
print(f"Created {output.name} and {poster.name}")
