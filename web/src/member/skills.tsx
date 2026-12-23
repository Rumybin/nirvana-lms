import { ButtonAnchor, ButtonLink } from "@/components/button-link"
import { useSuspenseQuery } from "@tanstack/react-query"
import { cn } from "cn"
import { CheckIcon, DownloadIcon } from "lucide-react"

import { CloverGlyph, CloverKey } from "@/components/clover"
import { leafOrder, learnQuery, type Learn, type Settings, type Skill } from "@/lib/api"
import { count } from "@/lib/format"
import { functionCode, useMe } from "@/lib/me"
import { leavesOf } from "@/member/today"

type Step = { text: string; label?: string; to?: string }

/** The first leaf that has not grown decides what to do next. */
function nextStep(skill: Skill, learn: Learn, settings: Settings): Step {
  const tasks = settings.tasks ? learn.tasks.filter((task) => task.skill_id === skill.id) : []
  if (!skill.understand) {
    return {
      text:
        skill.first_right > 0
          ? `${skill.first_right} of ${skill.questions} questions right at once.`
          : `${count(skill.questions, "question")} in the lesson.`,
      label: "Open the lesson",
      to: `/learn/lessons/${skill.lesson_id}`,
    }
  }
  if (!skill.remember && skill.cards > 0) {
    return {
      text: `${skill.kept} of ${count(skill.cards, "card")} known again after some days.`,
      label: "Practice the cards",
      to: `/learn/cards/play?deck=skill:${skill.id}`,
    }
  }
  if (!skill.apply && tasks.length > 0) return { text: tasks[0].title, label: "Do the field task", to: `/learn/lessons/${tasks[0].lesson_id}#tasks` }
  if (skill.apply && !skill.proven) return { text: "Your team lead still has to confirm your proof." }
  if (skill.proven) return { text: "You did it, and your team lead saw it." }
  return { text: "There is no field task for this one yet." }
}

function Vine({ skills, learn }: { skills: Skill[]; learn: Learn }) {
  const { settings } = useMe()
  return (
    <ol className="flex flex-col">
      {skills.map((skill, i) => {
        const step = nextStep(skill, learn, settings)
        const last = i === skills.length - 1
        const grown = leafOrder.filter((leaf) => skill[leaf])
        return (
          <li key={skill.id} className="relative grid grid-cols-[5.5rem_1fr] gap-4 pb-8 md:grid-cols-[7rem_1fr] md:gap-6">
            {!last && (
              <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden className="absolute top-12 left-0 h-full w-22 md:w-28">
                <path
                  d={i % 2 ? "M50 0C84 34 16 62 50 100" : "M50 0C16 34 84 62 50 100"}
                  fill="none"
                  strokeWidth="5"
                  vectorEffect="non-scaling-stroke"
                  strokeLinecap="round"
                  className={skill.proven ? "stroke-primary" : "stroke-silver"}
                />
              </svg>
            )}
            <span className="relative grid size-22 place-items-center rounded-full border bg-card md:size-28">
              <CloverGlyph leaves={leavesOf(skill)} className="size-15 md:size-20" />
            </span>
            <div className="flex flex-col items-start gap-1.5 pt-1.5 md:pt-3">
              <h3 className="font-sans text-lg leading-snug font-bold tracking-normal">{skill.name}</h3>
              <p className="flex flex-wrap gap-x-3 text-sm font-bold text-good">
                {grown.length > 0 ? (
                  grown.map((leaf) => (
                    <span key={leaf} className="flex items-center gap-1">
                      <CheckIcon className="size-3.5" /> {settings.leaves[leaf]}
                    </span>
                  ))
                ) : (
                  <span className="font-normal text-muted-foreground">Not started</span>
                )}
              </p>
              <p className="text-muted-foreground">{step.text}</p>
              {step.to && (
                <ButtonLink to={step.to} variant="outline" size="lg" className="mt-1 h-10 bg-card px-4">
                  {step.label}
                </ButtonLink>
              )}
            </div>
          </li>
        )
      })}
    </ol>
  )
}

export function Skills() {
  const me = useMe()
  const { data: learn } = useSuspenseQuery(learnQuery)
  const mine = learn.skills.filter((skill) => skill.function_id)
  const shared = learn.skills.filter((skill) => !skill.function_id)
  const leaves = learn.skills.reduce((sum, skill) => sum + leafOrder.filter((leaf) => skill[leaf]).length, 0)
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-7 md:px-6 md:py-10">
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div className="flex flex-col gap-3">
          <h1 className="text-3xl md:text-4xl">
            {leaves} of {learn.skills.length * 4} leaves grown
          </h1>
          <CloverKey labels={me.settings.leaves} />
        </div>
        <ButtonAnchor href="/api/me/progress.csv" download variant="outline" size="lg" className="h-11 bg-card px-4">
          <DownloadIcon data-icon="inline-start" /> Your progress as CSV
        </ButtonAnchor>
      </div>
      <div className={cn("grid gap-x-12 gap-y-6", mine.length > 0 && "lg:grid-cols-2")}>
        {mine.length > 0 && (
          <section className="flex flex-col gap-5">
            <h2 className="text-xl md:text-2xl">For {functionCode(me, me.person.function_id)}</h2>
            <Vine skills={mine} learn={learn} />
          </section>
        )}
        <section className="flex flex-col gap-5">
          <h2 className="text-xl md:text-2xl">For everyone</h2>
          <Vine skills={shared} learn={learn} />
        </section>
      </div>
    </div>
  )
}
