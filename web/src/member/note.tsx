import { useMutation } from "@tanstack/react-query"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import { Drawer, DrawerContent, DrawerDescription, DrawerFooter, DrawerHeader, DrawerTitle } from "@/components/ui/drawer"
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "@/components/ui/toast"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { api, type Voice } from "@/lib/api"
import { clock } from "@/lib/format"

const kinds: { value: Voice["kind"]; label: string }[] = [
  { value: "unclear", label: "Not clear" },
  { value: "outdated", label: "Out of date" },
  { value: "idea", label: "An idea" },
]

type NoteProps = { open: boolean; onOpenChange: (open: boolean) => void; lessonId: string; getSecond: () => number | null }

export function NoteDrawer({ open, onOpenChange, lessonId, getSecond }: NoteProps) {
  return (
    <Drawer open={open} onOpenChange={onOpenChange} showSwipeHandle>
      <DrawerContent>{open && <NoteForm lessonId={lessonId} getSecond={getSecond} onDone={() => onOpenChange(false)} />}</DrawerContent>
    </Drawer>
  )
}

function NoteForm({ lessonId, getSecond, onDone }: Pick<NoteProps, "lessonId" | "getSecond"> & { onDone: () => void }) {
  const [second] = useState(getSecond)
  const [kind, setKind] = useState<Voice["kind"]>("unclear")
  const [body, setBody] = useState("")
  const send = useMutation({
    mutationFn: () => api(`/lessons/${lessonId}/voices`, "POST", { kind, body, second: second === null ? null : Math.round(second * 10) / 10 }),
    onSuccess: () => {
      toast.add({ title: "Sent without your name", description: "The answer will show on this page.", type: "success" })
      onDone()
    },
  })
  return (
    <form
      className="mx-auto w-full max-w-lg"
      onSubmit={(event) => {
        event.preventDefault()
        send.mutate()
      }}
    >
      <DrawerHeader>
        <DrawerTitle>What should we fix{second ? ` around ${clock(second)}` : ""}?</DrawerTitle>
        <DrawerDescription>Nobody sees your name, only your function. In a small function we hide that too.</DrawerDescription>
      </DrawerHeader>
      <FieldGroup className="px-4 pt-2 pb-1">
        <ToggleGroup
          aria-label="Kind of note"
          variant="outline"
          value={[kind]}
          onValueChange={(next) => next[0] && setKind(next[0] as Voice["kind"])}
        >
          {kinds.map((item) => (
            <ToggleGroupItem
              key={item.value}
              value={item.value}
              className="h-11 px-4 aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground"
            >
              {item.label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <Field>
          <FieldLabel htmlFor="note-body">Add a sentence if it helps</FieldLabel>
          <Textarea id="note-body" rows={3} maxLength={400} className="text-base" value={body} onChange={(event) => setBody(event.target.value)} />
        </Field>
        {send.error && <FieldError>{send.error.message}</FieldError>}
      </FieldGroup>
      <DrawerFooter>
        <Button size="xl" type="submit" disabled={send.isPending}>
          {send.isPending && <Spinner data-icon="inline-start" />}Send
        </Button>
      </DrawerFooter>
    </form>
  )
}
