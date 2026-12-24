import { useMutation, useSuspenseQuery } from "@tanstack/react-query"
import {
  CircleAlertIcon,
  CopyIcon,
  ExternalLinkIcon,
  FlagIcon,
  LaptopIcon,
  MessageCircleIcon,
  RefreshCwIcon,
  ShieldCheckIcon,
  TableIcon,
} from "lucide-react"
import { useState, type ReactNode } from "react"
import { Navigate } from "react-router"

import { RemoveButton } from "@/admin/form"
import { useSave } from "@/admin/parts"
import script from "@/admin/sheet-script.gs?raw"
import { TopBar } from "@/admin/top-bar"
import { Scene } from "@/components/art"
import { ButtonAnchor } from "@/components/button-link"
import { Button } from "@/components/ui/button"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"
import { api, queryClient, sheetQuery, type SheetLink } from "@/lib/api"
import { copyText } from "@/lib/copy"
import { ago } from "@/lib/format"
import { useMe } from "@/lib/me"

const panel = "rounded-3xl bg-card shadow-sm ring-1 ring-foreground/6"

function Step({ n, title, how, children }: { n: number; title: string; how?: string; children?: ReactNode }) {
  return (
    <li className="flex gap-4 py-5">
      <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-primary font-heading text-lg text-primary-foreground">
        {n}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div>
          <h2 className="text-lg leading-10">{title}</h2>
          {how && <p className="text-muted-foreground">{how}</p>}
        </div>
        {children}
      </div>
    </li>
  )
}

function Connect() {
  const [url, setUrl] = useState("")
  const connect = useMutation({
    mutationFn: () => api<SheetLink>("/admin/sheet", "POST", { url }),
    onSuccess: async (link) => {
      toast.add({ title: "The sheet is live", type: "success" })
      queryClient.setQueryData(sheetQuery.queryKey, link)
      // A sample with a sheet stays longer, and the page shows until when.
      await queryClient.invalidateQueries({ queryKey: ["me"] })
    },
  })
  return (
    <div className="grid items-start gap-5 *:min-w-0 lg:grid-cols-[1fr_1.35fr]">
      <section className="flex flex-col items-center gap-4 rounded-3xl p-6 text-center scene lg:sticky lg:top-6 lg:py-12">
        <Scene name="sheet" className="h-36 lg:h-56" />
        <p className="font-heading text-2xl font-extrabold text-balance lg:text-3xl">Your numbers, live in Google Sheets</p>
        <p className="text-paper/80">Tick or type there, and it changes here.</p>
        <p className="flex items-center gap-2 rounded-full bg-white/12 px-3.5 py-1.5 text-sm font-bold md:hidden">
          <LaptopIcon className="size-4" /> Set this up on a laptop
        </p>
      </section>
      <section className={`${panel} px-5 md:px-7`}>
        <ol className="divide-y">
          <Step n={1} title="Copy the script">
            <Button variant="outline" size="xl" className="w-fit" aria-label="Copy the script" onClick={() => void copyText(script, "Script copied")}>
              <CopyIcon data-icon="inline-start" /> Copy
            </Button>
          </Step>
          <Step
            n={2}
            title="Paste it in your dashboard sheet"
            how="Open that sheet, then Extensions, Apps Script. Replace what is there, then save."
          />
          <Step n={3} title="Deploy it" how="Deploy, New deployment, Web app. Execute as: Me. Access: Anyone." />
          <Step n={4} title="Paste the link">
            <form
              className="flex flex-col gap-3"
              onSubmit={(event) => {
                event.preventDefault()
                connect.mutate()
              }}
            >
              <Field data-invalid={connect.isError || undefined}>
                <FieldLabel htmlFor="script-link" className="sr-only">
                  Web app link
                </FieldLabel>
                <Input
                  id="script-link"
                  required
                  autoComplete="off"
                  spellCheck={false}
                  className="h-12"
                  placeholder="https://script.google.com/…/exec"
                  aria-invalid={connect.isError || undefined}
                  value={url}
                  onChange={(event) => setUrl(event.target.value)}
                />
                {connect.error && <FieldError>{connect.error.message}</FieldError>}
              </Field>
              <Button type="submit" size="xl" className="h-14 text-lg" disabled={connect.isPending}>
                {connect.isPending && <Spinner data-icon="inline-start" />}
                {connect.isPending ? "Filling the sheet" : "Connect"}
              </Button>
            </form>
          </Step>
        </ol>
      </section>
    </div>
  )
}

const powers = [
  { icon: ShieldCheckIcon, label: "Confirm proof" },
  { icon: MessageCircleIcon, label: "Answer notes" },
  { icon: TableIcon, label: "Type results" },
  { icon: FlagIcon, label: "Assign the decision" },
]

function Linked({ link }: { link: SheetLink }) {
  const resend = useSave({ done: "Sent again" })
  return (
    <>
      <section className="grid items-center gap-6 rounded-3xl p-6 scene md:grid-cols-[1fr_auto] md:p-10">
        <div className="flex flex-col items-start gap-4 max-md:order-last">
          <p className="flex items-center gap-2 rounded-full bg-white/12 px-3.5 py-1.5 text-sm font-bold" role="status">
            <span className={`size-2.5 rounded-full ${link.error ? "bg-wait-line" : "animate-pulse bg-petal"}`} />
            {link.error ? "Paused" : `Live, sent ${ago(link.sent_at)}`}
          </p>
          <h2 className="text-2xl md:text-4xl">{link.title}</h2>
          <ButtonAnchor href={link.sheet_url} target="_blank" rel="noreferrer" variant="paper" size="xl" className="h-14 text-lg max-md:w-full">
            <ExternalLinkIcon data-icon="inline-start" /> Open the sheet
          </ButtonAnchor>
        </div>
        <Scene name="sheet" className="h-36 max-md:mx-auto md:h-52" />
      </section>
      {link.error && (
        <p role="alert" className="flex items-center gap-3 rounded-2xl bg-wait-soft p-4 font-bold text-wait">
          <CircleAlertIcon className="size-5 shrink-0" /> {link.error}
        </p>
      )}
      <section className={`${panel} flex flex-col gap-4 p-5 md:p-7`}>
        <h2 className="text-xl">You can do this there too</h2>
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {powers.map(({ icon: Icon, label }) => (
            <li key={label} className="flex h-28 flex-col items-center justify-center gap-2.5 rounded-2xl bg-muted px-2 text-center font-bold">
              <Icon className="size-7 text-primary" /> {label}
            </li>
          ))}
        </ul>
        <p className="text-muted-foreground">Everyone who can edit the sheet can do this. Share it with others as Viewer.</p>
      </section>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="xl" className="bg-card" disabled={resend.isPending} onClick={() => resend.mutate({ path: "/sheet/resend" })}>
          {resend.isPending ? <Spinner data-icon="inline-start" /> : <RefreshCwIcon data-icon="inline-start" />} Send it all again
        </Button>
        <RemoveButton label="Disconnect" path="/sheet" name="the link to this sheet">
          The sheet keeps its last numbers. You can connect it again.
        </RemoveButton>
      </div>
    </>
  )
}

function SheetPage() {
  const { data } = useSuspenseQuery(sheetQuery)
  return (
    <>
      <TopBar title="Sheet" />
      {data.linked ? <Linked link={data} /> : <Connect />}
    </>
  )
}

export function Sheet() {
  const { person } = useMe()
  return person.role === "admin" ? <SheetPage /> : <Navigate to="/admin" replace />
}
