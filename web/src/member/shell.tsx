import { useQuery } from "@tanstack/react-query"
import { cn } from "cn"
import { Suspense, useEffect } from "react"
import { Outlet, ScrollRestoration, useLocation } from "react-router"

import { CardsIcon, CoursesIcon, SkillsIcon, TodayIcon } from "@/components/art"
import { BottomBar, PhoneBar, Rail, type Place } from "@/components/frame"
import { Loading } from "@/components/states"
import { cardsQuery } from "@/lib/api"
import { SignedIn, useMe } from "@/lib/me"
import { watchConnection } from "@/lib/outbox"

function Pages() {
  const { settings } = useMe()
  const { pathname } = useLocation()
  const { data: cards } = useQuery(cardsQuery)
  // A lesson and a round of cards get the whole phone.
  const focused = pathname.includes("/lessons/") || pathname.endsWith("/play")
  const places: Place[] = [
    { to: "/learn", label: "Today", icon: TodayIcon, end: true },
    { to: "/learn/courses", label: "Courses", icon: CoursesIcon, also: "/learn/lessons/" },
    { to: "/learn/cards", label: "Cards", icon: CardsIcon, count: cards?.filter((card) => card.due).length },
    { to: "/learn/skills", label: "Skills", icon: SkillsIcon },
  ]
  return (
    <div className="flex min-h-dvh">
      <Rail places={places} />
      <div className={cn("flex min-w-0 flex-1 flex-col", !focused && "pb-[calc(4.25rem+env(safe-area-inset-bottom))] md:pb-0")}>
        {!focused && <PhoneBar home="/learn" />}
        {settings.note && !focused && <p className="bg-accent px-4 py-2 text-center text-sm text-accent-foreground">{settings.note}</p>}
        <main className="flex flex-1 flex-col">
          <Suspense fallback={<Loading />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
      {!focused && <BottomBar places={places} />}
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
