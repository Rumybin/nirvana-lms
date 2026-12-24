import { beforeEach, describe, expect, it } from "vitest"

import { Google, readySheet, type Value } from "./google"

const info = (decision = "f1/s1/fades") => [
  ["What", "Value", "Share"],
  ["decision", decision, ""],
  ["decision owner", "oGV lead", ""],
  ["decision until", 46387, ""],
]
const inboxHead = ["Id", "Kind", "From", "About", "What they wrote", "Since"]
const proof = (id: string, from = "Rara, oGV") => [id, "Proof", from, "Call two leads", "Done", 46380.5]
const note = (id: string) => [id, "Note", "Someone in iGV", "Lesson one", "=1+1", 46381]
const resultRows = (plan = 20, done = 12) => [
  ["Function", "Step", "Plan", "Done", "Function id", "Step id"],
  ["oGV", "Sign up", plan, done, "f1", "s1"],
  ["oGV", "Apply", 0, 0, "f1", "s2"],
  ["iGV", "Sign up", 9, 4, "f2", "s1"],
  ["iGV", "Apply", 5, 1, "f2", "s2"],
]
const results = (plan?: number, done?: number) => ({ month: "2027-01-01", steps: 2, rows: resultRows(plan, done) })

const call = (action: string, version: number, parts: Record<string, unknown> = {}, more = {}) => ({
  do: action,
  key: "right",
  site: "https://site.test",
  version,
  at: 46380.75,
  parts,
  ...more,
})

let google: Google
const said: Record<string, unknown>[] = []

/** The site takes what the sheet says and answers with new numbers. */
function answer(parts: Record<string, unknown>, message = "Fine", version = 50) {
  google.site = (_url, request) => {
    said.push(JSON.parse(request.payload))
    return { status: 200, text: JSON.stringify({ ok: true, message, version, at: 46381, parts }) }
  }
}

beforeEach(() => {
  said.length = 0
  google = readySheet()
  google.post(call("connect", 1, { _info: info(), inbox: [inboxHead, proof("p1"), note("n1")], results: results() }))
})

describe("connecting", () => {
  it("works in a sheet without our pages, and keeps the numbers in sight there", () => {
    const empty = new Google()
    const reply = empty.post(call("connect", 1, { _info: info(), _live: [["When"], ["now"]], inbox: [inboxHead], results: results() }))
    expect(reply).toEqual({ ok: true, sheet: "https://docs.google.com/spreadsheets/d/test/edit", title: "Nirvana numbers" })
    expect(empty.tabs.map((tab) => [tab.name, tab.hidden])).toEqual([
      ["_info", false],
      ["_live", false],
      ["_results", false],
    ])
    expect(google.tabs.filter((tab) => tab.hidden).map((tab) => tab.name)).toEqual(["_info", "_results"])
  })

  it("gives the sheet its tick boxes", () => {
    expect(google.tab("Setup").ticks).toEqual(new Set(["6,2", "8,2"]))
    expect(google.tab("Home").ticks).toEqual(new Set(["10,7"]))
    expect(google.tab("Inbox").ticks.size).toBe(24)
  })

  it("does not look live in a copy, because a copy has no key", () => {
    google.script.onOpen()
    expect(google.read("updated_at")).toBe(46380.75)
    google.properties.clear()
    google.script.onOpen()
    expect(google.read("updated_at")).toBe("")
  })

  it("listens to edits once, however often it connects", () => {
    google.post(call("connect", 2, { _info: info() }))
    expect(google.triggers.map((trigger) => trigger.getHandlerFunction())).toEqual(["onSheetEdit"])
  })

  it("refuses a stranger, another workspace and a broken message", () => {
    expect(google.post(call("write", 2, {}, { key: "wrong" })).error).toContain("disconnected")
    expect(google.post(call("connect", 2, {}, { key: "other" })).error).toContain("another workspace")
    expect(google.post("not json").ok).toBe(false)
    expect(google.busy).toBe(false)
  })

  it("shows that the link works when someone opens it", () => {
    expect(google.script.doGet().text).toContain("This link works")
    google.script.onOpen()
    expect(google.menu).toEqual(["Refresh now", "Disconnect"])
  })
})

describe("writing", () => {
  const live = (...rows: Value[][]) => ({ _live: [["When", "Who", "What happened"], ...rows] })
  const shown = () => google.tab("_live").getDataRange().getValues().map((row) => row.slice(0, 3)) // prettier-ignore

  it("keeps text as text", () => {
    const rows = [
      [46380, "1/2", "=IMPORTXML(1)"],
      [46381, "007", "'quoted'"],
      [46382, "2027-01-10", "TRUE"],
    ]
    google.post(call("write", 2, live(...rows)))
    expect(shown().slice(1)).toEqual(rows)
  })

  it("clears what is left of a longer table and adds rows for a longer one", () => {
    google.post(call("write", 2, live([1, "a", "b"], [2, "a", "b"], [3, "a", "b"])))
    google.post(call("write", 3, live([9, "a", "b"])))
    expect(shown()).toEqual([
      ["When", "Who", "What happened"],
      [9, "a", "b"],
    ])
    const many = Array.from({ length: 1200 }, (_, i) => [i, "a", "b"])
    google.post(call("write", 4, live(...many)))
    expect(shown()).toHaveLength(1201)
  })

  it("ignores numbers that are older than what it has", () => {
    google.post(call("write", 9, live([9, "new", ""])))
    expect(google.post(call("write", 8, live([8, "old", ""]))).ok).toBe(true)
    expect(shown()[1]).toEqual([9, "new", ""])
  })

  it("says when it was updated", () => {
    google.post(call("write", 3, {}, { at: 46390.5 }))
    expect(google.read("updated_at")).toBe(46390.5)
  })
})

describe("the inbox", () => {
  const line = (i: number) => google.name("inbox").offset(i, 0, 1, 9)
  const cell = (i: number, column: number) => google.name("inbox").offset(i, column, 1, 1)

  it("shows what waits, with an empty reply and no ticks", () => {
    expect(line(0).getValues()[0]).toEqual(["Proof", "Rara, oGV", "Call two leads", "Done", 46380.5, "", false, false, "p1"])
    expect(line(1).getValues()[0][3]).toBe("=1+1")
    expect(line(2).getValues()[0]).toEqual(["", "", "", "", "", "", false, false, ""])
  })

  it("sends a tick once and shows the answer", () => {
    answer({ inbox: [inboxHead, note("n1")] }, "Confirmed")
    google.type(cell(0, 6), true)
    expect(said).toEqual([{ do: "proof", id: "p1", confirm: true, reply: "" }])
    expect(line(0).getValues()[0][8]).toBe("n1")
    expect(google.read("inbox_said")).toBe("Confirmed")
    expect(google.requests[0]).toMatchObject({ url: "https://site.test/api/sheet", headers: { Authorization: "Bearer right" } })
  })

  it("waits for the tick before it sends a reply", () => {
    answer({ inbox: [inboxHead, proof("p1")] }, "Answered")
    google.type(cell(1, 5), "The second step.")
    expect(said).toEqual([])
    google.type(cell(1, 7), true)
    expect(said).toEqual([{ do: "note", id: "n1", reply: "The second step." }])
  })

  it("keeps a half-written reply with its item when the list moves", () => {
    google.type(cell(0, 5), "Add the date")
    google.post(call("write", 5, { inbox: [inboxHead, proof("p0", "Bayu, BD"), proof("p1"), note("n1")] }))
    expect(line(0).getValues()[0][5]).toBe("")
    expect(line(1).getValues()[0].slice(5)).toEqual(["Add the date", false, false, "p1"])
  })

  it("sends every tick when several came at once, and nothing for an empty line", () => {
    answer({})
    cell(0, 6).setValue(true)
    cell(1, 5).setValue("Yes")
    cell(1, 7).setValue(true)
    google.type(cell(5, 6), true)
    expect(said.map((item) => item.id)).toEqual(["p1", "n1"])
    expect(google.name("inbox").getValues().flat()).not.toContain(true) // prettier-ignore
  })

  it("shows as many as fit", () => {
    const many = Array.from({ length: 30 }, (_, i) => proof(`p${i}`))
    expect(google.post(call("write", 5, { inbox: [inboxHead, ...many] })).ok).toBe(true)
    expect(line(11).getValues()[0][8]).toBe("p11")
  })
})

describe("the results", () => {
  const cell = (row: number, column: number) => google.name("results").offset(row, column, 1, 1)
  const table = () => google.name("results").getValues().slice(0, 2).map((row) => row.slice(0, 4)) // prettier-ignore

  it("shows plan and done next to each other and leaves empty steps empty", () => {
    expect(table()).toEqual([
      [20, 12, "", ""],
      [9, 4, 5, 1],
    ])
  })

  it("sends only the number that changed", () => {
    answer({ results: results(25) }, "Results saved")
    google.type(cell(0, 0), 25)
    expect(said).toEqual([{ do: "results", month: "2027-01-01", rows: [{ function_id: "f1", stage_id: "s1", plan: 25, actual: 12 }] }])
    google.type(cell(0, 0), 25)
    expect(said).toHaveLength(1)
  })

  it("does not lose a number that was typed while new numbers arrive", () => {
    cell(1, 1).setValue(6) // typed, and the trigger has not run yet
    google.post(call("write", 5, { results: results(30) }))
    expect(table()).toEqual([
      [30, 12, "", ""],
      [9, 6, 5, 1],
    ])
    answer({})
    google.type(cell(1, 1), 6)
    expect(said[0].rows).toEqual([{ function_id: "f2", stage_id: "s1", plan: 9, actual: 6 }])
  })

  it("takes an empty cell as zero and leaves words alone", () => {
    answer({})
    google.type(cell(1, 0), "")
    expect(said[0].rows).toEqual([{ function_id: "f2", stage_id: "s1", plan: 0, actual: 4 }])
    google.type(cell(0, 0), "many")
    expect(said).toHaveLength(2)
    expect(said[1].rows).toHaveLength(1)
  })
})

describe("the decision", () => {
  it("brings an owner and a date, and keeps what you type", () => {
    expect(google.read("assign_owner")).toBe("oGV lead")
    google.type(google.name("assign_owner"), "Rara")
    google.post(call("write", 5, { _info: info() }))
    expect(google.read("assign_owner")).toBe("Rara")
    google.post(call("write", 6, { _info: info("f2/s2/lesson") }))
    expect(google.read("assign_owner")).toBe("oGV lead")
  })

  it("sends the decision with its owner and day", () => {
    answer({ _info: info("f2/s2/lesson") }, "Assigned to oGV lead")
    google.type(google.name("assign"), true)
    expect(said).toEqual([{ do: "decide", decision: "f1/s1/fades", owner: "oGV lead", until: "2026-12-31" }])
    expect(google.read("assign")).toBe(false)
    expect(google.read("home_said")).toBe("Assigned to oGV lead")
  })
})

describe("the setup", () => {
  it("refreshes on a tick", () => {
    answer({ _info: info() }, "Up to date")
    google.type(google.name("refresh_now"), true)
    expect(said).toEqual([{ do: "refresh" }])
    expect(google.read("setup_said")).toBe("Up to date")
  })

  it("lets go of everything on disconnect, even when the site is gone", () => {
    google.type(google.name("disconnect_now"), true)
    expect(google.requests[0].body).toEqual({ do: "forget" })
    expect([...google.properties]).toEqual([])
    expect(google.triggers).toEqual([])
    expect(google.read("setup_said")).toBe("Disconnected")
    expect(google.post(call("write", 9)).ok).toBe(false)
  })

  it("says what went wrong", () => {
    google.site = () => ({ status: 502, text: "<html>" })
    google.type(google.name("refresh_now"), true)
    expect(google.read("setup_said")).toBe("The site did not answer. Try again in a moment.")
    google.site = () => ({ status: 401, text: '{"error":"This sheet is not connected anymore."}' })
    google.type(google.name("refresh_now"), true)
    expect(google.read("setup_said")).toBe("This sheet is not connected anymore.")
  })

  it("ignores an edit on a tab that has nothing to send", () => {
    google.type(google.tab("People").getRange(3, 3), "oGV")
    expect(google.requests).toEqual([])
  })
})
