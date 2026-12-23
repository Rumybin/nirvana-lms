import { useSuspenseQueries } from "@tanstack/react-query"
import { cn } from "cn"
import {
  CalendarXIcon,
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CircleHelpIcon,
  ExternalLinkIcon,
  EyeIcon,
  HourglassIcon,
  LightbulbIcon,
  PencilIcon,
  UndoIcon,
  type LucideIcon,
} from "lucide-react"
import { useState, type ReactNode } from "react"
import { useSearchParams } from "react-router"

import { AnswerBars } from "@/admin/evidence"
import { useLive } from "@/admin/live"
import { useSave, useScope } from "@/admin/parts"
import { TopBar } from "@/admin/top-bar"
import { AskIcon, Scene, StepIcon } from "@/components/art"
import { ButtonLink } from "@/components/button-link"
import { Segments } from "@/components/chips"
import { FunctionMark } from "@/components/function-mark"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Field, FieldLabel } from "@/components/ui/field"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { checksQuery, insightQuery, voicesQuery, type Check, type CheckStatus, type Overview, type Verdict, type Voice } from "@/lib/api"
import { ago, clock } from "@/lib/format"
import { useMe } from "@/lib/me"

const daysSince = (value: string) => Math.floor((Date.now() - new Date(value).getTime()) / 86_400_000)

/** A list with one open item. A phone shows only the item, and arrows to the next one. */
function Triage<T extends { id: string }>({
  items,
  label,
  row,
  children,
  filter,
}: {
  items: T[]
  label: string
  row: (item: T) => ReactNode
  children: (item: T) => ReactNode
  filter?: ReactNode
}) {
  const [picked, setPicked] = useState<string | null>(null)
  // An answered item leaves the list, so the next one that waits opens by itself.
  const at = Math.max(
    0,
    items.findIndex((item) => item.id === picked)
  )
  const current = items[at]
  if (!current) {
    return (
      <>
        {filter}
        <div className="flex flex-1 flex-col items-center justify-center gap-3 py-10 text-center">
          <Scene name="rest" className="max-w-72" />
          <p className="font-heading text-2xl font-extrabold">All done</p>
        </div>
      </>
    )
  }
  const turn = (step: number) => setPicked(items[(at + step + items.length) % items.length].id)
  return (
    <div className="grid items-start gap-5 *:min-w-0 lg:grid-cols-[21rem_minmax(0,1fr)]">
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          {filter}
          <span className="ml-auto flex items-center gap-1 lg:hidden">
            <Button variant="outline" size="icon-lg" className="size-11 rounded-full bg-card" aria-label="Item before" onClick={() => turn(-1)}>
              <ChevronLeftIcon />
            </Button>
            <span className="min-w-14 text-center font-bold tabular-nums">
              {at + 1}/{items.length}
            </span>
            <Button variant="outline" size="icon-lg" className="size-11 rounded-full bg-card" aria-label="Next item" onClick={() => turn(1)}>
              <ChevronRightIcon />
            </Button>
          </span>
        </div>
        <ul aria-label={label} className="-mx-1 flex max-h-[calc(100dvh-16rem)] flex-col gap-1.5 overflow-y-auto p-1 max-lg:hidden">
          {items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                aria-pressed={item === current}
                onClick={() => setPicked(item.id)}
                className="flex w-full items-center gap-3 rounded-2xl p-2.5 text-left transition-colors outline-none hover:bg-card focus-visible:ring-3 focus-visible:ring-ring aria-pressed:bg-card aria-pressed:shadow-sm aria-pressed:ring-2 aria-pressed:ring-primary"
              >
                {row(item)}
              </button>
            </li>
          ))}
        </ul>
      </div>
      <article
        key={current.id}
        className="flex animate-in flex-col gap-5 rounded-3xl bg-card p-5 shadow-sm ring-1 ring-foreground/6 duration-300 ease-out fade-in slide-in-from-right-2 md:p-7"
      >
        {children(current)}
      </article>
    </div>
  )
}

function Face({ name }: { name: string }) {
  return (
    <Avatar className="size-11 shrink-0">
      <AvatarFallback className="bg-accent font-bold text-primary">{name[0]}</AvatarFallback>
    </Avatar>
  )
}

const actions = "grid gap-2.5 sm:grid-cols-2 [&_button]:h-14 [&_button]:text-lg"

function Proof({ check }: { check: Check }) {
  const me = useMe()
  const [asking, setAsking] = useState(false)
  const [reply, setReply] = useState("")
  const save = useSave({ done: `${check.person} sees it now` })
  // A sample has one real visitor, who may try both sides.
  const own = check.person_id === me.person.id && me.workspace.kind === "live"
  const isLate = check.status === "sent" && daysSince(check.sent_at) >= 5
  const send = (confirm: boolean) => save.mutate({ path: `/checks/${check.id}`, body: { confirm, reply } })
  return (
    <>
      <header className="flex items-center gap-3">
        <Face name={check.person} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-lg leading-tight font-bold">{check.person}</p>
          <FunctionMark id={check.function_id} className="text-muted-foreground" />
        </div>
        <span className={cn("flex shrink-0 items-center gap-1.5 text-sm font-bold text-muted-foreground", isLate && "text-wait")}>
          {isLate && <HourglassIcon className="size-4" />} {ago(check.checked_at ?? check.sent_at)}
        </span>
      </header>
      <h2 className="flex items-center gap-2.5 text-xl leading-tight">
        <StepIcon leaf="apply" className="size-6 text-primary" /> {check.task}
      </h2>
      <blockquote className="rounded-2xl bg-muted p-4 text-lg leading-relaxed whitespace-pre-line md:p-5">{check.note}</blockquote>
      {check.link && (
        <a
          href={check.link}
          target="_blank"
          rel="noreferrer noopener"
          className="flex w-fit items-center gap-1.5 font-bold text-primary underline-offset-4 hover:underline"
        >
          <ExternalLinkIcon className="size-4" /> Open their link
        </a>
      )}
      {check.status === "sent" && check.proof && (
        <p className="flex items-start gap-2 text-muted-foreground">
          <EyeIcon className="mt-0.5 size-5 shrink-0" />
          <span>
            <span className="sr-only">Look for: </span>
            {check.proof}
          </span>
        </p>
      )}
      {check.status !== "sent" && (
        <p className={cn("flex items-center gap-2 font-bold", check.status === "confirmed" ? "text-good" : "text-wait")}>
          {check.status === "confirmed" ? <CheckIcon className="size-5 stroke-3" /> : <UndoIcon className="size-5" />}
          {check.checked_by ?? "A lead"}
          {check.reply && `: ${check.reply}`}
        </p>
      )}
      {check.status === "sent" &&
        (own ? (
          <p className="font-bold text-muted-foreground">Someone else has to confirm your own proof.</p>
        ) : asking ? (
          <>
            <Field>
              <FieldLabel htmlFor={`ask-${check.id}`}>What is still missing?</FieldLabel>
              <Textarea
                id={`ask-${check.id}`}
                autoFocus
                rows={2}
                maxLength={300}
                className="text-base"
                value={reply}
                onChange={(event) => setReply(event.target.value)}
              />
            </Field>
            <div className={actions}>
              <Button variant="outline" onClick={() => setAsking(false)}>
                Cancel
              </Button>
              <Button disabled={save.isPending || !reply.trim()} onClick={() => send(false)}>
                Send it back
              </Button>
            </div>
          </>
        ) : (
          <div className={actions}>
            <Button variant="outline" onClick={() => setAsking(true)}>
              <UndoIcon data-icon="inline-start" /> One more thing
            </Button>
            <Button disabled={save.isPending} onClick={() => send(true)}>
              <CheckIcon data-icon="inline-start" /> I saw it, confirm
            </Button>
          </div>
        ))}
    </>
  )
}

const kinds: Record<Voice["kind"], { label: string; icon: LucideIcon }> = {
  unclear: { label: "Not clear", icon: CircleHelpIcon },
  outdated: { label: "Out of date", icon: CalendarXIcon },
  idea: { label: "An idea", icon: LightbulbIcon },
}

/** Where in the video the notes were left. The bright dot is this one. */
function NoteStrip({ voices, current }: { voices: Voice[]; current: Voice }) {
  const placed = voices.filter((voice) => voice.lesson_id === current.lesson_id && voice.second !== null)
  if (!current.seconds || current.second === null) return null
  return (
    <div className="flex items-center gap-3 text-sm font-bold text-muted-foreground tabular-nums">
      0:00
      <div className="relative h-7 flex-1" role="img" aria-label={`Notes at ${placed.map((voice) => clock(voice.second!)).join(", ")}`}>
        <span className="absolute inset-x-0 top-1/2 h-2 -translate-y-1/2 rounded-full bg-secondary" />
        {placed.map((voice) => (
          <span
            key={voice.id}
            className={cn(
              "absolute top-1/2 -translate-1/2 rounded-full ring-3 ring-card",
              voice.id === current.id ? "z-1 size-6 bg-primary" : "size-4 bg-wait-line"
            )}
            style={{ left: `${Math.min(100, (voice.second! / current.seconds!) * 100)}%` }}
          />
        ))}
      </div>
      {clock(Math.round(current.seconds))}
    </div>
  )
}

function Note({ voice, voices }: { voice: Voice; voices: Voice[] }) {
  const [reply, setReply] = useState(voice.reply)
  const save = useSave({ done: "Answered under the lesson" })
  const { icon: Icon, label } = kinds[voice.kind]
  return (
    <>
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span
          className={cn(
            "flex h-9 items-center gap-2 rounded-full pr-4 pl-3 font-bold",
            voice.kind === "idea" ? "bg-good-soft text-good" : "bg-wait-soft text-wait"
          )}
        >
          <Icon className="size-5" /> {label}
        </span>
        {voice.function_id && <FunctionMark id={voice.function_id} className="text-muted-foreground" />}
        <span className="ml-auto text-sm font-bold text-muted-foreground">{ago(voice.created_at)}</span>
      </header>
      <h2 className="text-xl leading-tight">
        {voice.lesson}
        {voice.second !== null && <span className="text-primary tabular-nums"> {clock(voice.second)}</span>}
      </h2>
      <NoteStrip voices={voices} current={voice} />
      {voice.body && <blockquote className="rounded-2xl bg-muted p-4 text-lg leading-relaxed md:p-5">{voice.body}</blockquote>}
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault()
          save.mutate({ path: `/voices/${voice.id}`, body: { reply } })
        }}
      >
        <Field>
          <FieldLabel htmlFor={`reply-${voice.id}`}>Your answer</FieldLabel>
          <Textarea
            id={`reply-${voice.id}`}
            rows={2}
            required
            maxLength={400}
            className="text-base"
            value={reply}
            onChange={(event) => setReply(event.target.value)}
          />
        </Field>
        <div className="grid gap-2.5 sm:grid-cols-2">
          <ButtonLink to={`/admin/lessons/${voice.lesson_id}`} variant="outline" size="xl" className="h-14 text-lg">
            <PencilIcon data-icon="inline-start" /> Edit the lesson
          </ButtonLink>
          <Button type="submit" className="h-14 text-lg" disabled={save.isPending || !reply.trim() || reply === voice.reply}>
            {save.isPending && <Spinner data-icon="inline-start" />}Answer
          </Button>
        </div>
      </form>
    </>
  )
}

type Item = Overview["items"][number]

const verdicts: Partial<Record<Verdict, { label: string; tone: string }>> = {
  misleads: { label: "Misleads", tone: "bg-wait-soft text-wait" },
  hard: { label: "Hard", tone: "bg-wait-soft text-wait" },
  easy: { label: "Too easy", tone: "bg-muted text-foreground" },
}

function Question({ item }: { item: Item }) {
  const verdict = verdicts[item.verdict]!
  return (
    <>
      <header className="flex flex-wrap items-center gap-3">
        <span className={cn("flex h-9 items-center rounded-full px-4 font-bold", verdict.tone)}>{verdict.label}</span>
        <span className="min-w-0 truncate font-bold text-muted-foreground">{item.lesson}</span>
      </header>
      <AnswerBars item={item} />
      <ButtonLink to={`/admin/lessons/${item.lesson_id}?tab=questions&open=${item.id}`} size="xl" className="h-14 text-lg">
        <PencilIcon data-icon="inline-start" /> Edit this question
      </ButtonLink>
    </>
  )
}

function Share({ item }: { item: Item }) {
  const share = Math.round((item.right / item.people) * 100)
  return (
    <span
      className={cn(
        "grid size-11 shrink-0 place-items-center rounded-full font-heading text-sm font-extrabold tabular-nums",
        verdicts[item.verdict]!.tone
      )}
    >
      {share}%
    </span>
  )
}

export function Inbox() {
  const { fn } = useScope()
  const [checks, voices, facts] = useSuspenseQueries({ queries: [checksQuery(fn), voicesQuery(fn), insightQuery(fn)] }).map(
    (query) => query.data
  ) as [Check[], Voice[], Overview]
  const [params, setParams] = useSearchParams()
  const [status, setStatus] = useState<CheckStatus>("sent")
  const [newest, setNewest] = useState(false)
  const [answered, setAnswered] = useState(false)
  useLive()

  const proof = checks.filter((check) => check.status === status)
  if (newest) proof.sort((a, b) => b.sent_at.localeCompare(a.sent_at))
  const notes = voices.filter((voice) => Boolean(voice.answered_at) === answered)
  const questions = facts.items.filter((item) => verdicts[item.verdict]).sort((a, b) => a.right / a.people - b.right / b.people)

  const waiting = checks.filter((check) => check.status === "sent").length
  const open = voices.filter((voice) => !voice.answered_at).length
  const tab = params.get("tab") ?? (waiting > 0 || open === 0 ? "proof" : "notes")
  const show = (value: string) =>
    setParams(
      (old) => {
        old.set("tab", value)
        return old
      },
      { replace: true }
    )
  const select = "[&>select]:h-11 [&>select]:rounded-full [&>select]:bg-card [&>select]:pl-4 [&>select]:font-bold"

  return (
    <>
      <TopBar title="Inbox" scoped />
      <Segments
        label="Kind"
        value={tab}
        onChange={show}
        options={[
          { value: "proof", label: `Proof ${waiting}`, icon: <StepIcon leaf="proven" /> },
          { value: "notes", label: `Notes ${open}`, icon: <AskIcon /> },
          { value: "questions", label: `Questions ${questions.length}`, icon: <CircleHelpIcon /> },
        ]}
      />
      {tab === "proof" && (
        <Triage
          key={`proof-${fn}-${status}-${newest}`}
          label="Proof"
          items={proof}
          filter={
            <>
              <NativeSelect aria-label="State" className={select} value={status} onChange={(event) => setStatus(event.target.value as CheckStatus)}>
                <NativeSelectOption value="sent">Waiting</NativeSelectOption>
                <NativeSelectOption value="confirmed">Confirmed</NativeSelectOption>
                <NativeSelectOption value="returned">Sent back</NativeSelectOption>
              </NativeSelect>
              <NativeSelect
                aria-label="Order"
                className={cn(select, "max-sm:hidden")}
                value={newest ? "newest" : "longest"}
                onChange={(event) => setNewest(event.target.value === "newest")}
              >
                <NativeSelectOption value="longest">Longest wait</NativeSelectOption>
                <NativeSelectOption value="newest">Newest first</NativeSelectOption>
              </NativeSelect>
            </>
          }
          row={(check) => (
            <>
              <Face name={check.person} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-bold">{check.person}</span>
                <span className="block truncate text-sm text-muted-foreground">{check.task}</span>
              </span>
              <span
                className={cn(
                  "shrink-0 text-xs font-bold text-muted-foreground",
                  check.status === "sent" && daysSince(check.sent_at) >= 5 && "text-wait"
                )}
              >
                {ago(check.checked_at ?? check.sent_at)}
              </span>
            </>
          )}
        >
          {(check) => <Proof check={check} />}
        </Triage>
      )}
      {tab === "notes" && (
        <Triage
          key={`notes-${fn}-${answered}`}
          label="Notes"
          items={notes}
          filter={
            <NativeSelect
              aria-label="State"
              className={select}
              value={answered ? "answered" : "open"}
              onChange={(event) => setAnswered(event.target.value === "answered")}
            >
              <NativeSelectOption value="open">Waiting</NativeSelectOption>
              <NativeSelectOption value="answered">Answered</NativeSelectOption>
            </NativeSelect>
          }
          row={(voice) => {
            const { icon: Icon, label } = kinds[voice.kind]
            return (
              <>
                <span
                  className={cn(
                    "grid size-11 shrink-0 place-items-center rounded-full",
                    voice.kind === "idea" ? "bg-good-soft text-good" : "bg-wait-soft text-wait"
                  )}
                >
                  <Icon className="size-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-bold">{voice.body || label}</span>
                  <span className="block truncate text-sm text-muted-foreground">{voice.lesson}</span>
                </span>
              </>
            )
          }}
        >
          {(voice) => <Note voice={voice} voices={voices} />}
        </Triage>
      )}
      {tab === "questions" && (
        <Triage
          key={`questions-${fn}`}
          label="Questions"
          items={questions}
          row={(item) => (
            <>
              <Share item={item} />
              <span className="line-clamp-2 min-w-0 flex-1 text-sm leading-snug font-bold">{item.prompt}</span>
            </>
          )}
        >
          {(item) => <Question item={item} />}
        </Triage>
      )}
    </>
  )
}
