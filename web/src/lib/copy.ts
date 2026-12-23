import { toast } from "@/components/ui/toast"

/** Copies text and says so. Browsers keep the clipboard for https and localhost, so plain http uses the older command. */
export async function copyText(text: string, done = "Link copied") {
  try {
    if (navigator.clipboard) await navigator.clipboard.writeText(text)
    else copySelection(text)
    toast.add({ title: done, type: "success" })
  } catch {
    toast.add({ title: "Copy did not work", description: text, type: "warning" })
  }
}

function copySelection(text: string) {
  const before = document.activeElement
  const field = document.createElement("textarea")
  field.value = text
  // An open dialog takes the focus back from anything outside it.
  const place = document.querySelector("[role=dialog]") ?? document.body
  place.append(field)
  field.focus({ preventScroll: true })
  field.select()
  const copied = document.execCommand("copy")
  field.remove()
  if (before instanceof HTMLElement) before.focus({ preventScroll: true })
  if (!copied) throw new Error("The browser did not allow the copy")
}
