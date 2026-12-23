import { ButtonLink } from "@/components/button-link"
import { useSuspenseQuery } from "@tanstack/react-query"
import { cn } from "cn"
import { CheckIcon, ClipboardCheckIcon, FileClockIcon, MessageCircleQuestionIcon, RadioIcon, SproutIcon, UsersIcon } from "lucide-react"
import { useState, type ReactNode } from "react"
import { Link } from "react-router"
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts"

import { AssignDialog } from "@/admin/assign"
import { CellSheet } from "@/admin/cell-sheet"
import { Evidence } from "@/admin/evidence"
import { LiveFeed, useLive } from "@/admin/live"
import { SkillMatrix, type CellId } from "@/admin/matrix"
import { causes, sumCells, useSave, useScope } from "@/admin/parts"
import { CloverKey, leafPath } from "@/components/clover"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart"
import { insightQuery, leafOrder, type Decision, type Finding, type Leaf, type Overview as Facts } from "@/lib/api"
import { count, day, inDays, percent } from "@/lib/format"
import { functionCode, useMe } from "@/lib/me"

const sameThing = (finding: Finding, decision: Decision) =>
  !decision.closed_at &&
  decision.skill_id === finding.skill_id &&
  (decision.function_id ?? "") === finding.function_id &&
  decision.cause === finding.cause

function DecideCard({ facts, onOpen }: { facts: Facts; onOpen: (id: CellId) => void }) {
  const me = useMe()
  const [picked, setPicked] = useState<number | null>(null)
  const [assigning, setAssigning] = useState(false)
  const isAssigned = (finding: Finding) => facts.decisions.some((decision) => sameThing(finding, decision))
  const waiting = facts.top.findIndex((finding) => !isAssigned(finding))
  const at = Math.min(picked ?? Math.max(waiting, 0), facts.top.length - 1)
  const finding = facts.top[at]
  if (!finding) {
    return (
      <Card className="justify-center scene xl:col-span-2">
        <CardContent className="flex flex-col items-start gap-3">
          <SproutIcon className="size-9 text-petal" />
          <h2 className="text-2xl">Nothing needs a decision this week</h2>
          <p className="max-w-lg text-paper/85">
            Members are still working through the lessons. A problem shows up here as soon as five people stop at the same place.
          </p>
        </CardContent>
      </Card>
    )
  }
  const assigned = isAssigned(finding)
  return (
    <section aria-labelledby="decide" className="flex min-w-0 flex-col gap-5 rounded-2xl p-5 scene md:p-6 xl:col-span-2">
      <div className="grid flex-1 items-center gap-6 md:grid-cols-[1.1fr_1fr]">
        <div key={at} className="flex animate-in flex-col items-start gap-3 duration-300 fade-in">
          <p className="text-sm font-bold text-petal">{at === 0 ? "Decide this week" : `Next in line, number ${at + 1}`}</p>
          <h2 id="decide" className="text-2xl leading-tight md:text-[1.7rem]">
            {finding.title}
          </h2>
          <p className="text-paper/85">{finding.why}</p>
          <p className="border-l-3 border-petal pl-3 font-bold">{finding.action}</p>
          <div className="mt-1 flex flex-wrap gap-2">
            {assigned ? (
              <span className="flex h-12 items-center gap-2 rounded-xl bg-white/15 px-4 font-bold">
                <CheckIcon className="size-5" /> Assigned
              </span>
            ) : (
              <Button variant="paper" size="xl" onClick={() => setAssigning(true)}>
                Assign this
              </Button>
            )}
            <Button variant="glass" size="xl" onClick={() => onOpen({ skill: finding.skill_id, fn: finding.function_id })}>
              See the people
            </Button>
          </div>
        </div>
        <div key={`proof-${at}`} className="animate-in rounded-xl p-4 sheet duration-300 fade-in md:p-5">
          <Evidence finding={finding} overview={facts} />
        </div>
      </div>
      {facts.top.length > 1 && (
        <div
          role="group"
          aria-label="Problems, most urgent first"
          className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 md:flex-wrap md:overflow-visible"
        >
          {facts.top.map((item, i) => {
            const { icon: Icon, label } = causes[item.cause]
            return (
              <button
                key={item.skill_id + item.function_id + item.cause}
                type="button"
                aria-pressed={i === at}
                onClick={() => setPicked(i)}
                className={cn(
                  "flex h-10 shrink-0 items-center gap-2 rounded-lg px-3 text-sm font-bold transition-colors outline-none focus-visible:ring-3 focus-visible:ring-white/70",
                  i === at ? "bg-paper text-primary" : "bg-white/12 text-paper hover:bg-white/20"
                )}
              >
                {isAssigned(item) ? <CheckIcon className="size-4" /> : <Icon className="size-4" />}
                {label}, {functionCode(me, item.function_id || null)}
              </button>
            )
          })}
        </div>
      )}
      <AssignDialog finding={finding} open={assigning} onOpenChange={setAssigning} />
    </section>
  )
}

const spot: Record<Leaf, { turn: number; side: 1 | -1; y: number }> = {
  understand: { turn: 315, side: -1, y: -49 },
  remember: { turn: 45, side: 1, y: -49 },
  apply: { turn: 135, side: 1, y: 49 },
  proven: { turn: 225, side: -1, y: 49 },
}

/** The whole team as one clover: each leaf fills with the share of people who have it. */
function TeamClover({ facts }: { facts: Facts }) {
  const me = useMe()
  const { fn } = useScope()
  const sum = sumCells(facts.cells)
  const steps = leafOrder.map((leaf, i) => ({
    leaf,
    share: percent(sum[leaf], sum.people),
    before: i === 0 ? 100 : percent(sum[leafOrder[i - 1]], sum.people),
  }))
  const drop = steps.slice(1).sort((a, b) => b.before - b.share - (a.before - a.share))[0]
  return (
    <Card>
      <CardHeader>
        <CardTitle>{fn ? `${functionCode(me, fn)} as one clover` : "The whole team as one clover"}</CardTitle>
        <CardDescription>A leaf fills when people reach that step.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col items-center justify-center gap-3">
        <svg
          viewBox="-60 -58 120 116"
          className="w-full max-w-78"
          role="img"
          aria-label={steps.map((step) => `${me.settings.leaves[step.leaf]} ${step.share}%`).join(", ")}
        >
          {steps.map(({ leaf, share }) => (
            <g key={leaf} transform={`rotate(${spot[leaf].turn}) translate(0 -1.8)`}>
              <path d={leafPath} className="fill-leaf-empty" transform="scale(.97)" />
              <path d={leafPath} className="fill-primary leaf" style={{ transform: `scale(${Math.sqrt(share / 100) * 0.97})` }} />
            </g>
          ))}
          {steps.map(({ leaf, share }) => (
            <g
              key={leaf}
              textAnchor={spot[leaf].side < 0 ? "start" : "end"}
              transform={`translate(${spot[leaf].side * 60} ${spot[leaf].y})`}
              className="fill-foreground"
            >
              <text className="font-heading text-[11px] font-extrabold">{share}%</text>
              <text y="7" className="fill-muted-foreground text-[6px]">
                {me.settings.leaves[leaf]}
              </text>
            </g>
          ))}
        </svg>
        {sum.people > 0 && drop.before - drop.share > 5 && (
          <p className="text-center text-sm">
            Most people stop between <b>{me.settings.leaves[leafOrder[leafOrder.indexOf(drop.leaf) - 1]]}</b> and{" "}
            <b>{me.settings.leaves[drop.leaf]}</b>.
          </p>
        )}
      </CardContent>
    </Card>
  )
}

function InboxTile({
  to,
  icon: Icon,
  value,
  label,
  urgent,
  picture,
}: {
  to: string
  icon: typeof UsersIcon
  value: number | string
  label: string
  urgent?: boolean
  picture?: ReactNode
}) {
  return (
    <Link
      to={to}
      className="group flex items-center gap-3 rounded-xl border bg-card p-4 transition-colors outline-none hover:border-ring focus-visible:ring-3 focus-visible:ring-ring"
    >
      {picture ?? (
        <span
          className={cn("grid size-10 shrink-0 place-items-center rounded-lg", urgent ? "bg-wait-soft text-wait" : "bg-muted text-muted-foreground")}
        >
          <Icon className="size-5" />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block font-heading text-2xl leading-none font-extrabold">{value}</span>
        <span className="block pt-1 text-sm leading-tight text-muted-foreground">{label}</span>
      </span>
    </Link>
  )
}

/** One dot for each person. Filled dots learned something this week. */
function PeopleDots({ active, people }: { active: number; people: number }) {
  return (
    <span className="grid shrink-0 grid-flow-col grid-rows-5 gap-[3px]" aria-hidden>
      {Array.from({ length: people }, (_, i) => (
        <span key={i} className={cn("size-1.5 rounded-full", i < active ? "bg-primary" : "bg-silver")} />
      ))}
    </span>
  )
}

function Activity({ facts }: { facts: Facts }) {
  const days = facts.days.map((item) => ({ ...item, again: item.answers - item.right, label: day(item.day) }))
  const answers = days.reduce((sum, item) => sum + item.answers, 0)
  const right = days.reduce((sum, item) => sum + item.right, 0)
  const cards = days.reduce((sum, item) => sum + item.reviews, 0)
  const axis = <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={6} interval={6} />
  return (
    <Card>
      <CardHeader>
        <CardTitle>Learning in the last 4 weeks</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-5">
        <figure className="flex flex-1 flex-col gap-1">
          <figcaption className="flex items-baseline justify-between gap-3 text-sm">
            <span className="font-bold">Answers a day</span>
            <span className="text-muted-foreground">
              {answers}, {percent(right, answers)}% right at once
            </span>
          </figcaption>
          <ChartContainer
            config={{ right: { label: "Right at once", color: "var(--primary)" }, again: { label: "Another try", color: "var(--context)" } }}
            className="aspect-auto h-36 w-full"
          >
            <BarChart data={days} margin={{ top: 6, right: 0, bottom: 0, left: 0 }} barCategoryGap={2} accessibilityLayer>
              <CartesianGrid vertical={false} />
              {axis}
              <YAxis width={28} tickLine={false} axisLine={false} allowDecimals={false} tickCount={3} />
              <ChartTooltip content={<ChartTooltipContent />} />
              <ChartLegend content={<ChartLegendContent />} />
              <Bar isAnimationActive={false} dataKey="right" stackId="a" fill="var(--color-right)" stroke="var(--card)" strokeWidth={1} />
              <Bar
                isAnimationActive={false}
                dataKey="again"
                stackId="a"
                fill="var(--color-again)"
                stroke="var(--card)"
                strokeWidth={1}
                radius={[3, 3, 0, 0]}
              />
            </BarChart>
          </ChartContainer>
        </figure>
        <figure className="flex flex-col gap-1">
          <figcaption className="flex items-baseline justify-between gap-3 text-sm">
            <span className="font-bold">Cards practiced a day</span>
            <span className="text-muted-foreground">{cards}</span>
          </figcaption>
          <ChartContainer config={{ reviews: { label: "Cards", color: "var(--primary)" } }} className="aspect-auto h-24 w-full">
            <BarChart data={days} margin={{ top: 6, right: 0, bottom: 0, left: 0 }} barCategoryGap={2} accessibilityLayer>
              <CartesianGrid vertical={false} />
              {axis}
              <YAxis width={28} tickLine={false} axisLine={false} allowDecimals={false} tickCount={3} />
              <ChartTooltip content={<ChartTooltipContent />} />
              <Bar isAnimationActive={false} dataKey="reviews" fill="var(--color-reviews)" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ChartContainer>
        </figure>
      </CardContent>
    </Card>
  )
}

function Meter({ label, share, goal }: { label: string; share: number; goal: number }) {
  const low = share < goal
  return (
    <div className="grid grid-cols-[5.5rem_1fr_2.5rem] items-center gap-2 text-sm">
      <span className="truncate text-muted-foreground">{label}</span>
      <span className="relative h-2 rounded-full bg-muted">
        <span className={cn("absolute inset-y-0 left-0 rounded-full", low ? "bg-wait-line" : "bg-primary")} style={{ width: `${percent(share)}%` }} />
        <span className="absolute -inset-y-0.5 w-0.5 bg-foreground/50" style={{ left: `${percent(goal)}%` }} />
      </span>
      <span className={cn("text-right font-bold tabular-nums", low && "text-wait")}>{percent(share)}%</span>
    </div>
  )
}

function Ahead({ facts }: { facts: Facts }) {
  const me = useMe()
  const { settings } = me
  return (
    <Card>
      <CardHeader>
        <CardTitle>Ready for what is coming?</CardTitle>
        <CardDescription>The dark line is the goal.</CardDescription>
        <CardAction>
          <ButtonLink to="/admin/calendar" variant="outline">
            Calendar
          </ButtonLink>
        </CardAction>
      </CardHeader>
      <CardContent>
        {facts.peaks.length === 0 && (
          <p className="text-sm text-muted-foreground">Add an event on the calendar and link its skills. Cards then come back before it starts.</p>
        )}
        <ul className="flex flex-col gap-4">
          {facts.peaks.slice(0, 4).map((peak) => {
            const [date, month] = day(peak.starts_on).split(" ")
            return (
              <li key={peak.id} className="flex gap-3">
                <span className="grid size-12 shrink-0 content-center rounded-lg bg-accent text-center leading-none text-accent-foreground">
                  <span className="font-heading text-lg font-extrabold">{date}</span>
                  <span className="text-xs">{month}</span>
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <p className="flex justify-between gap-2 leading-tight">
                    <b className="truncate">{peak.title}</b>
                    <span className="shrink-0 text-sm text-muted-foreground">
                      {functionCode(me, peak.function_id)}, {inDays(peak.days)}
                    </span>
                  </p>
                  <Meter label={settings.leaves.understand} share={peak.understand} goal={0.8} />
                  <Meter label={settings.leaves.remember} share={peak.remember} goal={0.8} />
                </div>
              </li>
            )
          })}
        </ul>
      </CardContent>
    </Card>
  )
}

function Decisions({ facts }: { facts: Facts }) {
  const me = useMe()
  const close = useSave({ done: "Closed, with the share of today" })
  const shareNow = (decision: Decision) => {
    const cells = facts.cells.filter(
      (cell) => cell.skill_id === decision.skill_id && (!decision.function_id || cell.function_id === decision.function_id)
    )
    const sum = sumCells(cells)
    return sum.people ? sum[decision.leaf] / sum.people : decision.share_before
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>Did the decisions work?</CardTitle>
        <CardDescription>Grey is the day it was decided. Red is now, or the day it was closed.</CardDescription>
      </CardHeader>
      <CardContent>
        {facts.decisions.length === 0 && (
          <p className="text-sm text-muted-foreground">Assign the first problem above. Its share is saved, so you can see here if it moved.</p>
        )}
        <ul className="flex flex-col gap-5">
          {facts.decisions.slice(0, 4).map((decision) => {
            const from = percent(decision.share_before)
            const to = percent(decision.share_after ?? shareNow(decision))
            const moved = to - from
            return (
              <li key={decision.id} className="flex flex-col gap-1.5">
                <p className="text-sm leading-snug">
                  <b>{decision.action}</b>
                </p>
                <p className="flex flex-wrap justify-between gap-x-3 text-sm text-muted-foreground">
                  <span>
                    {functionCode(me, decision.function_id)}, {decision.owner}
                    {!decision.closed_at && decision.due_on && `, until ${day(decision.due_on)}`}
                  </span>
                  <b className={moved > 0 ? "text-good" : "text-wait"}>
                    {moved > 0 ? `${moved} points up` : moved < 0 ? `${-moved} points down` : decision.closed_at ? "Did not move" : "Not moved yet"}
                  </b>
                </p>
                <div className="flex items-center gap-3">
                  <div className="relative h-5 flex-1" role="img" aria-label={`${me.settings.leaves[decision.leaf]} went from ${from}% to ${to}%`}>
                    <span className="absolute inset-x-0 top-1/2 h-px bg-border" />
                    <span
                      className="absolute top-1/2 h-1 -translate-y-1/2 rounded-full bg-primary/35"
                      style={{ left: `${Math.min(from, to)}%`, width: `${Math.abs(moved)}%` }}
                    />
                    <span className="absolute top-1/2 size-3 -translate-1/2 rounded-full bg-context ring-2 ring-card" style={{ left: `${from}%` }} />
                    <span className="absolute top-1/2 size-3.5 -translate-1/2 rounded-full bg-primary ring-2 ring-card" style={{ left: `${to}%` }} />
                  </div>
                  <span className="w-24 text-right text-sm whitespace-nowrap tabular-nums">
                    {from}% to <b>{to}%</b>
                  </span>
                  {!decision.closed_at && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={close.isPending}
                      onClick={() => close.mutate({ path: `/decisions/${decision.id}/close` })}
                    >
                      Close
                    </Button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      </CardContent>
    </Card>
  )
}

export function Overview() {
  const me = useMe()
  const { fn } = useScope()
  const { data: facts } = useSuspenseQuery(insightQuery(fn))
  const news = useLive()
  const [open, setOpen] = useState<CellId | null>(null)
  const { counts, overdue } = facts
  const search = fn ? `?function=${fn}` : ""
  return (
    <>
      <h1 className="sr-only">Overview</h1>
      <div className="grid gap-5 *:min-w-0 xl:grid-cols-3">
        <DecideCard key={fn} facts={facts} onOpen={setOpen} />
        <TeamClover facts={facts} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <InboxTile
          to={`/admin/people${search}`}
          icon={UsersIcon}
          value={`${counts.active} of ${counts.people}`}
          label="active this week"
          picture={counts.people <= 90 ? <PeopleDots active={counts.active} people={counts.people} /> : undefined}
        />
        <InboxTile
          to={`/admin/checks${search}`}
          icon={ClipboardCheckIcon}
          value={counts.waiting}
          label="field tasks wait for a lead"
          urgent={counts.waiting > 0}
        />
        <InboxTile
          to={`/admin/feedback${search}`}
          icon={MessageCircleQuestionIcon}
          value={counts.voices}
          label="notes without an answer"
          urgent={counts.voices > 0}
        />
        <InboxTile
          to="/admin/content"
          icon={FileClockIcon}
          value={overdue.length}
          label={overdue.length === 1 ? `course to check: ${overdue[0].title}` : "courses past their check date"}
          urgent={overdue.length > 0}
        />
      </div>
      <div className="grid items-start gap-5 *:min-w-0 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>Where every function stands</CardTitle>
            <CardDescription>
              <CloverKey labels={me.settings.leaves} className="pt-1" />
            </CardDescription>
            <CardAction>
              <ButtonLink to={`/admin/map${search}`} variant="outline">
                Skill map
              </ButtonLink>
            </CardAction>
          </CardHeader>
          <CardContent>
            <SkillMatrix overview={facts} onOpen={setOpen} />
          </CardContent>
        </Card>
        <Card className="xl:sticky xl:top-20">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <RadioIcon className="size-4 text-primary" /> Live
            </CardTitle>
            <CardDescription>Wrong answers never show a name.</CardDescription>
          </CardHeader>
          <CardContent
            tabIndex={0}
            role="region"
            aria-label="Live feed"
            className="max-h-[29.5rem] overflow-y-auto outline-none focus-visible:ring-3 focus-visible:ring-ring"
          >
            {news.length > 0 ? (
              <LiveFeed key={fn} items={news} />
            ) : (
              <p className="text-sm text-muted-foreground">Nothing yet. Invite members with the button at the top.</p>
            )}
          </CardContent>
        </Card>
      </div>
      <div className="grid items-start gap-5 *:min-w-0 lg:grid-cols-2 xl:grid-cols-3">
        <Activity facts={facts} />
        <Ahead facts={facts} />
        <Decisions facts={facts} />
      </div>
      {overdue.length > 1 && (
        <p className="text-sm text-muted-foreground">
          Past the check date: {overdue.map((course) => `${course.title} (${course.owner})`).join(", ")}. {count(overdue.length, "course")} in all.
        </p>
      )}
      <CellSheet id={open} overview={facts} onClose={() => setOpen(null)} />
    </>
  )
}
