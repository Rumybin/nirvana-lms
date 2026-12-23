export const youtubeId = (url: string) => url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/))([\w-]{11})/)?.[1]

/** Slides and videos from other sites open in a frame. They cannot stop for a question. */
export function frameUrl(url: string) {
  const google = url.match(/docs\.google\.com\/presentation\/d\/((?:e\/)?[\w-]+)/)
  if (google) return `https://docs.google.com/presentation/d/${google[1]}/embed`
  const drive = url.match(/drive\.google\.com\/file\/d\/([\w-]+)/)
  if (drive) return `https://drive.google.com/file/d/${drive[1]}/preview`
  const canva = url.match(/^(https:\/\/www\.canva\.com\/design\/[^?]+?\/(?:view|watch))/)
  if (canva) return `${canva[1]}?embed`
  if (url === "" || url.startsWith("/") || youtubeId(url) || /\.(mp4|webm|m4v|mov)(\?|$)/i.test(url)) return null
  return url
}
