import { useMutation, useQuery } from "@tanstack/react-query"
import { cn } from "cn"
import { useNavigate } from "react-router"

import { Scene, type SceneName } from "@/components/art"
import { Spinner } from "@/components/ui/spinner"
import { api, meQuery, queryClient } from "@/lib/api"

/** The two sides of the site as two pictures. A new visitor gets a sample workspace on the way in. */
export function Doors() {
  const navigate = useNavigate()
  const me = useQuery({ ...meQuery, retry: false })
  const open = useMutation({
    mutationFn: async (to: string) => {
      if (!me.data && to !== "/module") await api("/sample", "POST", {})
      return to
    },
    onSuccess: async (to) => {
      if (!me.data) queryClient.clear()
      await navigate(to)
    },
  })
  const isStaff = !me.data || me.data.person.role !== "member"
  const doors: { to: string; label: string; scene: SceneName }[] = [
    me.data ? { to: "/learn", label: "Continue learning", scene: "watch" } : { to: "/module", label: "Open as a member", scene: "watch" },
    ...(isStaff ? ([{ to: "/admin", label: "Open the admin side", scene: "flow" }] as const) : []),
  ]
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3 md:gap-4">
        {doors.map(({ to, label, scene }, i) => (
          <button
            key={to}
            type="button"
            disabled={open.isPending}
            onClick={() => open.mutate(to)}
            className={cn(
              "flex flex-col gap-1 rounded-3xl p-3 pb-4 text-center shadow-lg transition-[scale,background-color] duration-200 ease-out outline-none focus-visible:ring-4 focus-visible:ring-white/70 active:scale-96 md:p-4 md:pb-5",
              i === 0 ? "bg-paper text-scene-mid hover:bg-white" : "bg-white/14 text-paper hover:bg-white/20"
            )}
          >
            <Scene name={scene} />
            <span className="flex min-h-12 items-center justify-center gap-2 px-1 font-heading text-lg leading-tight font-extrabold text-balance md:text-xl">
              {open.isPending && open.variables === to && <Spinner />}
              {label}
            </span>
          </button>
        ))}
      </div>
      {open.error && (
        <p role="alert" className="rounded-xl bg-black/30 p-3">
          {open.error.message}
        </p>
      )}
    </div>
  )
}

export function SmallPrint() {
  return (
    <footer className="mx-auto w-full max-w-6xl px-5 pb-6 text-sm text-paper/75 md:px-6">
      Invented people and numbers, your own copy for three days. MB/TL 2027 challenge by Muhammad Bintang Jalaluddin Rumy, not an official AIESEC in
      Surabaya site.
    </footer>
  )
}
