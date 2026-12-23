import { useMutation } from "@tanstack/react-query"
import { cn } from "cn"
import {
  CheckIcon,
  CircleDashedIcon,
  CircleHelpIcon,
  ClipboardXIcon,
  ClockIcon,
  EyeOffIcon,
  FootprintsIcon,
  HourglassIcon,
  SproutIcon,
  UsersIcon,
  WorkflowIcon,
  type LucideIcon,
} from "lucide-react"
import type { ReactNode } from "react"
import { useSearchParams } from "react-router"

import { Badge } from "@/components/ui/badge"
import { toast } from "@/components/ui/toast"
import { api, leafOrder, queryClient, refresh, save, type Cause, type Cell, type Leaf } from "@/lib/api"
import { percent } from "@/lib/format"
import { useMe } from "@/lib/me"

export const causes: Record<Cause, { label: string; icon: LucideIcon }> = {
  empty: { label: "Not needed here", icon: CircleDashedIcon },
  start: { label: "Not opened yet", icon: EyeOffIcon },
  lesson: { label: "Lesson is not clear", icon: CircleHelpIcon },
  context: { label: "Needs its own example", icon: UsersIcon },
  fades: { label: "Forgetting", icon: HourglassIcon },
  notask: { label: "No field task", icon: ClipboardXIcon },
  practice: { label: "Known, not used", icon: FootprintsIcon },
  check: { label: "Waiting for a lead", icon: ClockIcon },
  process: { label: "Not a training problem", icon: WorkflowIcon },
  track: { label: "Growing", icon: SproutIcon },
  ready: { label: "Ready", icon: CheckIcon },
}

export const needsDecision = (cause: Cause) => !["empty", "track", "ready"].includes(cause)

export function CauseBadge({ cause, className }: { cause: Cause; className?: string }) {
  const { label, icon: Icon } = causes[cause]
  return (
    <Badge className={cn(needsDecision(cause) ? "bg-wait-soft text-wait" : "bg-good-soft text-good", className)}>
      <Icon data-icon="inline-start" /> {label}
    </Badge>
  )
}

export function PageHead({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="flex max-w-2xl flex-col gap-1">
        <h1 className="text-2xl md:text-3xl">{title}</h1>
        {children && <p className="text-muted-foreground">{children}</p>}
      </div>
      {action && <div className="flex flex-wrap items-center gap-2">{action}</div>}
    </div>
  )
}

/** The function an admin looks at. A lead always looks at their own. */
export function useScope() {
  const { person } = useMe()
  const [params, setParams] = useSearchParams()
  const fixed = person.role !== "admin"
  return {
    fixed,
    fn: fixed ? person.function_id : (params.get("function") ?? ""),
    setFn: (id: string) =>
      setParams(
        (old) => {
          if (id) old.set("function", id)
          else old.delete("function")
          return old
        },
        { replace: true }
      ),
  }
}

export function sumCells(cells: Cell[]) {
  const sum = { people: 0, started: 0, testable: 0, understand: 0, remember: 0, apply: 0, proven: 0 }
  for (const cell of cells) for (const name of Object.keys(sum) as (keyof typeof sum)[]) sum[name] += cell[name]
  return sum
}

export const sharesOf = (cell: Pick<Cell, "people" | Leaf>) =>
  Object.fromEntries(leafOrder.map((leaf) => [leaf, cell.people ? cell[leaf] / cell.people : 0])) as Record<Leaf, number>

/** Bars that share one scale, with the number written next to each. */
export function Bars({
  rows,
  className,
}: {
  rows: { label: ReactNode; value: number; most: number; note?: ReactNode; tone?: "main" | "context" | "wait" }[]
  className?: string
}) {
  return (
    <dl className={cn("grid grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-2.5 text-sm", className)}>
      {rows.map((row, i) => (
        <div key={i} className="contents">
          <dt className="max-w-48 leading-tight">{row.label}</dt>
          <dd className="h-5 overflow-hidden rounded-sm bg-muted">
            <span
              className={cn(
                "block h-full rounded-r-sm transition-[width] duration-700 ease-out",
                row.tone === "context" ? "bg-context" : row.tone === "wait" ? "bg-wait-line" : "bg-primary"
              )}
              style={{ width: `${Math.min(100, percent(row.value, row.most))}%` }}
            />
          </dd>
          <dd className="min-w-10 text-right font-bold tabular-nums">{row.note ?? row.value}</dd>
        </div>
      ))}
    </dl>
  )
}

type Change = { path: string; method?: string; body?: unknown }

/** Saves a change, refreshes every page that shows it, and offers a way back. */
export function useSave<T = unknown>({ done = "Saved", quiet = false, onDone }: { done?: string; quiet?: boolean; onDone?: (data: T) => void } = {}) {
  return useMutation({
    mutationFn: ({ path, method = "POST", body = {} }: Change) => save<T>(`/admin${path}`, method, body),
    onSuccess: async ({ data, change }) => {
      onDone?.(data)
      if (!quiet) {
        toast.add({
          title: done,
          type: "success",
          actionProps: change ? { children: "Undo", onClick: () => void undo(change) } : undefined,
        })
      }
      await Promise.all([refresh(), queryClient.invalidateQueries({ queryKey: ["me"] })])
    },
    onError: (error) => toast.add({ title: "Not saved", description: error.message, type: "error" }),
  })
}

export async function undo(change: string) {
  try {
    await api(`/admin/changes/${change}/undo`, "POST", {})
    toast.add({ title: "Put back", type: "success" })
    await Promise.all([refresh(), queryClient.invalidateQueries({ queryKey: ["me"] })])
  } catch (error) {
    toast.add({ title: "Could not undo", description: (error as Error).message, type: "error" })
  }
}
