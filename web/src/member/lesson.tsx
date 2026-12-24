import { Tabs } from "@base-ui/react/tabs"
import { useSuspenseQuery } from "@tanstack/react-query"
import { cn } from "cn"
import { ArrowLeftIcon, CheckIcon, CircleHelpIcon, DownloadIcon, ExternalLinkIcon } from "lucide-react"
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { useLocation, useParams } from "react-router"

import { AskIcon, Scene, StepIcon } from "@/components/art"
import { ButtonLink } from "@/components/button-link"
import { CloverMark } from "@/components/clover"
import { Prose } from "@/components/prose"
import { Button } from "@/components/ui/button"
import { toast } from "@/components/ui/toast"
import { api, learnQuery, lessonQuery, queryClient, type Lesson, type LessonQuestion } from "@/lib/api"
import { clock, count, groupBy } from "@/lib/format"
import { useMe } from "@/lib/me"
import { frameUrl } from "@/lib/media"
import { AskPanel } from "@/member/ask"
import { PausedCover, Player, type PlayerHandle } from "@/member/player"
import { QuestionPanel } from "@/member/question"
import { TaskCard } from "@/member/task"

export function LessonPage() {
  const { id } = useParams()
  const { data: lesson } = useSuspenseQuery(lessonQuery(id!))
  return <LessonView key={lesson.id} lesson={lesson} />
}

function useNextLesson(id: string) {
  const { data } = useSuspenseQuery(learnQuery)
  const course = data.courses.find((item) => item.topics.some((topic) => topic.lessons.some((lesson) => lesson.id === id)))
  const lessons = course?.topics.flatMap((topic) => topic.lessons) ?? []
  return lessons[lessons.findIndex((lesson) => lesson.id === id) + 1]
}

/** What is left to do here, one picture for each part. Only one part is open. */
function Parts({
  value,
  onChange,
  parts,
}: {
  value: string
  onChange: (value: string) => void
  parts: { value: string; label: string; icon: ReactNode; mark?: ReactNode; content: ReactNode }[]
}) {
  return (
    <Tabs.Root
      value={value}
      onValueChange={(next) => onChange(next as string)}
      className="overflow-hidden bg-card max-md:border-b md:rounded-3xl md:border"
    >
      <Tabs.List aria-label="Parts of this lesson" className="flex border-b">
        {parts.map((part) => (
          <Tabs.Tab
            key={part.value}
            value={part.value}
            className="relative flex h-18 min-w-0 flex-1 flex-col items-center justify-center gap-1 text-sm font-bold text-muted-foreground outline-none after:absolute after:inset-x-3 after:bottom-0 after:h-1 after:rounded-t-full hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-inset data-active:text-primary data-active:after:bg-primary"
          >
            <span className="relative">
              {part.icon}
              {part.mark && <span className="absolute -top-1.5 left-[calc(100%-0.4rem)]">{part.mark}</span>}
            </span>
            {part.label}
          </Tabs.Tab>
        ))}
      </Tabs.List>
      {parts.map((part) => (
        <Tabs.Panel key={part.value} value={part.value} className="animate-in p-4 duration-200 outline-none fade-in md:p-5">
          {part.content}
        </Tabs.Panel>
      ))}
    </Tabs.Root>
  )
}

function Tally({ children }: { children: ReactNode }) {
  return <span className="grid h-5 min-w-5 place-items-center rounded-full bg-petal px-1 text-xs text-scene-from tabular-nums">{children}</span>
}

function Done({ answers, cards, lessonId, nextId }: { answers: boolean[]; cards: number; lessonId: string; nextId?: string }) {
  return (
    <section className="-m-4 flex flex-col items-center gap-4 px-5 py-7 text-center scene md:-m-5">
      <CloverMark className="size-16 animate-in text-petal duration-700 ease-out zoom-in-50 spin-in-90" />
      <h2 className="text-3xl">Lesson done</h2>
      {answers.length > 0 && (
        <>
          <span className="flex flex-wrap justify-center gap-1.5" aria-hidden>
            {answers.map((right, i) => (
              <span key={i} className={cn("size-3.5 rounded-full", right ? "bg-petal" : "bg-white/25")} />
            ))}
          </span>
          <p className="text-lg text-paper/85">
            {answers.filter(Boolean).length} of {answers.length} right at once.
          </p>
        </>
      )}
      <div className="grid w-full gap-2">
        {cards > 0 && (
          <ButtonLink to={`/learn/cards/play?deck=lesson:${lessonId}`} variant="paper" size="xl" className="h-14">
            <StepIcon leaf="remember" /> Practice {count(cards, "card")}
          </ButtonLink>
        )}
        {nextId && (
          <ButtonLink to={`/learn/lessons/${nextId}`} variant={cards > 0 ? "glass" : "paper"} size="xl" className="h-14">
            Next lesson
          </ButtonLink>
        )}
        <a
          href="/api/me/progress.csv"
          download
          className="mx-auto flex h-11 items-center gap-2 rounded-full px-4 font-bold underline-offset-4 hover:underline focus-visible:ring-3 focus-visible:ring-white/70 focus-visible:outline-none"
        >
          <DownloadIcon className="size-5" /> Your result as CSV
        </a>
      </div>
    </section>
  )
}

function LessonView({ lesson }: { lesson: Lesson }) {
  const me = useMe()
  const { hash } = useLocation()
  const player = useRef<PlayerHandle>(null)
  const panel = useRef<HTMLDivElement>(null)
  const second = useRef(lesson.watched)
  const next = useNextLesson(lesson.id)

  const plays = lesson.kind === "video" && Boolean(lesson.media_url) && !frameUrl(lesson.media_url)
  const [solved, setSolved] = useState(() => new Map(lesson.questions.filter((q) => q.done).map((q) => [q.id, q.tries === 1])))
  const [active, setActive] = useState<string | null>(null)
  const [ended, setEnded] = useState(Boolean(lesson.finished_at))
  const [finished, setFinished] = useState(Boolean(lesson.finished_at))
  const [part, setPart] = useState(hash === "#use" ? "use" : "learn")
  const [askAt, setAskAt] = useState<number | null>(null)

  const open = useMemo(() => lesson.questions.filter((q) => !solved.has(q.id)), [lesson.questions, solved])
  const current = lesson.questions.find((q) => q.id === active)
  const place = (q: LessonQuestion) => `Question ${lesson.questions.indexOf(q) + 1} of ${lesson.questions.length}`

  const save = useCallback(
    async (done: boolean) => {
      try {
        const result = await api<{ finished: boolean }>(`/lessons/${lesson.id}/progress`, "POST", { seconds: second.current, finished: done })
        if (!done || !result.finished) return
        setFinished(true)
        await Promise.all([queryClient.invalidateQueries({ queryKey: ["learn"] }), queryClient.invalidateQueries({ queryKey: ["cards"] })])
      } catch {
        if (done)
          toast.add({
            title: "Not saved yet",
            description: "There is no connection. Your answers are safe. Open this lesson again when you have signal.",
            type: "warning",
          })
      }
    },
    [lesson.id]
  )

  const ask = useCallback((question: LessonQuestion) => {
    setActive(question.id)
    setPart("learn")
    player.current?.pause()
    requestAnimationFrame(() => panel.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }))
  }, [])

  const onTime = useCallback(
    (time: number) => {
      if (Number.isFinite(time)) second.current = time
      if (active) return
      const due = open.find((q) => q.stop_at !== null && time >= q.stop_at)
      if (due) ask(due)
    },
    [active, open, ask]
  )

  const onEnd = useCallback(() => {
    setEnded(true)
    if (open.length > 0) ask(open[0])
    else void save(true)
  }, [open, ask, save])

  // Saves the place in the video now and then, and when the person leaves.
  useEffect(() => {
    if (!plays) return
    const keep = () => second.current > 1 && void save(false)
    const timer = setInterval(keep, 20_000)
    return () => {
      clearInterval(timer)
      keep()
    }
  }, [plays, save])

  function onContinue() {
    const waiting = open.find((q) => ended || !plays || (q.stop_at !== null && second.current >= q.stop_at))
    if (waiting) return ask(waiting)
    setActive(null)
    if (ended || !plays) void save(true)
    else player.current?.play()
  }

  function replay() {
    const before = stops.filter((stop) => stop.at < second.current - 0.5).at(-1)?.at ?? 0
    setActive(null)
    setEnded(false)
    player.current?.seek(Math.max(before, second.current - 10))
    player.current?.play()
  }

  function openPart(value: string) {
    setPart(value)
    if (value !== "ask") return
    player.current?.pause()
    setAskAt(plays ? second.current : null)
  }

  const stops = lesson.questions.filter((q) => q.stop_at !== null).map((q) => ({ at: q.stop_at!, done: solved.has(q.id) }))
  const embedded = lesson.media_url ? frameUrl(lesson.media_url) : null
  const waiting = lesson.tasks.filter((task) => !task.status || task.status === "returned")
  const nextTask = waiting[0]

  const learn =
    finished && (ended || !plays) ? (
      <Done answers={[...solved.values()]} cards={lesson.cards} lessonId={lesson.id} nextId={next?.id} />
    ) : plays ? (
      <ol className="flex flex-wrap gap-2">
        {groupBy(lesson.questions, (q) => q.stop_at).map(([at, list]) => {
          const done = list.every((q) => solved.has(q.id))
          return (
            <li key={at ?? "end"}>
              <button
                type="button"
                disabled={!done || at === null}
                onClick={() => {
                  player.current?.seek(Math.max(0, at! - 5))
                  player.current?.play()
                }}
                className={cn(
                  "flex h-11 items-center gap-2 rounded-full border pr-4 pl-3 font-bold tabular-nums outline-none focus-visible:ring-3 focus-visible:ring-ring",
                  done ? "border-good/30 bg-good-soft text-good" : "text-muted-foreground"
                )}
              >
                <CircleHelpIcon className="size-5" />
                {at === null ? "End" : clock(at)}
                <span className="sr-only">
                  {count(list.length, "question")}
                  {done && ", done"}
                </span>
                <span className="flex gap-1">
                  {list.map((q) => (
                    <span key={q.id} className={cn("size-2 rounded-full", solved.has(q.id) ? "bg-good" : "bg-silver")} />
                  ))}
                </span>
              </button>
            </li>
          )
        })}
      </ol>
    ) : (
      <Button size="xl" className="h-14 w-full text-lg" onClick={() => (open.length > 0 ? ask(open[0]) : void save(true))}>
        {open.length > 0 ? `Answer ${count(open.length, "question")}` : "Mark as done"}
      </Button>
    )

  const parts = [
    {
      value: "learn",
      label: plays || embedded ? "Watch" : "Read",
      icon: <StepIcon leaf="understand" />,
      mark: finished && <CheckIcon className="size-4 stroke-4 text-good" />,
      content: learn,
    },
    lesson.cards > 0 && {
      value: "cards",
      label: "Cards",
      icon: <StepIcon leaf="remember" />,
      mark: <Tally>{lesson.cards}</Tally>,
      content: (
        <div className="flex flex-col items-center gap-4">
          <Scene name="cards" className="max-w-52" />
          <ButtonLink to={`/learn/cards/play?deck=lesson:${lesson.id}`} size="xl" className="h-14 w-full text-lg">
            Practice {count(lesson.cards, "card")}
          </ButtonLink>
        </div>
      ),
    },
    me.settings.tasks &&
      lesson.tasks.length > 0 && {
        value: "use",
        label: me.settings.leaves.apply,
        icon: <StepIcon leaf="apply" />,
        mark: waiting.length > 0 ? <Tally>{waiting.length}</Tally> : <CheckIcon className="size-4 stroke-4 text-good" />,
        content: (
          <div className="flex flex-col divide-y *:py-5 *:first:pt-0 *:last:pb-0">
            {lesson.tasks.map((task) => (
              <TaskCard key={task.id} task={task} isNext={task === nextTask} />
            ))}
          </div>
        ),
      },
    me.settings.voices && {
      value: "ask",
      label: "Ask",
      icon: <AskIcon />,
      mark: lesson.replies.length > 0 && <Tally>{lesson.replies.length}</Tally>,
      content: <AskPanel key={askAt} lessonId={lesson.id} second={askAt} replies={lesson.replies} />,
    },
  ].filter((item) => item !== false)

  const back = (
    <div className="flex items-center gap-1.5 max-md:h-13 max-md:px-1.5 max-md:scene md:gap-3 md:pb-4">
      <ButtonLink
        to={`/learn/courses/${lesson.course.id}`}
        variant="outline"
        size="icon-lg"
        className="size-11 shrink-0 rounded-full max-md:border-transparent max-md:bg-transparent max-md:text-paper"
        aria-label="Back to the course"
      >
        <ArrowLeftIcon className="size-5" />
      </ButtonLink>
      <h1 className="truncate pr-2 text-lg md:text-3xl md:text-wrap">{lesson.title}</h1>
      {lesson.status === "draft" && <span className="shrink-0 rounded-full bg-wait-soft px-3 py-1 text-sm font-bold text-wait">Draft</span>}
    </div>
  )

  return (
    <div className="mx-auto w-full max-w-7xl md:p-6 lg:p-8">
      <div className="grid items-start md:gap-6 lg:grid-cols-[minmax(0,1.7fr)_minmax(21rem,1fr)]">
        <div className="contents lg:block">
          <div className="order-1 min-w-0 max-md:sticky max-md:top-0 max-md:z-20">
            {back}
            {plays && (
              <Player
                ref={player}
                src={lesson.media_url}
                poster={lesson.poster_url}
                captions={lesson.captions_url}
                startAt={finished ? 0 : lesson.watched}
                stops={stops}
                onTime={onTime}
                onEnd={onEnd}
                cover={current && <PausedCover onReplay={replay}>{place(current)}</PausedCover>}
              />
            )}
            {embedded && (
              <div className="aspect-video overflow-hidden bg-black md:rounded-3xl">
                <iframe src={embedded} title={lesson.title} allow="fullscreen" allowFullScreen className="size-full" />
              </div>
            )}
          </div>
          <div className={cn("flex min-w-0 flex-col gap-5 px-4 py-6 empty:hidden md:px-0", plays || embedded ? "order-3" : "order-2")}>
            {lesson.body && <Prose text={lesson.body} />}
            {lesson.media_url.startsWith("https://") && (
              <a
                href={lesson.media_url}
                target="_blank"
                rel="noreferrer"
                className="flex w-fit items-center gap-1.5 text-sm font-bold text-primary underline-offset-4 hover:underline"
              >
                <ExternalLinkIcon className="size-4" /> Open the original
              </a>
            )}
          </div>
        </div>
        <div
          ref={panel}
          className={cn("min-w-0 scroll-mt-4 lg:sticky lg:top-8 lg:order-none", plays || embedded ? "order-2" : "order-3 max-md:border-t")}
        >
          {current ? (
            <QuestionPanel
              key={current.id}
              question={current}
              place={place(current)}
              total={lesson.questions.length}
              done={solved.size}
              onRight={(result) => setSolved(new Map(solved).set(current.id, result.tries === 1))}
              onContinue={onContinue}
            />
          ) : (
            <Parts value={part} onChange={openPart} parts={parts} />
          )}
        </div>
      </div>
    </div>
  )
}
