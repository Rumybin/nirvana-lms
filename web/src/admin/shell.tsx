import { useQuery } from "@tanstack/react-query"
import { CopyIcon, QrCodeIcon, SearchIcon } from "lucide-react"
import { Suspense, useEffect, useMemo, useState } from "react"
import { Link, Navigate, Outlet, ScrollRestoration, useLocation, useNavigate } from "react-router"

import { useScope } from "@/admin/parts"
import { Tools } from "@/admin/top-bar"
import { CalendarIcon, CoursesIcon, HomeIcon, InboxIcon, MoreIcon, PeopleIcon, SettingsIcon, SheetIcon, SkillsIcon } from "@/components/art"
import { BottomBar, BottomFace, bottomItem, PhoneBar, Rail, type Place } from "@/components/frame"
import { QRCode } from "@/components/phone-link"
import { Loading } from "@/components/states"
import { Button } from "@/components/ui/button"
import { Command, CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Drawer, DrawerContent, DrawerTitle } from "@/components/ui/drawer"
import { contentQuery, insightQuery, peopleQuery } from "@/lib/api"
import { copyText } from "@/lib/copy"
import { functionCode, SignedIn, useMe } from "@/lib/me"

function usePlaces(): Place[] {
  const { person } = useMe()
  const { search } = useLocation()
  const { fn } = useScope()
  const { data } = useQuery(insightQuery(fn))
  // The chosen function stays chosen on the next page.
  const scope = new URLSearchParams(search).get("function")
  const scoped = (path: string) => (scope ? `${path}?function=${scope}` : path)
  return [
    { to: scoped("/admin"), label: "Home", icon: HomeIcon, end: true },
    { to: scoped("/admin/skills"), label: "Skills", icon: SkillsIcon },
    { to: scoped("/admin/inbox"), label: "Inbox", icon: InboxIcon, count: data && data.counts.waiting + data.counts.voices },
    { to: "/admin/courses", label: "Courses", icon: CoursesIcon, also: "/admin/lessons/" },
    { to: scoped("/admin/people"), label: "People", icon: PeopleIcon },
    { to: "/admin/calendar", label: "Calendar", icon: CalendarIcon },
    ...(person.role === "admin"
      ? [
          { to: "/admin/sheet", label: "Sheet", icon: SheetIcon },
          { to: "/admin/settings", label: "Settings", icon: SettingsIcon },
        ]
      : []),
  ]
}

function Finder({ open, onOpenChange, places }: { open: boolean; onOpenChange: (open: boolean) => void; places: Place[] }) {
  const me = useMe()
  const { fn } = useScope()
  const navigate = useNavigate()
  const content = useQuery({ ...contentQuery, enabled: open })
  const people = useQuery({ ...peopleQuery(fn), enabled: open })
  const go = (to: string) => () => {
    onOpenChange(false)
    void navigate(to)
  }
  const lessons = content.data?.courses.flatMap((course) =>
    course.topics.flatMap((topic) => topic.lessons.map((lesson) => ({ ...lesson, course: course.title })))
  )
  return (
    <CommandDialog open={open} onOpenChange={onOpenChange} title="Find anything" description="Search pages, lessons, skills and people">
      <Command>
        <CommandInput placeholder="Find anything" />
        <CommandList>
          <CommandEmpty>Nothing with that name.</CommandEmpty>
          <CommandGroup heading="Pages">
            {places.map((place) => (
              <CommandItem key={place.label} value={`page ${place.label}`} onSelect={go(place.to)}>
                <place.icon /> {place.label}
              </CommandItem>
            ))}
          </CommandGroup>
          <CommandGroup heading="Lessons">
            {lessons?.map((lesson) => (
              <CommandItem
                key={lesson.id}
                value={`lesson ${lesson.title} ${lesson.course} ${lesson.id}`}
                onSelect={go(`/admin/lessons/${lesson.id}`)}
              >
                {lesson.title} <span className="text-muted-foreground">{lesson.course}</span>
              </CommandItem>
            ))}
          </CommandGroup>
          <CommandGroup heading="Skills">
            {content.data?.skills.map((skill) => (
              <CommandItem key={skill.id} value={`skill ${skill.name} ${skill.id}`} onSelect={go(`/admin/skills?skill=${skill.id}`)}>
                {skill.name}
              </CommandItem>
            ))}
          </CommandGroup>
          <CommandGroup heading="People">
            {people.data?.map((person) => (
              <CommandItem
                key={person.id}
                value={`person ${person.name} ${person.id}`}
                onSelect={go(`/admin/people?find=${encodeURIComponent(person.name)}`)}
              >
                {person.name} <span className="text-muted-foreground">{functionCode(me, person.function_id)}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>
      </Command>
    </CommandDialog>
  )
}

function Invite({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { workspace } = useMe()
  const link = `${location.origin}/join/${workspace.join_code}`
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Scan to join</DialogTitle>
          <DialogDescription>A first name and a function. No password.</DialogDescription>
        </DialogHeader>
        <QRCode value={link} />
        <p className="text-center font-heading text-3xl font-extrabold tracking-[0.18em]">{workspace.join_code}</p>
        <Button variant="outline" size="xl" onClick={() => void copyText(link)}>
          <CopyIcon data-icon="inline-start" /> Copy the link
        </Button>
      </DialogContent>
    </Dialog>
  )
}

const tile =
  "flex h-24 flex-col items-center justify-center gap-2 rounded-2xl bg-muted font-bold transition-[scale] duration-200 outline-none focus-visible:ring-3 focus-visible:ring-ring active:scale-96"

/** What does not fit in the bar of a phone. */
function More({ places, onFind, onInvite }: { places: Place[]; onFind: () => void; onInvite: () => void }) {
  const { workspace } = useMe()
  const { pathname } = useLocation()
  const [open, setOpen] = useState(false)
  const isHere = places.some((place) => pathname.startsWith(place.to.split("?")[0]))
  const then = (action: () => void) => () => {
    setOpen(false)
    action()
  }
  return (
    <>
      <button type="button" className={bottomItem} aria-current={isHere ? "page" : undefined} onClick={() => setOpen(true)}>
        <BottomFace label="More" icon={MoreIcon} />
      </button>
      <Drawer open={open} onOpenChange={setOpen} showSwipeHandle>
        <DrawerContent>
          <DrawerTitle className="sr-only">More</DrawerTitle>
          <div className="grid grid-cols-3 gap-3 p-5 pb-8">
            {places.map((place) => (
              <Link key={place.label} to={place.to} className={tile} onClick={() => setOpen(false)}>
                <place.icon className="size-7 text-primary" /> {place.label}
              </Link>
            ))}
            <button type="button" className={tile} onClick={then(onFind)}>
              <SearchIcon className="size-7 text-primary" /> Find
            </button>
            {workspace.join_code && (
              <button type="button" className={tile} onClick={then(onInvite)}>
                <QrCodeIcon className="size-7 text-primary" /> Invite
              </button>
            )}
          </div>
        </DrawerContent>
      </Drawer>
    </>
  )
}

function Frame() {
  const [finding, setFinding] = useState(false)
  const [inviting, setInviting] = useState(false)
  const places = usePlaces()
  const tools = useMemo(() => ({ find: () => setFinding(true), invite: () => setInviting(true) }), [])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "k" || !(event.metaKey || event.ctrlKey)) return
      event.preventDefault()
      setFinding((old) => !old)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  return (
    <Tools value={tools}>
      <div className="flex min-h-dvh">
        <Rail places={places} />
        <div className="flex min-w-0 flex-1 flex-col pb-[calc(4.25rem+env(safe-area-inset-bottom))] md:pb-0">
          <PhoneBar home="/admin" />
          <main className="mx-auto flex w-full max-w-[88rem] flex-1 flex-col gap-5 p-4 pb-8 md:p-6 lg:px-8">
            <Suspense fallback={<Loading />}>
              <Outlet />
            </Suspense>
          </main>
        </div>
      </div>
      <BottomBar places={places.slice(0, 4)}>
        <More places={places.slice(4)} onFind={tools.find} onInvite={tools.invite} />
      </BottomBar>
      <Finder open={finding} onOpenChange={setFinding} places={places} />
      <Invite open={inviting} onOpenChange={setInviting} />
      <ScrollRestoration getKey={(location) => location.pathname} />
    </Tools>
  )
}

function StaffOnly() {
  const { person } = useMe()
  return person.role === "member" ? <Navigate to="/learn" replace /> : <Frame />
}

export function AdminShell() {
  return (
    <SignedIn>
      <StaffOnly />
    </SignedIn>
  )
}
