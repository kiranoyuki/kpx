/**
 * Where patients' pictures are kept: one folder, beside the database unless
 * `PICTURES_PATH` says otherwise. The database holds a file's name and nothing of
 * what is in it, so the folder needs a backup of its own (`deploy/README.md`).
 *
 * A picture can have a small copy next to it, for a page that shows many. All of
 * this waits for the disk, so none of it is ever called inside a `write()`.
 */

import { mkdir, open, rm, writeFile } from 'node:fs/promises'
import { basename, join, parse } from 'node:path'
import type { Readable } from 'node:stream'

export interface StoredFile {
  bytes: number
  content: Readable
  /** It is the small copy, always a JPG. */
  isSmall: boolean
}

export interface PictureFiles {
  save: (name: string, bytes: Uint8Array, small?: Uint8Array) => Promise<void>
  /** The picture, or its small copy if it has one. Undefined when the file is not there. */
  read: (name: string, small?: boolean) => Promise<StoredFile | undefined>
  remove: (name: string) => Promise<void>
}

export function createPictureFiles(folder: string): PictureFiles {
  const pathOf = (name: string): string => {
    if (name !== basename(name)) throw new Error('a picture is a file in the folder, never a path')
    return join(folder, name)
  }
  const smallOf = (name: string): string => pathOf(`${parse(name).name}.small.jpg`)
  const openAt = async (path: string, isSmall: boolean): Promise<StoredFile | undefined> => {
    try {
      const file = await open(path)
      return { bytes: (await file.stat()).size, content: file.createReadStream(), isSmall }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
      throw error
    }
  }

  return {
    async save(name, bytes, small) {
      await mkdir(folder, { recursive: true })
      // `wx`: never over a picture that is there. `flush`: on the disk before its row is.
      await writeFile(pathOf(name), bytes, { flag: 'wx', flush: true })
      if (small !== undefined) await writeFile(smallOf(name), small, { flag: 'wx' })
    },
    read: async (name, small = false) => (small ? await openAt(smallOf(name), true) : undefined) ?? openAt(pathOf(name), false),
    async remove(name) {
      await rm(smallOf(name), { force: true })
      await rm(pathOf(name), { force: true })
    },
  }
}
