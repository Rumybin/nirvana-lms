import { useSuspenseQuery } from "@tanstack/react-query"
import { cn } from "cn"
import { CopyIcon, EyeOffIcon, FileClockIcon, MoreHorizontalIcon, PencilIcon, PlusIcon, SearchXIcon } from "lucide-react"
import { useState, type ReactNode } from "react"
import { Link, useNavigate, useParams } from "react-router"

import { FunctionSelect, RemoveButton, RemoveDialog, useDraft } from "@/admin/form"
import { useSave } from "@/admin/parts"
import { SortableList } from "@/admin/sortable"
import { TopBar } from "@/admin/top-bar"
import { CardsIcon, StepIcon } from "@/components/art"
import { ButtonLink } from "@/components/button-link"
import { Cover, coverNames } from "@/components/cover"
import { FunctionMark } from "@/components/function-mark"
import { Nothing } from "@/components/states"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Field, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { contentQuery, type ContentCourse, type ContentLesson } from "@/lib/api"
import { count, isoDay, percent } from "@/lib/format"
import { useMe } from "@/lib/me"
import { LessonThumb } from "@/member/lesson-thumb"

export function DraftBadge() {
  return (
    <Badge className="bg-wait-soft text-wait">
      <EyeOffIcon data-icon="inline-start" /> Draft
    </Badge>
  )
}

function CourseForm({ course, onDone }: { course: ContentCourse | null; onDone: (id?: string) => void }) {
  const me = useMe()
  const { draft, set } = useDraft({
    title: course?.title ?? "",
    summary: course?.summary ?? "",
    cover: course?.cover ?? coverNames[0],
    function_id: course ? course.function_id : me.person.role === "admin" ? null : me.person.function_id,
    owner: course?.owner ?? "",
    review_on: course ? course.review_on : isoDay(90),
    status: course?.status ?? "draft",
  })
  const save = useSave<{ id: string }>({ done: course ? "Saved" : "Course added", onDone: (row) => onDone(row?.id) })
  return (
    <form
      className="contents"
      onSubmit={(event) => {
        event.preventDefault()
        save.mutate(course ? { path: `/items/courses/${course.id}`, method: "PATCH", body: draft } : { path: "/items/courses", body: draft })
      }}
    >
      <DialogHeader>
        <DialogTitle>{course ? "Edit this course" : "Add a course"}</DialogTitle>
        <DialogDescription className="sr-only">Members see it when it is published and has a published lesson.</DialogDescription>
      </DialogHeader>
      <FieldGroup>
        <FieldSet>
          <FieldLegend className="sr-only">Cover</FieldLegend>
          <div className="grid grid-cols-4 gap-2">
            {coverNames.map((name) => (
              <label
                key={name}
                className={cn(
                  "cursor-pointer overflow-hidden rounded-xl border-3 border-transparent has-focus-visible:border-ring",
                  draft.cover === name && "border-primary"
                )}
              >
                <input
                  type="radio"
                  name="cover"
                  className="sr-only"
                  checked={draft.cover === name}
                  onChange={() => set({ cover: name })}
                  aria-label={name}
                />
                <Cover name={name} className="aspect-video w-full" />
              </label>
            ))}
          </div>
        </FieldSet>
        <Field>
          <FieldLabel htmlFor="course-title">Title</FieldLabel>
          <Input id="course-title" required maxLength={80} value={draft.title} onChange={(event) => set({ title: event.target.value })} />
        </Field>
        <Field>
          <FieldLabel htmlFor="course-summary">What people can do after it</FieldLabel>
          <Textarea id="course-summary" rows={2} maxLength={300} value={draft.summary} onChange={(event) => set({ summary: event.target.value })} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <FunctionSelect id="course-function" value={draft.function_id} onChange={(id) => set({ function_id: id })} />
          <Field>
            <FieldLabel htmlFor="course-owner">Kept by</FieldLabel>
            <Input id="course-owner" maxLength={60} placeholder="TIM" value={draft.owner} onChange={(event) => set({ owner: event.target.value })} />
          </Field>
          <Field>
            <FieldLabel htmlFor="course-review">Check again</FieldLabel>
            <Input
              id="course-review"
              type="date"
              value={draft.review_on ?? ""}
              onChange={(event) => set({ review_on: event.target.value || null })}
            />
          </Field>
        </div>
        <Field orientation="horizontal">
          <Switch id="course-status" checked={draft.status === "published"} onCheckedChange={(on) => set({ status: on ? "published" : "draft" })} />
          <FieldLabel htmlFor="course-status">Members can see it</FieldLabel>
        </Field>
      </FieldGroup>
      <DialogFooter>
        <Button size="xl" type="submit" disabled={save.isPending || !draft.title.trim()}>
          Save
        </Button>
      </DialogFooter>
    </form>
  )
}

function CourseDialog({ course, open, onClose }: { course: ContentCourse | null; open: boolean; onClose: (id?: string) => void }) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-2xl">{open && <CourseForm course={course} onDone={onClose} />}</DialogContent>
    </Dialog>
  )
}

/** All courses as covers. The empty one makes a new course. */
export function Courses() {
  const { data } = useSuspenseQuery(contentQuery)
  const navigate = useNavigate()
  const [adding, setAdding] = useState(false)
  return (
    <>
      <TopBar title="Courses" />
      <ul className="grid grid-cols-2 gap-x-4 gap-y-6 lg:grid-cols-3 xl:gap-x-6 2xl:grid-cols-4">
        {data.courses.map((course) => (
          <li key={course.id}>
            <Link
              to={`/admin/courses/${course.id}`}
              className="group flex h-full flex-col gap-2.5 rounded-2xl outline-none focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-offset-4"
            >
              <span className="relative block overflow-hidden rounded-2xl shadow-sm">
                <Cover
                  name={course.cover}
                  className={cn(
                    "aspect-4/3 transition-transform duration-500 ease-out group-hover:scale-104 sm:aspect-video",
                    course.status === "draft" && "opacity-60 saturate-50"
                  )}
                />
                <span className="absolute top-2 left-2 flex flex-wrap gap-1">
                  {course.status === "draft" && <DraftBadge />}
                  {course.sample && <Badge className="bg-paper/90 text-scene-mid">Sample</Badge>}
                </span>
                {course.overdue && (
                  <span
                    title="Time to check it again"
                    className="absolute top-2 right-2 grid size-9 place-items-center rounded-full bg-wait-soft text-wait"
                  >
                    <FileClockIcon className="size-5" />
                    <span className="sr-only">Time to check it again</span>
                  </span>
                )}
              </span>
              <span className="px-0.5 text-lg leading-tight font-bold text-balance group-hover:underline group-hover:underline-offset-4">
                {course.title}
              </span>
              <FunctionMark id={course.function_id} className="-mt-1 px-0.5 text-muted-foreground" />
            </Link>
          </li>
        ))}
        <li>
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="flex aspect-4/3 w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-input font-bold text-primary outline-none hover:border-primary hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring sm:aspect-video"
          >
            <PlusIcon className="size-8" /> Add a course
          </button>
        </li>
      </ul>
      <CourseDialog
        course={null}
        open={adding}
        onClose={(id) => {
          setAdding(false)
          if (id) void navigate(`/admin/courses/${id}`)
        }}
      />
    </>
  )
}

function LessonRow({ lesson, handle }: { lesson: ContentLesson; handle: ReactNode }) {
  const right = percent(lesson.right, lesson.answers)
  const parts = [
    { leaf: "understand", n: lesson.questions, name: count(lesson.questions, "question") },
    { leaf: "remember", n: lesson.cards, name: count(lesson.cards, "card") },
    { leaf: "apply", n: lesson.tasks, name: count(lesson.tasks, "field task") },
  ] as const
  return (
    <div className="flex items-center gap-2 rounded-2xl bg-card p-2 pr-3 shadow-sm ring-1 ring-foreground/6">
      {handle}
      <Link
        to={`/admin/lessons/${lesson.id}`}
        className="group flex min-w-0 flex-1 items-center gap-3 rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring"
      >
        <LessonThumb lesson={{ ...lesson, seconds: null }} className="w-28 shrink-0 rounded-xl max-sm:hidden [&_span_span]:size-8 [&_svg]:size-4" />
        <span className="flex min-w-0 flex-1 flex-col gap-1.5">
          <span className="leading-tight font-bold underline-offset-4 group-hover:underline">{lesson.title}</span>
          <span className="flex items-center gap-3.5 text-sm font-bold text-muted-foreground tabular-nums">
            {parts.map(({ leaf, n, name }) => (
              <span key={leaf} title={name} className={cn("flex items-center gap-1", n === 0 && "opacity-45")}>
                {leaf === "remember" ? <CardsIcon className="size-4" /> : <StepIcon leaf={leaf} className="size-4" />}
                <span aria-hidden>{n}</span>
                <span className="sr-only">{name}</span>
              </span>
            ))}
          </span>
        </span>
      </Link>
      {lesson.status === "draft" ? (
        <DraftBadge />
      ) : (
        lesson.answers > 0 && (
          <span
            title={`${lesson.right} of ${lesson.answers} first answers were right`}
            className={cn(
              "grid size-11 shrink-0 place-items-center rounded-full font-heading text-sm font-extrabold tabular-nums max-sm:hidden",
              right < 60 ? "bg-wait-soft text-wait" : "bg-good-soft text-good"
            )}
          >
            {right}%
          </span>
        )
      )}
    </div>
  )
}

function TopicBlock({ topic, handle, mine }: { topic: ContentCourse["topics"][number]; handle: ReactNode; mine: boolean }) {
  const navigate = useNavigate()
  const [name, setName] = useState<string | null>(null)
  const rename = useSave({ onDone: () => setName(null) })
  const add = useSave<{ id: string }>({ done: "Draft added", onDone: (row) => void navigate(`/admin/lessons/${row.id}?tab=settings`) })
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center gap-1">
        {handle}
        {name === null ? (
          <>
            <h2 className="min-w-0 flex-1 truncate text-lg">{topic.title}</h2>
            {mine && (
              <>
                <Button variant="ghost" size="icon-lg" aria-label={`Rename ${topic.title}`} onClick={() => setName(topic.title)}>
                  <PencilIcon />
                </Button>
                <RemoveButton path={`/items/topics/${topic.id}`} name={topic.title}>
                  Its {count(topic.lessons.length, "lesson")} are removed with it. You can undo this.
                </RemoveButton>
              </>
            )}
          </>
        ) : (
          <form
            className="flex flex-1 gap-2"
            onSubmit={(event) => {
              event.preventDefault()
              rename.mutate({ path: `/items/topics/${topic.id}`, method: "PATCH", body: { title: name } })
            }}
          >
            <Input
              autoFocus
              required
              maxLength={80}
              aria-label="Topic name"
              className="h-11 bg-card"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
            <Button type="submit" size="xl" className="h-11" disabled={rename.isPending}>
              Save
            </Button>
          </form>
        )}
      </div>
      <SortableList kind="lessons" items={topic.lessons}>
        {(lesson, grip) => <LessonRow lesson={lesson} handle={grip} />}
      </SortableList>
      {mine && (
        <button
          type="button"
          disabled={add.isPending}
          onClick={() => add.mutate({ path: "/items/lessons", body: { title: "New lesson", topic_id: topic.id, kind: "video", status: "draft" } })}
          className="flex h-13 items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-input font-bold text-primary outline-none hover:border-primary hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring"
        >
          <PlusIcon className="size-5" /> Add a lesson
        </button>
      )}
    </section>
  )
}

export function CourseEditor() {
  const { id } = useParams()
  const me = useMe()
  const navigate = useNavigate()
  const { data } = useSuspenseQuery(contentQuery)
  const [editing, setEditing] = useState(false)
  const [removing, setRemoving] = useState(false)
  const copy = useSave<{ id: string }>({ done: "Copied as a draft", onDone: (row) => void navigate(`/admin/courses/${row.id}`) })
  const checked = useSave({ done: "Checked for the next 90 days" })
  const addTopic = useSave({ done: "Topic added" })
  const course = data.courses.find((item) => item.id === id)
  if (!course) {
    return (
      <>
        <TopBar title="Courses" back="/admin/courses" />
        <Nothing icon={SearchXIcon} title="This course is gone" action={<ButtonLink to="/admin/courses">See all courses</ButtonLink>} />
      </>
    )
  }
  const isAdmin = me.person.role === "admin"
  const mine = isAdmin || course.function_id === me.person.function_id
  return (
    <>
      <TopBar title={course.title} back="/admin/courses">
        {mine && (
          <>
            <Button variant="outline" size="xl" className="h-11 rounded-full bg-card" onClick={() => setEditing(true)}>
              <PencilIcon data-icon="inline-start" /> Edit
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger
                render={<Button variant="outline" size="icon-lg" className="size-11 rounded-full bg-card" aria-label="More for this course" />}
              >
                <MoreHorizontalIcon />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44">
                <DropdownMenuGroup>
                  {isAdmin && (
                    <DropdownMenuItem onClick={() => copy.mutate({ path: `/courses/${course.id}/copy` })}>
                      <CopyIcon /> Make a copy
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem variant="destructive" onClick={() => setRemoving(true)}>
                    Remove
                  </DropdownMenuItem>
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        )}
      </TopBar>
      <div className="grid items-start gap-6 *:min-w-0 lg:grid-cols-[19rem_minmax(0,1fr)]">
        <aside className="flex flex-col gap-3 max-lg:flex-row max-lg:items-center lg:sticky lg:top-6">
          <Cover name={course.cover} className="aspect-video rounded-2xl shadow-sm max-lg:w-36 max-lg:shrink-0" />
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <FunctionMark id={course.function_id} className="text-base" />
            {course.status === "draft" && <DraftBadge />}
            {course.sample && <Badge variant="outline">Sample</Badge>}
            {course.owner && <span className="text-sm font-bold text-muted-foreground">Kept by {course.owner}</span>}
          </div>
          {course.overdue && mine && (
            <Button
              variant="outline"
              size="xl"
              className="bg-wait-soft text-wait"
              onClick={() => checked.mutate({ path: `/items/courses/${course.id}`, method: "PATCH", body: { review_on: isoDay(90) } })}
            >
              <FileClockIcon data-icon="inline-start" /> Still true?
            </Button>
          )}
        </aside>
        <div className="flex flex-col gap-6">
          <SortableList kind="topics" items={course.topics} className="gap-7">
            {(topic, handle) => <TopicBlock topic={topic} handle={handle} mine={mine} />}
          </SortableList>
          {mine && (
            <Button
              variant="outline"
              size="xl"
              className="w-fit rounded-full bg-card"
              disabled={addTopic.isPending}
              onClick={() => addTopic.mutate({ path: "/items/topics", body: { title: "New topic", course_id: course.id } })}
            >
              <PlusIcon data-icon="inline-start" /> Add a topic
            </Button>
          )}
        </div>
      </div>
      <CourseDialog course={course} open={editing} onClose={() => setEditing(false)} />
      <RemoveDialog
        open={removing}
        onOpenChange={setRemoving}
        path={`/items/courses/${course.id}`}
        name={course.title}
        onDone={() => void navigate("/admin/courses")}
      >
        Members no longer see it. You can undo this.
      </RemoveDialog>
    </>
  )
}
