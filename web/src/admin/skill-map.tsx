import { useSuspenseQuery } from "@tanstack/react-query"
import { PencilIcon, PlusIcon } from "lucide-react"
import { useState } from "react"
import { useSearchParams } from "react-router"

import { CellSheet } from "@/admin/cell-sheet"
import { FunctionSelect, RemoveButton, useDraft } from "@/admin/form"
import { useLive } from "@/admin/live"
import { SkillMatrix, SkillTable, type CellId } from "@/admin/matrix"
import { causes, needsDecision, PageHead, useSave, useScope } from "@/admin/parts"
import { CloverKey } from "@/components/clover"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemTitle } from "@/components/ui/item"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Textarea } from "@/components/ui/textarea"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { contentQuery, insightQuery, type Cause, type ContentSkill } from "@/lib/api"
import { count } from "@/lib/format"
import { functionCode, useMe } from "@/lib/me"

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
        <DialogDescription>Write something a person can do. Questions, cards and field tasks all hang on it.</DialogDescription>
      </DialogHeader>
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="skill-name">Skill</FieldLabel>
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
          <FieldLabel htmlFor="skill-about">What it looks like when someone can do it</FieldLabel>
          <Textarea id="skill-about" rows={2} maxLength={240} value={draft.about} onChange={(event) => set({ about: event.target.value })} />
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <FunctionSelect id="skill-function" value={draft.function_id} onChange={(id) => set({ function_id: id })} />
          <Field>
            <FieldLabel htmlFor="skill-stage">Moves this result</FieldLabel>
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
        <FieldDescription>Linked to a result, the site can tell a training problem from a process problem.</FieldDescription>
      </FieldGroup>
      <DialogFooter>
        <Button size="lg" type="submit" disabled={save.isPending || !draft.name.trim()}>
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
  return (
    <Card>
      <CardHeader>
        <CardTitle>The skills behind the map</CardTitle>
        <CardDescription>Change these and the map, the decks and the member pages follow.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <ItemGroup className="grid gap-2 md:grid-cols-2">
          {data.skills.map((skill) => (
            <Item key={skill.id} variant="outline" size="sm">
              <ItemContent>
                <ItemTitle>{skill.name}</ItemTitle>
                <ItemDescription>
                  {functionCode(me, skill.function_id)}. {count(skill.questions, "question")}, {count(skill.cards, "card")},{" "}
                  {skill.tasks > 0 ? count(skill.tasks, "field task") : "no field task"}
                </ItemDescription>
              </ItemContent>
              {mine(skill) && (
                <ItemActions>
                  <Button variant="ghost" size="icon-lg" aria-label={`Edit ${skill.name}`} onClick={() => setEditing(skill)}>
                    <PencilIcon />
                  </Button>
                  <RemoveButton path={`/items/skills/${skill.id}`} name={skill.name}>
                    Its questions and cards stay in their lessons, but they no longer count on the map.
                  </RemoveButton>
                </ItemActions>
              )}
            </Item>
          ))}
        </ItemGroup>
        <Button variant="outline" size="lg" className="w-fit" onClick={() => setEditing("new")}>
          <PlusIcon data-icon="inline-start" /> Add a skill
        </Button>
      </CardContent>
      <Dialog open={Boolean(editing)} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="sm:max-w-lg">
          {editing && <SkillForm skill={editing === "new" ? null : editing} onDone={() => setEditing(null)} />}
        </DialogContent>
      </Dialog>
    </Card>
  )
}

/** How often each cause shows up, so a pattern is visible before any single square. */
function CauseCounts({ list }: { list: Cause[] }) {
  const tally = [...new Set(list)].map((cause) => ({ cause, n: list.filter((item) => item === cause).length })).sort((a, b) => b.n - a.n)
  return (
    <ul className="flex flex-wrap gap-2">
      {tally.map(({ cause, n }) => {
        const { icon: Icon, label } = causes[cause]
        return (
          <li
            key={cause}
            className={
              needsDecision(cause)
                ? "flex items-center gap-2 rounded-lg bg-wait-soft px-3 py-1.5 text-sm text-wait"
                : "flex items-center gap-2 rounded-lg bg-good-soft px-3 py-1.5 text-sm text-good"
            }
          >
            <Icon className="size-4" /> <b className="tabular-nums">{n}</b> {label}
          </li>
        )
      })}
    </ul>
  )
}

export function SkillMap() {
  const me = useMe()
  const { fn } = useScope()
  const { data } = useSuspenseQuery(insightQuery(fn))
  const [params, setParams] = useSearchParams()
  const [view, setView] = useState("clovers")
  const [cell, setCell] = useState<CellId | null>(null)
  useLive()
  const asked = params.get("skill")
  const open = cell ?? (asked && data.skills.some((skill) => skill.id === asked) ? { skill: asked, fn } : null)
  const close = () => {
    setCell(null)
    if (asked)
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
      <PageHead
        title="Skill map"
        action={
          <ToggleGroup aria-label="View" variant="outline" value={[view]} onValueChange={(next) => next[0] && setView(next[0] as string)}>
            <ToggleGroupItem value="clovers" className="h-9 bg-card px-4 aria-pressed:bg-primary aria-pressed:text-primary-foreground">
              Clovers
            </ToggleGroupItem>
            <ToggleGroupItem value="table" className="h-9 bg-card px-4 aria-pressed:bg-primary aria-pressed:text-primary-foreground">
              Table
            </ToggleGroupItem>
          </ToggleGroup>
        }
      >
        The amber leaf is where most people stop. Open a clover to see why, who, and what to do.
      </PageHead>
      <Card>
        <CardHeader>
          <CloverKey labels={me.settings.leaves} />
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          <CauseCounts list={data.cells.map((item) => item.finding.cause)} />
          {view === "clovers" ? <SkillMatrix overview={data} onOpen={setCell} /> : <SkillTable overview={data} onOpen={setCell} />}
        </CardContent>
      </Card>
      <SkillList />
      <CellSheet id={open} overview={data} onClose={close} />
    </>
  )
}
