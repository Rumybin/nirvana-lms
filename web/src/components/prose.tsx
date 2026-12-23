import type { ReactNode } from "react"

function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\(https:\/\/[^)\s]+\))/g).map((part, i) => {
    if (part.startsWith("**")) return <strong key={i}>{part.slice(2, -2)}</strong>
    const link = part.match(/^\[([^\]]+)\]\((https:\/\/[^)\s]+)\)$/)
    if (!link) return part
    return (
      <a key={i} href={link[2]} target="_blank" rel="noreferrer" className="font-bold text-primary underline underline-offset-4">
        {link[1]}
      </a>
    )
  })
}

const kinds = { heading: /^#+\s+/, bullet: /^[-*]\s+/, number: /^\d+[.)]\s+/ }

function read(text: string) {
  const blocks: { kind: keyof typeof kinds | "text"; lines: string[] }[] = []
  let gap = true
  for (const line of text.split("\n")) {
    if (!line.trim()) {
      gap = true
      continue
    }
    const kind = (Object.keys(kinds) as (keyof typeof kinds)[]).find((name) => kinds[name].test(line)) ?? "text"
    const words = kind === "text" ? line : line.replace(kinds[kind], "")
    const last = blocks.at(-1)
    if (last && last.kind === kind && kind !== "heading" && !gap) last.lines.push(words)
    else blocks.push({ kind, lines: [words] })
    gap = false
  }
  return blocks
}

/** Shows the small text format admins write in: headings, lists, bold and links. */
export function Prose({ text }: { text: string }) {
  return (
    <div className="flex max-w-prose flex-col gap-4 text-lg leading-relaxed">
      {read(text).map(({ kind, lines }, i) => {
        const rows = lines.map((line, n) => <li key={n}>{inline(line)}</li>)
        if (kind === "heading") {
          return (
            <h2 key={i} className="mt-3 text-xl">
              {inline(lines[0])}
            </h2>
          )
        }
        if (kind === "bullet") {
          return (
            <ul key={i} className="flex list-disc flex-col gap-1.5 pl-6 marker:text-primary">
              {rows}
            </ul>
          )
        }
        if (kind === "number") {
          return (
            <ol key={i} className="flex list-decimal flex-col gap-1.5 pl-6 marker:font-bold marker:text-primary">
              {rows}
            </ol>
          )
        }
        return <p key={i}>{inline(lines.join(" "))}</p>
      })}
    </div>
  )
}
