import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core"
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { cn } from "cn"
import { GripVerticalIcon } from "lucide-react"
import { useState, type ReactNode } from "react"

import { useSave } from "@/admin/parts"

/** A list whose rows can be dragged, by hand or with the arrow keys. The order is saved at once. */
export function SortableList<T extends { id: string }>({
  kind,
  items,
  children,
  className,
}: {
  kind: string
  items: T[]
  children: (item: T, handle: ReactNode) => ReactNode
  className?: string
}) {
  const [moved, setMoved] = useState<string[] | null>(null)
  const save = useSave({ quiet: true })
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  )
  const rows = moved ? [...items].sort((a, b) => moved.indexOf(a.id) - moved.indexOf(b.id)) : items
  const ids = rows.map((item) => item.id)
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return
    const next = arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id)))
    setMoved(next)
    save.mutate({ path: `/items/${kind}/order`, body: { ids: next } }, { onSettled: () => setMoved(null) })
  }
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <ol className={cn("flex flex-col gap-2", className)}>
          {rows.map((item) => (
            <Row key={item.id} id={item.id}>
              {(handle) => children(item, handle)}
            </Row>
          ))}
        </ol>
      </SortableContext>
    </DndContext>
  )
}

function Row({ id, children }: { id: string; children: (handle: ReactNode) => ReactNode }) {
  const { setNodeRef, setActivatorNodeRef, attributes, listeners, transform, transition, isDragging } = useSortable({ id })
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn("relative", isDragging && "z-10 opacity-90 shadow-lg")}
    >
      {children(
        <button
          type="button"
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          aria-label="Move this row"
          className="grid h-11 w-9 shrink-0 cursor-grab touch-none place-items-center rounded-lg text-muted-foreground outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring active:cursor-grabbing"
        >
          <GripVerticalIcon className="size-4" />
        </button>
      )}
    </li>
  )
}
