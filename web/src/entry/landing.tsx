import { useQuery } from "@tanstack/react-query"
import { cn } from "cn"
import { KeyRoundIcon } from "lucide-react"
import { useEffect, useState, type FormEvent } from "react"
import { Link, useNavigate } from "react-router"

import { StepIcon } from "@/components/art"
import { ButtonLink } from "@/components/button-link"
import { CloverMark, leafPath } from "@/components/clover"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Doors, SmallPrint } from "@/entry/doors"
import { leafOrder, meQuery, type Leaf } from "@/lib/api"

const steps: Record<Leaf, { name: string; about: string }> = {
  understand: { name: "Understand", about: "The video stops and asks." },
  remember: { name: "Remember", about: "Cards come back in time." },
  apply: { name: "Use", about: "One task in the field." },
  proven: { name: "Proven", about: "A team lead confirms it." },
}
const turn: Record<Leaf, number> = { understand: 315, remember: 45, apply: 135, proven: 225 }

/** The mark of the site, taken apart: each leaf is one step of a skill. */
function BigClover() {
  const [active, setActive] = useState<Leaf>("understand")
  const [touched, setTouched] = useState(false)
  useEffect(() => {
    if (touched) return
    const timer = setInterval(() => setActive((leaf) => leafOrder[(leafOrder.indexOf(leaf) + 1) % 4]), 2600)
    return () => clearInterval(timer)
  }, [touched])
  const choose = (leaf: Leaf) => {
    setTouched(true)
    setActive(leaf)
  }
  return (
    <div className="mx-auto flex w-full max-w-md flex-col items-center gap-4">
      <svg
        viewBox="-46 -46 92 92"
        className="w-full max-w-72 md:max-w-none"
        role="img"
        aria-label="A clover with four leaves: Understand, Remember, Use, Proven"
      >
        {leafOrder.map((leaf) => {
          const on = leaf === active
          const angle = ((turn[leaf] - 90) * Math.PI) / 180
          const x = Math.cos(angle) * 23
          const y = Math.sin(angle) * 23
          return (
            <g key={leaf} onPointerEnter={() => choose(leaf)} onClick={() => choose(leaf)} className="cursor-pointer">
              <g transform={`rotate(${turn[leaf]}) translate(0 -1.5)`}>
                <path
                  d={leafPath}
                  className={cn("transition-[fill,transform] duration-500 ease-out", on ? "fill-petal" : "fill-leaf-dim")}
                  style={{ transform: on ? "scale(1.06)" : "scale(1)" }}
                />
              </g>
              <g className={cn("transition-[color,fill] duration-500", on ? "fill-scene-from text-scene-from" : "fill-paper text-paper")}>
                <StepIcon leaf={leaf} x={x - 4.5} y={y - 8.5} width="9" height="9" />
                <text x={x} y={y + 6} textAnchor="middle" className="font-heading text-[4.6px] font-extrabold">
                  {steps[leaf].name}
                </text>
              </g>
            </g>
          )
        })}
      </svg>
      <p aria-live="polite" className="text-center text-xl font-bold">
        {steps[active].about}
      </p>
    </div>
  )
}

/** Most people scan a link, so the box for the code opens only when somebody needs it. */
function CodeEntry() {
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [code, setCode] = useState("")
  if (!open) {
    return (
      <Button variant="glass" size="xl" className="rounded-full" onClick={() => setOpen(true)}>
        <KeyRoundIcon data-icon="inline-start" /> I have a code
      </Button>
    )
  }
  return (
    <form
      className="flex gap-2"
      onSubmit={(event: FormEvent) => {
        event.preventDefault()
        if (code.trim()) void navigate(`/join/${encodeURIComponent(code.trim().toUpperCase())}`)
      }}
    >
      <Input
        autoFocus
        aria-label="Code from your team lead"
        value={code}
        onChange={(event) => setCode(event.target.value)}
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        placeholder="Code"
        className="h-12 w-40 rounded-full border-white/30 bg-white/10 px-5 text-base font-bold tracking-widest text-paper placeholder:font-normal placeholder:tracking-normal placeholder:text-paper/70"
      />
      <Button variant="paper" size="xl" type="submit" className="rounded-full">
        Join
      </Button>
    </form>
  )
}

export function Landing() {
  const me = useQuery({ ...meQuery, retry: false })
  return (
    <main className="flex min-h-dvh flex-col scene">
      <header className="mx-auto flex w-full max-w-6xl items-center gap-2.5 px-5 pt-5 md:px-6 md:pt-7">
        <CloverMark className="size-8 text-petal" />
        <span className="font-heading text-lg font-extrabold tracking-tight">Nirvana Learning</span>
        <ButtonLink to="/how" variant="glass" size="xl" className="ml-auto h-11 rounded-full px-5">
          How it works
        </ButtonLink>
      </header>
      <div className="mx-auto grid w-full max-w-6xl flex-1 items-center gap-10 px-5 py-8 md:px-6 lg:grid-cols-[1.1fr_1fr] lg:gap-16">
        <div className="flex flex-col gap-6 md:gap-8">
          <h1 className="text-[min(2.6rem,9.5vw)] leading-[1.06] md:text-6xl">
            Learn it on the way. <br />
            Use it at the booth.
          </h1>
          <Doors />
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
            {me.data ? (
              <Link to="/learn" className="font-bold underline underline-offset-4">
                Signed in as {me.data.person.name}
              </Link>
            ) : (
              <CodeEntry />
            )}
          </div>
        </div>
        <BigClover />
      </div>
      <SmallPrint />
    </main>
  )
}
