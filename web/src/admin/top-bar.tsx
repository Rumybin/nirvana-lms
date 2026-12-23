import { cn } from "cn"
import { ArrowLeftIcon, QrCodeIcon, SearchIcon } from "lucide-react"
import { createContext, useContext, type ReactNode } from "react"

import { useScope } from "@/admin/parts"
import { ButtonLink } from "@/components/button-link"
import { FunctionMark } from "@/components/function-mark"
import { Button } from "@/components/ui/button"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { useMe } from "@/lib/me"

export const Tools = createContext({ find: () => {}, invite: () => {} })

export function FunctionFilter() {
  const me = useMe()
  const { fn, setFn, fixed } = useScope()
  if (fixed) return <FunctionMark id={fn} className="h-11 rounded-full bg-secondary px-4" />
  return (
    <NativeSelect
      aria-label="Function"
      value={fn}
      onChange={(event) => setFn(event.target.value)}
      className="[&>select]:h-11 [&>select]:rounded-full [&>select]:bg-card [&>select]:pl-4 [&>select]:font-bold"
    >
      <NativeSelectOption value="">All functions</NativeSelectOption>
      {me.functions.map((f) => (
        <NativeSelectOption key={f.id} value={f.id}>
          {f.code}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  )
}

/** The name of the page, its filter, and the two tools that work everywhere. */
export function TopBar({ title, back, scoped, children }: { title: string; back?: string; scoped?: boolean; children?: ReactNode }) {
  const { workspace } = useMe()
  const { find, invite } = useContext(Tools)
  return (
    <header className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-2.5">
      {back && (
        <ButtonLink to={back} variant="outline" size="icon-lg" className="size-11 shrink-0 rounded-full bg-card" aria-label="Back">
          <ArrowLeftIcon className="size-5" />
        </ButtonLink>
      )}
      <h1 className={cn("min-w-0 flex-1 text-2xl leading-tight md:text-3xl", back && "max-md:order-last max-md:basis-full")}>{title}</h1>
      <div className="ml-auto flex shrink-0 items-center gap-2">
        {scoped && <FunctionFilter />}
        {children}
        <Button variant="outline" size="icon-lg" className="size-11 rounded-full bg-card max-md:hidden" aria-label="Find anything" onClick={find}>
          <SearchIcon className="size-5" />
        </Button>
        {workspace.join_code && (
          <Button size="xl" className="h-11 rounded-full px-5 max-md:hidden" aria-label="Invite members" onClick={invite}>
            <QrCodeIcon data-icon="inline-start" /> Invite
          </Button>
        )}
      </div>
    </header>
  )
}
