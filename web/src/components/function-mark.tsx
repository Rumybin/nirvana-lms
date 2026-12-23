import { cn } from "cn"
import {
  BriefcaseBusinessIcon,
  Building2Icon,
  HandshakeIcon,
  HeartHandshakeIcon,
  MegaphoneIcon,
  PlaneLandingIcon,
  PlaneTakeoffIcon,
  ScaleIcon,
  SproutIcon,
  UsersRoundIcon,
  type LucideIcon,
} from "lucide-react"

import { functionCode, useMe } from "@/lib/me"

// Admins can rename functions, so an unknown code falls back to its first letters.
const marks: [RegExp, LucideIcon][] = [
  [/^ogv/i, PlaneTakeoffIcon],
  [/^igv/i, PlaneLandingIcon],
  [/^[oi]gt/i, BriefcaseBusinessIcon],
  [/^(bm|bmo|ops|mkt)/i, MegaphoneIcon],
  [/^ewa/i, HeartHandshakeIcon],
  [/^er$/i, Building2Icon],
  [/^bd/i, HandshakeIcon],
  [/^(fgl|fin|legal)/i, ScaleIcon],
  [/^(tim|tm|ta)/i, SproutIcon],
]

export function FunctionIcon({ code, className }: { code: string; className?: string }) {
  if (code === "Everyone") return <UsersRoundIcon className={cn("size-5", className)} />
  const Icon = marks.find(([pattern]) => pattern.test(code))?.[1]
  if (Icon) return <Icon className={cn("size-5", className)} />
  return (
    <span className={cn("grid size-5 place-items-center text-[0.65rem] leading-none font-extrabold uppercase", className)}>{code.slice(0, 2)}</span>
  )
}

/** The picture and the short name of a function. */
export function FunctionMark({ id, className }: { id: string | null; className?: string }) {
  const code = functionCode(useMe(), id)
  return (
    <span className={cn("inline-flex w-fit items-center gap-1.5 text-sm font-bold", className)}>
      <FunctionIcon code={code} className="size-4 shrink-0" /> {code}
    </span>
  )
}
