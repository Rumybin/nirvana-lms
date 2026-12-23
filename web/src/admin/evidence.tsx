import { useQuery } from "@tanstack/react-query"
import { CheckIcon } from "lucide-react"
import { CartesianGrid, Line, LineChart, ReferenceLine, XAxis, YAxis } from "recharts"

import { Bars, sumCells } from "@/admin/parts"
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart"
import { Skeleton } from "@/components/ui/skeleton"
import { cellQuery, leafOrder, type CellDetail, type Finding, type Overview } from "@/lib/api"
import { percent } from "@/lib/format"
import { functionCode, useMe } from "@/lib/me"

const gaps: Record<number, string> = { 0: "Same day", 1: "1 to 5 days", 6: "6 to 10", 11: "11 to 15", 16: "16 or more" }

export function ForgettingCurve({ curve }: { curve: CellDetail["curve"] }) {
  const { settings } = useMe()
  const goal = percent(settings.remember_at)
  const data = curve
    .filter((point) => point.total > 0)
    .map((point) => ({ gap: gaps[point.from], known: percent(point.known, point.total), total: point.total }))
  if (data.length < 2)
    return <p className="text-sm text-muted-foreground">Not enough card answers yet. This line needs answers from at least two different days.</p>
  return (
    <ChartContainer config={{ known: { label: "Still known", color: "var(--primary)" } }} className="aspect-auto h-48 w-full">
      <LineChart data={data} margin={{ top: 18, right: 24, bottom: 0, left: 0 }} accessibilityLayer>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="gap" tickLine={false} axisLine={false} tickMargin={8} padding={{ left: 14, right: 14 }} />
        <YAxis domain={[0, 100]} ticks={[0, 50, 100]} tickFormatter={(value) => `${value}%`} width={40} tickLine={false} axisLine={false} />
        <ReferenceLine
          y={goal}
          stroke="var(--context)"
          strokeDasharray="4 4"
          label={{ value: `Goal ${goal}%`, position: "insideTopRight", fontSize: 12, fill: "var(--muted-foreground)" }}
        />
        <ChartTooltip content={<ChartTooltipContent formatter={(value, _, item) => `${value}% known, ${item.payload.total} answers`} />} />
        <Line
          isAnimationActive={false}
          dataKey="known"
          type="monotone"
          stroke="var(--color-known)"
          strokeWidth={2.5}
          dot={{ r: 5, fill: "var(--color-known)", stroke: "var(--card)", strokeWidth: 2 }}
          activeDot={{ r: 7 }}
        />
      </LineChart>
    </ChartContainer>
  )
}

type Answers = Pick<Overview["items"][number], "prompt" | "options" | "answer" | "choices" | "people" | "sure_wrong">

export function AnswerBars({ item }: { item: Answers }) {
  return (
    <figure className="flex flex-col gap-3">
      <figcaption className="leading-snug font-bold">{item.prompt}</figcaption>
      <Bars
        rows={item.options.map((option) => ({
          label: (
            <span className="flex items-start gap-1.5">
              {option.key === item.answer ? (
                <CheckIcon className="mt-px size-4 shrink-0 text-good" aria-label="Right answer" />
              ) : (
                <span className="w-4 shrink-0 text-center font-bold">{option.key}</span>
              )}
              {option.text}
            </span>
          ),
          value: item.choices?.[option.key] ?? 0,
          most: item.people,
          tone: option.key === item.answer ? "main" : "context",
        }))}
      />
      <p className="text-sm text-muted-foreground">
        First answers of {item.people} people. {item.sure_wrong > 0 && `${item.sure_wrong} ${item.sure_wrong === 1 ? "was" : "were"} sure and wrong.`}
      </p>
    </figure>
  )
}

export function PlanBars({ results, functionId }: { results: Overview["results"]; functionId: string }) {
  const me = useMe()
  const rows = me.stages.flatMap((stage) => {
    const row = results.find((item) => item.function_id === functionId && item.stage_id === stage.id)
    return row && row.plan > 0 ? [{ stage: stage.name, ...row }] : []
  })
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">Add this month's results on the Data page to see them here.</p>
  return (
    <Bars
      rows={rows.map((row) => ({
        label: row.stage,
        value: row.actual,
        most: row.plan,
        note: `${row.actual} of ${row.plan}`,
        tone: row.actual / row.plan < 0.7 ? "wait" : "main",
      }))}
    />
  )
}

export function LeafBars({ cells }: { cells: Overview["cells"] }) {
  const { settings } = useMe()
  const sum = sumCells(cells)
  const bar = (label: string, value: number) => ({ label, value, most: sum.people, note: `${value} of ${sum.people}` })
  return <Bars rows={[{ ...bar("Opened it", sum.started), tone: "context" }, ...leafOrder.map((leaf) => bar(settings.leaves[leaf], sum[leaf]))]} />
}

/** Shows the numbers behind a finding, in the form that fits its cause. */
export function Evidence({ finding, overview }: { finding: Finding; overview: Overview }) {
  const me = useMe()
  const cells = overview.cells.filter(
    (cell) => cell.skill_id === finding.skill_id && (!finding.function_id || cell.function_id === finding.function_id)
  )
  const detail = useQuery({ ...cellQuery(finding.skill_id, finding.function_id), enabled: finding.cause === "fades" })
  if (finding.cause === "fades") {
    return (
      <figure className="flex flex-col gap-2">
        <figcaption className="font-bold">Cards still known, by days since the last look</figcaption>
        {detail.data ? <ForgettingCurve curve={detail.data.curve} /> : <Skeleton className="h-48 w-full" />}
      </figure>
    )
  }
  if (finding.cause === "lesson" || finding.cause === "context") {
    const items = overview.items.filter((item) => item.skill_id === finding.skill_id && item.people > 0)
    const hardest = items.sort((a, b) => a.right / a.people - b.right / b.people)[0]
    if (hardest) return <AnswerBars item={hardest} />
  }
  if (finding.cause === "process") {
    return (
      <figure className="flex flex-col gap-3">
        <figcaption className="font-bold">{functionCode(me, finding.function_id)} against plan this month</figcaption>
        <PlanBars results={overview.results} functionId={finding.function_id} />
      </figure>
    )
  }
  return (
    <figure className="flex flex-col gap-3">
      <figcaption className="font-bold">Where people are with this skill</figcaption>
      <LeafBars cells={cells} />
    </figure>
  )
}
