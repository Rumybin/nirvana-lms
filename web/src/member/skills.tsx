import { useSuspenseQuery } from "@tanstack/react-query"
import { cn } from "cn"
import { CheckIcon, DownloadIcon } from "lucide-react"
import { useState } from "react"

import { StepIcon } from "@/components/art"
import { ButtonAnchor, ButtonLink } from "@/components/button-link"
import { CloverGlyph } from "@/components/clover"
import { FunctionMark } from "@/components/function-mark"
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer"
import { leafOrder, learnQuery, type Leaf, type Learn, type Settings, type Skill } from "@/lib/api"
import { useMe } from "@/lib/me"

const leavesOf = (skill: Skill) => Object.fromEntries(leafOrder.map((leaf) => [leaf, Number(skill[leaf])])) as Record<Leaf, number>
const grownIn = (skills: Skill[], leaf: Leaf) => skills.filter((skill) => skill[leaf]).length

type Step = { label: string; to?: string }

/** The first leaf that has not grown decides what to do next. */
function nextStep(skill: Skill, learn: Learn, settings: Settings): Step {
  const task = settings.tasks ? learn.tasks.find((item) => item.skill_id === skill.id) : undefined
  if (!skill.understand) return { label: "Open the lesson", to: `/learn/lessons/${skill.lesson_id}` }
  if (!skill.remember && skill.cards > 0) return { label: "Practice the cards", to: `/learn/cards/play?deck=skill:${skill.id}` }
  if (!skill.apply && task) return { label: "Do the field task", to: `/learn/lessons/${task.lesson_id}#use` }
  if (skill.proven) return { label: "You can do this" }
  return { label: skill.apply ? "Your lead still has to confirm it" : "No field task yet" }
}

/** How far each step is, as short as it can be written. */
function score(skill: Skill, leaf: Leaf) {
  if (leaf === "understand" && skill.questions > 0) return `${skill.first_right}/${skill.questions}`
  if (leaf === "remember" && skill.cards > 0) return `${skill.kept}/${skill.cards}`
  return ""
}

function SkillSheet({ skill, learn }: { skill: Skill; learn: Learn }) {
  const { settings } = useMe()
  const step = nextStep(skill, learn, settings)
  const now = leafOrder.find((leaf) => !skill[leaf])
  return (
    <div className="mx-auto flex w-full max-w-lg flex-col items-center gap-6 px-5 pt-5 pb-8">
      <CloverGlyph leaves={leavesOf(skill)} className="size-24" />
      <DrawerHeader className="p-0 text-center md:text-center">
        <DrawerTitle className="text-2xl leading-tight font-extrabold text-balance">{skill.name}</DrawerTitle>
        <DrawerDescription className="sr-only">{skill.about}</DrawerDescription>
      </DrawerHeader>
      <ol className="grid w-full grid-cols-4">
        {leafOrder.map((leaf, i) => (
          <li key={leaf} className="relative flex flex-col items-center gap-1.5 text-center">
            {i > 0 && (
              <span className={cn("absolute top-7 right-1/2 h-1 w-full -translate-y-1/2", skill[leafOrder[i - 1]] ? "bg-primary" : "bg-secondary")} />
            )}
            <span
              className={cn(
                "relative z-1 grid size-14 place-items-center rounded-full",
                skill[leaf]
                  ? "bg-primary text-primary-foreground"
                  : leaf === now
                    ? "bg-card text-primary ring-3 ring-primary ring-inset"
                    : "bg-secondary text-muted-foreground"
              )}
            >
              <StepIcon leaf={leaf} className="size-7" />
              {skill[leaf] && (
                <span className="absolute -right-1 -bottom-1 grid size-6 place-items-center rounded-full bg-good text-white ring-2 ring-popover">
                  <CheckIcon className="size-4 stroke-3" />
                  <span className="sr-only">Done</span>
                </span>
              )}
            </span>
            <span className="text-sm leading-tight font-bold">{settings.leaves[leaf]}</span>
            <span className="text-sm text-muted-foreground tabular-nums">{score(skill, leaf)}</span>
          </li>
        ))}
      </ol>
      {step.to ? (
        <ButtonLink to={step.to} size="xl" className="h-14 w-full text-lg">
          {step.label}
        </ButtonLink>
      ) : (
        <p className="text-lg font-bold text-muted-foreground">{step.label}</p>
      )}
    </div>
  )
}

export function Skills() {
  const me = useMe()
  const { data: learn } = useSuspenseQuery(learnQuery)
  const [open, setOpen] = useState<string | null>(null)
  const groups = [learn.skills.filter((skill) => skill.function_id), learn.skills.filter((skill) => !skill.function_id)].filter(
    (skills) => skills.length > 0
  )
  const current = learn.skills.find((skill) => skill.id === open)
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-7 px-4 py-6 md:px-8 md:py-9">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-3xl md:text-4xl">Your skills</h1>
        <ButtonAnchor
          href="/api/me/progress.csv"
          download
          variant="outline"
          size="xl"
          className="rounded-full bg-card"
          aria-label="Your progress as CSV"
        >
          <DownloadIcon data-icon="inline-start" /> CSV
        </ButtonAnchor>
      </div>
      <ul className="grid grid-cols-4 rounded-2xl py-4 scene md:max-w-2xl">
        {leafOrder.map((leaf) => (
          <li key={leaf} className="flex flex-col items-center gap-1">
            <StepIcon leaf={leaf} className="size-7 text-petal" />
            <span className="font-heading text-2xl leading-none font-extrabold tabular-nums">
              {grownIn(learn.skills, leaf)}
              <span className="text-base text-paper/70">/{learn.skills.length}</span>
            </span>
            <span className="text-xs font-bold text-paper/85">{me.settings.leaves[leaf]}</span>
          </li>
        ))}
      </ul>
      {groups.map((skills) => (
        <section key={skills[0].id} className="flex flex-col gap-3">
          <h2 className="text-xl">
            <FunctionMark id={skills[0].function_id} className="gap-2 text-xl [&_svg]:size-5" />
          </h2>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 lg:gap-4">
            {skills.map((skill) => (
              <li key={skill.id}>
                <button
                  type="button"
                  onClick={() => setOpen(skill.id)}
                  className="flex h-full w-full flex-col items-center gap-3 rounded-2xl border bg-card p-4 text-center transition-[border-color,scale] duration-200 ease-out outline-none hover:border-ring focus-visible:ring-3 focus-visible:ring-ring active:scale-96"
                >
                  <CloverGlyph leaves={leavesOf(skill)} className="size-20" />
                  <span className="leading-snug font-bold text-balance">{skill.name}</span>
                  <span className="sr-only">
                    {leafOrder
                      .filter((leaf) => skill[leaf])
                      .map((leaf) => me.settings.leaves[leaf])
                      .join(", ") || "Not started"}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <Drawer open={Boolean(current)} onOpenChange={(next) => !next && setOpen(null)} showSwipeHandle>
        <DrawerContent>{current && <SkillSheet skill={current} learn={learn} />}</DrawerContent>
      </Drawer>
    </div>
  )
}
