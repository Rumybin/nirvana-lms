// Draws the sample videos frame by frame. Usage: node tools/videos/render.mjs route 36 28
import { spawn } from "node:child_process"
import { once } from "node:events"
import { fileURLToPath } from "node:url"
import { chromium } from "@playwright/test"

const [name, length, poster] = process.argv.slice(2)
const fps = 24
const out = fileURLToPath(new URL(`../../public/media/${name}`, import.meta.url))
const page = await (await chromium.launch()).newPage({ viewport: { width: 1280, height: 720 } })
await page.goto(new URL("scenes.html", import.meta.url).href)
await page.evaluate(() =>
  Promise.all([document.fonts.load("800 90px Raleway"), document.fonts.load("400 50px Lato"), document.fonts.load("700 50px Lato")])
)

const ffmpeg = spawn(
  "ffmpeg",
  [
    "-y",
    "-loglevel",
    "error",
    "-f",
    "image2pipe",
    "-framerate",
    fps,
    "-c:v",
    "mjpeg",
    "-i",
    "-",
    "-c:v",
    "libx264",
    "-preset",
    "slow",
    "-crf",
    "24",
    "-pix_fmt",
    "yuv420p",
    "-g",
    fps * 2,
    "-movflags",
    "+faststart",
    `${out}.mp4`,
  ].map(String),
  { stdio: ["pipe", "inherit", "inherit"] }
)
for (let i = 0; i < Number(length) * fps; i++) {
  await page.evaluate(([scene, t]) => window.draw(scene, t), [name, i / fps])
  if (!ffmpeg.stdin.write(await page.screenshot({ type: "jpeg", quality: 92 }))) await once(ffmpeg.stdin, "drain")
}
ffmpeg.stdin.end()
await once(ffmpeg, "close")
await page.evaluate(([scene, t]) => window.draw(scene, t), [name, Number(poster)])
await page.screenshot({ type: "jpeg", quality: 82, path: `${out}.jpg` })
await page.context().browser().close()
