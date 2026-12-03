import assert from 'node:assert/strict'
import { after, test } from 'node:test'

import { daemon, provider, until } from './helpers.mjs'
import { page } from './page.mjs'

const { body } = page()

/** A daemon with one CLI that cannot say what it runs, for a reason longer than a line. */
const WHY = 'claude exited 1 before it listed its models: the sign-in has expired, sign in again on the machine the daemon runs on'
let refused = true
const served = daemon({
  methods: {
    'flows.backends': () => ({ clis: { claude: { accounts: [{ name: '', asked: !refused, models: refused ? [] : [{ name: 'claude-haiku-4-5', efforts: [] }] }] } } }),
    'nous.list': () => ({ nous: [{ name: 'fast', virtual: true }, { name: 'claude/claude-haiku-4-5', virtual: false }] }),
    'accounts.models': () => {
      if (refused) throw new Error(WHY)
      return {}
    },
  },
})
const api = await import('../../../../src/hmz/web/static/api.js')
api.providers.splice(0, api.providers.length, provider(served))
const { agentChoice, agentPicker, anyCli, harnessed, readBackends, virtualNous } = await import('../../../../src/hmz/web/static/pickers.js')

after(async () => (await api.client('local')).close())

test('what a picker says of its models is its tip too, whole, and gone when it says nothing', async () => {
  await readBackends('/w')
  const made = agentPicker(anyCli('assistant'), 'claude', () => {})
  body.append(made.node)
  const said = made.node.querySelector('.hint')
  // Why there are none is one line on the page, and the whole of it where the pointer rests.
  await until(() => said.textContent.startsWith('No models: '))
  assert.ok(said.textContent.endsWith(WHY))
  assert.equal(said.dataset.tip, said.textContent)
  // Asked again and answered, it says nothing, and no tip says what it said before.
  refused = false
  made.node.querySelector('[aria-label="Refresh models"]').click()
  await until(() => made.value() === 'claude/claude-haiku-4-5')
  assert.equal(said.textContent, '')
  assert.equal(said.dataset.tip, '')
  made.leave()
  made.node.remove()
})

test('the virtual nous of the daemon are read beside its harnesses, and a harness starts from what was last picked of it', async () => {
  refused = false
  await readBackends('/w')
  await until(() => virtualNous().length)
  assert.deepEqual(virtualNous(), ['fast'])
  const picked = agentChoice(anyCli('assistant'), 'claude/claude-haiku-4-5', () => {})
  picked.again()
  assert.deepEqual(harnessed('claude'), { cli: 'claude', account: '', model: 'claude-haiku-4-5', effort: '' })
  // A model it no longer lists is not gone back to.
  Object.assign(picked.chosen, { model: 'claude-gone-1' })
  picked.again()
  assert.deepEqual(harnessed('claude'), { cli: 'claude', account: '', model: '', effort: '' })
  // A harness nobody installed has nothing to start from.
  assert.deepEqual(harnessed('codex'), { cli: 'codex', account: '', model: '', effort: '' })
  picked.leave()
})

test('a role picks its nous in fields in sight, no account among them: a virtual nous first, by its name, hiding the parts it has none of', async () => {
  refused = false
  await readBackends('/w')
  await until(() => virtualNous().length)
  const changes = []
  const made = agentPicker({ name: 'worker', clis: ['claude'] }, 'fast', () => changes.push(made.value()), { virtual: virtualNous })
  body.append(made.node)
  const harness = made.node.querySelector('[data-hmz=pick-cli]')
  const model = made.node.querySelector('[data-hmz=pick-model]')
  // The account it runs as is not picked here.
  assert.equal(made.node.querySelector('[data-hmz=pick-account]'), null)
  // Named Harness, the virtual nous under their own heading before the harnesses.
  assert.equal(harness.getAttribute('aria-label'), 'Harness for worker')
  assert.deepEqual(harness.querySelectorAll('optgroup').map((one) => one.getAttribute('label')), ['Virtual', 'Concrete'])
  assert.equal(made.value(), 'fast')
  assert.equal(model.parent.hidden, true)
  // A harness picked starts from what was last picked of it, and shows its parts again.
  harness.value = 'claude'
  harness.dispatchEvent(new Event('change'))
  await until(() => made.value() === 'claude/claude-haiku-4-5')
  assert.equal(model.parent.hidden, false)
  assert.deepEqual(changes.at(-1), 'claude/claude-haiku-4-5')
  // Picked again by its name.
  harness.value = 'virtual:fast'
  harness.dispatchEvent(new Event('change'))
  assert.equal(made.value(), 'fast')
  made.leave()
  made.node.remove()
})
