/**
 * Routes for patients' pictures ("Hình ảnh"), under `/api/clinic`.
 *
 * One request adds one picture: ten films are ten requests, so a bad one leaves the
 * others saved. A picture is corrected or marked as a mistake; there is
 * deliberately no PUT, PATCH or DELETE, as for findings (rule 15).
 */

import type { FastifyInstance } from 'fastify'

import { attributedTo, loginOf } from '../../platform/auth/attribution.js'
import { routeGroup } from '../../platform/auth/permissions.js'
import { idParam } from '../../platform/http/fields.js'
import { parseRequest } from '../../platform/http/request.js'
import { acceptUploads } from '../../platform/http/upload.js'
import { notFound } from '../../shared/errors/AppError.js'
import { addPicture } from './add-picture.js'
import { correctPicture } from './correct-picture.js'
import { MOST_BYTES } from './domain/picture-format.js'
import { getPictureFile, getPictures } from './get-pictures.js'
import { markPictureEnteredInError } from './mark-picture-entered-in-error.js'
import { addPictureBody, markPictureBody, pictureFactsBody, pictureFileQuery, toAddPictureInput, toPictureFacts } from './pictures.http.js'

export const pictureRoutes = routeGroup('clinical', registerPictures)

async function registerPictures(app: FastifyInstance): Promise<void> {
  // Room for the small copy and what is said of it.
  acceptUploads(app, { files: ['file', 'small'], bodyLimit: MOST_BYTES + 2_000_000, tooLarge: 'PICTURE_TOO_LARGE' })

  app.get('/patients/:id/pictures', async (request) => {
    const { id } = parseRequest(idParam, request.params)
    const pictures = getPictures(app.tx, id)
    if (pictures === undefined) throw notFound('NOT_FOUND')
    return pictures
  })

  app.get('/pictures/:id/file', async (request, reply) => {
    const { id } = parseRequest(idParam, request.params)
    const { size } = parseRequest(pictureFileQuery, request.query)
    const file = await getPictureFile({ id, small: size === 'small', files: app.pictures, tx: app.tx })
    if (file === undefined) throw notFound('NOT_FOUND')
    // Never kept by the browser: the clinic's computers are shared.
    return reply
      .headers({ 'Content-Type': file.type, 'Content-Length': file.bytes, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' })
      .send(file.content)
  })

  app.post('/patients/:id/pictures', async (request, reply) => {
    const { id } = parseRequest(idParam, request.params)
    const body = parseRequest(addPictureBody, request.body ?? {})
    const picture = await addPicture({
      input: toAddPictureInput(id, body), files: app.pictures, tx: app.tx, clock: app.clock, ids: app.ids,
      actingUserId: attributedTo(request), uploadedBy: loginOf(request),
    })
    return reply.status(201).send(picture)
  })

  app.post('/pictures/:id/corrections', async (request, reply) => {
    const { id } = parseRequest(idParam, request.params)
    const body = parseRequest(pictureFactsBody, request.body ?? {})
    const picture = correctPicture({ input: { pictureId: id, ...toPictureFacts(body) }, tx: app.tx, clock: app.clock, ids: app.ids, actingUserId: attributedTo(request) })
    return reply.status(201).send(picture)
  })

  app.post('/pictures/:id/entered-in-error', async (request) => {
    const { id } = parseRequest(idParam, request.params)
    const { reason } = parseRequest(markPictureBody, request.body ?? {})
    return markPictureEnteredInError({ input: { pictureId: id, reason }, tx: app.tx, clock: app.clock, ids: app.ids, actingUserId: attributedTo(request) })
  })
}
