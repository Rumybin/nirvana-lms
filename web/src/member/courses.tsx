import { useSuspenseQuery } from "@tanstack/react-query"
import { cn } from "cn"
import { ArrowLeftIcon, CheckIcon, FileTextIcon, PlayIcon, PresentationIcon, SearchIcon, SearchXIcon, XIcon } from "lucide-react"
import { useState } from "react"
import { Link, useParams } from "react-router"

import { CardsIcon } from "@/components/art"
import { ButtonLink } from "@/components/button-link"
import { Cover } from "@/components/cover"
import { Chips } from "@/components/chips"
import { FunctionIcon } from "@/components/function-mark"
import { Nothing } from "@/components/states"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import { cardsQuery, learnQuery, type Course, type LessonRow } from "@/lib/api"
import { length, percent } from "@/lib/format"
import { useMe } from "@/lib/me"

const lessonsOf = (course: Course) => course.topics.flatMap((topic) => topic.lessons)
const icons = { video: PlayIcon, slides: PresentationIcon, reading: FileTextIcon }

function CourseTile({ course }: { course: Course }) {
  const all = lessonsOf(course)
  const done = all.filter((lesson) => lesson.finished_at).length
  const isDone = all.length > 0 && done === all.length
  return (
    <Link
      to={`/learn/courses/${course.id}`}
      className="group flex h-full flex-col gap-2.5 rounded-2xl outline-none focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-offset-4"
    >
      <span className="relative block overflow-hidden rounded-2xl shadow-sm">
        <Cover name={course.cover} className="aspect-4/3 transition-transform duration-500 ease-out group-hover:scale-104 sm:aspect-video" />
        {course.sample && <Badge className="absolute top-2 left-2 bg-paper/90 text-scene-mid">Sample</Badge>}
        {isDone && (
          <span className="absolute top-2 right-2 grid size-8 place-items-center rounded-full bg-good text-white">
            <CheckIcon className="size-5 stroke-3" />
          </span>
        )}
        <span
          className="absolute inset-x-0 bottom-0 h-2 bg-black/35"
          role="progressbar"
          aria-label={`${done} of ${all.length} lessons done`}
          aria-valuenow={percent(done, all.length)}
        >
          <span className="block h-full bg-paper" style={{ width: `${percent(done, all.length)}%` }} />
        </span>
      </span>
      <span className="px-0.5 text-lg leading-tight font-bold text-balance group-hover:underline group-hover:underline-offset-4">{course.title}</span>
    </Link>
  )
}

export function Courses() {
  const me = useMe()
  const { data: learn } = useSuspenseQuery(learnQuery)
  const [search, setSearch] = useState<string | null>(null)
  const [filter, setFilter] = useState("all")
  const words = (search ?? "").trim().toLowerCase()
  const used = me.functions.filter((f) => learn.courses.some((course) => course.function_id === f.id))
  const courses = learn.courses.filter(
    (course) =>
      (filter === "all" || (filter === "shared" ? !course.function_id : course.function_id === filter)) &&
      (!words || `${course.title} ${course.summary}`.toLowerCase().includes(words))
  )
  const lessons = words ? learn.courses.flatMap(lessonsOf).filter((lesson) => `${lesson.title} ${lesson.summary}`.toLowerCase().includes(words)) : []

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-4 py-6 md:px-8 md:py-9">
      <div className="flex h-12 items-center gap-3">
        <h1 className={cn("text-3xl md:text-4xl", search !== null && "max-md:sr-only")}>Courses</h1>
        {search === null ? (
          <Button variant="outline" size="icon-lg" className="ml-auto size-12 rounded-full bg-card" aria-label="Search" onClick={() => setSearch("")}>
            <SearchIcon className="size-5" />
          </Button>
        ) : (
          <InputGroup className="ml-auto h-12 bg-card md:w-80">
            <InputGroupAddon>
              <SearchIcon />
            </InputGroupAddon>
            <InputGroupInput type="search" autoFocus aria-label="Search" value={search} onChange={(event) => setSearch(event.target.value)} />
            <InputGroupAddon align="inline-end">
              <Button variant="ghost" size="icon-lg" aria-label="Close the search" onClick={() => setSearch(null)}>
                <XIcon />
              </Button>
            </InputGroupAddon>
          </InputGroup>
        )}
      </div>
      <Chips
        label="Function"
        value={filter}
        onChange={setFilter}
        options={[
          { value: "all", label: "All" },
          { value: "shared", label: "Everyone", icon: <FunctionIcon code="Everyone" /> },
          ...used.map((f) => ({ value: f.id, label: f.code, icon: <FunctionIcon code={f.code} /> })),
        ]}
      />
      <ul className="grid grid-cols-2 gap-x-4 gap-y-6 lg:grid-cols-3 xl:gap-x-6">
        {courses.map((course) => (
          <li key={course.id}>
            <CourseTile course={course} />
          </li>
        ))}
      </ul>
      {lessons.length > 0 && (
        <ul className="grid gap-2 md:grid-cols-2">
          {lessons.map((lesson) => {
            const Icon = icons[lesson.kind]
            return (
              <li key={lesson.id}>
                <Link
                  to={`/learn/lessons/${lesson.id}`}
                  className="flex min-h-14 items-center gap-3 rounded-2xl border bg-card p-3 font-bold outline-none hover:border-ring focus-visible:ring-3 focus-visible:ring-ring"
                >
                  <span className="grid size-10 shrink-0 place-items-center rounded-full bg-accent text-primary">
                    <Icon className="size-5" />
                  </span>
                  {lesson.title}
                </Link>
              </li>
            )
          })}
        </ul>
      )}
      {courses.length + lessons.length === 0 && <Nothing icon={SearchXIcon} title="Nothing found" />}
    </div>
  )
}

/** One stop on the path. The stops swing from side to side, and the next one stands out. */
function LessonStop({ lesson, index, isNext, isLast }: { lesson: LessonRow; index: number; isNext: boolean; isLast: boolean }) {
  const Icon = icons[lesson.kind]
  const isRight = index % 2 === 1
  return (
    <li className="relative">
      {!isLast && (
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden className="absolute inset-x-11 top-11 h-full w-[calc(100%-5.5rem)]">
          <path
            d={isRight ? "M100 0C100 62 0 38 0 100" : "M0 0C0 62 100 38 100 100"}
            fill="none"
            strokeWidth="6"
            strokeLinecap="round"
            strokeDasharray="1 14"
            vectorEffect="non-scaling-stroke"
            className={lesson.finished_at ? "stroke-primary" : "stroke-context/70"}
          />
        </svg>
      )}
      <Link
        to={`/learn/lessons/${lesson.id}`}
        className={cn(
          "group relative flex min-h-34 w-full items-start gap-4 rounded-3xl outline-none focus-visible:ring-3 focus-visible:ring-ring",
          isRight && "flex-row-reverse text-right"
        )}
      >
        <span
          className={cn(
            "relative grid size-22 shrink-0 place-items-center rounded-full border-4 border-background shadow-md transition-[scale] duration-200 ease-out group-hover:scale-104 group-active:scale-96",
            lesson.finished_at ? "bg-primary text-paper" : isNext ? "bg-petal text-scene-from ring-4 ring-primary" : "bg-card text-muted-foreground"
          )}
        >
          {lesson.finished_at ? (
            <CheckIcon className="size-10 stroke-3" />
          ) : (
            <Icon className={cn("size-9", lesson.kind === "video" && "translate-x-0.5 fill-current")} />
          )}
          {lesson.finished_at && lesson.questions > 0 && (
            <span className="absolute -bottom-1.5 rounded-full bg-good px-2 py-0.5 text-xs font-bold text-white tabular-nums ring-2 ring-background">
              {lesson.first_right}/{lesson.questions}
            </span>
          )}
        </span>
        <span className="flex min-w-0 flex-col gap-0.5 pt-4">
          <span className="text-lg leading-snug font-bold text-balance group-hover:underline group-hover:underline-offset-4">{lesson.title}</span>
          <span className="text-sm text-muted-foreground">{length(lesson.seconds)}</span>
        </span>
      </Link>
    </li>
  )
}

export function CoursePage() {
  const { id } = useParams()
  const { data: learn } = useSuspenseQuery(learnQuery)
  const { data: cards } = useSuspenseQuery(cardsQuery)
  const course = learn.courses.find((item) => item.id === id)
  if (!course) {
    return (
      <div className="mx-auto max-w-lg p-6">
        <Nothing icon={SearchXIcon} title="This course is not open" action={<ButtonLink to="/learn/courses">See all courses</ButtonLink>} />
      </div>
    )
  }
  const deck = cards.filter((card) => card.course_id === course.id).length
  const lessons = lessonsOf(course)
  const next = lessons.find((lesson) => !lesson.finished_at)
  return (
    <div className="flex flex-1 flex-col lg:flex-row">
      <header className="scene lg:sticky lg:top-4 lg:m-4 lg:mr-0 lg:h-[calc(100dvh-2rem)] lg:w-88 lg:shrink-0 lg:rounded-3xl xl:w-104">
        <div className="flex h-full items-center gap-4 px-4 py-5 md:px-8 lg:flex-col lg:items-start lg:justify-center lg:gap-7">
          <ButtonLink
            to="/learn/courses"
            variant="glass"
            size="icon-lg"
            className="size-11 shrink-0 rounded-full lg:absolute lg:top-6 lg:left-6"
            aria-label="All courses"
          >
            <ArrowLeftIcon className="size-5" />
          </ButtonLink>
          <Cover name={course.cover} className="aspect-video rounded-2xl shadow-2xl max-lg:hidden" />
          <div className="flex min-w-0 flex-1 flex-col items-start gap-1.5 lg:flex-none lg:gap-3">
            <h1 className="text-2xl leading-tight md:text-3xl lg:text-4xl">{course.title}</h1>
            {course.sample && <Badge className="bg-paper/90 text-scene-mid">Sample</Badge>}
          </div>
          {deck > 0 && (
            <ButtonLink
              to={`/learn/cards/play?deck=course:${course.id}`}
              variant="paper"
              size="xl"
              className="shrink-0 px-4"
              aria-label={`Practice ${deck} cards`}
            >
              <CardsIcon /> {deck}
            </ButtonLink>
          )}
        </div>
      </header>
      <div className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-8 px-4 py-7 md:px-8 lg:justify-center lg:py-12">
        {course.topics
          .filter((topic) => topic.lessons.length > 0)
          .map((topic) => (
            <section key={topic.id} className="flex flex-col gap-4">
              <h2 className="flex items-center gap-3 text-xl after:h-0.5 after:flex-1 after:rounded-full after:bg-border">{topic.title}</h2>
              <ol className="flex flex-col">
                {topic.lessons.map((lesson, i) => (
                  <LessonStop key={lesson.id} lesson={lesson} index={i} isNext={lesson === next} isLast={i === topic.lessons.length - 1} />
                ))}
              </ol>
            </section>
          ))}
      </div>
    </div>
  )
}
