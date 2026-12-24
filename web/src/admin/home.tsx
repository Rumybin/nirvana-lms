import { useSuspenseQuery } from "@tanstack/react-query"
import { cn } from "cn"
import { ActivityIcon, CheckIcon, ChevronLeftIcon, ChevronRightIcon, FlagIcon, GaugeIcon, ZapIcon } from "lucide-react"
import { useState, type ReactNode } from "react"
import { Link, useSearchParams } from "react-router"
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts"

import { AssignDialog } from "@/admin/assign"
import { CellSheet } from "@/admin/cell-sheet"
import { PlanBars } from "@/admin/evidence"
import { LiveFeed, useLive } from "@/admin/live"
import type { CellId } from "@/admin/matrix"
import { causes, sharesOf, sumCells, useSave, useScope } from "@/admin/parts"
import { Results } from "@/admin/results"
import { TopBar } from "@/admin/top-bar"
import { CalendarIcon, InboxIcon, Scene, StepIcon } from "@/components/art"
import { Segments } from "@/components/chips"
import { CloverGlyph } from "@/components/clover"
import { FunctionMark } from "@/components/function-mark"
import { Nothing } from "@/components/states"
import { Button } from "@/components/ui/button"
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart"
import { insightQuery, leafOrder, type Decision, type Finding, type Leaf, type Overview as Facts } from "@/lib/api"
import { day, percent } from "@/lib/format"
import { useMe } from "@/lib/me"

const sameThing = (finding: Finding, decision: Decision) =>
  !decision.closed_at &&
  decision.skill_id === finding.skill_id &&
  (decision.function_id ?? "") === finding.function_id &&
  decision.cause === finding.cause

const corner: Record<Leaf, string> = {
  understand: "top-0 left-0",
  remember: "top-0 right-0",
  apply: "right-0 bottom-0",
  proven: "bottom-0 left-0",
}

type Sum = ReturnType<typeof sumCells>

/** One skill as a big clover: how many people reached each leaf, and where they stop. */
function StepClover({ sum, stop }: { sum: Sum; stop?: Leaf }) {
  const { settings } = useMe()
  return (
    <div className="relative mx-auto aspect-5/4 w-full max-w-104 max-md:hidden">
      <CloverGlyph leaves={sharesOf(sum)} stop={stop} tone="dark" className="absolute inset-0 m-auto size-[78%]" />
      {leafOrder.map((leaf) => (
        <span
          key={leaf}
          className={cn(
            "absolute flex w-24 flex-col items-center rounded-2xl py-2 text-center",
            corner[leaf],
            leaf === stop ? "bg-wait-soft text-wait shadow-lg" : "text-paper"
          )}
        >
          <StepIcon leaf={leaf} className="size-7" />
          <span className="font-heading text-2xl leading-tight font-extrabold tabular-nums">
            {sum[leaf]}
            <span className="text-sm">/{sum.people}</span>
          </span>
          <span className="text-xs font-bold">{settings.leaves[leaf]}</span>
        </span>
      ))}
    </div>
  )
}

/** The same four numbers in one row, for a phone. */
function StepRow({ sum, stop }: { sum: Sum; stop?: Leaf }) {
  const { settings } = useMe()
  return (
    <ul className="-mx-1 grid grid-cols-4 md:hidden">
      {leafOrder.map((leaf) => (
        <li
          key={leaf}
          className={cn("flex flex-col items-center gap-0.5 rounded-xl py-2 text-center", leaf === stop ? "bg-wait-soft text-wait" : "text-paper")}
        >
          <span className="flex items-center gap-1.5 font-heading text-lg leading-tight font-extrabold tabular-nums">
            <StepIcon leaf={leaf} className="size-5" /> {sum[leaf]}
          </span>
          <span className="text-xs font-bold">{settings.leaves[leaf]}</span>
        </li>
      ))}
    </ul>
  )
}

function DecideCard({ facts, onOpen }: { facts: Facts; onOpen: (id: CellId) => void }) {
  const [picked, setPicked] = useState<number | null>(null)
  const [assigning, setAssigning] = useState(false)
  const isAssigned = (finding: Finding) => facts.decisions.some((decision) => sameThing(finding, decision))
  const waiting = facts.top.findIndex((finding) => !isAssigned(finding))
  const at = Math.min(picked ?? Math.max(waiting, 0), facts.top.length - 1)
  const finding = facts.top[at]
  if (!finding) {
    return (
      <section className="flex flex-col items-center justify-center gap-3 rounded-3xl p-8 text-center scene">
        <Scene name="rest" className="max-w-72" />
        <h2 className="text-3xl">Nothing to decide</h2>
      </section>
    )
  }
  const skill = facts.skills.find((item) => item.id === finding.skill_id)
  const cells = facts.cells.filter((cell) => cell.skill_id === finding.skill_id && (!finding.function_id || cell.function_id === finding.function_id))
  const { icon: Icon, label } = causes[finding.cause]
  const sum = sumCells(cells)
  const isTraining = finding.cause !== "process"
  const turn = (step: number) => setPicked((at + step + facts.top.length) % facts.top.length)
  return (
    <section aria-labelledby="decide" className="flex min-w-0 flex-col gap-4 rounded-3xl p-5 scene md:gap-5 md:p-7">
      <div className="flex items-center justify-between gap-2">
        <span className="flex h-9 min-w-0 items-center gap-2 rounded-full bg-wait-soft pr-4 pl-3 text-sm font-bold text-wait md:text-base">
          <Icon className="size-5 shrink-0" /> <span className="truncate">{label}</span>
        </span>
        {facts.top.length > 1 && (
          <span className="flex shrink-0 items-center">
            <Button variant="glass" size="icon-lg" className="size-10 rounded-full" aria-label="Problem before" onClick={() => turn(-1)}>
              <ChevronLeftIcon />
            </Button>
            <span className="w-10 text-center text-sm font-bold tabular-nums">
              {at + 1}/{facts.top.length}
            </span>
            <Button variant="glass" size="icon-lg" className="size-10 rounded-full" aria-label="Next problem" onClick={() => turn(1)}>
              <ChevronRightIcon />
            </Button>
          </span>
        )}
      </div>
      <div
        key={at}
        className="grid flex-1 animate-in items-center gap-7 duration-300 ease-out fade-in slide-in-from-right-2 md:grid-cols-[1fr_1.05fr]"
      >
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-4">
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <FunctionMark id={finding.function_id || null} className="text-base text-petal [&_svg]:size-5" />
              <h2 id="decide" className="text-2xl leading-[1.12] md:text-3xl lg:text-4xl">
                {skill?.name}
              </h2>
            </div>
            {isTraining && <CloverGlyph leaves={sharesOf(sum)} stop={finding.leaf} tone="dark" className="size-26 shrink-0 md:hidden" />}
          </div>
          {isTraining && <StepRow sum={sum} stop={finding.leaf} />}
          <p className="max-w-md text-paper/90 md:text-lg">{finding.action}</p>
          <div className="flex w-full flex-wrap gap-2 md:mt-1">
            {isAssigned(finding) ? (
              <span className="flex h-13 items-center justify-center gap-2 rounded-xl bg-white/15 px-5 text-lg font-bold max-sm:flex-1">
                <CheckIcon className="size-5" /> Assigned
              </span>
            ) : (
              <Button variant="paper" size="xl" className="h-13 px-7 text-lg max-sm:flex-1" onClick={() => setAssigning(true)}>
                Assign
              </Button>
            )}
            <Button
              variant="glass"
              size="xl"
              className="h-13 text-base max-sm:flex-1"
              onClick={() => onOpen({ skill: finding.skill_id, fn: finding.function_id })}
            >
              See the people
            </Button>
          </div>
        </div>
        {isTraining ? (
          <StepClover sum={sum} stop={finding.leaf} />
        ) : (
          <div className="rounded-2xl p-5 sheet">
            <PlanBars results={facts.results} functionId={finding.function_id} />
          </div>
        )}
      </div>
      <AssignDialog finding={finding} open={assigning} onOpenChange={setAssigning} />
    </section>
  )
}

function Tile({ to, icon, value, label, urgent }: { to: string; icon: ReactNode; value: ReactNode; label: string; urgent?: boolean }) {
  return (
    <Link
      to={to}
      className="flex items-center gap-3.5 rounded-2xl bg-card p-4 shadow-sm ring-1 ring-foreground/6 transition-[box-shadow,scale] duration-200 ease-out outline-none hover:ring-ring focus-visible:ring-3 focus-visible:ring-ring active:scale-98 lg:max-[88rem]:gap-2.5 lg:max-[88rem]:p-3"
    >
      <span
        className={cn(
          "grid size-12 shrink-0 place-items-center rounded-full lg:max-[88rem]:size-10",
          urgent ? "bg-wait-soft text-wait" : "bg-accent text-primary"
        )}
      >
        {icon}
      </span>
      <span className="min-w-0">
        <span className="block font-heading text-2xl leading-none font-extrabold whitespace-nowrap tabular-nums">{value}</span>
        <span className="line-clamp-2 pt-1 text-sm leading-tight font-bold text-muted-foreground">{label}</span>
      </span>
    </Link>
  )
}

/** One dot for each person. Filled dots learned something this week. */
function PeopleDots({ active, people }: { active: number; people: number }) {
  const shown = Math.min(people, 25)
  const on = Math.round((active / Math.max(people, 1)) * shown)
  return (
    <span className="grid grid-cols-5 gap-[3px]" aria-hidden>
      {Array.from({ length: shown }, (_, i) => (
        <span key={i} className={cn("size-1 rounded-full", i < on ? "bg-primary" : "bg-silver")} />
      ))}
    </span>
  )
}

function Now({ facts, onOpen }: { facts: Facts; onOpen: (id: CellId) => void }) {
  const { fn } = useScope()
  const news = useLive()
  const { counts, peaks } = facts
  const search = fn ? `function=${fn}` : ""
  const next = peaks[0]
  return (
    <div className="grid flex-1 gap-5 *:min-w-0 xl:grid-cols-[minmax(0,1fr)_21rem]">
      <div className="flex flex-col gap-5 *:first:flex-1">
        <DecideCard key={fn} facts={facts} onOpen={onOpen} />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Tile
            to={`/admin/inbox?tab=proof&${search}`}
            icon={<StepIcon leaf="proven" />}
            value={counts.waiting}
            label="Proof"
            urgent={counts.waiting > 0}
          />
          <Tile to={`/admin/inbox?tab=notes&${search}`} icon={<InboxIcon />} value={counts.voices} label="Notes" urgent={counts.voices > 0} />
          <Tile
            to={`/admin/people?${search}`}
            icon={<PeopleDots active={counts.active} people={counts.people} />}
            value={
              <>
                {counts.active}
                <span className="text-base text-muted-foreground">/{counts.people}</span>
              </>
            }
            label="Active"
          />
          <Tile
            to="/admin/calendar"
            icon={<CalendarIcon />}
            value={
              next && next.days > 0 ? (
                <>
                  {next.days} <span className="text-base text-muted-foreground">{next.days === 1 ? "day" : "days"}</span>
                </>
              ) : next ? (
                "Now"
              ) : (
                "0"
              )
            }
            label={next?.title ?? "Events"}
          />
        </div>
      </div>
      <section aria-labelledby="live" className="flex min-h-80 flex-col rounded-3xl bg-card p-4 shadow-sm ring-1 ring-foreground/6 xl:min-h-0">
        <h2 id="live" className="flex items-center gap-2.5 px-1 pb-2 text-lg">
          <span className="relative flex size-2.5">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-primary opacity-50" />
            <span className="relative inline-flex size-2.5 rounded-full bg-primary" />
          </span>
          Live
        </h2>
        <div
          tabIndex={0}
          role="region"
          aria-label="Live feed"
          className="relative min-h-0 flex-1 overflow-y-auto rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring max-xl:max-h-96"
        >
          <div className="xl:absolute xl:inset-0">
            {news.length > 0 ? <LiveFeed key={fn} items={news} /> : <p className="p-1 text-muted-foreground">Quiet for now.</p>}
          </div>
        </div>
      </section>
    </div>
  )
}

/** What was decided, and how far the leaf moved since that day. */
function Decisions({ facts }: { facts: Facts }) {
  const { settings } = useMe()
  const close = useSave({ done: "Closed" })
  if (facts.decisions.length === 0) return <Nothing icon={FlagIcon} title="No decisions yet" />
  const list = [...facts.decisions].sort((a, b) => Number(Boolean(a.closed_at)) - Number(Boolean(b.closed_at)))
  const shareNow = (decision: Decision) => {
    const sum = sumCells(
      facts.cells.filter((cell) => cell.skill_id === decision.skill_id && (!decision.function_id || cell.function_id === decision.function_id))
    )
    return sum.people ? sum[decision.leaf] / sum.people : decision.share_before
  }
  return (
    <ul className="grid gap-4 lg:grid-cols-2">
      {list.map((decision) => {
        const from = percent(decision.share_before)
        const to = percent(decision.share_after ?? shareNow(decision))
        const moved = to - from
        return (
          <li key={decision.id} className="flex flex-col gap-4 rounded-3xl bg-card p-5 shadow-sm ring-1 ring-foreground/6">
            <div className="flex items-start gap-3">
              <span className="grid size-12 shrink-0 place-items-center rounded-full bg-accent text-primary">
                <StepIcon leaf={decision.leaf} className="size-7" />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="text-lg leading-tight">{facts.skills.find((skill) => skill.id === decision.skill_id)?.name}</h2>
                <p className="pt-1 text-muted-foreground">{decision.action}</p>
              </div>
              <b className={cn("shrink-0 font-heading text-2xl tabular-nums", moved > 0 ? "text-good" : "text-wait")}>
                {moved > 0 && "+"}
                {moved}
              </b>
            </div>
            <div className="flex items-center gap-3 text-sm font-bold tabular-nums">
              <span className="text-muted-foreground">{from}%</span>
              <div className="relative h-6 flex-1" role="img" aria-label={`${settings.leaves[decision.leaf]} went from ${from}% to ${to}%`}>
                <span className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-secondary" />
                <span
                  className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-primary/40"
                  style={{ left: `${Math.min(from, to)}%`, width: `${Math.abs(moved)}%` }}
                />
                <span className="absolute top-1/2 size-4 -translate-1/2 rounded-full bg-context ring-3 ring-card" style={{ left: `${from}%` }} />
                <span className="absolute top-1/2 size-5 -translate-1/2 rounded-full bg-primary ring-3 ring-card" style={{ left: `${to}%` }} />
              </div>
              <span className="text-lg">{to}%</span>
            </div>
            <div className="mt-auto flex items-center gap-3 text-sm font-bold text-muted-foreground">
              <FunctionMark id={decision.function_id} className="text-foreground" />
              <span className="min-w-0 truncate">{decision.owner}</span>
              {decision.closed_at ? (
                <span className="ml-auto flex h-9 items-center gap-1.5 text-good">
                  <CheckIcon className="size-4 stroke-3" /> Closed
                </span>
              ) : (
                <>
                  {decision.due_on && <span className="ml-auto shrink-0">{day(decision.due_on)}</span>}
                  <Button
                    variant="outline"
                    className={cn("h-9", !decision.due_on && "ml-auto")}
                    disabled={close.isPending}
                    onClick={() => close.mutate({ path: `/decisions/${decision.id}/close` })}
                  >
                    Close
                  </Button>
                </>
              )}
            </div>
          </li>
        )
      })}
    </ul>
  )
}

function Activity({ facts }: { facts: Facts }) {
  const days = facts.days.map((item) => ({ ...item, again: item.answers - item.right, label: day(item.day) }))
  const sum = (field: "answers" | "right" | "reviews") => days.reduce((total, item) => total + item[field], 0)
  const chart = "aspect-auto h-64 w-full"
  const axes = (
    <>
      <CartesianGrid vertical={false} />
      <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={6} interval={6} />
      <YAxis width={28} tickLine={false} axisLine={false} allowDecimals={false} tickCount={3} />
    </>
  )
  return (
    <div className="grid gap-5 *:min-w-0 lg:grid-cols-2">
      <figure className="flex flex-col gap-4 rounded-3xl bg-card p-5 shadow-sm ring-1 ring-foreground/6">
        <figcaption className="flex items-end justify-between">
          <h2 className="text-xl">Answers a day</h2>
          <span className="font-heading text-3xl leading-none font-extrabold tabular-nums">
            {percent(sum("right"), sum("answers"))}% <span className="font-sans text-sm font-bold text-muted-foreground">right at once</span>
          </span>
        </figcaption>
        <ChartContainer
          config={{ right: { label: "Right at once", color: "var(--primary)" }, again: { label: "Another try", color: "var(--context)" } }}
          className={chart}
        >
          <BarChart data={days} margin={{ top: 6, right: 0, bottom: 0, left: 0 }} barCategoryGap={2} accessibilityLayer>
            {axes}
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
      <figure className="flex flex-col gap-4 rounded-3xl bg-card p-5 shadow-sm ring-1 ring-foreground/6">
        <figcaption className="flex items-end justify-between">
          <h2 className="text-xl">Cards a day</h2>
          <span className="font-heading text-3xl leading-none font-extrabold tabular-nums">{sum("reviews")}</span>
        </figcaption>
        <ChartContainer config={{ reviews: { label: "Cards", color: "var(--primary)" } }} className={chart}>
          <BarChart data={days} margin={{ top: 6, right: 0, bottom: 0, left: 0 }} barCategoryGap={2} accessibilityLayer>
            {axes}
            <ChartTooltip content={<ChartTooltipContent />} />
            <Bar isAnimationActive={false} dataKey="reviews" fill="var(--color-reviews)" radius={[3, 3, 0, 0]} />
          </BarChart>
        </ChartContainer>
      </figure>
    </div>
  )
}

export function Home() {
  const { person } = useMe()
  const { fn } = useScope()
  const { data: facts } = useSuspenseQuery(insightQuery(fn))
  const [params, setParams] = useSearchParams()
  const [cell, setCell] = useState<CellId | null>(null)
  const view = params.get("view") ?? "now"
  const views = [
    { value: "now", label: "Now", icon: <ZapIcon /> },
    { value: "decisions", label: "Decisions", icon: <FlagIcon /> },
    ...(person.role === "admin" ? [{ value: "results", label: "Results", icon: <GaugeIcon /> }] : []),
    { value: "activity", label: "Activity", icon: <ActivityIcon /> },
  ]
  const show = (value: string) =>
    setParams(
      (old) => {
        if (value === "now") old.delete("view")
        else old.set("view", value)
        return old
      },
      { replace: true }
    )
  return (
    <>
      <TopBar title="Home" scoped />
      <Segments label="View" value={view} onChange={show} options={views} />
      {view === "now" && <Now facts={facts} onOpen={setCell} />}
      {view === "decisions" && <Decisions facts={facts} />}
      {view === "results" && <Results />}
      {view === "activity" && <Activity facts={facts} />}
      <CellSheet id={cell} overview={facts} onClose={() => setCell(null)} />
    </>
  )
}
