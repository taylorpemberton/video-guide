import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { network } from '../src/network.js'

const file = (path) => new URL(`../public/${path}`, import.meta.url)
const guide = JSON.parse(readFileSync(file('guide.json'), 'utf8'))

test('every chapter has its files, and guide.json lists the right clip size', () => {
  assert.ok(guide.title && guide.chapters.length)
  for (const chapter of guide.chapters) {
    assert.ok(chapter.seconds > 0, `Run "npm run cut" for "${chapter.title}"`)
    assert.equal(statSync(file(`clips/${chapter.file}.mp4`)).size, chapter.bytes, `Run "npm run cut" again: ${chapter.file} changed`)
    assert.ok(chapter.bytes <= 25 * 1024 * 1024, `${chapter.file} is over Cloudflare's 25 MiB limit`)
    for (const folder of ['posters', 'thumbs']) assert.ok(existsSync(file(`${folder}/${chapter.file}.jpg`)))
  }
})

test('one home counts as one network', () => {
  assert.equal(network('203.0.113.7'), '203.0.113.7')
  assert.equal(network('::ffff:203.0.113.7'), '203.0.113.7')
  assert.equal(network('2001:db8:1:2:3:4:5:6'), '2001:db8:1:2')
  assert.equal(network('2001:db8:1:2::9'), '2001:db8:1:2')
  assert.equal(network('2001:db8::9'), '2001:db8:0:0')
})
