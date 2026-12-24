/**
 * Nirvana Learning, the script of this sheet.
 *
 * The site sends new numbers to doPost. What you tick or type in the sheet goes back to the site.
 * The next line keeps this script away from every other file you have.
 * @OnlyCurrentDoc
 */

const BOX = PropertiesService.getScriptProperties()

function onOpen() {
  SpreadsheetApp.getUi().createMenu("Nirvana").addItem("Refresh now", "refresh").addItem("Disconnect", "disconnect").addToUi()
  // A copy of a connected sheet has the old numbers but not the connection, so it should not look live.
  if (!BOX.getProperty("key")) say_(SpreadsheetApp.getActive(), "updated_at", "")
}

function doGet() {
  return ContentService.createTextOutput("This link works. Copy it and paste it on the Sheet page of the site.")
}

/** The site calls this. */
function doPost(event) {
  let reply
  try {
    const call = JSON.parse(event.postData.contents)
    reply = alone_(() => take_(call))
  } catch (error) {
    reply = { ok: false, error: error.message }
  }
  return ContentService.createTextOutput(JSON.stringify(reply)).setMimeType(ContentService.MimeType.JSON)
}

/** Runs after every edit. The site adds this trigger when it connects. */
function onSheetEdit(event) {
  const file = SpreadsheetApp.getActive()
  const tab = event.range.getSheet().getName()
  const here = Object.keys(jobs)
    .map((name) => [jobs[name], file.getRangeByName(name)])
    .filter(([, area]) => area && area.getSheet().getName() === tab)
  if (here.length > 0) alone_(() => here.forEach(([job, area]) => job(file, area)))
}

function refresh() {
  alone_(refresh_)
}

function disconnect() {
  alone_(leave_)
}

// What the ticks and the typed cells do, by the name of their range.
const jobs = {
  assign: assign_,
  inbox: answerInbox_,
  results: sendResults_,
  refresh_now: (file, tick) => takeTick_(tick) && refresh_(file),
  disconnect_now: (file, tick) => takeTick_(tick) && leave_(file),
}

/** One writer at a time, so a push from the site and an edit here never mix. */
function alone_(work) {
  const lock = LockService.getScriptLock()
  if (!lock.tryLock(30000)) throw new Error("The sheet is busy. Try again in a moment.")
  try {
    const result = work(SpreadsheetApp.getActive())
    SpreadsheetApp.flush()
    return result
  } finally {
    lock.releaseLock()
  }
}

function take_(call) {
  const file = SpreadsheetApp.getActive()
  const key = BOX.getProperty("key")
  if (call.do === "connect") {
    if (key && key !== call.key) throw new Error("This sheet belongs to another workspace. Tick Disconnect on its Setup tab first.")
    BOX.deleteAllProperties()
    addTicks_(file)
    write_(file, call)
    listen_(file)
    BOX.setProperties({ key: call.key, site: call.site })
    return { ok: true, sheet: file.getUrl(), title: file.getName() }
  }
  if (!key || key !== call.key) throw new Error("This sheet was disconnected. Connect it again.")
  if (call.do === "forget") forget_(file)
  else write_(file, call)
  return { ok: true }
}

/** A sheet that was made from an Excel file comes without tick boxes. */
function addTicks_(file) {
  const inbox = file.getRangeByName("inbox")
  if (inbox) inbox.offset(0, 6, inbox.getNumRows(), 2).insertCheckboxes()
  const single = ["assign", "refresh_now", "disconnect_now"].map((name) => file.getRangeByName(name))
  single.filter(Boolean).forEach((cell) => cell.insertCheckboxes())
}

function listen_(file) {
  const listens = ScriptApp.getProjectTriggers().some((trigger) => trigger.getHandlerFunction() === "onSheetEdit")
  if (!listens) ScriptApp.newTrigger("onSheetEdit").forSpreadsheet(file).onEdit().create()
}

function forget_(file) {
  BOX.deleteAllProperties()
  ScriptApp.getProjectTriggers().forEach((trigger) => ScriptApp.deleteTrigger(trigger))
  say_(file, "updated_at", "")
  say_(file, "setup_said", "Disconnected")
}

function refresh_(file) {
  tell_(file, "setup_said", { do: "refresh" })
}

function leave_(file) {
  try {
    ask_({ do: "forget" })
  } catch (error) {
    // The site may be gone, or it forgot this sheet already. The sheet lets go all the same.
  }
  forget_(file)
}

/** Sends something to the site and writes the numbers that come back. */
function tell_(file, place, body) {
  let message
  try {
    const reply = ask_(body)
    write_(file, reply)
    message = reply.message
  } catch (error) {
    message = error.message
  }
  say_(file, place, message)
}

function ask_(body) {
  if (!BOX.getProperty("key")) throw new Error("This sheet is not connected yet.")
  const response = UrlFetchApp.fetch(`${BOX.getProperty("site")}/api/sheet`, {
    method: "post",
    contentType: "application/json",
    headers: { Authorization: `Bearer ${BOX.getProperty("key")}` },
    payload: JSON.stringify(body),
    muteHttpExceptions: true,
  })
  let reply
  try {
    reply = JSON.parse(response.getContentText())
  } catch (error) {
    throw new Error("The site did not answer. Try again in a moment.")
  }
  if (response.getResponseCode() !== 200) throw new Error(reply.error)
  return reply
}

function say_(file, place, message) {
  const cell = file.getRangeByName(place)
  if (cell) cell.setValue(message)
}

function takeTick_(cell) {
  if (cell.getValue() !== true) return false
  cell.setValue(false)
  return true
}

// Writing

function write_(file, { parts, version, at }) {
  // Something newer may be here already, brought by an edit in this sheet.
  if (version < Number(BOX.getProperty("version"))) return
  Object.entries(parts).forEach(([name, part]) => {
    if (name === "inbox") showInbox_(file, part)
    else if (name === "results") showResults_(file, part)
    else fillTab_(file, name, part)
  })
  if (parts._info) suggest_(file)
  say_(file, "updated_at", at)
  BOX.setProperty("version", String(version))
}

/** Text stays text, so nobody can plant a formula and "1/2" does not turn into a date. */
const plain_ = (row) => row.map((value) => (typeof value === "string" && value !== "" ? `'${value}` : value))

function fillTab_(file, name, rows) {
  let tab = file.getSheetByName(name)
  if (!tab) {
    tab = file.insertSheet(name, file.getNumSheets())
    // In a sheet without our pages the numbers stay in sight, so you can build on them.
    if (file.getRangeByName("updated_at")) tab.hideSheet()
  }
  const width = rows[0].length
  const missing = rows.length - tab.getMaxRows()
  if (missing > 0) tab.insertRowsAfter(tab.getMaxRows(), missing)
  const left = tab.getLastRow() - rows.length
  tab.getRange(1, 1, rows.length, width).setValues(rows.map(plain_))
  if (left > 0) tab.getRange(rows.length + 1, 1, left, width).clearContent()
}

/** Asks the hidden tab with single values, by the name in its first column. */
function look_(file, name) {
  const rows = file.getSheetByName("_info").getDataRange().getValues()
  const row = rows.find((item) => item[0] === name)
  return row ? row[1] : ""
}

/** A new decision brings its own owner and date. What you typed for the same one stays. */
function suggest_(file) {
  const decision = look_(file, "decision")
  if (decision === BOX.getProperty("decision")) return
  const owner = file.getRangeByName("assign_owner")
  const until = file.getRangeByName("assign_until")
  if (owner) owner.setValue(look_(file, "decision owner"))
  if (until) until.setValue(look_(file, "decision until"))
  BOX.setProperty("decision", decision)
}

function assign_(file, tick) {
  if (!takeTick_(tick)) return
  const until = file.getRangeByName("assign_until").getValue()
  tell_(file, "home_said", {
    do: "decide",
    decision: look_(file, "decision"),
    owner: String(file.getRangeByName("assign_owner").getValue()).trim(),
    until: until instanceof Date ? Utilities.formatDate(until, file.getSpreadsheetTimeZone(), "yyyy-MM-dd") : String(until),
  })
}

// Inbox. Its columns: kind, from, about, words, since, your reply, confirm, send, id.

function showInbox_(file, rows) {
  const area = file.getRangeByName("inbox")
  if (!area) return
  // Replies and ticks that did not leave yet stay with their item when the list moves.
  const yours = new Map(area.getValues().map((row) => [row[8], row.slice(5, 8)]))
  const items = rows.slice(1, area.getNumRows() + 1).map(([id, ...facts]) => [...facts, ...(yours.get(id) || ["", false, false]), id])
  while (items.length < area.getNumRows()) items.push(["", "", "", "", "", "", false, false, ""])
  area.setValues(items.map(plain_))
}

function answerInbox_(file, area) {
  const rows = area.getValues()
  const ticked = rows.filter((row) => row[6] === true || row[7] === true)
  if (ticked.length === 0) return
  area.offset(0, 6, rows.length, 2).setValues(rows.map(() => [false, false]))
  ticked.forEach(([kind, , , , , reply, confirm, , id]) => {
    if (kind === "Note") tell_(file, "inbox_said", { do: "note", id, reply: String(reply) })
    if (kind === "Proof") tell_(file, "inbox_said", { do: "proof", id, confirm: confirm === true, reply: String(reply) })
  })
}

// Results. Every step has two columns, plan and done. A hidden copy knows what the site has.

/** The numbers as the site knows them, next to what stands in the sheet now. */
function readResults_(file, area) {
  const copy = file.getSheetByName("_results")
  if (!copy || copy.getLastRow() < 2) return []
  const rows = copy.getRange(2, 1, copy.getLastRow() - 1, 6).getValues()
  const steps = rows.filter((row) => row[4] === rows[0][4]).length
  const cells = area.getValues()
  return rows.map(([, , plan, done, fn, step], i) => {
    const line = cells[Math.floor(i / steps)] || []
    const at = (i % steps) * 2
    return { id: fn + step, fn, step, plan, done, typed: [number_(line[at], plan), number_(line[at + 1], done)] }
  })
}

/** An empty cell is a zero. A cell that is not a number, or not in the table, changes nothing. */
function number_(value, known) {
  if (value === "") return 0
  const number = Math.round(Number(value))
  return number >= 0 ? number : known
}

function showResults_(file, { month, steps, rows }) {
  const area = file.getRangeByName("results")
  if (area) {
    // A number that was typed but not sent yet is not overwritten.
    const typed = new Map(
      readResults_(file, area)
        .filter((cell) => cell.typed[0] !== cell.plan || cell.typed[1] !== cell.done)
        .map((cell) => [cell.id, cell.typed])
    )
    const cells = area.getValues().map((line) => line.map(() => ""))
    rows.slice(1).forEach(([, , plan, done, fn, step], i) => {
      const line = cells[Math.floor(i / steps)]
      const at = (i % steps) * 2
      const pair = typed.get(fn + step) || [plan, done]
      if (line && at + 1 < line.length && (pair[0] || pair[1])) line.splice(at, 2, ...pair)
    })
    area.setValues(cells)
  }
  fillTab_(file, "_results", rows)
  BOX.setProperty("month", month)
}

function sendResults_(file, area) {
  const rows = readResults_(file, area)
    .filter((cell) => cell.typed[0] !== cell.plan || cell.typed[1] !== cell.done)
    .map((cell) => ({ function_id: cell.fn, stage_id: cell.step, plan: cell.typed[0], actual: cell.typed[1] }))
  if (rows.length > 0) tell_(file, "results_said", { do: "results", month: BOX.getProperty("month"), rows })
}
