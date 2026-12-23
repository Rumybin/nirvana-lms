import { expect, test } from "@playwright/test"

import { openCourse, openEditor, openLesson, openSample, phone, read } from "./help"

test("a phone joins with the code and its answer shows up for the admin without a reload", async ({ page, browser }) => {
  await openSample(page, "Open the admin side")
  const { workspace } = await read<{ workspace: { join_code: string } }>(page, "/me")

  const other = await browser.newContext(phone)
  const mobile = await other.newPage()
  await mobile.goto(`/join/${workspace.join_code}`)
  await mobile.getByLabel("First name").fill("Sekar")
  await mobile.getByText("TIM", { exact: true }).click()
  await mobile.getByRole("button", { name: "Start learning" }).click()
  await mobile.waitForURL("**/learn")
  await expect(page.getByText("Sekar, TIM joined")).toBeVisible({ timeout: 12_000 })

  await openLesson(mobile, "Read your numbers", "Write it in one line")
  await mobile.getByRole("button", { name: "Answer 1 question" }).click()
  await mobile.getByRole("radio", { name: "Nothing" }).click()
  await mobile.getByRole("button", { name: "I am sure" }).click()
  await expect(page.getByText("Someone in TIM was sure, and wrong").first()).toBeVisible({ timeout: 12_000 })

  await mobile.goto("/admin")
  await expect(mobile).not.toHaveURL(/admin/)
  await other.close()
})

test("an admin edits a question, a member sees it, and undo brings the old one back", async ({ page }) => {
  await openSample(page, "Open the admin side")
  await openEditor(page, "Read your numbers", "Write it in one line")
  await page.getByRole("button", { name: /What is missing here/ }).click()
  const prompt = page.getByLabel("Question", { exact: true })
  const old = await prompt.inputValue()
  await prompt.fill("Which part does this line miss?")
  await page.getByRole("button", { name: "Save", exact: true }).click()
  await expect(page.getByText("Question saved")).toBeVisible()

  const id = page.url().match(/lessons\/([\w-]+)/)![1]
  const seen = async () => (await read<{ questions: { prompt: string }[] }>(page, `/lessons/${id}`)).questions[0].prompt
  expect(await seen()).toBe("Which part does this line miss?")
  await page.getByRole("button", { name: "Undo" }).click()
  await expect.poll(seen).toBe(old)
})

test("questions come in from a sheet, and one bad row stops the whole import", async ({ page }) => {
  await openSample(page, "Open the admin side")
  await openEditor(page, "HR Tools Education", "Personal Goal Setting")
  const head = "question id\tquestion\toption A\toption B\toption C\tcorrect option\texplanation shown after answer\tstop at"
  const good = "Q1\tWho owns the goal?\tYou\tNobody\tThe site\tA\tIt is your goal.\t0:12"
  await page.getByRole("button", { name: "More for this lesson" }).click()
  await page.getByRole("menuitem", { name: "Import from Excel" }).click()
  await page.getByLabel(/copy the cells/).fill(`${head}\n${good}\nQ2\tWhich one?\tThis\tThat\t\tE\t\t\n`)
  await page.getByRole("button", { name: "Import 2 questions" }).click()
  await expect(page.getByText("Nothing was imported")).toBeVisible()

  await page.getByRole("button", { name: "Choose another file" }).click()
  const card = "card id\tfront\tback\tlinked question\nC1\tWho owns the goal?\tYou do.\tQ1"
  await page.getByLabel(/copy the cells/).fill(`${head}\n${good}\n\n${card}\n`)
  await page.getByRole("button", { name: "Import 1 question and 1 card" }).click()
  await expect(page.getByText("Added 1 question and 1 card")).toBeVisible()
  await expect(page.getByRole("button", { name: /Who owns the goal/ })).toContainText("At 0:12")
})

test("proof goes from a member to a lead and grows the last leaf", async ({ page }) => {
  await openSample(page, "Open as a member")
  await openLesson(page, "The exchange route", "From sign-up to completed")
  await page.getByRole("tab", { name: /Use$/ }).click()
  await page.getByRole("button", { name: "Add your proof" }).first().click()
  await page.getByLabel("What did you do?").fill("Dina asked who pays the flight. I checked it and answered.")
  await page.getByRole("button", { name: "Send to your lead" }).click()
  await expect(page.getByText("Waiting for your lead")).toBeVisible()

  await page.goto("/admin/inbox")
  await page.getByLabel("Order").selectOption("Newest first")
  const open = page.getByRole("article")
  await expect(open).toContainText("Dina asked who pays the flight")
  await open.getByRole("button", { name: "I saw it, confirm" }).click()
  await expect(open).not.toContainText("Dina asked who pays the flight")
  const { skills } = await read<{ skills: { name: string; proven: boolean }[] }>(page, "/learn")
  expect(skills.find((skill) => skill.name === "Explain the exchange route")?.proven).toBe(true)
})

test("an admin changes the look and the name of the site, and can take it back", async ({ page }) => {
  await openSample(page, "Open the admin side")
  await page.goto("/admin/settings")
  await page.getByLabel("Name of the site").fill("Clover School")
  await page.getByRole("button", { name: "Green", exact: true }).click()
  await page.getByRole("button", { name: "Save for everyone" }).click()
  await expect(page.getByText("The site is updated for everyone")).toBeVisible()
  await page.goto("/learn")
  await expect(page.getByText("Clover School").first()).toBeVisible()
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--brand").trim())).toBe("#17694a")

  await page.goto("/admin/settings?tab=history")
  await page.getByRole("button", { name: "Undo" }).first().click()
  await expect.poll(async () => (await read<{ settings: { name: string } }>(page, "/me")).settings.name).toBe("Nirvana Learning")
})

test("lessons can be moved with the keyboard", async ({ page }) => {
  await openSample(page, "Open the admin side")
  await openCourse(page, "Read your numbers")
  const titles = () => page.locator("a[href^='/admin/lessons/'] .leading-tight").allInnerTexts()
  await expect.poll(titles).toEqual(["Find the narrowest step", "Write it in one line"])
  const saved = page.waitForResponse((response) => response.url().endsWith("/items/lessons/order") && response.ok())
  await page.getByRole("button", { name: "Move this row" }).nth(1).focus()
  for (const press of ["Space", "ArrowDown", "Space"]) {
    await page.keyboard.press(press)
    await page.waitForTimeout(300)
  }
  await saved
  await page.reload()
  await expect.poll(titles).toEqual(["Write it in one line", "Find the narrowest step"])
})

test("a decision from the home page turns into a notice for the function", async ({ page }) => {
  await openSample(page, "Open the admin side")
  const open = async () =>
    (await read<{ decisions: { closed_at: string | null }[] }>(page, "/admin/insight")).decisions.filter((item) => !item.closed_at).length
  const before = await open()
  await page
    .getByRole("button", { name: /^Assign/ })
    .first()
    .click()
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Assign/ })
    .click()
  await expect.poll(open).toBe(before + 1)
})
