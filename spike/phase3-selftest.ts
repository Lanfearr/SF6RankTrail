import assert from 'node:assert'
import {
  PRO_LAYOUT_SETTING_KEY,
  defaultProLayout,
  moveProLayoutModule,
  normalizeProLayout,
  parseProLayout,
  proLayoutDensity,
  proWindowSizeForPreset,
  serializeProLayout,
  setProLayoutModuleVisible,
  setProLayoutSize,
  visibleProLayoutModules
} from '../shared/proLayout'

const testProLayout = (): void => {
  const defaults = defaultProLayout()
  assert.equal(PRO_LAYOUT_SETTING_KEY, 'proLayout')
  assert.equal(defaults.size, 'medium')
  assert.deepEqual(visibleProLayoutModules(defaults), [
    'summary',
    'rating',
    'viewControls',
    'stats',
    'status'
  ])
  assert.equal(proLayoutDensity(defaults), 'standard')

  assert.deepEqual(parseProLayout(null), defaults)
  assert.deepEqual(parseProLayout('not-json'), defaults)
  assert.deepEqual(parseProLayout('{"size":"huge","modules":"bad"}'), defaults)

  const partial = parseProLayout(
    JSON.stringify({
      size: 'large',
      modules: [
        { id: 'stats', visible: true },
        { id: 'unknown', visible: true },
        { id: 'stats', visible: false },
        { id: 'rank', visible: true }
      ]
    })
  )
  assert.equal(partial.size, 'large')
  assert.equal(partial.modules.length, 7)
  assert.deepEqual(
    partial.modules.slice(0, 2).map((entry) => entry.id),
    ['stats', 'rank']
  )
  assert.equal(partial.modules.filter((entry) => entry.id === 'stats').length, 1)
  assert.equal(partial.modules.find((entry) => entry.id === 'stats')?.visible, true)
  assert.equal(partial.modules.find((entry) => entry.id === 'opponent')?.visible, false)

  const hidden = setProLayoutModuleVisible(defaults, 'stats', false)
  assert.ok(!visibleProLayoutModules(hidden).includes('stats'))
  assert.deepEqual(
    visibleProLayoutModules(setProLayoutModuleVisible(hidden, 'stats', true)),
    visibleProLayoutModules(defaults)
  )

  const moved = moveProLayoutModule(defaults, 'summary', 1)
  assert.equal(moved.modules[0]?.id, 'rating')
  assert.equal(moved.modules[1]?.id, 'summary')
  assert.equal(moveProLayoutModule(defaults, 'summary', -1), defaults)
  assert.equal(moveProLayoutModule(defaults, 'status', 1), defaults)

  const small = setProLayoutSize(defaults, 'small')
  assert.equal(small.size, 'small')
  assert.equal(proLayoutDensity(small), 'compact')
  assert.deepEqual(proWindowSizeForPreset('small'), { width: 820, height: 560 })
  assert.equal(proWindowSizeForPreset('nope'), null)

  const roundTrip = parseProLayout(serializeProLayout(moved))
  assert.deepEqual(roundTrip, moved)
  assert.deepEqual(normalizeProLayout(undefined), defaults)
}

testProLayout()
console.log('[phase3-selftest] OK')
