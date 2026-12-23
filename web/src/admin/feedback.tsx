import { ButtonLink } from "@/components/button-link"
import { useSuspenseQuery } from "@tanstack/react-query"
import { cn } from "cn"
import { MessageCircleQuestionIcon } from "lucide-react"
import { useState } from "react"

import { AnswerBars } from "@/admin/evidence"
import { useLive } from "@/admin/live"
import { PageHead, useSave, useScope } from "@/admin/parts"
import { Nothing } from "@/components/states"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldLabel } from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { insightQuery, voicesQuery, type Verdict, type Voice } from "@/lib/api"
import { ago, clock, count, groupBy } from "@/lib/format"
import { functionCode, useMe } from "@/lib/me"

const kinds = { unclear: "Not clear", outdated: "Out of date", idea: "An idea" }

/** Shows at which second of the video the notes were left. */
function NoteStrip({ voices, seconds }: { voices: Voice[]; seconds: number }) {
  const placed = voices.filter((voice) => voice.second !== null)
  if (placed.length === 0) return null
  return (
    <div className="flex items-center gap-3 text-xs text-muted-foreground tabular-nums">
      0:00
      <div className="relative h-6 flex-1" role="img" aria-label={`Notes at ${placed.map((voice) => clock(voice.second!)).join(", ")}`}>
        <span className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-muted" />
        {placed.map((voice) => (
          <span
            key={voice.id}
            className={cn(
              "absolute top-1/2 size-4 -translate-1/2 rounded-full border-2 border-card",
              voice.answered_at ? "bg-context" : "bg-wait-line"
            )}
            style={{ left: `${Math.min(100, (voice.second! / seconds) * 100)}%` }}
          />
        ))}
      </div>
      {clock(Math.round(seconds))}
    </div>
  )
}

function Note({ voice }: { voice: Voice }) {
  const me = useMe()
  const [writing, setWriting] = useState(false)
  const [reply, setReply] = useState(voice.reply)
  const save = useSave({ done: "Answered. Everyone sees it under the lesson.", onDone: () => setWriting(false) })
  return (
    <li className="flex flex-col gap-2 border-t pt-4 first:border-t-0 first:pt-0">
      <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <Badge className={voice.kind === "idea" ? "bg-muted text-foreground" : "bg-wait-soft text-wait"}>{kinds[voice.kind]}</Badge>
        {voice.second !== null && <span className="tabular-nums">at {clock(voice.second)}</span>}
        <span>{voice.function_id ? functionCode(me, voice.function_id) : "From a small function"}</span>
        <span className="ml-auto">{ago(voice.created_at)}</span>
      </div>
      <p className={voice.body ? "text-base" : "text-muted-foreground"}>{voice.body || "No sentence added."}</p>
      {writing ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            save.mutate({ path: `/voices/${voice.id}`, body: { reply } })
          }}
        >
          <Field>
            <FieldLabel htmlFor={`reply-${voice.id}`} className="sr-only">
              Your answer
            </FieldLabel>
            <Textarea
              id={`reply-${voice.id}`}
              autoFocus
              rows={2}
              required
              maxLength={400}
              placeholder="What changed, or why it stays"
              value={reply}
              onChange={(event) => setReply(event.target.value)}
            />
          </Field>
          <div className="flex gap-2">
            <Button type="submit" size="lg" disabled={save.isPending || !reply.trim()}>
              {save.isPending && <Spinner data-icon="inline-start" />}Answer
            </Button>
            <Button type="button" size="lg" variant="ghost" onClick={() => setWriting(false)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : voice.answered_at ? (
        <p className="flex items-start gap-2 rounded-lg bg-good-soft p-3 text-sm text-good">
          <span className="flex-1">{voice.reply}</span>
          <button type="button" className="font-bold underline underline-offset-4" onClick={() => setWriting(true)}>
            Change
          </button>
        </p>
      ) : (
        <Button variant="outline" size="lg" className="w-fit" onClick={() => setWriting(true)}>
          Answer
        </Button>
      )}
    </li>
  )
}

const verdicts: Partial<Record<Verdict, { label: string; tone: string }>> = {
  misleads: { label: "Misleads", tone: "bg-wait-soft text-wait" },
  hard: { label: "Hard", tone: "bg-wait-soft text-wait" },
  easy: { label: "Too easy", tone: "bg-muted text-foreground" },
}

export function Feedback() {
  const { fn } = useScope()
  const { data: voices } = useSuspenseQuery(voicesQuery(fn))
  const { data: facts } = useSuspenseQuery(insightQuery(fn))
  useLive()
  const open = (list: Voice[]) => list.filter((voice) => !voice.answered_at).length
  const lessons = groupBy(voices, (voice) => voice.lesson_id)
    .map(([, list]) => list)
    .sort((a, b) => open(b) - open(a) || b.length - a.length)
  const flagged = facts.items.filter((item) => verdicts[item.verdict]).sort((a, b) => a.right / a.people - b.right / b.people)
  return (
    <>
      <PageHead title="Feedback">What members say without their name, and what their answers say about your questions.</PageHead>
      <div className="grid items-start gap-5 *:min-w-0 lg:grid-cols-2">
        <section className="flex flex-col gap-4" aria-labelledby="notes">
          <h2 id="notes" className="text-xl">
            {count(open(voices), "note")} to answer
          </h2>
          {lessons.length === 0 && (
            <Nothing icon={MessageCircleQuestionIcon} title="No notes yet">
              Members press “This part is not clear” inside a lesson. The note lands here with the second of the video, never with a name.
            </Nothing>
          )}
          {lessons.map((list) => (
            <Card key={list[0].lesson_id}>
              <CardHeader>
                <CardTitle>{list[0].lesson}</CardTitle>
                <CardAction>
                  <ButtonLink to={`/admin/content/${list[0].lesson_id}`} variant="outline">
                    Edit the lesson
                  </ButtonLink>
                </CardAction>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                {list[0].seconds && <NoteStrip voices={list} seconds={list[0].seconds} />}
                <ul className="flex flex-col gap-4">
                  {list.map((voice) => (
                    <Note key={voice.id} voice={voice} />
                  ))}
                </ul>
              </CardContent>
            </Card>
          ))}
        </section>
        <section className="flex flex-col gap-4" aria-labelledby="questions">
          <h2 id="questions" className="text-xl">
            {count(flagged.length, "question")} to look at
          </h2>
          {flagged.length === 0 && (
            <Nothing icon={MessageCircleQuestionIcon} title="No question stands out">
              A question shows up here when most people miss it, when a wrong option wins, or when nobody ever misses it.
            </Nothing>
          )}
          {flagged.map((item) => (
            <Card key={item.id}>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Badge className={verdicts[item.verdict]!.tone}>{verdicts[item.verdict]!.label}</Badge> {item.lesson}
                </CardTitle>
                <CardDescription>{item.note}</CardDescription>
                <CardAction>
                  <ButtonLink to={`/admin/content/${item.lesson_id}?tab=questions&open=${item.id}`} variant="outline">
                    Edit
                  </ButtonLink>
                </CardAction>
              </CardHeader>
              <CardContent>
                <AnswerBars item={item} />
              </CardContent>
            </Card>
          ))}
        </section>
      </div>
    </>
  )
}
