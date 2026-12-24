import { readFileSync } from "node:fs"

/**
 * A small stand-in for Google Sheets, just enough to run the real script of the sheet in a test.
 * It copies the habits that hurt: typed text turns into numbers, dates and formulas, a table has to
 * fit its range exactly, and a range outside the tab is an error.
 */

export type Value = string | number | boolean | Date
type Request = { method: string; contentType: string; headers: Record<string, string>; payload: string; muteHttpExceptions: boolean }
export type Site = (url: string, request: Request) => { status: number; text: string }

export const dayOf = (serial: number) => new Date(Math.round((serial - 25569) * 86_400_000))

function typed(value: Value): { value: Value; formula?: string } {
  if (value === undefined || value === null) throw new Error("The script wrote a value that does not exist")
  if (typeof value !== "string") return { value }
  if (value.startsWith("'")) return { value: value.slice(1) }
  if (value.startsWith("=")) return { value: "#formula", formula: value }
  if (/^\s*-?\d+(\.\d+)?\s*$/.test(value)) return { value: Number(value) }
  if (/^\d{4}-\d\d-\d\d$/.test(value)) return { value: new Date(`${value}T00:00:00Z`) }
  if (/^\d{1,2}\/\d{1,2}$/.test(value)) return { value: new Date(0) }
  if (/^(true|false)$/i.test(value)) return { value: value.toLowerCase() === "true" }
  return { value }
}

export class Tab {
  cells: Value[][] = []
  dates = new Set<string>()
  ticks = new Set<string>()
  hidden = false
  name: string
  rows: number
  columns: number

  constructor(name: string, rows = 1000, columns = 26) {
    this.name = name
    this.rows = rows
    this.columns = columns
  }
  getName = () => this.name
  getMaxRows = () => this.rows
  hideSheet = () => void (this.hidden = true)
  insertRowsAfter = (_after: number, count: number) => void (this.rows += count)
  getLastRow = () => this.cells.findLastIndex((row) => row?.some((value) => value !== "" && value !== undefined)) + 1
  getRange = (row: number, column: number, height = 1, width = 1) => new Area(this, row, column, height, width)
  getDataRange = () => this.getRange(1, 1, Math.max(this.getLastRow(), 1), this.columns)
}

export class Area {
  tab: Tab
  row: number
  column: number
  height: number
  width: number

  constructor(tab: Tab, row: number, column: number, height: number, width: number) {
    if (row < 1 || column < 1 || height < 1 || width < 1 || row + height - 1 > tab.rows || column + width - 1 > tab.columns) {
      throw new Error("The coordinates of the range are outside the dimensions of the sheet.")
    }
    this.tab = tab
    this.row = row
    this.column = column
    this.height = height
    this.width = width
  }
  getSheet = () => this.tab
  getNumRows = () => this.height
  offset = (down: number, right: number, height = this.height, width = this.width) =>
    new Area(this.tab, this.row + down, this.column + right, height, width)
  getValues = () =>
    Array.from({ length: this.height }, (_, i) =>
      Array.from({ length: this.width }, (_, j) => {
        const value = this.tab.cells[this.row + i - 1]?.[this.column + j - 1] ?? ""
        const asDate = typeof value === "number" && this.tab.dates.has(`${this.row + i},${this.column + j}`)
        return asDate ? dayOf(value) : value
      })
    )
  getValue = () => this.getValues()[0][0]
  setValues = (rows: Value[][]) => {
    if (rows.length !== this.height || rows.some((row) => row.length !== this.width)) {
      throw new Error(`The number of rows or columns in the data does not match the range: ${rows.length} and ${this.height}`)
    }
    rows.forEach((row, i) =>
      row.forEach((value, j) => {
        const cell = typed(value)
        if (cell.formula) throw new Error(`A formula got into the sheet: ${cell.formula}`)
        ;(this.tab.cells[this.row + i - 1] ??= [])[this.column + j - 1] = cell.value
      })
    )
    return this
  }
  setValue = (value: Value) =>
    this.getSheet()
      .getRange(this.row, this.column)
      .setValues([[value]])
  /** Google also sets every cell to false. */
  insertCheckboxes = () => {
    for (let i = 0; i < this.height; i++) for (let j = 0; j < this.width; j++) this.tab.ticks.add(`${this.row + i},${this.column + j}`)
    return this.setValues(Array.from({ length: this.height }, () => Array<Value>(this.width).fill(false)))
  }
  clearContent = () => this.setValues(Array.from({ length: this.height }, () => Array<Value>(this.width).fill("")))
}

export class Google {
  tabs: Tab[] = []
  names = new Map<string, Area>()
  properties = new Map<string, string>()
  triggers: { getHandlerFunction: () => string }[] = []
  menu: string[] = []
  requests: { url: string; headers: Record<string, string>; body: Record<string, unknown> }[] = []
  busy = false
  site: Site = () => ({ status: 500, text: "" })
  script: { doGet: () => { text: string }; doPost: (event: unknown) => { text: string }; onOpen: () => void } & Record<
    string,
    (event?: unknown) => void
  >

  constructor(source = readFileSync("src/admin/sheet-script.gs", "utf8")) {
    const file = {
      getSheetByName: (name: string) => this.tabs.find((tab) => tab.name === name) ?? null,
      getRangeByName: (name: string) => this.names.get(name) ?? null,
      getNumSheets: () => this.tabs.length,
      insertSheet: (name: string, at: number) => {
        const tab = new Tab(name)
        this.tabs.splice(at, 0, tab)
        return tab
      },
      getUrl: () => "https://docs.google.com/spreadsheets/d/test/edit",
      getName: () => "Nirvana numbers",
      getSpreadsheetTimeZone: () => "Asia/Jakarta",
    }
    const menu = { addItem: (name: string) => (this.menu.push(name), menu), addToUi: () => undefined }
    const output = (text: string) => ({ text, setMimeType: () => ({ text }) })
    const google = {
      SpreadsheetApp: { getActive: () => file, flush: () => undefined, getUi: () => ({ createMenu: () => menu }) },
      PropertiesService: {
        getScriptProperties: () => ({
          getProperty: (name: string) => this.properties.get(name) ?? null,
          setProperty: (name: string, value: string) => this.properties.set(name, String(value)),
          setProperties: (all: Record<string, string>) => Object.entries(all).forEach(([name, value]) => this.properties.set(name, value)),
          deleteAllProperties: () => this.properties.clear(),
        }),
      },
      LockService: {
        getScriptLock: () => ({
          tryLock: () => !this.busy && (this.busy = true),
          releaseLock: () => void (this.busy = false),
        }),
      },
      ScriptApp: {
        getProjectTriggers: () => [...this.triggers],
        deleteTrigger: (trigger: (typeof this.triggers)[number]) => void this.triggers.splice(this.triggers.indexOf(trigger), 1),
        newTrigger: (name: string) => ({
          forSpreadsheet: () => ({ onEdit: () => ({ create: () => this.triggers.push({ getHandlerFunction: () => name }) }) }),
        }),
      },
      UrlFetchApp: {
        fetch: (url: string, request: Request) => {
          this.requests.push({ url, headers: request.headers, body: JSON.parse(request.payload) })
          const { status, text } = this.site(url, request)
          return { getContentText: () => text, getResponseCode: () => status }
        },
      },
      ContentService: { createTextOutput: output, MimeType: { JSON: "json" } },
      Utilities: { formatDate: (date: Date) => date.toISOString().slice(0, 10) },
    }
    const run = new Function(...Object.keys(google), `${source}\nreturn { doGet, doPost, onOpen, onSheetEdit, refresh, disconnect }`)
    this.script = run(...Object.values(google))
  }

  tab(name: string) {
    let tab = this.tabs.find((item) => item.name === name)
    if (!tab) this.tabs.push((tab = new Tab(name)))
    return tab
  }

  /** Gives a range a name, the way the ready-made sheet does. */
  place(name: string, tab: string, row: number, column: number, height = 1, width = 1, date = false) {
    this.names.set(name, this.tab(tab).getRange(row, column, height, width))
    if (date) this.tab(tab).dates.add(`${row},${column}`)
  }

  /** What the site does: a post to the web app link. */
  post(call: unknown) {
    return JSON.parse(this.script.doPost({ postData: { contents: typeof call === "string" ? call : JSON.stringify(call) } }).text)
  }

  /** What a person does: type or tick one cell. Google calls the trigger afterwards. */
  type(area: Area, value: Value) {
    ;(area.tab.cells[area.row - 1] ??= [])[area.column - 1] = value
    this.triggers.forEach((trigger) => this.script[trigger.getHandlerFunction()]({ range: area }))
  }

  name(name: string) {
    const area = this.names.get(name)
    if (!area) throw new Error(`No range is called ${name}`)
    return area
  }

  read = (name: string) => this.name(name).getValue()
}

/** The ready-made sheet has these places. Their position does not matter to the script. */
export function readySheet(google = new Google()) {
  google.place("updated_at", "Home", 3, 2)
  google.place("assign_owner", "Home", 10, 3)
  google.place("assign_until", "Home", 10, 5, 1, 1, true)
  google.place("assign", "Home", 10, 7)
  google.place("home_said", "Home", 12, 2)
  google.place("inbox", "Inbox", 6, 2, 12, 9)
  google.place("inbox_said", "Inbox", 3, 2)
  google.place("results", "Results", 7, 3, 9, 14)
  google.place("results_said", "Results", 3, 2)
  google.place("refresh_now", "Setup", 6, 2)
  google.place("disconnect_now", "Setup", 8, 2)
  google.place("setup_said", "Setup", 4, 2)
  return google
}
