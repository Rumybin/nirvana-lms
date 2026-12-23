import { useMutation, useQuery } from "@tanstack/react-query"
import { cn } from "cn"
import { useEffect, useState, type FormEvent } from "react"
import { Link, useNavigate } from "react-router"

import { CloverMark, leafPath } from "@/components/clover"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Spinner } from "@/components/ui/spinner"
import { api, leafOrder, meQuery, queryClient, type Leaf } from "@/lib/api"

const steps: Record<Leaf, { name: string; about: string }> = {
  understand: { name: "Understand", about: "The video stops and asks. You answer before it goes on." },
  remember: { name: "Remember", about: "Cards you miss come back, days later and before an event." },
  apply: { name: "Use", about: "One small task in the field, with proof." },
  proven: { name: "Proven", about: "Your team lead saw it and confirms it." },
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
    <div className="mx-auto flex w-full max-w-md flex-col items-center gap-5 lg:max-w-lg">
      <svg
        viewBox="-46 -46 92 92"
        className="w-full max-w-72 md:max-w-none"
        role="img"
        aria-label="A clover with four leaves: Understand, Remember, Use, Proven"
      >
        {leafOrder.map((leaf) => {
          const on = leaf === active
          const angle = ((turn[leaf] - 90) * Math.PI) / 180
          return (
            <g key={leaf} onPointerEnter={() => choose(leaf)} onClick={() => choose(leaf)} className="cursor-pointer">
              <g transform={`rotate(${turn[leaf]}) translate(0 -1.5)`}>
                <path
                  d={leafPath}
                  className={cn("transition-[fill,transform] duration-500 ease-out", on ? "fill-petal" : "fill-leaf-dim")}
                  style={{ transform: on ? "scale(1.06)" : "scale(1)" }}
                />
              </g>
              <text
                x={Math.cos(angle) * 23}
                y={Math.sin(angle) * 23 + 1.7}
                textAnchor="middle"
                className={cn("font-heading text-[5px] font-extrabold transition-[fill] duration-500", on ? "fill-scene-from" : "fill-paper")}
              >
                {steps[leaf].name}
              </text>
            </g>
          )
        })}
      </svg>
      <p aria-live="polite" className="min-h-14 max-w-sm text-center text-lg text-pretty text-paper/90">
        {steps[active].about}
      </p>
    </div>
  )
}

export function Landing() {
  const navigate = useNavigate()
  const me = useQuery({ ...meQuery, retry: false })
  const [code, setCode] = useState("")
  const open = useMutation({
    mutationFn: async (to: string) => {
      if (!me.data) await api("/sample", "POST", {})
      return to
    },
    onSuccess: async (to) => {
      if (!me.data) queryClient.clear()
      await navigate(to)
    },
  })
  const waiting = (to: string) => open.isPending && open.variables === to
  const join = (event: FormEvent) => {
    event.preventDefault()
    if (code.trim()) void navigate(`/join/${encodeURIComponent(code.trim().toUpperCase())}`)
  }
  const isStaff = !me.data || me.data.person.role !== "member"

  return (
    <main className="flex min-h-dvh flex-col scene">
      <header className="mx-auto flex w-full max-w-6xl items-center gap-2.5 px-5 pt-5 font-heading text-lg font-extrabold tracking-tight md:px-6 md:pt-7">
        <CloverMark className="size-7 text-petal" /> Nirvana Learning
      </header>
      <div className="mx-auto grid w-full max-w-6xl flex-1 items-center gap-10 px-5 py-8 md:px-6 lg:grid-cols-[1.05fr_1fr] lg:gap-14">
        <div className="flex flex-col gap-6">
          <h1 className="text-[2.6rem] leading-[1.04] md:text-6xl">Learn it on the way. Use it at the booth.</h1>
          <p className="max-w-lg text-lg text-paper/85 md:text-xl">
            Short lessons for every function, cards that come back in time, and one screen that shows where people stop and what to do about it.
          </p>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Button variant="paper" size="xl" className="h-14 px-6" disabled={open.isPending} onClick={() => open.mutate("/learn")}>
              {waiting("/learn") && <Spinner data-icon="inline-start" />}
              {me.data ? "Continue learning" : "Open as a member"}
            </Button>
            {isStaff && (
              <Button variant="glass" size="xl" className="h-14 px-6" disabled={open.isPending} onClick={() => open.mutate("/admin")}>
                {waiting("/admin") && <Spinner data-icon="inline-start" />}
                Open the admin side
              </Button>
            )}
          </div>
          {open.error && (
            <p role="alert" className="rounded-xl bg-black/30 p-3">
              {open.error.message}
            </p>
          )}
          <form onSubmit={join} className="flex max-w-sm flex-col gap-2 border-t border-white/20 pt-6">
            <Label htmlFor="code" className="text-base font-bold">
              Your team lead gave you a code?
            </Label>
            <div className="flex gap-2">
              <Input
                id="code"
                value={code}
                onChange={(event) => setCode(event.target.value)}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                placeholder="7 letters or numbers"
                className="h-12 rounded-xl border-white/30 bg-white/10 px-4 text-base text-paper placeholder:text-paper/60"
              />
              <Button variant="glass" size="xl" type="submit">
                Join
              </Button>
            </div>
          </form>
        </div>
        <BigClover />
      </div>
      <footer className="mx-auto flex w-full max-w-6xl flex-wrap justify-between gap-2 px-5 pb-6 text-sm text-paper/70 md:px-6">
        <p className="max-w-3xl">
          You get your own copy for three days. The people and numbers in it are invented. MB/TL 2027 challenge by Muhammad Bintang Jalaluddin Rumy.
          This is an applicant's work, not an official AIESEC in Surabaya site.
        </p>
        {me.data && (
          <Link to="/learn" className="underline underline-offset-4">
            Signed in as {me.data.person.name}
          </Link>
        )}
      </footer>
    </main>
  )
}
