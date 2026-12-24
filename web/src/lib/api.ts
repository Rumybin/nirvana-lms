import { QueryClient, queryOptions } from "@tanstack/react-query"

import { pushSheet } from "@/lib/push-sheet"

export class ApiError extends Error {
  readonly status: number
  readonly body: { error?: string; rows?: RowProblem[] }

  constructor(status: number, body: ApiError["body"]) {
    super(body.error ?? "Something went wrong. Try again in a moment.")
    this.status = status
    this.body = body
  }
}

/** Sends a request and also returns the number of the change it made, if it made one. */
export async function save<T = unknown>(path: string, method: string, body?: unknown): Promise<{ data: T; change: string | null }> {
  let res: Response
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError(0, { error: "No connection. Check your signal and try again." })
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new ApiError(res.status, data)
  if (method !== "GET" && res.headers.has("X-Sheet")) pushSheet()
  return { data: data as T, change: res.headers.get("X-Change") }
}

export async function api<T = unknown>(path: string, method = "GET", body?: unknown): Promise<T> {
  return (await save<T>(path, method, body)).data
}

export async function uploadFile(file: File) {
  const res = await fetch(`/api/admin/files?name=${encodeURIComponent(file.name)}`, {
    method: "POST",
    headers: { "Content-Type": "application/octet-stream" },
    body: file,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new ApiError(res.status, data)
  return data as { url: string; mime: string }
}

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 20_000,
      retry: (count, error) => count < 2 && !(error instanceof ApiError && error.status >= 400 && error.status < 500),
    },
  },
})

export type Leaf = "understand" | "remember" | "apply" | "proven"
export const leafOrder: Leaf[] = ["understand", "remember", "apply", "proven"]

export type Role = "admin" | "lead" | "member"
export type FunctionItem = { id: string; code: string; name: string }
export type Stage = { id: string; code: string; name: string; about: string }

export type Settings = {
  name: string
  welcome: string
  note: string
  color: string
  leaves: Record<Leaf, string>
  understand_at: number
  remember_at: number
  ask_sure: boolean
  voices: boolean
  tasks: boolean
}

export type Me = {
  person: { id: string; name: string; role: Role; function_id: string }
  workspace: { name: string; kind: "sample" | "live"; expires_at: string | null; join_code: string | null; feed_code: string | null }
  settings: Settings
  functions: FunctionItem[]
  stages: Stage[]
}

export type LessonKind = "video" | "slides" | "reading"

export type LessonRow = {
  id: string
  title: string
  summary: string
  kind: LessonKind
  seconds: number | null
  poster_url: string
  questions: number
  done: number
  first_right: number
  cards: number
  started_at: string | null
  finished_at: string | null
}

export type CoverName = "clover" | "route" | "talk" | "numbers"

export type Course = {
  id: string
  title: string
  summary: string
  cover: CoverName
  function_id: string | null
  owner: string
  review_on: string | null
  sample: boolean
  topics: { id: string; title: string; lessons: LessonRow[] }[]
}

export type Skill = {
  id: string
  name: string
  about: string
  function_id: string | null
  stage_id: string | null
  questions: number
  first_right: number
  cards: number
  kept: number
  tasks: number
  lesson_id: string | null
} & Record<Leaf, boolean>

export type CheckStatus = "sent" | "confirmed" | "returned"

export type Task = {
  id: string
  title: string
  prompt: string
  proof: string
  lesson_id: string
  skill_id: string | null
  open: boolean
  status: CheckStatus | null
  note: string | null
  link: string | null
  reply: string | null
  sent_at: string | null
}

export type Peak = { id: string; title: string; function_id: string | null; starts_on: string; ends_on: string; days: number; skill_ids: string[] }

export type Learn = {
  courses: Course[]
  skills: Skill[]
  tasks: Task[]
  notices: { id: string; skill_id: string; cause: string; action: string; owner: string; due_on: string | null }[]
  peaks: Peak[]
}

export type Option = { key: string; text: string }

export type LessonQuestion = {
  id: string
  prompt: string
  options: Option[]
  stop_at: number | null
  skill_id: string | null
  tries: number
  done: boolean
  answer: string | null
  explanation: string | null
}

export type Lesson = {
  id: string
  title: string
  summary: string
  kind: LessonKind
  media_url: string
  poster_url: string
  captions_url: string
  body: string
  seconds: number | null
  status: "draft" | "published"
  watched: number
  finished_at: string | null
  topic: string
  course: { id: string; title: string; owner: string; review_on: string | null; sample: boolean; function_id: string | null }
  cards: number
  questions: LessonQuestion[]
  tasks: Pick<Task, "id" | "title" | "prompt" | "proof" | "skill_id" | "status" | "note" | "link" | "reply">[]
  replies: { id: string; body: string; reply: string; second: number | null }[]
}

export type CardItem = {
  id: string
  front: string
  back: string
  lesson_id: string
  course_id: string
  skill_id: string | null
  function_id: string | null
  box: number
  seen: boolean
  due: boolean
  due_on: string | null
}

export type Cause = "empty" | "start" | "lesson" | "context" | "fades" | "notask" | "practice" | "check" | "process" | "track" | "ready"

export type Finding = {
  function_id: string
  skill_id: string
  cause: Cause
  leaf: Leaf
  title: string
  why: string
  action: string
  score: number
}

export type Cell = {
  function_id: string
  skill_id: string
  people: number
  started: number
  testable: number
  waiting: number
  oldest_wait: number
  sure_wrong: number
  finding: Finding
} & Record<Leaf, number>

export type Verdict = "new" | "misleads" | "hard" | "easy" | "good"

export type Decision = {
  id: string
  skill_id: string
  function_id: string | null
  cause: Cause
  leaf: Leaf
  problem: string
  action: string
  owner: string
  due_on: string | null
  share_before: number
  share_after: number | null
  created_at: string
  closed_at: string | null
}

export type Overview = {
  cells: Cell[]
  top: Finding[]
  skills: {
    id: string
    name: string
    about: string
    function_id: string | null
    stage_id: string | null
    stage: string | null
    questions: number
    cards: number
    task: string
    lesson_id: string | null
  }[]
  items: {
    id: string
    people: number
    right: number
    sure_right: number
    sure_wrong: number
    choices: Record<string, number> | null
    verdict: Verdict
    note: string
    skill_id: string | null
    lesson_id: string
    lesson: string
    prompt: string
    answer: string
    options: Option[]
  }[]
  peaks: (Peak & { understand: number; remember: number })[]
  results: ResultRow[]
  decisions: Decision[]
  days: { day: string; answers: number; right: number; reviews: number }[]
  counts: { people: number; active: number; waiting: number; voices: number }
  overdue: { id: string; title: string; owner: string; review_on: string }[]
}

export type ResultRow = { function_id: string; stage_id: string; plan: number; actual: number }

export type PulseItem = {
  at: string
  kind: "joined" | "answer" | "finished" | "cards" | "proof" | "confirmed" | "voice"
  who: string | null
  code: string | null
  what: string | null
  good: boolean | null
  sure: boolean | null
  lesson_id: string | null
}

export type CellDetail = {
  people: ({ id: string; name: string; code: string; role: Role; started: boolean } & Record<Leaf, boolean>)[]
  curve: { from: number; to: number; known: number; total: number }[]
  waiting: { id: string; name: string; code: string; task: string; note: string; sent_at: string }[]
}

export type ContentLesson = {
  id: string
  title: string
  kind: LessonKind
  status: "draft" | "published"
  seconds: number | null
  poster_url: string
  has_media: boolean
  questions: number
  cards: number
  tasks: number
  finished: number
  voices: number
  answers: number
  right: number
}

export type ContentCourse = {
  id: string
  title: string
  summary: string
  cover: CoverName
  function_id: string | null
  owner: string
  review_on: string | null
  overdue: boolean
  status: "draft" | "published"
  sample: boolean
  updated_at: string
  topics: { id: string; title: string; lessons: ContentLesson[] }[]
}

export type ContentSkill = {
  id: string
  name: string
  about: string
  function_id: string | null
  stage_id: string | null
  questions: number
  cards: number
  tasks: number
}

export type Content = { courses: ContentCourse[]; skills: ContentSkill[] }

export type EditQuestion = {
  id: string
  lesson_id: string
  skill_id: string | null
  prompt: string
  options: Option[]
  answer: string
  explanation: string
  level: "Remember" | "Understand" | "Apply"
  stop_at: number | null
  position: number
  people: number
  right: number
  sure_right: number
  sure_wrong: number
  choices: Record<string, number>
}

export type EditCard = {
  id: string
  lesson_id: string
  skill_id: string | null
  question_id: string | null
  front: string
  back: string
  position: number
}
export type EditTask = { id: string; lesson_id: string; skill_id: string | null; title: string; prompt: string; proof: string; position: number }

export type EditLesson = {
  id: string
  topic_id: string
  title: string
  summary: string
  kind: LessonKind
  media_url: string
  poster_url: string
  captions_url: string
  body: string
  seconds: number | null
  status: "draft" | "published"
  topic: string
  course: { id: string; title: string; function_id: string | null; status: "draft" | "published"; sample: boolean }
  questions: EditQuestion[]
  cards: EditCard[]
  tasks: EditTask[]
  voices: Voice[]
}

export type Voice = {
  id: string
  lesson_id: string
  lesson: string
  seconds: number | null
  kind: "unclear" | "outdated" | "idea"
  body: string
  second: number | null
  function_id: string | null
  reply: string
  created_at: string
  answered_at: string | null
}

export type Check = {
  id: string
  person_id: string
  person: string
  function_id: string
  task: string
  prompt: string
  proof: string
  skill: string | null
  skill_id: string | null
  note: string
  link: string
  status: CheckStatus
  reply: string
  sent_at: string
  checked_at: string | null
  checked_by: string | null
}

export type Person = {
  id: string
  name: string
  role: Role
  function_id: string | null
  sample: boolean
  created_at: string
  last_at: string | null
  lessons: number
  skills: number
  waiting: number
} & Record<Leaf, number>

export type Change = {
  id: string
  entity: string
  entity_id: string
  action: "create" | "update" | "remove"
  label: string
  who: string | null
  created_at: string
  undone_at: string | null
}

export type SheetLink = { linked: boolean; title: string; sheet_url: string; error: string; sent_at: string }

export type RowProblem = { sheet: "questions" | "cards"; row: number; message: string }

export const meQuery = queryOptions({ queryKey: ["me"], queryFn: () => api<Me>("/me"), staleTime: 60_000 })
export const learnQuery = queryOptions({ queryKey: ["learn"], queryFn: () => api<Learn>("/learn") })
export const cardsQuery = queryOptions({ queryKey: ["cards"], queryFn: () => api<CardItem[]>("/cards") })
export const lessonQuery = (id: string) => queryOptions({ queryKey: ["lesson", id], queryFn: () => api<Lesson>(`/lessons/${id}`) })

const scoped = (path: string, fn: string) => (fn ? `${path}?function=${fn}` : path)

export const insightQuery = (fn: string) =>
  queryOptions({ queryKey: ["admin", "insight", fn], queryFn: () => api<Overview>(scoped("/admin/insight", fn)) })
export const cellQuery = (skill: string, fn: string) =>
  queryOptions({ queryKey: ["admin", "cell", skill, fn], queryFn: () => api<CellDetail>(`/admin/skills/${skill}/functions/${fn || "all"}`) })
export const contentQuery = queryOptions({ queryKey: ["admin", "content"], queryFn: () => api<Content>("/admin/content") })
export const editLessonQuery = (id: string) =>
  queryOptions({ queryKey: ["admin", "lesson", id], queryFn: () => api<EditLesson>(`/admin/lessons/${id}`) })
export const checksQuery = (fn: string) =>
  queryOptions({ queryKey: ["admin", "checks", fn], queryFn: () => api<Check[]>(scoped("/admin/checks", fn)) })
export const voicesQuery = (fn: string) =>
  queryOptions({ queryKey: ["admin", "voices", fn], queryFn: () => api<Voice[]>(scoped("/admin/voices", fn)) })
export const peopleQuery = (fn: string) =>
  queryOptions({ queryKey: ["admin", "people", fn], queryFn: () => api<Person[]>(scoped("/admin/people", fn)) })
export const changesQuery = queryOptions({ queryKey: ["admin", "changes"], queryFn: () => api<Change[]>("/admin/changes") })
export const resultsQuery = queryOptions({
  queryKey: ["admin", "results"],
  queryFn: () => api<{ month: string; rows: ResultRow[] }>("/admin/results"),
})
export const pulseQuery = (fn: string) =>
  queryOptions({
    queryKey: ["pulse", fn],
    queryFn: () => api<{ stamp: string; items: PulseItem[] }>(scoped("/admin/pulse", fn)),
    refetchInterval: 4000,
    staleTime: 0,
  })

export const sheetQuery = queryOptions({
  queryKey: ["admin", "sheet"],
  queryFn: () => api<SheetLink>("/admin/sheet"),
  refetchInterval: (query) => query.state.data?.linked && 5000,
})

/** Refreshes both sides after a change, because a member page can be open in the same browser. */
export function refresh() {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: ["admin"] }),
    queryClient.invalidateQueries({ queryKey: ["learn"] }),
    queryClient.invalidateQueries({ queryKey: ["cards"] }),
    queryClient.invalidateQueries({ queryKey: ["lesson"] }),
  ])
}
