import { ButtonLink } from "@/components/button-link"
import { useSuspenseQuery } from "@tanstack/react-query"
import { cn } from "cn"
import { EyeIcon, FileSpreadsheetIcon, FilmIcon, PlusIcon } from "lucide-react"
import { useRef, useState, type RefObject } from "react"
import { Link, useParams, useSearchParams } from "react-router"

import { StatusBadge } from "@/admin/content"
import { ImportDialog } from "@/admin/import"
import { CardsTab, QuestionsTab, TasksTab } from "@/admin/lesson-parts"
import { LessonSettings } from "@/admin/lesson-settings"
import { useSave } from "@/admin/parts"
import { Prose } from "@/components/prose"
import { Nothing } from "@/components/states"
import { Button } from "@/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { editLessonQuery, type EditLesson } from "@/lib/api"
import { clock, groupBy, writeClock } from "@/lib/format"
import { useMe } from "@/lib/me"
import { frameUrl } from "@/lib/media"
import { Player, type PlayerHandle } from "@/member/player"

/** The video as a line: where it stops for questions, and where members left a note. */
function Timeline({
  lesson,
  now,
  onSeek,
  onOpen,
}: {
  lesson: EditLesson
  now: number
  onSeek: (second: number) => void
  onOpen: (id: string) => void
}) {
  const total = lesson.seconds || 1
  const at = (second: number) => `${Math.min(100, (second / total) * 100)}%`
  const stops = groupBy(lesson.questions, (q) => q.stop_at ?? total).sort(([a], [b]) => a - b)
  const notes = lesson.voices.filter((voice) => voice.second !== null)
  return (
    <div className="flex flex-col gap-1">
      <div className="relative mx-6 h-19">
        {/* A shortcut for the mouse. The slider in the player does the same for the keyboard. */}
        <div
          aria-hidden
          className="absolute inset-x-0 top-6.5 h-6 cursor-pointer"
          onClick={(event) => {
            const box = event.currentTarget.getBoundingClientRect()
            onSeek(((event.clientX - box.left) / box.width) * total)
          }}
        >
          <div className="mt-1.5 h-3 rounded-full bg-secondary" />
        </div>
        <span className="pointer-events-none absolute top-8 left-0 h-3 rounded-full bg-primary" style={{ width: at(now) }} />
        {stops.map(([second, list]) => (
          <button
            key={second}
            type="button"
            onClick={() => onOpen(list[0].id)}
            className="absolute top-0 flex h-11 -translate-x-1/2 flex-col items-center outline-none"
            style={{ left: at(second) }}
          >
            <span className="grid h-6 min-w-6 place-items-center rounded-full bg-scene-mid px-1.5 text-xs font-bold whitespace-nowrap text-white">
              <span className="sr-only">Question </span>
              {list.length === 1
                ? lesson.questions.indexOf(list[0]) + 1
                : `${lesson.questions.indexOf(list[0]) + 1} to ${lesson.questions.indexOf(list.at(-1)!) + 1}`}
              <span className="sr-only"> at {clock(second)}</span>
            </span>
            <span className="w-0.5 flex-1 bg-scene-mid" />
          </button>
        ))}
        {notes.map((voice) => (
          <button
            key={voice.id}
            type="button"
            title={voice.body || "This part is not clear"}
            onClick={() => onSeek(Math.max(0, voice.second! - 2))}
            aria-label={`Note at ${clock(voice.second!)}: ${voice.body || "not clear"}`}
            className="absolute top-13 size-4 -translate-x-1/2 rounded-full border-2 border-card bg-wait-line outline-none focus-visible:ring-3 focus-visible:ring-ring"
            style={{ left: at(voice.second!) }}
          />
        ))}
      </div>
      {notes.length > 0 && (
        <p className="px-6 text-xs text-muted-foreground">Amber dots are notes from members. Click one to hear what came before it.</p>
      )}
    </div>
  )
}

function Desk({
  lesson,
  player,
  onTime,
  onAsk,
  onOpen,
  onSettings,
}: {
  lesson: EditLesson
  player: RefObject<PlayerHandle | null>
  onTime: (second: number) => void
  onAsk: (second: number) => void
  onOpen: (id: string) => void
  onSettings: () => void
}) {
  const [now, setNow] = useState(0)
  const save = useSave({ quiet: true })
  const frame = lesson.media_url ? frameUrl(lesson.media_url) : null
  if (lesson.kind === "reading" || (!lesson.media_url && lesson.body)) {
    return (
      <div className="max-h-[70vh] overflow-y-auto rounded-2xl border bg-card p-6">
        {lesson.body ? <Prose text={lesson.body} /> : <p className="text-muted-foreground">Write the text under Settings.</p>}
      </div>
    )
  }
  if (!lesson.media_url) {
    return (
      <Nothing icon={FilmIcon} title="No video yet" action={<Button onClick={onSettings}>Add a video or slides</Button>}>
        Paste a YouTube link, or upload a short file.
      </Nothing>
    )
  }
  if (frame) {
    return (
      <div className="flex flex-col gap-2">
        <div className="aspect-video overflow-hidden rounded-2xl bg-black">
          <iframe src={frame} title={lesson.title} allowFullScreen className="size-full" />
        </div>
        <p className="text-sm text-muted-foreground">This site cannot be paused from here, so the questions come after it.</p>
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-3">
      <Player
        ref={player}
        src={lesson.media_url}
        poster={lesson.poster_url}
        captions={lesson.captions_url}
        startAt={0}
        stops={lesson.questions.filter((q) => q.stop_at !== null).map((q) => ({ at: q.stop_at!, done: true }))}
        onTime={(value) => {
          const second = Number.isFinite(value) ? Math.round(value * 10) / 10 : (lesson.seconds ?? 0)
          onTime(second)
          setNow(second)
        }}
        onEnd={() => {}}
        onLength={(seconds) => {
          if (Math.abs(seconds - (lesson.seconds ?? 0)) > 1)
            save.mutate({ path: `/items/lessons/${lesson.id}`, method: "PATCH", body: { seconds: Math.round(seconds * 10) / 10 } })
        }}
      />
      <Timeline lesson={lesson} now={now} onSeek={(second) => player.current?.seek(second)} onOpen={onOpen} />
      <Button
        variant="outline"
        size="xl"
        className="bg-card"
        onClick={() => {
          player.current?.pause()
          onAsk(now)
        }}
      >
        <PlusIcon data-icon="inline-start" /> Stop here and ask a question, {writeClock(now)}
      </Button>
    </div>
  )
}

export function LessonEditor() {
  const { id } = useParams()
  const { data: lesson } = useSuspenseQuery(editLessonQuery(id!))
  return <Editor key={lesson.id} lesson={lesson} />
}

function Editor({ lesson }: { lesson: EditLesson }) {
  const me = useMe()
  const [params, setParams] = useSearchParams()
  const player = useRef<PlayerHandle>(null)
  const time = useRef(0)
  const [importing, setImporting] = useState(false)
  const [asking, setAsking] = useState<number | null | undefined>()
  const tab = params.get("tab") ?? "questions"
  const open = params.get("open")
  const go = (next: string, item?: string | null) => setParams(item ? { tab: next, open: item } : { tab: next }, { replace: true })
  const publish = useSave({ done: lesson.status === "draft" ? "Published. Members can open it now." : "Back to draft" })
  const mine = me.person.role === "admin" || lesson.course.function_id === me.person.function_id
  const tabs = [
    { value: "questions", label: "Questions", n: lesson.questions.length },
    { value: "cards", label: "Cards", n: lesson.cards.length },
    { value: "tasks", label: "Field tasks", n: lesson.tasks.length },
    { value: "settings", label: "Settings" },
  ]
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="flex min-w-0 flex-col gap-1">
          <Link to={`/admin/content?course=${lesson.course.id}`} className="w-fit text-sm text-muted-foreground underline-offset-4 hover:underline">
            {lesson.course.title}, {lesson.topic}
          </Link>
          <h1 className="flex flex-wrap items-center gap-3 text-2xl md:text-3xl">
            {lesson.title} <StatusBadge status={lesson.status} />
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <ButtonLink to={`/learn/lessons/${lesson.id}`} variant="outline" size="lg">
            <EyeIcon data-icon="inline-start" /> See it as a member
          </ButtonLink>
          {mine && (
            <>
              <Button variant="outline" size="lg" onClick={() => setImporting(true)}>
                <FileSpreadsheetIcon data-icon="inline-start" /> Import from Excel
              </Button>
              <Button
                size="lg"
                variant={lesson.status === "draft" ? "default" : "outline"}
                disabled={publish.isPending}
                onClick={() =>
                  publish.mutate({
                    path: `/items/lessons/${lesson.id}`,
                    method: "PATCH",
                    body: { status: lesson.status === "draft" ? "published" : "draft" },
                  })
                }
              >
                {lesson.status === "draft" ? "Publish" : "Take offline"}
              </Button>
            </>
          )}
        </div>
      </div>
      {!mine && (
        <p className="rounded-xl bg-wait-soft p-3 text-wait">
          This course belongs to {lesson.course.function_id ? "another function" : "everyone"}. An admin can change it.
        </p>
      )}
      <div className={cn("grid items-start gap-6 *:min-w-0 xl:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]", !mine && "[&_form]:pointer-events-none")}>
        <div className="xl:sticky xl:top-20">
          <Desk
            lesson={lesson}
            player={player}
            onTime={(second) => {
              time.current = second
            }}
            onAsk={(second) => {
              setAsking(second)
              go("questions")
            }}
            onOpen={(question) => go("questions", question)}
            onSettings={() => go("settings")}
          />
        </div>
        <Tabs value={tab} onValueChange={(value) => go(value as string)} className="gap-4">
          <TabsList className="h-11! w-full max-w-xl max-sm:justify-start max-sm:overflow-x-auto">
            {tabs.map((item) => (
              <TabsTrigger key={item.value} value={item.value} className="px-3">
                {item.label} {item.n !== undefined && <span className="text-muted-foreground tabular-nums">{item.n}</span>}
              </TabsTrigger>
            ))}
          </TabsList>
          <TabsContent value="questions">
            <QuestionsTab
              lesson={lesson}
              open={open}
              onOpen={(item) => go("questions", item)}
              asking={asking}
              onAsk={setAsking}
              getTime={() => time.current}
            />
          </TabsContent>
          <TabsContent value="cards">
            <CardsTab lesson={lesson} open={open} onOpen={(item) => go("cards", item)} />
          </TabsContent>
          <TabsContent value="tasks">
            <TasksTab lesson={lesson} open={open} onOpen={(item) => go("tasks", item)} />
          </TabsContent>
          <TabsContent value="settings">
            <LessonSettings key={JSON.stringify([lesson.media_url, lesson.poster_url, lesson.captions_url])} lesson={lesson} player={player} />
          </TabsContent>
        </Tabs>
      </div>
      <ImportDialog lessonId={lesson.id} open={importing} onOpenChange={setImporting} />
    </>
  )
}
