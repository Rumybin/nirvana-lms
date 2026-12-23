import { useMutation } from "@tanstack/react-query"
import { cn } from "cn"
import { CheckIcon, XIcon } from "lucide-react"
import { useCallback, useEffect, useRef, useState } from "react"

import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { api, type LessonQuestion } from "@/lib/api"
import { useMe } from "@/lib/me"

type Result = { correct: boolean; explanation: string; tries: number }

export function QuestionPanel({
  question,
  place,
  total,
  done,
  onRight,
  onContinue,
}: {
  question: LessonQuestion
  place: string
  total: number
  done: number
  onRight: (result: Result) => void
  onContinue: () => void
}) {
  const { settings } = useMe()
  const heading = useRef<HTMLHeadingElement>(null)
  const [choice, setChoice] = useState<string | null>(null)
  const [wrong, setWrong] = useState<string[]>([])
  const check = useMutation({
    mutationFn: (sure: boolean) => api<Result>(`/questions/${question.id}/answers`, "POST", { choice, sure }),
    onSuccess: (result) => {
      if (result.correct) onRight(result)
      else setWrong([...wrong, choice!])
    },
  })
  const result = check.data
  const isRight = result?.correct === true
  const isWrong = result?.correct === false
  const wasSure = check.variables === true && settings.ask_sure

  useEffect(() => heading.current?.focus({ preventScroll: true }), [question.id])

  // On a phone the video covers the top half, so the button moves up from below and the explanation stays in view.
  const goOn = useCallback((button: HTMLButtonElement | null) => {
    button?.focus({ preventScroll: true })
    button?.scrollIntoView({ block: "nearest", behavior: "smooth" })
  }, [])

  return (
    <section
      aria-label={place}
      className="flex animate-in flex-col gap-4 bg-card px-4 py-5 duration-300 ease-out fade-in slide-in-from-bottom-4 md:rounded-3xl md:border md:p-6"
    >
      <span className="flex gap-1" aria-hidden>
        {Array.from({ length: total }, (_, i) => (
          <span key={i} className={cn("h-1.5 flex-1 rounded-full", i < done ? "bg-primary" : "bg-secondary")} />
        ))}
      </span>
      <h2 ref={heading} tabIndex={-1} className="font-sans text-xl leading-snug font-bold tracking-normal text-pretty outline-none">
        {question.prompt}
      </h2>
      <div role="radiogroup" aria-label="Answers" className="flex flex-col gap-2">
        {question.options.map(({ key: letter, text }) => {
          const picked = choice === letter
          const missed = wrong.includes(letter)
          return (
            <button
              key={letter}
              type="button"
              role="radio"
              aria-checked={picked}
              disabled={missed || Boolean(result) || check.isPending}
              onClick={() => setChoice(letter)}
              className={cn(
                "flex min-h-14 items-center gap-3 rounded-2xl border bg-background px-3 py-2.5 text-left text-base leading-snug transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring enabled:hover:border-ring",
                picked && !result && "border-primary bg-accent",
                missed && "border-transparent text-muted-foreground line-through decoration-1",
                picked && isRight && "border-good bg-good-soft"
              )}
            >
              <span
                className={cn(
                  "grid size-7 shrink-0 place-items-center rounded-full border bg-card text-sm font-bold",
                  picked && !result && "border-primary bg-primary text-primary-foreground",
                  picked && isRight && "border-good bg-good text-white"
                )}
              >
                {missed ? <XIcon className="size-4" /> : picked && isRight ? <CheckIcon className="size-4" /> : letter}
              </span>
              {text}
            </button>
          )
        })}
      </div>

      <div aria-live="polite" className="empty:hidden">
        {result && (
          <div className={cn("flex gap-3 rounded-xl p-4", isRight ? "bg-good-soft" : "bg-wait-soft")}>
            {isRight ? <CheckIcon className="mt-0.5 size-5 shrink-0 text-good" /> : <XIcon className="mt-0.5 size-5 shrink-0 text-wait" />}
            <div className="flex flex-col gap-1">
              <p className={cn("font-bold", isRight ? "text-good" : "text-wait")}>
                {isRight
                  ? result.tries === 1
                    ? "Right at once"
                    : "That is the one"
                  : wasSure
                    ? "You were sure, and it is not this one"
                    : "Not this one"}
              </p>
              {result.explanation && <p className="leading-relaxed">{result.explanation}</p>}
            </div>
          </div>
        )}
        {check.error && <p className="text-destructive">{check.error.message}</p>}
      </div>

      {isRight ? (
        <Button ref={goOn} size="xl" className="h-14 scroll-mb-4 text-lg" onClick={onContinue}>
          Continue
        </Button>
      ) : isWrong ? (
        <Button
          ref={goOn}
          size="xl"
          className="h-14 scroll-mb-4 text-lg"
          onClick={() => {
            setChoice(null)
            check.reset()
          }}
        >
          Try again
        </Button>
      ) : settings.ask_sure ? (
        <div className="grid grid-cols-2 gap-2">
          <Button size="xl" variant="outline" className="h-14" disabled={!choice || check.isPending} onClick={() => check.mutate(false)}>
            Not sure
          </Button>
          <Button size="xl" className="h-14" disabled={!choice || check.isPending} onClick={() => check.mutate(true)}>
            {check.isPending && <Spinner data-icon="inline-start" />}I am sure
          </Button>
        </div>
      ) : (
        <Button size="xl" className="h-14" disabled={!choice || check.isPending} onClick={() => check.mutate(true)}>
          {check.isPending && <Spinner data-icon="inline-start" />}Check
        </Button>
      )}
    </section>
  )
}
