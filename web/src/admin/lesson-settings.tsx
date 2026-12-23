import { useMutation, useQuery } from "@tanstack/react-query"
import { cn } from "cn"
import { CameraIcon, FileTextIcon, FilmIcon, PresentationIcon, UploadIcon } from "lucide-react"
import type { ReactNode, RefObject } from "react"
import { useNavigate } from "react-router"

import { RemoveButton, useDraft } from "@/admin/form"
import { useSave } from "@/admin/parts"
import { Segments } from "@/components/chips"
import { Button, buttonVariants } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { contentQuery, uploadFile, type EditLesson, type LessonKind } from "@/lib/api"
import { frameUrl, youtubeId } from "@/lib/media"
import type { PlayerHandle } from "@/member/player"

function UploadButton({ accept, label, onUrl }: { accept: string; label: string; onUrl: (url: string) => void }) {
  const upload = useMutation({ mutationFn: uploadFile, onSuccess: ({ url }) => onUrl(url) })
  return (
    <div className="flex flex-col gap-1">
      <label className={cn(buttonVariants({ variant: "outline" }), "cursor-pointer has-focus-visible:ring-3 has-focus-visible:ring-ring")}>
        {upload.isPending ? <Spinner data-icon="inline-start" /> : <UploadIcon data-icon="inline-start" />} {label}
        <input
          type="file"
          accept={accept}
          className="sr-only"
          disabled={upload.isPending}
          onChange={(event) => {
            const file = event.target.files?.[0]
            if (file) upload.mutate(file)
            event.target.value = ""
          }}
        />
      </label>
      {upload.error && <FieldError>{upload.error.message}</FieldError>}
    </div>
  )
}

const kinds: { value: LessonKind; label: string; icon: ReactNode }[] = [
  { value: "video", label: "Video", icon: <FilmIcon /> },
  { value: "slides", label: "Slides", icon: <PresentationIcon /> },
  { value: "reading", label: "Text", icon: <FileTextIcon /> },
]

export function LessonSettings({ lesson, player }: { lesson: EditLesson; player: RefObject<PlayerHandle | null> }) {
  const navigate = useNavigate()
  const { data: content } = useQuery(contentQuery)
  const { draft, set, changed } = useDraft({
    title: lesson.title,
    summary: lesson.summary,
    topic_id: lesson.topic_id,
    kind: lesson.kind,
    media_url: lesson.media_url,
    poster_url: lesson.poster_url,
    captions_url: lesson.captions_url,
    body: lesson.body,
    seconds: lesson.seconds,
  })
  const save = useSave()
  const snap = useMutation({
    mutationFn: async () => {
      const picture = await player.current?.picture()
      if (!picture) throw new Error("Play the video to the picture you want first.")
      return uploadFile(new File([picture], "cover.jpg", { type: "image/jpeg" }))
    },
    onSuccess: ({ url }) => set({ poster_url: url }),
  })
  const isFile = Boolean(draft.media_url) && !frameUrl(draft.media_url) && !youtubeId(draft.media_url)
  const topics =
    content?.courses.flatMap((course) => course.topics.map((topic) => ({ id: topic.id, label: `${course.title}: ${topic.title}` }))) ?? []

  function setMedia(url: string) {
    const video = youtubeId(url)
    // YouTube has a picture for every video, so nobody has to upload a cover.
    if (video && !draft.poster_url) set({ media_url: url, poster_url: `https://i.ytimg.com/vi/${video}/hqdefault.jpg` })
    else set({ media_url: url })
  }

  return (
    <form
      className="rounded-3xl bg-card p-5 shadow-sm ring-1 ring-foreground/6 md:p-6"
      onSubmit={(event) => {
        event.preventDefault()
        save.mutate({ path: `/items/lessons/${lesson.id}`, method: "PATCH", body: draft })
      }}
    >
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="lesson-title">Title</FieldLabel>
          <Input id="lesson-title" required maxLength={100} value={draft.title} onChange={(event) => set({ title: event.target.value })} />
        </Field>
        <Field>
          <FieldLabel htmlFor="lesson-summary">One sentence about it</FieldLabel>
          <Textarea id="lesson-summary" rows={2} maxLength={300} value={draft.summary} onChange={(event) => set({ summary: event.target.value })} />
        </Field>
        <Segments label="Kind of lesson" value={draft.kind} onChange={(kind) => set({ kind: kind as LessonKind })} options={kinds} />
        {draft.kind !== "reading" && (
          <Field>
            <FieldLabel htmlFor="lesson-media">{draft.kind === "video" ? "Video link" : "Link to the slides"}</FieldLabel>
            <div className="flex items-start gap-2">
              <Input id="lesson-media" placeholder="https://" value={draft.media_url} onChange={(event) => setMedia(event.target.value.trim())} />
              {draft.kind === "video" && <UploadButton accept="video/mp4,video/webm" label="Upload" onUrl={setMedia} />}
            </div>
            <FieldDescription>
              {draft.kind === "video"
                ? "YouTube and mp4 stop for questions. Other sites ask them at the end. Uploads go up to 4 MB."
                : "Google Slides, Canva or Drive, open to anyone with the link."}
            </FieldDescription>
          </Field>
        )}
        {draft.kind === "video" && draft.media_url && !frameUrl(draft.media_url) && (
          <div className="grid gap-5 sm:grid-cols-2">
            <Field>
              <FieldLabel>Cover picture</FieldLabel>
              {draft.poster_url && <img src={draft.poster_url} alt="" className="aspect-video w-full rounded-lg object-cover" />}
              <div className="flex flex-wrap gap-2">
                <UploadButton accept="image/png,image/jpeg,image/webp" label="Upload" onUrl={(poster_url) => set({ poster_url })} />
                {draft.media_url.startsWith("/") && (
                  <Button type="button" variant="outline" disabled={snap.isPending} onClick={() => snap.mutate()}>
                    <CameraIcon data-icon="inline-start" /> Use this frame
                  </Button>
                )}
              </div>
              {snap.error && <FieldError>{snap.error.message}</FieldError>}
            </Field>
            {isFile && (
              <Field>
                <FieldLabel>Captions</FieldLabel>
                <FieldDescription>{draft.captions_url ? "On" : "A .vtt file"}</FieldDescription>
                <div className="flex flex-wrap gap-2">
                  <UploadButton
                    accept=".vtt,text/vtt"
                    label={draft.captions_url ? "Replace" : "Upload"}
                    onUrl={(captions_url) => set({ captions_url })}
                  />
                  {draft.captions_url && (
                    <Button type="button" variant="ghost" onClick={() => set({ captions_url: "" })}>
                      Remove
                    </Button>
                  )}
                </div>
              </Field>
            )}
          </div>
        )}
        <Field>
          <FieldLabel htmlFor="lesson-body">{draft.kind === "reading" ? "Text" : "Notes under the lesson"}</FieldLabel>
          <Textarea
            id="lesson-body"
            rows={draft.kind === "reading" ? 14 : 5}
            maxLength={12000}
            className="max-h-[32rem]"
            value={draft.body}
            onChange={(event) => set({ body: event.target.value })}
          />
          <FieldDescription>## heading, - list, **bold**</FieldDescription>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="lesson-topic">Topic</FieldLabel>
            <NativeSelect id="lesson-topic" className="w-full" value={draft.topic_id} onChange={(event) => set({ topic_id: event.target.value })}>
              {topics.map((topic) => (
                <NativeSelectOption key={topic.id} value={topic.id}>
                  {topic.label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
          {draft.kind !== "video" && (
            <Field>
              <FieldLabel htmlFor="lesson-minutes">Minutes it takes</FieldLabel>
              <Input
                id="lesson-minutes"
                type="number"
                min={0}
                max={240}
                step={0.5}
                value={draft.seconds === null ? "" : draft.seconds / 60}
                onChange={(event) => set({ seconds: event.target.value ? Number(event.target.value) * 60 : null })}
              />
            </Field>
          )}
        </div>
        <div className="flex items-center justify-between gap-2">
          <Button size="xl" type="submit" disabled={save.isPending || !changed || !draft.title.trim()}>
            {save.isPending && <Spinner data-icon="inline-start" />}Save
          </Button>
          <RemoveButton
            path={`/items/lessons/${lesson.id}`}
            name={lesson.title}
            label="Remove this lesson"
            onDone={() => void navigate(`/admin/courses/${lesson.course.id}`)}
          >
            Its questions, cards and tasks go with it. You can undo this.
          </RemoveButton>
        </div>
      </FieldGroup>
    </form>
  )
}
