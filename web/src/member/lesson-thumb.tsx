import { cn } from "cn"
import { CheckIcon, FileTextIcon, PlayIcon, PresentationIcon } from "lucide-react"

import type { LessonKind } from "@/lib/api"
import { clock } from "@/lib/format"

const icons = { video: PlayIcon, slides: PresentationIcon, reading: FileTextIcon }

export function LessonThumb({
  lesson,
  className,
}: {
  lesson: { kind: LessonKind; poster_url: string; seconds: number | null; finished_at?: string | null }
  className?: string
}) {
  const Icon = icons[lesson.kind]
  return (
    <span className={cn("relative block aspect-video overflow-hidden scene", className)}>
      {lesson.poster_url ? (
        <img src={lesson.poster_url} alt="" loading="lazy" className="size-full object-cover" />
      ) : (
        <span className="grid size-full place-items-center">
          <Icon className="size-10 text-petal" />
        </span>
      )}
      {lesson.kind === "video" && lesson.poster_url && (
        <span className="absolute inset-0 grid place-items-center">
          <span className="grid size-16 place-items-center rounded-full bg-paper text-primary shadow-lg">
            <PlayIcon className="size-7 translate-x-0.5 fill-current" />
          </span>
        </span>
      )}
      {lesson.finished_at ? (
        <span className="absolute right-2 bottom-2 flex items-center gap-1 rounded-md bg-good px-1.5 py-0.5 text-xs font-bold text-white">
          <CheckIcon className="size-3.5" /> Done
        </span>
      ) : (
        lesson.seconds && (
          <span className="absolute right-2 bottom-2 rounded-md bg-black/75 px-1.5 py-0.5 text-xs font-bold text-white tabular-nums">
            {clock(Math.round(lesson.seconds))}
          </span>
        )
      )}
    </span>
  )
}
