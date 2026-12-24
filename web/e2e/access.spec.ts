import AxeBuilder from "@axe-core/playwright"
import { expect, test, type Page } from "@playwright/test"

import { jump, openLesson, openSample, phone } from "./help"

/** The WCAG A and AA rules that a machine can check. */
async function problems(page: Page, name: string) {
  await page.waitForLoadState("networkidle")
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze()
  return violations.map((item) => `${name} ${item.id}: ${item.nodes.map((node) => node.target.join(" ")).join(", ")}`)
}

const groups = [
  { name: "learning", size: phone, paths: ["/", "/how", "/learn", "/learn/courses", "/learn/cards", "/learn/cards/play?deck=due", "/learn/skills"] },
  { name: "insight", size: {}, paths: ["/admin", "/admin?view=decisions", "/admin?view=results", "/admin?view=activity", "/admin/skills"] },
  {
    name: "teaching",
    size: {},
    paths: ["/how", "/admin/courses", "/admin/inbox", "/admin/inbox?tab=notes", "/admin/inbox?tab=questions", "/admin/calendar"],
  },
  {
    name: "managing",
    size: {},
    paths: ["/admin/people", "/admin/sheet", ...["look", "rules", "teams", "files", "history", "access"].map((tab) => `/admin/settings?tab=${tab}`)],
  },
]

for (const { name, size, paths } of groups) {
  test.describe(name, () => {
    test.use(size)
    test(`the pages for ${name} are accessible`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" })
      await openSample(page, "Open as a member")
      const found: string[] = []
      for (const path of paths) {
        await page.goto(path)
        found.push(...(await problems(page, path)))
      }
      expect(found).toEqual([])
    })
  })
}

test.describe("a lesson", () => {
  test.use(phone)
  test("a lesson, its question and its editor are accessible", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" })
    await openSample(page, "Open as a member")
    await openLesson(page, "HR Tools Education", "PDP and KPI setting")
    const found = await problems(page, "lesson")
    await page.getByRole("button", { name: "Play the video" }).click()
    await jump(page, 9.6)
    await expect(page.getByRole("region", { name: "Question 1 of 8" })).toBeVisible()
    found.push(...(await problems(page, "question")))
    await page.goto(page.url().replace("/learn/", "/admin/"))
    await expect(page.getByRole("button", { name: /^Questions/ })).toBeVisible()
    found.push(...(await problems(page, "editor")))
    expect(found).toEqual([])
  })
})
