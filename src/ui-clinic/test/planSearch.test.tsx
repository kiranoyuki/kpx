import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { PlanSearch } from '../src/features/planning/PlanSearch'

const box = () => screen.getByRole<HTMLInputElement>('searchbox')
const type = (value: string) => fireEvent.change(box(), { target: { value } })
const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms) })

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { cleanup(); vi.useRealTimers() })

describe('the plan search box', () => {
  it('asks once, when the typing pauses, without the spaces around it', () => {
    const onSearch = vi.fn()
    render(<PlanSearch value="" label="Search" onSearch={onSearch} />)
    type('tu')
    wait(100)
    type('tuan ')
    wait(249)
    expect(onSearch).not.toHaveBeenCalled()
    wait(1)
    expect(onSearch.mock.calls).toEqual([['tuan']])
  })

  it('its own answer coming back does not undo what was typed since', () => {
    const { rerender } = render(<PlanSearch value="" label="Search" onSearch={vi.fn()} />)
    type('tua')
    wait(250)
    type('tuan')
    rerender(<PlanSearch value="tua" label="Search" onSearch={vi.fn()} />)
    expect(box().value).toBe('tuan')
  })

  it('asks nothing once a plan or a tab was pressed; if the list stays, it asks then', () => {
    const [before, after] = [vi.fn(), vi.fn()]
    const { rerender } = render(<PlanSearch value="" label="Search" onSearch={before} />)
    type('tuan')
    wait(249)
    window.history.pushState(null, '', '/plans?status=Active')
    wait(250)
    expect(before).not.toHaveBeenCalled()
    rerender(<PlanSearch value="" label="Search" onSearch={after} />)
    wait(250)
    expect(after.mock.calls).toEqual([['tuan']])
    window.history.replaceState(null, '', '/')
  })

  it('follows the address when something else changes it, and asks nothing', () => {
    const onSearch = vi.fn()
    const { rerender } = render(<PlanSearch value="tuan" label="Search" onSearch={onSearch} />)
    rerender(<PlanSearch value="" label="Search" onSearch={onSearch} />)
    expect(box().value).toBe('')
    wait(1000)
    expect(onSearch).not.toHaveBeenCalled()
  })
})
