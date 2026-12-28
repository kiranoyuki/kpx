import { describe, expect, it, vi } from 'vitest'

import type { ChartFinding, ConditionType, PatientChart } from '../src/features/clinical/api'
import { changing, lineOf } from '../src/features/clinical/exam'
import { saveExam, saveRecord } from '../src/features/clinical/saveExam'
import { ApiError } from '../src/shared/api/client'

const type: ConditionType = { value: 'Mobility', name: 'Lung lay', badge: 'LL', group: 'Tooth', layer: 'Care', bySurface: false, drawing: null, usualWork: null, searchWords: null, offered: true }
const fresh = (code: string): ChartFinding => lineOf(`${code}-Mobility`, code, type)
const onRecord: ChartFinding = { ...lineOf('f1', '16', type), note: 'Since May' }
const chart: PatientChart = { personId: 'u', patientId: 'p', patientName: 'Ngọc', openVisit: null, record: null, records: [], away: null, findings: [onRecord], procedures: [], procedureTeeth: [] }
const save = (lines: ChartFinding[], post: (path: string, body: object) => Promise<unknown>) => saveExam({ personId: 'u', on: 'cr1', chart, lines, doneBy: 'u-doc01', post })
const refusal = (code: string, field?: string) => new ApiError(code, 'No.', 422, field)

describe('saving an exam', () => {
  it('sends new lines together, and each change to its own line', async () => {
    const post = vi.fn(() => Promise.resolve())
    const lines = [fresh('26'), { ...changing(onRecord), note: 'Since June ' }, fresh('27')]
    const { saved, refused } = await save(lines, post)
    expect(post.mock.calls).toEqual([
      ['/patients/u/findings', { doneBy: 'u-doc01', recordId: 'cr1', findings: [expect.objectContaining({ toothCode: '26' }), expect.objectContaining({ toothCode: '27' })] }],
      ['/findings/f1/corrections', expect.objectContaining({ doneBy: 'u-doc01', toothCode: '16', note: 'Since June' })],
    ])
    expect([...saved]).toHaveLength(3)
    expect(refused.size).toBe(0)
  })

  it('leaves out the one refused and saves the others', async () => {
    const no = refusal('FINDING_SURFACES_INVALID', 'findings.1.surfaces')
    const post = vi.fn((path: string) => Promise.resolve(path)).mockRejectedValueOnce(no)
    const lines = [fresh('26'), fresh('27'), fresh('28'), { ...changing(onRecord), grade: 2 }]
    const { saved, refused } = await save(lines, post)
    expect([...saved]).toEqual([lines[0], lines[2], lines[3]])
    expect([...refused]).toEqual([[lines[1], no]])
    expect(post).toHaveBeenCalledTimes(3)
  })

  it('keeps everything when nothing gets through', async () => {
    const down = new ApiError('NETWORK_ERROR', 'Down')
    const lines = [fresh('26'), fresh('27'), { ...changing(onRecord), grade: 2 }]
    const { saved, refused } = await save(lines, () => Promise.reject(down))
    expect(saved.size).toBe(0)
    expect([...refused.keys()]).toEqual(lines)
  })

  it('a note cleared is sent as none, and one with only a space more is not sent', async () => {
    const post = vi.fn(() => Promise.resolve())
    await save([{ ...changing(onRecord), note: null }], post)
    expect(post).toHaveBeenLastCalledWith('/findings/f1/corrections', expect.objectContaining({ note: null }))
    const { saved } = await save([{ ...changing(onRecord), note: 'Since May ' }], post)
    expect(saved.size).toBe(1)
    expect(post).toHaveBeenCalledTimes(1)
  })
})

describe('saving a new clinical record', () => {
  const open = (lines: ChartFinding[], post: (path: string, body: object) => Promise<unknown>, on: string | null = 'cr1') => saveRecord({ personId: 'u', on, lines, doneBy: 'u-doc01', post })

  it('is one entry, says which record it takes over from, and may have nothing on it', async () => {
    const post = vi.fn(() => Promise.resolve())
    expect(await open([fresh('26'), fresh('27')], post)).toBeUndefined()
    expect(await open([], post, null)).toBeUndefined()
    expect(post.mock.calls).toEqual([
      ['/patients/u/clinical-records', { doneBy: 'u-doc01', replaces: 'cr1', findings: [expect.objectContaining({ toothCode: '26' }), expect.objectContaining({ toothCode: '27' })] }],
      ['/patients/u/clinical-records', { doneBy: 'u-doc01', replaces: null, findings: [] }],
    ])
  })

  it('is not saved in part: one line refused keeps the others back, and says which it was', async () => {
    const no = refusal('FINDING_SURFACES_INVALID', 'findings.1.surfaces')
    const post = vi.fn(() => Promise.reject(no))
    const lines = [fresh('26'), fresh('27')]
    expect(await open(lines, post)).toEqual({ error: no, about: lines[1] })
    expect(post).toHaveBeenCalledTimes(1)
    const later = refusal('RECORD_NOT_IN_USE', 'replaces')
    expect(await open(lines, () => Promise.reject(later))).toEqual({ error: later, about: undefined })
  })
})
