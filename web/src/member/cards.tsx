import { useSuspenseQuery } from "@tanstack/react-query"
import { cn } from "cn"
import { useState } from "react"
import { Link } from "react-router"

import { CalendarIcon, CardsIcon, CoursesIcon, SkillsIcon } from "@/components/art"
import { Segments } from "@/components/chips"
import { CloverMark } from "@/components/clover"
import { FunctionIcon } from "@/components/function-mark"
import { Nothing } from "@/components/states"
import { cardsQuery, learnQuery } from "@/lib/api"
import { buildDecks, isKept, type Deck } from "@/lib/deck"
import { count, percent } from "@/lib/format"
import { useMe } from "@/lib/me"

type Group = "topics" | "functions" | "skills" | "peaks"

const pile = "absolute inset-0 rounded-3xl transition-transform duration-300 ease-out"

/** The cards of today, drawn as the pile they are. */
function DuePile({ due }: { due: number }) {
  return (
    <section className="grid place-items-center px-6 pt-9 pb-14 scene md:rounded-3xl">
      <Link
        to="/learn/cards/play?deck=due"
        className="group relative block h-52 w-full max-w-72 rounded-3xl outline-none focus-visible:ring-4 focus-visible:ring-white/60 md:h-60 md:max-w-80"
      >
        <span className={`${pile} translate-y-3 rotate-6 bg-petal group-hover:rotate-9`} />
        <span className={`${pile} -rotate-3 bg-silver group-hover:-rotate-5`} />
        <span className={`${pile} grid place-items-center p-5 text-center sheet shadow-2xl group-active:scale-98`}>
          <span className="flex flex-col items-center">
            <CloverMark className="size-9 text-primary" />
            <span className="font-heading text-7xl leading-none font-extrabold">{due}</span>
            <span className="text-lg font-bold">
              <span className="sr-only">{due === 1 ? "card" : "cards"} </span>due today
            </span>
          </span>
        </span>
      </Link>
    </section>
  )
}

function DeckTile({ deck }: { deck: Deck }) {
  const kept = deck.cards.filter(isKept).length
  const due = deck.cards.filter((card) => card.due).length
  return (
    <Link
      to={`/learn/cards/play?deck=${deck.id}`}
      className="group relative block h-full rounded-2xl outline-none focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-offset-2"
    >
      <span className="absolute inset-x-4 -bottom-2 h-10 rounded-2xl bg-petal/70 transition-transform duration-300 ease-out group-hover:translate-y-1" />
      <span className="absolute inset-x-2 -bottom-1 h-10 rounded-2xl bg-silver transition-transform duration-300 ease-out group-hover:translate-y-0.5" />
      <span className="relative flex h-full min-h-36 flex-col rounded-2xl border bg-card p-4 transition-colors group-hover:border-ring">
        <span className="line-clamp-3 leading-snug font-bold text-balance md:text-lg">{deck.title}</span>
        <span className="mt-auto flex items-center justify-between pt-3 text-sm font-bold text-muted-foreground tabular-nums">
          <span className="flex items-center gap-1.5">
            <CardsIcon className="size-4.5" /> {deck.cards.length}
            <span className="sr-only"> cards</span>
          </span>
          {due > 0 && <span className="rounded-full bg-primary px-2 text-primary-foreground">{due} due</span>}
        </span>
        <span
          className="mt-2 h-1.5 overflow-hidden rounded-full bg-secondary"
          role="img"
          aria-label={`${kept} of ${count(deck.cards.length, "card")} remembered`}
        >
          <span className="block h-full rounded-full bg-primary" style={{ width: `${percent(kept, deck.cards.length)}%` }} />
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
    { value: "topics", label: "Topic", icon: <CoursesIcon /> },
    { value: "functions", label: "Function", icon: <FunctionIcon code="Everyone" /> },
    { value: "skills", label: "Skill", icon: <SkillsIcon /> },
    ...(decks.peaks.length > 0 ? [{ value: "peaks", label: "Event", icon: <CalendarIcon /> }] : []),
  ]
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 md:px-8 md:py-9">
      <h1 className="text-4xl max-md:sr-only">Cards</h1>
      {due > 0 && <DuePile due={due} />}
      <div className={cn("flex flex-col gap-6 px-4 pb-8 md:px-0", due === 0 && "max-md:pt-6")}>
        <Segments label="Group decks" value={group} onChange={(value) => setGroup(value as Group)} options={options} />
        {cards.length === 0 && <Nothing icon={CardsIcon} title="No cards yet" />}
        <ul className="grid grid-cols-2 gap-x-4 gap-y-7 md:grid-cols-3 xl:grid-cols-4">
          {decks[group].map((deck) => (
            <li key={deck.id}>
              <DeckTile deck={deck} />
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
