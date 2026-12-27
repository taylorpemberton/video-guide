// Cuts one long video into clips/1.mp4, clips/2.mp4 and so on. Give each clip a start and an end:
//   node cut.mjs my-video.mov 0:00-0:42 0:42-1:30.5 [--gain 6]
// Needs Node 22 or newer and ffmpeg.

import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, renameSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const stop = (message) => {
  console.error(message)
  process.exit(1)
}

const { values, positionals } = parseArgs({ allowPositionals: true, options: { gain: { type: 'string', default: '0' } } })
const [video, ...ranges] = positionals
if (!video || !ranges.length) stop('Usage: node cut.mjs my-video.mov 0:00-0:42 0:42-1:30.5 [--gain 6]')
if (!existsSync(video)) stop(`Cannot find ${video}`)
const gain = Number(values.gain)
if (!Number.isFinite(gain)) stop('--gain is a number of decibels, for example 6.')

const folder = fileURLToPath(new URL('clips/', import.meta.url))
const run = (command, args) => execFileSync(command, args.map(String), { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] })

// "1:05.5" and "65.5" mean the same moment.
const seconds = (time) => time.split(':').reduce((total, part) => total * 60 + Number(part), 0)

const { streams, format } = JSON.parse(run('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', video]))
const picture = streams.find((s) => s.codec_type === 'video')
if (!picture) stop('That file has no video in it.')
const sound = streams.some((s) => s.codec_type === 'audio')

const cuts = ranges.map((range) => {
  const [start, end] = range.split('-').map(seconds)
  if (!(start >= 0 && end > start)) stop(`"${range}" needs a start and a later end, for example 0:42-1:30.`)
  if (end > Number(format.duration) + 0.1) stop(`"${range}" ends after the video does.`)
  return { start, length: end - start }
})

// iPhones record HDR. Without this step the clips look washed out on most screens.
const hdr = ['arib-std-b67', 'smpte2084'].includes(picture.color_transfer)
if (hdr && !/ zscale /.test(run('ffmpeg', ['-hide_banner', '-filters']))) stop('This video is HDR, which needs an ffmpeg with the zscale filter.')
const filters = [
  'fps=30',
  "scale='if(gt(iw,ih),-2,min(720,trunc(iw/2)*2))':'if(gt(iw,ih),min(720,trunc(ih/2)*2),-2)':flags=lanczos",
  ...(hdr ? ['zscale=t=linear:npl=400', 'format=gbrpf32le', 'zscale=p=bt709', 'tonemap=mobius:desat=0', 'zscale=t=bt709:m=bt709:r=tv'] : []),
  'format=yuv420p',
].join(',')

mkdirSync(folder, { recursive: true })
cuts.forEach(({ start, length }, i) => {
  const clip = `${folder}${i + 1}.mp4`
  const part = `${folder}${i + 1}.part.mp4`
  // Short fades stop a click at each cut.
  const audio = [`volume=${gain}dB`, 'alimiter=limit=0.9:level=false', 'afade=t=in:d=0.03', `afade=t=out:st=${Math.max(0, length - 0.03)}:d=0.03`].join(',')
  run('ffmpeg', [
    '-nostdin', '-v', 'error', '-y', '-ss', start, '-t', length, '-i', video,
    '-map', '0:v:0', ...(sound ? ['-map', '0:a:0', '-af', audio, '-c:a', 'aac', '-b:a', '96k', '-ar', '48000'] : []),
    // Phones save the place a video was filmed. This leaves it out of the clips.
    '-map_metadata', '-1', '-map_chapters', '-1',
    '-vf', filters, '-c:v', 'libx264', '-preset', 'medium', '-crf', '23', '-maxrate', '1800k', '-bufsize', '3600k', '-g', '60',
    '-movflags', '+faststart', part,
  ])
  renameSync(part, clip)
  console.log(`clips/${i + 1}.mp4  ${length.toFixed(1)}s  ${(statSync(clip).size / 1e6).toFixed(1)} MB`)
})
console.log('Now list these clips at the top of the script in index.html.')
