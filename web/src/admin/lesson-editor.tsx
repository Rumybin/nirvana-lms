import { useSuspenseQuery } from "@tanstack/react-query"
import { cn } from "cn"
import { EyeIcon, EyeOffIcon, FileSpreadsheetIcon, FilmIcon, LockIcon, MoreHorizontalIcon, PlusIcon, SlidersHorizontalIcon } from "lucide-react"
import { useRef, useState, type RefObject } from "react"
import { useNavigate, useParams, useSearchParams } from "react-router"

import { DraftBadge } from "@/admin/courses"
import { ImportDialog } from "@/admin/import"
import { CardsTab, QuestionsTab, TasksTab } from "@/admin/lesson-parts"
import { LessonSettings } from "@/admin/lesson-settings"
import { useSave } from "@/admin/parts"
import { TopBar } from "@/admin/top-bar"
import { StepIcon } from "@/components/art"
import { ButtonLink } from "@/components/button-link"
import { Segments } from "@/components/chips"
import { Prose } from "@/components/prose"
import { Nothing } from "@/components/states"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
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
  )
}

function Desk({
  lesson,
  player,
  withStops,
  onTime,
  onAsk,
  onOpen,
  onSettings,
}: {
  lesson: EditLesson
  player: RefObject<PlayerHandle | null>
  withStops: boolean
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
      <div className="max-h-[70vh] overflow-y-auto rounded-3xl bg-card p-6 shadow-sm ring-1 ring-foreground/6">
        {lesson.body ? <Prose text={lesson.body} /> : <Button onClick={onSettings}>Write the text</Button>}
      </div>
    )
  }
  if (!lesson.media_url) {
    return <Nothing icon={FilmIcon} title="No video yet" action={<Button onClick={onSettings}>Add a video or slides</Button>} />
  }
  if (frame) {
    return (
      <div className="aspect-video overflow-hidden rounded-3xl bg-black">
        <iframe src={frame} title={lesson.title} allowFullScreen className="size-full" />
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
      {withStops && (
        <>
          <Timeline lesson={lesson} now={now} onSeek={(second) => player.current?.seek(second)} onOpen={onOpen} />
          <Button
            size="xl"
            className="h-14 text-lg"
            onClick={() => {
              player.current?.pause()
              onAsk(now)
            }}
          >
            <PlusIcon data-icon="inline-start" /> Stop here and ask, {writeClock(now)}
          </Button>
        </>
      )}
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
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const player = useRef<PlayerHandle>(null)
  const time = useRef(0)
  const [importing, setImporting] = useState(false)
  const [asking, setAsking] = useState<number | null | undefined>()
  const tab = params.get("tab") ?? "questions"
  const open = params.get("open")
  const go = (next: string, item?: string | null) => setParams(item ? { tab: next, open: item } : { tab: next }, { replace: true })
  const isDraft = lesson.status === "draft"
  const publish = useSave({ done: isDraft ? "Published. Members can open it now." : "Back to draft" })
  const flip = () => publish.mutate({ path: `/items/lessons/${lesson.id}`, method: "PATCH", body: { status: isDraft ? "published" : "draft" } })
  const mine = me.person.role === "admin" || lesson.course.function_id === me.person.function_id
  return (
    <>
      <TopBar title={lesson.title} back={`/admin/courses/${lesson.course.id}`}>
        {isDraft && <DraftBadge />}
        {mine && isDraft ? (
          <Button size="xl" className="h-11 rounded-full px-5" disabled={publish.isPending} onClick={flip}>
            Publish
          </Button>
        ) : (
          <ButtonLink to={`/learn/lessons/${lesson.id}`} variant="outline" size="xl" className="h-11 rounded-full bg-card">
            <EyeIcon data-icon="inline-start" /> Open it
          </ButtonLink>
        )}
        {mine && (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<Button variant="outline" size="icon-lg" className="size-11 rounded-full bg-card" aria-label="More for this lesson" />}
            >
              <MoreHorizontalIcon />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuGroup>
                <DropdownMenuItem onClick={() => setImporting(true)}>
                  <FileSpreadsheetIcon /> Import from Excel
                </DropdownMenuItem>
                {isDraft ? (
                  <DropdownMenuItem onClick={() => void navigate(`/learn/lessons/${lesson.id}`)}>
                    <EyeIcon /> Open it
                  </DropdownMenuItem>
                ) : (
                  <DropdownMenuItem onClick={flip}>
                    <EyeOffIcon /> Take offline
                  </DropdownMenuItem>
                )}
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </TopBar>
      {!mine && (
        <p className="flex items-center gap-2 rounded-2xl bg-wait-soft p-3.5 font-bold text-wait">
          <LockIcon className="size-5 shrink-0" /> Only an admin can change this one.
        </p>
      )}
      <div className={cn("grid items-start gap-6 *:min-w-0 xl:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]", !mine && "[&_form]:pointer-events-none")}>
        {/* Cards and tasks do not need the video, so a phone gives them the whole screen. */}
        <div className={cn("xl:sticky xl:top-6", (tab === "cards" || tab === "tasks") && "max-xl:hidden")}>
          <Desk
            lesson={lesson}
            player={player}
            withStops={tab === "questions"}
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
        <div className="flex flex-col gap-4">
          <Segments
            label="Part of the lesson"
            value={tab}
            onChange={(value) => go(value)}
            options={[
              { value: "questions", label: `Questions ${lesson.questions.length}`, icon: <StepIcon leaf="understand" /> },
              { value: "cards", label: `Cards ${lesson.cards.length}`, icon: <StepIcon leaf="remember" /> },
              { value: "tasks", label: `Tasks ${lesson.tasks.length}`, icon: <StepIcon leaf="apply" /> },
              { value: "settings", label: "Settings", icon: <SlidersHorizontalIcon /> },
            ]}
          />
          {tab === "questions" && (
            <QuestionsTab
              lesson={lesson}
              open={open}
              onOpen={(item) => go("questions", item)}
              asking={asking}
              onAsk={setAsking}
              getTime={() => time.current}
            />
          )}
          {tab === "cards" && <CardsTab lesson={lesson} open={open} onOpen={(item) => go("cards", item)} />}
          {tab === "tasks" && <TasksTab lesson={lesson} open={open} onOpen={(item) => go("tasks", item)} />}
          {tab === "settings" && (
            <LessonSettings key={JSON.stringify([lesson.media_url, lesson.poster_url, lesson.captions_url])} lesson={lesson} player={player} />
          )}
        </div>
      </div>
      <ImportDialog lessonId={lesson.id} open={importing} onOpenChange={setImporting} />
    </>
  )
}
