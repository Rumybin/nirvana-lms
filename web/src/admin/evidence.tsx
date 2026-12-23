import { CheckIcon } from "lucide-react"
import { CartesianGrid, Line, LineChart, ReferenceLine, XAxis, YAxis } from "recharts"

import { Bars, sumCells } from "@/admin/parts"
import { StepIcon } from "@/components/art"
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart"
import { leafOrder, type CellDetail, type Overview } from "@/lib/api"
import { percent } from "@/lib/format"
import { useMe } from "@/lib/me"

const gaps: Record<number, string> = { 0: "Same day", 1: "1 to 5 days", 6: "6 to 10", 11: "11 to 15", 16: "16 or more" }

export function ForgettingCurve({ curve }: { curve: CellDetail["curve"] }) {
  const { settings } = useMe()
  const goal = percent(settings.remember_at)
  const data = curve
    .filter((point) => point.total > 0)
    .map((point) => ({ gap: gaps[point.from], known: percent(point.known, point.total), total: point.total }))
  if (data.length < 2) return <p className="text-muted-foreground">Not enough card answers yet.</p>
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
      <figcaption className="text-lg leading-snug font-bold">{item.prompt}</figcaption>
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
        {item.people} people{item.sure_wrong > 0 && `, ${item.sure_wrong} sure and wrong`}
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
  if (rows.length === 0) return <p className="text-muted-foreground">No results yet for this month.</p>
  return (
    <Bars
      rows={rows.map((row) => ({
        label: row.stage,
        value: row.actual,
        most: row.plan,
        note: `${row.actual}/${row.plan}`,
        tone: row.actual / row.plan < 0.7 ? "wait" : "main",
      }))}
    />
  )
}

/** How many people reached each leaf. */
export function LeafBars({ cells }: { cells: Overview["cells"] }) {
  const { settings } = useMe()
  const sum = sumCells(cells)
  return (
    <Bars
      rows={leafOrder.map((leaf) => ({
        label: (
          <span className="flex items-center gap-2 font-bold">
            <StepIcon leaf={leaf} className="size-5 text-primary" /> {settings.leaves[leaf]}
          </span>
        ),
        value: sum[leaf],
        most: sum.people,
        note: `${sum[leaf]}/${sum.people}`,
      }))}
    />
  )
}
