import { cn } from "cn"
import {
  ArrowLeftIcon,
  CircleAlertIcon,
  EyeIcon,
  FlagIcon,
  FootprintsIcon,
  HourglassIcon,
  ScaleIcon,
  SearchIcon,
  TargetIcon,
  WrenchIcon,
  ZapIcon,
} from "lucide-react"
import { useEffect, useState, type ComponentType, type ReactNode } from "react"

import { badge, brand, Bubble, Clover, deep, good, paper, Person, petal, silver, SkillsIcon, StepIcon, tick } from "@/components/art"
import { ButtonLink } from "@/components/button-link"
import { CloverGlyph } from "@/components/clover"
import { Doors, SmallPrint } from "@/entry/doors"
import type { Leaf } from "@/lib/api"

const steps: { id: string; name: string; icon: ComponentType<{ className?: string }> }[] = [
  { id: "problem", name: "Problem", icon: CircleAlertIcon },
  { id: "cause", name: "Root cause", icon: SearchIcon },
  { id: "framework", name: "Framework", icon: ScaleIcon },
  { id: "definition", name: "Definition", icon: SkillsIcon },
  { id: "proof", name: "Proof", icon: FlagIcon },
]

/** The five steps stay in sight, and show which one is on the screen. */
function Path() {
  const [here, setHere] = useState(steps[0].id)
  useEffect(() => {
    const seen = new IntersectionObserver((entries) => entries.forEach((entry) => entry.isIntersecting && setHere(entry.target.id)), {
      rootMargin: "-45% 0px -50% 0px",
    })
    steps.forEach(({ id }) => seen.observe(document.getElementById(id)!))
    // The page loads after the address, so a link to one step has to be followed here.
    document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: "instant" })
    return () => seen.disconnect()
  }, [])
  return (
    <header className="sticky top-0 z-30 bg-scene-from/92 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-5xl items-center gap-2 px-3">
        <ButtonLink to="/" variant="glass" size="icon-lg" className="size-11 shrink-0 rounded-full" aria-label="Back">
          <ArrowLeftIcon />
        </ButtonLink>
        <nav aria-label="Steps" className="flex flex-1 justify-center md:gap-1">
          {steps.map(({ id, name, icon: Icon }) => (
            <a
              key={id}
              href={`#${id}`}
              aria-current={here === id ? "step" : undefined}
              className="group flex h-11 min-w-10 items-center justify-center gap-2 rounded-full font-bold whitespace-nowrap text-paper/75 transition-colors outline-none hover:text-paper focus-visible:ring-3 focus-visible:ring-white/60 aria-[current=step]:bg-paper aria-[current=step]:px-3 aria-[current=step]:text-scene-mid md:px-3"
            >
              <Icon className="size-5" />
              <span className="max-md:sr-only max-md:group-aria-[current=step]:not-sr-only">{name}</span>
            </a>
          ))}
        </nav>
        <span className="w-11 max-md:hidden" />
      </div>
    </header>
  )
}

function Step({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  const { icon: Icon } = steps.find((step) => step.id === id)!
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="flex scroll-mt-16 flex-col items-center">
      <span className="h-20 w-1.5 rounded-t-full bg-petal md:h-28" aria-hidden />
      <span className="grid size-17 place-items-center rounded-full bg-petal text-scene-from" aria-hidden>
        <Icon className="size-8" />
      </span>
      <h2 id={`${id}-title`} className="max-w-3xl pt-6 text-center text-[2rem] leading-[1.1] md:text-5xl">
        {title}
      </h2>
      <div className="w-full pt-8 md:pt-11">{children}</div>
    </section>
  )
}

/** Three courses ticked off, and a question at the booth that nobody can answer. */
function ProblemPicture() {
  return (
    <svg
      viewBox="0 0 480 236"
      role="img"
      aria-label="Three finished courses, and a member at a booth without an answer"
      className="mx-auto mb-8 w-full max-w-2xl"
    >
      <path d="M12 214h456" stroke={silver} strokeOpacity=".35" strokeWidth="5" strokeLinecap="round" />
      {[0, 1, 2].map((i) => (
        <g key={i} transform={`translate(${26 + i * 24} ${64 + i * 26})`}>
          <rect width="128" height="80" rx="13" fill={i === 2 ? paper : silver} opacity={i === 2 ? 1 : 0.35 + i * 0.3} />
          {i === 2 && <path d="M20 28h52M20 50h34" stroke={silver} strokeWidth="9" strokeLinecap="round" />}
          <g transform="translate(108 -4) scale(1.9) translate(-12 -12)">
            <path d={badge} fill={good} stroke={paper} strokeWidth="1.8" />
            <path d={tick} fill={paper} />
          </g>
        </g>
      ))}
      <g transform="translate(222 42)">
        <path d="M96 52v64M210 52v64" stroke={silver} strokeWidth="6" />
        <Person x={153} y={76} scale={0.92} shirt={petal} veil={silver} />
        <rect x="86" y="112" width="134" height="60" rx="7" fill={paper} />
        <rect x="82" y="106" width="142" height="11" rx="5.5" fill={petal} />
        <Clover x={153} y={144} scale={0.42} fill={brand} />
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <path key={i} d={`M${84 + i * 23} 34h23v18a11.5 11.5 0 0 1-23 0Z`} fill={i % 2 ? paper : petal} />
        ))}
        <rect x="82" y="26" width="142" height="12" rx="6" fill={silver} />
        <Person x={36} y={102} scale={1.14} shirt={paper} skin="#c68c62" />
        <Bubble x={2} y={12} w={66} h={50} fill={paper} />
        <text x="35" y="50" textAnchor="middle" fontSize="38" className="font-heading font-extrabold" fill={brand}>
          ?
        </text>
      </g>
    </svg>
  )
}

const whys = ["Everyone gets the same training.", "Nobody sees where a member stops."]

/** One question, asked again until it reaches the cause. */
function Roots() {
  return (
    <ol className="mx-auto max-w-xl text-center text-lg font-bold md:text-xl">
      {whys.map((text) => (
        <li key={text}>
          <p className="rounded-2xl bg-white/12 px-5 py-4">{text}</p>
          <div aria-hidden className="relative flex h-20 items-center justify-center">
            <svg viewBox="0 0 220 80" className="absolute h-full" fill="none" stroke={petal} strokeLinecap="round">
              <path d="M110 0v80" strokeWidth="6" />
              <path
                d="M110 12C92 24 66 20 30 48M110 26c24 8 44 6 84 38M62 27c-8 10-10 18-22 40M158 40c4 10 2 18 10 32"
                strokeWidth="3.5"
                strokeOpacity=".5"
              />
            </svg>
            <span className="relative rounded-full bg-scene-from px-4 py-1 font-heading text-lg font-extrabold text-petal">Why?</span>
          </div>
        </li>
      ))}
      <li className="rounded-3xl bg-paper px-6 py-7 font-heading text-2xl leading-tight font-extrabold text-balance text-scene-mid shadow-xl md:text-4xl">
        We count what we gave, not what people can do.
      </li>
    </ol>
  )
}

const asks = [
  { name: "Stops", about: "Shows where a person stops", icon: TargetIcon },
  { name: "Fades", about: "Counts what is forgotten", icon: HourglassIcon },
  { name: "Use", about: "Looks at real work", icon: FootprintsIcon },
  { name: "Seen", about: "Needs someone who saw it", icon: EyeIcon },
  { name: "Action", about: "Tells what to do next", icon: ZapIcon },
]

// 2 is yes, 1 is partly, 0 is no. This is our own reading, and the page says so.
const frameworks = [
  { name: "Transfer of training", fit: [2, 2, 2, 1, 2] },
  { name: "Miller's pyramid", fit: [2, 0, 2, 2, 0] },
  { name: "Kirkpatrick", fit: [1, 0, 2, 1, 0] },
  { name: "Bloom", fit: [1, 0, 0, 0, 0] },
  { name: "70-20-10", fit: [0, 0, 1, 1, 0] },
  { name: "ADDIE", fit: [0, 0, 0, 0, 1] },
]
const words = ["no", "partly", "yes"]

function Fit({ value, best }: { value: number; best: boolean }) {
  const on = best ? "bg-primary" : "bg-petal"
  return (
    <span className="mx-auto grid size-6 place-items-center" role="img" aria-label={words[value]}>
      {value === 2 ? (
        <span className={cn("size-5 rounded-full", on)} />
      ) : value === 1 ? (
        <span className={cn("size-3 rounded-full", on)} />
      ) : (
        <span className="h-0.5 w-3 rounded-full bg-current opacity-35" />
      )}
    </span>
  )
}

function Frameworks() {
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 pb-6">
      <table className="w-full border-separate border-spacing-0 text-left">
        <thead>
          <tr>
            <th>
              <span className="sr-only">Framework</span>
            </th>
            {asks.map(({ name, about, icon: Icon }) => (
              <th key={name} title={about} className="w-[13%] pb-3 text-center text-xs font-bold text-paper/85 md:text-base">
                <Icon className="mx-auto mb-1 size-5 text-petal md:size-6" /> {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {frameworks.map(({ name, fit }, i) => {
            const best = i === 0
            return (
              <tr key={name} className={best ? "text-foreground" : "text-paper/85"}>
                <th
                  scope="row"
                  className={cn(
                    "leading-tight font-bold",
                    best
                      ? "rounded-l-2xl bg-paper py-5 pl-4 font-heading text-lg font-extrabold text-scene-mid md:pl-6 md:text-2xl"
                      : "py-3 pl-4 md:pl-6 md:text-lg"
                  )}
                >
                  {name}
                </th>
                {fit.map((value, n) => (
                  <td key={asks[n].name} className={cn(best && "bg-paper last:rounded-r-2xl")}>
                    <Fit value={value} best={best} />
                  </td>
                ))}
              </tr>
            )
          })}
        </tbody>
      </table>
      <ul className="grid gap-3 text-center font-bold sm:grid-cols-2">
        <li className="flex items-center justify-center gap-2.5 rounded-2xl bg-white/12 px-4 py-3.5">
          <EyeIcon className="size-5 text-petal" /> Miller adds: someone saw it
        </li>
        <li className="flex items-center justify-center gap-2.5 rounded-2xl bg-white/12 px-4 py-3.5">
          <StepIcon leaf="understand" className="size-5 text-petal" /> Bloom writes the questions
        </li>
      </ul>
      <p className="text-center text-sm text-paper/75">
        Our own reading.{" "}
        <a href="https://doi.org/10.1111/j.1744-6570.1988.tb00632.x" target="_blank" rel="noreferrer" className="underline underline-offset-4">
          Baldwin and Ford, 1988
        </a>
      </p>
    </div>
  )
}

const leaves: Record<Leaf, { name: string; when: string; cure: string; at: string }> = {
  understand: { name: "Understand", when: "7 of 10 right at the first try", cure: "Fix the lesson", at: "top-0 left-0" },
  remember: { name: "Remember", when: "6 of 10 still known after 3 days", cure: "Bring the cards back", at: "top-0 right-0" },
  apply: { name: "Use", when: "Proof from real work", cure: "Give a field task", at: "right-0 bottom-0" },
  proven: { name: "Proven", when: "A team lead saw it", cure: "Ask the lead to check", at: "bottom-0 left-0" },
}

function Definition() {
  const [view, setView] = useState<"when" | "cure">("when")
  return (
    <div className="mx-auto flex max-w-3xl flex-col items-center gap-7">
      <div role="group" aria-label="Show" className="flex rounded-full bg-black/25 p-1">
        {(["when", "cure"] as const).map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={view === value}
            onClick={() => setView(value)}
            className="flex h-11 items-center gap-2 rounded-full px-5 font-bold text-paper/85 transition-colors outline-none focus-visible:ring-3 focus-visible:ring-white/60 aria-pressed:bg-paper aria-pressed:text-scene-mid"
          >
            {value === "when" ? <TargetIcon className="size-4.5" /> : <WrenchIcon className="size-4.5" />}
            {value === "when" ? "Full when" : "If empty"}
          </button>
        ))}
      </div>
      <div className="relative grid w-full grid-cols-2 gap-x-3 gap-y-5 md:aspect-[2/1] md:max-w-2xl">
        <CloverGlyph
          leaves={view === "when" ? { understand: 1, remember: 1, apply: 1, proven: 1 } : { understand: 0, remember: 0, apply: 0, proven: 0 }}
          tone="dark"
          className="col-span-2 row-start-2 mx-auto size-48 md:absolute md:inset-0 md:m-auto md:size-76"
        />
        {(["understand", "remember", "proven", "apply"] as const).map((leaf) => (
          <div key={leaf} className={cn("flex flex-col items-center gap-1 text-center md:absolute md:w-46", leaves[leaf].at)}>
            <StepIcon leaf={leaf} className="size-8 text-petal" />
            <h3 className="text-xl">{leaves[leaf].name}</h3>
            <p key={view} className="animate-in text-paper/90 duration-300 fade-in">
              {leaves[leaf][view]}
            </p>
          </div>
        ))}
      </div>
      <p className={cn("rounded-2xl px-5 py-3.5 text-center font-bold", view === "when" ? "bg-white/12" : "bg-wait-soft text-wait")}>
        {view === "when" ? "First guesses. Real answers will tune them." : "All four full, result still low? Then it is not a training problem."}
      </p>
    </div>
  )
}

const research = [
  { say: "Recall beats rereading", who: "Roediger and Karpicke, 2006", doi: "10.1111/j.1467-9280.2006.01693.x", leaf: "remember" },
  { say: "Spread out, it stays longer", who: "Cepeda and others, 2006", doi: "10.1037/0033-2909.132.3.354", leaf: "remember" },
  { say: "Questions in a video keep attention", who: "Szpunar and others, 2013", doi: "10.1073/pnas.1221764110", leaf: "understand" },
  { say: "Support at work helps people use it", who: "Blume and others, 2010", doi: "10.1177/0149206309352880", leaf: "proven" },
] as const

/** Two functions, four weeks. The ends are open because nobody knows them yet. */
function PilotPicture() {
  return (
    <svg
      viewBox="0 0 480 250"
      role="img"
      aria-label="Two functions start at the same field result. After four weeks we compare the one with this site to the one without."
      className="w-full"
    >
      {[1, 2, 3, 4].map((week) => (
        <g key={week}>
          <path d={`M${40 + week * 78} 24v176`} stroke={silver} strokeWidth="2" />
          <text x={1 + week * 78} y="232" textAnchor="middle" fontSize="20" fill="var(--muted-foreground)">
            {week === 1 ? "Week 1" : week}
          </text>
        </g>
      ))}
      <path d="M40 24v176h312" fill="none" stroke={silver} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M40 150C130 148 210 142 330 138" fill="none" stroke="var(--context)" strokeWidth="7" strokeLinecap="round" strokeDasharray="1 14" />
      <path d="M40 150C150 148 220 118 330 62" fill="none" stroke={brand} strokeWidth="9" strokeLinecap="round" strokeDasharray="1 14" />
      <circle cx="40" cy="150" r="11" fill={deep} />
      {[
        { y: 60, fill: brand, name: "With" },
        { y: 138, fill: "var(--muted-foreground)", name: "Without" },
      ].map(({ y, fill, name }) => (
        <g key={name}>
          <circle cx="352" cy={y} r="24" fill={fill} />
          <text x="352" y={y + 10} textAnchor="middle" fontSize="28" fill="#fff" className="font-heading font-extrabold">
            ?
          </text>
          <text x="388" y={y + 7} fontSize="21" fontWeight="700" fill={fill}>
            {name}
          </text>
        </g>
      ))}
    </svg>
  )
}

function Proof() {
  return (
    <div className="mx-auto grid max-w-5xl items-center gap-5 lg:grid-cols-[1.15fr_1fr] lg:gap-8">
      <figure className="flex flex-col gap-3 rounded-3xl p-5 sheet md:p-7">
        <figcaption className="font-heading text-xl font-extrabold">Field result, two functions</figcaption>
        <PilotPicture />
        <ul className="grid gap-2 font-bold sm:grid-cols-2">
          <li className="rounded-xl bg-good-soft px-4 py-3 text-good">Higher: grow it</li>
          <li className="rounded-xl bg-wait-soft px-4 py-3 text-wait">Same: look beyond training</li>
        </ul>
      </figure>
      <ul className="flex flex-col gap-3">
        {research.map(({ say, who, doi, leaf }) => (
          <li key={doi}>
            <a
              href={`https://doi.org/${doi}`}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-4 rounded-2xl bg-white/12 px-5 py-4 transition-colors outline-none hover:bg-white/20 focus-visible:ring-3 focus-visible:ring-white/60"
            >
              <StepIcon leaf={leaf} className="size-7 text-petal" />
              <span>
                <span className="block text-lg leading-tight font-bold">{say}</span>
                <span className="text-sm text-paper/80">{who}</span>
              </span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** The thinking behind the site, from the problem to the test, as one path. */
export function How() {
  return (
    <div className="bg-[linear-gradient(180deg,var(--scene-to),var(--scene-mid)_14%,var(--scene-from)_34%,var(--scene-from)_44%,var(--scene-mid)_72%,var(--scene-to))] text-paper">
      <Path />
      <main className="mx-auto max-w-6xl px-5 pt-10 pb-10 md:px-6 md:pt-16">
        <h1 className="text-center text-4xl md:text-6xl">The thinking behind it</h1>
        <div className="pt-6">
          <Step id="problem" title="Everyone finished the course. The problem is still there.">
            <ProblemPicture />
          </Step>
          <Step id="cause" title="Why does it come back?">
            <Roots />
          </Step>
          <Step id="framework" title="Which framework answers that?">
            <Frameworks />
          </Step>
          <Step id="definition" title="A skill is real when four leaves are full.">
            <Definition />
          </Step>
          <Step id="proof" title="Does it work? Four weeks will tell.">
            <Proof />
          </Step>
        </div>
        <div className="mx-auto max-w-xl pt-20 md:pt-28">
          <Doors />
        </div>
      </main>
      <SmallPrint />
    </div>
  )
}
