import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, expect, it } from 'vitest'

import { reloadThen } from '../src/shared/desk/reload'

afterEach(cleanup)

/** What the page says each time it changes while the window is open. */
let said: string[] = []
let finish: Array<() => void> = []
let round = 0

function Page({ client }: { client: QueryClient }) {
  const [open, setOpen] = useState(true)
  const answer = (name: string) => () => new Promise<string>((done) => { const n = round; if (n === 0) done(`${name} old`); else finish.push(() => done(`${name} new`)) })
  const a = useQuery({ queryKey: ['a'], queryFn: answer('a') }).data
  const b = useQuery({ queryKey: ['b'], queryFn: answer('b') }).data
  const now = `${open ? 'window, ' : ''}${String(a)}, ${String(b)}`
  if (said.at(-1) !== now) said.push(now)
  return <><p>{now}</p><button type="button" onClick={() => void reloadThen(client, () => setOpen(false))}>Save</button></>
}

it('changes the page once, as the window closes, however the answers come in', async () => {
  const client = new QueryClient()
  render(<QueryClientProvider client={client}><Page client={client} /></QueryClientProvider>)
  await screen.findByText('window, a old, b old')
  said = []
  round = 1
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await new Promise((r) => setTimeout(r, 5))
    finish[0]?.()
    await new Promise((r) => setTimeout(r, 30))
    finish[1]?.()
    await new Promise((r) => setTimeout(r, 5))
  })
  expect(screen.getByText('a new, b new')).toBeInTheDocument()
  expect(said).toEqual(['a new, b new'])

  // From then on an answer is shown as it comes, as everywhere else.
  finish = []
  act(() => { client.setQueryData(['a'], 'a later') })
  expect(await screen.findByText('a later, b new')).toBeInTheDocument()
})
