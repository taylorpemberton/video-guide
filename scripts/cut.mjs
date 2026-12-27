// Cuts one long video into the chapters listed in public/guide.json:
//   npm run cut -- path/to/video.mov [--gain 6]
// Writes public/clips, public/posters and public/thumbs, then adds each clip's file name, length
// and size to guide.json. Needs ffmpeg.

import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const stop = (message) => {
  console.error(message)
  process.exit(1)
}

const { values, positionals } = parseArgs({ allowPositionals: true, options: { gain: { type: 'string', default: '0' } } })
const [video] = positionals
if (!video || !existsSync(video)) stop('Usage: npm run cut -- path/to/video.mov [--gain 6]')
const gain = Number(values.gain)
if (!Number.isFinite(gain)) stop('--gain is a number of decibels, for example 6.')

const root = fileURLToPath(new URL('../public/', import.meta.url))
const guide = JSON.parse(readFileSync(`${root}guide.json`, 'utf8'))
const run = (command, args) => execFileSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] })

// "1:05.5", "65.5" and 65.5 all mean the same moment.
const seconds = (time) => String(time).split(':').reduce((total, part) => total * 60 + Number(part), 0)
const slug = (title) => title.normalize('NFD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

const { streams, format } = JSON.parse(run('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', video]))
const picture = streams.find((s) => s.codec_type === 'video')
if (!picture) stop('That file has no video in it.')
const sound = streams.some((s) => s.codec_type === 'audio')

const chapters = guide.chapters.map((chapter, i) => {
  const start = seconds(chapter.start)
  const end = seconds(chapter.end)
  const still = chapter.still === undefined ? (start + end) / 2 : seconds(chapter.still)
  const name = `Chapter ${i + 1} ("${chapter.title}")`
  if (!(start >= 0 && end > start)) stop(`${name} needs a start and a later end.`)
  if (end > Number(format.duration) + 0.1) stop(`${name} ends after the video does.`)
  if (!(still >= start && still < end)) stop(`${name} has a still outside its start and end.`)
  return { ...chapter, file: [String(i + 1).padStart(2, '0'), slug(chapter.title)].filter(Boolean).join('-'), at: { start, end, still } }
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

for (const folder of ['clips', 'posters', 'thumbs']) mkdirSync(root + folder, { recursive: true })

for (const chapter of chapters) {
  const { file, at } = chapter
  const length = at.end - at.start
  const clip = `${root}clips/${file}.mp4`
  const part = `${root}clips/${file}.part.mp4`
  // Short fades stop a click at each cut.
  const audio = [`volume=${gain}dB`, 'alimiter=limit=0.9:level=false', 'afade=t=in:d=0.03', `afade=t=out:st=${Math.max(0, length - 0.03)}:d=0.03`].join(',')
  run('ffmpeg', [
    '-nostdin', '-v', 'error', '-y', '-ss', at.start, '-t', length, '-i', video,
    '-map', '0:v:0', ...(sound ? ['-map', '0:a:0', '-af', audio, '-c:a', 'aac', '-b:a', '96k', '-ar', '48000'] : []),
    // Phones save the place a video was filmed. This leaves it out of the clips.
    '-map_metadata', '-1', '-map_chapters', '-1',
    '-vf', filters, '-c:v', 'libx264', '-preset', 'medium', '-crf', '23', '-maxrate', '1800k', '-bufsize', '3600k', '-g', '60',
    '-movflags', '+faststart', part,
  ].map(String))
  renameSync(part, clip)
  run('ffmpeg', ['-nostdin', '-v', 'error', '-y', '-ss', String(at.still - at.start), '-i', clip, '-frames:v', '1', '-q:v', '4', `${root}posters/${file}.jpg`])
  run('ffmpeg', ['-nostdin', '-v', 'error', '-y', '-i', `${root}posters/${file}.jpg`, '-vf', "crop='min(iw,ih)':'min(iw,ih)',scale=168:168", '-q:v', '4', `${root}thumbs/${file}.jpg`])
  chapter.seconds = Number(length.toFixed(2))
  chapter.bytes = statSync(clip).size
  delete chapter.at
  console.log(`${file}  ${chapter.seconds}s  ${(chapter.bytes / 1e6).toFixed(1)} MB`)
  if (chapter.bytes > 25 * 1024 * 1024) console.warn('  Too big: Cloudflare takes files up to 25 MiB. Split this chapter in two.')
}

// Clips from chapters that were renamed or removed.
const keep = new Set(chapters.map((chapter) => chapter.file))
for (const folder of ['clips', 'posters', 'thumbs'])
  for (const name of readdirSync(root + folder)) if (!keep.has(name.replace(/\.(mp4|jpg)$/, ''))) rmSync(`${root}${folder}/${name}`)

writeFileSync(`${root}guide.json`, `${JSON.stringify({ ...guide, chapters }, null, 2)}\n`)
