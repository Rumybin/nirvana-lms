import { useQuery } from "@tanstack/react-query"
import { cn } from "cn"
import { CheckIcon, CircleHelpIcon, EyeOffIcon, PencilIcon } from "lucide-react"
import { useState, type ReactNode } from "react"

import { AssignDialog } from "@/admin/assign"
import { AnswerBars, ForgettingCurve, LeafBars } from "@/admin/evidence"
import type { CellId } from "@/admin/matrix"
import { causes, needsDecision } from "@/admin/parts"
import { CardsIcon, PeopleIcon, StepIcon } from "@/components/art"
import { ButtonLink } from "@/components/button-link"
import { Segments } from "@/components/chips"
import { FunctionMark } from "@/components/function-mark"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { cellQuery, leafOrder, type CellDetail, type Overview } from "@/lib/api"
import { count } from "@/lib/format"
import { useMe } from "@/lib/me"

type Person = CellDetail["people"][number]

/** People, grouped by the leaf they need next. */
function Groups({ people, named }: { people: Person[]; named: boolean }) {
  const { settings } = useMe()
  const next = (person: Person) => (person.started ? (leafOrder.find((leaf) => !person[leaf]) ?? "done") : "new")
  const groups: { key: string; label: string; icon: ReactNode }[] = [
    { key: "new", label: "Not opened", icon: <EyeOffIcon /> },
    ...leafOrder.map((leaf) => ({ key: leaf, label: `Next: ${settings.leaves[leaf]}`, icon: <StepIcon leaf={leaf} /> })),
    { key: "done", label: "All four", icon: <CheckIcon className="stroke-3" /> },
  ]
  return (
    <ul className="flex flex-col gap-5">
      {groups.map(({ key, label, icon }) => {
        const list = people.filter((person) => next(person) === key)
        if (list.length === 0) return null
        return (
          <li key={key} className="flex gap-3.5">
            <span
              className={cn(
                "grid size-11 shrink-0 place-items-center rounded-full [&_svg]:size-6",
                key === "done" ? "bg-good-soft text-good" : key === "new" ? "bg-muted text-muted-foreground" : "bg-accent text-primary"
              )}
            >
              {icon}
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <h3 className="flex h-11 items-center justify-between font-sans text-base font-bold tracking-normal">
                {label} <span className="font-heading text-xl font-extrabold tabular-nums">{list.length}</span>
              </h3>
              <ul className="flex flex-wrap gap-1.5">
                {list.map((person) => (
                  <li key={person.id} className="rounded-full bg-muted px-3 py-1 text-sm font-bold">
                    {person.name}
                    {named && <span className="font-normal text-muted-foreground"> {person.code}</span>}
                  </li>
                ))}
              </ul>
            </div>
          </li>
        )
      })}
    </ul>
  )
}

function Detail({ id, overview }: { id: CellId; overview: Overview }) {
  const { data } = useQuery(cellQuery(id.skill, id.fn))
  const [assign, setAssign] = useState(false)
  const [view, setView] = useState("people")
  const skill = overview.skills.find((item) => item.id === id.skill)!
  const cells = overview.cells.filter((cell) => cell.skill_id === id.skill && (!id.fn || cell.function_id === id.fn))
  const finding = id.fn ? cells[0]?.finding : overview.top.find((item) => item.skill_id === id.skill && !item.function_id)
  const questions = overview.items.filter((item) => item.skill_id === id.skill && item.people > 0 && ["misleads", "hard"].includes(item.verdict))
  const cause = finding && causes[finding.cause]
  const views = [
    { value: "people", label: "People", icon: <PeopleIcon /> },
    ...(questions.length > 0 ? [{ value: "questions", label: `Questions ${questions.length}`, icon: <CircleHelpIcon /> }] : []),
    ...(data && data.curve.length > 1 ? [{ value: "cards", label: "Cards", icon: <CardsIcon /> }] : []),
  ]
  return (
    <>
      <SheetHeader className="gap-2.5 p-6 pb-7 scene">
        <SheetDescription render={<div />} className="flex flex-wrap items-center gap-x-3 gap-y-2 text-paper">
          <FunctionMark id={id.fn || null} />
          {cause && needsDecision(finding.cause) && (
            <span className="flex h-7 items-center gap-1.5 rounded-full bg-wait-soft pr-3 pl-2 text-sm font-bold text-wait">
              <cause.icon className="size-4" /> {cause.label}
            </span>
          )}
        </SheetDescription>
        <SheetTitle className="pr-6 text-2xl leading-tight font-extrabold text-paper">{skill.name}</SheetTitle>
      </SheetHeader>
      <div className="flex flex-col gap-6 p-6">
        <LeafBars cells={cells} />
        {finding && needsDecision(finding.cause) && (
          <section className="flex flex-col gap-3 rounded-2xl bg-muted p-4">
            <p>{finding.why}</p>
            <p className="font-bold">{finding.action}</p>
            <Button size="xl" onClick={() => setAssign(true)}>
              Assign
            </Button>
          </section>
        )}
        {data ? (
          <>
            {views.length > 1 && <Segments label="Show" value={view} onChange={setView} options={views} />}
            {view === "people" && (
              <>
                {data.waiting.length > 0 && (
                  <ButtonLink to={`/admin/inbox?tab=proof${id.fn ? `&function=${id.fn}` : ""}`} variant="outline" size="xl">
                    <StepIcon leaf="proven" data-icon="inline-start" /> Review {count(data.waiting.length, "proof", "proofs")}
                  </ButtonLink>
                )}
                <Groups people={data.people} named={!id.fn} />
              </>
            )}
            {view === "questions" &&
              questions.map((item) => (
                <div key={item.id} className="flex flex-col items-start gap-3">
                  <AnswerBars item={item} />
                  <ButtonLink to={`/admin/lessons/${item.lesson_id}?tab=questions&open=${item.id}`} variant="outline" size="xl">
                    <PencilIcon data-icon="inline-start" /> Edit
                  </ButtonLink>
                </div>
              ))}
            {view === "cards" && (
              <figure className="flex flex-col gap-3">
                <figcaption className="font-bold">Cards still known, by days since the last look</figcaption>
                <ForgettingCurve curve={data.curve} />
              </figure>
            )}
          </>
        ) : (
          <Skeleton className="h-60 w-full" />
        )}
      </div>
      {finding && <AssignDialog finding={finding} open={assign} onOpenChange={setAssign} />}
    </>
  )
}

/** One skill of one function: how far people are, who needs what, and what to do about it. */
export function CellSheet({ id, overview, onClose }: { id: CellId | null; overview: Overview; onClose: () => void }) {
  return (
    <Sheet open={Boolean(id)} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="gap-0 overflow-y-auto data-[side=right]:w-full *:data-[slot=sheet-close]:text-paper data-[side=right]:sm:max-w-lg">
        {id && <Detail id={id} overview={overview} />}
      </SheetContent>
    </Sheet>
  )
}
