import type { CardItem, Learn, Me } from "@/lib/api"

export type Deck = { id: string; title: string; about: string; cards: CardItem[] }

/** Known again after three days or more. */
export const isKept = (card: CardItem) => card.box >= 2

/** One card is stored once and shows up in every deck it belongs to. */
export function buildDecks(cards: CardItem[], learn: Learn, me: Me) {
  const topics: Deck[] = learn.courses.flatMap((course) =>
    course.topics.map((topic) => {
      const lessons = topic.lessons.map((lesson) => lesson.id)
      return { id: `topic:${topic.id}`, title: topic.title, about: course.title, cards: cards.filter((card) => lessons.includes(card.lesson_id)) }
    })
  )
  const functions: Deck[] = [
    { id: "function:all", title: "Everyone", about: "What every function needs", cards: cards.filter((card) => !card.function_id) },
    ...me.functions.map((f) => ({ id: `function:${f.id}`, title: f.code, about: f.name, cards: cards.filter((card) => card.function_id === f.id) })),
  ]
  const skills: Deck[] = learn.skills.map((skill) => ({
    id: `skill:${skill.id}`,
    title: skill.name,
    about: skill.about,
    cards: cards.filter((card) => card.skill_id === skill.id),
  }))
  const peaks: Deck[] = learn.peaks.map((peak) => ({
    id: `peak:${peak.id}`,
    title: peak.title,
    about: "",
    cards: cards.filter((card) => card.skill_id && peak.skill_ids.includes(card.skill_id)),
  }))
  const filled = (decks: Deck[]) => decks.filter((deck) => deck.cards.length > 0)
  return { topics: filled(topics), functions: filled(functions), skills: filled(skills), peaks: filled(peaks) }
}

export function findDeck(id: string, cards: CardItem[], learn: Learn, me: Me): Deck {
  const [kind, item] = id.split(":")
  if (kind === "lesson") {
    const lesson = learn.courses.flatMap((c) => c.topics.flatMap((t) => t.lessons)).find((l) => l.id === item)
    return { id, title: lesson?.title ?? "This lesson", about: "", cards: cards.filter((card) => card.lesson_id === item) }
  }
  if (kind === "course") {
    const course = learn.courses.find((c) => c.id === item)
    return { id, title: course?.title ?? "This course", about: "", cards: cards.filter((card) => card.course_id === item) }
  }
  const decks = buildDecks(cards, learn, me)
  const found = [...decks.topics, ...decks.functions, ...decks.skills, ...decks.peaks].find((deck) => deck.id === id)
  return found ?? { id: "due", title: "Due today", about: "", cards: cards.filter((card) => card.due) }
}

/** Cards you keep missing come first. */
export const weakestFirst = (cards: CardItem[]) => [...cards].sort((a, b) => Number(b.due) - Number(a.due) || a.box - b.box)

export function shuffled<T>(items: T[]) {
  const copy = [...items]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

/** A card marked "Not yet" returns after two other cards. */
export function answerCard<T>(queue: T[], isKnown: boolean) {
  const [current, ...rest] = queue
  if (isKnown || current === undefined) return rest
  return [...rest.slice(0, 2), current, ...rest.slice(2)]
}
