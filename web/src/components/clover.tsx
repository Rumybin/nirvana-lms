import { cn } from "cn"
import type { ComponentProps } from "react"

import { leafOrder, type Leaf } from "@/lib/api"

export const leafPath = "M0 0C-5-9-21-12-22-25-23-35-9-38 0-28 9-38 23-35 22-25 21-12 5-9 0 0Z"

// Clockwise from the top left, the order in which a skill grows.
const turns: Record<Leaf, number> = { understand: 315, remember: 45, apply: 135, proven: 225 }

/** The site mark. */
export function CloverMark({ className, ...props }: ComponentProps<"svg">) {
  return (
    <svg viewBox="-42 -42 84 84" fill="currentColor" aria-hidden className={cn("size-6", className)} {...props}>
      {leafOrder.map((leaf) => (
        <path key={leaf} d={leafPath} transform={`rotate(${turns[leaf]}) translate(0 -1.5)`} />
      ))}
    </svg>
  )
}

/** Four leaves that grow with the share of people, or fill for one person. */
export function CloverGlyph({
  leaves,
  stop,
  tone = "light",
  className,
  ...props
}: ComponentProps<"svg"> & { leaves: Record<Leaf, number>; stop?: Leaf; tone?: "light" | "dark" }) {
  return (
    <svg viewBox="-42 -42 84 84" aria-hidden className={cn("size-9 overflow-visible", className)} {...props}>
      {leafOrder.map((leaf) => {
        const share = Math.max(0, Math.min(1, leaves[leaf]))
        return (
          <g key={leaf} transform={`rotate(${turns[leaf]}) translate(0 -1.5)`}>
            <path
              d={leafPath}
              className={cn(tone === "dark" ? "fill-white/15" : "fill-leaf-empty", stop === leaf && "fill-wait-soft stroke-wait-line stroke-[3.5]")}
            />
            <path
              d={leafPath}
              className={cn("leaf", tone === "dark" ? "fill-paper" : "fill-primary")}
              style={{ transform: `scale(${Math.sqrt(share) * (stop === leaf ? 0.9 : 1)})` }}
            />
          </g>
        )
      })}
    </svg>
  )
}

/** Shows which leaf is which. */
export function CloverKey({ labels, className }: { labels: Record<Leaf, string>; className?: string }) {
  return (
    <ul className={cn("flex flex-wrap gap-x-4 gap-y-1.5 text-sm text-muted-foreground", className)}>
      {leafOrder.map((leaf) => (
        <li key={leaf} className="flex items-center gap-1.5">
          <CloverGlyph className="size-5" leaves={{ understand: 0, remember: 0, apply: 0, proven: 0, [leaf]: 1 }} />
          {labels[leaf]}
        </li>
      ))}
    </ul>
  )
}
