import { useQuery } from "@tanstack/react-query"
import { cn } from "cn"
import {
  CheckIcon,
  FlagIcon,
  LayersIcon,
  MessageCircleQuestionIcon,
  RotateCcwIcon,
  ShieldCheckIcon,
  UserPlusIcon,
  type LucideIcon,
} from "lucide-react"
import { useEffect, useRef, useState } from "react"

import { useScope } from "@/admin/parts"
import { pulseQuery, queryClient, type PulseItem } from "@/lib/api"
import { ago, count } from "@/lib/format"

/** Asks for news every few seconds. When something changed, the open page loads its numbers again. */
export function useLive() {
  const { fn } = useScope()
  const { data } = useQuery(pulseQuery(fn))
  const stamp = data?.stamp
  const last = useRef(stamp)
  useEffect(() => {
    if (stamp && last.current && last.current !== stamp) void queryClient.invalidateQueries({ queryKey: ["admin"] })
    last.current = stamp
  }, [stamp])
  return data?.items ?? []
}

function read(item: PulseItem): { icon: LucideIcon; tone: string; text: string; what: string | null } {
  const who = [item.who, item.code].filter(Boolean).join(", ")
  const good = "bg-good-soft text-good"
  const wait = "bg-wait-soft text-wait"
  const plain = "bg-muted text-muted-foreground"
  switch (item.kind) {
    case "joined":
      return { icon: UserPlusIcon, tone: "bg-primary text-primary-foreground", text: `${who} joined`, what: null }
    case "answer":
      return item.good
        ? { icon: CheckIcon, tone: good, text: `Someone in ${item.code} got it right`, what: null }
        : {
            icon: RotateCcwIcon,
            tone: wait,
            text: `Someone in ${item.code} ${item.sure ? "was sure, and wrong" : "needs another try"}`,
            what: item.what,
          }
    case "finished":
      return { icon: FlagIcon, tone: good, text: `${who}, finished a lesson`, what: null }
    case "cards":
      return { icon: LayersIcon, tone: plain, text: `${item.code} practiced ${count(Number(item.what), "card")}`, what: null }
    case "proof":
      return { icon: ShieldCheckIcon, tone: wait, text: `${who}, sent proof`, what: item.what }
    case "confirmed":
      return { icon: ShieldCheckIcon, tone: good, text: `${who}, was confirmed`, what: null }
    case "voice":
      return { icon: MessageCircleQuestionIcon, tone: plain, text: item.code ? `A note from ${item.code}` : "A note without a name", what: item.what }
  }
}

const idOf = (item: PulseItem) => [item.at, item.kind, item.who, item.code, item.what].join("|")

export function LiveFeed({ items }: { items: PulseItem[] }) {
  // Rows that were here at the start stay still. Only news moves in.
  const [first, setFirst] = useState<Set<string> | null>(null)
  if (!first && items.length > 0) setFirst(new Set(items.map(idOf)))
  return (
    <ol className="flex flex-col">
      {items.map((item) => {
        const { icon: Icon, tone, text, what } = read(item)
        const id = idOf(item)
        return (
          <li key={id} className={cn("flex items-start gap-3 rounded-lg px-1 py-2.5", first && !first.has(id) && "arrive")}>
            <span className={cn("grid size-8 shrink-0 place-items-center rounded-full", tone)}>
              <Icon className="size-4" />
            </span>
            <span className="min-w-0 flex-1 self-center text-sm leading-snug">
              <span className="font-bold">{text}</span>
              {what && <span className="line-clamp-1 text-muted-foreground">{what}</span>}
            </span>
            <time dateTime={item.at} className="shrink-0 self-center text-xs text-muted-foreground">
              {ago(item.at)}
            </time>
          </li>
        )
      })}
    </ol>
  )
}
