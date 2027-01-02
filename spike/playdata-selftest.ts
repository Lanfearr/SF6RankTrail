import assert from 'node:assert'
import { TtlCache } from '../electron/ttl-cache'
import {
  PLAY_DATA_CHARACTER_ROSTER,
  formatPlayDuration,
  formatPlayPercent,
  pickRandomCharacter
} from '../src/lib/playData'

const run = (): void => {
  // TtlCache: fresh hit, expiry boundary, overwrite, delete/clear
  let now = 1_000
  const cache = new TtlCache<string>(10 * 60 * 1000, () => now)
  assert.equal(cache.get('a'), null)
  const entry = cache.set('a', 'v1')
  assert.equal(entry.fetchedAt, 1_000)
  const hit = cache.get('a')
  assert.equal(hit?.value, 'v1')
  assert.equal(hit?.fetchedAt, 1_000)
  assert.equal(hit?.cached, true)

  now += 10 * 60 * 1000 - 1
  assert.equal(cache.get('a')?.value, 'v1')
  now += 1
  assert.equal(cache.get('a'), null)
  assert.equal(cache.size(), 0)

  cache.set('b', 'v2', 2_000)
  now = 2_000 + 5 * 60 * 1000
  assert.equal(cache.get('b')?.value, 'v2')
  cache.set('b', 'v3')
  now += 1
  assert.equal(cache.get('b')?.value, 'v3')
  cache.set('c', 'v4')
  assert.equal(cache.size(), 2)
  cache.delete('b')
  assert.equal(cache.get('b'), null)
  cache.clear()
  assert.equal(cache.size(), 0)

  // Play duration formatting
  assert.equal(formatPlayDuration(0), '0 秒')
  assert.equal(formatPlayDuration(-5), '0 秒')
  assert.equal(formatPlayDuration(45), '45 秒')
  assert.equal(formatPlayDuration(125), '2 分')
  assert.equal(formatPlayDuration(3600), '1 小时 0 分')
  assert.equal(formatPlayDuration(995350), '11 天 12 小时 29 分')
  assert.equal(formatPlayDuration(594061), '6 天 21 小时 1 分')

  // Win rate formatting
  assert.equal(formatPlayPercent(0.3995381062355658), '40%')
  assert.equal(formatPlayPercent(64 / 161), '39.8%')
  assert.equal(formatPlayPercent(0), '0%')
  assert.equal(formatPlayPercent(Number.NaN), '—')

  // Random character pick: deterministic and equal-index boundaries
  assert.equal(pickRandomCharacter(() => 0), PLAY_DATA_CHARACTER_ROSTER[0])
  assert.equal(
    pickRandomCharacter(() => 0.999999999),
    PLAY_DATA_CHARACTER_ROSTER[PLAY_DATA_CHARACTER_ROSTER.length - 1]
  )
  assert.equal(pickRandomCharacter(() => 0.5, ['A', 'B']), 'B')
  assert.equal(pickRandomCharacter(() => -1, ['A', 'B']), 'A')
  assert.equal(pickRandomCharacter(() => 2, ['A', 'B']), 'B')
  assert.equal(pickRandomCharacter(() => 0.5, []), '')
  assert.equal(new Set(PLAY_DATA_CHARACTER_ROSTER).size, PLAY_DATA_CHARACTER_ROSTER.length)

  console.log('[playdata-selftest] OK')
}

run()
