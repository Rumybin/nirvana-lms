import type { ReactNode } from "react"

import { longDay } from "@/lib/format"
import { useMe } from "@/lib/me"

export function SampleStrip({ children }: { children?: ReactNode }) {
  const { workspace } = useMe()
  if (workspace.kind !== "sample" || !workspace.expires_at) return null
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-wait-soft px-4 py-1.5 text-center text-sm text-wait">
      <span>A sample with invented people, yours until {longDay(workspace.expires_at)}.</span>
      {children}
    </div>
  )
}
