/**
 * Module: NodeConfigureDialog
 * Purpose: Configure one node in three tabs: Settings (name, capture limits,
 *          DMA, keep-alive, colour), Capture and Actions. Capture and Actions
 *          show their options only once they are switched on.
 * Owner: Full Stack team
 */
import { useMemo, useState } from 'react'
import NodeDialog from './NodeDialog.jsx'
import TabBar from '../../../shared/components/TabBar.jsx'
import {
  ACTION_OPTIONS, CAPTURE_OPTIONS, DESCRIPTION_MAX_CHARS, LIMITS, NODE_COLORS,
  getDmaPeriodKb, validateConfig,
} from '../lib/nodeConfig.js'

const TABS = [
  { id: 'settings', label: 'Settings' },
  { id: 'capture', label: 'Capture' },
  { id: 'actions', label: 'Actions' },
]

function Toggle({ id, checked, onChange, label }) {
  return (
    <label className="toggle" htmlFor={id}>
      <input id={id} type="checkbox" role="switch" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span className="toggle-track" aria-hidden="true" />
      {label}
    </label>
  )
}

function SelectField({ id, label, value, options, onChange }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={(event) => onChange(typeof options[0] === 'number' ? Number(event.target.value) : event.target.value)}>
        {options.map((option) => <option key={option} value={option}>{option}</option>)}
      </select>
    </div>
  )
}

function NumberField({ id, label, unit, value, onChange, error, hint }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}{unit ? ` (${unit})` : ''}</label>
      <input id={id} type="number" inputMode="numeric" value={Number.isNaN(value) ? '' : value} aria-invalid={Boolean(error)}
        onChange={(event) => onChange(event.target.value === '' ? NaN : Number(event.target.value))} />
      {error ? <div className="field-error">{error}</div> : hint && <div className="hint">{hint}</div>}
    </div>
  )
}

function Segmented({ label, value, options, onChange }) {
  return (
    <div className="field">
      <label>{label}</label>
      <div className="segmented" role="group" aria-label={label}>
        {options.map((option) => (
          <button key={option} type="button" className={value === option ? 'is-active' : ''} aria-pressed={value === option} onClick={() => onChange(option)}>
            {option}
          </button>
        ))}
      </div>
    </div>
  )
}

/**
 * @param {object} props
 * @param {object} props.node
 * @param {(nodeId: string, config: object) => void} props.onSave
 * @param {() => void} props.onClose
 */
export default function NodeConfigureDialog({ node, onSave, onClose }) {
  const [config, setConfig] = useState(node.config)
  const [tabId, setTabId] = useState('settings')

  const errors = useMemo(() => validateConfig(config), [config])
  const hasErrors = Object.keys(errors).length > 0
  const periodKb = getDmaPeriodKb(config)

  const set = (patch) => setConfig((previous) => ({ ...previous, ...patch }))
  const setCapture = (patch) => setConfig((previous) => ({ ...previous, capture: { ...previous.capture, ...patch } }))
  const setAction = (patch) => setConfig((previous) => ({ ...previous, action: { ...previous.action, ...patch } }))

  const handleApply = () => {
    if (hasErrors) {
      setTabId('settings')
      return
    }
    onSave(node.id, config)
    onClose()
  }

  const { capture, action } = config

  return (
    <NodeDialog
      title={`Configure ${node.config.name || node.id}`}
      subtitle={`${node.role === 'none' ? 'Connected, no role yet' : node.role} · ${node.port} · fw ${node.firmware}`}
      onClose={onClose}
      footer={
        <>
          <span className="modal-note">{hasErrors ? 'Fix the highlighted fields to apply' : 'Only this node is sent a configuration'}</span>
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" onClick={handleApply} disabled={hasErrors && tabId === 'settings'}>Apply</button>
        </>
      }
    >
      <div className="configure-card" style={{ '--node-color': config.color }}>
        <TabBar variant="secondary" tabs={TABS} activeId={tabId} onSelect={setTabId} />

        {tabId === 'settings' && (
          <div className="configure-pane">
            <Toggle id="node-enabled" checked={config.enabled} onChange={(enabled) => set({ enabled })} label="Node enabled" />
            <div className="field-row">
              <div className="field">
                <label htmlFor="node-id">Node ID</label>
                <input id="node-id" type="text" value={node.id} readOnly />
              </div>
              <div className="field">
                <label htmlFor="node-name">Node name</label>
                <input id="node-name" type="text" value={config.name} aria-invalid={Boolean(errors.name)} onChange={(event) => set({ name: event.target.value })} />
                {errors.name && <div className="field-error">{errors.name}</div>}
              </div>
            </div>
            <div className="field">
              <label htmlFor="node-description">Description</label>
              <input id="node-description" type="text" maxLength={DESCRIPTION_MAX_CHARS} value={config.description}
                placeholder="What this node does, e.g. taps the debug UART on header J4" onChange={(event) => set({ description: event.target.value })} />
            </div>

            <h4 className="node-section-title">Capture limits and DMA</h4>
            <div className="field-row">
              <NumberField id="max-capture" label="Max capture size limit" unit={LIMITS.maxCaptureMb.unit} value={config.maxCaptureMb}
                error={errors.maxCaptureMb} hint="The node stops capturing when a session reaches this size."
                onChange={(maxCaptureMb) => set({ maxCaptureMb })} />
              <NumberField id="keep-alive" label="Keep-alive period" unit={LIMITS.keepAliveS.unit} value={config.keepAliveS}
                error={errors.keepAliveS} onChange={(keepAliveS) => set({ keepAliveS })} />
            </div>
            <div className="field-row">
              <NumberField id="dma-buffer" label="DMA buffer size" unit={LIMITS.dmaBufferKb.unit} value={config.dmaBufferKb}
                error={errors.dmaBufferKb} onChange={(dmaBufferKb) => set({ dmaBufferKb })} />
              <NumberField id="dma-periods" label="DMA periods" value={config.dmaPeriods} error={errors.dmaPeriods}
                hint={periodKb !== null && Number.isInteger(periodKb) ? `One period = ${periodKb} KB` : undefined}
                onChange={(dmaPeriods) => set({ dmaPeriods })} />
            </div>

            <div className="field">
              <label>Unique color</label>
              <div className="swatches" role="group" aria-label="Unique color">
                {NODE_COLORS.map((color) => (
                  <button key={color} type="button" className={'swatch' + (config.color === color ? ' is-active' : '')} style={{ background: color }}
                    aria-label={`Color ${color}`} aria-pressed={config.color === color} onClick={() => set({ color })} />
                ))}
              </div>
            </div>
          </div>
        )}

        {tabId === 'capture' && (
          <div className="configure-pane">
            <h4 className="node-section-title">Capture · decode a bus on this node</h4>
            <Toggle id="capture-enabled" checked={capture.enabled} onChange={(enabled) => setCapture({ enabled })} label="Enable capture on this node" />
            {capture.enabled ? (
              <>
              <div className="field-row">
                <Segmented label="Capture source" value={capture.source} options={CAPTURE_OPTIONS.sources} onChange={(source) => setCapture({ source })} />
                <SelectField id="cap-protocol" label="Bus / protocol" value={capture.protocol} options={CAPTURE_OPTIONS.protocols} onChange={(protocol) => setCapture({ protocol })} />
                <SelectField id="cap-baud" label="Baud rate" value={capture.baudRate} options={CAPTURE_OPTIONS.baudRates} onChange={(baudRate) => setCapture({ baudRate })} />
              </div>
              <div className="field-row">
                <SelectField id="cap-data" label="Data bits" value={capture.dataBits} options={CAPTURE_OPTIONS.dataBits} onChange={(dataBits) => setCapture({ dataBits })} />
                <SelectField id="cap-parity" label="Parity" value={capture.parity} options={CAPTURE_OPTIONS.parity} onChange={(parity) => setCapture({ parity })} />
                <SelectField id="cap-stop" label="Stop bits" value={capture.stopBits} options={CAPTURE_OPTIONS.stopBits} onChange={(stopBits) => setCapture({ stopBits })} />
              </div>
              <div className="field-row">
                <SelectField id="cap-flow" label="Flow control" value={capture.flowControl} options={CAPTURE_OPTIONS.flowControl} onChange={(flowControl) => setCapture({ flowControl })} />
                <SelectField id="cap-bit" label="Bit order" value={capture.bitOrder} options={CAPTURE_OPTIONS.bitOrder} onChange={(bitOrder) => setCapture({ bitOrder })} />
                <div className="field" />
              </div>
              </>
            ) : (
              <div className="hint">Switch capture on to choose the bus, baud rate and the other options.</div>
            )}
          </div>
        )}

        {tabId === 'actions' && (
          <div className="configure-pane">
            <h4 className="node-section-title">Actions · what {config.name || node.id} does when the trigger fires</h4>
            <Toggle id="action-enabled" checked={action.enabled} onChange={(enabled) => setAction({ enabled })} label="Enable action on this node" />
            {action.enabled ? (
              <>
              <div className="field-row">
                <SelectField id="act-action" label="Action" value={action.action} options={ACTION_OPTIONS.actions} onChange={(value) => setAction({ action: value })} />
                <SelectField id="act-trigger" label="Trigger" value={action.trigger} options={ACTION_OPTIONS.triggers} onChange={(trigger) => setAction({ trigger })} />
              </div>
              <div className="hint">Fires only when you press the node's Send button.</div>
              <Segmented label="Payload" value={action.payloadMode} options={ACTION_OPTIONS.payloadModes} onChange={(payloadMode) => setAction({ payloadMode })} />
              <div className="field">
                <input type="text" aria-label="Payload" value={action.payload} placeholder={'hex, e.g. 3E 01 00 A5  ·  or ASCII in quotes'}
                  onChange={(event) => setAction({ payload: event.target.value })} />
              </div>
              </>
            ) : (
              <div className="hint">Switch the action on to choose what it does, its trigger and the payload.</div>
            )}
          </div>
        )}
      </div>
    </NodeDialog>
  )
}
