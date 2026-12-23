import { useQuery } from "@tanstack/react-query"
import {
  BookOpenIcon,
  CalendarDaysIcon,
  ClipboardCheckIcon,
  CopyIcon,
  DatabaseIcon,
  LayoutDashboardIcon,
  MessageCircleQuestionIcon,
  PaletteIcon,
  QrCodeIcon,
  SearchIcon,
  SmartphoneIcon,
  UsersIcon,
} from "lucide-react"
import { Suspense, useEffect, useState } from "react"
import { Link, Navigate, Outlet, ScrollRestoration, useLocation, useNavigate } from "react-router"

import { useScope } from "@/admin/parts"
import { CloverMark } from "@/components/clover"
import { QRCode } from "@/components/phone-link"
import { SampleStrip } from "@/components/sample-strip"
import { Loading } from "@/components/states"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Command, CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar"
import { toast } from "@/components/ui/toast"
import { contentQuery, insightQuery, peopleQuery } from "@/lib/api"
import { functionCode, SignedIn, useMe } from "@/lib/me"

const pages = [
  { group: "Insight", to: "/admin", label: "Overview", icon: LayoutDashboardIcon, scoped: true },
  { group: "Insight", to: "/admin/map", label: "Skill map", icon: CloverMark, scoped: true },
  { group: "Insight", to: "/admin/feedback", label: "Feedback", icon: MessageCircleQuestionIcon, scoped: true },
  { group: "Teach", to: "/admin/content", label: "Courses", icon: BookOpenIcon },
  { group: "Teach", to: "/admin/checks", label: "Field checks", icon: ClipboardCheckIcon, scoped: true },
  { group: "Teach", to: "/admin/calendar", label: "Calendar", icon: CalendarDaysIcon },
  { group: "Manage", to: "/admin/people", label: "People", icon: UsersIcon, scoped: true },
  { group: "Manage", to: "/admin/data", label: "Data", icon: DatabaseIcon, owner: true },
  { group: "Manage", to: "/admin/site", label: "Site", icon: PaletteIcon, owner: true },
]

function usePages() {
  const { person } = useMe()
  return pages.filter((page) => !page.owner || person.role === "admin")
}

function SideNav() {
  const me = useMe()
  const { pathname, search } = useLocation()
  const { setOpenMobile } = useSidebar()
  const { fn } = useScope()
  const { data } = useQuery(insightQuery(fn))
  const shown = usePages()
  const badges: Record<string, number | undefined> = { "/admin/feedback": data?.counts.voices, "/admin/checks": data?.counts.waiting }
  const isActive = (to: string) => (to === "/admin" ? pathname === to : pathname.startsWith(to))
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="h-15 justify-center">
        <Link to="/admin" className="flex items-center gap-2.5 px-1.5 font-heading font-extrabold tracking-tight">
          <CloverMark className="size-6 shrink-0 text-petal" />
          <span className="truncate group-data-[collapsible=icon]:hidden">{me.settings.name}</span>
        </Link>
      </SidebarHeader>
      <SidebarContent>
        {["Insight", "Teach", "Manage"].map((group) => (
          <SidebarGroup key={group}>
            <SidebarGroupLabel>{group}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {shown
                  .filter((page) => page.group === group)
                  .map((page) => (
                    <SidebarMenuItem key={page.to}>
                      <SidebarMenuButton
                        size="lg"
                        className="h-10"
                        isActive={isActive(page.to)}
                        tooltip={page.label}
                        onClick={() => setOpenMobile(false)}
                        render={<Link to={page.scoped ? page.to + search : page.to} />}
                      >
                        <page.icon />
                        <span>{page.label}</span>
                      </SidebarMenuButton>
                      {badges[page.to] ? <SidebarMenuBadge className="top-2.5">{badges[page.to]}</SidebarMenuBadge> : null}
                    </SidebarMenuItem>
                  ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" className="h-10" tooltip="Member view" render={<Link to="/learn" />}>
              <SmartphoneIcon />
              <span>Member view</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
        <p className="truncate px-2 pb-1 text-xs text-sidebar-foreground/70 group-data-[collapsible=icon]:hidden">
          {me.person.name}, {me.person.role === "admin" ? "admin" : `${functionCode(me, me.person.function_id)} lead`}
        </p>
      </SidebarFooter>
    </Sidebar>
  )
}

function FunctionFilter() {
  const me = useMe()
  const { fn, setFn, fixed } = useScope()
  if (fixed) return <Badge variant="secondary">{functionCode(me, fn)}</Badge>
  return (
    <NativeSelect aria-label="Function" value={fn} onChange={(event) => setFn(event.target.value)} className="[&>select]:h-9 [&>select]:bg-card">
      <NativeSelectOption value="">All functions</NativeSelectOption>
      {me.functions.map((f) => (
        <NativeSelectOption key={f.id} value={f.id}>
          {f.code}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  )
}

function Finder({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const me = useMe()
  const { fn } = useScope()
  const navigate = useNavigate()
  const shown = usePages()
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
        <CommandInput placeholder="Find a page, lesson, skill or person" />
        <CommandList>
          <CommandEmpty>Nothing with that name.</CommandEmpty>
          <CommandGroup heading="Pages">
            {shown.map((page) => (
              <CommandItem key={page.to} value={`page ${page.label}`} onSelect={go(page.to)}>
                <page.icon /> {page.label}
              </CommandItem>
            ))}
          </CommandGroup>
          <CommandGroup heading="Lessons">
            {lessons?.map((lesson) => (
              <CommandItem
                key={lesson.id}
                value={`lesson ${lesson.title} ${lesson.course} ${lesson.id}`}
                onSelect={go(`/admin/content/${lesson.id}`)}
              >
                {lesson.title} <span className="text-muted-foreground">{lesson.course}</span>
              </CommandItem>
            ))}
          </CommandGroup>
          <CommandGroup heading="Skills">
            {content.data?.skills.map((skill) => (
              <CommandItem key={skill.id} value={`skill ${skill.name} ${skill.id}`} onSelect={go(`/admin/map?skill=${skill.id}`)}>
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
          <DialogTitle>Invite members</DialogTitle>
          <DialogDescription>
            They scan this, write a first name and pick a function. No password. Their answers show up here at once.
          </DialogDescription>
        </DialogHeader>
        <QRCode value={link} />
        <p className="text-center font-heading text-3xl font-extrabold tracking-[0.18em]">{workspace.join_code}</p>
        <Button
          variant="outline"
          size="lg"
          onClick={() =>
            void navigator.clipboard.writeText(link).then(
              () => toast.add({ title: "Link copied", type: "success" }),
              () => toast.add({ title: "Copy did not work", description: link, type: "warning" })
            )
          }
        >
          <CopyIcon data-icon="inline-start" /> Copy the link
        </Button>
      </DialogContent>
    </Dialog>
  )
}

function Frame() {
  const me = useMe()
  const { pathname } = useLocation()
  const [finding, setFinding] = useState(false)
  const [inviting, setInviting] = useState(false)
  const page = pages.find((item) => item.to === pathname)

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
    <SidebarProvider>
      <SideNav />
      <SidebarInset className="min-w-0">
        <header className="sticky top-0 z-20 flex h-15 items-center gap-2 border-b bg-card/95 px-3 backdrop-blur md:px-5">
          <SidebarTrigger className="size-9" />
          <span className="truncate font-bold max-[26rem]:sr-only md:hidden">{page?.label ?? "Lesson"}</span>
          <Button
            variant="outline"
            size="lg"
            className="hidden w-72 justify-start bg-background px-3 text-muted-foreground lg:flex"
            onClick={() => setFinding(true)}
          >
            <SearchIcon data-icon="inline-start" /> Find anything <kbd className="ml-auto text-xs">Ctrl K</kbd>
          </Button>
          <div className="ml-auto flex items-center gap-2">
            {page?.scoped && <FunctionFilter />}
            <Button variant="outline" size="icon-lg" className="lg:hidden" aria-label="Find anything" onClick={() => setFinding(true)}>
              <SearchIcon />
            </Button>
            {me.workspace.join_code && (
              <Button size="lg" className="px-3" aria-label="Invite members" onClick={() => setInviting(true)}>
                <QrCodeIcon data-icon="inline-start" /> <span className="max-sm:hidden">Invite</span>
              </Button>
            )}
          </div>
        </header>
        <SampleStrip />
        <div className="mx-auto flex w-full max-w-[88rem] flex-1 flex-col gap-5 p-4 pb-12 md:p-6">
          <Suspense fallback={<Loading />}>
            <Outlet />
          </Suspense>
        </div>
      </SidebarInset>
      <Finder open={finding} onOpenChange={setFinding} />
      <Invite open={inviting} onOpenChange={setInviting} />
      <ScrollRestoration getKey={(location) => location.pathname} />
    </SidebarProvider>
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
