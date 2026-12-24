let timer: ReturnType<typeof setTimeout> | undefined

/**
 * Asks the server to pass the news on to the linked Google Sheet. Nobody waits for it: changes that
 * come close together leave as one, and a page that closes sends what is still waiting.
 */
export function pushSheet() {
  if (timer) return
  const send = () => {
    clearTimeout(timer)
    timer = undefined
    document.removeEventListener("visibilitychange", send)
    void fetch("/api/sheet/push", { method: "POST", keepalive: true }).catch(() => undefined)
  }
  timer = setTimeout(send, 1200)
  document.addEventListener("visibilitychange", send)
}
