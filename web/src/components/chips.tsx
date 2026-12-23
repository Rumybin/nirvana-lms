import type { ReactNode } from "react"

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"

type Option = { value: string; label: string; icon?: ReactNode }
type Props = { value: string; onChange: (value: string) => void; options: Option[]; label: string }

/** A row of filters that slides sideways when there are many. */
export function Chips({ value, onChange, options, label }: Props) {
  return (
    <div className="-mx-4 [scrollbar-width:none] overflow-x-auto px-4">
      <ToggleGroup aria-label={label} variant="outline" value={[value]} onValueChange={(next) => next[0] && onChange(next[0] as string)}>
        {options.map((option) => (
          <ToggleGroupItem
            key={option.value}
            value={option.value}
            className="h-11 gap-2 rounded-full bg-card px-4 text-base font-bold aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground [&_svg]:size-4.5"
          >
            {option.icon} {option.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  )
}

/** Two to four choices that always fit next to each other, each with its picture. */
export function Segments({ value, onChange, options, label }: Props) {
  return (
    <ToggleGroup
      aria-label={label}
      spacing={0}
      className="flex w-full gap-1 rounded-2xl bg-secondary p-1 md:max-w-xl"
      value={[value]}
      onValueChange={(next) => next[0] && onChange(next[0] as string)}
    >
      {options.map((option) => (
        <ToggleGroupItem
          key={option.value}
          value={option.value}
          className="h-15 min-w-0 flex-1 flex-col gap-1 rounded-xl! border-0 px-1 text-sm font-bold text-muted-foreground aria-pressed:bg-card aria-pressed:text-primary aria-pressed:shadow-sm sm:h-11 sm:flex-row sm:gap-2 sm:text-base [&_svg]:size-5"
        >
          {option.icon} {option.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}
