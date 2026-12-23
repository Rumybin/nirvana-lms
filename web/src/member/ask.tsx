import { useMutation } from "@tanstack/react-query"
import { CalendarXIcon, CircleHelpIcon, EyeOffIcon, LightbulbIcon } from "lucide-react"
import { useState } from "react"

import { Segments } from "@/components/chips"
import { Button } from "@/components/ui/button"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "@/components/ui/toast"
import { api, type Lesson, type Voice } from "@/lib/api"
import { clock } from "@/lib/format"

const kinds = [
  { value: "unclear", label: "Not clear", icon: <CircleHelpIcon /> },
  { value: "outdated", label: "Out of date", icon: <CalendarXIcon /> },
  { value: "idea", label: "An idea", icon: <LightbulbIcon /> },
]

/** A note to the people who keep the lesson, sent without a name. The answers show up under it. */
export function AskPanel({ lessonId, second, replies }: { lessonId: string; second: number | null; replies: Lesson["replies"] }) {
  const [kind, setKind] = useState<Voice["kind"]>("unclear")
  const [body, setBody] = useState("")
  const send = useMutation({
    mutationFn: () => api(`/lessons/${lessonId}/voices`, "POST", { kind, body, second: second === null ? null : Math.round(second * 10) / 10 }),
    onSuccess: () => {
      setBody("")
      toast.add({ title: "Sent without your name", description: "The answer will show here.", type: "success" })
    },
  })
  return (
    <div className="flex flex-col gap-5">
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault()
          send.mutate()
        }}
      >
        <h2 className="text-xl">What should we fix{second ? ` at ${clock(second)}` : ""}?</h2>
        <Segments label="Kind of note" value={kind} onChange={(value) => setKind(value as Voice["kind"])} options={kinds} />
        <Field>
          <FieldLabel htmlFor="note-body" className="sr-only">
            Add a sentence if it helps
          </FieldLabel>
          <Textarea
            id="note-body"
            rows={3}
            maxLength={400}
            placeholder="Add a sentence if it helps"
            className="text-base"
            value={body}
            onChange={(event) => setBody(event.target.value)}
          />
        </Field>
        {send.error && <FieldError>{send.error.message}</FieldError>}
        <Button size="xl" className="h-14 text-lg" type="submit" disabled={send.isPending}>
          {send.isPending && <Spinner data-icon="inline-start" />}Send
        </Button>
        <p className="flex items-center justify-center gap-1.5 text-sm text-muted-foreground">
          <EyeOffIcon className="size-4" /> Shows your function, never your name
        </p>
      </form>
      {replies.map((reply) => (
        <div key={reply.id} className="flex flex-col gap-1 rounded-2xl bg-muted p-4">
          {reply.body && <p className="font-bold">{reply.body}</p>}
          <p>{reply.reply}</p>
        </div>
      ))}
    </div>
  )
}
