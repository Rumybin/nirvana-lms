import { cn } from "cn"

import { causes, needsDecision, sharesOf, sumCells, useScope } from "@/admin/parts"
import { CloverGlyph } from "@/components/clover"
import { FunctionIcon } from "@/components/function-mark"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { leafOrder, type Cause, type Cell, type Overview } from "@/lib/api"
import { percent } from "@/lib/format"
import { functionCode, useMe } from "@/lib/me"

export type CellId = { skill: string; fn: string }
type Props = { overview: Overview; cause: Cause | null; onOpen: (id: CellId) => void }

function describe(cell: Cell, leaves: Record<string, string>) {
  return leafOrder.map((leaf) => `${leaves[leaf]} ${percent(cell[leaf], cell.people)}%`).join(", ")
}

/** Every skill of every function in one look. An amber leaf is where people stop. */
export function SkillMatrix({ overview, cause, onOpen }: Props) {
  const me = useMe()
  const columns = me.functions.filter((f) => overview.cells.some((cell) => cell.function_id === f.id))
  const rows = overview.skills.filter((skill) => overview.cells.some((cell) => cell.skill_id === skill.id))
  return (
    <div className="-mx-4 overflow-x-auto px-4 md:-mx-6 md:px-6">
      <table className="w-full border-separate border-spacing-0">
        <thead>
          <tr>
            <th className="sticky -left-4 z-10 min-w-36 bg-card pb-3 text-left md:-left-6 md:min-w-52">
              <span className="sr-only">Skill</span>
            </th>
            {columns.map((f) => (
              <th key={f.id} title={f.name} className="px-1 pb-3 text-center text-sm font-bold">
                <span className="flex flex-col items-center gap-1">
                  <FunctionIcon code={f.code} className="text-primary" /> {f.code}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((skill) => (
            <tr key={skill.id}>
              <th
                scope="row"
                className="sticky -left-4 z-10 border-t bg-card py-1.5 pr-3 pl-0 text-left text-sm leading-snug font-bold md:-left-6 md:text-base"
              >
                {skill.name}
              </th>
              {columns.map((f) => {
                const cell = overview.cells.find((item) => item.skill_id === skill.id && item.function_id === f.id)
                if (!cell) return <td key={f.id} className="border-t" />
                const stop = needsDecision(cell.finding.cause) ? cell.finding.leaf : undefined
                return (
                  <td key={f.id} className="border-t p-px text-center">
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <button
                            type="button"
                            onClick={() => onOpen({ skill: skill.id, fn: f.id })}
                            aria-label={`${f.code}, ${skill.name}. ${describe(cell, me.settings.leaves)}. ${causes[cell.finding.cause].label}`}
                            className={cn(
                              "mx-auto grid size-14 place-items-center rounded-xl transition-opacity duration-200 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring",
                              cause && cell.finding.cause !== cause && "opacity-15"
                            )}
                          />
                        }
                      >
                        <CloverGlyph leaves={sharesOf(cell)} stop={stop} className="size-11" />
                      </TooltipTrigger>
                      <TooltipContent className="max-w-64 flex-col items-start">
                        <b>{causes[cell.finding.cause].label}</b>
                        <span>{describe(cell, me.settings.leaves)}</span>
                      </TooltipContent>
                    </Tooltip>
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** The most common value of a list. */
const mostOf = <T,>(list: T[]) => [...list].sort((a, b) => list.filter((item) => item === b).length - list.filter((item) => item === a).length)[0]

/** The same map for a phone: one clover for each skill, all chosen functions together. */
export function SkillGrid({ overview, cause, onOpen }: Props) {
  const me = useMe()
  const { fn } = useScope()
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {overview.skills.map((skill) => {
        const cells = overview.cells.filter((cell) => cell.skill_id === skill.id)
        if (cells.length === 0) return null
        const stuck = cells.filter((cell) => needsDecision(cell.finding.cause))
        const why = mostOf(stuck.map((cell) => cell.finding.cause))
        const { icon: Icon, label } = causes[why ?? cells[0].finding.cause]
        const sum = { ...cells[0], ...sumCells(cells) }
        return (
          <li key={skill.id}>
            <button
              type="button"
              onClick={() => onOpen({ skill: skill.id, fn })}
              aria-label={`${skill.name}. ${describe(sum, me.settings.leaves)}. ${label}`}
              className={cn(
                "relative flex h-full w-full flex-col items-center gap-2.5 rounded-2xl bg-card px-3 py-4 text-center shadow-sm ring-1 ring-foreground/6 transition-opacity duration-200 outline-none focus-visible:ring-3 focus-visible:ring-ring",
                cause && !cells.some((cell) => cell.finding.cause === cause) && "opacity-15"
              )}
            >
              <CloverGlyph leaves={sharesOf(sum)} stop={mostOf(stuck.map((cell) => cell.finding.leaf))} className="size-20" />
              <span className="text-sm leading-snug font-bold text-balance">{skill.name}</span>
              {why && (
                <span className="absolute top-2.5 right-2.5 grid size-8 place-items-center rounded-full bg-wait-soft text-wait">
                  <Icon className="size-4.5" />
                </span>
              )}
            </button>
          </li>
        )
      })}
    </ul>
  )
}

export function SkillTable({ overview, cause, onOpen }: Props) {
  const me = useMe()
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Function</TableHead>
          <TableHead>Skill</TableHead>
          <TableHead className="text-right">People</TableHead>
          {leafOrder.map((leaf) => (
            <TableHead key={leaf} className="text-right">
              {me.settings.leaves[leaf]}
            </TableHead>
          ))}
          <TableHead>Why</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {overview.cells
          .filter((cell) => !cause || cell.finding.cause === cause)
          .map((cell) => (
            <TableRow key={cell.function_id + cell.skill_id}>
              <TableCell className="font-bold">{functionCode(me, cell.function_id)}</TableCell>
              <TableCell className="min-w-44 whitespace-normal">
                <button
                  type="button"
                  className="text-left underline-offset-4 hover:underline"
                  onClick={() => onOpen({ skill: cell.skill_id, fn: cell.function_id })}
                >
                  {overview.skills.find((skill) => skill.id === cell.skill_id)?.name}
                </button>
              </TableCell>
              <TableCell className="text-right tabular-nums">{cell.people}</TableCell>
              {leafOrder.map((leaf) => (
                <TableCell
                  key={leaf}
                  className={cn("text-right tabular-nums", needsDecision(cell.finding.cause) && cell.finding.leaf === leaf && "font-bold text-wait")}
                >
                  {percent(cell[leaf], cell.people)}%
                </TableCell>
              ))}
              <TableCell>{causes[cell.finding.cause].label}</TableCell>
            </TableRow>
          ))}
      </TableBody>
    </Table>
  )
}
