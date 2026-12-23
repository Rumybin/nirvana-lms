import { expect, test } from "@playwright/test"

import { openSample, phone, read } from "./help"

// A laptop can share the site over Wi-Fi without https. Browsers switch some features off on such an address.
test.use({
  ...phone,
  baseURL: "http://laptop.test:8092",
  launchOptions: { args: ["--host-resolver-rules=MAP laptop.test 127.0.0.1"] },
})

test("a phone on the same Wi-Fi can practice cards and copy the invite", async ({ page }) => {
  await openSample(page, "Open as a member")
  expect(await page.evaluate(() => window.isSecureContext)).toBe(false)

  const due = async () => (await read<{ due: boolean }[]>(page, "/cards")).filter((card) => card.due).length
  const before = await due()
  await page.goto("/learn/cards/play?deck=due")
  await page.getByRole("button", { name: "Show the answer" }).click()
  await page.getByRole("button", { name: "I know this" }).click()
  await page.getByRole("button", { name: "Stop and go back" }).click()
  await expect.poll(due).toBe(before - 1)

  await page.goto("/admin")
  await page.getByRole("button", { name: "More" }).click()
  await page.getByRole("button", { name: "Invite" }).click()
  await page.getByRole("button", { name: "Copy the link" }).click()
  await expect(page.getByText("Link copied")).toBeVisible()
  await page.goto("/admin/settings")
  const name = page.getByLabel("Name of the site")
  await name.fill("")
  await name.press("ControlOrMeta+v")
  await expect(name).toHaveValue(/^http:\/\/laptop\.test:8092\/join\/\w+$/)
})
