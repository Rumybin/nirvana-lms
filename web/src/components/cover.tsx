import { cn } from "cn"
import { useId, type ReactNode } from "react"

import { leafPath } from "@/components/clover"
import type { CoverName } from "@/lib/api"

const petal = { fill: "var(--petal)" }
const paper = { fill: "var(--paper)" }
const deep = { fill: "var(--scene-from)" }

function Clover({ x, y, scale, style = paper, turn = 0 }: { x: number; y: number; scale: number; style?: { fill: string }; turn?: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${turn}) scale(${scale})`} style={style}>
      {[45, 135, 225, 315].map((a) => (
        <path key={a} d={leafPath} transform={`rotate(${a}) translate(0 -1.5)`} />
      ))}
    </g>
  )
}

const drawings: Record<CoverName, ReactNode> = {
  clover: (
    <>
      <path d="M238 190C246 150 232 120 244 82" fill="none" stroke="var(--petal)" strokeWidth="7" strokeLinecap="round" />
      <Clover x={246} y={70} scale={1.75} style={petal} turn={-8} />
      <g transform="translate(34 34) rotate(-4)">
        <rect width="132" height="126" rx="9" style={paper} />
        <path d="M0 9a9 9 0 0 1 9-9h114a9 9 0 0 1 9 9v19H0z" style={petal} />
        {[52, 79, 106].map((y, i) => (
          <g key={y}>
            <Clover x={23} y={y} scale={0.24} style={{ fill: i < 2 ? "var(--brand)" : "var(--silver)" }} />
            <path d={`M43 ${y - 5}h${[66, 74, 50][i]}M43 ${y + 6}h${[42, 52, 34][i]}`} stroke="var(--silver)" strokeWidth="5" strokeLinecap="round" />
          </g>
        ))}
      </g>
    </>
  ),
  route: (
    <>
      <path d="M-10 150C50 150 56 98 106 98s56 48 106 40 46-78 118-82" fill="none" stroke="var(--scene-from)" strokeWidth="30" strokeOpacity=".55" />
      <path
        d="M-10 150C50 150 56 98 106 98s56 48 106 40 46-78 118-82"
        fill="none"
        stroke="var(--paper)"
        strokeOpacity=".75"
        strokeWidth="3"
        strokeDasharray="1 11"
        strokeLinecap="round"
      />
      {[
        [22, 145],
        [62, 116],
        [106, 98],
        [149, 119],
        [191, 139],
        [234, 121],
      ].map(([x, y], i) => (
        <g key={x}>
          <circle cx={x} cy={y} r="10" style={i < 4 ? paper : { fill: "var(--scene-mid)" }} stroke="var(--paper)" strokeWidth="2.5" />
          {i < 4 && <Clover x={x} y={y} scale={0.17} style={{ fill: "var(--brand)" }} />}
        </g>
      ))}
      <path d="M282 18a25 25 0 0 1 25 25c0 18-25 39-25 39s-25-21-25-39a25 25 0 0 1 25-25z" style={petal} />
      <circle cx="282" cy="42" r="9" style={paper} />
      <path d="M38 62 120 26 94 92 78 67Z" style={paper} />
      <path d="M78 67 120 26 69 62Z" style={petal} />
      <path d="M69 62 71 85 78 67Z" fill="var(--silver)" />
    </>
  ),
  talk: (
    <>
      <path
        d="M0 0h320v24c0 10-8 18-17.800 18S284 34 284 24c0 10-8 18-17.800 18S248 34 248 24c0 10-8 18-17.800 18S213 34 213 24c0 10-8 18-17.800 18S177 34 177 24c0 10-8 18-17.800 18S142 34 142 24c0 10-8 18-17.800 18S106 34 106 24c0 10-8 18-17.800 18S71 34 71 24c0 10-8 18-17.800 18S35 34 35 24c0 10-8 18-17.500 18S0 34 0 24z"
        style={petal}
      />
      <path d="M52 70a14 14 0 0 1 14-14h112a14 14 0 0 1 14 14v42a14 14 0 0 1-14 14H98l-26 24v-24h-6a14 14 0 0 1-14-14z" style={paper} />
      <path d="M72 80h96M72 99h62" stroke="var(--silver)" strokeWidth="7" strokeLinecap="round" />
      <path
        d="M160 112a14 14 0 0 1 14-14h82a14 14 0 0 1 14 14v30a14 14 0 0 1-14 14h-4v20l-24-20h-54a14 14 0 0 1-14-14z"
        style={deep}
        stroke="var(--petal)"
        strokeWidth="3"
      />
      <Clover x={190} y={127} scale={0.32} style={petal} />
      <path d="M212 120h40M212 135h26" stroke="var(--paper)" strokeOpacity=".8" strokeWidth="6" strokeLinecap="round" />
    </>
  ),
  numbers: (
    <>
      <path d="M36 158h250" stroke="var(--paper)" strokeOpacity=".4" strokeWidth="3" strokeLinecap="round" />
      {[
        [44, 112],
        [98, 78],
        [152, 26],
        [206, 20],
      ].map(([x, h], i) => (
        <path key={x} d={`M${x} 158v-${h - 7}a7 7 0 0 1 7-7h28a7 7 0 0 1 7 7v${h - 7}z`} style={i === 2 ? petal : paper} />
      ))}
      <circle cx="173" cy="100" r="28" fill="none" stroke="var(--petal)" strokeWidth="6" />
      <path d="M173 128v0M193 120l22 22" stroke="var(--petal)" strokeWidth="9" strokeLinecap="round" />
      <path d="M163 96l10 10 10-10" fill="none" stroke="var(--paper)" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      <Clover x={268} y={52} scale={0.62} style={petal} turn={10} />
    </>
  ),
}

/** Course art drawn in the site colors, so it follows when an admin changes them. */
export function Cover({ name, className }: { name: CoverName; className?: string }) {
  const id = useId()
  return (
    <svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice" aria-hidden className={cn("block w-full", className)}>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--scene-from)" />
          <stop offset=".55" stopColor="var(--scene-mid)" />
          <stop offset="1" stopColor="var(--scene-to)" />
        </linearGradient>
      </defs>
      <rect width="320" height="180" fill={`url(#${id})`} />
      <path
        d="M0 36h320M0 72h320M0 108h320M0 144h320M40 0v180M80 0v180M120 0v180M160 0v180M200 0v180M240 0v180M280 0v180"
        stroke="#fff"
        strokeOpacity=".07"
      />
      {drawings[name] ?? drawings.clover}
    </svg>
  )
}

export const coverNames = Object.keys(drawings) as CoverName[]
