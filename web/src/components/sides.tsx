import { cn } from "cn"
import { FlaskConicalIcon, GraduationCapIcon, LayoutDashboardIcon } from "lucide-react"
import { Link, useLocation } from "react-router"

import { Popover, PopoverContent, PopoverDescription, PopoverHeader, PopoverTitle, PopoverTrigger } from "@/components/ui/popover"
import { longDay } from "@/lib/format"
import { useMe } from "@/lib/me"

/** Says that the people here are invented, without a line of text on every page. */
export function SamplePill({ className }: { className?: string }) {
  const { workspace } = useMe()
  if (workspace.kind !== "sample" || !workspace.expires_at) return null
  return (
    <Popover>
      <PopoverTrigger
        className={cn(
          "flex h-7 shrink-0 items-center gap-1 rounded-full bg-wait-soft px-2.5 text-xs font-bold text-wait outline-none after:absolute after:-inset-2 focus-visible:ring-3 focus-visible:ring-ring",
          "relative",
          className
        )}
      >
        <FlaskConicalIcon className="size-3.5" /> Sample
      </PopoverTrigger>
      <PopoverContent className="w-64">
        <PopoverHeader>
          <PopoverTitle>Invented people and numbers</PopoverTitle>
          <PopoverDescription>This copy is yours to play with until {longDay(workspace.expires_at)}.</PopoverDescription>
        </PopoverHeader>
      </PopoverContent>
    </Popover>
  )
}

const sides = [
  { to: "/learn", label: "Member", icon: GraduationCapIcon },
  { to: "/admin", label: "Admin", icon: LayoutDashboardIcon },
]

/** The two sides of the site. Members without a role never see it. */
export function SideSwitch({ className }: { className?: string }) {
  const { person } = useMe()
  const { pathname } = useLocation()
  if (person.role === "member") return null
  return (
    <nav aria-label="Side" className={cn("grid grid-cols-2 gap-1 rounded-full bg-white/12 p-1 text-paper", className)}>
      {sides.map(({ to, label, icon: Icon }) => {
        const on = pathname.startsWith(to)
        return (
          <Link
            key={to}
            to={to}
            aria-current={on || undefined}
            className={cn(
              "relative flex h-8 items-center justify-center gap-1.5 rounded-full px-3 text-sm font-bold outline-none after:absolute after:-inset-1.5 focus-visible:ring-3 focus-visible:ring-white/70",
              on ? "bg-paper text-scene-mid" : "text-paper/85 hover:text-paper"
            )}
          >
            <Icon className="size-4 shrink-0 max-md:hidden" /> {label}
          </Link>
        )
      })}
    </nav>
  )
}
