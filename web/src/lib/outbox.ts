import { api, ApiError, queryClient } from "@/lib/api"

// Card answers wait here until the server has them, so a deck works without signal.
type Review = { id: string; card_id: string; known: boolean; at: string }

const storage = "nirvana.reviews"
let sending = false

function waiting(): Review[] {
  try {
    return JSON.parse(localStorage.getItem(storage) ?? "[]")
  } catch {
    return []
  }
}

// crypto.randomUUID is missing on plain http, for example when a laptop shares the site over Wi-Fi.
function newId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0"))
    .join("")
    .replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-")
}

export function addReview(cardId: string, known: boolean) {
  const review = { id: newId(), card_id: cardId, known, at: new Date().toISOString() }
  localStorage.setItem(storage, JSON.stringify([...waiting(), review]))
}

export async function sendReviews() {
  const batch = waiting().slice(0, 300)
  if (sending || batch.length === 0) return
  sending = true
  try {
    await api("/reviews", "POST", { items: batch })
  } catch (error) {
    // A server that says these reviews are wrong will say so again. Anything else is worth another try.
    if (!(error instanceof ApiError && [400, 404, 413, 422].includes(error.status))) return
  } finally {
    sending = false
  }
  const sent = new Set(batch.map((review) => review.id))
  localStorage.setItem(storage, JSON.stringify(waiting().filter((review) => !sent.has(review.id))))
  await Promise.all([queryClient.invalidateQueries({ queryKey: ["cards"] }), queryClient.invalidateQueries({ queryKey: ["learn"] })])
  if (waiting().length > 0) await sendReviews()
}

export function watchConnection() {
  const send = () => void sendReviews()
  window.addEventListener("online", send)
  document.addEventListener("visibilitychange", send)
  send()
}
