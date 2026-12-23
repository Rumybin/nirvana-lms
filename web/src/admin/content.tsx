import { useSuspenseQuery } from "@tanstack/react-query"
import { cn } from "cn"
import { BookOpenIcon, CopyIcon, FileClockIcon, PencilIcon, PlusIcon } from "lucide-react"
import { useState } from "react"
import { Link, useNavigate, useSearchParams } from "react-router"

import { FunctionSelect, RemoveButton, useDraft } from "@/admin/form"
import { PageHead, useSave } from "@/admin/parts"
import { SortableList } from "@/admin/sortable"
import { Cover, coverNames } from "@/components/cover"
import { Nothing } from "@/components/states"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { contentQuery, type ContentCourse, type ContentLesson } from "@/lib/api"
import { count, day, isoDay, length, percent } from "@/lib/format"
import { functionCode, useMe } from "@/lib/me"
import { LessonThumb } from "@/member/lesson-thumb"

export function StatusBadge({ status }: { status: "draft" | "published" }) {
  return status === "published" ? <Badge className="bg-good-soft text-good">Published</Badge> : <Badge variant="outline">Draft</Badge>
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
        <DialogDescription>Members see it when it is published and has a published lesson.</DialogDescription>
      </DialogHeader>
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="course-title">Title</FieldLabel>
          <Input id="course-title" required maxLength={80} value={draft.title} onChange={(event) => set({ title: event.target.value })} />
        </Field>
        <Field>
          <FieldLabel htmlFor="course-summary">What people can do after it</FieldLabel>
          <Textarea id="course-summary" rows={2} maxLength={300} value={draft.summary} onChange={(event) => set({ summary: event.target.value })} />
        </Field>
        <FieldSet>
          <FieldLegend variant="label">Cover</FieldLegend>
          <div className="grid grid-cols-4 gap-2">
            {coverNames.map((name) => (
              <label
                key={name}
                className={cn(
                  "cursor-pointer overflow-hidden rounded-lg border-3 border-transparent has-focus-visible:border-ring",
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
        <div className="grid gap-4 sm:grid-cols-3">
          <FunctionSelect id="course-function" value={draft.function_id} onChange={(id) => set({ function_id: id })} />
          <Field>
            <FieldLabel htmlFor="course-owner">Kept up to date by</FieldLabel>
            <Input id="course-owner" maxLength={60} placeholder="TIM" value={draft.owner} onChange={(event) => set({ owner: event.target.value })} />
          </Field>
          <Field>
            <FieldLabel htmlFor="course-review">Check again on</FieldLabel>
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
          <FieldContent>
            <FieldLabel htmlFor="course-status">Published</FieldLabel>
            <FieldDescription>Off means only admins and leads see it.</FieldDescription>
          </FieldContent>
        </Field>
      </FieldGroup>
      <DialogFooter>
        <Button size="lg" type="submit" disabled={save.isPending || !draft.title.trim()}>
          Save
        </Button>
      </DialogFooter>
    </form>
  )
}

function LessonRow({ lesson, handle }: { lesson: ContentLesson; handle: React.ReactNode }) {
  const right = percent(lesson.right, lesson.answers)
  const parts = [
    length(lesson.seconds),
    count(lesson.questions, "question"),
    count(lesson.cards, "card"),
    lesson.tasks > 0 && count(lesson.tasks, "field task"),
  ]
  return (
    <div className="flex items-center gap-3 rounded-xl border bg-card p-2 pr-3">
      {handle}
      <Link
        to={`/admin/content/${lesson.id}`}
        className="group flex min-w-0 flex-1 items-center gap-3 rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring"
      >
        <LessonThumb lesson={{ ...lesson, seconds: null }} className="w-28 shrink-0 rounded-lg max-sm:hidden [&_span_span]:size-7" />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-bold underline-offset-4 group-hover:underline">{lesson.title}</span>
          <span className="block text-sm text-muted-foreground">{parts.filter(Boolean).join(", ")}</span>
        </span>
      </Link>
      {lesson.answers > 0 && (
        <span className="hidden w-32 shrink-0 text-sm md:block" title={`${lesson.right} of ${lesson.answers} first answers were right`}>
          <span className="flex justify-between">
            <span className="text-muted-foreground">Right at once</span> <b className="tabular-nums">{right}%</b>
          </span>
          <span className="mt-1 block h-1.5 rounded-full bg-muted">
            <span className={cn("block h-full rounded-full", right < 60 ? "bg-wait-line" : "bg-primary")} style={{ width: `${right}%` }} />
          </span>
        </span>
      )}
      <StatusBadge status={lesson.status} />
    </div>
  )
}

function TopicBlock({ topic, handle }: { topic: ContentCourse["topics"][number]; handle: React.ReactNode }) {
  const navigate = useNavigate()
  const [name, setName] = useState<string | null>(null)
  const rename = useSave({ onDone: () => setName(null) })
  const add = useSave<{ id: string }>({ done: "Draft added", onDone: (row) => void navigate(`/admin/content/${row.id}?tab=settings`) })
  return (
    <section className="flex flex-col gap-2 rounded-2xl bg-muted/70 p-3">
      <div className="flex items-center gap-1">
        {handle}
        {name === null ? (
          <>
            <h3 className="min-w-0 flex-1 truncate font-sans font-bold tracking-normal">{topic.title}</h3>
            <Button variant="ghost" size="icon-lg" aria-label={`Rename ${topic.title}`} onClick={() => setName(topic.title)}>
              <PencilIcon />
            </Button>
            <RemoveButton path={`/items/topics/${topic.id}`} name={topic.title}>
              Its {count(topic.lessons.length, "lesson")} are removed with it. You can undo this from the message or from the history.
            </RemoveButton>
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
              className="bg-card"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
            <Button type="submit" disabled={rename.isPending}>
              Save
            </Button>
          </form>
        )}
      </div>
      <SortableList kind="lessons" items={topic.lessons}>
        {(lesson, grip) => <LessonRow lesson={lesson} handle={grip} />}
      </SortableList>
      <Button
        variant="ghost"
        size="lg"
        className="w-fit"
        disabled={add.isPending}
        onClick={() => add.mutate({ path: "/items/lessons", body: { title: "New lesson", topic_id: topic.id, kind: "video", status: "draft" } })}
      >
        <PlusIcon data-icon="inline-start" /> Add a lesson
      </Button>
    </section>
  )
}

function CourseDetail({ course, onEdit, onGone }: { course: ContentCourse; onEdit: () => void; onGone: (id?: string) => void }) {
  const me = useMe()
  const isAdmin = me.person.role === "admin"
  const copy = useSave<{ id: string }>({ done: "Copied as a draft", onDone: (row) => onGone(row.id) })
  const checked = useSave({ done: "Checked. The next check is in 90 days." })
  const addTopic = useSave({ done: "Topic added" })
  const mine = isAdmin || course.function_id === me.person.function_id
  return (
    <Card>
      <CardHeader className="max-sm:flex max-sm:flex-col">
        <CardTitle className="flex flex-wrap items-center gap-2 text-xl">
          {course.title} <StatusBadge status={course.status} /> {course.sample && <Badge variant="outline">Sample</Badge>}
        </CardTitle>
        <CardDescription>
          {functionCode(me, course.function_id)}. {course.owner ? `${course.owner} keeps it up to date.` : "Nobody keeps it up to date yet."}
          {course.review_on && ` Next check ${day(course.review_on)}.`}
        </CardDescription>
        {mine && (
          <CardAction className="flex">
            <Button variant="outline" size="lg" onClick={onEdit}>
              <PencilIcon data-icon="inline-start" /> Edit
            </Button>
            {isAdmin && (
              <Button variant="ghost" size="lg" disabled={copy.isPending} onClick={() => copy.mutate({ path: `/courses/${course.id}/copy` })}>
                <CopyIcon data-icon="inline-start" /> Copy
              </Button>
            )}
            <RemoveButton path={`/items/courses/${course.id}`} name={course.title} onDone={() => onGone()}>
              Members no longer see it. You can undo this from the message or from the history.
            </RemoveButton>
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {course.overdue && (
          <div className="flex flex-wrap items-center gap-3 rounded-xl bg-wait-soft p-3 text-wait">
            <FileClockIcon className="size-5" />
            <p className="flex-1">This course is past its check date. Is everything in it still true?</p>
            {mine && (
              <Button
                variant="outline"
                onClick={() => checked.mutate({ path: `/items/courses/${course.id}`, method: "PATCH", body: { review_on: isoDay(90) } })}
              >
                Still true
              </Button>
            )}
          </div>
        )}
        <SortableList kind="topics" items={course.topics} className="gap-3">
          {(topic, handle) => <TopicBlock topic={topic} handle={handle} />}
        </SortableList>
        {mine && (
          <Button
            variant="outline"
            size="lg"
            className="w-fit"
            disabled={addTopic.isPending}
            onClick={() => addTopic.mutate({ path: "/items/topics", body: { title: "New topic", course_id: course.id } })}
          >
            <PlusIcon data-icon="inline-start" /> Add a topic
          </Button>
        )}
      </CardContent>
    </Card>
  )
}

export function ContentPage() {
  const me = useMe()
  const { data } = useSuspenseQuery(contentQuery)
  const [params, setParams] = useSearchParams()
  const [editing, setEditing] = useState<"new" | "this" | null>(null)
  const course = data.courses.find((item) => item.id === params.get("course")) ?? data.courses[0]
  const pick = (id?: string) => setParams(id ? { course: id } : {}, { replace: true })
  return (
    <>
      <PageHead
        title="Courses"
        action={
          <Button size="lg" onClick={() => setEditing("new")}>
            <PlusIcon data-icon="inline-start" /> Add a course
          </Button>
        }
      >
        Everything members see is made here. Drag to change the order.
      </PageHead>
      {course ? (
        <div className="grid items-start gap-5 *:min-w-0 lg:grid-cols-[19rem_1fr]">
          <ul className="flex gap-3 max-lg:-mx-4 max-lg:overflow-x-auto max-lg:px-4 max-lg:pb-2 lg:flex-col">
            {data.courses.map((item) => (
              <li key={item.id} className="max-lg:w-60 max-lg:shrink-0">
                <button
                  type="button"
                  aria-pressed={item.id === course.id}
                  onClick={() => pick(item.id)}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-xl border bg-card p-2 text-left transition-colors outline-none hover:border-ring focus-visible:ring-3 focus-visible:ring-ring",
                    item.id === course.id && "border-primary ring-1 ring-primary"
                  )}
                >
                  <Cover name={item.cover} className="w-24 shrink-0 rounded-lg" />
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 leading-tight font-bold">{item.title}</span>
                    <span className={cn("text-sm text-muted-foreground", item.overdue && "text-wait")}>
                      {item.overdue
                        ? "Check it again"
                        : `${functionCode(me, item.function_id)}, ${count(item.topics.flatMap((topic) => topic.lessons).length, "lesson")}`}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <CourseDetail key={course.id} course={course} onEdit={() => setEditing("this")} onGone={pick} />
        </div>
      ) : (
        <Nothing icon={BookOpenIcon} title="No courses yet" action={<Button onClick={() => setEditing("new")}>Add a course</Button>}>
          A course holds topics, a topic holds lessons, and a lesson holds one video, slide deck or text with its questions and cards.
        </Nothing>
      )}
      <Dialog open={Boolean(editing)} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="sm:max-w-2xl">
          {editing && (
            <CourseForm
              course={editing === "this" ? course : null}
              onDone={(id) => {
                setEditing(null)
                if (editing === "new") pick(id)
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
