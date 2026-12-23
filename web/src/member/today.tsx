import { Tabs } from "@base-ui/react/tabs"
import { useSuspenseQuery } from "@tanstack/react-query"
import { cn } from "cn"
import { CheckIcon, MegaphoneIcon } from "lucide-react"
import { useState, type ReactNode } from "react"

import { CalendarIcon, CoursesIcon, Scene, StepIcon } from "@/components/art"
import { ButtonLink } from "@/components/button-link"
import { cardsQuery, learnQuery, type Learn, type LessonRow } from "@/lib/api"
import { count, inDays, length, longDay } from "@/lib/format"
import { useMe } from "@/lib/me"
import { LessonThumb } from "@/member/lesson-thumb"

type Stop = {
  key: string
  label: string
  icon: ReactNode
  count?: number
  done?: boolean
  title: string
  note?: string
  picture: ReactNode
  to: string
  button: string
}

function findNext(learn: Learn, functionId: string): LessonRow | undefined {
  const mine = learn.courses.filter((course) => !course.function_id || course.function_id === functionId)
  const lessons = mine.flatMap((course) => course.topics.flatMap((topic) => topic.lessons))
  return lessons.find((lesson) => lesson.started_at && !lesson.finished_at) ?? lessons.find((lesson) => !lesson.finished_at)
}

const verbs = { video: "Watch", slides: "Open", reading: "Read" }

/** Everything that waits today, in the order in which it helps most. */
function useStops(): Stop[] {
  const me = useMe()
  const { data: learn } = useSuspenseQuery(learnQuery)
  const { data: cards } = useSuspenseQuery(cardsQuery)
  const due = cards.filter((card) => card.due).length
  const next = findNext(learn, me.person.function_id)
  const tasks = me.settings.tasks ? learn.tasks.filter((task) => task.open) : []
  const task = tasks.find((item) => item.status === "returned") ?? tasks.find((item) => !item.status)
  const notice = learn.notices[0]
  const peak = learn.peaks[0]

  const stops: (Stop | false | undefined)[] = [
    due > 0
      ? {
          key: "cards",
          label: "Cards",
          icon: <StepIcon leaf="remember" />,
          count: due,
          title: `Practice ${count(due, "card")}`,
          note: `${Math.max(1, Math.round((due * 12) / 60))} min`,
          picture: <Scene name="cards" />,
          to: "/learn/cards/play?deck=due",
          button: "Start",
        }
      : {
          key: "cards",
          label: "Cards",
          icon: <StepIcon leaf="remember" />,
          done: true,
          title: "Cards done",
          picture: <Scene name="rest" />,
          to: "/learn/cards",
          button: "Pick a deck",
        },
    notice && {
      key: "lead",
      label: "Lead",
      icon: <MegaphoneIcon className="size-6" />,
      title: learn.skills.find((skill) => skill.id === notice.skill_id)?.name ?? "This week",
      note: `${notice.owner}: ${notice.action}`,
      picture: <Scene name="team" />,
      to: `/learn/cards/play?deck=skill:${notice.skill_id}`,
      button: "Open the cards",
    },
    next
      ? {
          key: "lesson",
          label: "Lesson",
          icon: <CoursesIcon />,
          title: next.title,
          note: length(next.seconds),
          picture: next.poster_url ? <LessonThumb lesson={next} className="rounded-3xl shadow-2xl" /> : <Scene name="watch" />,
          to: `/learn/lessons/${next.id}`,
          button: next.started_at ? "Continue" : verbs[next.kind],
        }
      : {
          key: "lesson",
          label: "Lesson",
          icon: <CoursesIcon />,
          done: true,
          title: "Every lesson done",
          picture: <Scene name="rest" />,
          to: "/learn/courses",
          button: "See the courses",
        },
    task
      ? {
          key: "use",
          label: me.settings.leaves.apply,
          icon: <StepIcon leaf="apply" />,
          title: task.title,
          note: task.status === "returned" ? `Your lead: ${task.reply}` : undefined,
          picture: <Scene name="field" />,
          to: `/learn/lessons/${task.lesson_id}#use`,
          button: task.status === "returned" ? "Fix it" : "Add your proof",
        }
      : tasks.length > 0 && {
          key: "use",
          label: me.settings.leaves.apply,
          icon: <StepIcon leaf="apply" />,
          done: true,
          title: "Proof sent",
          picture: <Scene name="proof" />,
          to: "/learn/skills",
          button: "See your skills",
        },
    peak && {
      key: "event",
      label: inDays(peak.days).replace("in ", ""),
      icon: <CalendarIcon />,
      title: peak.title,
      note: longDay(peak.starts_on),
      picture: <Scene name="team" />,
      to: `/learn/cards/play?deck=peak:${peak.id}`,
      button: "Practice for it",
    },
  ]
  return stops.filter((stop) => stop !== false && stop !== undefined)
}

function Hero({ stop }: { stop: Stop }) {
  return (
    <Tabs.Panel
      value={stop.key}
      className="mx-auto grid w-full max-w-5xl animate-in content-center items-center justify-items-center gap-5 px-5 pt-6 pb-16 text-center duration-300 ease-out outline-none fade-in slide-in-from-right-3 md:grid-cols-[1fr_1.1fr] md:gap-14 md:px-10 md:text-left"
    >
      <div className="w-full max-w-72 md:order-2 md:max-w-none">{stop.picture}</div>
      <div className="flex w-full flex-col items-center gap-3 md:items-start">
        <h1 className="text-4xl leading-[1.08] md:text-5xl lg:text-6xl">{stop.title}</h1>
        {stop.note && <p className="max-w-sm text-lg text-paper/80">{stop.note}</p>}
        <ButtonLink to={stop.to} variant="paper" size="xl" className="mt-3 h-14 w-full max-w-xs text-lg">
          {stop.button}
        </ButtonLink>
      </div>
    </Tabs.Panel>
  )
}

/** One thing to do, and a path of small pictures for the rest of the day. */
export function Today() {
  const stops = useStops()
  const [picked, setPicked] = useState<string | null>(null)
  const current = stops.find((stop) => stop.key === picked) ?? stops.find((stop) => !stop.done) ?? stops[0]
  return (
    <Tabs.Root value={current.key} onValueChange={(value) => setPicked(value as string)} className="flex flex-1 flex-col">
      <section className="flex flex-1 overflow-x-clip scene">
        {stops.map((stop) => (
          <Hero key={stop.key} stop={stop} />
        ))}
      </section>
      <Tabs.List aria-label="Today" className="relative z-10 mx-auto -mt-8 flex w-full max-w-2xl px-2 pb-5 md:-mt-9 md:pb-7">
        {stops.map((stop, i) => (
          <Tabs.Tab
            key={stop.key}
            value={stop.key}
            className="group relative flex min-w-0 flex-1 flex-col items-center gap-2 text-sm font-bold text-muted-foreground outline-none data-active:text-foreground"
          >
            {i > 0 && <span className="absolute top-8 right-1/2 h-1 w-full -translate-y-1/2 bg-silver md:top-9" />}
            <span
              className={cn(
                "relative z-1 grid size-16 place-items-center rounded-full border-4 border-background bg-card text-foreground shadow-md transition-[background-color,color,scale] duration-200 ease-out group-focus-visible:ring-4 group-focus-visible:ring-ring group-active:scale-96 md:size-18",
                stop.done && "text-good",
                stop === current && "bg-primary text-primary-foreground"
              )}
            >
              {stop.done ? <CheckIcon className="size-7 stroke-3" /> : stop.icon}
              {stop.count && (
                <span className="absolute -top-1 -right-1 grid h-6 min-w-6 place-items-center rounded-full bg-petal px-1.5 text-xs text-scene-from tabular-nums ring-2 ring-background">
                  {stop.count}
                </span>
              )}
            </span>
            <span className="max-w-full truncate px-0.5">{stop.label}</span>
          </Tabs.Tab>
        ))}
      </Tabs.List>
    </Tabs.Root>
  )
}
