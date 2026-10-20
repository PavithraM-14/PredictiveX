import { describe, expect, it } from 'vitest'
import { ACTIVE, byUrgency, fmtDue, isOverdue, priorityRank } from '../components/workorders'
import { connState, mergeMachine } from '../hooks/useMachineData'

const NOW = 1_800_000_000_000
const live = (over = {}) => ({ predictions: {}, latest: {}, now: NOW, ...over })

describe('machine connection state', () => {
  it('is Online when a reading arrived in the last 30 s (live value wins over the stored one)', () => {
    const m = mergeMachine({ machine_id: 1, last_reading_at: new Date(NOW - 600000).toISOString() },
      live({ latest: { 1: { temperature: { ts: NOW - 5000 } } } }))
    expect(m.online).toBe(true)
    expect(connState(m)).toEqual({ cls: 'on', label: 'Online' })
  })

  it('is Offline (red) when it reported before but is silent for more than 30 s', () => {
    const m = mergeMachine({ machine_id: 2, last_reading_at: new Date(NOW - 120000).toISOString() }, live())
    expect(m.online).toBe(false)
    expect(connState(m)).toEqual({ cls: 'off', label: 'Offline' })
  })

  it('is "Awaiting data" (amber, not a fault) for a new machine that never reported', () => {
    const m = mergeMachine({ machine_id: 3, last_reading_at: null }, live())
    expect(m.awaiting).toBe(true)
    expect(connState(m)).toEqual({ cls: 'warn', label: 'Awaiting data' })
  })

  it('overlays the live prediction on the stored one', () => {
    const m = mergeMachine({ machine_id: 4, risk_level: 'LOW', rul_hours: 90 }, live({ predictions: { 4: { risk_level: 'HIGH', rul_hours: 20, risk_score: 0.8 } } }))
    expect(m.risk_level).toBe('HIGH')
    expect(m.rul_hours).toBe(20)
  })
})

describe('work-order helpers', () => {
  const wo = (over) => ({ status: 'scheduled', priority: 'MEDIUM', scheduled_for: new Date(NOW + 3600000).toISOString(), ...over })

  it('only open work orders can be overdue', () => {
    const past = new Date(NOW - 1000).toISOString()
    expect(isOverdue(wo({ scheduled_for: past }), NOW)).toBe(true)
    expect(isOverdue(wo({ status: 'in_progress', scheduled_for: past }), NOW)).toBe(true)
    expect(isOverdue(wo({ status: 'completed', scheduled_for: past }), NOW)).toBeFalsy()
    expect(isOverdue(wo(), NOW)).toBe(false)
    expect(ACTIVE).toEqual(['scheduled', 'in_progress'])
  })

  it('sorts by priority first, then earliest due date, with no-due-date last', () => {
    const rows = [wo({ id: 'low', priority: 'LOW' }), wo({ id: 'crit-late', priority: 'CRITICAL', scheduled_for: new Date(NOW + 9e6).toISOString() }),
      wo({ id: 'crit-soon', priority: 'CRITICAL', scheduled_for: new Date(NOW + 1e6).toISOString() }), wo({ id: 'crit-none', priority: 'CRITICAL', scheduled_for: null })]
    expect(rows.sort(byUrgency).map((r) => r.id)).toEqual(['crit-soon', 'crit-late', 'crit-none', 'low'])
    expect(priorityRank('HIGH')).toBeGreaterThan(priorityRank('MEDIUM'))
  })

  it('fmtDue shows the full date or "No due date"', () => {
    expect(fmtDue(null)).toBe('No due date')
    expect(fmtDue(new Date(2026, 9, 15, 9, 0).toISOString())).toBe('15 Oct 2026, 09:00')
  })
})
