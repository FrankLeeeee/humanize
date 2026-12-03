// A flow's params as the start form asks them (Section 3.8.14 of protocol/web/web.md): what
// keeps them from being started with is said in the page's words, by its field.

import assert from 'node:assert/strict'
import { test } from 'node:test'

import { page } from './page.mjs'

page()
const { paramsForm } = await import('../../../../src/hmz/web/static/asking/form.js')

const SCHEMA = { type: 'object', properties: { rounds: { type: 'integer', title: 'Rounds' }, tone: { type: 'string', default: 'plain' } }, required: ['rounds'] }

test('a required param left blank keeps the params from being started with, said by its name', () => {
  const form = paramsForm(SCHEMA, {})
  const wrong = form.wrong()
  assert.ok(wrong)
  assert.match(wrong.message, /^Rounds: /)
  assert.equal(typeof wrong.mend, 'function')
})

test('params every one of which is filled in or has a default keep nothing from starting', () => {
  assert.equal(paramsForm(SCHEMA, { rounds: 3 }).wrong(), null)
  assert.equal(paramsForm({ type: 'object', properties: {} }).wrong(), null)
})
