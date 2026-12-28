/**
 * A file sent together with what is said of it: `multipart/form-data`, one part
 * `data` (JSON) and the files. The handler gets the JSON's fields with the files
 * beside them, so `parseRequest` and `attributedTo` read it like any other body.
 *
 * Node reads the format itself. It holds the whole body in memory, which is why
 * the limit is required.
 */

import type { FastifyError, FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'

import { badRequest, unprocessable } from '../../shared/errors/AppError.js'
import type { ErrorCode } from '../../shared/errors/catalogue.js'
import { VALIDATION_FAILED_CODE } from './error-handler.js'

export interface UploadedFile {
  name: string
  bytes: Uint8Array
}

/** A part that must be a file. */
export const uploadedFile = z.custom<UploadedFile>((value) => value !== null && typeof value === 'object' && 'bytes' in value && value.bytes instanceof Uint8Array)

/** Lets the routes of this scope take files, each under its own name. `tooLarge` is the refusal of a body over the limit. */
export function acceptUploads(app: FastifyInstance, { files, bodyLimit, tooLarge }: { files: readonly string[]; bodyLimit: number; tooLarge: ErrorCode }): void {
  app.addContentTypeParser('multipart/form-data', { parseAs: 'buffer', bodyLimit }, async (request: FastifyRequest, body: Buffer) => {
    const parts = await new Response(new Uint8Array(body), { headers: { 'content-type': request.headers['content-type'] ?? '' } }).formData().catch(() => undefined)
    const data = asObject(parts?.get('data'))
    if (parts === undefined || data === undefined) throw badRequest(VALIDATION_FAILED_CODE, undefined, 'data')
    const sent = await Promise.all(files.map(async (name): Promise<[string, UploadedFile | undefined]> => {
      const part = parts.get(name)
      return [name, part instanceof File ? { name: part.name, bytes: new Uint8Array(await part.arrayBuffer()) } : undefined]
    }))
    return { ...data, ...Object.fromEntries(sent) }
  })
  app.setErrorHandler((error: FastifyError) => {
    throw error.code === 'FST_ERR_CTP_BODY_TOO_LARGE' ? unprocessable(tooLarge, undefined, files[0]) : error
  })
}

function asObject(text: unknown): object | undefined {
  try {
    const value: unknown = typeof text === 'string' ? JSON.parse(text) : undefined
    return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : undefined
  } catch {
    return undefined
  }
}
