import { cn } from "cn"
import type { ComponentProps, ReactNode } from "react"

import { leafPath } from "@/components/clover"
import type { Cause, Leaf } from "@/lib/api"

// Every drawing uses the site colors, so it follows when an admin changes them.
export const paper = "var(--paper)"
export const petal = "var(--petal)"
export const silver = "var(--silver)"
export const deep = "var(--scene-from)"
export const brand = "var(--brand)"
export const good = "var(--good)"
const mid = "var(--scene-mid)"

export const badge =
  "M8.48 3.5A3.8 3.8 0 0 1 15.52 3.5A3.8 3.8 0 0 1 20.5 8.48A3.8 3.8 0 0 1 20.5 15.52A3.8 3.8 0 0 1 15.52 20.5A3.8 3.8 0 0 1 8.48 20.5A3.8 3.8 0 0 1 3.5 15.52A3.8 3.8 0 0 1 3.5 8.48A3.8 3.8 0 0 1 8.48 3.5Z"
export const tick = "M10.95 16.3L6.9 12.3L8.45 10.7L10.85 13.05L15.55 7.9L17.2 9.4Z"
const foot =
  "M6.3 2.6c2 0 3.3 1.9 3.3 4.3 0 1.7-.5 3-.8 4.3H4.2C3.7 9.8 3 8.5 3 6.7 3 4.3 4.3 2.6 6.3 2.6ZM4.4 13h4.2c.1.5.1 1 .1 1.5 0 1.5-.8 2.5-2.1 2.5s-2.2-1-2.2-2.5V13Z"

const stepShapes: Record<Leaf, ReactNode> = {
  understand: (
    <path d="M12 1.8a7.4 7.4 0 0 0-4.5 13.3c.7.6 1.1 1.3 1.1 2.1v.3h6.8v-.3c0-.8.4-1.5 1.1-2.1A7.4 7.4 0 0 0 12 1.8ZM8.9 18.9h6.2a.95.95 0 0 1 0 1.9H8.9a.95.95 0 0 1 0-1.9ZM10.3 21.6h3.4c-.2.7-.8 1.2-1.7 1.2s-1.5-.5-1.7-1.2Z" />
  ),
  remember: (
    <>
      <rect x="3" y="5" width="11.5" height="15.5" rx="2.5" transform="rotate(-13 8.7 12.7)" opacity=".5" />
      <rect x="9" y="3.6" width="11.5" height="15.5" rx="2.5" transform="rotate(9 14.7 11.3)" />
    </>
  ),
  apply: (
    <>
      <path d={foot} transform="rotate(-6 6 9)" />
      <path d={foot} transform="translate(24 5.2) scale(-1 1) rotate(-6 6 9)" />
    </>
  ),
  proven: <path fillRule="evenodd" d={badge + tick} />,
}

/** The four steps of a skill. The same four pictures are used on every page. */
export function StepIcon({ leaf, className, ...props }: ComponentProps<"svg"> & { leaf: Leaf }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden className={cn("size-6 shrink-0", className)} {...props}>
      {stepShapes[leaf]}
    </svg>
  )
}

export function Clover({ x, y, scale, fill, turn = 0 }: { x: number; y: number; scale: number; fill: string; turn?: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${turn}) scale(${scale})`} fill={fill}>
      {[45, 135, 225, 315].map((angle) => (
        <path key={angle} d={leafPath} transform={`rotate(${angle}) translate(0 -1.5)`} />
      ))}
    </g>
  )
}

const light = "#efc1a4"
const brown = "#c78d68"

type PersonProps = { x: number; y: number; scale?: number; shirt: string; skin?: string; veil?: string }

/** A person without a face, with a veil or short hair. */
export function Person({ x, y, scale = 1, shirt, skin = light, veil }: PersonProps) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <path d="M-25 62c0-21 9-33 25-33s25 12 25 33Z" fill={shirt} />
      {veil ? (
        <>
          <path d="M-15 4c0-11 6-18 15-18S15-7 15 4c0 9 3 17 6 25-6 6-13 9-21 9s-15-3-21-9c3-8 6-16 6-25Z" fill={veil} />
          <ellipse cx="0" cy="5" rx="9.5" ry="11" fill={skin} />
        </>
      ) : (
        <>
          <path d="M-6 14h12v14a6 6 0 0 1-12 0Z" fill={skin} />
          <circle cy="5" r="13" fill={skin} />
          <path d="M-14 5c-2-13 5-20 14-20S16-8 14 5c-2-5-5-8-9-9-5 2-12 2-15 1-2 2-3 5-4 8Z" fill={deep} />
        </>
      )}
    </g>
  )
}

export function Bubble({ x, y, w, h, fill }: { x: number; y: number; w: number; h: number; fill: string }) {
  return (
    <>
      <rect x={x} y={y} width={w} height={h} rx="11" fill={fill} />
      <path d={`M${x + 16} ${y + h - 2}l-3 15 17-15Z`} fill={fill} />
    </>
  )
}

const scenes = {
  watch: (
    <>
      <rect x="26" y="30" width="154" height="104" rx="13" fill={deep} stroke={petal} strokeWidth="4" />
      <circle cx="103" cy="74" r="22" fill={paper} />
      <path d="M97 63.5v21l17-10.5Z" fill={brand} stroke={brand} strokeWidth="3" strokeLinejoin="round" />
      <path d="M44 118h118" stroke={paper} strokeOpacity=".3" strokeWidth="5" strokeLinecap="round" />
      <path d="M44 118h62" stroke={petal} strokeWidth="5" strokeLinecap="round" />
      <circle cx="74" cy="118" r="6" fill={paper} />
      <circle cx="106" cy="118" r="6" fill={paper} />
      <Bubble x={128} y={82} w={92} h={66} fill={paper} />
      {[99, 116, 133].map((y, i) => (
        <g key={y}>
          <circle cx="145" cy={y} r="5.5" fill={i === 1 ? good : silver} />
          <path d={`M157 ${y}h${[48, 38, 44][i]}`} stroke={i === 1 ? good : silver} strokeWidth="6" strokeLinecap="round" />
        </g>
      ))}
    </>
  ),
  cards: (
    <g transform="translate(120 92)">
      <rect x="-47" y="-64" width="94" height="126" rx="15" fill={petal} transform="rotate(17) translate(10 2)" />
      <rect x="-47" y="-64" width="94" height="126" rx="15" fill={silver} transform="rotate(5) translate(2 0)" />
      <g transform="rotate(-8) translate(-6 1)">
        <rect x="-47" y="-64" width="94" height="126" rx="15" fill={paper} />
        <Clover x={0} y={-6} scale={0.86} fill={brand} />
        <path d="M-24 44h48" stroke={silver} strokeWidth="7" strokeLinecap="round" />
      </g>
    </g>
  ),
  field: (
    <>
      <path d="M96 52v64M210 52v64" stroke={silver} strokeWidth="6" />
      <Person x={153} y={76} scale={0.92} shirt={petal} veil={silver} />
      <rect x="86" y="112" width="134" height="50" rx="7" fill={paper} />
      <rect x="82" y="106" width="142" height="11" rx="5.5" fill={petal} />
      <Clover x={153} y={139} scale={0.42} fill={brand} />
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <path key={i} d={`M${84 + i * 23} 34h23v18a11.5 11.5 0 0 1-23 0Z`} fill={i % 2 ? paper : petal} />
      ))}
      <rect x="82" y="26" width="142" height="12" rx="6" fill={silver} />
      <Person x={44} y={92} scale={1.14} shirt={paper} skin={brown} />
      <Bubble x={16} y={26} w={56} h={34} fill={paper} />
      {[32, 44, 56].map((x) => (
        <circle key={x} cx={x} cy="43" r="4.5" fill={petal} />
      ))}
    </>
  ),
  proof: (
    <>
      <g transform="translate(106 92) rotate(-7)">
        <rect x="-58" y="-66" width="116" height="132" rx="11" fill={paper} />
        <rect x="-47" y="-55" width="94" height="84" rx="6" fill={mid} />
        <svg x="-47" y="-55" width="94" height="84" viewBox="0 0 94 84">
          <Person x={33} y={44} scale={0.8} shirt={petal} veil={deep} />
          <Person x={65} y={46} scale={0.8} shirt={silver} skin={brown} />
        </svg>
        <path d="M-40 46h52" stroke={silver} strokeWidth="7" strokeLinecap="round" />
      </g>
      <g transform="translate(164 122) scale(2.9) translate(-12 -12)">
        <path d={badge} fill={good} stroke={paper} strokeWidth="1.6" />
        <path d={tick} fill={paper} />
      </g>
    </>
  ),
  rest: (
    <>
      <circle cx="120" cy="78" r="62" fill={petal} opacity=".22" />
      <path d="M120 132c-3-16 4-24 0-36" fill="none" stroke={petal} strokeWidth="6" strokeLinecap="round" />
      <Clover x={120} y={62} scale={1.12} fill={petal} />
      <path d="M92 134h56l-7 34a7 7 0 0 1-7 6h-28a7 7 0 0 1-7-6Z" fill={silver} />
      <rect x="86" y="126" width="68" height="13" rx="6.5" fill={silver} />
      <rect x="86" y="126" width="68" height="13" rx="6.5" fill={paper} opacity=".6" />
    </>
  ),
  sheet: (
    <>
      <g transform="translate(20 34)">
        <rect width="132" height="104" rx="10" fill={paper} />
        <path d="M0 10a10 10 0 0 1 10-10h112a10 10 0 0 1 10 10v14H0Z" fill={brand} />
        <path d="M0 44h132M0 64h132M0 84h132M44 24v80M74 24v80M104 24v80" stroke={silver} strokeWidth="2" />
        <path d="M46 46h26v16H46zM76 46h26v16H76zM46 66h26v16H46z" fill={petal} />
        <path d="M106 46h24v16h-24zM76 66h26v16H76zM46 86h26v16H46z" fill={petal} opacity=".45" />
        <path d="M9 34h24M9 54h26M9 74h20M9 94h24" stroke={silver} strokeWidth="5" strokeLinecap="round" />
      </g>
      <path
        d="M152 58c18-24 26-26 36-14M152 124c12 26 22 28 36 24"
        fill="none"
        stroke={petal}
        strokeWidth="4"
        strokeLinecap="round"
        strokeDasharray="1 9"
      />
      <g transform="translate(172 52)">
        <rect width="52" height="92" rx="11" fill={deep} stroke={petal} strokeWidth="3" />
        <rect x="6" y="9" width="40" height="74" rx="5" fill={paper} />
        <Clover x={26} y={36} scale={0.4} fill={brand} />
        <path d="M14 62h24M14 71h15" stroke={silver} strokeWidth="5" strokeLinecap="round" />
      </g>
    </>
  ),
  team: (
    <>
      <Clover x={120} y={38} scale={0.62} fill={petal} />
      <Person x={62} y={100} scale={1.08} shirt={petal} skin={brown} />
      <Person x={178} y={100} scale={1.08} shirt={petal} />
      <Person x={120} y={90} scale={1.35} shirt={paper} veil={silver} />
    </>
  ),
  flow: (
    <>
      {[104, 92, 38, 32, 26].map((h, i) => (
        <rect key={i} x={24 + i * 40} y={152 - h} width="28" height={h} rx="7" fill={i === 2 ? petal : silver} opacity={i > 2 ? 0.6 : 1} />
      ))}
      <path d="M18 158h196" stroke={silver} strokeWidth="5" strokeLinecap="round" />
      <circle cx="132" cy="92" r="31" fill={paper} fillOpacity=".16" stroke={petal} strokeWidth="7" />
      <path d="M155 70l24-24" stroke={petal} strokeWidth="11" strokeLinecap="round" />
      <path d="M121 86l11 12 11-12" fill="none" stroke={petal} strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
} satisfies Record<string, ReactNode>

export type SceneName = keyof typeof scenes

export function Scene({ name, className, ...props }: ComponentProps<"svg"> & { name: SceneName }) {
  return (
    <svg viewBox="0 0 240 180" aria-hidden className={cn("block w-full", className)} {...props}>
      <path d="M30 96C22 46 66 14 120 14s100 26 98 80-44 74-100 74S38 146 30 96Z" fill="currentColor" opacity=".07" />
      <g className="drop-shadow-[0_1px_2px_rgb(40_0_10/0.22)]">{scenes[name]}</g>
    </svg>
  )
}

/** The picture for the place where people stop. */
export const causeScene: Record<Cause, SceneName> = {
  empty: "rest",
  start: "watch",
  lesson: "watch",
  context: "team",
  fades: "cards",
  notask: "field",
  practice: "field",
  check: "proof",
  process: "flow",
  track: "rest",
  ready: "rest",
}

const glyph = (shape: ReactNode) =>
  function Glyph({ className }: { className?: string }) {
    return (
      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden className={cn("size-6 shrink-0", className)}>
        {shape}
      </svg>
    )
  }

const rays = [0, 45, 90, 135, 180, 225, 270, 315]

// Filled pictures are places. Line icons, from lucide, are actions.
export const TodayIcon = glyph(
  <>
    <circle cx="12" cy="12" r="5.2" />
    {rays.map((turn) => (
      <rect key={turn} x="10.9" y="1.2" width="2.2" height="4" rx="1.1" transform={`rotate(${turn} 12 12)`} />
    ))}
  </>
)
export const CoursesIcon = glyph(
  <>
    <path d="M11 6.3C8.9 4.7 6.3 4 3.2 4 2.5 4 2 4.5 2 5.2v11.9c0 .7.5 1.2 1.2 1.2 3 0 5.6.7 7.8 2.2Z" />
    <path d="M13 6.3C15.1 4.7 17.7 4 20.8 4c.7 0 1.2.5 1.2 1.2v11.9c0 .7-.5 1.2-1.2 1.2-3 0-5.6.7-7.8 2.2Z" />
  </>
)
export const CardsIcon = glyph(stepShapes.remember)
export const SkillsIcon = glyph(<Clover x={12} y={12} scale={0.29} fill="currentColor" />)
export const HomeIcon = glyph(
  <path d="M12.7 2.9a1.1 1.1 0 0 0-1.4 0L2.7 10c-.7.6-.3 1.8.7 1.8H5v7.2a2 2 0 0 0 2 2h3v-4.5a2 2 0 0 1 4 0V21h3a2 2 0 0 0 2-2v-7.2h1.6c1 0 1.4-1.2.7-1.8Z" />
)
export const InboxIcon = glyph(
  <path
    fillRule="evenodd"
    d="M6.5 3h11a2 2 0 0 1 1.9 1.3L22 12.4V18a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3v-5.6l2.6-8.1A2 2 0 0 1 6.5 3Zm.7 2.6L5.1 12h3.1c.6 0 1.1.4 1.3 1a2.7 2.7 0 0 0 5 0c.2-.6.7-1 1.3-1h3.1l-2.1-6.4Z"
  />
)
export const PeopleIcon = glyph(
  <>
    <circle cx="9" cy="7.7" r="4" />
    <path d="M2 19.2C2 15.8 5 13.4 9 13.4s7 2.4 7 5.8c0 .8-.6 1.3-1.3 1.3H3.3c-.7 0-1.3-.5-1.3-1.3Z" />
    <path d="M15.3 4.2a3.7 3.7 0 0 1 0 7 6.3 6.3 0 0 0 0-7ZM18 19.2c0-2.5-1-4.5-2.7-5.9 3.9-.2 6.7 2 6.7 5.3 0 .8-.5 1.3-1.2 1.3H18Z" opacity=".6" />
  </>
)
export const CalendarIcon = glyph(
  <path
    fillRule="evenodd"
    d="M7.5 1.8c.7 0 1.2.5 1.2 1.2v.8h6.6V3a1.2 1.2 0 0 1 2.4 0v.8H19a3 3 0 0 1 3 3V9H2V6.8a3 3 0 0 1 3-3h1.3V3c0-.7.5-1.2 1.2-1.2ZM2 11h20v8a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3Zm11 3.2v3.6h3.6v-3.6Z"
  />
)
export const SheetIcon = glyph(
  <>
    <path d="M5 2.5h14a3 3 0 0 1 3 3V8H2V5.5a3 3 0 0 1 3-3Z" />
    <path d="M2 9.8h5.8v4.8H2ZM9.6 9.8H22v4.8H9.6ZM2 16.4h5.8v5.1H5a3 3 0 0 1-3-3ZM9.6 16.4H22v2.1a3 3 0 0 1-3 3H9.6Z" opacity=".65" />
  </>
)
export const SettingsIcon = glyph(
  <>
    {[
      [5.5, 8.5],
      [12, 15.5],
      [18.5, 7.5],
    ].map(([y, x]) => (
      <g key={y}>
        <rect x="2" y={y - 1} width="20" height="2" rx="1" opacity=".5" />
        <circle cx={x} cy={y} r="3.2" />
      </g>
    ))}
  </>
)
export const AskIcon = glyph(
  <path
    fillRule="evenodd"
    d="M6 3h12a4 4 0 0 1 4 4v7a4 4 0 0 1-4 4h-5.5l-4.8 3.7c-.7.5-1.7 0-1.7-.8V18a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4Zm1.3 6.1a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 0 0 0-2.8Zm4.7 0a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 0 0 0-2.8Zm4.7 0a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 0 0 0-2.8Z"
  />
)
export const MoreIcon = glyph([5, 12, 19].map((x) => <circle key={x} cx={x} cy="12" r="2.4" />))
