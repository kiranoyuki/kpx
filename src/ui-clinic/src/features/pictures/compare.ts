import { PICTURE_STAGES, type Picture } from './api'

/** What a picture is most likely compared with: the same kind and tooth at another stage, and one of its own record before one of another. */
export function mateOf(p: Picture, all: readonly Picture[]): Picture | undefined {
  const others = all.filter((x) => x.id !== p.id && x.mistake === null).sort((a, b) => Number(b.recordId === p.recordId) - Number(a.recordId === p.recordId))
  const sameTooth = (x: Picture): boolean => x.teeth.some((code) => p.teeth.includes(code)) || (x.teeth.length === 0 && p.teeth.length === 0)
  return others.find((x) => x.type === p.type && x.stage !== p.stage && sameTooth(x)) ?? others.find((x) => x.type === p.type && sameTooth(x)) ?? others.find(sameTooth) ?? others.find((x) => x.type === p.type) ?? others[0]
}

/** The earlier one goes on the left. */
export function inOrder(a: Picture, b: Picture): [Picture, Picture] {
  const place = (p: Picture): number => (p.stage === null ? 0 : PICTURE_STAGES.indexOf(p.stage))
  return (a.takenAt.localeCompare(b.takenAt) || place(a) - place(b) || a.uploadedAt.localeCompare(b.uploadedAt)) <= 0 ? [a, b] : [b, a]
}
