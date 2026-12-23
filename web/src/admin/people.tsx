import { useMutation, useSuspenseQuery } from "@tanstack/react-query"
import { cn } from "cn"
import { ArrowDownIcon, LinkIcon, UsersIcon } from "lucide-react"
import { useState } from "react"
import { useSearchParams } from "react-router"

import { RemoveButton } from "@/admin/form"
import { useLive } from "@/admin/live"
import { PageHead, useSave, useScope } from "@/admin/parts"
import { CloverGlyph, CloverKey } from "@/components/clover"
import { QRCode } from "@/components/phone-link"
import { Nothing } from "@/components/states"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { toast } from "@/components/ui/toast"
import { api, leafOrder, peopleQuery, type Leaf, type Person, type Role } from "@/lib/api"
import { ago } from "@/lib/format"
import { functionCode, useMe } from "@/lib/me"

const roles: Record<Role, string> = { member: "Member", lead: "Team lead", admin: "Admin" }
const grown = (person: Person) => leafOrder.reduce((sum, leaf) => sum + person[leaf], 0)
const shares = (person: Person) =>
  Object.fromEntries(leafOrder.map((leaf) => [leaf, person.skills ? person[leaf] / person.skills : 0])) as { [leaf in Leaf]: number }

type Order = "seen" | "leaves" | "name"
const orders: { [order in Order]: (a: Person, b: Person) => number } = {
  seen: (a, b) => (b.last_at ?? "").localeCompare(a.last_at ?? ""),
  leaves: (a, b) => grown(a) / (a.skills || 1) - grown(b) / (b.skills || 1),
  name: (a, b) => a.name.localeCompare(b.name),
}

function Row({ person, onLink }: { person: Person; onLink: (person: Person) => void }) {
  const me = useMe()
  const save = useSave()
  const isAdmin = me.person.role === "admin"
  const self = person.id === me.person.id
  const change = (body: Partial<Person>) => save.mutate({ path: `/items/people/${person.id}`, method: "PATCH", body })
  return (
    <TableRow>
      <TableCell className="font-bold">
        {person.name}
        {self && <span className="font-normal text-muted-foreground"> (you)</span>}
      </TableCell>
      <TableCell>
        {isAdmin ? (
          <NativeSelect
            size="sm"
            className="min-w-26"
            aria-label={`Function of ${person.name}`}
            value={person.function_id ?? ""}
            onChange={(event) => change({ function_id: event.target.value })}
          >
            {me.functions.map((f) => (
              <NativeSelectOption key={f.id} value={f.id}>
                {f.code}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        ) : (
          functionCode(me, person.function_id)
        )}
      </TableCell>
      <TableCell>
        {isAdmin && !self ? (
          <NativeSelect
            size="sm"
            className="min-w-28"
            aria-label={`Role of ${person.name}`}
            value={person.role}
            onChange={(event) => change({ role: event.target.value as Role })}
          >
            {(Object.keys(roles) as Role[]).map((role) => (
              <NativeSelectOption key={role} value={role}>
                {roles[role]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        ) : (
          roles[person.role]
        )}
      </TableCell>
      <TableCell>
        <span className="flex items-center gap-3">
          <CloverGlyph leaves={shares(person)} className="size-9 shrink-0" />
          <span className="tabular-nums">
            {grown(person)} <span className="text-muted-foreground">of {person.skills * 4}</span>
          </span>
        </span>
      </TableCell>
      <TableCell className="text-right tabular-nums">{person.lessons}</TableCell>
      <TableCell className={cn("text-right tabular-nums", person.waiting > 0 && "font-bold text-wait")}>{person.waiting}</TableCell>
      <TableCell className="text-muted-foreground">{person.last_at ? ago(person.last_at) : "Not yet"}</TableCell>
      {isAdmin && (
        <TableCell className="text-right">
          <span className="inline-flex">
            <Button variant="ghost" size="icon-lg" aria-label={`Sign-in link for ${person.name}`} onClick={() => onLink(person)}>
              <LinkIcon />
            </Button>
            {!self && (
              <RemoveButton path={`/items/people/${person.id}`} name={person.name}>
                They can no longer open the site. Their answers stay in the numbers.
              </RemoveButton>
            )}
          </span>
        </TableCell>
      )}
    </TableRow>
  )
}

function LinkDialog({ person, onClose }: { person: Person | null; onClose: () => void }) {
  const link = useMutation({
    mutationFn: (id: string) => api<{ path: string }>(`/admin/people/${id}/link`, "POST", {}),
    onError: (error) => toast.add({ title: "No link", description: error.message, type: "error" }),
  })
  const url = link.data && location.origin + link.data.path
  return (
    <Dialog
      open={Boolean(person)}
      onOpenChange={(open) => {
        if (open) return
        link.reset()
        onClose()
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Let {person?.name} back in</DialogTitle>
          <DialogDescription>
            For a new phone or a cleared browser. The link works once and stops after 10 minutes. Whoever opens it is signed in as them.
          </DialogDescription>
        </DialogHeader>
        {url ? (
          <>
            <QRCode value={url} />
            <Button
              variant="outline"
              size="lg"
              onClick={() => void navigator.clipboard.writeText(url).then(() => toast.add({ title: "Link copied", type: "success" }))}
            >
              Copy the link
            </Button>
          </>
        ) : (
          <Button size="lg" disabled={link.isPending} onClick={() => person && link.mutate(person.id)}>
            Make a link
          </Button>
        )}
      </DialogContent>
    </Dialog>
  )
}

export function People() {
  const me = useMe()
  const { fn } = useScope()
  const { data } = useSuspenseQuery(peopleQuery(fn))
  const [params, setParams] = useSearchParams()
  const [order, setOrder] = useState<Order>("seen")
  const [linking, setLinking] = useState<Person | null>(null)
  const [most, setMost] = useState(30)
  useLive()
  const find = params.get("find") ?? ""
  const list = data.filter((person) => person.name.toLowerCase().includes(find.toLowerCase())).sort(orders[order])
  const head = (value: Order, label: string) => (
    <button
      type="button"
      aria-pressed={order === value}
      className="flex items-center gap-1 font-bold aria-pressed:text-primary"
      onClick={() => setOrder(value)}
    >
      {label} {order === value && <ArrowDownIcon className="size-3.5" />}
    </button>
  )
  return (
    <>
      <PageHead title="People">Sorted by who was here last. Sort by leaves to see who needs help first. There is no ranking for members.</PageHead>
      <Card>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <InputGroup className="h-10 w-full max-w-72">
              <InputGroupAddon>
                <UsersIcon />
              </InputGroupAddon>
              <InputGroupInput
                type="search"
                placeholder="Find a name"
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
            <CloverKey labels={me.settings.leaves} />
          </div>
          {list.length === 0 ? (
            <Nothing icon={UsersIcon} title="Nobody with that name" />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{head("name", "Name")}</TableHead>
                  <TableHead>Function</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>{head("leaves", "Leaves")}</TableHead>
                  <TableHead className="text-right">Lessons</TableHead>
                  <TableHead className="text-right">Proof waiting</TableHead>
                  <TableHead>{head("seen", "Last here")}</TableHead>
                  {me.person.role === "admin" && <TableHead className="sr-only">Actions</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.slice(0, most).map((person) => (
                  <Row key={person.id} person={person} onLink={setLinking} />
                ))}
              </TableBody>
            </Table>
          )}
          {list.length > most && (
            <Button variant="outline" size="lg" className="mx-auto" onClick={() => setMost(most + 50)}>
              Show more
            </Button>
          )}
        </CardContent>
      </Card>
      <LinkDialog person={linking} onClose={() => setLinking(null)} />
    </>
  )
}
