import { ButtonLink } from "@/components/button-link"
import { useSuspenseQuery } from "@tanstack/react-query"
import { cn } from "cn"
import { LayersIcon } from "lucide-react"
import { useState } from "react"
import { Link } from "react-router"

import { Nothing } from "@/components/states"
import { cardsQuery, learnQuery, type CardItem } from "@/lib/api"
import { buildDecks, isKept, type Deck } from "@/lib/deck"
import { count, inDays } from "@/lib/format"
import { functionCode, useMe } from "@/lib/me"
import { Chips } from "@/member/courses"

type Group = "topics" | "functions" | "skills" | "peaks"

const tones = [
  { label: "Remembered", className: "bg-primary" },
  { label: "Seen", className: "bg-petal/55" },
  { label: "New", className: "bg-leaf-empty" },
]
const toneOf = (card: CardItem) => (isKept(card) ? 0 : card.seen ? 1 : 2)

/** One small card for every card in the deck. */
function Pips({ cards }: { cards: CardItem[] }) {
  return (
    <span className="flex flex-wrap gap-1" aria-hidden>
      {cards
        .map(toneOf)
        .sort()
        .map((tone, i) => (
          <span key={i} className={cn("h-3.5 w-2.5 rounded-[3px]", tones[tone].className)} />
        ))}
    </span>
  )
}

function DeckLink({ deck, about }: { deck: Deck; about: string }) {
  const kept = deck.cards.filter(isKept).length
  const due = deck.cards.filter((card) => card.due).length
  return (
    <Link
      to={`/learn/cards/play?deck=${deck.id}`}
      className="group relative block h-full rounded-2xl outline-none focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-offset-2"
    >
      <span className="absolute inset-x-3 -bottom-2 h-10 rounded-2xl border bg-secondary transition-transform duration-300 ease-out group-hover:translate-y-1" />
      <span className="absolute inset-x-1.5 -bottom-1 h-10 rounded-2xl border bg-muted transition-transform duration-300 ease-out group-hover:translate-y-0.5" />
      <span className="relative flex h-full min-h-40 flex-col gap-1 rounded-2xl border bg-card p-5 transition-colors group-hover:border-ring">
        <span className="font-heading text-lg leading-snug font-extrabold tracking-tight">{deck.title}</span>
        <span className="line-clamp-2 text-sm text-muted-foreground">{about}</span>
        <span className="mt-auto flex flex-col gap-2 pt-4">
          <Pips cards={deck.cards} />
          <span className="flex justify-between text-sm text-muted-foreground">
            <span>{count(deck.cards.length, "card")}</span>
            <span>{due > 0 ? <b className="text-primary">{due} due</b> : kept > 0 ? `${kept} remembered` : "New"}</span>
          </span>
        </span>
      </span>
    </Link>
  )
}

export function Cards() {
  const me = useMe()
  const { data: learn } = useSuspenseQuery(learnQuery)
  const { data: cards } = useSuspenseQuery(cardsQuery)
  const [group, setGroup] = useState<Group>("topics")
  const decks = buildDecks(cards, learn, me)
  const due = cards.filter((card) => card.due).length
  const options = [
    { value: "topics", label: "By topic" },
    { value: "functions", label: "By function" },
    { value: "skills", label: "By skill" },
    ...(decks.peaks.length > 0 ? [{ value: "peaks", label: "Before an event" }] : []),
  ]
  const about = (deck: Deck) => {
    const peak = learn.peaks.find((item) => deck.id === `peak:${item.id}`)
    return peak ? `${functionCode(me, peak.function_id)}, ${inDays(peak.days)}` : deck.about
  }
  if (cards.length === 0) {
    return (
      <div className="mx-auto max-w-lg p-6">
        <Nothing icon={LayersIcon} title="No cards yet">
          Cards appear here when a published lesson has them.
        </Nothing>
      </div>
    )
  }
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-7 md:px-6 md:py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <h1 className="text-3xl md:text-4xl">Choose a deck</h1>
          <p className="max-w-prose text-muted-foreground">
            A card you know rests for 3 days, then longer each time. A card you miss comes back sooner.
          </p>
        </div>
        {due > 0 && (
          <ButtonLink to="/learn/cards/play?deck=due" size="xl" className="max-md:w-full">
            <LayersIcon data-icon="inline-start" /> {count(due, "card")} due today
          </ButtonLink>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 *:min-w-0">
        <Chips label="Group decks" value={group} onChange={(value) => setGroup(value as Group)} options={options} />
        <ul className="flex gap-4 text-sm text-muted-foreground">
          {tones.map((tone) => (
            <li key={tone.label} className="flex items-center gap-1.5">
              <span className={cn("h-3.5 w-2.5 rounded-[3px]", tone.className)} /> {tone.label}
            </li>
          ))}
        </ul>
      </div>
      <ul className="grid gap-x-5 gap-y-7 sm:grid-cols-2 lg:grid-cols-3">
        {decks[group].map((deck) => (
          <li key={deck.id}>
            <DeckLink deck={deck} about={about(deck)} />
          </li>
        ))}
      </ul>
    </div>
  )
}
