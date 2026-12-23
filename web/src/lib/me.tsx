import { useQuery } from "@tanstack/react-query"
import { createContext, use, useEffect, type ReactNode } from "react"
import { Navigate } from "react-router"

import { Loading, Problem } from "@/components/states"
import { ApiError, meQuery, type Me } from "@/lib/api"

const MeContext = createContext<Me | null>(null)

export function useMe() {
  const me = use(MeContext)
  if (!me) throw new Error("useMe needs a signed-in page")
  return me
}

export const functionCode = (me: Me, id: string | null) => me.functions.find((f) => f.id === id)?.code ?? "Everyone"

export function SignedIn({ children }: { children: ReactNode }) {
  const { data, error, refetch } = useQuery(meQuery)
  const color = data?.settings.color
  const name = data?.settings.name
  useEffect(() => {
    if (color) document.documentElement.style.setProperty("--brand", color)
    if (name) document.title = name
  }, [color, name])

  if (data) return <MeContext value={data}>{children}</MeContext>
  if (error instanceof ApiError && error.status === 401) return <Navigate to="/" replace />
  if (error) return <Problem error={error} retry={() => void refetch()} />
  return <Loading />
}
