import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { contrastWithWhite } from "@/lib/color"
import { answerCard, shuffled, weakestFirst } from "@/lib/deck"
import { clock, readClock, writeClock } from "@/lib/format"
import { frameUrl, youtubeId } from "@/lib/media"
import { addReview, sendReviews } from "@/lib/outbox"
import type { CardItem } from "@/lib/api"

describe("a round of cards", () => {
  it("brings a missed card back after two others", () => {
    expect(answerCard(["a", "b", "c", "d"], false)).toEqual(["b", "c", "a", "d"])
    expect(answerCard(["a"], false)).toEqual(["a"])
    expect(answerCard(["a", "b"], true)).toEqual(["b"])
  })

  it("starts with the cards that are due and weak", () => {
    const card = (id: string, box: number, due: boolean) => ({ id, box, due }) as CardItem
    expect(weakestFirst([card("strong", 3, false), card("due", 2, true), card("weak", 0, true)]).map((item) => item.id)).toEqual([
      "weak",
      "due",
      "strong",
    ])
  })

  it("keeps every card when it shuffles", () => {
    expect(shuffled([1, 2, 3, 4, 5]).sort()).toEqual([1, 2, 3, 4, 5])
  })
})

describe("times", () => {
  it("reads and writes the time in a video", () => {
    expect(["12", "0:12.5", "1:02:03", "", "abc", "1:2:3:4"].map(readClock)).toEqual([12, 12.5, 3723, null, undefined, undefined])
    expect(writeClock(65.04)).toBe("1:05")
    expect(writeClock(9.5)).toBe("0:09.5")
    expect(clock(125)).toBe("2:05")
  })
})

describe("links", () => {
  it("finds the video in every kind of YouTube link", () => {
    for (const url of [
      "https://youtu.be/abcdefghijk?t=4",
      "https://www.youtube.com/watch?list=x&v=abcdefghijk",
      "https://youtube.com/shorts/abcdefghijk",
    ]) {
      expect(youtubeId(url)).toBe("abcdefghijk")
    }
  })

  it("turns slides and Drive links into a frame, and leaves files alone", () => {
    expect(frameUrl("https://docs.google.com/presentation/d/abc123/edit#slide=1")).toBe("https://docs.google.com/presentation/d/abc123/embed")
    expect(frameUrl("https://drive.google.com/file/d/abc123/view?usp=sharing")).toBe("https://drive.google.com/file/d/abc123/preview")
    expect(frameUrl("/api/files/1")).toBeNull()
    expect(frameUrl("https://example.org/a.mp4")).toBeNull()
  })
})

it("knows which colours hide white text", () => {
  expect(contrastWithWhite("#93001e")).toBeGreaterThan(4.5)
  expect(contrastWithWhite("#ffc107")).toBeLessThan(4.5)
})

describe("card answers without a connection", () => {
  const kept = new Map<string, string>()
  const waiting = () => JSON.parse(kept.get("nirvana.reviews") ?? "[]") as { id: string; card_id: string }[]
  beforeEach(() => {
    kept.clear()
    vi.stubGlobal("localStorage", {
      getItem: (name: string) => kept.get(name) ?? null,
      setItem: (name: string, value: string) => kept.set(name, value),
    })
  })
  afterEach(() => vi.unstubAllGlobals())
  const answers = (status: number) =>
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status }))
    )

  it("keeps them until the server has them", async () => {
    addReview("one", true)
    addReview("two", false)
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Promise.reject(new TypeError("offline")))
    )
    await sendReviews()
    expect(waiting()).toHaveLength(2)
    answers(503)
    await sendReviews()
    expect(waiting()).toHaveLength(2)
    answers(200)
    await sendReviews()
    expect(waiting()).toHaveLength(0)
  })

  it("gives every answer its own id, also without https", () => {
    addReview("one", true)
    addReview("two", true)
    const ids = waiting().map((review) => review.id)
    expect(new Set(ids).size).toBe(2)
    for (const id of ids) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  })

  it("drops answers that the server will never accept", async () => {
    addReview("gone", true)
    answers(400)
    await sendReviews()
    expect(waiting()).toHaveLength(0)
  })
})
