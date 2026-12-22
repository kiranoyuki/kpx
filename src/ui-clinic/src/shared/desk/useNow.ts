/** One-press entries: nothing to fill in, so no dialog. */

import { App } from 'antd'
import { useQueryClient } from '@tanstack/react-query'

import { errorText } from '../forms/fieldErrors'

export function useNow() {
  const queryClient = useQueryClient()
  const { message } = App.useApp()
  return async (work: () => Promise<unknown>, done: string) => {
    try {
      await work()
      await queryClient.invalidateQueries()
      void message.success(done)
    } catch (error) {
      void message.error(errorText(error))
    }
  }
}
