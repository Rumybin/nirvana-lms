import { readFileSync } from "node:fs"

import { expect, test } from "@playwright/test"

import { jump, openSample, phone, read, rightAnswer } from "./help"

test.use(phone)

test("one link opens the module: the video stops, explains a wrong answer and saves the lesson", async ({ page }) => {
  await page.goto("/module")
  await expect(page.getByRole("heading", { level: 1, name: "PDP and KPI setting" })).toBeVisible()
  const panel = page.getByRole("region", { name: /Question \d of 8/ })

  await page.getByRole("button", { name: "Play the video" }).click()
  await jump(page, 9.6)
  await expect(panel).toBeVisible()
  const video = await page.locator("video").evaluate((v: HTMLVideoElement) => ({ paused: v.paused, time: v.currentTime }))
  expect(video.paused).toBe(true)
  expect(Math.abs(video.time - 10.6)).toBeLessThan(0.4)

  await panel.getByRole("radio", { name: "# of weekly meetings attended" }).click()
  await panel.getByRole("button", { name: "I am sure" }).click()
  await expect(panel.getByText("You were sure, and it is not this one")).toBeVisible()
  const again = panel.getByRole("button", { name: "Try again" })
  await expect(again).toBeInViewport()
  await again.click()
  await expect(panel.getByRole("radio", { name: "# of weekly meetings attended" })).toBeDisabled()

  for (let n = 1; n <= 8; n++) {
    if (n === 4) await jump(page, 14.8)
    if (n === 7) await jump(page, 18.2)
    await expect(page.getByRole("region", { name: `Question ${n} of 8` })).toBeVisible()
    const prompt = await panel.getByRole("heading").innerText()
    await panel.getByRole("radio", { name: rightAnswer(prompt) }).click()
    await panel.getByRole("button", { name: "I am sure" }).click()
    await panel.getByRole("button", { name: "Continue" }).click()
  }
  await expect(page.getByRole("heading", { name: "Lesson done" })).toBeVisible()
  await expect(page.getByText("7 of 8 right at once.")).toBeVisible()

  const file = page.waitForEvent("download")
  await page.getByRole("link", { name: "Your result as CSV" }).click()
  const csv = readFileSync(await (await file).path(), "utf8")
  const line = csv.split("\n").find((row) => row.includes("PDP and KPI setting"))
  expect(line).toContain("finished")
  expect(line).toContain(",88,")
})

test("the video shows its length even when it is ready before the page", async ({ page }) => {
  // On a real network the page comes a moment later than the video. The length was lost in 4 of 10 visits.
  await page.route(/\/api\/|assets\/.*\.js/, async (route) => {
    await new Promise((done) => setTimeout(done, 40 + Math.random() * 220))
    await route.continue()
  })
  for (let n = 0; n < 8; n++) {
    await page.goto("/module")
    await expect(page.getByText(/\/ 0:19/)).toBeVisible()
  }
})

test("a card marked not yet comes back, and answers wait while the phone is offline", async ({ page, context }) => {
  await openSample(page, "Open as a member")
  await page.goto("/learn/cards")
  await page.getByRole("link", { name: "7 cards due today" }).click()
  const show = page.getByRole("button", { name: "Show the answer" })
  const card = page.getByRole("button", { name: /^Question: / })
  const first = await card.innerText()

  await show.click()
  await page.getByRole("button", { name: "Not yet" }).click()
  await context.setOffline(true)
  for (let n = 0; n < 2; n++) {
    await show.click()
    await page.getByRole("button", { name: "I know this" }).click()
  }
  await expect(card).toHaveText(first, { useInnerText: true })
  for (let n = 0; n < 5; n++) {
    await show.click()
    await page.getByRole("button", { name: "I know this" }).click()
  }
  await expect(page.getByText("You knew 6 of 7 at once.")).toBeVisible()

  await context.setOffline(false)
  await expect.poll(async () => (await read<{ due: boolean }[]>(page, "/cards")).filter((card) => card.due).length).toBeLessThanOrEqual(1)
})

test("a swipe answers a card that is turned over", async ({ page }) => {
  await openSample(page, "Open as a member")
  await page.goto("/learn/cards/play?deck=due")
  await page.getByRole("button", { name: /^Question: / }).click()
  const box = (await page.getByRole("button", { name: /Answer: / }).boundingBox())!
  await page.mouse.move(box.x + 100, box.y + 200)
  await page.mouse.down()
  await page.mouse.move(box.x + 260, box.y + 205, { steps: 6 })
  await page.mouse.up()
  await expect(page.getByText("1 of 7", { exact: true })).toBeVisible()
})

test("every page opens without errors and fits a small phone", async ({ page }) => {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text())
  })
  await page.setViewportSize({ width: 360, height: 740 })
  await openSample(page, "Open as a member")
  const member = ["/", "/how", "/learn", "/learn/courses", "/learn/cards", "/learn/cards/play?deck=due", "/learn/skills"]
  const home = ["now", "decisions", "results", "activity"].map((view) => `?view=${view}`)
  const inbox = ["proof", "notes", "questions"].map((tab) => `/inbox?tab=${tab}`)
  const settings = ["look", "rules", "teams", "files", "history", "access"].map((tab) => `/settings?tab=${tab}`)
  const admin = [...home, ...inbox, ...settings, "/skills", "/courses", "/calendar", "/people"].map((path) => `/admin${path}`)
  for (const path of [...member, ...admin]) {
    await page.goto(path)
    await expect(page.getByRole("heading").first()).toBeVisible()
    const extra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(extra, path).toBe(0)
  }
  // The first page asks who you are, and a new visitor is nobody yet.
  expect(errors.filter((text) => !text.includes("401"))).toEqual([])
})
