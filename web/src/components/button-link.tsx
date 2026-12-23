import type { VariantProps } from "class-variance-authority"
import { cn } from "cn"
import type { ComponentProps } from "react"
import { Link, type LinkProps } from "react-router"

import { buttonVariants } from "@/components/ui/button"

type Look = VariantProps<typeof buttonVariants>

/** Looks like a button and is a real link: it can open in a new tab, and screen readers say link. */
export function ButtonLink({ variant, size, className, ...props }: LinkProps & Look) {
  return <Link className={cn(buttonVariants({ variant, size, className }))} {...props} />
}

/** The same for files that the browser downloads. */
export function ButtonAnchor({ variant, size, className, ...props }: ComponentProps<"a"> & Look) {
  return <a className={cn(buttonVariants({ variant, size, className }))} {...props} />
}
