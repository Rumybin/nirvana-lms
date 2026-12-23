import { useMutation, useSuspenseQuery } from "@tanstack/react-query"
import { CopyIcon, QrCodeIcon, SearchIcon, ShieldCheckIcon } from "lucide-react"
import { useState } from "react"
import { useSearchParams } from "react-router"

import { RemoveButton } from "@/admin/form"
import { useLive } from "@/admin/live"
import { useSave, useScope } from "@/admin/parts"
import { TopBar } from "@/admin/top-bar"
import { PeopleIcon, StepIcon } from "@/components/art"
import { CloverGlyph } from "@/components/clover"
import { FunctionMark } from "@/components/function-mark"
import { QRCode } from "@/components/phone-link"
import { Nothing } from "@/components/states"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Field, FieldLabel } from "@/components/ui/field"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { toast } from "@/components/ui/toast"
import { api, leafOrder, peopleQuery, type Leaf, type Person, type Role } from "@/lib/api"
import { copyText } from "@/lib/copy"
import { ago } from "@/lib/format"
import { useMe } from "@/lib/me"

const roles: Record<Role, string> = { member: "Member", lead: "Team lead", admin: "Admin" }
const grown = (person: Person) => leafOrder.reduce((sum, leaf) => sum + person[leaf], 0)
const shares = (person: Person) =>
  Object.fromEntries(leafOrder.map((leaf) => [leaf, person.skills ? person[leaf] / person.skills : 0])) as { [leaf in Leaf]: number }

type Order = "seen" | "leaves" | "name"
const orders: { [order in Order]: { label: string; sort: (a: Person, b: Person) => number } } = {
  seen: { label: "Last here", sort: (a, b) => (b.last_at ?? "").localeCompare(a.last_at ?? "") },
  leaves: { label: "Needs help first", sort: (a, b) => grown(a) / (a.skills || 1) - grown(b) / (b.skills || 1) },
  name: { label: "Name", sort: (a, b) => a.name.localeCompare(b.name) },
}

/** Signs a person in on a new phone. The link works once. */
function WayBack({ person }: { person: Person }) {
  const link = useMutation({
    mutationFn: () => api<{ path: string }>(`/admin/people/${person.id}/link`, "POST", {}),
    onError: (error) => toast.add({ title: "No link", description: error.message, type: "error" }),
  })
  const url = link.data && location.origin + link.data.path
  if (!url) {
    return (
      <Button variant="outline" size="xl" disabled={link.isPending} onClick={() => link.mutate()}>
        <QrCodeIcon data-icon="inline-start" /> Sign in on a new phone
      </Button>
    )
  }
  return (
    <div className="flex flex-col gap-3 rounded-2xl bg-muted p-4">
      <QRCode value={url} />
      <p className="text-center text-sm font-bold text-muted-foreground">Works once, for 10 minutes</p>
      <Button variant="outline" size="xl" onClick={() => void copyText(url)}>
        <CopyIcon data-icon="inline-start" /> Copy the link
      </Button>
    </div>
  )
}

function Detail({ person, onGone }: { person: Person; onGone: () => void }) {
  const me = useMe()
  const save = useSave()
  const isAdmin = me.person.role === "admin"
  const isSelf = person.id === me.person.id
  const change = (body: Partial<Person>) => save.mutate({ path: `/items/people/${person.id}`, method: "PATCH", body })
  return (
    <>
      <SheetHeader className="items-center gap-2 p-7 text-center scene">
        <CloverGlyph leaves={shares(person)} tone="dark" className="size-28" />
        <SheetTitle className="text-2xl font-extrabold text-paper">{person.name}</SheetTitle>
        <SheetDescription className="sr-only">Progress and access of this person</SheetDescription>
        <FunctionMark id={person.function_id} className="text-paper/85" />
      </SheetHeader>
      <div className="flex flex-col gap-6 p-6">
        <ul className="grid grid-cols-4">
          {leafOrder.map((leaf) => (
            <li key={leaf} className="flex flex-col items-center gap-1 text-center">
              <StepIcon leaf={leaf} className="size-7 text-primary" />
              <span className="font-heading text-xl leading-none font-extrabold tabular-nums">
                {person[leaf]}
                <span className="text-sm text-muted-foreground">/{person.skills}</span>
              </span>
              <span className="text-xs font-bold text-muted-foreground">{me.settings.leaves[leaf]}</span>
            </li>
          ))}
        </ul>
        {isAdmin && (
          <>
            <div className="grid grid-cols-2 gap-4">
              <Field>
                <FieldLabel htmlFor="person-function">Function</FieldLabel>
                <NativeSelect
                  id="person-function"
                  aria-label={`Function of ${person.name}`}
                  className="w-full"
                  value={person.function_id ?? ""}
                  onChange={(event) => change({ function_id: event.target.value })}
                >
                  {me.functions.map((f) => (
                    <NativeSelectOption key={f.id} value={f.id}>
                      {f.code}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </Field>
              <Field>
                <FieldLabel htmlFor="person-role">Role</FieldLabel>
                <NativeSelect
                  id="person-role"
                  aria-label={`Role of ${person.name}`}
                  className="w-full"
                  disabled={isSelf}
                  value={person.role}
                  onChange={(event) => change({ role: event.target.value as Role })}
                >
                  {(Object.keys(roles) as Role[]).map((role) => (
                    <NativeSelectOption key={role} value={role}>
                      {roles[role]}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </Field>
            </div>
            <WayBack key={person.id} person={person} />
            {!isSelf && (
              <RemoveButton path={`/items/people/${person.id}`} name={person.name} label="Remove" onDone={onGone}>
                They can no longer open the site. Their answers stay in the numbers.
              </RemoveButton>
            )}
          </>
        )}
      </div>
    </>
  )
}

export function People() {
  const me = useMe()
  const { fn } = useScope()
  const { data } = useSuspenseQuery(peopleQuery(fn))
  const [params, setParams] = useSearchParams()
  const [order, setOrder] = useState<Order>("seen")
  const [open, setOpen] = useState<string | null>(null)
  const [most, setMost] = useState(30)
  useLive()
  const find = params.get("find") ?? ""
  const list = data.filter((person) => person.name.toLowerCase().includes(find.toLowerCase())).sort(orders[order].sort)
  const current = data.find((person) => person.id === open)
  return (
    <>
      <TopBar title="People" scoped />
      <div className="flex flex-wrap gap-2">
        <InputGroup className="h-11 min-w-0 flex-1 rounded-full bg-card sm:max-w-72">
          <InputGroupAddon>
            <SearchIcon />
          </InputGroupAddon>
          <InputGroupInput
            type="search"
            placeholder="Name"
            aria-label="Find a name"
            value={find}
            onChange={(event) =>
              setParams(
                (old) => {
                  if (event.target.value) old.set("find", event.target.value)
                  else old.delete("find")
                  return old
                },
                { replace: true }
              )
            }
          />
        </InputGroup>
        <NativeSelect
          aria-label="Order"
          className="[&>select]:h-11 [&>select]:rounded-full [&>select]:bg-card [&>select]:pl-4 [&>select]:font-bold"
          value={order}
          onChange={(event) => setOrder(event.target.value as Order)}
        >
          {(Object.keys(orders) as Order[]).map((key) => (
            <NativeSelectOption key={key} value={key}>
              {orders[key].label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      {list.length === 0 ? (
        <Nothing icon={PeopleIcon} title="Nobody with that name" />
      ) : (
        <ul className="grid gap-2 md:grid-cols-2 2xl:grid-cols-3">
          {list.slice(0, most).map((person) => (
            <li key={person.id}>
              <button
                type="button"
                onClick={() => setOpen(person.id)}
                className="flex w-full items-center gap-3 rounded-2xl bg-card p-3 text-left shadow-sm ring-1 ring-foreground/6 transition-[box-shadow] outline-none hover:ring-ring focus-visible:ring-3 focus-visible:ring-ring"
              >
                <Avatar className="size-11 shrink-0">
                  <AvatarFallback className="bg-accent font-bold text-primary">{person.name[0]}</AvatarFallback>
                </Avatar>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 leading-tight font-bold">
                    <span className="truncate">{person.name}</span>
                    {person.role !== "member" && <ShieldCheckIcon aria-label={roles[person.role]} className="size-4 shrink-0 text-primary" />}
                    {person.id === me.person.id && person.name !== "You" && <span className="font-normal text-muted-foreground">you</span>}
                  </span>
                  <span className="flex items-center gap-2.5 pt-0.5 text-sm text-muted-foreground">
                    <FunctionMark id={person.function_id} /> {person.last_at ? ago(person.last_at) : "Not yet"}
                  </span>
                </span>
                {person.waiting > 0 && (
                  <span
                    title={`${person.waiting} waiting`}
                    className="flex h-8 items-center gap-1 rounded-full bg-wait-soft px-2.5 text-sm font-bold text-wait tabular-nums"
                  >
                    <StepIcon leaf="proven" className="size-4" /> {person.waiting}
                  </span>
                )}
                <CloverGlyph leaves={shares(person)} className="size-11 shrink-0" />
                <span className="sr-only">
                  {grown(person)} of {person.skills * 4} leaves
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {list.length > most && (
        <Button variant="outline" size="xl" className="mx-auto rounded-full bg-card" onClick={() => setMost(most + 50)}>
          Show more
        </Button>
      )}
      <Sheet open={Boolean(current)} onOpenChange={(next) => !next && setOpen(null)}>
        <SheetContent className="gap-0 overflow-y-auto data-[side=right]:w-full *:data-[slot=sheet-close]:text-paper data-[side=right]:sm:max-w-md">
          {current && <Detail person={current} onGone={() => setOpen(null)} />}
        </SheetContent>
      </Sheet>
    </>
  )
}
