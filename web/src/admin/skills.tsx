import { useSuspenseQuery } from "@tanstack/react-query"
import { cn } from "cn"
import { PencilIcon, PlusIcon, TableIcon } from "lucide-react"
import { useState } from "react"
import { useSearchParams } from "react-router"

import { CellSheet } from "@/admin/cell-sheet"
import { FunctionSelect, RemoveButton, useDraft } from "@/admin/form"
import { useLive } from "@/admin/live"
import { SkillGrid, SkillMatrix, SkillTable, type CellId } from "@/admin/matrix"
import { causes, needsDecision, useSave, useScope } from "@/admin/parts"
import { TopBar } from "@/admin/top-bar"
import { CardsIcon, SkillsIcon, StepIcon } from "@/components/art"
import { Segments } from "@/components/chips"
import { FunctionMark } from "@/components/function-mark"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Textarea } from "@/components/ui/textarea"
import { contentQuery, insightQuery, leafOrder, type Cause, type ContentSkill } from "@/lib/api"
import { count } from "@/lib/format"
import { useMe } from "@/lib/me"

const panel = "rounded-3xl bg-card p-4 shadow-sm ring-1 ring-foreground/6 md:p-6"
const empty = { name: "", about: "", function_id: null as string | null, stage_id: null as string | null }

function SkillForm({ skill, onDone }: { skill: ContentSkill | null; onDone: () => void }) {
  const me = useMe()
  const start = skill
    ? { name: skill.name, about: skill.about, function_id: skill.function_id, stage_id: skill.stage_id }
    : { ...empty, function_id: me.person.role === "admin" ? null : me.person.function_id }
  const { draft, set } = useDraft(start)
  const save = useSave({ onDone })
  return (
    <form
      className="contents"
      onSubmit={(event) => {
        event.preventDefault()
        save.mutate(skill ? { path: `/items/skills/${skill.id}`, method: "PATCH", body: draft } : { path: "/items/skills", body: draft })
      }}
    >
      <DialogHeader>
        <DialogTitle>{skill ? "Edit this skill" : "Add a skill"}</DialogTitle>
        <DialogDescription className="sr-only">Questions, cards and field tasks all hang on a skill.</DialogDescription>
      </DialogHeader>
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="skill-name">Something a person can do</FieldLabel>
          <Input
            id="skill-name"
            required
            maxLength={80}
            placeholder="Explain the exchange route"
            value={draft.name}
            onChange={(event) => set({ name: event.target.value })}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="skill-about">What it looks like</FieldLabel>
          <Textarea id="skill-about" rows={2} maxLength={240} value={draft.about} onChange={(event) => set({ about: event.target.value })} />
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <FunctionSelect id="skill-function" value={draft.function_id} onChange={(id) => set({ function_id: id })} />
          <Field>
            <FieldLabel htmlFor="skill-stage">Result it moves</FieldLabel>
            <NativeSelect
              id="skill-stage"
              className="w-full"
              value={draft.stage_id ?? ""}
              onChange={(event) => set({ stage_id: event.target.value || null })}
            >
              <NativeSelectOption value="">None</NativeSelectOption>
              {me.stages.map((stage) => (
                <NativeSelectOption key={stage.id} value={stage.id}>
                  {stage.name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
        </div>
      </FieldGroup>
      <DialogFooter>
        <Button size="xl" type="submit" disabled={save.isPending || !draft.name.trim()}>
          Save
        </Button>
      </DialogFooter>
    </form>
  )
}

function SkillList() {
  const me = useMe()
  const { data } = useSuspenseQuery(contentQuery)
  const [editing, setEditing] = useState<ContentSkill | "new" | null>(null)
  const mine = (skill: ContentSkill) => me.person.role === "admin" || skill.function_id === me.person.function_id
  const parts = (skill: ContentSkill) =>
    [
      { leaf: "understand", n: skill.questions, name: count(skill.questions, "question") },
      { leaf: "remember", n: skill.cards, name: count(skill.cards, "card") },
      { leaf: "apply", n: skill.tasks, name: count(skill.tasks, "field task") },
    ] as const
  return (
    <>
      <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        <li>
          <button
            type="button"
            onClick={() => setEditing("new")}
            className="flex h-full min-h-28 w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-input font-bold text-primary outline-none hover:border-primary focus-visible:ring-3 focus-visible:ring-ring"
          >
            <PlusIcon className="size-5" /> Add a skill
          </button>
        </li>
        {data.skills.map((skill) => (
          <li key={skill.id} className="flex flex-col gap-3 rounded-2xl bg-card p-4 shadow-sm ring-1 ring-foreground/6">
            <div className="flex items-start gap-1">
              <h2 className="min-w-0 flex-1 pt-1 font-sans text-base leading-snug font-bold tracking-normal">{skill.name}</h2>
              {mine(skill) && (
                <>
                  <Button variant="ghost" size="icon-lg" aria-label={`Edit ${skill.name}`} onClick={() => setEditing(skill)}>
                    <PencilIcon />
                  </Button>
                  <RemoveButton path={`/items/skills/${skill.id}`} name={skill.name}>
                    Its questions and cards stay in their lessons.
                  </RemoveButton>
                </>
              )}
            </div>
            <div className="mt-auto flex items-center gap-4 text-sm font-bold text-muted-foreground tabular-nums">
              <FunctionMark id={skill.function_id} className="mr-auto text-foreground" />
              {parts(skill).map(({ leaf, n, name }) => (
                <span key={leaf} title={name} className={cn("flex items-center gap-1", n === 0 && "text-wait")}>
                  {leaf === "remember" ? <CardsIcon className="size-4" /> : <StepIcon leaf={leaf} className="size-4" />}
                  <span aria-hidden>{n}</span>
                  <span className="sr-only">{name}</span>
                </span>
              ))}
            </div>
          </li>
        ))}
      </ul>
      <Dialog open={Boolean(editing)} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="sm:max-w-lg">
          {editing && <SkillForm skill={editing === "new" ? null : editing} onDone={() => setEditing(null)} />}
        </DialogContent>
      </Dialog>
    </>
  )
}

/** The problems on the map. A press leaves only those clovers bright. */
function CauseFilter({ list, value, onChange }: { list: Cause[]; value: Cause | null; onChange: (cause: Cause | null) => void }) {
  const tally = [...new Set(list)]
    .filter(needsDecision)
    .map((cause) => ({ cause, n: list.filter((item) => item === cause).length }))
    .sort((a, b) => b.n - a.n)
  return (
    <div role="group" aria-label="Why people stop" className="-mx-4 flex [scrollbar-width:none] gap-2 overflow-x-auto px-4 pb-1 md:flex-wrap">
      {tally.map(({ cause, n }) => {
        const { icon: Icon, label } = causes[cause]
        return (
          <button
            key={cause}
            type="button"
            aria-pressed={value === cause}
            onClick={() => onChange(value === cause ? null : cause)}
            className={cn(
              "flex h-11 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-bold outline-none ring-inset focus-visible:ring-3 focus-visible:ring-ring aria-pressed:ring-2 aria-pressed:ring-current",
              needsDecision(cause) ? "bg-wait-soft text-wait" : "bg-good-soft text-good"
            )}
          >
            <Icon className="size-4.5" /> <span className="font-heading text-lg leading-none tabular-nums">{n}</span> {label}
          </button>
        )
      })}
    </div>
  )
}

export function Skills() {
  const me = useMe()
  const { fn } = useScope()
  const { data } = useSuspenseQuery(insightQuery(fn))
  const [params, setParams] = useSearchParams()
  const [view, setView] = useState("map")
  const [cause, setCause] = useState<Cause | null>(null)
  const [cell, setCell] = useState<CellId | null>(null)
  useLive()
  const asked = params.get("skill")
  const open = cell ?? (asked && data.skills.some((skill) => skill.id === asked) ? { skill: asked, fn } : null)
  const close = () => {
    setCell(null)
    if (!asked) return
    setParams(
      (old) => {
        old.delete("skill")
        return old
      },
      { replace: true }
    )
  }
  return (
    <>
      <TopBar title="Skills" scoped={view !== "edit"} />
      <Segments
        label="View"
        value={view}
        onChange={setView}
        options={[
          { value: "map", label: "Map", icon: <SkillsIcon /> },
          { value: "table", label: "Table", icon: <TableIcon /> },
          { value: "edit", label: "Edit", icon: <PencilIcon /> },
        ]}
      />
      {view === "edit" ? (
        <SkillList />
      ) : (
        <>
          <CauseFilter list={data.cells.map((item) => item.finding.cause)} value={cause} onChange={setCause} />
          {view === "map" ? (
            <>
              <div className="md:hidden">
                <SkillGrid overview={data} cause={cause} onOpen={setCell} />
              </div>
              <section className={cn(panel, "max-md:hidden")}>
                <SkillMatrix overview={data} cause={cause} onOpen={setCell} />
              </section>
              <ul className="flex flex-wrap gap-x-5 gap-y-2 px-1 text-sm font-bold text-muted-foreground">
                {leafOrder.map((leaf) => (
                  <li key={leaf} className="flex items-center gap-1.5">
                    <StepIcon leaf={leaf} className="size-5 text-primary" /> {me.settings.leaves[leaf]}
                  </li>
                ))}
                <li className="flex items-center gap-1.5">
                  <span className="size-4 rounded-full border-2 border-wait-line bg-wait-soft" /> People stop here
                </li>
              </ul>
            </>
          ) : (
            <section className={panel}>
              <SkillTable overview={data} cause={cause} onOpen={setCell} />
            </section>
          )}
        </>
      )}
      <CellSheet id={open} overview={data} onClose={close} />
    </>
  )
}
