import { ButtonLink } from "@/components/button-link"
import { useSuspenseQuery } from "@tanstack/react-query"
import { cn } from "cn"
import { ClipboardCheckIcon, LayersIcon, MegaphoneIcon } from "lucide-react"
import { Link } from "react-router"

import { CloverGlyph } from "@/components/clover"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item"
import { cardsQuery, leafOrder, learnQuery, type CardItem, type Learn, type LessonRow, type Skill } from "@/lib/api"
import { count, inDays, length, longDay } from "@/lib/format"
import { useMe } from "@/lib/me"
import { LessonThumb } from "@/member/lesson-thumb"

export const leavesOf = (skill: Skill) => ({
  understand: Number(skill.understand),
  remember: Number(skill.remember),
  apply: Number(skill.apply),
  proven: Number(skill.proven),
})

function findNext(learn: Learn, functionId: string): { lesson: LessonRow; course: string } | undefined {
  const mine = learn.courses.filter((course) => !course.function_id || course.function_id === functionId)
  const lessons = mine.flatMap((course) => course.topics.flatMap((topic) => topic.lessons.map((lesson) => ({ lesson, course: course.title }))))
  return lessons.find(({ lesson }) => lesson.started_at && !lesson.finished_at) ?? lessons.find(({ lesson }) => !lesson.finished_at)
}

function CardStack({ cards }: { cards: CardItem[] }) {
  return (
    <Link
      to="/learn/cards/play?deck=due"
      className="group relative mx-auto block h-52 w-full max-w-xs rounded-3xl outline-none focus-visible:ring-4 focus-visible:ring-white/60 md:h-60 md:max-w-sm"
    >
      <span className="absolute inset-0 translate-y-3 rotate-5 rounded-3xl bg-petal transition-transform duration-300 ease-out group-hover:rotate-8" />
      <span className="absolute inset-0 -rotate-3 rounded-3xl bg-silver transition-transform duration-300 ease-out group-hover:-rotate-5" />
      <span className="absolute inset-0 flex flex-col justify-between rounded-3xl p-5 sheet shadow-2xl md:p-6">
        <span className="text-xl leading-snug font-bold text-pretty md:text-2xl">{cards[0].front}</span>
        <span className="flex items-center gap-2 text-sm text-muted-foreground">
          <LayersIcon className="size-4" /> {count(cards.length, "card")} due today
        </span>
      </span>
    </Link>
  )
}

export function Today() {
  const me = useMe()
  const { data: learn } = useSuspenseQuery(learnQuery)
  const { data: cards } = useSuspenseQuery(cardsQuery)
  const due = cards.filter((card) => card.due)
  const next = findNext(learn, me.person.function_id)
  const tasks = me.settings.tasks ? learn.tasks.filter((task) => task.open && (!task.status || task.status === "returned")) : []
  const minutes = Math.max(1, Math.round((due.length * 12) / 60))

  return (
    <>
      <section className="scene">
        <div className="mx-auto grid max-w-6xl items-center gap-8 px-4 pt-8 pb-12 md:grid-cols-[1.1fr_1fr] md:gap-12 md:px-6 md:pt-14 md:pb-18">
          <div className="flex flex-col items-start gap-4">
            <h1 className="text-4xl leading-[1.08] md:text-5xl">
              {due.length > 0
                ? `${count(due.length, "card")} ${due.length === 1 ? "is" : "are"} ready for you`
                : next
                  ? next.lesson.started_at
                    ? "Pick up where you stopped"
                    : "Ready for the next lesson"
                  : "You are up to date"}
            </h1>
            <p className="max-w-md text-lg text-paper/80">
              {due.length > 0
                ? `About ${count(minutes, "minute")}. They come from lessons you already finished.`
                : next
                  ? next.lesson.title
                  : me.settings.welcome}
            </p>
            {due.length > 0 ? (
              <ButtonLink to="/learn/cards/play?deck=due" variant="paper" size="xl">
                Start the cards
              </ButtonLink>
            ) : (
              <ButtonLink to={next ? `/learn/lessons/${next.lesson.id}` : "/learn/cards"} variant="paper" size="xl">
                {next ? "Open the lesson" : "Practice any deck"}
              </ButtonLink>
            )}
          </div>
          {due.length > 0 ? <CardStack cards={due} /> : next && <LessonThumb lesson={next.lesson} className="rounded-3xl shadow-2xl" />}
        </div>
      </section>

      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-8 md:grid-cols-[1.35fr_1fr] md:px-6 md:py-10">
        <div className="flex min-w-0 flex-col gap-8">
          {learn.notices.map((notice) => (
            <section key={notice.id} className="flex flex-col gap-3 rounded-2xl bg-accent p-5 text-accent-foreground">
              <h2 className="flex items-center gap-2 text-lg">
                <MegaphoneIcon className="size-5" /> This week in your function
              </h2>
              <p>{notice.action}</p>
              <div className="flex flex-wrap items-center gap-3">
                <ButtonLink to={`/learn/cards/play?deck=skill:${notice.skill_id}`} size="lg">
                  Open these cards
                </ButtonLink>
                <span className="text-sm">
                  {notice.owner}
                  {notice.due_on && `, until ${longDay(notice.due_on)}`}
                </span>
              </div>
            </section>
          ))}

          {next && due.length > 0 && (
            <section className="flex flex-col gap-3">
              <h2 className="text-xl">{next.lesson.started_at ? "Continue" : "Next lesson"}</h2>
              <Link
                to={`/learn/lessons/${next.lesson.id}`}
                className="group grid overflow-hidden rounded-2xl border bg-card outline-none focus-visible:ring-3 focus-visible:ring-ring sm:grid-cols-[1fr_1.1fr]"
              >
                <LessonThumb lesson={next.lesson} />
                <span className="flex flex-col justify-center gap-1.5 p-5">
                  <span className="text-sm text-muted-foreground">{next.course}</span>
                  <span className="text-lg leading-snug font-bold group-hover:underline group-hover:underline-offset-4">{next.lesson.title}</span>
                  <span className="text-sm text-muted-foreground">
                    {[length(next.lesson.seconds), count(next.lesson.questions, "question"), count(next.lesson.cards, "card")]
                      .filter(Boolean)
                      .join(", ")}
                  </span>
                </span>
              </Link>
            </section>
          )}

          {tasks.length > 0 && (
            <section className="flex flex-col gap-3">
              <h2 className="text-xl">Use it this week</h2>
              <ItemGroup className="gap-3">
                {tasks.slice(0, 3).map((task) => (
                  <Item key={task.id} variant="outline" className="bg-card p-4">
                    <ItemMedia variant="icon">
                      <ClipboardCheckIcon />
                    </ItemMedia>
                    <ItemContent>
                      <ItemTitle className="text-base">{task.title}</ItemTitle>
                      <ItemDescription>
                        {task.status === "returned" ? `Your team lead wrote: ${task.reply}` : task.proof && `Proof: ${task.proof}`}
                      </ItemDescription>
                    </ItemContent>
                    <ItemActions className="max-sm:w-full">
                      <ButtonLink to={`/learn/lessons/${task.lesson_id}#tasks`} variant="outline" size="lg" className="max-sm:w-full">
                        {task.status === "returned" ? "Fix it" : "Add your proof"}
                      </ButtonLink>
                    </ItemActions>
                  </Item>
                ))}
              </ItemGroup>
            </section>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-8">
          {learn.peaks.length > 0 && (
            <section className="flex flex-col gap-3">
              <h2 className="text-xl">Coming up</h2>
              {learn.peaks.slice(0, 2).map((peak) => {
                const skills = learn.skills.filter((skill) => peak.skill_ids.includes(skill.id))
                return (
                  <Card key={peak.id}>
                    <CardHeader>
                      <CardTitle className="text-lg font-bold">{peak.title}</CardTitle>
                      <CardDescription>
                        {longDay(peak.starts_on)}, {inDays(peak.days)}
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="flex flex-col gap-2.5">
                      {skills.map((skill) => (
                        <div key={skill.id} className="flex items-center gap-3">
                          <CloverGlyph leaves={leavesOf(skill)} className="size-8 shrink-0" />
                          <span className="leading-snug">{skill.name}</span>
                        </div>
                      ))}
                    </CardContent>
                    <CardFooter>
                      <ButtonLink to={`/learn/cards/play?deck=peak:${peak.id}`} variant="outline" size="lg" className="w-full">
                        Practice for it
                      </ButtonLink>
                    </CardFooter>
                  </Card>
                )
              })}
            </section>
          )}
          <section className="flex flex-col gap-3">
            <h2 className="text-xl">Your skills</h2>
            <Link
              to="/learn/skills"
              className="flex flex-wrap gap-3 rounded-2xl border bg-card p-5 outline-none hover:border-ring focus-visible:ring-3 focus-visible:ring-ring"
            >
              {learn.skills.map((skill) => (
                <CloverGlyph key={skill.id} leaves={leavesOf(skill)} className={cn("size-12")} />
              ))}
              <span className="w-full text-sm text-muted-foreground">
                {learn.skills.reduce((sum, skill) => sum + leafOrder.filter((leaf) => skill[leaf]).length, 0)} of {learn.skills.length * 4} leaves
                grown
              </span>
            </Link>
          </section>
        </div>
      </div>
    </>
  )
}
