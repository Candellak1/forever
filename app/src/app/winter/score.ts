import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import theme from './snow-score.m4a?url'
import effects from './snow-foley.m4a?url'
import type { Scene } from './model'

// Start, end (seconds in the original recording), linear gain.
type Region = [number, number, number]
const piano: Region = [0, 23.88, 1.15]
const hearth: Region = [23.91, 43.48, .77]
const scenes: Record<Scene, Region> = {
  cabin: piano, entry: piano, tree: hearth, notes: [24, 42.8, .68],
  album: [43.65, 63.84, .68], stats: [43.65, 63.84, .84], letter: [0, 23.88, .8],
  wish: [63.96, 73.28, .52], house: piano, end: [73.3, 95.95, .85],
}
const cues = {
  wind: [.3, 4.93, 18], fire: [5, 9.91, 13], bell: [9.98, 11.84, 18],
  paper: [7.6, 8.53, 26], jar: [13.68, 15.92, 3], stars: [15.78, 18.75, 12],
  pulse: [19, 20.86, 2.4], burst: [21.97, 25.9, 2.7],
} satisfies Record<string, Region>
type Cue = keyof typeof cues
export const SoundCue = createContext<(cue: Cue) => void>(() => {})
export const useCue = () => useContext(SoundCue)

function ramp(node: GainNode, value: number, seconds: number) {
  const now = node.context.currentTime
  const level = node.gain.value
  node.gain.cancelScheduledValues(now)
  node.gain.setValueAtTime(level, now)
  node.gain.linearRampToValueAtTime(value, now + seconds)
}

// Join the tail to the head once. Reading time is unlimited, including between pages.
function loop(ctx: AudioContext, recording: AudioBuffer, [start, end]: Region) {
  const hz = recording.sampleRate
  const blend = Math.round(.48 * hz)
  const length = Math.round((end - start) * hz) - blend
  const result = ctx.createBuffer(recording.numberOfChannels, length, hz)
  for (let ch = 0; ch < result.numberOfChannels; ch++) {
    const output = result.getChannelData(ch)
    const input = recording.getChannelData(ch)
    const first = Math.round(start * hz)
    output.set(input.subarray(first + blend, first + blend + length))
    for (let i = 0; i < blend; i++) {
      const t = i / blend
      output[length - blend + i] = output[length - blend + i] * (1 - t) + input[first + i] * t
    }
  }
  return result
}

async function load(url: string) {
  const response = await fetch(url)
  if (!response.ok) throw new Error('Audio unavailable')
  return response.arrayBuffer()
}

class Score {
  ctx = new AudioContext({ sampleRate: 32000 })
  master = this.ctx.createGain()
  theme?: AudioBuffer
  effects?: AudioBuffer
  scene?: Scene
  private stopTheme?: () => void

  constructor() {
    this.master.connect(this.ctx.destination)
  }

  play(audio: AudioBuffer, region: Region, repeat = false, finish?: () => void) {
    const { ctx } = this
    const source = ctx.createBufferSource()
    const gain = ctx.createGain()
    const [from, to, volume] = region
    source.buffer = repeat ? loop(ctx, audio, region) : audio
    source.loop = repeat
    source.connect(gain).connect(this.master)
    gain.gain.value = 0
    ramp(gain, volume, repeat ? .94 : .035)
    if (repeat) source.start()
    else {
      const end = ctx.currentTime + to - from
      gain.gain.setValueAtTime(volume, end - .13)
      gain.gain.linearRampToValueAtTime(0, end)
      source.start(0, from, to - from)
    }
    source.onended = () => { source.disconnect(); gain.disconnect(); finish?.() }
    return () => {
      finish = undefined
      ramp(gain, 0, .85)
      source.stop(ctx.currentTime + .87)
    }
  }

  cue(name: Cue) {
    // On the first tap resume() may still be pending. Schedule against the
    // audio clock so the opening chime starts together with the theme.
    if (this.effects && !document.hidden && this.ctx.state !== 'closed') this.play(this.effects, cues[name])
  }

  enter(scene: Scene) {
    if (scene === this.scene) return
    this.scene = scene
    this.stopTheme?.()
    const theme = this.theme
    if (theme) {
      this.stopTheme = this.play(theme, scenes[scene], scene !== 'end', () => {
        if (this.scene === 'end' && this.ctx.state !== 'closed') this.stopTheme = this.play(theme, [0, 23.88, .55], true)
      })
    }
    if (scene === 'tree') this.cue('fire')
    if (scene === 'notes') this.cue('jar')
    if (scene === 'wish') this.cue('stars')
    if (scene === 'entry' || scene === 'cabin') this.cue('wind')
    if (scene === 'entry') this.cue('bell')
  }
}

export function useScore(scene: Scene, quiet: boolean, custom: boolean) {
  const score = useRef<Score | null>(null)
  const [sound, enable] = useState(true)
  const [active, activate] = useState(false)
  const [ready, setReady] = useState(false)
  const [files] = useState(() => ({
    music: custom ? null : load(theme).catch(() => null),
    effects: load(effects).catch(() => null),
  }))

  // Audio device initialization can take hundreds of milliseconds. Do it
  // behind the opening signature, before the first camera movement.
  const prepare = useCallback(() => {
    if (score.current) return score.current
    try {
      const player = score.current = new Score()
      if (player.ctx.state === 'running') void player.ctx.suspend().catch(() => {})
      const decode = async (file: Promise<ArrayBuffer | null> | null) => {
        const bytes = await file
        if (score.current !== player) return
        return bytes ? player.ctx.decodeAudioData(bytes).catch(() => undefined) : undefined
      }
      void Promise.all([decode(files.music), decode(files.effects)]).then(([music, fx]) => {
        if (score.current !== player) return
        player.theme = music
        player.effects = fx
        if (!custom && !music) enable(false)
        setReady(true)
      })
      return player
    } catch { return null } // Some browsers require a gesture even to construct the context.
  }, [files, custom])
  useEffect(() => { prepare() }, [prepare])

  function start() {
    activate(true)
    const player = prepare()
    if (!player) { if (!custom) enable(false); return }
    // Always resume directly inside the gesture, including on WebKit.
    if (!active || player.ctx.state !== 'running') void player.ctx.resume().catch(() => enable(false))
  }
  useEffect(() => {
    const player = score.current
    if (!active || !player || !ready) return
    ramp(player.master, sound && !quiet ? 1 : 0, .28)
    player.enter(scene)
  }, [active, ready, sound, quiet, scene])
  useEffect(() => {
    function visibility() {
      const ctx = score.current?.ctx
      if (ctx && score.current?.scene) void (document.hidden ? ctx.suspend() : ctx.resume()).catch(() => {})
    }
    document.addEventListener('visibilitychange', visibility)
    return () => {
      document.removeEventListener('visibilitychange', visibility)
      const player = score.current
      score.current = null
      if (player && player.ctx.state === 'suspended') void player.ctx.close()
      else if (player) {
        ramp(player.master, 0, .24)
        window.setTimeout(() => void player.ctx.close(), 280)
      }
    }
  }, [])
  const cue = useCallback((name: Cue) => score.current?.cue(name), [])
  return { sound, active, cue, enable, start }
}
