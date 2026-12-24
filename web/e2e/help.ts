import { readFileSync } from "node:fs"
import { expect, type Page } from "@playwright/test"

export const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }

/** Opens a fresh sample workspace. The visitor is an admin who can also learn. */
export async function openSample(page: Page, side: "Open as a member" | "Open the admin side") {
  await page.goto("/")
  await page.getByRole("button", { name: side }).click()
  await page.waitForURL(side === "Open as a member" ? "**/learn/lessons/*" : "**/admin")
}

export const read = <T>(page: Page, path: string) => page.evaluate(async (to) => (await fetch(`/api${to}`)).json(), path) as Promise<T>

export async function openLesson(page: Page, course: string, lesson: string) {
  await page.goto("/learn/courses")
  await page.getByRole("link", { name: course }).first().click()
  await page.getByRole("link", { name: lesson }).first().click()
  await expect(page.getByRole("heading", { level: 1, name: lesson })).toBeVisible()
}

export async function openCourse(page: Page, course: string) {
  await page.goto("/admin/courses")
  await page.getByRole("link", { name: course }).first().click()
  await expect(page.getByRole("heading", { level: 1, name: course })).toBeVisible()
}

export async function openEditor(page: Page, course: string, lesson: string) {
  await openCourse(page, course)
  await page.getByRole("link", { name: lesson }).click()
  await expect(page.getByRole("heading", { level: 1, name: lesson })).toBeVisible()
}

type Official = { questions: { text: string; options: { [letter: string]: string }; answer: string }[] }
const official = JSON.parse(readFileSync(new URL("../../api/internal/sample/pdp.json", import.meta.url), "utf8")) as Official

export function rightAnswer(prompt: string) {
  const question = official.questions.find((item) => item.text === prompt)!
  return question.options[question.answer]
}

/** Moves the video close to a second, so a test does not wait for it to play. */
export const jump = (page: Page, second: number) =>
  page.locator("video").evaluate((video: HTMLVideoElement, to) => {
    video.currentTime = to
  }, second)
