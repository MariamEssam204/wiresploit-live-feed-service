import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createDefaultConfig, getDmaPeriodKb, validateConfig } from './nodeConfig.js'

const node = { id: 'WSN-3A1F', color: '#c4a1ff' }
const valid = () => createDefaultConfig(node)

test('the default configuration is valid', () => {
  assert.deepEqual(validateConfig(valid()), {})
})

test('node name is required', () => {
  assert.ok(validateConfig({ ...valid(), name: '  ' }).name)
})

test('DMA buffer must divide evenly by the periods', () => {
  const errors = validateConfig({ ...valid(), dmaBufferKb: 512, dmaPeriods: 5 })
  assert.match(errors.dmaPeriods, /divide evenly/)
  assert.equal(getDmaPeriodKb({ dmaBufferKb: 512, dmaPeriods: 4 }), 128)
})

test('numbers outside the limits or not whole are rejected', () => {
  assert.ok(validateConfig({ ...valid(), maxCaptureMb: 0 }).maxCaptureMb)
  assert.ok(validateConfig({ ...valid(), dmaPeriods: 1 }).dmaPeriods)
  assert.ok(validateConfig({ ...valid(), dmaBufferKb: 10.5 }).dmaBufferKb)
  assert.ok(validateConfig({ ...valid(), keepAliveS: NaN }).keepAliveS)
})

test('capture and action options start switched off', () => {
  const config = valid()
  assert.equal(config.capture.enabled, false)
  assert.equal(config.action.enabled, false)
})
