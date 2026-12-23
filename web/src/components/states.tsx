import { ButtonLink } from "@/components/button-link"
import { CircleAlertIcon } from "lucide-react"
import type { ComponentType, ReactNode } from "react"
import { isRouteErrorResponse, useRouteError } from "react-router"

import { CloverMark } from "@/components/clover"
import { Button } from "@/components/ui/button"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"

export function Loading() {
  return (
    <div className="grid min-h-[60vh] place-items-center text-primary" role="status" aria-label="Loading">
      <CloverMark className="size-12 animate-pulse" />
    </div>
  )
}

type NothingProps = { icon: ComponentType<{ className?: string }>; title: string; children?: ReactNode; action?: ReactNode }

export function Nothing({ icon: Icon, title, children, action }: NothingProps) {
  return (
    <Empty className="border border-dashed">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Icon />
        </EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        {children && <EmptyDescription>{children}</EmptyDescription>}
      </EmptyHeader>
      {action && <EmptyContent>{action}</EmptyContent>}
    </Empty>
  )
}

export function Problem({ error, retry }: { error: Error; retry?: () => void }) {
  return (
    <div className="mx-auto max-w-lg p-6">
      <Nothing icon={CircleAlertIcon} title="This page did not load" action={retry && <Button onClick={retry}>Try again</Button>}>
        {error.message}
      </Nothing>
    </div>
  )
}

export function RoutePage() {
  const error = useRouteError()
  const lost = isRouteErrorResponse(error) && error.status === 404
  return (
    <main className="grid min-h-dvh place-items-center p-6 text-center scene">
      <div className="flex max-w-md flex-col items-center gap-5">
        <CloverMark className="size-16 text-petal" />
        <h1 className="text-3xl">{lost ? "This page does not exist" : "This page stopped working"}</h1>
        <p className="text-paper/80">
          {lost ? "The link may be old, or the lesson was removed." : "Your progress is saved. Reload the page to continue."}
        </p>
        <div className="flex gap-2">
          {!lost && (
            <Button variant="paper" size="xl" onClick={() => location.reload()}>
              Reload
            </Button>
          )}
          <ButtonLink to="/" variant={lost ? "paper" : "glass"} size="xl">
            First page
          </ButtonLink>
        </div>
      </div>
    </main>
  )
}
