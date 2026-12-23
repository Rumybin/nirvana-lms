import { ButtonLink } from "@/components/button-link"
import { useMutation } from "@tanstack/react-query"
import { cn } from "cn"
import { BookOpenIcon, DownloadIcon, LayoutDashboardIcon, LayersIcon, LogOutIcon, SmartphoneIcon, SunIcon } from "lucide-react"
import { Suspense, useEffect, useState } from "react"
import { Link, NavLink, Outlet, ScrollRestoration, useLocation, useNavigate } from "react-router"

import { CloverMark } from "@/components/clover"
import { PhoneLink } from "@/components/phone-link"
import { SampleStrip } from "@/components/sample-strip"
import { Loading } from "@/components/states"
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
import { functionCode, SignedIn, useMe } from "@/lib/me"
import { watchConnection } from "@/lib/outbox"

const tabs = [
  { to: "/learn", label: "Today", icon: SunIcon, end: true },
  { to: "/learn/courses", label: "Courses", icon: BookOpenIcon },
  { to: "/learn/cards", label: "Cards", icon: LayersIcon },
  { to: "/learn/skills", label: "Skills", icon: CloverMark },
]

function PersonMenu() {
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
        <DropdownMenuTrigger aria-label="Your menu" className="rounded-full outline-none focus-visible:ring-3 focus-visible:ring-white/60">
          <Avatar className="size-9">
            <AvatarFallback className="bg-paper font-bold text-scene-mid">{me.person.name.slice(0, 1).toUpperCase()}</AvatarFallback>
          </Avatar>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuGroup>
            <DropdownMenuLabel>
              {me.person.name}, {functionCode(me, me.person.function_id)}
            </DropdownMenuLabel>
            {me.person.role !== "member" && (
              <DropdownMenuItem render={<Link to="/admin" />}>
                <LayoutDashboardIcon /> Admin workspace
              </DropdownMenuItem>
            )}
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

function Pages() {
  const me = useMe()
  const { pathname } = useLocation()
  const focused = pathname.includes("/lessons/") || pathname.endsWith("/play")
  return (
    <div className={cn("flex min-h-dvh flex-col", !focused && "pb-[calc(4.5rem+env(safe-area-inset-bottom))] md:pb-0")}>
      <header className={cn("sticky top-0 z-30 scene", focused && "max-md:hidden")}>
        <div className="mx-auto flex h-15 max-w-6xl items-center gap-6 px-4 md:px-6">
          <Link to="/learn" className="flex min-w-0 items-center gap-2.5 font-heading text-lg font-extrabold tracking-tight">
            <CloverMark className="size-7 shrink-0 text-petal" />
            <span className="truncate">{me.settings.name}</span>
          </Link>
          <nav aria-label="Main" className="ml-auto hidden gap-1 md:flex">
            {tabs.map(({ to, label, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  cn(
                    "rounded-lg px-3.5 py-2 text-sm font-bold text-paper/75 transition-colors hover:text-paper",
                    isActive && "bg-white/14 text-paper"
                  )
                }
              >
                {label}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2 md:ml-0">
            {me.person.role !== "member" && (
              <ButtonLink to="/admin" variant="glass" className="hidden md:inline-flex">
                <LayoutDashboardIcon data-icon="inline-start" /> Admin
              </ButtonLink>
            )}
            <PersonMenu />
          </div>
        </div>
      </header>
      {!focused && (
        <SampleStrip>
          {me.person.role !== "member" && (
            <Link to="/admin" className="font-bold underline underline-offset-3 md:hidden">
              Open the admin side
            </Link>
          )}
        </SampleStrip>
      )}
      {me.settings.note && !focused && <p className="bg-accent px-4 py-2 text-center text-sm text-accent-foreground">{me.settings.note}</p>}
      <main className="flex-1">
        <Suspense fallback={<Loading />}>
          <Outlet />
        </Suspense>
      </main>
      {!focused && (
        <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 border-t bg-card pb-[env(safe-area-inset-bottom)] md:hidden">
          <div className="mx-auto grid max-w-md grid-cols-4">
            {tabs.map(({ to, label, end, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  cn("group flex h-17 flex-col items-center justify-center gap-1 text-xs font-bold text-muted-foreground", isActive && "text-primary")
                }
              >
                <span className="grid h-7 w-14 place-items-center rounded-full transition-colors group-aria-[current=page]:bg-accent">
                  <Icon className="size-5.5" />
                </span>
                {label}
              </NavLink>
            ))}
          </div>
        </nav>
      )}
      <ScrollRestoration />
    </div>
  )
}

export function MemberShell() {
  useEffect(watchConnection, [])
  return (
    <SignedIn>
      <Pages />
    </SignedIn>
  )
}
