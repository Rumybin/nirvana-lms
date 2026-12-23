import { ButtonLink } from "@/components/button-link"
import { useQuery } from "@tanstack/react-query"
import { useState } from "react"

import { AssignDialog } from "@/admin/assign"
import { AnswerBars, ForgettingCurve, LeafBars } from "@/admin/evidence"
import type { CellId } from "@/admin/matrix"
import { CauseBadge, needsDecision } from "@/admin/parts"
import { CloverGlyph } from "@/components/clover"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { cellQuery, leafOrder, type CellDetail, type Leaf, type Overview } from "@/lib/api"
import { ago, count } from "@/lib/format"
import { functionCode, useMe } from "@/lib/me"

function PersonRow({ person, named }: { person: CellDetail["people"][number]; named: boolean }) {
  const { settings } = useMe()
  const reached = leafOrder.filter((leaf) => person[leaf]).map((leaf) => settings.leaves[leaf])
  const leaves = Object.fromEntries(leafOrder.map((leaf) => [leaf, Number(person[leaf])])) as Record<Leaf, number>
  return (
    <li className="flex items-center gap-3 py-1.5">
      <CloverGlyph leaves={leaves} className="size-8 shrink-0" />
      <span className="font-bold">
        {person.name}
        {named && <span className="font-normal text-muted-foreground"> {person.code}</span>}
      </span>
      <span className="ml-auto text-right text-sm text-muted-foreground">
        {reached.length > 0 ? reached.join(", ") : person.started ? "Opened it" : "Not opened"}
      </span>
    </li>
  )
}

export function CellSheet({ id, overview, onClose }: { id: CellId | null; overview: Overview; onClose: () => void }) {
  return (
    <Sheet open={Boolean(id)} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="w-full gap-0 overflow-y-auto *:data-[slot=sheet-close]:text-paper data-[side=right]:sm:max-w-lg">
        {id && <Detail id={id} overview={overview} />}
      </SheetContent>
    </Sheet>
  )
}

function Detail({ id, overview }: { id: CellId; overview: Overview }) {
  const me = useMe()
  const { data } = useQuery(cellQuery(id.skill, id.fn))
  const [assign, setAssign] = useState(false)
  const skill = overview.skills.find((item) => item.id === id.skill)!
  const cells = overview.cells.filter((cell) => cell.skill_id === id.skill && (!id.fn || cell.function_id === id.fn))
  const finding = id.fn ? cells[0]?.finding : overview.top.find((item) => item.skill_id === id.skill && !item.function_id)
  const questions = overview.items.filter((item) => item.skill_id === id.skill && item.people > 0 && ["misleads", "hard"].includes(item.verdict))
  return (
    <>
      <SheetHeader className="gap-2 p-6 scene">
        <SheetDescription className="text-paper/80">
          {functionCode(me, id.fn || null)}
          {skill.stage && `, ${skill.stage}`}
        </SheetDescription>
        <SheetTitle className="pr-6 text-2xl leading-tight font-extrabold text-paper">{skill.name}</SheetTitle>
        {skill.about && <p className="text-sm text-paper/85">{skill.about}</p>}
      </SheetHeader>
      <div className="flex flex-col gap-6 p-6">
        {finding && (
          <section className="flex flex-col items-start gap-2">
            <CauseBadge cause={finding.cause} />
            {needsDecision(finding.cause) && (
              <>
                <p>{finding.why}</p>
                <p className="font-bold">{finding.action}</p>
                <Button className="mt-1" size="lg" onClick={() => setAssign(true)}>
                  Assign this
                </Button>
              </>
            )}
          </section>
        )}
        <LeafBars cells={cells} />
        {data && data.curve.length > 1 && (
          <section className="flex flex-col gap-2">
            <h3 className="font-sans text-base font-bold tracking-normal">Cards still known, by days since the last look</h3>
            <ForgettingCurve curve={data.curve} />
          </section>
        )}
        {questions.length > 0 && (
          <section className="flex flex-col gap-4">
            <Separator />
            <h3 className="font-sans text-base font-bold tracking-normal">Questions to look at, all functions</h3>
            {questions.map((item) => (
              <div key={item.id} className="flex flex-col items-start gap-2">
                <AnswerBars item={item} />
                <ButtonLink to={`/admin/content/${item.lesson_id}?tab=questions`} variant="outline">
                  Edit this question
                </ButtonLink>
              </div>
            ))}
          </section>
        )}
        <Separator />
        {data ? (
          <>
            {data.waiting.length > 0 && (
              <section className="flex flex-col items-start gap-2">
                <h3 className="font-sans text-base font-bold tracking-normal">{count(data.waiting.length, "field task")} waiting for a lead</h3>
                <ul className="w-full">
                  {data.waiting.slice(0, 5).map((check) => (
                    <li key={check.id} className="flex justify-between gap-3 py-1 text-sm">
                      <span>
                        <b>{check.name}</b> {check.note}
                      </span>
                      <span className="shrink-0 text-muted-foreground">{ago(check.sent_at)}</span>
                    </li>
                  ))}
                </ul>
                <ButtonLink to={`/admin/checks${id.fn ? `?function=${id.fn}` : ""}`} variant="outline">
                  Open field checks
                </ButtonLink>
              </section>
            )}
            <section>
              <h3 className="mb-1 font-sans text-base font-bold tracking-normal">{count(data.people.length, "person", "people")}</h3>
              <ul className="divide-y">
                {data.people.map((person) => (
                  <PersonRow key={person.id} person={person} named={!id.fn} />
                ))}
              </ul>
            </section>
          </>
        ) : (
          <Skeleton className="h-60 w-full" />
        )}
      </div>
      {finding && <AssignDialog finding={finding} open={assign} onOpenChange={setAssign} />}
    </>
  )
}
