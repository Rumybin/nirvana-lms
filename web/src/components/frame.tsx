import { useMutation } from "@tanstack/react-query"
import { cn } from "cn"
import { DownloadIcon, LogOutIcon, SmartphoneIcon } from "lucide-react"
import { useState, type ComponentType, type ReactNode } from "react"
import { Link, useLocation, useNavigate } from "react-router"

import { CloverMark } from "@/components/clover"
import { PhoneLink } from "@/components/phone-link"
import { SamplePill, SideSwitch } from "@/components/sides"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { api, queryClient } from "@/lib/api"
import { functionCode, useMe } from "@/lib/me"

export type Place = {
  to: string
  label: string
  icon: ComponentType<{ className?: string }>
  end?: boolean
  /** Another address that belongs to this place. */
  also?: string
  count?: number
}

function useIsHere() {
  const { pathname } = useLocation()
  return ({ to, end, also }: Place) => {
    const [path] = to.split("?")
    return (end ? pathname === path : pathname.startsWith(path)) || Boolean(also && pathname.startsWith(also))
  }
}

function Count({ n, className }: { n?: number; className?: string }) {
  if (!n) return null
  return (
    <span className={cn("grid h-5 min-w-5 place-items-center rounded-full bg-petal px-1 text-xs font-bold text-scene-from tabular-nums", className)}>
      {n > 99 ? "99+" : n}
    </span>
  )
}

function PersonMenu({ named }: { named?: boolean }) {
  const me = useMe()
  const navigate = useNavigate()
  const [phone, setPhone] = useState(false)
  const leave = useMutation({
    mutationFn: () => api("/leave", "POST", {}),
    onSuccess: () => {
      queryClient.clear()
      void navigate("/")
    },
  })
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger className="relative flex items-center gap-2.5 rounded-full outline-none after:absolute after:-inset-1 focus-visible:ring-3 focus-visible:ring-white/60">
          <Avatar className="size-9">
            <AvatarFallback aria-hidden className="bg-paper font-bold text-scene-mid">
              {me.person.name.slice(0, 1).toUpperCase()}
            </AvatarFallback>
          </Avatar>
          {named && <span className="truncate font-bold max-lg:hidden">{me.person.name}</span>}
          <span className="sr-only">Your menu</span>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuGroup>
            <DropdownMenuLabel>
              {me.person.name}, {functionCode(me, me.person.function_id)}
            </DropdownMenuLabel>
            <DropdownMenuItem onClick={() => setPhone(true)}>
              <SmartphoneIcon /> Continue on your phone
            </DropdownMenuItem>
            <DropdownMenuItem render={<a href="/api/me/progress.csv" download />}>
              <DownloadIcon /> Your progress as CSV
            </DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuItem onClick={() => leave.mutate()}>
              <LogOutIcon /> Leave
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <PhoneLink open={phone} onOpenChange={setPhone} />
    </>
  )
}

/** The menu on a laptop: always open, with a word next to every picture. */
export function Rail({ places }: { places: Place[] }) {
  const { settings } = useMe()
  const isHere = useIsHere()
  return (
    <aside className="sticky top-0 z-30 flex h-dvh w-24 shrink-0 flex-col gap-6 overflow-y-auto px-2.5 py-5 scene max-md:hidden lg:w-60 lg:px-4">
      <Link
        to={places[0].to}
        className="flex items-center gap-2.5 rounded-lg px-2 font-heading text-lg leading-tight font-extrabold tracking-tight outline-none focus-visible:ring-3 focus-visible:ring-white/60 max-lg:justify-center"
      >
        <CloverMark className="size-8 shrink-0 text-petal" />
        <span className="max-lg:sr-only">{settings.name}</span>
      </Link>
      <nav aria-label="Main" className="flex flex-col gap-1">
        {places.map((place) => (
          <Link
            key={place.label}
            to={place.to}
            aria-current={isHere(place) ? "page" : undefined}
            className="relative flex h-12 items-center gap-3.5 rounded-xl px-3.5 text-base font-bold text-paper/80 transition-colors outline-none hover:bg-white/10 hover:text-paper focus-visible:ring-3 focus-visible:ring-white/60 aria-[current=page]:bg-paper aria-[current=page]:text-scene-mid max-lg:h-16 max-lg:flex-col max-lg:justify-center max-lg:gap-1 max-lg:px-1 max-lg:text-xs"
          >
            <place.icon />
            {place.label}
            <Count n={place.count} className="max-lg:absolute max-lg:top-1 max-lg:right-3 lg:ml-auto" />
          </Link>
        ))}
      </nav>
      <div className="mt-auto flex flex-col gap-4">
        <SamplePill className="w-fit max-lg:mx-auto" />
        <SideSwitch className="max-lg:grid-cols-1 max-lg:rounded-2xl max-lg:[&_a]:h-12 max-lg:[&_a]:flex-col max-lg:[&_a]:gap-0.5 max-lg:[&_a]:rounded-xl max-lg:[&_a]:px-1 max-lg:[&_a]:text-xs" />
        <div className="px-1 max-lg:mx-auto">
          <PersonMenu named />
        </div>
      </div>
    </aside>
  )
}

/** The top of every page on a phone. */
export function PhoneBar({ home }: { home: string }) {
  const { settings, person, workspace } = useMe()
  const isCrowded = person.role !== "member" && workspace.kind === "sample"
  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-2.5 px-4 scene md:hidden">
      <Link to={home} className="flex min-w-0 items-center gap-2 rounded-lg font-heading font-extrabold tracking-tight">
        <CloverMark className="size-8 shrink-0 text-petal" />
        <span className={cn("truncate", isCrowded && "sr-only")}>{settings.name}</span>
      </Link>
      <SamplePill />
      <span className="ml-auto" />
      <SideSwitch className="[&_a]:px-2.5" />
      <PersonMenu />
    </header>
  )
}

/** The menu on a phone, where the thumb is. */
export function BottomBar({ places, children }: { places: Place[]; children?: ReactNode }) {
  const isHere = useIsHere()
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 border-t bg-card pb-[env(safe-area-inset-bottom)] md:hidden">
      <div className="mx-auto flex max-w-md">
        {places.map((place) => (
          <Link key={place.label} to={place.to} aria-current={isHere(place) ? "page" : undefined} className={bottomItem}>
            <BottomFace {...place} />
          </Link>
        ))}
        {children}
      </div>
    </nav>
  )
}

export const bottomItem =
  "group relative flex h-17 min-w-0 flex-1 flex-col items-center justify-center gap-1 text-xs font-bold text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-inset aria-[current=page]:text-primary"

export function BottomFace({ label, icon: Icon, count }: Pick<Place, "label" | "icon" | "count">) {
  return (
    <>
      <span className="grid h-8 w-15 place-items-center rounded-full transition-colors group-aria-[current=page]:bg-accent">
        <Icon />
      </span>
      {label}
      <Count n={count} className="absolute top-1 left-[calc(50%+0.5rem)] bg-primary text-white" />
    </>
  )
}
