import { ButtonLink } from "@/components/button-link"
import { useMutation, useQuery } from "@tanstack/react-query"
import { cn } from "cn"
import { useEffect, useRef, useState, type ReactNode } from "react"
import { useNavigate, useParams } from "react-router"

import { CloverMark } from "@/components/clover"
import { FunctionIcon } from "@/components/function-mark"
import { Loading } from "@/components/states"
import { Button } from "@/components/ui/button"
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { api, learnQuery, meQuery, queryClient, type FunctionItem } from "@/lib/api"

function Sheet({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center px-4 py-8 scene">
      <div className="flex w-full max-w-md flex-col gap-6 rounded-3xl p-6 sheet shadow-2xl md:p-8">
        <CloverMark className="size-10 text-primary" />
        <h1 className="text-3xl">{title}</h1>
        {children}
      </div>
    </main>
  )
}

export function Join() {
  const { code } = useParams()
  const navigate = useNavigate()
  const [name, setName] = useState("")
  const [functionId, setFunctionId] = useState("")
  const page = useQuery({
    queryKey: ["join", code],
    queryFn: () => api<{ name: string; kind: string; functions: FunctionItem[] }>(`/join/${code}`),
    retry: false,
  })
  const join = useMutation({
    mutationFn: () => api(`/join/${code}`, "POST", { name, function_id: functionId }),
    onSuccess: async () => {
      queryClient.clear()
      await navigate("/learn")
    },
  })
  if (page.isPending) return <Loading />
  if (page.error) {
    return (
      <Sheet title="This code does not work">
        <p>It may have changed. Ask your team lead for the new one.</p>
        <ButtonLink to="/" size="xl">
          First page
        </ButtonLink>
      </Sheet>
    )
  }
  return (
    <Sheet title="Join the team">
      <form
        onSubmit={(event) => {
          event.preventDefault()
          join.mutate()
        }}
      >
        <FieldGroup className="gap-6">
          <Field>
            <FieldLabel htmlFor="name" className="text-base">
              First name
            </FieldLabel>
            <Input
              id="name"
              required
              maxLength={40}
              autoComplete="given-name"
              className="h-12 rounded-xl bg-card px-4 text-base"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 font-medium">Your function</legend>
            <div className="grid grid-cols-3 gap-2">
              {page.data.functions.map((item) => (
                <label
                  key={item.id}
                  title={item.name}
                  className={cn(
                    "flex h-18 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-2xl border bg-card px-1 text-sm font-bold transition-[scale] duration-200 ease-out active:scale-96 has-focus-visible:ring-3 has-focus-visible:ring-ring",
                    functionId === item.id ? "border-primary bg-primary text-primary-foreground" : "[&_svg]:text-primary"
                  )}
                >
                  <input
                    type="radio"
                    name="function"
                    required
                    value={item.id}
                    checked={functionId === item.id}
                    onChange={() => setFunctionId(item.id)}
                    className="sr-only"
                  />
                  <FunctionIcon code={item.code} className="size-6" />
                  {item.code}
                </label>
              ))}
            </div>
          </fieldset>
          {join.error && <FieldError>{join.error.message}</FieldError>}
          <Button size="xl" className="h-14 text-lg" type="submit" disabled={join.isPending || !name.trim() || !functionId}>
            {join.isPending && <Spinner data-icon="inline-start" />}Start learning
          </Button>
          {page.data.kind === "sample" && <p className="text-center text-sm text-muted-foreground">A sample. It is deleted after three days.</p>}
        </FieldGroup>
      </form>
    </Sheet>
  )
}

/** A link that does one thing and moves on. */
function Through({ title, run }: { title: string; run: () => Promise<string> }) {
  const navigate = useNavigate()
  const started = useRef(false)
  const { mutate, error } = useMutation({ mutationFn: run, onSuccess: (to) => navigate(to, { replace: true }) })
  useEffect(() => {
    if (!started.current) mutate()
    started.current = true
  }, [mutate])
  if (!error) return <Loading />
  return (
    <Sheet title={title}>
      <p>{error.message}</p>
      <ButtonLink to="/" size="xl">
        First page
      </ButtonLink>
    </Sheet>
  )
}

export function Enter() {
  const { code } = useParams()
  return (
    <Through
      title="This link has ended"
      run={async () => {
        await api("/enter", "POST", { code })
        queryClient.removeQueries()
        return "/learn"
      }}
    />
  )
}

/** The link for the challenge. It opens the first lesson, in a sample when the visitor is new. */
export function Module() {
  return (
    <Through
      title="The module is not open"
      run={async () => {
        const me = await queryClient.fetchQuery({ ...meQuery, retry: false }).catch(() => null)
        if (!me) {
          await api("/sample", "POST", {})
          queryClient.removeQueries()
        }
        const { courses } = await queryClient.fetchQuery(learnQuery)
        const first = courses.flatMap((course) => course.topics.flatMap((topic) => topic.lessons))[0]
        return first ? `/learn/lessons/${first.id}` : "/learn"
      }}
    />
  )
}
