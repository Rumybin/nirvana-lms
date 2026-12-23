import { useSuspenseQuery } from "@tanstack/react-query"
import { cn } from "cn"
import { CalendarDaysIcon, PlusIcon } from "lucide-react"
import { useState } from "react"

import { FunctionSelect, RemoveButton, useDraft } from "@/admin/form"
import { PageHead, sharesOf, sumCells, useSave } from "@/admin/parts"
import { CloverGlyph } from "@/components/clover"
import { Nothing } from "@/components/states"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldContent, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { insightQuery, type Overview, type Peak } from "@/lib/api"
import { day, inDays, isoDay } from "@/lib/format"
import { functionCode, useMe } from "@/lib/me"

const weeks = 10
const dayMs = 86_400_000

/** Ten weeks in one strip. The pale part before an event is when its cards come back. */
function Timeline({ peaks, onOpen }: { peaks: Peak[]; onOpen: (peak: Peak) => void }) {
  const me = useMe()
  const start = Date.parse(isoDay())
  const at = (value: string) => ((Date.parse(value) - start) / (weeks * 7 * dayMs)) * 100
  const clip = (value: number) => Math.max(0, Math.min(100, value))
  const ticks = Array.from({ length: weeks }, (_, i) => new Date(start + i * 7 * dayMs).toISOString().slice(0, 10))
  return (
    <div className="overflow-x-auto pb-2">
      <div className="min-w-[46rem]">
        <div className="relative ml-28 h-7 text-xs text-muted-foreground">
          {ticks.map((tick, i) => (
            <span key={tick} className={cn("absolute", i === 0 && "font-bold text-primary")} style={{ left: `${(i / weeks) * 100}%` }}>
              {i === 0 ? "Today" : day(tick)}
            </span>
          ))}
        </div>
        <ul>
          {peaks.map((peak) => {
            const from = clip(at(peak.starts_on))
            const to = clip(at(peak.ends_on) + 100 / (weeks * 7))
            const back = clip(at(peak.starts_on) - 1400 / (weeks * 7))
            return (
              <li key={peak.id} className="grid grid-cols-[7rem_1fr] items-center border-t">
                <span className="text-sm font-bold">{functionCode(me, peak.function_id)}</span>
                <div className="relative h-14">
                  {ticks.map((tick, i) => (
                    <span
                      key={tick}
                      className={cn("absolute inset-y-0 w-px", i === 0 ? "bg-primary" : "bg-border")}
                      style={{ left: `${(i / weeks) * 100}%` }}
                    />
                  ))}
                  <span className="absolute top-3 h-8 rounded-l-lg bg-accent" style={{ left: `${back}%`, width: `${from - back}%` }} />
                  <button
                    type="button"
                    onClick={() => onOpen(peak)}
                    className="absolute top-3 flex h-8 min-w-3 items-center rounded-lg bg-primary text-sm font-bold whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-ring"
                    style={{ left: `${from}%`, width: `${to - from}%` }}
                  >
                    <span className={cn("absolute px-2 text-foreground", from > 72 ? "right-full" : "left-full")}>{peak.title}</span>
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      </div>
      <p className="sticky left-0 flex flex-wrap gap-x-5 gap-y-1 border-t pt-3 text-sm text-muted-foreground">
        <span className="flex items-center gap-2">
          <span className="h-4 w-7 rounded bg-accent" /> Its cards come back
        </span>
        <span className="flex items-center gap-2">
          <span className="h-4 w-7 rounded bg-primary" /> The event
        </span>
      </p>
    </div>
  )
}

function PeakForm({ peak, skills, onDone }: { peak: Peak | null; skills: Overview["skills"]; onDone: () => void }) {
  const me = useMe()
  const { draft, set } = useDraft(
    peak
      ? { title: peak.title, function_id: peak.function_id, starts_on: peak.starts_on, ends_on: peak.ends_on, skill_ids: peak.skill_ids }
      : {
          title: "",
          function_id: me.person.role === "admin" ? null : me.person.function_id,
          starts_on: isoDay(14),
          ends_on: isoDay(18),
          skill_ids: [] as string[],
        }
  )
  const save = useSave({ onDone })
  return (
    <form
      className="contents"
      onSubmit={(event) => {
        event.preventDefault()
        save.mutate(peak ? { path: `/items/peaks/${peak.id}`, method: "PATCH", body: draft } : { path: "/items/peaks", body: draft })
      }}
    >
      <DialogHeader>
        <DialogTitle>{peak ? "Edit this event" : "Add an event"}</DialogTitle>
        <DialogDescription>Pick the skills people need that week. Their cards come back in the two weeks before.</DialogDescription>
      </DialogHeader>
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="peak-title">Event</FieldLabel>
          <Input
            id="peak-title"
            required
            maxLength={60}
            placeholder="Physical marketing"
            value={draft.title}
            onChange={(event) => set({ title: event.target.value })}
          />
        </Field>
        <div className="grid grid-cols-3 gap-3">
          <FunctionSelect id="peak-function" value={draft.function_id} onChange={(id) => set({ function_id: id })} />
          <Field>
            <FieldLabel htmlFor="peak-from">From</FieldLabel>
            <Input
              id="peak-from"
              type="date"
              required
              value={draft.starts_on}
              onChange={(event) =>
                set({ starts_on: event.target.value, ends_on: event.target.value > draft.ends_on ? event.target.value : draft.ends_on })
              }
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="peak-to">To</FieldLabel>
            <Input
              id="peak-to"
              type="date"
              required
              min={draft.starts_on}
              value={draft.ends_on}
              onChange={(event) => set({ ends_on: event.target.value })}
            />
          </Field>
        </div>
        <FieldSet>
          <FieldLegend variant="label">Skills they need</FieldLegend>
          <div className="flex max-h-56 flex-col gap-2 overflow-y-auto">
            {skills.map((skill) => (
              <Field key={skill.id} orientation="horizontal">
                <Checkbox
                  id={`peak-${skill.id}`}
                  checked={draft.skill_ids.includes(skill.id)}
                  onCheckedChange={(on) => set({ skill_ids: on ? [...draft.skill_ids, skill.id] : draft.skill_ids.filter((id) => id !== skill.id) })}
                />
                <FieldContent>
                  <FieldLabel htmlFor={`peak-${skill.id}`} className="font-normal">
                    {skill.name}
                  </FieldLabel>
                </FieldContent>
              </Field>
            ))}
          </div>
        </FieldSet>
      </FieldGroup>
      <DialogFooter>
        <Button size="lg" type="submit" disabled={save.isPending || !draft.title.trim()}>
          Save
        </Button>
      </DialogFooter>
    </form>
  )
}

export function Calendar() {
  const me = useMe()
  const { data } = useSuspenseQuery(insightQuery(""))
  const [editing, setEditing] = useState<Peak | "new" | null>(null)
  const mine = (peak: Peak) => me.person.role === "admin" || peak.function_id === me.person.function_id
  return (
    <>
      <PageHead
        title="Calendar"
        action={
          <Button size="lg" onClick={() => setEditing("new")}>
            <PlusIcon data-icon="inline-start" /> Add an event
          </Button>
        }
      >
        People learn in one quarter and need it in the next. An event brings the right cards back just before it starts.
      </PageHead>
      {data.peaks.length === 0 ? (
        <Nothing icon={CalendarDaysIcon} title="No events yet">
          Add the next booth, visit or approval week.
        </Nothing>
      ) : (
        <>
          <Card>
            <CardContent>
              <Timeline peaks={data.peaks} onOpen={(peak) => mine(peak) && setEditing(peak)} />
            </CardContent>
          </Card>
          <ul className="grid gap-4 md:grid-cols-2">
            {data.peaks.map((peak) => (
              <li key={peak.id}>
                <Card className="h-full">
                  <CardHeader>
                    <CardTitle>{peak.title}</CardTitle>
                    <CardDescription>
                      {functionCode(me, peak.function_id)}, {day(peak.starts_on)}
                      {peak.ends_on !== peak.starts_on && ` to ${day(peak.ends_on)}`}, {inDays(peak.days)}
                    </CardDescription>
                    {mine(peak) && (
                      <CardAction className="flex">
                        <Button variant="outline" onClick={() => setEditing(peak)}>
                          Edit
                        </Button>
                        <RemoveButton path={`/items/peaks/${peak.id}`} name={peak.title}>
                          Its cards go back to their normal rhythm.
                        </RemoveButton>
                      </CardAction>
                    )}
                  </CardHeader>
                  <CardContent>
                    <ul className="flex flex-col gap-2">
                      {peak.skill_ids.map((id) => {
                        const cells = data.cells.filter(
                          (cell) => cell.skill_id === id && (!peak.function_id || cell.function_id === peak.function_id)
                        )
                        const skill = data.skills.find((item) => item.id === id)
                        return (
                          skill && (
                            <li key={id} className="flex items-center gap-3">
                              <CloverGlyph leaves={sharesOf(sumCells(cells))} className="size-9 shrink-0" />
                              {skill.name}
                            </li>
                          )
                        )
                      })}
                      {peak.skill_ids.length === 0 && <li className="text-wait">No skills linked yet, so no cards come back.</li>}
                    </ul>
                  </CardContent>
                </Card>
              </li>
            ))}
          </ul>
        </>
      )}
      <Dialog open={Boolean(editing)} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="sm:max-w-lg">
          {editing && <PeakForm peak={editing === "new" ? null : editing} skills={data.skills} onDone={() => setEditing(null)} />}
        </DialogContent>
      </Dialog>
    </>
  )
}
