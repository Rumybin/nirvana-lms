import { useQuery } from "@tanstack/react-query"
import { Trash2Icon } from "lucide-react"
import { useState, type ReactNode } from "react"

import { useSave } from "@/admin/parts"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { contentQuery } from "@/lib/api"
import { useMe } from "@/lib/me"

/** A copy of a row that can be changed before it is saved. */
export function useDraft<T extends object>(value: T) {
  const [draft, setDraft] = useState(value)
  return {
    draft,
    set: (patch: Partial<T>) => setDraft((old) => ({ ...old, ...patch })),
    changed: JSON.stringify(draft) !== JSON.stringify(value),
  }
}

export function SkillSelect({ id, value, onChange }: { id: string; value: string | null; onChange: (id: string | null) => void }) {
  const me = useMe()
  const { data } = useQuery(contentQuery)
  return (
    <Field>
      <FieldLabel htmlFor={id}>Skill</FieldLabel>
      <NativeSelect id={id} className="w-full" value={value ?? ""} onChange={(event) => onChange(event.target.value || null)}>
        <NativeSelectOption value="">No skill</NativeSelectOption>
        {data?.skills.map((skill) => (
          <NativeSelectOption key={skill.id} value={skill.id}>
            {skill.name}
            {skill.function_id ? ` (${me.functions.find((f) => f.id === skill.function_id)?.code})` : ""}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      {!value && <FieldDescription>Without a skill it does not count on the skill map.</FieldDescription>}
    </Field>
  )
}

export function FunctionSelect({
  id,
  value,
  onChange,
  label = "For",
}: {
  id: string
  value: string | null
  onChange: (id: string | null) => void
  label?: string
}) {
  const { functions, person } = useMe()
  const shown = person.role === "admin" ? functions : functions.filter((f) => f.id === person.function_id)
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <NativeSelect id={id} className="w-full" value={value ?? ""} onChange={(event) => onChange(event.target.value || null)}>
        {person.role === "admin" && <NativeSelectOption value="">Everyone</NativeSelectOption>}
        {shown.map((f) => (
          <NativeSelectOption key={f.id} value={f.id}>
            {f.code}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </Field>
  )
}

/** Asks once, then removes the row. The message that follows has an undo button. */
export function RemoveButton({
  path,
  name,
  children,
  label,
  onDone,
}: {
  path: string
  name: string
  children: ReactNode
  label?: string
  onDone?: () => void
}) {
  const [open, setOpen] = useState(false)
  const remove = useSave({
    done: "Removed",
    onDone: () => {
      setOpen(false)
      onDone?.()
    },
  })
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size={label ? "lg" : "icon-lg"}
        className="text-muted-foreground hover:text-destructive"
        aria-label={label ? undefined : `Remove ${name}`}
        onClick={() => setOpen(true)}
      >
        <Trash2Icon data-icon={label ? "inline-start" : undefined} /> {label}
      </Button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove “{name}”?</AlertDialogTitle>
            <AlertDialogDescription>{children}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction variant="destructive" disabled={remove.isPending} onClick={() => remove.mutate({ path, method: "DELETE" })}>
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
