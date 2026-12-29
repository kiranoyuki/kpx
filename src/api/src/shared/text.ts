/** Lower case, no diacritics, single spaces: "boc rang su" is "Bọc  răng sứ". For finding and comparing, never for showing. */
export const plain = (text: string): string =>
  text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/\s+/g, ' ').trim()
