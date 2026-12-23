import { useSuspenseQuery } from "@tanstack/react-query"
import { cn } from "cn"
import { PencilIcon, PlusIcon } from "lucide-react"
import { useState } from "react"

import { FunctionSelect, RemoveButton, useDraft } from "@/admin/form"
import { sharesOf, sumCells, useSave } from "@/admin/parts"
import { TopBar } from "@/admin/top-bar"
import { CalendarIcon, StepIcon } from "@/components/art"
import { CloverGlyph } from "@/components/clover"
import { FunctionIcon, FunctionMark } from "@/components/function-mark"
import { Nothing } from "@/components/states"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldContent, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { insightQuery, type Leaf, type Overview, type Peak } from "@/lib/api"
import { day, inDays, isoDay, percent } from "@/lib/format"
import { functionCode, useMe } from "@/lib/me"

const weeks = 10
const dayMs = 86_400_000
const goal = 0.8

/** Ten weeks in one strip. The pale part before an event is when its cards come back. */
function Timeline({ peaks, onOpen }: { peaks: Peak[]; onOpen: (peak: Peak) => void }) {
  const me = useMe()
  const start = Date.parse(isoDay())
  const at = (value: string) => ((Date.parse(value) - start) / (weeks * 7 * dayMs)) * 100
  const clip = (value: number) => Math.max(0, Math.min(100, value))
  const ticks = Array.from({ length: weeks }, (_, i) => new Date(start + i * 7 * dayMs).toISOString().slice(0, 10))
  return (
    <section className="flex flex-col gap-4 rounded-3xl bg-card p-6 shadow-sm ring-1 ring-foreground/6 max-md:hidden">
      <div>
        <div className="relative ml-30 h-8 text-sm font-bold text-muted-foreground">
          {ticks.map((tick, i) => (
            <span
              key={tick}
              className={cn("absolute", i === 0 && "text-primary", i % 2 === 1 && "max-xl:hidden")}
              style={{ left: `${(i / weeks) * 100}%` }}
            >
              {i === 0 ? "Today" : day(tick)}
            </span>
          ))}
        </div>
        <ul>
          {peaks.map((peak) => {
            const from = clip(at(peak.starts_on))
            const to = clip(at(peak.ends_on) + 100 / (weeks * 7))
            const back = clip(at(peak.starts_on) - 1400 / (weeks * 7))
            const code = functionCode(me, peak.function_id)
            return (
              <li key={peak.id} className="grid grid-cols-[7.5rem_1fr] items-center border-t">
                <span className="flex items-center gap-2 font-bold">
                  <FunctionIcon code={code} className="text-primary" /> {code}
                </span>
                <div className="relative h-18">
                  {ticks.map((tick, i) => (
                    <span
                      key={tick}
                      className={cn("absolute inset-y-0 w-px", i === 0 ? "bg-primary" : "bg-border")}
                      style={{ left: `${(i / weeks) * 100}%` }}
                    />
                  ))}
                  <span className="absolute top-3.5 h-11 rounded-l-xl bg-accent" style={{ left: `${back}%`, width: `${from - back}%` }} />
                  <button
                    type="button"
                    onClick={() => onOpen(peak)}
                    className="absolute top-3.5 flex h-11 min-w-3 items-center rounded-xl bg-primary font-bold whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-ring"
                    style={{ left: `${from}%`, width: `${to - from}%` }}
                  >
                    <span className={cn("absolute px-2.5 text-foreground", from > 72 ? "right-full" : "left-full")}>{peak.title}</span>
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      </div>
      <p className="flex flex-wrap gap-x-5 gap-y-1 text-sm font-bold text-muted-foreground">
        <span className="flex items-center gap-2">
          <span className="h-4 w-7 rounded bg-accent" /> Cards come back
        </span>
        <span className="flex items-center gap-2">
          <span className="h-4 w-7 rounded bg-primary" /> Event
        </span>
      </p>
    </section>
  )
}

function DateBox({ peak, className }: { peak: Peak; className?: string }) {
  const [date, month] = day(peak.starts_on).split(" ")
  return (
    <span className={cn("grid size-14 shrink-0 content-center rounded-2xl bg-accent text-center leading-none text-primary", className)}>
      <span className="font-heading text-xl font-extrabold">{date}</span>
      <span className="pt-0.5 text-xs font-bold">{month}</span>
    </span>
  )
}

/** How ready the people of this event are, against the goal. */
function Ready({ leaf, share, bare }: { leaf: Leaf; share: number; bare?: boolean }) {
  const { settings } = useMe()
  const isLow = share < goal
  return (
    <span className="flex items-center gap-2.5" title={settings.leaves[leaf]}>
      <StepIcon leaf={leaf} className={cn("size-5 shrink-0", isLow ? "text-wait" : "text-primary")} />
      {!bare && <span className="w-24 text-sm font-bold">{settings.leaves[leaf]}</span>}
      <span className="relative h-2.5 min-w-12 flex-1 rounded-full bg-secondary">
        <span
          className={cn("absolute inset-y-0 left-0 rounded-full", isLow ? "bg-wait-line" : "bg-primary")}
          style={{ width: `${percent(share)}%` }}
        />
        <span className="absolute -inset-y-1 w-0.5 rounded-full bg-foreground/60" style={{ left: `${percent(goal)}%` }} />
      </span>
      <span className={cn("w-10 text-right text-sm font-bold tabular-nums", isLow && "text-wait")}>{percent(share)}%</span>
    </span>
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
        <DialogDescription>Cards of these skills come back two weeks before.</DialogDescription>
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
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <FunctionSelect id="peak-function" value={draft.function_id} onChange={(id) => set({ function_id: id })} />
          <Field className="max-sm:col-start-1">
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
        <Button size="xl" type="submit" disabled={save.isPending || !draft.title.trim()}>
          Save
        </Button>
      </DialogFooter>
    </form>
  )
}

function Detail({ peak, facts, onEdit, onGone }: { peak: Peak; facts: Overview; onEdit: () => void; onGone: () => void }) {
  const me = useMe()
  const mine = me.person.role === "admin" || peak.function_id === me.person.function_id
  const shares = facts.peaks.find((item) => item.id === peak.id)
  return (
    <>
      <SheetHeader className="gap-2 p-7 scene">
        <SheetDescription className="font-bold text-petal">{inDays(peak.days)}</SheetDescription>
        <SheetTitle className="text-3xl leading-tight font-extrabold text-paper">{peak.title}</SheetTitle>
        <p className="flex items-center gap-3 text-paper/85">
          <FunctionMark id={peak.function_id} />
          {day(peak.starts_on)}
          {peak.ends_on !== peak.starts_on && ` to ${day(peak.ends_on)}`}
        </p>
      </SheetHeader>
      <div className="flex flex-col gap-6 p-6">
        {shares && peak.skill_ids.length > 0 && (
          <div className="flex flex-col gap-3">
            <Ready leaf="understand" share={shares.understand} />
            <Ready leaf="remember" share={shares.remember} />
          </div>
        )}
        <ul className="flex flex-col gap-3">
          {peak.skill_ids.map((id) => {
            const cells = facts.cells.filter((cell) => cell.skill_id === id && (!peak.function_id || cell.function_id === peak.function_id))
            const skill = facts.skills.find((item) => item.id === id)
            return (
              skill && (
                <li key={id} className="flex items-center gap-3.5 font-bold">
                  <CloverGlyph leaves={sharesOf(sumCells(cells))} className="size-12 shrink-0" /> {skill.name}
                </li>
              )
            )
          })}
          {peak.skill_ids.length === 0 && <li className="font-bold text-wait">No skills linked, so no cards come back.</li>}
        </ul>
        {mine && (
          <div className="flex gap-2">
            <Button size="xl" className="flex-1" onClick={onEdit}>
              <PencilIcon data-icon="inline-start" /> Edit
            </Button>
            <RemoveButton path={`/items/peaks/${peak.id}`} name={peak.title} onDone={onGone}>
              Its cards go back to their normal rhythm.
            </RemoveButton>
          </div>
        )}
      </div>
    </>
  )
}

export function Calendar() {
  const { data } = useSuspenseQuery(insightQuery(""))
  const [editing, setEditing] = useState<Peak | "new" | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const current = data.peaks.find((peak) => peak.id === open)
  return (
    <>
      <TopBar title="Calendar">
        <Button variant="outline" size="xl" className="h-11 rounded-full bg-card" onClick={() => setEditing("new")}>
          <PlusIcon data-icon="inline-start" /> Add an event
        </Button>
      </TopBar>
      {data.peaks.length === 0 ? (
        <Nothing icon={CalendarIcon} title="No events yet" />
      ) : (
        <>
          <Timeline peaks={data.peaks} onOpen={(peak) => setOpen(peak.id)} />
          <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {data.peaks.map((peak) => (
              <li key={peak.id}>
                <button
                  type="button"
                  onClick={() => setOpen(peak.id)}
                  className="flex h-full w-full items-start gap-3.5 rounded-2xl bg-card p-3.5 text-left shadow-sm ring-1 ring-foreground/6 outline-none hover:ring-ring focus-visible:ring-3 focus-visible:ring-ring"
                >
                  <DateBox peak={peak} />
                  <span className="flex min-w-0 flex-1 flex-col gap-2">
                    <span>
                      <span className="block truncate leading-tight font-bold">{peak.title}</span>
                      <span className="flex items-center gap-2.5 pt-0.5 text-sm text-muted-foreground">
                        <FunctionMark id={peak.function_id} /> {inDays(peak.days)}
                      </span>
                    </span>
                    {peak.skill_ids.length > 0 && (
                      <>
                        <Ready bare leaf="understand" share={peak.understand} />
                        <Ready bare leaf="remember" share={peak.remember} />
                      </>
                    )}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <Sheet open={Boolean(current) && !editing} onOpenChange={(next) => !next && setOpen(null)}>
        <SheetContent className="gap-0 overflow-y-auto data-[side=right]:w-full *:data-[slot=sheet-close]:text-paper data-[side=right]:sm:max-w-md">
          {current && <Detail peak={current} facts={data} onEdit={() => setEditing(current)} onGone={() => setOpen(null)} />}
        </SheetContent>
      </Sheet>
      <Dialog open={Boolean(editing)} onOpenChange={(next) => !next && setEditing(null)}>
        <DialogContent className="sm:max-w-lg">
          {editing && <PeakForm peak={editing === "new" ? null : editing} skills={data.skills} onDone={() => setEditing(null)} />}
        </DialogContent>
      </Dialog>
    </>
  )
}
