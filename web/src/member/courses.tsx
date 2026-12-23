import { ButtonLink } from "@/components/button-link"
import { useSuspenseQuery } from "@tanstack/react-query"
import { cn } from "cn"
import { LayersIcon, SearchIcon, SearchXIcon } from "lucide-react"
import { useState } from "react"
import { Link, useParams } from "react-router"

import { Cover } from "@/components/cover"
import { Nothing } from "@/components/states"
import { Badge } from "@/components/ui/badge"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import { Progress } from "@/components/ui/progress"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { cardsQuery, learnQuery, type Course, type LessonRow } from "@/lib/api"
import { count, day, isoDay, length, percent } from "@/lib/format"
import { functionCode, useMe } from "@/lib/me"
import { LessonThumb } from "@/member/lesson-thumb"

const lessonsOf = (course: Course) => course.topics.flatMap((topic) => topic.lessons)

export function Chips({
  value,
  onChange,
  options,
  label,
}: {
  value: string
  onChange: (value: string) => void
  options: { value: string; label: string }[]
  label: string
}) {
  return (
    <div className="-mx-4 [scrollbar-width:none] overflow-x-auto px-4">
      <ToggleGroup aria-label={label} variant="outline" value={[value]} onValueChange={(next) => next[0] && onChange(next[0] as string)}>
        {options.map((option) => (
          <ToggleGroupItem
            key={option.value}
            value={option.value}
            className="h-10 rounded-full bg-card px-4 aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground"
          >
            {option.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  )
}

function LessonLink({ lesson, about }: { lesson: LessonRow; about?: string }) {
  return (
    <Link
      to={`/learn/lessons/${lesson.id}`}
      className="group grid grid-cols-[8.5rem_1fr] items-center gap-4 rounded-2xl border bg-card p-2.5 outline-none hover:border-ring focus-visible:ring-3 focus-visible:ring-ring sm:grid-cols-[12rem_1fr]"
    >
      <LessonThumb lesson={lesson} className="rounded-xl" />
      <span className="flex min-w-0 flex-col gap-1 py-1 pr-2">
        <span className="leading-snug font-bold group-hover:underline group-hover:underline-offset-4 sm:text-lg">{lesson.title}</span>
        <span className="line-clamp-2 text-sm text-muted-foreground max-sm:hidden">{lesson.summary}</span>
        <span className="text-sm text-muted-foreground">
          {[
            about ?? length(lesson.seconds),
            lesson.questions > 0 && count(lesson.questions, "question"),
            lesson.cards > 0 && count(lesson.cards, "card"),
          ]
            .filter(Boolean)
            .join(", ")}
        </span>
        {lesson.finished_at && lesson.questions > 0 && (
          <span className="text-sm font-bold text-good">
            {lesson.first_right} of {lesson.questions} right at once
          </span>
        )}
      </span>
    </Link>
  )
}

export function Courses() {
  const me = useMe()
  const { data: learn } = useSuspenseQuery(learnQuery)
  const [search, setSearch] = useState("")
  const [filter, setFilter] = useState("all")
  const words = search.trim().toLowerCase()
  const used = me.functions.filter((f) => learn.courses.some((course) => course.function_id === f.id))
  const inFilter = learn.courses.filter((course) => filter === "all" || (filter === "shared" ? !course.function_id : course.function_id === filter))
  const courses = inFilter.filter((course) => !words || `${course.title} ${course.summary}`.toLowerCase().includes(words))
  const lessons = words
    ? inFilter.flatMap((course) =>
        course.topics.flatMap((topic) =>
          topic.lessons
            .filter((lesson) => `${lesson.title} ${lesson.summary} ${topic.title}`.toLowerCase().includes(words))
            .map((lesson) => ({ lesson, about: course.title }))
        )
      )
    : []

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-7 md:px-6 md:py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-3xl md:text-4xl">Choose a course</h1>
        <InputGroup className="h-11 w-full bg-card md:w-80">
          <InputGroupAddon>
            <SearchIcon />
          </InputGroupAddon>
          <InputGroupInput
            type="search"
            placeholder="Search courses, topics and lessons"
            aria-label="Search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </InputGroup>
      </div>
      <Chips
        label="Function"
        value={filter}
        onChange={setFilter}
        options={[{ value: "all", label: "All" }, { value: "shared", label: "For everyone" }, ...used.map((f) => ({ value: f.id, label: f.code }))]}
      />
      {courses.length > 0 && (
        <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {courses.map((course) => {
            const all = lessonsOf(course)
            const done = all.filter((lesson) => lesson.finished_at).length
            return (
              <li key={course.id}>
                <Link
                  to={`/learn/courses/${course.id}`}
                  className="group flex h-full flex-col overflow-hidden rounded-2xl border bg-card outline-none hover:border-ring focus-visible:ring-3 focus-visible:ring-ring"
                >
                  <span className="overflow-hidden">
                    <Cover name={course.cover} className="aspect-video transition-transform duration-500 ease-out group-hover:scale-104" />
                  </span>
                  <span className="flex flex-1 flex-col gap-2 p-5">
                    <span className="flex flex-wrap gap-1.5">
                      <Badge variant="secondary">{functionCode(me, course.function_id)}</Badge>
                      {course.sample && <Badge variant="outline">Sample</Badge>}
                    </span>
                    <span className="font-heading text-xl font-extrabold tracking-tight">{course.title}</span>
                    <span className="text-sm text-muted-foreground">{course.summary}</span>
                    <span className="mt-auto flex flex-col gap-2 pt-3 text-sm">
                      <Progress value={percent(done, all.length)} aria-label={`${done} of ${all.length} lessons done`} />
                      <span className="text-muted-foreground">
                        {done} of {count(all.length, "lesson")} done
                      </span>
                    </span>
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
      {lessons.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-xl">Lessons</h2>
          <div className="grid gap-3 lg:grid-cols-2">
            {lessons.map(({ lesson, about }) => (
              <LessonLink key={lesson.id} lesson={lesson} about={about} />
            ))}
          </div>
        </section>
      )}
      {courses.length + lessons.length === 0 && (
        <Nothing icon={SearchXIcon} title="Nothing found">
          {words ? `No course or lesson matches “${search}”.` : "There is no course here yet."}
        </Nothing>
      )}
    </div>
  )
}

export function CoursePage() {
  const me = useMe()
  const { id } = useParams()
  const { data: learn } = useSuspenseQuery(learnQuery)
  const { data: cards } = useSuspenseQuery(cardsQuery)
  const [topic, setTopic] = useState("all")
  const course = learn.courses.find((item) => item.id === id)
  if (!course) {
    return (
      <div className="mx-auto max-w-lg p-6">
        <Nothing icon={SearchXIcon} title="This course is not open" action={<ButtonLink to="/learn/courses">See all courses</ButtonLink>}>
          It may be a draft, or it was removed.
        </Nothing>
      </div>
    )
  }
  const deck = cards.filter((card) => card.course_id === course.id)
  const checked = course.review_on && course.review_on >= isoDay()
  return (
    <>
      <header className="scene">
        <div className="mx-auto grid max-w-6xl items-center gap-6 px-4 py-7 md:grid-cols-[1.4fr_1fr] md:px-6 md:py-10">
          <div className="flex flex-col items-start gap-3">
            <Link to="/learn/courses" className="text-sm font-bold text-paper/75 underline-offset-4 hover:underline">
              All courses
            </Link>
            <h1 className="text-3xl md:text-5xl">{course.title}</h1>
            <p className="max-w-lg text-paper/85 md:text-lg">{course.summary}</p>
            <p className="text-sm text-paper/75">
              {functionCode(me, course.function_id) === "Everyone" ? "For everyone" : `For ${functionCode(me, course.function_id)}`}
              {course.owner && `. ${course.owner} keeps it up to date`}
              {checked && `, next check ${day(course.review_on!)}`}.
            </p>
            {deck.length > 0 && (
              <ButtonLink to={`/learn/cards/play?deck=course:${course.id}`} variant="paper" size="xl" className="mt-1">
                <LayersIcon data-icon="inline-start" /> Practice {count(deck.length, "card")}
              </ButtonLink>
            )}
          </div>
          <Cover name={course.cover} className="aspect-video rounded-2xl shadow-2xl max-md:hidden" />
        </div>
      </header>
      <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-7 md:px-6 md:py-9">
        {course.topics.length > 1 && (
          <Chips
            label="Topic"
            value={topic}
            onChange={setTopic}
            options={[{ value: "all", label: "All topics" }, ...course.topics.map((item) => ({ value: item.id, label: item.title }))]}
          />
        )}
        {course.topics
          .filter((item) => topic === "all" || item.id === topic)
          .map((item) => (
            <section key={item.id} className={cn("flex flex-col gap-3")}>
              <h2 className="text-xl md:text-2xl">{item.title}</h2>
              <div className="grid gap-3 lg:grid-cols-2">
                {item.lessons.map((lesson) => (
                  <LessonLink key={lesson.id} lesson={lesson} />
                ))}
              </div>
            </section>
          ))}
      </div>
    </>
  )
}
