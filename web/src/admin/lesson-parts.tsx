import { cn } from "cn"
import { ChevronDownIcon, ClipboardCheckIcon, CircleHelpIcon, LayersIcon, PlusIcon, XIcon } from "lucide-react"
import { useState, type ReactNode } from "react"

import { AnswerBars } from "@/admin/evidence"
import { RemoveButton, SkillSelect, useDraft } from "@/admin/form"
import { useSave } from "@/admin/parts"
import { SortableList } from "@/admin/sortable"
import { Nothing } from "@/components/states"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import type { EditCard, EditLesson, EditQuestion, EditTask } from "@/lib/api"
import { clock, percent, readClock, writeClock } from "@/lib/format"

type TabProps = { lesson: EditLesson; open: string | null; onOpen: (id: string | null) => void }

function Row({
  handle,
  title,
  side,
  open,
  onToggle,
  children,
}: {
  handle: ReactNode
  title: ReactNode
  side?: ReactNode
  open: boolean
  onToggle: () => void
  children: ReactNode
}) {
  return (
    <div className={cn("rounded-xl border bg-card", open && "border-ring shadow-md")}>
      <div className="flex items-center gap-1 p-1.5 pr-3">
        {handle}
        <button
          type="button"
          aria-expanded={open}
          onClick={onToggle}
          className="flex min-h-10 min-w-0 flex-1 items-center gap-3 rounded-lg px-1 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring"
        >
          <span className="min-w-0 flex-1">{title}</span>
          {side}
          <ChevronDownIcon className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
        </button>
      </div>
      {open && <div className="border-t p-4">{children}</div>}
    </div>
  )
}

function FormFoot({ busy, disabled, onCancel, remove }: { busy: boolean; disabled: boolean; onCancel?: () => void; remove?: ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      <Button size="lg" type="submit" disabled={busy || disabled}>
        {busy && <Spinner data-icon="inline-start" />}Save
      </Button>
      {onCancel && (
        <Button size="lg" type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      )}
      <span className="ml-auto">{remove}</span>
    </div>
  )
}

const letter = (i: number) => "ABCDEF"[i]

function QuestionForm({
  lesson,
  question,
  stopAt,
  getTime,
  onDone,
}: {
  lesson: EditLesson
  question?: EditQuestion
  stopAt?: number | null
  getTime: () => number
  onDone: () => void
}) {
  const { draft, set, changed } = useDraft({
    prompt: question?.prompt ?? "",
    options: (
      question?.options ?? [
        { key: "A", text: "" },
        { key: "B", text: "" },
        { key: "C", text: "" },
      ]
    ).map((option) => ({ text: option.text, right: option.key === question?.answer })),
    explanation: question?.explanation ?? "",
    level: question?.level ?? "Understand",
    stop: writeClock(question ? question.stop_at : (stopAt ?? null)),
    skill_id: question?.skill_id ?? lesson.questions.at(-1)?.skill_id ?? null,
  })
  const save = useSave({ done: question ? "Question saved" : "Question added", onDone })
  const id = question?.id ?? "new"
  const stop = readClock(draft.stop)
  const canStop = lesson.kind === "video"
  const isReady =
    draft.prompt.trim() && draft.options.every((option) => option.text.trim()) && draft.options.some((option) => option.right) && stop !== undefined
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        const body = {
          prompt: draft.prompt,
          options: draft.options.map((option) => ({ text: option.text })),
          answer: letter(draft.options.findIndex((option) => option.right)),
          explanation: draft.explanation,
          level: draft.level,
          stop_at: canStop ? stop : null,
          skill_id: draft.skill_id,
        }
        save.mutate(
          question
            ? { path: `/items/questions/${question.id}`, method: "PATCH", body }
            : { path: "/items/questions", body: { ...body, lesson_id: lesson.id } }
        )
      }}
    >
      <FieldGroup className="gap-5">
        <Field>
          <FieldLabel htmlFor={`prompt-${id}`}>Question</FieldLabel>
          <Textarea
            id={`prompt-${id}`}
            autoFocus={!question}
            rows={2}
            required
            maxLength={400}
            value={draft.prompt}
            onChange={(event) => set({ prompt: event.target.value })}
          />
        </Field>
        <FieldSet>
          <FieldLegend variant="label">Options. Mark the right one.</FieldLegend>
          <div className="flex flex-col gap-2">
            {draft.options.map((option, i) => (
              <div key={i} className="flex items-center gap-2">
                <label
                  className={cn(
                    "grid size-9 shrink-0 cursor-pointer place-items-center rounded-full border font-bold has-focus-visible:ring-3 has-focus-visible:ring-ring",
                    option.right && "border-good bg-good text-white"
                  )}
                >
                  <input
                    type="radio"
                    name={`right-${id}`}
                    className="sr-only"
                    aria-label={`Option ${letter(i)} is right`}
                    checked={option.right}
                    onChange={() => set({ options: draft.options.map((item, n) => ({ ...item, right: n === i })) })}
                  />
                  {letter(i)}
                </label>
                <Input
                  aria-label={`Option ${letter(i)}`}
                  required
                  maxLength={200}
                  value={option.text}
                  onChange={(event) => set({ options: draft.options.map((item, n) => (n === i ? { ...item, text: event.target.value } : item)) })}
                />
                {draft.options.length > 2 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-lg"
                    aria-label={`Remove option ${letter(i)}`}
                    onClick={() => set({ options: draft.options.filter((_, n) => n !== i) })}
                  >
                    <XIcon />
                  </Button>
                )}
              </div>
            ))}
            {draft.options.length < 6 && (
              <Button
                type="button"
                variant="ghost"
                className="w-fit"
                onClick={() => set({ options: [...draft.options, { text: "", right: false }] })}
              >
                <PlusIcon data-icon="inline-start" /> Add an option
              </Button>
            )}
          </div>
        </FieldSet>
        <Field>
          <FieldLabel htmlFor={`why-${id}`}>What they read after they answer</FieldLabel>
          <Textarea
            id={`why-${id}`}
            rows={2}
            maxLength={500}
            value={draft.explanation}
            onChange={(event) => set({ explanation: event.target.value })}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          {canStop && (
            <Field data-invalid={stop === undefined || undefined}>
              <FieldLabel htmlFor={`stop-${id}`}>The video stops at</FieldLabel>
              <div className="flex gap-2">
                <Input
                  id={`stop-${id}`}
                  placeholder="After the video"
                  aria-invalid={stop === undefined}
                  value={draft.stop}
                  onChange={(event) => set({ stop: event.target.value })}
                />
                <Button type="button" variant="outline" onClick={() => set({ stop: writeClock(getTime()) })}>
                  Use now
                </Button>
              </div>
              {stop === undefined ? (
                <FieldError>Write it like 1:25.</FieldError>
              ) : (
                <FieldDescription>“Use now” takes the time where the video is paused.</FieldDescription>
              )}
            </Field>
          )}
          <Field>
            <FieldLabel htmlFor={`level-${id}`}>It checks if they</FieldLabel>
            <NativeSelect
              id={`level-${id}`}
              className="w-full"
              value={draft.level}
              onChange={(event) => set({ level: event.target.value as EditQuestion["level"] })}
            >
              <NativeSelectOption value="Remember">remember a fact</NativeSelectOption>
              <NativeSelectOption value="Understand">understand the idea</NativeSelectOption>
              <NativeSelectOption value="Apply">can use it in a case</NativeSelectOption>
            </NativeSelect>
          </Field>
        </div>
        <SkillSelect id={`skill-${id}`} value={draft.skill_id} onChange={(skill_id) => set({ skill_id })} />
        <FormFoot
          busy={save.isPending}
          disabled={!isReady || (Boolean(question) && !changed)}
          onCancel={onDone}
          remove={
            question && (
              <RemoveButton path={`/items/questions/${question.id}`} name={question.prompt} onDone={onDone}>
                Members no longer see it. The answers people gave stay in the export.
              </RemoveButton>
            )
          }
        />
        {question && question.people > 0 && (
          <div className="rounded-xl bg-muted/60 p-4">
            <AnswerBars item={{ ...question, prompt: "How members answered" }} />
          </div>
        )}
      </FieldGroup>
    </form>
  )
}

export function QuestionsTab({
  lesson,
  open,
  onOpen,
  asking,
  onAsk,
  getTime,
}: TabProps & { asking: number | null | undefined; onAsk: (second: number | null | undefined) => void; getTime: () => number }) {
  return (
    <div className="flex flex-col gap-3">
      {asking !== undefined && (
        <div className="rounded-xl border border-ring bg-card p-4 shadow-md">
          <h2 className="pb-4 text-lg">New question{asking !== null && ` at ${writeClock(asking)}`}</h2>
          <QuestionForm key={asking} lesson={lesson} stopAt={asking} getTime={getTime} onDone={() => onAsk(undefined)} />
        </div>
      )}
      {lesson.questions.length === 0 && asking === undefined && (
        <Nothing icon={CircleHelpIcon} title="No questions yet">
          Play the video, press “Stop here and ask a question”, or import them from Excel.
        </Nothing>
      )}
      <SortableList kind="questions" items={lesson.questions}>
        {(question, handle) => {
          const right = percent(question.right, question.people)
          return (
            <Row
              handle={handle}
              open={open === question.id}
              onToggle={() => onOpen(open === question.id ? null : question.id)}
              title={
                <>
                  <span className="line-clamp-2 leading-snug">{question.prompt}</span>
                  <span className="text-sm text-muted-foreground">
                    {question.stop_at === null ? "After the lesson" : `At ${clock(question.stop_at)}`}
                    {!question.skill_id && ", no skill yet"}
                  </span>
                </>
              }
              side={
                question.people > 0 && (
                  <span className={cn("text-right text-sm leading-tight", right < 50 && "text-wait")}>
                    <b className="block tabular-nums">{right}%</b>
                    <span className="text-xs">right at once</span>
                  </span>
                )
              }
            >
              <QuestionForm lesson={lesson} question={question} getTime={getTime} onDone={() => onOpen(null)} />
            </Row>
          )
        }}
      </SortableList>
      {asking === undefined && (
        <Button variant="outline" size="lg" className="w-fit bg-card" onClick={() => onAsk(null)}>
          <PlusIcon data-icon="inline-start" /> Add a question
        </Button>
      )}
    </div>
  )
}

function CardForm({ lesson, card, onDone }: { lesson: EditLesson; card?: EditCard; onDone: () => void }) {
  const { draft, set, changed } = useDraft({
    front: card?.front ?? "",
    back: card?.back ?? "",
    skill_id: card?.skill_id ?? lesson.cards.at(-1)?.skill_id ?? null,
  })
  const save = useSave({ done: card ? "Card saved" : "Card added", onDone })
  const id = card?.id ?? "new"
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        save.mutate(
          card
            ? { path: `/items/cards/${card.id}`, method: "PATCH", body: draft }
            : { path: "/items/cards", body: { ...draft, lesson_id: lesson.id } }
        )
      }}
    >
      <FieldGroup className="gap-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor={`front-${id}`}>Front</FieldLabel>
            <Textarea
              id={`front-${id}`}
              autoFocus={!card}
              rows={3}
              required
              maxLength={300}
              value={draft.front}
              onChange={(event) => set({ front: event.target.value })}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor={`back-${id}`}>Back</FieldLabel>
            <Textarea
              id={`back-${id}`}
              rows={3}
              required
              maxLength={500}
              value={draft.back}
              onChange={(event) => set({ back: event.target.value })}
            />
          </Field>
        </div>
        <SkillSelect id={`card-skill-${id}`} value={draft.skill_id} onChange={(skill_id) => set({ skill_id })} />
        <FormFoot
          busy={save.isPending}
          disabled={!draft.front.trim() || !draft.back.trim() || (Boolean(card) && !changed)}
          onCancel={onDone}
          remove={
            card && (
              <RemoveButton path={`/items/cards/${card.id}`} name={card.front} onDone={onDone}>
                It leaves every deck it was in.
              </RemoveButton>
            )
          }
        />
      </FieldGroup>
    </form>
  )
}

export function CardsTab({ lesson, open, onOpen }: TabProps) {
  const [adding, setAdding] = useState(false)
  return (
    <div className="flex flex-col gap-3">
      <p className="text-muted-foreground">
        Write a card once. It shows up in the deck of its topic, its function, its skill, and before an event that needs it.
      </p>
      {adding && (
        <div className="rounded-xl border border-ring bg-card p-4 shadow-md">
          <CardForm lesson={lesson} onDone={() => setAdding(false)} />
        </div>
      )}
      {lesson.cards.length === 0 && !adding && <Nothing icon={LayersIcon} title="No cards yet" />}
      <SortableList kind="cards" items={lesson.cards}>
        {(card, handle) => (
          <Row
            handle={handle}
            open={open === card.id}
            onToggle={() => onOpen(open === card.id ? null : card.id)}
            title={
              <span className="grid gap-x-4 leading-snug sm:grid-cols-2">
                <b className="line-clamp-2">{card.front}</b>
                <span className="line-clamp-2 text-muted-foreground">{card.back}</span>
              </span>
            }
          >
            <CardForm lesson={lesson} card={card} onDone={() => onOpen(null)} />
          </Row>
        )}
      </SortableList>
      {!adding && (
        <Button variant="outline" size="lg" className="w-fit bg-card" onClick={() => setAdding(true)}>
          <PlusIcon data-icon="inline-start" /> Add a card
        </Button>
      )}
    </div>
  )
}

function TaskForm({ lesson, task, onDone }: { lesson: EditLesson; task?: EditTask; onDone: () => void }) {
  const { draft, set, changed } = useDraft({
    title: task?.title ?? "",
    prompt: task?.prompt ?? "",
    proof: task?.proof ?? "",
    skill_id: task?.skill_id ?? lesson.questions[0]?.skill_id ?? null,
  })
  const save = useSave({ done: task ? "Field task saved" : "Field task added", onDone })
  const id = task?.id ?? "new"
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        save.mutate(
          task
            ? { path: `/items/tasks/${task.id}`, method: "PATCH", body: draft }
            : { path: "/items/tasks", body: { ...draft, lesson_id: lesson.id } }
        )
      }}
    >
      <FieldGroup className="gap-5">
        <Field>
          <FieldLabel htmlFor={`task-${id}`}>What they do</FieldLabel>
          <Input
            id={`task-${id}`}
            autoFocus={!task}
            required
            maxLength={100}
            placeholder="Explain the route in two minutes"
            value={draft.title}
            onChange={(event) => set({ title: event.target.value })}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor={`how-${id}`}>How, in one or two sentences</FieldLabel>
          <Textarea id={`how-${id}`} rows={2} maxLength={600} value={draft.prompt} onChange={(event) => set({ prompt: event.target.value })} />
        </Field>
        <Field>
          <FieldLabel htmlFor={`proof-${id}`}>What the team lead looks for</FieldLabel>
          <Textarea
            id={`proof-${id}`}
            rows={2}
            maxLength={300}
            placeholder="The question they asked you, and your answer."
            value={draft.proof}
            onChange={(event) => set({ proof: event.target.value })}
          />
        </Field>
        <SkillSelect id={`task-skill-${id}`} value={draft.skill_id} onChange={(skill_id) => set({ skill_id })} />
        <FormFoot
          busy={save.isPending}
          disabled={!draft.title.trim() || (Boolean(task) && !changed)}
          onCancel={onDone}
          remove={
            task && (
              <RemoveButton path={`/items/tasks/${task.id}`} name={task.title} onDone={onDone}>
                Proof that people already sent stays in the export.
              </RemoveButton>
            )
          }
        />
      </FieldGroup>
    </form>
  )
}

export function TasksTab({ lesson, open, onOpen }: TabProps) {
  const [adding, setAdding] = useState(false)
  return (
    <div className="flex flex-col gap-3">
      <p className="text-muted-foreground">
        One small thing to do in real work. The member sends proof, and a lead who saw it confirms. This is how “understood” becomes “can do it”.
      </p>
      {adding && (
        <div className="rounded-xl border border-ring bg-card p-4 shadow-md">
          <TaskForm lesson={lesson} onDone={() => setAdding(false)} />
        </div>
      )}
      {lesson.tasks.length === 0 && !adding && <Nothing icon={ClipboardCheckIcon} title="No field task yet" />}
      <SortableList kind="tasks" items={lesson.tasks}>
        {(task, handle) => (
          <Row handle={handle} open={open === task.id} onToggle={() => onOpen(open === task.id ? null : task.id)} title={<b>{task.title}</b>}>
            <TaskForm lesson={lesson} task={task} onDone={() => onOpen(null)} />
          </Row>
        )}
      </SortableList>
      {!adding && (
        <Button variant="outline" size="lg" className="w-fit bg-card" onClick={() => setAdding(true)}>
          <PlusIcon data-icon="inline-start" /> Add a field task
        </Button>
      )}
    </div>
  )
}
