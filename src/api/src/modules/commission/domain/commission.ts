/**
 * Which commission rule applies, and what it pays (slice S19). Pure.
 *
 * The precedence lives here and nowhere else (`api-plan.md` §2, "the one rule
 * to port with care"): most specific first, as module 8's header sets it out.
 *   1. this staff member's contract rate for this service category
 *   2. the role's rate for this service category
 *   3. the role's catch-all, no category
 * Within a tier, the rate most recently in force wins. A staff-specific rate
 * with no category is not a tier the schema names, so it never applies.
 */

export interface RuleRow {
  id: string
  role: string
  staff_id: string | null
  service_category_id: string | null
  commission_type: 'Percentage' | 'FixedAmount' | string
  commission_value: number
  effective_from: string
}

function tierOf(rule: RuleRow, staffId: string, categoryId: string): number | null {
  if (rule.staff_id === staffId && rule.service_category_id === categoryId) return 1
  if (rule.staff_id === null && rule.service_category_id === categoryId) return 2
  if (rule.staff_id === null && rule.service_category_id === null) return 3
  return null
}

/** The rule that applies to `staffId` for work in `categoryId`, among the role's rules already in force. */
export function applicableRule(rules: readonly RuleRow[], staffId: string, categoryId: string): RuleRow | undefined {
  return rules
    .flatMap((rule) => {
      const tier = tierOf(rule, staffId, categoryId)
      return tier === null ? [] : [{ rule, tier }]
    })
    .sort((a, b) => a.tier - b.tier || (a.rule.effective_from < b.rule.effective_from ? 1 : a.rule.effective_from > b.rule.effective_from ? -1 : 0))[0]?.rule
}

/** What a rule pays on a base, in whole đồng: a percentage is rounded half up. */
export function amountFor(rule: Pick<RuleRow, 'commission_type' | 'commission_value'>, baseVnd: number): number {
  const value = Number(rule.commission_value)
  return rule.commission_type === 'Percentage' ? Math.round((baseVnd * value) / 100) : value
}
