import { useMutation } from "@tanstack/react-query"
import { CheckIcon, ClockIcon, UndoIcon } from "lucide-react"
import { useState } from "react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { api, refresh, type Lesson } from "@/lib/api"

const states = {
  sent: { label: "Waiting for your lead", icon: ClockIcon, className: "bg-wait-soft text-wait" },
  confirmed: { label: "Confirmed", icon: CheckIcon, className: "bg-good-soft text-good" },
  returned: { label: "One more thing", icon: UndoIcon, className: "bg-wait-soft text-wait" },
}

export function TaskCard({ task, isNext }: { task: Lesson["tasks"][number]; isNext: boolean }) {
  const [editing, setEditing] = useState(false)
  const [note, setNote] = useState(task.note ?? "")
  const [link, setLink] = useState(task.link ?? "")
  const send = useMutation({
    mutationFn: () => api(`/tasks/${task.id}/check`, "POST", { note, link }),
    onSuccess: async () => {
      await refresh()
      setEditing(false)
    },
  })
  const state = task.status && states[task.status]
  return (
    <article className="flex flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="font-sans text-lg font-bold tracking-normal">{task.title}</h3>
        {state && (
          <Badge className={state.className}>
            <state.icon data-icon="inline-start" /> {state.label}
          </Badge>
        )}
      </div>
      {task.prompt && <p className="max-w-prose leading-relaxed">{task.prompt}</p>}
      {task.reply && task.status !== "sent" && <p className="rounded-2xl bg-wait-soft p-3.5 text-wait">{task.reply}</p>}
      {task.note && !editing && <p className="rounded-2xl bg-muted p-3.5 whitespace-pre-line">{task.note}</p>}
      {editing ? (
        <form
          onSubmit={(event) => {
            event.preventDefault()
            send.mutate()
          }}
        >
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor={`note-${task.id}`}>What did you do?</FieldLabel>
              <Textarea
                id={`note-${task.id}`}
                rows={4}
                required
                maxLength={1000}
                className="text-base"
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
              {task.proof && <FieldDescription>{task.proof}</FieldDescription>}
            </Field>
            <Field>
              <FieldLabel htmlFor={`link-${task.id}`}>Link, if you have one</FieldLabel>
              <Input
                id={`link-${task.id}`}
                type="url"
                inputMode="url"
                placeholder="https://"
                className="h-11 text-base"
                value={link}
                onChange={(event) => setLink(event.target.value)}
              />
            </Field>
            {send.error && <FieldError>{send.error.message}</FieldError>}
            <div className="flex gap-2">
              <Button size="xl" className="h-14 flex-1 text-lg" type="submit" disabled={send.isPending || !note.trim()}>
                {send.isPending && <Spinner data-icon="inline-start" />}Send to your lead
              </Button>
              <Button size="xl" className="h-14" variant="ghost" type="button" onClick={() => setEditing(false)}>
                Cancel
              </Button>
            </div>
          </FieldGroup>
        </form>
      ) : (
        task.status !== "confirmed" && (
          <Button variant={isNext ? "default" : "outline"} size="xl" className="h-14 text-lg" onClick={() => setEditing(true)}>
            {task.status ? "Change your proof" : "Add your proof"}
          </Button>
        )
      )}
    </article>
  )
}
