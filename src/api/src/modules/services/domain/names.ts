/**
 * A service has the one name the clinic gave it, except KPX's own from before:
 * those are in English, with the Vietnamese name opening the description,
 * "Khám và tư vấn — examination, …". Of them only the consultation is left on the
 * list. What the clinic sees and renames is the Vietnamese one. Pure.
 */

const DASH = ' — '

export function vietnameseName(description: string | null): string | null {
  const name = description?.split(DASH)[0]?.trim()
  return name === undefined || name === '' || name === description ? null : name
}

interface Named { name: string; description: string | null }

export const shownName = (row: Named): string => vietnameseName(row.description) ?? row.name

/** The column to write so that `name` is what is shown. */
export function withName(row: Named, name: string): Partial<Named> {
  if (row.description === null || vietnameseName(row.description) === null) return { name }
  // The dash is what ends the name.
  return { description: name.replaceAll(DASH, ' - ') + row.description.slice(row.description.indexOf(DASH)) }
}
