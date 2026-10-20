import { describe, expect, it } from 'vitest'
import { LOCATIONS, MACHINE_TYPES, alertTypeLabel, clampYear, fmtDateTime, fmtNum, fmtRul, riskRank, timeAgo, toIsoLocalInput } from '../services/format'

describe('date helpers', () => {
  it('clampYear cuts a 5-6 digit year back to four digits and leaves valid dates alone', () => {
    expect(clampYear('202222-01-01')).toBe('2022-01-01')
    expect(clampYear('20222-11-30')).toBe('2022-11-30')
    expect(clampYear('2024-02-29')).toBe('2024-02-29')
    expect(clampYear('')).toBe('')
    expect(clampYear(undefined)).toBe('')
  })

  it('fmtDateTime prints an unambiguous "15 Oct 2026, 14:30" and handles bad input', () => {
    expect(fmtDateTime(new Date(2026, 9, 15, 14, 30))).toBe('15 Oct 2026, 14:30')
    expect(fmtDateTime(new Date(2027, 0, 5, 9, 5))).toBe('05 Jan 2027, 09:05')
    expect(fmtDateTime(null)).toBe('—')
    expect(fmtDateTime('not a date')).toBe('—')
  })

  it('toIsoLocalInput zero-pads to the datetime-local format', () => {
    expect(toIsoLocalInput(new Date(2026, 0, 2, 3, 4))).toBe('2026-01-02T03:04')
  })

  it('timeAgo reports never / seconds / minutes / hours / days', () => {
    const now = Date.UTC(2026, 9, 15, 12, 0, 0)
    expect(timeAgo(null, now)).toBe('never')
    expect(timeAgo(now - 2000, now)).toBe('just now')
    expect(timeAgo(now - 30000, now)).toBe('30s ago')
    expect(timeAgo(now - 5 * 60000, now)).toBe('5m ago')
    expect(timeAgo(now - 3 * 3600000, now)).toBe('3h ago')
    expect(timeAgo(now - 2 * 86400000, now)).toBe('2d ago')
  })
})

describe('number and label helpers', () => {
  it('fmtNum shows a dash for missing values', () => {
    expect(fmtNum(3.14159)).toBe('3.14')
    expect(fmtNum(null)).toBe('—')
    expect(fmtNum(NaN)).toBe('—')
  })

  it('fmtRul prints ~hours, and "≥ horizon" when RUL is at the healthy cap', () => {
    expect(fmtRul(47.6, false, 100)).toBe('~48 h')
    expect(fmtRul(100, true, 100)).toBe('≥ 100 h')
    expect(fmtRul(null)).toBe('—')
  })

  it('risk levels are ordered LOW < MEDIUM < HIGH < CRITICAL', () => {
    expect(riskRank('CRITICAL')).toBeGreaterThan(riskRank('HIGH'))
    expect(riskRank('LOW')).toBeLessThan(riskRank('MEDIUM'))
  })

  it('alertTypeLabel turns API codes into readable text', () => {
    expect(alertTypeLabel('abnormal_vibration')).toBe('Abnormal vibration')
  })

  it('machine form option lists are non-empty and have no duplicates', () => {
    const areas = Object.values(LOCATIONS).flat()
    expect(MACHINE_TYPES.length).toBeGreaterThan(5)
    expect(new Set(MACHINE_TYPES).size).toBe(MACHINE_TYPES.length)
    expect(new Set(areas).size).toBe(areas.length)
    expect(MACHINE_TYPES).toContain('Other')
  })
})
