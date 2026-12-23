import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"

import { readGrids, readText } from "@/lib/sheet"

const head = [
  "question id",
  "question",
  "option A",
  "option B",
  "option C",
  "option D",
  "option E",
  "correct option",
  "explanation shown after answer",
]

describe("the HR tools sheet", () => {
  it("reads the official question columns", () => {
    const { questions, cards } = readGrids([
      [
        ["HR Tools Education"],
        head,
        ["Q1", "Which one is a KPI?", "Meetings attended", "% of LoA created", null, null, null, "B", "It is an output."],
        [null, null, null, null, null, null, null, null, null],
      ],
    ])
    expect(cards).toEqual([])
    expect(questions).toEqual([
      {
        ref: "Q1",
        prompt: "Which one is a KPI?",
        options: [{ text: "Meetings attended" }, { text: "% of LoA created" }],
        answer: "B",
        explanation: "It is an output.",
        level: "",
        stop_at: null,
        skill: "",
      },
    ])
  })

  it("reads the official card columns and keeps the link to the question", () => {
    const { cards } = readGrids([
      [
        ["card id", "front", "back", "linked question"],
        ["C1", "What is a PDP?", "A plan you review every month.", "Q7"],
      ],
    ])
    expect(cards).toEqual([{ front: "What is a PDP?", back: "A plan you review every month.", ref: "Q7", skill: "" }])
  })

  it("reads questions and cards that were pasted together", () => {
    const { questions, cards } = readGrids([
      [
        ["question id", "question", "option A", "option B", "correct option"],
        ["Q1", "Who owns the goal?", "You", "Nobody", "A"],
        [""],
        ["card id", "front", "back", "linked question"],
        ["C1", "Who owns the goal?", "You do.", "Q1"],
      ],
    ])
    expect(questions.map((question) => question.ref)).toEqual(["Q1"])
    expect(cards).toEqual([{ front: "Who owns the goal?", back: "You do.", ref: "Q1", skill: "" }])
  })

  it("reads the example that admins can download", () => {
    const { questions, cards } = readGrids([readText(readFileSync("public/example-sheet.csv", "utf8"))])
    expect(questions.map(({ answer, stop_at }) => [answer, stop_at])).toEqual([
      ["C", 12],
      ["B", 25],
    ])
    expect(cards.map((card) => card.ref)).toEqual(["Q1", "Q2"])
  })

  it("accepts the full text of the right option, or a letter in other forms", () => {
    const answers = ["Option b", "b)", "Second", "Third"].map(
      (answer) => readGrids([[head, ["Q", "?", "First", "Second", "", "", "", answer]]]).questions[0].answer
    )
    expect(answers).toEqual(["B", "B", "B", "Third"])
  })

  it("keeps a gap between options, so the server can point at it", () => {
    const [question] = readGrids([[head, ["Q", "?", "First", "", "Third", "", "", "C"]]]).questions
    expect(question.options.map((option) => option.text)).toEqual(["First", "", "Third"])
  })

  it("reads the stop time however the sheet stored it", () => {
    const stop = (value: unknown) =>
      readGrids([
        [
          ["question", "option a", "option b", "correct option", "stop at"],
          ["?", "x", "y", "A", value],
        ],
      ]).questions[0].stop_at
    expect(stop("1:25")).toBe(85)
    expect(stop(12.5)).toBe(12.5)
    // Excel keeps 0:12 as a share of a day. In a video sheet it means second 12.
    expect(stop(12 / 1440)).toBe(12)
    expect(stop(new Date(Date.UTC(1899, 11, 30, 1, 25)))).toBe(85)
    expect(stop("")).toBeNull()
  })

  it("finds nothing in a sheet without the right columns", () => {
    expect(
      readGrids([
        [
          ["name", "score"],
          ["Dimas", 80],
        ],
      ])
    ).toEqual({ questions: [], cards: [] })
  })
})

describe("pasted cells", () => {
  it("keeps tabs, quotes and line breaks inside a cell", () => {
    expect(readText('front\tback\n"Two\nlines"\t"He said ""yes"""\r\n')).toEqual([["front", "back"], ["Two\nlines", 'He said "yes"'], [""]])
  })

  it("reads a CSV file", () => {
    expect(readText('a,"b, c"\n1,2')).toEqual([
      ["a", "b, c"],
      ["1", "2"],
    ])
  })
})
