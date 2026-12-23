import { useSuspenseQuery } from "@tanstack/react-query"
import { cn } from "cn"
import { CheckIcon, RotateCcwIcon, ShuffleIcon, XIcon } from "lucide-react"
import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react"
import { useLocation, useNavigate, useSearchParams } from "react-router"

import { Scene } from "@/components/art"
import { ButtonLink } from "@/components/button-link"
import { CloverMark } from "@/components/clover"
import { Button } from "@/components/ui/button"
import { cardsQuery, learnQuery, type CardItem } from "@/lib/api"
import { answerCard, findDeck, shuffled, weakestFirst, type Deck } from "@/lib/deck"
import { count, percent } from "@/lib/format"
import { useMe } from "@/lib/me"
import { addReview, sendReviews } from "@/lib/outbox"

export function Play() {
  const me = useMe()
  const [params] = useSearchParams()
  const { data: learn } = useSuspenseQuery(learnQuery)
  const { data: cards } = useSuspenseQuery(cardsQuery)
  const [round, setRound] = useState(0)
  const id = params.get("deck") ?? "due"
  return <Session key={`${id}/${round}`} deck={findDeck(id, cards, learn, me)} again={() => setRound(round + 1)} />
}

const swipeAt = 90

function Session({ deck: given, again }: { deck: Deck; again: () => void }) {
  // Saving a review refreshes the deck. The round keeps the cards it started with.
  const [deck] = useState(given)
  const [queue, setQueue] = useState<CardItem[]>(() => weakestFirst(deck.cards))
  const [missed, setMissed] = useState<Set<string>>(new Set())
  const [flipped, setFlipped] = useState(false)
  const [drag, setDrag] = useState(0)
  const start = useRef<{ x: number; y: number } | null>(null)
  const navigate = useNavigate()
  const { key: visit } = useLocation()
  const total = deck.cards.length
  const done = total - queue.length
  const card = queue[0]

  const answer = useCallback(
    (known: boolean) => {
      if (!card) return
      addReview(card.id, known)
      if (!known) setMissed((old) => new Set(old).add(card.id))
      setQueue((old) => answerCard(old, known))
      setFlipped(false)
      setDrag(0)
      if (queue.length === 1 && known) void sendReviews()
    },
    [card, queue.length]
  )

  useEffect(() => () => void sendReviews(), [])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const onControl = event.target instanceof HTMLElement && event.target.closest("button, a")
      if ((event.key === " " || event.key === "Enter") && !onControl) {
        event.preventDefault()
        setFlipped((old) => !old)
      }
      if (flipped && (event.key === "ArrowLeft" || event.key === "1")) answer(false)
      if (flipped && (event.key === "ArrowRight" || event.key === "2")) answer(true)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [flipped, answer])

  const pointer = {
    onPointerDown: (event: PointerEvent) => {
      start.current = { x: event.clientX, y: event.clientY }
      if (flipped) event.currentTarget.setPointerCapture(event.pointerId)
    },
    onPointerMove: (event: PointerEvent) => {
      if (start.current && flipped) setDrag(event.clientX - start.current.x)
    },
    onPointerUp: (event: PointerEvent) => {
      const from = start.current
      start.current = null
      if (!from) return
      const moved = event.clientX - from.x
      if (flipped && Math.abs(moved) > swipeAt) return answer(moved > 0)
      setDrag(0)
      if (Math.abs(moved) < 8 && Math.abs(event.clientY - from.y) < 8) setFlipped(!flipped)
    },
    onPointerCancel: () => {
      start.current = null
      setDrag(0)
    },
  }

  const face = "flip-face absolute inset-0 flex flex-col rounded-3xl p-6 shadow-lg md:p-9"
  return (
    <div className="flex min-h-dvh flex-col scene">
      <div className="mx-auto flex w-full max-w-2xl items-center gap-3 px-4 pt-3 md:pt-6">
        <Button
          variant="glass"
          size="icon-lg"
          className="size-11 shrink-0 rounded-full"
          aria-label="Stop and go back"
          onClick={() => void (visit === "default" ? navigate("/learn/cards") : navigate(-1))}
        >
          <XIcon className="size-5" />
        </Button>
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <div className="flex justify-between gap-3 text-sm">
            <h1 className="truncate font-sans font-bold tracking-normal">{deck.title}</h1>
            <span className="shrink-0 tabular-nums">
              {done} of {total}
            </span>
          </div>
          <div
            className="h-1.5 overflow-hidden rounded-full bg-white/20"
            role="progressbar"
            aria-label="Cards done"
            aria-valuenow={percent(done, total)}
          >
            <div className="h-full rounded-full bg-petal transition-[width] duration-500 ease-out" style={{ width: `${percent(done, total)}%` }} />
          </div>
        </div>
        <Button
          variant="glass"
          size="icon-lg"
          className="size-11 shrink-0 rounded-full"
          aria-label="Shuffle"
          disabled={queue.length < 2}
          onClick={() => {
            setQueue(shuffled(queue))
            setFlipped(false)
          }}
        >
          <ShuffleIcon className="size-5" />
        </Button>
      </div>

      {card ? (
        <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-8 px-4 py-6">
          <div className="relative h-[min(58vh,26rem)]">
            {queue.length > 2 && <div className="absolute inset-x-6 -bottom-4 h-24 rounded-3xl bg-white/12" />}
            {queue.length > 1 && <div className="absolute inset-x-3 -bottom-2 h-24 rounded-3xl bg-silver/70" />}
            <div
              key={`${card.id}/${done}/${missed.size}`}
              role="button"
              tabIndex={0}
              {...pointer}
              className="absolute inset-0 animate-in touch-pan-y rounded-3xl duration-300 ease-out outline-none select-none zoom-in-95 fade-in flip-scene focus-visible:ring-4 focus-visible:ring-white/60"
              style={drag ? { transform: `translateX(${drag}px) rotate(${drag / 28}deg)` } : undefined}
            >
              <div className={cn("relative size-full transition-transform duration-500 ease-out transform-3d", flipped && "rotate-y-180")}>
                <div className={cn(face, "sheet")} aria-hidden={flipped}>
                  <CloverMark className="size-7 text-silver" />
                  <p className="my-auto text-2xl leading-snug font-bold text-pretty md:text-3xl">
                    <span className="sr-only">Question: </span>
                    {card.front}
                  </p>
                  <p className="text-sm text-muted-foreground">Say it, then tap.</p>
                </div>
                <div className={cn(face, "rotate-y-180 bg-petal text-scene-from")} aria-hidden={!flipped}>
                  <p className="text-sm font-bold">{card.front}</p>
                  <p className="my-auto text-2xl leading-snug font-bold text-pretty md:text-3xl">
                    <span className="sr-only">Answer: </span>
                    {card.back}
                  </p>
                </div>
              </div>
              {drag !== 0 && (
                <span
                  className={cn("absolute top-5 rounded-lg px-3 py-1.5 font-bold text-white", drag > 0 ? "left-5 bg-good" : "right-5 bg-scene-from")}
                  style={{ opacity: Math.min(1, Math.abs(drag) / swipeAt) }}
                >
                  {drag > 0 ? "I know this" : "Not yet"}
                </span>
              )}
            </div>
          </div>
          {flipped ? (
            <div className="grid grid-cols-2 gap-3">
              <Button variant="glass" size="xl" className="h-14" onClick={() => answer(false)}>
                <RotateCcwIcon data-icon="inline-start" /> Not yet
              </Button>
              <Button variant="paper" size="xl" className="h-14" onClick={() => answer(true)}>
                <CheckIcon data-icon="inline-start" /> I know this
              </Button>
            </div>
          ) : (
            <Button variant="paper" size="xl" className="h-14" onClick={() => setFlipped(true)}>
              Show the answer
            </Button>
          )}
        </div>
      ) : (
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center gap-5 px-5 py-10 text-center">
          <Scene name="rest" className="max-w-64 animate-in duration-500 ease-out zoom-in-75" />
          <h2 className="text-4xl">{total === 0 ? "Nothing to practice here" : "Deck done"}</h2>
          {total > 0 && (
            <p className="text-lg text-paper/85">
              {missed.size === 0 ? `You knew all ${count(total, "card")} at once.` : `You knew ${total - missed.size} of ${total} at once.`}
            </p>
          )}
          <div className="grid w-full gap-2">
            {total > 0 && (
              <Button variant="paper" size="xl" onClick={again}>
                Go again
              </Button>
            )}
            <ButtonLink to="/learn/cards" variant={total > 0 ? "glass" : "paper"} size="xl">
              Other decks
            </ButtonLink>
          </div>
        </div>
      )}
    </div>
  )
}
