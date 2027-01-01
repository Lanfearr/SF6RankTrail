import assert from 'node:assert'
import type { Match } from '../shared/types'
import {
  ANTI_TILT_DEFAULTS,
  AntiTiltDetector,
  buildAntiTiltHtml,
  buildAntiTiltMessage,
  escapeHtml,
  parseAntiTiltConfig
} from '../electron/anti-tilt'
import {
  parseRecentTargets,
  RECENT_TARGET_LIMIT,
  rememberRecentTarget
} from '../shared/recentTargets'

const makeMatch = (
  replayId: string,
  result: Match['result'],
  playedAt: number
): Match => ({
  replayId,
  shortId: 'SELF',
  opponentId: 'OPP',
  opponentName: 'Opponent',
  myChar: 'Ryu',
  oppChar: 'Ken',
  result,
  myMr: 1800,
  oppMr: 1790,
  myLp: null,
  oppLp: null,
  playedAt,
  season: null,
  createdAt: playedAt
})

// Config parsing: defaults, valid values, clamping/invalid fallback.
assert.deepEqual(parseAntiTiltConfig(() => null), ANTI_TILT_DEFAULTS)
const parsed = parseAntiTiltConfig((key) => {
  const map: Record<string, string> = {
    antiTiltEnabled: '0',
    antiTiltThreshold: '5',
    antiTiltWindowMinutes: '30',
    antiTiltCooldownMinutes: '10'
  }
  return map[key] ?? null
})
assert.deepEqual(parsed, {
  enabled: false,
  threshold: 5,
  windowMinutes: 30,
  cooldownMinutes: 10
})
const clamped = parseAntiTiltConfig((key) => {
  const map: Record<string, string> = {
    antiTiltThreshold: '99',
    antiTiltWindowMinutes: '1',
    antiTiltCooldownMinutes: 'abc'
  }
  return map[key] ?? null
})
assert.equal(clamped.threshold, 10)
assert.equal(clamped.windowMinutes, ANTI_TILT_DEFAULTS.windowMinutes)
assert.equal(clamped.cooldownMinutes, ANTI_TILT_DEFAULTS.cooldownMinutes)

// Three consecutive losses within the window trigger exactly once, then cooldown.
const detector = new AntiTiltDetector()
const base = 1_700_000_000_000
const config = { enabled: true, threshold: 3, windowMinutes: 60, cooldownMinutes: 15 }
let decision = detector.record(makeMatch('a1', 'loss', base), config, base + 1_000)
assert.equal(decision.notify, false)
assert.equal(decision.reason, 'below-threshold')
decision = detector.record(makeMatch('a2', 'loss', base + 2_000), config, base + 3_000)
assert.equal(decision.lossStreak, 2)
decision = detector.record(makeMatch('a3', 'loss', base + 4_000), config, base + 5_000)
assert.equal(decision.notify, true)
assert.equal(decision.lossStreak, 3)
assert.equal(decision.reason, 'notify')
// Re-recording the same replay does not double count.
decision = detector.record(makeMatch('a3', 'loss', base + 4_000), config, base + 6_000)
assert.equal(decision.reason, 'cooldown')
assert.equal(decision.notify, false)
// Fourth loss within cooldown is suppressed.
decision = detector.record(makeMatch('a4', 'loss', base + 7_000), config, base + 8_000)
assert.equal(decision.reason, 'cooldown')
assert.equal(decision.notify, false)
// After cooldown elapses, a loss streak triggers again.
decision = detector.record(
  makeMatch('a5', 'loss', base + 21 * 60_000),
  config,
  base + 21 * 60_000 + 1_000
)
assert.equal(decision.notify, true)
assert.equal(decision.lossStreak, 5)

// A win breaks the loss streak.
const resetDetector = new AntiTiltDetector()
resetDetector.record(makeMatch('b1', 'loss', base), config, base + 1_000)
resetDetector.record(makeMatch('b2', 'loss', base + 2_000), config, base + 3_000)
decision = resetDetector.record(makeMatch('b3', 'win', base + 4_000), config, base + 5_000)
assert.equal(decision.reason, 'not-loss')
decision = resetDetector.record(makeMatch('b4', 'loss', base + 6_000), config, base + 7_000)
assert.equal(decision.notify, false)
assert.equal(decision.lossStreak, 1)

// Losses spread beyond the window do not count together.
const windowDetector = new AntiTiltDetector()
windowDetector.record(makeMatch('c1', 'loss', base), config, base + 1_000)
windowDetector.record(
  makeMatch('c2', 'loss', base + 45 * 60_000),
  config,
  base + 45 * 60_000 + 1_000
)
decision = windowDetector.record(
  makeMatch('c3', 'loss', base + 100 * 60_000),
  config,
  base + 100 * 60_000 + 1_000
)
assert.equal(decision.lossStreak, 2)
assert.equal(decision.notify, false)

// Imported historical matches far in the past never trigger.
const historyDetector = new AntiTiltDetector()
historyDetector.record(makeMatch('d1', 'loss', base), config, base + 1_000)
historyDetector.record(makeMatch('d2', 'loss', base + 1_000), config, base + 2_000)
decision = historyDetector.record(
  makeMatch('d3', 'loss', base + 2_000),
  config,
  base + 10 * 60 * 60_000
)
assert.equal(decision.reason, 'window')
assert.equal(decision.notify, false)

// Disabled config suppresses notifications.
const disabledDetector = new AntiTiltDetector()
disabledDetector.record(makeMatch('e1', 'loss', base), { ...config, enabled: false }, base + 1_000)
disabledDetector.record(makeMatch('e2', 'loss', base + 2_000), { ...config, enabled: false }, base + 3_000)
decision = disabledDetector.record(
  makeMatch('e3', 'loss', base + 4_000),
  { ...config, enabled: false },
  base + 5_000
)
assert.equal(decision.reason, 'disabled')

// Notification HTML escaping and message content.
assert.equal(escapeHtml('<b>"x" & \'y\'</b>'), '&lt;b&gt;&quot;x&quot; &amp; &#39;y&#39;&lt;/b&gt;')
const html = buildAntiTiltHtml('<提醒>', '3 连败 <休息>')
assert.ok(html.includes('&lt;提醒&gt;'))
assert.ok(html.includes('3 连败 &lt;休息&gt;'))
assert.ok(buildAntiTiltMessage(3, 60, 15).includes('3 连败'))

// Recent tracked targets: order, dedupe, limit and defensive parsing.
let recent: string[] = []
for (const value of ['a', 'b', 'c', 'd', 'e', 'f']) {
  recent = rememberRecentTarget(recent, value)
}
assert.deepEqual(recent, ['f', 'e', 'd', 'c', 'b'])
assert.equal(recent.length, RECENT_TARGET_LIMIT)
recent = rememberRecentTarget(recent, 'd')
assert.deepEqual(recent, ['d', 'f', 'e', 'c', 'b'])
assert.deepEqual(rememberRecentTarget(recent, '   '), recent)
assert.deepEqual(parseRecentTargets(JSON.stringify(recent)), recent)
assert.deepEqual(parseRecentTargets('not json'), [])
assert.deepEqual(parseRecentTargets(null), [])
assert.deepEqual(parseRecentTargets('{"a":1}'), [])
assert.deepEqual(parseRecentTargets('[1, " x ", "x", "", null, "y"]'), ['x', 'y'])

console.log('[anti-tilt-selftest] OK')
