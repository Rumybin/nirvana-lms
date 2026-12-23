import { useMutation } from "@tanstack/react-query"
import { cn } from "cn"
import { PlusIcon } from "lucide-react"
import { useState, type CSSProperties } from "react"

import { RemoveButton, useDraft } from "@/admin/form"
import { PageHead, useSave } from "@/admin/parts"
import { CloverKey, CloverMark } from "@/components/clover"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldContent, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Slider } from "@/components/ui/slider"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import { toast } from "@/components/ui/toast"
import { api, leafOrder, queryClient, type FunctionItem, type Settings, type Stage } from "@/lib/api"
import { contrastWithWhite } from "@/lib/color"
import { longDay, percent } from "@/lib/format"
import { useMe } from "@/lib/me"

const swatches = [
  { color: "#93001e", name: "Nirvana red" },
  { color: "#0a5dc2", name: "Blue" },
  { color: "#17694a", name: "Green" },
  { color: "#5b2a86", name: "Purple" },
  { color: "#9c3f0c", name: "Orange" },
  { color: "#3a3f4b", name: "Graphite" },
]

/** The member side in small, drawn with the settings that are not saved yet. */
function PhonePreview({ draft }: { draft: Settings }) {
  return (
    <div
      className="brand-scope mx-auto w-full max-w-72 overflow-hidden rounded-[2.2rem] border-8 border-foreground bg-background shadow-xl"
      style={{ "--brand": draft.color } as CSSProperties}
      aria-hidden
    >
      <div className="flex items-center gap-2 px-4 py-3 font-heading text-sm font-extrabold scene">
        <CloverMark className="size-5 text-petal" /> <span className="truncate">{draft.name || "Name"}</span>
      </div>
      {draft.note && <p className="bg-accent px-4 py-1.5 text-center text-xs text-accent-foreground">{draft.note}</p>}
      <div className="flex flex-col items-start gap-3 px-4 py-5 scene">
        <p className="font-heading text-xl leading-tight font-extrabold">7 cards are ready for you</p>
        <p className="text-sm text-paper/85">{draft.welcome}</p>
        <span className="rounded-lg bg-paper px-3 py-2 text-sm font-bold text-primary">Start the cards</span>
      </div>
      <div className="flex flex-col gap-3 p-4">
        <CloverKey labels={draft.leaves} className="grid grid-cols-2 text-xs" />
        <div className="rounded-xl border bg-card p-3 text-sm">
          <p className="font-bold">Which step comes after Accepted?</p>
          <p className="mt-2 rounded-lg border border-primary bg-accent px-2 py-1.5">Approved</p>
          {draft.ask_sure ? (
            <div className="mt-2 grid grid-cols-2 gap-1.5 text-center text-xs font-bold">
              <span className="rounded-lg border py-2">Not sure</span>
              <span className="rounded-lg bg-primary py-2 text-white">I am sure</span>
            </div>
          ) : (
            <span className="mt-2 block rounded-lg bg-primary py-2 text-center text-xs font-bold text-white">Check</span>
          )}
        </div>
        {draft.voices && <span className="w-fit rounded-lg border bg-card px-3 py-2 text-xs">This part is not clear</span>}
        {draft.tasks && <span className="rounded-xl border bg-card p-3 text-xs">Use it: explain the route in two minutes</span>}
      </div>
    </div>
  )
}

function SettingsForm() {
  const { settings } = useMe()
  const { draft, set, changed } = useDraft(settings)
  const save = useSave({ done: "The site is updated for everyone" })
  const isLight = contrastWithWhite(draft.color) < 4.5
  const switches: { name: "ask_sure" | "voices" | "tasks"; label: string; about: string }[] = [
    {
      name: "ask_sure",
      label: "Ask “are you sure?” with every answer",
      about: "Shows the people who are sure and wrong. They are the ones who pass it on.",
    },
    {
      name: "voices",
      label: "Let members say a part is not clear",
      about: "Without a name. In a function with fewer than five people the function is hidden too.",
    },
    { name: "tasks", label: "Field tasks and confirmation", about: "Off means a skill ends at remembering." },
  ]
  return (
    <div className="grid items-start gap-5 *:min-w-0 lg:grid-cols-[1fr_20rem]">
      <form
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault()
          save.mutate({ path: "/settings", method: "PATCH", body: draft })
        }}
      >
        <Card>
          <CardHeader>
            <CardTitle>Look</CardTitle>
          </CardHeader>
          <CardContent>
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="site-name">Name of the site</FieldLabel>
                <Input id="site-name" required maxLength={40} value={draft.name} onChange={(event) => set({ name: event.target.value })} />
              </Field>
              <Field>
                <FieldLabel htmlFor="site-welcome">Line on the first page</FieldLabel>
                <Input id="site-welcome" required maxLength={120} value={draft.welcome} onChange={(event) => set({ welcome: event.target.value })} />
              </Field>
              <Field>
                <FieldLabel htmlFor="site-note">Notice for everyone</FieldLabel>
                <Input
                  id="site-note"
                  maxLength={240}
                  placeholder="For example: finish the route course before Friday"
                  value={draft.note}
                  onChange={(event) => set({ note: event.target.value })}
                />
              </Field>
              <FieldSet data-invalid={isLight || undefined}>
                <FieldLegend variant="label">Main colour</FieldLegend>
                <div className="flex flex-wrap items-center gap-2">
                  {swatches.map((swatch) => (
                    <button
                      key={swatch.color}
                      type="button"
                      aria-label={swatch.name}
                      aria-pressed={draft.color === swatch.color}
                      onClick={() => set({ color: swatch.color })}
                      className="size-10 rounded-full ring-offset-2 ring-offset-card outline-none focus-visible:ring-3 focus-visible:ring-ring aria-pressed:ring-3 aria-pressed:ring-foreground"
                      style={{ background: swatch.color }}
                    />
                  ))}
                  <label className="flex h-10 cursor-pointer items-center gap-2 rounded-full border px-3 text-sm has-focus-visible:ring-3 has-focus-visible:ring-ring">
                    <input
                      type="color"
                      className="size-6 cursor-pointer appearance-none border-0 bg-transparent p-0"
                      value={draft.color}
                      onChange={(event) => set({ color: event.target.value })}
                    />
                    Another colour
                  </label>
                </div>
                {isLight && <FieldError>White text is hard to read on this colour. Pick a darker one.</FieldError>}
              </FieldSet>
            </FieldGroup>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>How learning counts</CardTitle>
            <CardDescription>The names of the four leaves, and when a leaf grows.</CardDescription>
          </CardHeader>
          <CardContent>
            <FieldGroup>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {leafOrder.map((leaf, i) => (
                  <Field key={leaf}>
                    <FieldLabel htmlFor={`leaf-${leaf}`}>Leaf {i + 1}</FieldLabel>
                    <Input
                      id={`leaf-${leaf}`}
                      required
                      maxLength={16}
                      value={draft.leaves[leaf]}
                      onChange={(event) => set({ leaves: { ...draft.leaves, [leaf]: event.target.value } })}
                    />
                  </Field>
                ))}
              </div>
              <Field>
                <FieldLabel>
                  {draft.leaves.understand}: {percent(draft.understand_at)}% of the questions right at the first try
                </FieldLabel>
                <Slider
                  aria-label="Share of questions"
                  min={30}
                  max={100}
                  step={5}
                  value={[percent(draft.understand_at)]}
                  onValueChange={(value) => set({ understand_at: (Array.isArray(value) ? value[0] : value) / 100 })}
                />
              </Field>
              <Field>
                <FieldLabel>
                  {draft.leaves.remember}: {percent(draft.remember_at)}% of the cards still known after 3 days or more
                </FieldLabel>
                <Slider
                  aria-label="Share of cards"
                  min={30}
                  max={100}
                  step={5}
                  value={[percent(draft.remember_at)]}
                  onValueChange={(value) => set({ remember_at: (Array.isArray(value) ? value[0] : value) / 100 })}
                />
              </Field>
              {switches.map((item) => (
                <Field key={item.name} orientation="horizontal">
                  <Switch id={item.name} checked={draft[item.name]} onCheckedChange={(on) => set({ [item.name]: on })} />
                  <FieldContent>
                    <FieldLabel htmlFor={item.name}>{item.label}</FieldLabel>
                    <FieldDescription>{item.about}</FieldDescription>
                  </FieldContent>
                </Field>
              ))}
            </FieldGroup>
          </CardContent>
        </Card>
        {changed && (
          <div className="sticky bottom-4 z-10 flex arrive flex-wrap items-center gap-2 rounded-2xl border bg-card p-3 pl-4 shadow-lg">
            <p className="flex-1 font-bold">Not saved yet</p>
            <Button size="lg" variant="ghost" type="button" onClick={() => set(settings)}>
              Put it back
            </Button>
            <Button size="lg" type="submit" disabled={save.isPending || isLight}>
              {save.isPending && <Spinner data-icon="inline-start" />}
              Save for everyone
            </Button>
          </div>
        )}
      </form>
      <div className="flex flex-col gap-3 lg:sticky lg:top-20">
        <PhonePreview draft={draft} />
        <p className="text-center text-sm text-muted-foreground">Preview. Members see it after you save.</p>
      </div>
    </div>
  )
}

function NameList({ kind, title, about, rows }: { kind: "functions" | "stages"; title: string; about: string; rows: (FunctionItem | Stage)[] }) {
  const [draft, setDraft] = useState({ code: "", name: "" })
  const rename = useSave()
  const add = useSave({ done: "Added", onDone: () => setDraft({ code: "", name: "" }) })
  const most = kind === "functions" ? 12 : 8
  const patch = (row: FunctionItem | Stage, field: "code" | "name", value: string) => {
    if (value.trim() && value !== row[field]) rename.mutate({ path: `/items/${kind}/${row.id}`, method: "PATCH", body: { [field]: value } })
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{about}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {rows.map((row) => (
          <div key={row.id + row.code + row.name} className="flex gap-2">
            <Input
              aria-label="Short name"
              className="w-28 shrink-0 font-bold"
              maxLength={most}
              defaultValue={row.code}
              onBlur={(event) => patch(row, "code", event.target.value)}
            />
            <Input
              aria-label={`Full name of ${row.code}`}
              maxLength={80}
              defaultValue={row.name}
              onBlur={(event) => patch(row, "name", event.target.value)}
            />
            <RemoveButton path={`/items/${kind}/${row.id}`} name={row.name}>
              {kind === "functions"
                ? "This only works when nobody is in it and no course or skill belongs to it."
                : "Its plan and results are no longer shown."}
            </RemoveButton>
          </div>
        ))}
        <form
          className="flex gap-2 border-t pt-3"
          onSubmit={(event) => {
            event.preventDefault()
            add.mutate({ path: `/items/${kind}`, body: draft })
          }}
        >
          <Input
            aria-label="New short name"
            className="w-28 shrink-0"
            required
            maxLength={most}
            placeholder="Short"
            value={draft.code}
            onChange={(event) => setDraft({ ...draft, code: event.target.value })}
          />
          <Input
            aria-label="New full name"
            required
            maxLength={kind === "functions" ? 80 : 40}
            placeholder="Full name"
            value={draft.name}
            onChange={(event) => setDraft({ ...draft, name: event.target.value })}
          />
          <Button type="submit" variant="outline" size="icon-lg" aria-label="Add" disabled={add.isPending}>
            <PlusIcon />
          </Button>
        </form>
      </CardContent>
    </Card>
  )
}

function Workspace() {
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
    <Card>
      <CardHeader>
        <CardTitle>Workspace</CardTitle>
        <CardDescription>
          {workspace.kind === "sample" && workspace.expires_at
            ? `A sample with invented people. It is deleted on ${longDay(workspace.expires_at)}.`
            : "This workspace does not expire."}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <Field orientation="horizontal">
          <FieldContent>
            <FieldLabel>
              Join code <b className="font-heading tracking-widest">{workspace.join_code}</b>
            </FieldLabel>
            <FieldDescription>Make a new one when the old code reached people who should not have it.</FieldDescription>
          </FieldContent>
          <Button variant="outline" size="lg" disabled={renew.isPending} onClick={() => renew.mutate({ path: "/codes/join" })}>
            New code
          </Button>
        </Field>
        {workspace.kind === "sample" && (
          <form
            className="border-t pt-5"
            onSubmit={(event) => {
              event.preventDefault()
              keep.mutate()
            }}
          >
            <FieldGroup>
              <FieldDescription>
                Keep this one for real: your courses, skills and settings stay, the invented people and their numbers leave.
              </FieldDescription>
              <div className="grid grid-cols-2 gap-3">
                <Field>
                  <FieldLabel htmlFor="keep-name">Your name</FieldLabel>
                  <Input
                    id="keep-name"
                    required
                    maxLength={40}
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
                    value={form.code}
                    onChange={(event) => setForm({ ...form, code: event.target.value })}
                  />
                </Field>
              </div>
              {keep.error && <FieldError>{keep.error.message}</FieldError>}
              <Button variant="outline" size="lg" className="w-fit" type="submit" disabled={keep.isPending}>
                Keep this workspace
              </Button>
            </FieldGroup>
          </form>
        )}
      </CardContent>
    </Card>
  )
}

export function SitePage() {
  const { functions, stages, settings } = useMe()
  return (
    <>
      <PageHead title="Site">Change how the site looks and works. No code, and everything can be undone on the Data page.</PageHead>
      <SettingsForm key={JSON.stringify(settings)} />
      <div className={cn("grid items-start gap-5 *:min-w-0 lg:grid-cols-2 xl:grid-cols-3")}>
        <NameList kind="functions" title="Functions" about="The teams people choose from when they join." rows={functions} />
        <NameList kind="stages" title="Results" about="The steps you compare with plan on the Data page." rows={stages} />
        <Workspace />
      </div>
    </>
  )
}
