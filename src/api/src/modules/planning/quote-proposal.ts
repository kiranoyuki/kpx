/**
 * The desk quote for a plan (TT04): computes, stores nothing.
 *
 * "Mở đúng phiên bản kế hoạch bác sĩ đã duyệt" — the desk must know it is
 * quoting the plan the doctor approved. The plan's status travels with the
 * quote and `approved` says whether it is `Active`; the panel refuses to look
 * like a final figure when it is not. Submission and review live in
 * `submit-plan.ts` and `review-plan.ts`; this read only reports their result.
 *
 * A read that makes a financial decision ("what is due today?") goes through
 * domain code, not SQL (`conventions.md` §2): prices, quantities and
 * installments all come from `domain/quote.ts`. "Today" is the clinic's date
 * from the injected clock, never the server's zone (§4).
 *
 * Which procedures: `Proposed` and `Accepted` — the offer and what the patient
 * has agreed to but not yet started (`entities.md`, "Proposal invoice").
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { unprocessable } from '../../shared/errors/AppError.js'
import { clinicDateOf } from '../../shared/time.js'
import {
  computeQuote,
  percentToBasisPoints,
  quantityFor,
  resolveUnitPrice,
  type Installment,
  type PaymentMode,
  type PricingBasis,
} from './domain/quote.js'
import { getPlan, pricesFor, proceduresOf, teethFor } from './planning.repository.js'

const QUOTED = new Set(['Proposed', 'Accepted'])

export interface QuoteProposalInput {
  planId: string
  /** Procedure ids the desk marked as today's items. */
  today: readonly string[]
}

export interface QuoteProposalDeps {
  input: QuoteProposalInput
  tx: Transactor
  clock: Clock
}

export interface QuotedItem {
  procedureId: string
  sequence: number
  service: string
  material: string | null
  status: string
  plannedSessions: number
  today: boolean
  unitPriceVnd: number | null
  quantity: number
  /** True when the basis counts teeth and none are charted yet (S5). */
  quantityAssumed: boolean
  vatBasisPoints: number
  lineTotalVnd: number
  vatVnd: number
  amountVnd: number
  dueTodayVnd: number
}

export interface ProposalQuote {
  planId: string
  planTitle: string
  planStatus: string
  /** The plan is `Active` — the version the doctor approved. */
  approved: boolean
  paymentMode: PaymentMode
  /** Clinic-local date the prices were read for. */
  pricedOn: string
  items: QuotedItem[]
  totalVnd: number
  dueTodayVnd: number
  futureVnd: number
  futureInstallments: Installment[]
}

export function quoteProposal({ input, tx, clock }: QuoteProposalDeps): ProposalQuote {
  const pricedOn = clinicDateOf(clock.now())

  return tx.read((t) => {
    const plan = getPlan(t, input.planId)
    if (plan === undefined) throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'planId')

    const procedures = proceduresOf(t, plan.id).filter((row) => QUOTED.has(row.status))
    const quotedIds = new Set(procedures.map((row) => row.id))
    if (input.today.some((id) => !quotedIds.has(id))) {
      // Only an item on this quote can be today's item.
      throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'today')
    }
    const todaySet = new Set(input.today)

    const prices = pricesFor(t, [...new Set(procedures.map((row) => row.service_category_id))])
    const teeth = teethFor(t, procedures.map((row) => row.id))
    const mode = plan.payment_mode as PaymentMode

    const prepared = procedures.map((row) => {
      const ownPrices = prices
        .filter((price) => price.service_category_id === row.service_category_id)
        .map((price) => ({
          materialOptionId: price.material_option_id,
          unitPriceVnd: price.unit_price,
          effectiveFrom: price.effective_from,
        }))
      const { quantity, assumed } = quantityFor(
        row.pricing_basis as PricingBasis,
        teeth
          .filter((tooth) => tooth.procedure_id === row.id)
          .map((tooth) => ({ toothCode: tooth.tooth_code, surfaces: tooth.surfaces })),
      )
      return {
        row,
        assumed,
        input: {
          procedureId: row.id,
          unitPriceVnd: resolveUnitPrice(ownPrices, row.material_option_id, pricedOn) ?? null,
          quantity,
          vatBasisPoints: percentToBasisPoints(row.vat_rate),
          plannedSessions: row.planned_sessions,
          today: todaySet.has(row.id),
        },
      }
    })

    const quote = computeQuote(
      prepared.map((p) => p.input),
      mode,
    )

    return {
      planId: plan.id,
      planTitle: plan.title,
      planStatus: plan.status,
      approved: plan.status === 'Active',
      paymentMode: mode,
      pricedOn,
      items: prepared.map(({ row, assumed, input: item }, i) => {
        const line = quote.lines[i]
        return {
          procedureId: row.id,
          sequence: row.sequence,
          service: row.service,
          material: row.material,
          status: row.status,
          plannedSessions: row.planned_sessions,
          today: item.today,
          unitPriceVnd: item.unitPriceVnd,
          quantity: item.quantity,
          quantityAssumed: assumed,
          vatBasisPoints: item.vatBasisPoints,
          lineTotalVnd: line?.lineTotalVnd ?? 0,
          vatVnd: line?.vatVnd ?? 0,
          amountVnd: line?.amountVnd ?? 0,
          dueTodayVnd: line?.dueTodayVnd ?? 0,
        }
      }),
      totalVnd: quote.totalVnd,
      dueTodayVnd: quote.dueTodayVnd,
      futureVnd: quote.futureVnd,
      futureInstallments: quote.futureInstallments,
    }
  })
}
