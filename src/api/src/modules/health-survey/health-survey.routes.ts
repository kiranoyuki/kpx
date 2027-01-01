/**
 * The health survey's two sides: staff write its questions, open it and read it, under `/api/clinic`; the
 * patient fills it in and signs it, under `/api/public`, where the code in the
 * link is what lets them in.
 */

import type { FastifyInstance, FastifyRequest } from 'fastify'

import { attributedTo } from '../../platform/auth/attribution.js'
import { routeGroup } from '../../platform/auth/permissions.js'
import { idParam } from '../../platform/http/fields.js'
import { languageFrom } from '../../platform/http/language.js'
import { rateLimit } from '../../platform/http/rate-limit.js'
import { parseRequest } from '../../platform/http/request.js'
import { getSurveyForm, saveAnswers } from './fill-survey.js'
import { applyQuestions, readQuestions } from './health-questions.js'
import { answersBody, codeParam, questionsBody, signBody, toApplyQuestionsInput, toSignSurveyInput } from './health-survey.http.js'
import { openSurvey } from './open-survey.js'
import { readForm, readSurvey } from './read-survey.js'
import { reviewSurvey } from './review-survey.js'
import { signSurvey } from './sign-survey.js'

/** Both apps say which language they are in. */
const languageOf = (request: FastifyRequest) => languageFrom(request.headers['accept-language'])

export const healthSurveyRoutes = routeGroup('people', async (app) => {
  app.post('/patients/:id/health-survey', async (request) => {
    const { id } = parseRequest(idParam, request.params)
    return openSurvey({ personId: id, tx: app.tx, clock: app.clock, ids: app.ids, staffId: attributedTo(request) })
  })

  app.get('/patients/:id/health-survey', async (request, reply) => {
    void reply.header('Vary', 'Accept-Language')
    return readSurvey(app.tx, app.clock, parseRequest(idParam, request.params).id, languageOf(request))
  })

  app.get('/health-questions', async () => readQuestions(app.tx))

  app.post('/health-questions', async (request) =>
    applyQuestions({ input: toApplyQuestionsInput(parseRequest(questionsBody, request.body)), tx: app.tx, clock: app.clock, staffId: attributedTo(request) }))

  app.get('/health-surveys/:id', async (request, reply) => {
    void reply.header('Vary', 'Accept-Language')
    return readForm(app.tx, parseRequest(idParam, request.params).id, languageOf(request))
  })

  app.post('/health-surveys/:id/review', async (request) =>
    reviewSurvey({ id: parseRequest(idParam, request.params).id, tx: app.tx, clock: app.clock, staffId: attributedTo(request) }))
})

export async function healthSurveyPublicRoutes(app: FastifyInstance): Promise<void> {
  // Every patient on the clinic's Wi-Fi is one address, and one form is about a
  // dozen requests. The code is what keeps strangers out; this only stops a flood.
  app.addHook('onRequest', rateLimit({ limit: 600, windowMs: 15 * 60 * 1000, clock: app.clock }))

  app.get('/health-surveys/:code', async (request, reply) => {
    const { code } = parseRequest(codeParam, request.params)
    void reply.header('Cache-Control', 'no-store')
    return getSurveyForm(app.tx, app.clock, code, languageOf(request))
  })

  app.post('/health-surveys/:code/answers', async (request) => {
    const { code } = parseRequest(codeParam, request.params)
    return saveAnswers({ code, answers: parseRequest(answersBody, request.body).answers, tx: app.tx, clock: app.clock })
  })

  app.post('/health-surveys/:code/sign', async (request) => {
    const { code } = parseRequest(codeParam, request.params)
    return signSurvey({ code, input: toSignSurveyInput(parseRequest(signBody, request.body), languageOf(request)), tx: app.tx, clock: app.clock, ids: app.ids })
  })
}
