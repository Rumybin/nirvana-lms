import { cn } from "cn"

import { causes, needsDecision, sharesOf } from "@/admin/parts"
import { CloverGlyph } from "@/components/clover"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { leafOrder, type Cell, type Overview } from "@/lib/api"
import { percent } from "@/lib/format"
import { functionCode, useMe } from "@/lib/me"

export type CellId = { skill: string; fn: string }

function describe(cell: Cell, leaves: Record<string, string>) {
  return leafOrder.map((leaf) => `${leaves[leaf]} ${percent(cell[leaf], cell.people)}%`).join(", ")
}

/** Every skill of every function in one look. An amber leaf is where people stop. */
export function SkillMatrix({ overview, onOpen }: { overview: Overview; onOpen: (id: CellId) => void }) {
  const me = useMe()
  const columns = me.functions.filter((f) => overview.cells.some((cell) => cell.function_id === f.id))
  const rows = overview.skills.filter((skill) => overview.cells.some((cell) => cell.skill_id === skill.id))
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-separate border-spacing-0 text-sm">
        <thead>
          <tr>
            <th className="sticky left-0 z-10 min-w-40 bg-card pb-2 text-left font-normal text-muted-foreground md:min-w-48">Skill</th>
            {columns.map((f) => (
              <th key={f.id} title={f.name} className="px-1 pb-2 text-center font-bold">
                {f.code}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((skill) => (
            <tr key={skill.id}>
              <th scope="row" className="sticky left-0 z-10 border-t bg-card py-1.5 pr-3 text-left leading-snug font-normal">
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
                            className="mx-auto grid size-12 place-items-center rounded-lg outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring"
                          />
                        }
                      >
                        <CloverGlyph leaves={sharesOf(cell)} stop={stop} className="size-10" />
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

export function SkillTable({ overview, onOpen }: { overview: Overview; onOpen: (id: CellId) => void }) {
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
          <TableHead>State</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {overview.cells.map((cell) => (
          <TableRow key={cell.function_id + cell.skill_id}>
            <TableCell className="font-bold">{functionCode(me, cell.function_id)}</TableCell>
            <TableCell className="whitespace-normal">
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
