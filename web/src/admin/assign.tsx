import { useState } from "react"

import { useSave } from "@/admin/parts"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import type { Finding } from "@/lib/api"
import { isoDay } from "@/lib/format"
import { functionCode, useMe } from "@/lib/me"

export function AssignDialog({ finding, open, onOpenChange }: { finding: Finding; open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">{open && <AssignForm finding={finding} onDone={() => onOpenChange(false)} />}</DialogContent>
    </Dialog>
  )
}

function AssignForm({ finding, onDone }: { finding: Finding; onDone: () => void }) {
  const me = useMe()
  const fn = finding.function_id || null
  const [action, setAction] = useState(finding.action)
  const [owner, setOwner] = useState(fn ? `${functionCode(me, fn)} lead` : "Content owner")
  const [due, setDue] = useState(isoDay(7))
  const save = useSave({
    done: fn ? `${functionCode(me, fn)} sees this on their first page now` : "Everyone sees this on their first page now",
    onDone,
  })
  return (
    <form
      className="contents"
      onSubmit={(event) => {
        event.preventDefault()
        save.mutate({
          path: "/decisions",
          body: {
            skill_id: finding.skill_id,
            function_id: fn,
            cause: finding.cause,
            leaf: finding.leaf,
            problem: finding.title,
            action,
            owner,
            due_on: due,
          },
        })
      }}
    >
      <DialogHeader>
        <DialogTitle>One action, one owner, one date</DialogTitle>
        <DialogDescription>{finding.title}</DialogDescription>
      </DialogHeader>
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="action">Action</FieldLabel>
          <Textarea id="action" rows={3} required maxLength={300} value={action} onChange={(event) => setAction(event.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field>
            <FieldLabel htmlFor="owner">Owner</FieldLabel>
            <Input id="owner" required maxLength={60} value={owner} onChange={(event) => setOwner(event.target.value)} />
          </Field>
          <Field>
            <FieldLabel htmlFor="due">Until</FieldLabel>
            <Input id="due" type="date" required min={isoDay()} value={due} onChange={(event) => setDue(event.target.value)} />
          </Field>
        </div>
        <FieldDescription>Today's share of “{me.settings.leaves[finding.leaf]}” is saved with it, so you can see later if it moved.</FieldDescription>
      </FieldGroup>
      <DialogFooter>
        <Button size="lg" type="submit" disabled={save.isPending}>
          {save.isPending && <Spinner data-icon="inline-start" />}Assign
        </Button>
      </DialogFooter>
    </form>
  )
}
