/**
 * Module: nodeConfig
 * Purpose: Defaults, limits and validation for one node's configuration.
 *          Pure functions, no React and no network.
 * Owner: Full Stack team
 */

export const NODE_ROLES = { NONE: 'none', CAPTURE: 'capture', SNAPSHOT: 'snapshot' }

export const NODE_STATUS = { ONLINE: 'online', RUNNING: 'running', UNREACHABLE: 'unreachable' }

/** Colours a node can be given (data colours, not brand colours). */
export const NODE_COLORS = ['#c4a1ff', '#fbbf24', '#f472b6', '#22d3ee', '#4ade80', '#fb923c', '#60a5fa', '#a3e635']

export const DESCRIPTION_MAX_CHARS = 80

/** Settings "apply to all nodes" copies. Name, description and colour stay per node. */
const SHARED_KEYS = ['enabled', 'keepAliveS', 'maxCaptureMb', 'dmaBufferKb', 'dmaPeriods', 'capture', 'action']

/**
 * Allowed ranges for the numeric settings. These are working defaults for the
 * form; replace them with the real limits of the node firmware.
 */
export const LIMITS = {
  keepAliveS: { min: 1, max: 60, unit: 's' },
  maxCaptureMb: { min: 1, max: 4096, unit: 'MB' },
  dmaBufferKb: { min: 4, max: 8192, unit: 'KB' },
  dmaPeriods: { min: 2, max: 64, unit: '' },
  gapTimeMs: { min: 0, max: 60000, unit: 'ms' },
  preTimeMs: { min: 0, max: 60000, unit: 'ms' },
  postTimeMs: { min: 0, max: 60000, unit: 'ms' },
  maxDurationS: { min: 1, max: 86400, unit: 's' },
  silenceTimeoutS: { min: 1, max: 3600, unit: 's' },
}

export const CAPTURE_OPTIONS = {
  sources: ['Onboard', 'Network'],
  samplingRatesMhz: [1, 2, 3, 4, 5, 6, 8, 10],
  triggers: ['Immediate', 'Rising edge', 'Falling edge', 'Any edge'],
  channelTypes: ['Digital', 'Analog'],
  spiModes: [0, 1, 2, 3],
  chipSelects: ['Active low', 'Active high'],
  addressBits: [7, 10],
  protocols: ['UART', 'SPI', 'I2C'],
  baudRates: [1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200, 230400, 460800, 921600],
  dataBits: [5, 6, 7, 8],
  parity: ['None', 'Even', 'Odd'],
  stopBits: [1, 2],
  flowControl: ['None', 'RTS/CTS', 'XON/XOFF'],
  bitOrder: ['LSB first', 'MSB first'],
}

/** Per-protocol choices for the Onboard capture "Protocol" group. Drafts until checked against the node firmware. */
export const PROTOCOL_OPTIONS = {
  UART: { types: ['TTL', 'RS-232', 'RS-485'], clocks: CAPTURE_OPTIONS.baudRates, clockLabel: 'Baud rate' },
  SPI: { types: ['Standard', 'Dual', 'Quad'], clocks: [1000000, 2000000, 5000000, 10000000, 20000000], clockLabel: 'Clock' },
  I2C: { types: ['Standard', 'SMBus'], clocks: [100000, 400000, 1000000], clockLabel: 'Clock' },
}

/** @returns {string} A clock or baud value for display, e.g. "115200", "400 kHz", "2 MHz". */
export function formatClock(protocol, value) {
  if (protocol === 'UART') return String(value)
  return value >= 1000000 ? `${value / 1000000} MHz` : `${value / 1000} kHz`
}

/** @returns {{protocolType: string, baudRate?: number, clockHz?: number}} The protocol-specific values a protocol starts with. */
export function getProtocolDefaults(protocol) {
  const { types, clocks } = PROTOCOL_OPTIONS[protocol]
  return protocol === 'UART' ? { protocolType: types[0], baudRate: 9600 } : { protocolType: types[0], clockHz: clocks[0] }
}

export const ACTION_OPTIONS = {
  actions: ['Inject DUT payload'],
  triggers: ['Manual - fire button'],
  payloadModes: ['Fixed', 'From list'],
}

/** @returns {object} The configuration a node starts with. */
export function createDefaultConfig(node) {
  return {
    enabled: true,
    name: node.id,
    description: '',
    keepAliveS: 5,
    color: node.color,
    maxCaptureMb: 256,
    dmaBufferKb: 512,
    dmaPeriods: 4,
    capture: {
      enabled: false, source: 'Onboard',
      samplingRateMhz: 1, gapTimeMs: 10, preTimeMs: 100, postTimeMs: 100,
      maxDurationS: null, silenceTimeoutS: null,
      trigger: 'Immediate', channelType: 'Digital',
      protocol: 'UART', protocolType: 'TTL', baudRate: 9600, clockHz: 1000000,
      dataBits: 8, parity: 'None', stopBits: 1, flowControl: 'None', bitOrder: 'LSB first',
      spiMode: 0, chipSelect: 'Active low', addressBits: 7,
    },
    action: { enabled: false, action: 'Inject DUT payload', trigger: 'Manual - fire button', payloadMode: 'Fixed', payload: '' },
  }
}

function checkRange(value, limit, label, errors, key) {
  if (!Number.isInteger(value)) errors[key] = `${label} must be a whole number.`
  else if (value < limit.min || value > limit.max) errors[key] = `${label} must be ${limit.min} to ${limit.max} ${limit.unit}`.trim() + '.'
}

/**
 * @param {object} config Node configuration.
 * @returns {Record<string, string>} Error message per field; empty when valid.
 */
export function validateConfig(config) {
  const errors = {}
  if (!config.name.trim()) errors.name = 'Node name is required.'
  if (config.description.length > DESCRIPTION_MAX_CHARS) errors.description = `Keep it under ${DESCRIPTION_MAX_CHARS} characters.`
  checkRange(config.keepAliveS, LIMITS.keepAliveS, 'Keep-alive', errors, 'keepAliveS')
  checkRange(config.maxCaptureMb, LIMITS.maxCaptureMb, 'Max capture size', errors, 'maxCaptureMb')
  checkRange(config.dmaBufferKb, LIMITS.dmaBufferKb, 'DMA buffer size', errors, 'dmaBufferKb')
  checkRange(config.dmaPeriods, LIMITS.dmaPeriods, 'DMA periods', errors, 'dmaPeriods')
  if (!errors.dmaBufferKb && !errors.dmaPeriods && config.dmaBufferKb % config.dmaPeriods !== 0) {
    errors.dmaPeriods = 'DMA buffer size must divide evenly by the number of periods.'
  }
  if (config.capture.enabled && config.capture.source === 'Onboard') checkOnboardCapture(config.capture, errors)
  return errors
}

/** Onboard capture timing. Optional values are null (maximum duration: until stop; silence timeout: off). */
function checkOnboardCapture(capture, errors) {
  const checks = [
    ['gapTimeMs', 'Gap time'], ['preTimeMs', 'Pre time'], ['postTimeMs', 'Post time'],
    ['maxDurationS', 'Max duration', true], ['silenceTimeoutS', 'Silence timeout', true],
  ]
  checks.forEach(([key, label, isOptional]) => {
    if (isOptional && capture[key] === null) return
    checkRange(capture[key], LIMITS[key], label, errors, `capture.${key}`)
  })
}

/** @returns {number | null} Size of one DMA period in KB, or null while the inputs are not valid. */
export function getDmaPeriodKb(config) {
  const { dmaBufferKb, dmaPeriods } = config
  if (!Number.isInteger(dmaBufferKb) || !Number.isInteger(dmaPeriods) || dmaPeriods < 1) return null
  return dmaBufferKb / dmaPeriods
}

/**
 * @param {object} config Node configuration.
 * @returns {object} A copy of the settings that can be shared between nodes.
 */
export function extractSharedSettings(config) {
  return structuredClone(Object.fromEntries(SHARED_KEYS.map((key) => [key, config[key]])))
}

/**
 * @param {object} config The node's current configuration.
 * @param {object} shared Settings from extractSharedSettings (another node's).
 * @returns {object} The configuration with the shared settings applied; name, description and colour are kept.
 */
export function applySharedSettings(config, shared) {
  return { ...config, ...structuredClone(shared) }
}

/**
 * One line that tells the analyst how a node is set up, e.g. "UART 9600 · 256 MB".
 * @param {object} config Node configuration.
 * @returns {string}
 */
export function summarizeConfig(config) {
  const parts = []
  if (config.capture.enabled) {
    const { protocol, baudRate, clockHz } = config.capture
    parts.push(protocol === 'UART' ? `${protocol} ${baudRate}` : `${protocol} ${formatClock(protocol, clockHz)}`)
  }
  parts.push(`${config.maxCaptureMb} MB`)
  if (config.action.enabled) parts.push('action on')
  return parts.join(' · ')
}
