import { readClock } from "@/lib/format"

export type SheetQuestion = {
  ref: string
  prompt: string
  options: { text: string }[]
  answer: string
  explanation: string
  level: string
  stop_at: number | null
  skill: string
}
export type SheetCard = { front: string; back: string; ref: string; skill: string }
export type Grid = unknown[][]

const tidy = (cell: unknown) => (cell === null || cell === undefined ? "" : String(cell).trim())
const heading = (cell: unknown) =>
  tidy(cell)
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()

// Column names as they stand in the HR tools sheet, plus the short forms people type.
const names = {
  ref: ["question id", "id", "no", "number"],
  prompt: ["question", "prompt"],
  answer: ["correct option", "correct answer", "answer", "correct", "right option"],
  explanation: ["explanation shown after answer", "explanation", "explanation shown after the answer", "why"],
  stop: ["stop at", "timestamp", "time", "video time", "minute"],
  level: ["level"],
  skill: ["skill"],
  front: ["front"],
  back: ["back"],
  linked: ["linked question", "question id", "linked question id"],
}
const letters = ["a", "b", "c", "d", "e", "f"]

function findColumns(row: unknown[]) {
  const cells = row.map(heading)
  const at = (options: string[]) => options.map((name) => cells.indexOf(name)).find((i) => i >= 0) ?? -1
  return {
    ref: at(names.ref),
    prompt: at(names.prompt),
    options: letters.map((letter) => at([`option ${letter}`, letter])).filter((i) => i >= 0),
    answer: at(names.answer),
    explanation: at(names.explanation),
    stop: at(names.stop),
    level: at(names.level),
    skill: at(names.skill),
    front: at(names.front),
    back: at(names.back),
    linked: at(names.linked),
  }
}

type Columns = ReturnType<typeof findColumns>

/** Accepts B, Option B or the full text of the right option. */
function readAnswer(cell: string, options: string[]) {
  const letter = cell.match(/^(?:option\s*)?([a-f])[.)]?$/i)?.[1]
  if (letter) return letter.toUpperCase()
  const same = options.findIndex((text) => text.toLowerCase() === cell.toLowerCase())
  return same >= 0 ? letters[same].toUpperCase() : cell
}

/** A spreadsheet turns 0:12 into twelve minutes past midnight. Here it means second 12. */
function readStop(cell: unknown) {
  if (cell instanceof Date)
    return cell.getUTCSeconds()
      ? cell.getUTCHours() * 3600 + cell.getUTCMinutes() * 60 + cell.getUTCSeconds()
      : cell.getUTCHours() * 60 + cell.getUTCMinutes()
  if (typeof cell === "number") return cell > 0 && cell < 1 ? Math.round(cell * 1440) : cell
  return readClock(tidy(cell)) ?? null
}

const isHead = (c: Columns) => (c.prompt >= 0 && c.options.length >= 2 && c.answer >= 0) || (c.front >= 0 && c.back >= 0)

/** Every row with column names starts a new table, so one sheet can hold questions and cards. */
export function readGrids(grids: Grid[]) {
  const questions: SheetQuestion[] = []
  const cards: SheetCard[] = []
  for (const grid of grids) {
    let c: Columns | undefined
    for (const row of grid) {
      const found = findColumns(row)
      if (isHead(found)) {
        c = found
        continue
      }
      if (!c) continue
      const cell = (i: number) => (i >= 0 ? tidy(row[i]) : "")
      if (c.front >= 0 && c.back >= 0) {
        if (cell(c.front) || cell(c.back)) cards.push({ front: cell(c.front), back: cell(c.back), ref: cell(c.linked), skill: cell(c.skill) })
        continue
      }
      if (!cell(c.prompt)) continue
      const all = c.options.map(cell)
      const options = all.slice(0, all.findLastIndex(Boolean) + 1)
      questions.push({
        ref: cell(c.ref),
        prompt: cell(c.prompt),
        options: options.map((text) => ({ text })),
        answer: readAnswer(cell(c.answer), options),
        explanation: cell(c.explanation),
        level: cell(c.level),
        stop_at: c.stop >= 0 ? readStop(row[c.stop]) : null,
        skill: cell(c.skill),
      })
    }
  }
  return { questions, cards }
}

/** Reads cells copied from a spreadsheet, or the text of a CSV file. */
export function readText(text: string): Grid {
  const mark = text.includes("\t") ? "\t" : ","
  const rows: string[][] = [[""]]
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    const row = rows.at(-1)!
    if (quoted) {
      if (char !== '"') row[row.length - 1] += char
      else if (text[i + 1] === '"') row[row.length - 1] += text[++i]
      else quoted = false
    } else if (char === '"' && row.at(-1) === "") quoted = true
    else if (char === mark) row.push("")
    else if (char === "\n") rows.push([""])
    else if (char !== "\r") row[row.length - 1] += char
  }
  return rows
}

export async function readFile(file: File): Promise<Grid[]> {
  if (/\.(csv|tsv|txt)$/i.test(file.name)) return [readText(await file.text())]
  const { default: readXlsxFile } = await import("read-excel-file/browser")
  return (await readXlsxFile(file)).map((sheet) => sheet.data)
}
