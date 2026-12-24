import { execFileSync } from "node:child_process"
import { createServer } from "node:http"
import { expect, test } from "@playwright/test"

import { readySheet, type Site } from "../test/google"
import { openSample, phone, read } from "./help"

const scripts = "http://127.0.0.1:8093"
const link = `${scripts}/macros/s/a-deployed-script-of-a-test/exec`

/** Google fetches while the script waits, so the answer has to be here before the next line runs. */
const fetchNow: Site = (url, { headers, payload }) => {
  const given = Object.entries({ ...headers, "Content-Type": "application/json" }).flatMap(([name, value]) => ["-H", `${name}: ${value}`])
  const out = execFileSync("curl", ["-s", "-w", "\n%{http_code}", ...given, "-d", payload, url], { encoding: "utf8" })
  const end = out.lastIndexOf("\n")
  return { status: Number(out.slice(end + 1)), text: out.slice(0, end) }
}

test("the site and a sheet keep each other up to date", async ({ page, browser }) => {
  const google = readySheet()
  google.site = fetchNow
  const host = createServer((request, response) => {
    let body = ""
    request.on("data", (part) => (body += part))
    request.on("end", () => response.end(JSON.stringify(google.post(body))))
  }).listen(8093, "127.0.0.1")
  const people = () => google.tab("_people").getDataRange().getValues().map((row) => row[0]) // prettier-ignore

  try {
    await openSample(page, "Open the admin side")
    await page.getByRole("link", { name: "Sheet" }).click()
    await page.getByLabel("Web app link").fill("https://docs.google.com/spreadsheets/d/abc/edit")
    await page.getByRole("button", { name: "Connect" }).click()
    await expect(page.getByText("This is the address of the sheet")).toBeVisible()
    await page.getByLabel("Web app link").fill(link)
    await page.getByRole("button", { name: "Connect" }).click()
    await expect(page.getByRole("heading", { name: "Nirvana numbers" })).toBeVisible()
    expect(people()).toContain("Dimas")

    // From a phone to the sheet.
    const { workspace } = await read<{ workspace: { join_code: string } }>(page, "/me")
    const other = await browser.newContext(phone)
    const mobile = await other.newPage()
    await mobile.goto(`/join/${workspace.join_code}`)
    await mobile.getByLabel("First name").fill("Sekar")
    await mobile.getByText("TIM", { exact: true }).click()
    await mobile.getByRole("button", { name: "Start learning" }).click()
    await expect.poll(people, { timeout: 15_000 }).toContain("Sekar")
    await other.close()

    // From the sheet to the site.
    const proof = async () => (await read<{ id: string; status: string }[]>(page, "/admin/checks")).filter((item) => item.status === "sent")
    const waiting = (await proof()).length
    const inbox = google.name("inbox")
    const first = inbox.getValues().findIndex((row) => row[0] === "Proof")
    google.type(inbox.offset(first, 6, 1, 1), true)
    expect(google.read("inbox_said")).toMatch(/^Confirmed/)
    expect(await proof()).toHaveLength(waiting - 1)

    google.type(google.name("results").offset(0, 0, 1, 1), 321)
    const { rows } = await read<{ rows: { plan: number }[] }>(page, "/admin/results")
    expect(rows.map((row) => row.plan)).toContain(321)

    google.type(google.name("assign"), true)
    expect(google.read("home_said")).toMatch(/^Assigned to/)

    await page.getByRole("button", { name: "Disconnect" }).click()
    await page.getByRole("button", { name: "Remove", exact: true }).click()
    await expect(page.getByLabel("Web app link")).toBeVisible()
    expect(google.read("setup_said")).toBe("Disconnected")
  } finally {
    host.close()
  }
})
