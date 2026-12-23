import { useSuspenseQuery } from "@tanstack/react-query"
import { cn } from "cn"
import { CheckIcon, ClipboardCheckIcon, ExternalLinkIcon, HourglassIcon } from "lucide-react"
import { useState } from "react"

import { useLive } from "@/admin/live"
import { PageHead, useSave, useScope } from "@/admin/parts"
import { Nothing } from "@/components/states"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldLabel } from "@/components/ui/field"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { checksQuery, type Check, type CheckStatus } from "@/lib/api"
import { ago, count, groupBy } from "@/lib/format"
import { functionCode, useMe } from "@/lib/me"

const days = (value: string) => Math.floor((Date.now() - new Date(value).getTime()) / 86_400_000)

function CheckCard({ check }: { check: Check }) {
  const me = useMe()
  const [asking, setAsking] = useState(false)
  const [reply, setReply] = useState("")
  const save = useSave({ done: `${check.person} sees it on their first page` })
  // A sample has one real visitor, who may try both sides.
  const own = check.person_id === me.person.id && me.workspace.kind === "live"
  const late = check.status === "sent" && days(check.sent_at) >= 5
  const send = (confirm: boolean) => save.mutate({ path: `/checks/${check.id}`, body: { confirm, reply } })
  return (
    <Card className="h-full">
      <CardHeader>
        <div className="flex items-center gap-3">
          <Avatar className="size-10">
            <AvatarFallback className="bg-accent font-bold text-accent-foreground">{check.person[0]}</AvatarFallback>
          </Avatar>
          <div>
            <CardTitle className="font-sans text-base tracking-normal">
              {check.person}, {functionCode(me, check.function_id)}
            </CardTitle>
            <CardDescription>{check.task}</CardDescription>
          </div>
        </div>
        <CardAction className={cn("flex items-center gap-1 text-sm text-muted-foreground", late && "font-bold text-wait")}>
          {late && <HourglassIcon className="size-4" />} {ago(check.checked_at ?? check.sent_at)}
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-3">
        <blockquote className="rounded-lg bg-muted p-3 whitespace-pre-line">{check.note}</blockquote>
        {check.link && (
          <a
            href={check.link}
            target="_blank"
            rel="noreferrer noopener"
            className="flex w-fit items-center gap-1.5 text-sm font-bold text-primary underline-offset-4 hover:underline"
          >
            <ExternalLinkIcon className="size-4" /> Open their link
          </a>
        )}
        {check.status === "sent" && check.proof && (
          <p className="text-sm text-muted-foreground">
            <b className="text-foreground">Look for:</b> {check.proof}
          </p>
        )}
        {check.status !== "sent" && (
          <p className="text-sm text-muted-foreground">
            {check.checked_by ?? "A lead"} {check.status === "confirmed" ? "confirmed it" : "asked for one more thing"}
            {check.reply && `: ${check.reply}`}
          </p>
        )}
        {asking && (
          <Field>
            <FieldLabel htmlFor={`ask-${check.id}`}>What is still missing?</FieldLabel>
            <Textarea id={`ask-${check.id}`} autoFocus rows={2} maxLength={300} value={reply} onChange={(event) => setReply(event.target.value)} />
          </Field>
        )}
      </CardContent>
      {check.status === "sent" && (
        <CardFooter className="gap-2">
          {own ? (
            <p className="text-sm text-muted-foreground">Someone else has to confirm your own proof.</p>
          ) : asking ? (
            <>
              <Button size="lg" disabled={save.isPending || !reply.trim()} onClick={() => send(false)}>
                Send it back
              </Button>
              <Button size="lg" variant="ghost" onClick={() => setAsking(false)}>
                Cancel
              </Button>
            </>
          ) : (
            <>
              <Button size="lg" disabled={save.isPending} onClick={() => send(true)}>
                <CheckIcon data-icon="inline-start" /> I saw it, confirm
              </Button>
              <Button size="lg" variant="outline" onClick={() => setAsking(true)}>
                One more thing
              </Button>
            </>
          )}
        </CardFooter>
      )}
    </Card>
  )
}

/** Who keeps members waiting: one bar for each function, longest wait first. */
function WaitBars({ checks }: { checks: Check[] }) {
  const me = useMe()
  const { fixed, setFn } = useScope()
  const rows = groupBy(checks, (check) => check.function_id)
    .map(([id, list]) => ({ id, n: list.length, oldest: Math.max(...list.map((check) => days(check.sent_at))) }))
    .sort((a, b) => b.oldest - a.oldest || b.n - a.n)
  if (fixed || rows.length < 2) return null
  const most = Math.max(...rows.map((row) => row.n))
  return (
    <Card>
      <CardHeader>
        <CardTitle>Where proof is waiting</CardTitle>
        <CardDescription>A function that waited 5 days or more is amber.</CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="grid gap-x-8 gap-y-1 md:grid-cols-2">
          {rows.map((row) => (
            <li key={row.id}>
              <button
                type="button"
                onClick={() => setFn(row.id)}
                className="grid w-full grid-cols-[4.5rem_1fr_8.5rem] items-center gap-3 rounded-lg py-1.5 text-left text-sm outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring"
              >
                <b>{functionCode(me, row.id)}</b>
                <span className="h-4 rounded-sm bg-muted">
                  <span
                    className={cn("block h-full rounded-r-sm", row.oldest >= 5 ? "bg-wait-line" : "bg-primary")}
                    style={{ width: `${(row.n / most) * 100}%` }}
                  />
                </span>
                <span className="text-muted-foreground">
                  <b className="text-foreground tabular-nums">{row.n}</b>, oldest {count(row.oldest, "day")}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  )
}

export function Checks() {
  const { fn } = useScope()
  const { data } = useSuspenseQuery(checksQuery(fn))
  const [tab, setTab] = useState<CheckStatus>("sent")
  const [most, setMost] = useState(12)
  const [newest, setNewest] = useState(false)
  useLive()
  const waiting = data.filter((check) => check.status === "sent")
  const list = data.filter((check) => check.status === tab)
  if (newest) list.sort((a, b) => b.sent_at.localeCompare(a.sent_at))
  const tabs: { value: CheckStatus; label: string }[] = [
    { value: "sent", label: `Waiting (${waiting.length})` },
    { value: "confirmed", label: "Confirmed" },
    { value: "returned", label: "Sent back" },
  ]
  return (
    <>
      <PageHead title="Field checks">A quiz cannot show that someone did it. A lead who saw it can.</PageHead>
      <WaitBars checks={waiting} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs
          value={tab}
          onValueChange={(value) => {
            setTab(value as CheckStatus)
            setMost(12)
          }}
        >
          <TabsList className="h-10!">
            {tabs.map((item) => (
              <TabsTrigger key={item.value} value={item.value} className="px-4">
                {item.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <NativeSelect aria-label="Order" value={newest ? "newest" : "longest"} onChange={(event) => setNewest(event.target.value === "newest")}>
          <NativeSelectOption value="longest">Longest wait first</NativeSelectOption>
          <NativeSelectOption value="newest">Newest first</NativeSelectOption>
        </NativeSelect>
      </div>
      {list.length === 0 && (
        <Nothing icon={ClipboardCheckIcon} title={tab === "sent" ? "Nothing waits for you" : "Nothing here yet"}>
          Members send a sentence or a link after they used a skill in the field.
        </Nothing>
      )}
      <ul className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
        {list.slice(0, most).map((check) => (
          <li key={check.id}>
            <CheckCard check={check} />
          </li>
        ))}
      </ul>
      {list.length > most && (
        <Button variant="outline" size="lg" className="mx-auto" onClick={() => setMost(most + 24)}>
          Show {Math.min(24, list.length - most)} more
        </Button>
      )}
    </>
  )
}
