import { ButtonLink } from "@/components/button-link"
import { useSuspenseQuery } from "@tanstack/react-query"
import { cn } from "cn"
import { ArrowLeftIcon, ExternalLinkIcon, LayersIcon, MessageCircleQuestionIcon } from "lucide-react"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Link, useLocation, useParams } from "react-router"

import { CloverMark } from "@/components/clover"
import { Prose } from "@/components/prose"
import { Button } from "@/components/ui/button"
import { toast } from "@/components/ui/toast"
import { api, learnQuery, lessonQuery, queryClient, type Lesson, type LessonQuestion } from "@/lib/api"
import { clock, count, groupBy, length } from "@/lib/format"
import { useMe } from "@/lib/me"
import { frameUrl } from "@/lib/media"
import { NoteDrawer } from "@/member/note"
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
  const [note, setNote] = useState(false)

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

  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView({ block: "start" })
  }, [hash])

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

  const right = [...solved.values()].filter(Boolean).length
  const stops = lesson.questions.filter((q) => q.stop_at !== null).map((q) => ({ at: q.stop_at!, done: solved.has(q.id) }))
  const embedded = lesson.media_url ? frameUrl(lesson.media_url) : null
  const facts = [
    length(lesson.seconds),
    lesson.questions.length > 0 && count(lesson.questions.length, "question"),
    lesson.cards > 0 && count(lesson.cards, "card"),
  ]

  return (
    <div className="mx-auto max-w-6xl md:px-6 md:pt-6 md:pb-12">
      <div className="grid items-start md:gap-6 lg:grid-cols-[minmax(0,1.65fr)_minmax(20rem,1fr)]">
        <div className="contents lg:block">
          <div className="order-1 max-md:sticky max-md:top-0 max-md:z-20">
            <div className="flex h-12 items-center gap-1 px-1.5 scene md:hidden">
              <ButtonLink
                to={`/learn/courses/${lesson.course.id}`}
                variant="glass"
                size="icon-lg"
                className="size-11 bg-transparent"
                aria-label="Back to the course"
              >
                <ArrowLeftIcon />
              </ButtonLink>
              <span className="truncate text-sm font-bold">{lesson.course.title}</span>
            </div>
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
              <div className="aspect-video overflow-hidden bg-black md:rounded-2xl">
                <iframe src={embedded} title={lesson.title} allow="fullscreen" allowFullScreen className="size-full" />
              </div>
            )}
          </div>

          <div className={cn("flex flex-col gap-5 px-4 py-6 md:px-0", plays ? "order-3" : "order-2")}>
            <div className="flex flex-col gap-2">
              <Link
                to={`/learn/courses/${lesson.course.id}`}
                className="w-fit text-sm text-muted-foreground underline-offset-4 hover:underline max-md:hidden"
              >
                {lesson.course.title}, {lesson.topic}
              </Link>
              <h1 className="text-2xl md:text-3xl">{lesson.title}</h1>
              {lesson.summary && <p className="max-w-prose text-muted-foreground md:text-lg">{lesson.summary}</p>}
              {lesson.status === "draft" && <p className="font-bold text-wait">Draft. Only admins and leads can open it.</p>}
            </div>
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
            {me.settings.voices && (
              <Button variant="outline" size="lg" className="h-11 w-fit px-4" onClick={() => setNote(true)}>
                <MessageCircleQuestionIcon data-icon="inline-start" /> This part is not clear
              </Button>
            )}
            {lesson.replies.length > 0 && (
              <section className="flex flex-col gap-3">
                <h2 className="text-xl">Answered notes</h2>
                {lesson.replies.map((reply) => (
                  <div key={reply.id} className="rounded-2xl border bg-card p-4">
                    {reply.body && <p className="font-bold">{reply.body}</p>}
                    <p className="text-muted-foreground">{reply.reply}</p>
                  </div>
                ))}
              </section>
            )}
            {me.settings.tasks && lesson.tasks.length > 0 && (
              <section id="tasks" className="flex scroll-mt-20 flex-col gap-3">
                <h2 className="text-xl">Use it</h2>
                <p className="text-muted-foreground">Try one of these this week. Your team lead confirms it.</p>
                {lesson.tasks.map((task) => (
                  <TaskCard key={task.id} task={task} />
                ))}
              </section>
            )}
          </div>
        </div>

        <div
          ref={panel}
          className={cn("flex scroll-mt-4 flex-col gap-4 lg:sticky lg:top-20 lg:order-none", plays ? "order-2" : "order-3 max-md:border-t")}
        >
          {current ? (
            <QuestionPanel
              key={current.id}
              question={current}
              place={place(current)}
              onRight={(result) => setSolved(new Map(solved).set(current.id, result.tries === 1))}
              onContinue={onContinue}
            />
          ) : finished && (ended || !plays) ? (
            <section className="flex flex-col items-start gap-4 px-4 py-6 scene md:rounded-2xl md:p-6">
              <CloverMark className="size-12 animate-in text-petal duration-700 ease-out zoom-in-50 spin-in-90" />
              <h2 className="text-2xl">Lesson done</h2>
              {lesson.questions.length > 0 && (
                <p className="text-lg text-paper/85">
                  {right} of {lesson.questions.length} right at once.
                </p>
              )}
              {lesson.cards > 0 && (
                <ButtonLink to={`/learn/cards/play?deck=lesson:${lesson.id}`} variant="paper" size="xl" className="w-full">
                  <LayersIcon data-icon="inline-start" /> Practice its {count(lesson.cards, "card")}
                </ButtonLink>
              )}
              {next && (
                <ButtonLink to={`/learn/lessons/${next.id}`} variant="glass" size="xl" className="h-auto min-h-12 w-full py-2 whitespace-normal">
                  Next: {next.title}
                </ButtonLink>
              )}
            </section>
          ) : (
            <section className="flex flex-col gap-3 bg-card px-4 py-5 max-md:border-b md:rounded-2xl md:border md:p-6">
              <h2 className="text-lg">In this lesson</h2>
              <p className="text-muted-foreground">{facts.filter(Boolean).join(", ")}</p>
              {plays && lesson.questions.length > 0 && (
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
                            "flex h-11 items-center gap-2.5 rounded-lg border px-3 text-sm font-bold tabular-nums outline-none focus-visible:ring-3 focus-visible:ring-ring",
                            done ? "border-good/30 bg-good-soft text-good" : "text-muted-foreground"
                          )}
                        >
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
              )}
              {plays && stops.length > 0 && <p className="text-sm text-muted-foreground">The video stops at each mark. A dot is one question.</p>}
              {!plays && (
                <Button size="xl" onClick={() => (open.length > 0 ? ask(open[0]) : void save(true))}>
                  {open.length > 0 ? `Answer ${count(open.length, "question")}` : "Mark as done"}
                </Button>
              )}
            </section>
          )}
        </div>
      </div>
      <NoteDrawer open={note} onOpenChange={setNote} lessonId={lesson.id} getSecond={() => (plays ? second.current : null)} />
    </div>
  )
}
