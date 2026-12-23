import { useMutation, useSuspenseQuery } from "@tanstack/react-query"
import { cn } from "cn"
import {
  DatabaseIcon,
  DownloadIcon,
  FlagIcon,
  FootprintsIcon,
  HistoryIcon,
  KeyRoundIcon,
  LayersIcon,
  MessageCircleQuestionIcon,
  PaletteIcon,
  PlusIcon,
  ShieldCheckIcon,
  SlidersHorizontalIcon,
  SproutIcon,
  TargetIcon,
  Undo2Icon,
  UsersRoundIcon,
} from "lucide-react"
import { useState, type CSSProperties, type ReactNode } from "react"
import { useSearchParams } from "react-router"

import { RemoveButton, useDraft } from "@/admin/form"
import { undo, useSave } from "@/admin/parts"
import { TopBar } from "@/admin/top-bar"
import { StepIcon } from "@/components/art"
import { CloverGlyph, CloverMark } from "@/components/clover"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Slider } from "@/components/ui/slider"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import { toast } from "@/components/ui/toast"
import { api, changesQuery, leafOrder, queryClient, type Change, type FunctionItem, type Settings as SiteSettings, type Stage } from "@/lib/api"
import { contrastWithWhite } from "@/lib/color"
import { ago, longDay, percent } from "@/lib/format"
import { useMe } from "@/lib/me"

const panel = "flex flex-col gap-5 rounded-3xl bg-card p-5 shadow-sm ring-1 ring-foreground/6 md:p-7"

const swatches = [
  { color: "#93001e", name: "Nirvana red" },
  { color: "#0a5dc2", name: "Blue" },
  { color: "#17694a", name: "Green" },
  { color: "#5b2a86", name: "Purple" },
  { color: "#9c3f0c", name: "Orange" },
  { color: "#3a3f4b", name: "Graphite" },
]

/** The member side in small, drawn with the settings that are not saved yet. */
function PhonePreview({ draft }: { draft: SiteSettings }) {
  return (
    <div
      className="brand-scope mx-auto w-full max-w-64 overflow-hidden rounded-[2.2rem] border-8 border-foreground bg-background shadow-xl"
      style={{ "--brand": draft.color } as CSSProperties}
      aria-hidden
    >
      <div className="flex items-center gap-2 px-4 py-3 font-heading text-sm font-extrabold scene">
        <CloverMark className="size-5 text-petal" /> <span className="truncate">{draft.name || "Name"}</span>
      </div>
      {draft.note && <p className="bg-accent px-4 py-1.5 text-center text-xs text-accent-foreground">{draft.note}</p>}
      <div className="flex flex-col items-center gap-3 px-4 py-7 text-center scene">
        <CloverGlyph leaves={{ understand: 1, remember: 1, apply: 0, proven: 0 }} tone="dark" className="size-20" />
        <p className="font-heading text-xl leading-tight font-extrabold">Practice 7 cards</p>
        <span className="w-full rounded-lg bg-paper px-3 py-2 text-sm font-bold text-primary">Start</span>
      </div>
      <ul className="grid grid-cols-4 bg-card py-4 text-center text-[0.62rem] font-bold">
        {leafOrder
          .filter((leaf) => draft.tasks || (leaf !== "apply" && leaf !== "proven"))
          .map((leaf) => (
            <li key={leaf} className="flex flex-col items-center gap-1">
              <StepIcon leaf={leaf} className="size-5 text-primary" />
              <span className="max-w-full truncate px-0.5">{draft.leaves[leaf]}</span>
            </li>
          ))}
      </ul>
      {draft.ask_sure && (
        <div className="grid grid-cols-2 gap-1.5 bg-card px-3 pb-4 text-center text-xs font-bold">
          <span className="rounded-lg border py-2">Not sure</span>
          <span className="rounded-lg bg-primary py-2 text-white">I am sure</span>
        </div>
      )}
    </div>
  )
}

type Draft = ReturnType<typeof useDraft<SiteSettings>>

function Look({ draft, set, isLight }: { draft: SiteSettings; set: Draft["set"]; isLight: boolean }) {
  return (
    <FieldGroup>
      <FieldSet data-invalid={isLight || undefined}>
        <FieldLegend variant="label">Colour</FieldLegend>
        <div className="flex flex-wrap items-center gap-3">
          {swatches.map((swatch) => (
            <button
              key={swatch.color}
              type="button"
              aria-label={swatch.name}
              aria-pressed={draft.color === swatch.color}
              onClick={() => set({ color: swatch.color })}
              className="size-12 rounded-full ring-offset-3 ring-offset-card outline-none focus-visible:ring-3 focus-visible:ring-ring aria-pressed:ring-3 aria-pressed:ring-foreground"
              style={{ background: swatch.color }}
            />
          ))}
          <input
            type="color"
            aria-label="Another colour"
            className="size-12 cursor-pointer appearance-none rounded-full border-2 border-dashed border-input bg-transparent p-1.5 outline-none focus-visible:ring-3 focus-visible:ring-ring [&::-webkit-color-swatch]:rounded-full [&::-webkit-color-swatch]:border-0 [&::-webkit-color-swatch-wrapper]:p-0"
            value={draft.color}
            onChange={(event) => set({ color: event.target.value })}
          />
        </div>
        {isLight && <FieldError>White text is hard to read on this colour. Pick a darker one.</FieldError>}
      </FieldSet>
      <Field>
        <FieldLabel htmlFor="site-name">Name of the site</FieldLabel>
        <Input id="site-name" className="h-11" required maxLength={40} value={draft.name} onChange={(event) => set({ name: event.target.value })} />
      </Field>
      <Field>
        <FieldLabel htmlFor="site-note">Notice for everyone</FieldLabel>
        <Input
          id="site-note"
          className="h-11"
          maxLength={240}
          placeholder="Finish the route course before Friday"
          value={draft.note}
          onChange={(event) => set({ note: event.target.value })}
        />
      </Field>
    </FieldGroup>
  )
}

const goals = [
  { leaf: "understand", field: "understand_at", name: "Share of questions", about: "questions right at the first try" },
  { leaf: "remember", field: "remember_at", name: "Share of cards", about: "cards still known after 3 days" },
] as const

const switches = [
  { name: "ask_sure", label: "Ask “are you sure?”", icon: TargetIcon },
  { name: "voices", label: "Notes without a name", icon: MessageCircleQuestionIcon },
  { name: "tasks", label: "Field tasks and proof", icon: FootprintsIcon },
] as const

function Rules({ draft, set }: { draft: SiteSettings; set: Draft["set"] }) {
  return (
    <FieldGroup className="gap-7">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {leafOrder.map((leaf, i) => (
          <Field key={leaf} className="items-center">
            <StepIcon leaf={leaf} className="mx-auto size-8! text-primary" />
            <FieldLabel htmlFor={`leaf-${leaf}`} className="sr-only">
              Leaf {i + 1}
            </FieldLabel>
            <Input
              id={`leaf-${leaf}`}
              required
              maxLength={16}
              className="h-11 text-center font-bold"
              value={draft.leaves[leaf]}
              onChange={(event) => set({ leaves: { ...draft.leaves, [leaf]: event.target.value } })}
            />
          </Field>
        ))}
      </div>
      {goals.map(({ leaf, field, name, about }) => (
        <Field key={field}>
          <span className="flex items-end gap-3">
            <StepIcon leaf={leaf} className="size-7 text-primary" />
            <span className="font-heading text-3xl leading-none font-extrabold tabular-nums">{percent(draft[field])}%</span>
            <span className="text-sm text-muted-foreground">{about}</span>
          </span>
          <Slider
            aria-label={name}
            min={30}
            max={100}
            step={5}
            value={[percent(draft[field])]}
            onValueChange={(value) => set({ [field]: (Array.isArray(value) ? value[0] : value) / 100 })}
          />
        </Field>
      ))}
      <ul className="divide-y">
        {switches.map(({ name, label, icon: Icon }) => (
          <li key={name} className="flex min-h-15 items-center gap-3.5">
            <Icon className="size-6 text-primary" />
            <FieldLabel htmlFor={name} className="flex-1 text-base">
              {label}
            </FieldLabel>
            <Switch id={name} checked={draft[name]} onCheckedChange={(on) => set({ [name]: on })} />
          </li>
        ))}
      </ul>
    </FieldGroup>
  )
}

/** Look and Rules share one draft, so a change in one is not lost when the other opens. */
function SiteForm({ tab }: { tab: "look" | "rules" }) {
  const { settings } = useMe()
  const { draft, set, changed } = useDraft(settings)
  const save = useSave({ done: "The site is updated for everyone" })
  const isLight = contrastWithWhite(draft.color) < 4.5
  return (
    <div className="grid items-start gap-6 *:min-w-0 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <form
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault()
          save.mutate({ path: "/settings", method: "PATCH", body: draft })
        }}
      >
        <section className={panel}>{tab === "look" ? <Look draft={draft} set={set} isLight={isLight} /> : <Rules draft={draft} set={set} />}</section>
        {changed && (
          <div className="sticky bottom-[calc(5rem+env(safe-area-inset-bottom))] z-10 flex arrive gap-2 rounded-2xl border bg-card p-3 shadow-lg md:bottom-4">
            <Button size="xl" variant="ghost" type="button" onClick={() => set(settings)}>
              Put it back
            </Button>
            <Button size="xl" className="flex-1" type="submit" disabled={save.isPending || isLight}>
              {save.isPending && <Spinner data-icon="inline-start" />}
              Save for everyone
            </Button>
          </div>
        )}
      </form>
      <PhonePreview draft={draft} />
    </div>
  )
}

function NameList({ kind, title, icon, rows }: { kind: "functions" | "stages"; title: string; icon: ReactNode; rows: (FunctionItem | Stage)[] }) {
  const [draft, setDraft] = useState({ code: "", name: "" })
  const rename = useSave()
  const add = useSave({ done: "Added", onDone: () => setDraft({ code: "", name: "" }) })
  const most = kind === "functions" ? 12 : 8
  const patch = (row: FunctionItem | Stage, field: "code" | "name", value: string) => {
    if (value.trim() && value !== row[field]) rename.mutate({ path: `/items/${kind}/${row.id}`, method: "PATCH", body: { [field]: value } })
  }
  return (
    <section className={panel}>
      <h2 className="flex items-center gap-2.5 text-xl [&_svg]:size-5 [&_svg]:text-primary">
        {icon} {title}
      </h2>
      <div className="flex flex-col gap-2">
        {rows.map((row) => (
          <div key={row.id + row.code + row.name} className="flex gap-2">
            <Input
              aria-label="Short name"
              className="h-10 w-24 shrink-0 font-bold"
              maxLength={most}
              defaultValue={row.code}
              onBlur={(event) => patch(row, "code", event.target.value)}
            />
            <Input
              aria-label={`Full name of ${row.code}`}
              className="h-10"
              maxLength={80}
              defaultValue={row.name}
              onBlur={(event) => patch(row, "name", event.target.value)}
            />
            <RemoveButton path={`/items/${kind}/${row.id}`} name={row.name}>
              {kind === "functions" ? "This only works when nobody and nothing belongs to it." : "Its plan and results are no longer shown."}
            </RemoveButton>
          </div>
        ))}
        <form
          className="flex gap-2 pt-2"
          onSubmit={(event) => {
            event.preventDefault()
            add.mutate({ path: `/items/${kind}`, body: draft })
          }}
        >
          <Input
            aria-label="New short name"
            className="h-10 w-24 shrink-0 border-dashed"
            required
            maxLength={most}
            placeholder="Short"
            value={draft.code}
            onChange={(event) => setDraft({ ...draft, code: event.target.value })}
          />
          <Input
            aria-label="New full name"
            className="h-10 border-dashed"
            required
            maxLength={kind === "functions" ? 80 : 40}
            placeholder="Full name"
            value={draft.name}
            onChange={(event) => setDraft({ ...draft, name: event.target.value })}
          />
          <Button type="submit" variant="outline" size="icon-lg" className="size-10" aria-label="Add" disabled={add.isPending}>
            <PlusIcon />
          </Button>
        </form>
      </div>
    </section>
  )
}

const files = [
  { name: "progress", title: "Progress", icon: SproutIcon },
  { name: "skills", title: "Skills", icon: CloverMark },
  { name: "answers", title: "Answers", icon: TargetIcon },
  { name: "questions", title: "Questions", icon: MessageCircleQuestionIcon },
  { name: "checks", title: "Proof", icon: ShieldCheckIcon },
  { name: "feedback", title: "Notes", icon: LayersIcon },
  { name: "decisions", title: "Decisions", icon: FlagIcon },
]

function Files() {
  const tile =
    "flex h-32 flex-col items-center justify-center gap-2.5 rounded-2xl bg-card font-bold shadow-sm ring-1 ring-foreground/6 outline-none transition-[box-shadow,scale] duration-200 hover:ring-ring focus-visible:ring-3 focus-visible:ring-ring active:scale-96"
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {files.map(({ name, title, icon: Icon }) => (
        <li key={name}>
          <a href={`/api/admin/export/${name}.csv`} download className={tile} aria-label={`Download ${title}`}>
            <Icon className="size-7 text-primary" />
            <span className="flex items-center gap-1.5">
              {title} <DownloadIcon className="size-4 text-muted-foreground" />
            </span>
          </a>
        </li>
      ))}
      <li>
        <a href="/api/admin/backup.json" download className={cn(tile, "bg-primary text-primary-foreground")}>
          <DatabaseIcon className="size-7" />
          <span className="flex items-center gap-1.5">
            Everything <DownloadIcon className="size-4" />
          </span>
        </a>
      </li>
    </ul>
  )
}

const what: { [entity: string]: string } = {
  courses: "course",
  topics: "topic",
  lessons: "lesson",
  questions: "question",
  cards: "card",
  tasks: "field task",
  skills: "skill",
  peaks: "event",
  functions: "function",
  stages: "result",
  people: "person",
  settings: "site",
}
const did: { [action in Change["action"]]: string } = { create: "added a", update: "changed a", remove: "removed a" }

function History() {
  const { data } = useSuspenseQuery(changesQuery)
  const [most, setMost] = useState(12)
  return (
    <section className={panel}>
      {data.length === 0 && <p className="text-muted-foreground">No changes yet.</p>}
      <ul className="-my-2 divide-y">
        {data.slice(0, most).map((change) => (
          <li key={change.id} className="flex min-h-16 items-center gap-3 py-2">
            <span className={cn("min-w-0 flex-1", change.undone_at && "line-through opacity-60")}>
              <b className="block truncate">{change.label}</b>
              <span className="text-sm text-muted-foreground">
                {change.who ?? "Someone"} {did[change.action]} {what[change.entity] ?? change.entity}, {ago(change.created_at)}
              </span>
            </span>
            {change.undone_at ? (
              <span className="text-sm font-bold text-muted-foreground">Undone</span>
            ) : (
              <Button variant="outline" size="xl" className="h-11 rounded-full" onClick={() => void undo(change.id)}>
                <Undo2Icon data-icon="inline-start" /> Undo
              </Button>
            )}
          </li>
        ))}
      </ul>
      {data.length > most && (
        <Button variant="ghost" size="xl" onClick={() => setMost(most + 20)}>
          Show more
        </Button>
      )}
    </section>
  )
}

function Access() {
  const { workspace } = useMe()
  const [form, setForm] = useState({ code: "", name: "" })
  const renew = useSave({ done: "New code. The old one no longer works." })
  const keep = useMutation({
    mutationFn: () => api("/admin/keep", "POST", form),
    onSuccess: async () => {
      toast.add({ title: "This workspace is yours now", description: "The invented people are gone. Invite the real ones.", type: "success" })
      await queryClient.invalidateQueries()
    },
  })
  return (
    <div className="grid items-start gap-5 *:min-w-0 lg:grid-cols-2">
      <section className={cn(panel, "items-center text-center")}>
        <h2 className="text-xl">Join code</h2>
        <p className="font-heading text-4xl font-extrabold tracking-[0.18em] text-primary">{workspace.join_code}</p>
        <Button variant="outline" size="xl" disabled={renew.isPending} onClick={() => renew.mutate({ path: "/codes/join" })}>
          Make a new code
        </Button>
      </section>
      {workspace.kind === "sample" && workspace.expires_at && (
        <section className={panel}>
          <h2 className="text-xl">Keep this workspace</h2>
          <form
            onSubmit={(event) => {
              event.preventDefault()
              keep.mutate()
            }}
          >
            <FieldGroup>
              <FieldDescription>
                A sample is deleted on {longDay(workspace.expires_at)}. Keep it, and the invented people leave while your courses stay.
              </FieldDescription>
              <div className="grid grid-cols-2 gap-3">
                <Field>
                  <FieldLabel htmlFor="keep-name">Your name</FieldLabel>
                  <Input
                    id="keep-name"
                    required
                    maxLength={40}
                    className="h-11"
                    value={form.name}
                    onChange={(event) => setForm({ ...form, name: event.target.value })}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="keep-code">Owner code</FieldLabel>
                  <Input
                    id="keep-code"
                    type="password"
                    autoComplete="off"
                    required
                    className="h-11"
                    value={form.code}
                    onChange={(event) => setForm({ ...form, code: event.target.value })}
                  />
                </Field>
              </div>
              {keep.error && <FieldError>{keep.error.message}</FieldError>}
              <Button variant="outline" size="xl" type="submit" disabled={keep.isPending}>
                Keep it
              </Button>
            </FieldGroup>
          </form>
        </section>
      )}
    </div>
  )
}

const tabs = [
  { value: "look", label: "Look", icon: PaletteIcon },
  { value: "rules", label: "Rules", icon: SlidersHorizontalIcon },
  { value: "teams", label: "Teams", icon: UsersRoundIcon },
  { value: "files", label: "Files", icon: DownloadIcon },
  { value: "history", label: "History", icon: HistoryIcon },
  { value: "access", label: "Access", icon: KeyRoundIcon },
]

export function Settings() {
  const { functions, stages, settings } = useMe()
  const [params, setParams] = useSearchParams()
  const tab = params.get("tab") ?? "look"
  return (
    <>
      <TopBar title="Settings" />
      <nav aria-label="Settings" className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {tabs.map(({ value, label, icon: Icon }) => (
          <button
            key={value}
            type="button"
            aria-current={tab === value || undefined}
            onClick={() => setParams({ tab: value }, { replace: true })}
            className="flex h-19 flex-col items-center justify-center gap-1.5 rounded-2xl bg-card text-sm font-bold text-muted-foreground shadow-sm ring-1 ring-foreground/6 transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring aria-current:bg-primary aria-current:text-primary-foreground"
          >
            <Icon className="size-6" /> {label}
          </button>
        ))}
      </nav>
      {(tab === "look" || tab === "rules") && <SiteForm key={JSON.stringify(settings)} tab={tab} />}
      {tab === "teams" && (
        <div className="grid items-start gap-5 *:min-w-0 lg:grid-cols-2">
          <NameList kind="functions" title="Functions" icon={<UsersRoundIcon />} rows={functions} />
          <NameList kind="stages" title="Results" icon={<FlagIcon />} rows={stages} />
        </div>
      )}
      {tab === "files" && <Files />}
      {tab === "history" && <History />}
      {tab === "access" && <Access />}
    </>
  )
}
