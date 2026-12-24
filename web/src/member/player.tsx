import { cn } from "cn"
import { CaptionsIcon, CaptionsOffIcon, MaximizeIcon, PauseIcon, PlayIcon, RotateCcwIcon } from "lucide-react"
import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from "react"

import { clock } from "@/lib/format"
import { youtubeId } from "@/lib/media"

export type PlayerHandle = {
  play: () => void
  pause: () => void
  seek: (seconds: number) => void
  /** The picture on screen, or null when the browser may not read it. */
  picture: () => Promise<Blob | null>
}

type PlayerProps = {
  ref: Ref<PlayerHandle>
  src: string
  poster: string
  captions: string
  startAt: number
  stops: { at: number; done: boolean }[]
  onTime: (seconds: number) => void
  onEnd: () => void
  onLength?: (seconds: number) => void
  cover?: ReactNode
}

function leaveFullscreen() {
  if (document.fullscreenElement) void document.exitFullscreen()
}

function setCaptions(video: HTMLVideoElement | null, on: boolean) {
  const track = video?.textTracks[0]
  if (track) track.mode = on ? "showing" : "hidden"
}

function FilePlayer({ ref, src, poster, captions, startAt, stops, onTime, onEnd, onLength, cover }: PlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const frame = useRef<HTMLDivElement>(null)
  const [playing, setPlaying] = useState(false)
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [rate, setRate] = useState(1)
  const [showCaptions, setShowCaptions] = useState(Boolean(captions))
  const [failed, setFailed] = useState(false)

  useImperativeHandle(ref, () => ({
    play: () => void videoRef.current?.play().catch(() => setPlaying(false)),
    pause: () => {
      videoRef.current?.pause()
      leaveFullscreen()
    },
    seek: (seconds) => {
      if (videoRef.current) videoRef.current.currentTime = seconds
    },
    picture: async () => {
      const from = videoRef.current
      if (!from?.videoWidth) return null
      const canvas = document.createElement("canvas")
      canvas.width = Math.min(from.videoWidth, 1280)
      canvas.height = Math.round((canvas.width / from.videoWidth) * from.videoHeight)
      canvas.getContext("2d")!.drawImage(from, 0, 0, canvas.width, canvas.height)
      return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82))
    },
  }))

  // React creates the element before it listens to it. A cached video would be ready too early,
  // and its length and the place to resume would be lost. So the address is set after that.
  useLayoutEffect(() => {
    if (videoRef.current) videoRef.current.src = src
  }, [src])

  useEffect(() => {
    setCaptions(videoRef.current, showCaptions)
  }, [showCaptions, duration])

  // Time updates arrive four times a second. Reading every frame stops on the right picture.
  useEffect(() => {
    if (!playing) return
    let id = 0
    const tick = () => {
      if (videoRef.current) {
        setTime(videoRef.current.currentTime)
        onTime(videoRef.current.currentTime)
      }
      id = requestAnimationFrame(tick)
    }
    id = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(id)
  }, [playing, onTime])

  const toggle = () => (videoRef.current?.paused ? void videoRef.current.play() : videoRef.current?.pause())
  const button = "grid size-11 shrink-0 place-items-center rounded-lg outline-none hover:bg-white/15 focus-visible:ring-3 focus-visible:ring-white/70"

  return (
    <div ref={frame} className="relative flex flex-col justify-center overflow-hidden bg-black md:rounded-2xl">
      <div className="relative">
        <video
          ref={videoRef}
          poster={poster || undefined}
          playsInline
          preload="metadata"
          className="aspect-video w-full"
          onClick={toggle}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onError={() => setFailed(true)}
          onLoadedMetadata={(event) => {
            setDuration(event.currentTarget.duration)
            onLength?.(event.currentTarget.duration)
            if (startAt > 1 && startAt < event.currentTarget.duration - 2) {
              event.currentTarget.currentTime = startAt
              setTime(startAt)
            }
          }}
          onSeeked={(event) => {
            setTime(event.currentTarget.currentTime)
            onTime(event.currentTarget.currentTime)
          }}
          onEnded={() => {
            setPlaying(false)
            onTime(Infinity)
            onEnd()
          }}
        >
          {captions && <track kind="captions" src={captions} srcLang="en" label="English" default />}
        </video>
        {!playing && !cover && !failed && (
          <button
            type="button"
            onClick={toggle}
            aria-label="Play the video"
            className="absolute top-1/2 left-1/2 grid size-18 -translate-1/2 place-items-center rounded-full bg-paper text-primary shadow-xl transition-transform duration-200 ease-out outline-none hover:scale-105 focus-visible:ring-4 focus-visible:ring-white/70 active:scale-95"
          >
            <PlayIcon className="size-8 translate-x-0.5 fill-current" />
          </button>
        )}
        {failed && (
          <p className="absolute inset-0 grid place-items-center bg-black/80 p-6 text-center text-white">
            This video did not load. Check your signal, then reload the page.
          </p>
        )}
        {cover}
      </div>
      <div className="flex items-center gap-1 bg-scene-from px-1.5 text-paper md:px-3">
        <button
          type="button"
          onClick={toggle}
          disabled={Boolean(cover)}
          aria-label={playing ? "Pause" : "Play"}
          className={cn(button, "disabled:opacity-40")}
        >
          {playing ? <PauseIcon className="size-5 fill-current" /> : <PlayIcon className="size-5 fill-current" />}
        </button>
        <div className="relative flex h-11 flex-1 items-center">
          <span className="pointer-events-none absolute inset-x-0 h-1.5 rounded-full bg-white/25" />
          <span
            className="pointer-events-none absolute h-1.5 rounded-full bg-petal"
            style={{ width: `${duration ? (time / duration) * 100 : 0}%` }}
          />
          {duration > 0 &&
            stops.map((stop, i) => (
              <span
                key={i}
                className={cn(
                  "pointer-events-none absolute size-3 -translate-x-1/2 rounded-full border-2 border-paper",
                  stop.done ? "bg-paper" : "bg-scene-mid"
                )}
                style={{ left: `${(stop.at / duration) * 100}%` }}
              />
            ))}
          <input
            type="range"
            min={0}
            max={duration || 1}
            step={0.1}
            value={time}
            aria-label="Position in the video"
            aria-valuetext={clock(time)}
            onChange={(event) => {
              const wall = stops.find((stop) => !stop.done)?.at ?? Infinity
              const wanted = Math.min(Number(event.target.value), wall)
              setTime(wanted)
              if (videoRef.current) videoRef.current.currentTime = wanted
            }}
            className="absolute inset-0 h-full w-full cursor-pointer appearance-none bg-transparent outline-none [&::-moz-range-thumb]:size-4 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-paper [&::-webkit-slider-thumb]:size-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-paper focus-visible:[&::-webkit-slider-thumb]:ring-4 focus-visible:[&::-webkit-slider-thumb]:ring-white/50"
          />
        </div>
        <span className="px-1.5 text-xs tabular-nums">
          {clock(time)} / {clock(Math.round(duration))}
        </span>
        <button
          type="button"
          className={cn(button, "text-sm font-bold max-sm:hidden")}
          aria-label={`Speed ${rate} times`}
          onClick={() => {
            const next = rate === 1 ? 1.25 : rate === 1.25 ? 1.5 : 1
            setRate(next)
            if (videoRef.current) videoRef.current.playbackRate = next
          }}
        >
          {rate}x
        </button>
        {captions && (
          <button
            type="button"
            className={button}
            aria-label={showCaptions ? "Hide captions" : "Show captions"}
            onClick={() => setShowCaptions(!showCaptions)}
          >
            {showCaptions ? <CaptionsIcon className="size-5" /> : <CaptionsOffIcon className="size-5" />}
          </button>
        )}
        <button
          type="button"
          className={button}
          aria-label="Full screen"
          onClick={() => {
            const phone = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null
            if (document.fullscreenElement) leaveFullscreen()
            else if (frame.current?.requestFullscreen) void frame.current.requestFullscreen()
            else phone?.webkitEnterFullscreen?.()
          }}
        >
          <MaximizeIcon className="size-5" />
        </button>
      </div>
    </div>
  )
}

type YouTubePlayer = {
  playVideo: () => void
  pauseVideo: () => void
  seekTo: (seconds: number, ahead: boolean) => void
  getCurrentTime: () => number
  getDuration: () => number
  destroy: () => void
}
type YouTubeApi = { Player: new (element: HTMLElement, options: object) => YouTubePlayer }
declare global {
  interface Window {
    YT?: YouTubeApi
    onYouTubeIframeAPIReady?: () => void
  }
}

let youtube: Promise<YouTubeApi> | undefined
function loadYouTube() {
  youtube ??= new Promise((resolve, reject) => {
    if (window.YT?.Player) return resolve(window.YT)
    window.onYouTubeIframeAPIReady = () => resolve(window.YT!)
    const script = document.createElement("script")
    script.src = "https://www.youtube.com/iframe_api"
    script.onerror = () => {
      youtube = undefined
      reject(new Error("YouTube did not load"))
    }
    document.head.append(script)
  })
  return youtube
}

function YouTubeFrame({ ref, src, startAt, stops, onTime, onEnd, onLength, cover }: PlayerProps) {
  const holder = useRef<HTMLDivElement>(null)
  const player = useRef<YouTubePlayer>(null)
  const latest = useRef({ stops, onTime, onEnd, onLength })
  const [failed, setFailed] = useState(false)
  const id = youtubeId(src)!

  useEffect(() => {
    latest.current = { stops, onTime, onEnd, onLength }
  })

  useImperativeHandle(ref, () => ({
    play: () => player.current?.playVideo(),
    pause: () => {
      player.current?.pauseVideo()
      leaveFullscreen()
    },
    seek: (seconds) => player.current?.seekTo(seconds, true),
    picture: async () => null,
  }))

  useEffect(() => {
    let gone = false
    let timer = 0
    const box = holder.current!
    const element = document.createElement("div")
    box.append(element)
    loadYouTube()
      .then((YT) => {
        if (gone) return
        const made = new YT.Player(element, {
          videoId: id,
          host: "https://www.youtube-nocookie.com",
          playerVars: { playsinline: 1, rel: 0, start: Math.floor(startAt) },
          events: {
            onReady: () => {
              player.current = made
              let length = 0
              timer = window.setInterval(() => {
                // YouTube only knows the length after the video has started.
                if (!length && (length = made.getDuration())) latest.current.onLength?.(length)
                const now = made.getCurrentTime()
                const wall = latest.current.stops.find((stop) => !stop.done)?.at ?? Infinity
                if (now > wall + 1) made.seekTo(wall, true)
                latest.current.onTime(Math.min(now, wall))
              }, 200)
            },
            onStateChange: ({ data }: { data: number }) => {
              if (data !== 0) return
              latest.current.onTime(Infinity)
              latest.current.onEnd()
            },
            onError: () => setFailed(true),
          },
        })
      })
      .catch(() => setFailed(true))
    return () => {
      gone = true
      clearInterval(timer)
      player.current?.destroy()
      player.current = null
      box.replaceChildren()
    }
    // The player keeps its own position, so a new start time must not rebuild it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  return (
    <div className="relative aspect-video overflow-hidden bg-black md:rounded-2xl">
      <div ref={holder} className="size-full [&>iframe]:size-full" />
      {failed && (
        <p className="absolute inset-0 grid place-items-center p-6 text-center text-white">
          YouTube did not load. Check your signal, then reload the page.
        </p>
      )}
      {cover}
    </div>
  )
}

export function Player(props: PlayerProps) {
  return youtubeId(props.src) ? <YouTubeFrame {...props} /> : <FilePlayer {...props} />
}

export function PausedCover({ children, onReplay }: { children: ReactNode; onReplay: () => void }) {
  return (
    <div className="absolute inset-0 grid place-items-center bg-scene-from/80 p-4 text-center text-paper">
      <div className="flex flex-col items-center gap-3">
        <p className="font-heading text-xl font-extrabold md:text-3xl">{children}</p>
        <button
          type="button"
          onClick={onReplay}
          className="flex h-11 items-center gap-2 rounded-lg bg-white/15 px-4 text-sm font-bold outline-none hover:bg-white/25 focus-visible:ring-3 focus-visible:ring-white/70"
        >
          <RotateCcwIcon className="size-4" /> Watch that part again
        </button>
      </div>
    </div>
  )
}
