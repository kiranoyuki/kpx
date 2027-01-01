/**
 * The paper form in English: what each question, answer and page of
 * `questions.ts` reads as, and the reading of any version in either language.
 * The Vietnamese is the clinic's own form and the one that counts; this follows
 * it, question by question. `answers.test.ts` fails when a wording is missing here.
 */

import type { Language } from '../../../shared/errors/catalogue.js'
import { PAGES, RECORDS, type KeptQuestion, type Page, type Question, type QuestionSet } from './questions.js'

/** Its text, its few words, then what the box asks for and the hint, where it has them. */
type Wording = readonly [text: string, short: string, detail?: string, hint?: string]

export const PAGE_TITLES: Readonly<Record<string, string>> = {
  'Sức khoẻ chung và tim mạch': 'General health and heart',
  'Bệnh đang có hoặc từng mắc': 'Illnesses now or in the past',
  'Thuốc và dị ứng': 'Medicines and allergies',
  'Thói quen và tình trạng hiện tại': 'Habits and how you are now',
  'Chăm sóc răng hằng ngày': 'Daily care of your teeth',
  'Răng và nướu': 'Teeth and gums',
  'Khớp hàm và thói quen': 'Jaw and habits',
  'Những lần điều trị trước': 'Earlier dental treatment',
}

/** By what is stored, as the Vietnamese labels are. */
export const LABELS: Readonly<Record<string, string>> = {
  Yes: 'Yes', No: 'No', Unsure: 'Not sure', InPerson: 'I will tell the doctor in person', NotApplicable: 'Does not apply',
  RheumaticFever: 'Rheumatic fever', Asthma: 'Asthma', BloodDisorder: 'Blood disorder', Diabetes: 'Diabetes', RheumatoidArthritis: 'Rheumatoid arthritis', Arthritis: 'Arthritis',
  Tuberculosis: 'Tuberculosis', Syphilis: 'Syphilis', HeartAttack: 'Heart attack', KidneyDisease: 'Kidney disease', ImmuneDisorder: 'Immune system disorder',
  Penicillin: 'Penicillin', Ibuprofen: 'Ibuprofen', Aspirin: 'Aspirin', Codeine: 'Codeine', Acetaminophen: 'Acetaminophen (Paracetamol, Panadol)', Barbiturates: 'Barbiturates (sedatives, sleeping pills)',
  Antibiotics: 'Antibiotics', HeartMedicine: 'Heart medicine', BloodThinner: 'Blood thinner', Nitroglycerin: 'Nitroglycerin (chest pain)', Antihistamine: 'Antihistamine (allergy)',
  Tranquilizers: 'Tranquilizers', OralContraceptive: 'Birth control pill', Insulin: 'Insulin',
  Under6Months: 'Less than 6 months ago', Under1Year: '6 months to 1 year ago', Over1Year: 'More than 1 year ago', Never: 'Never',
}

export const DESCRIBE_EN = 'Please describe'
const NOTE = 'Note'

export const WORDINGS: Readonly<Record<string, Wording>> = {
  m1: ['Do you feel you are in good health?', 'Not in good health', DESCRIBE_EN],
  m2: ['Do you need medical care now, or have you in the past year?', 'Treated in the past year', 'What were you treated for?'],
  m3: ['Are you taking any medicine, including birth control?', 'Taking medicine', 'Names of the medicines'],
  m4: ['Do you have, or have you ever had, any heart or bleeding problem?', 'Heart or bleeding problem', DESCRIBE_EN],
  m5: ['Have you ever been told that you have a heart murmur?', 'Heart murmur', DESCRIBE_EN],
  m6: ['Do you take antibiotics to treat a heart condition?', 'Antibiotics for the heart', DESCRIBE_EN],
  m7: ['Do you have, or have you ever had, high blood pressure?', 'High blood pressure', DESCRIBE_EN],
  m8: ['Have you ever been diagnosed with HIV or AIDS?', 'HIV/AIDS', DESCRIBE_EN],
  m9: ['Do you have hepatitis or any liver disease?', 'Liver disease', DESCRIBE_EN],
  m10: ['Have you ever had any of these?', 'Past illnesses', 'Another illness', 'Rheumatic fever, asthma, blood disorder, diabetes, arthritis, tuberculosis, syphilis, heart attack, kidney disease, immune disorder or another illness.'],
  m11: ['Do you bleed easily?', 'Bleeds easily', NOTE],
  m12: ['Have you ever had a severe or unusual reaction, or an allergy, to any of these medicines?', 'Medicine allergy', undefined, 'Penicillin, Ibuprofen, Aspirin, Codeine, Acetaminophen, Barbiturates.'],
  m13: ['Are you taking any of these medicines?', 'Kinds of medicine taken', 'Another medicine', 'Antibiotics, heart medicine, blood thinner, nitroglycerin, aspirin, antihistamine, tranquilizers, birth control pill, insulin.'],
  m14: ['Do you faint easily?', 'Faints easily', DESCRIBE_EN],
  m15: ['Are you allergic to anything at all?', 'Other allergy', 'Please describe, for example: seafood, latex gloves'],
  m16: ['Have you ever had a nervous breakdown or psychiatric treatment?', 'Nervous breakdown, psychiatric treatment', DESCRIBE_EN],
  m17: ['Are you addicted to alcohol or drugs?', 'Alcohol or drug addiction'],
  m18a: ['Women: Are you pregnant?', 'Pregnant', NOTE],
  m18b: ['Women: Are you breastfeeding?', 'Breastfeeding', NOTE],
  m19: ['Are you in any pain now?', 'In pain', DESCRIBE_EN],
  m20: ['Do you smoke?', 'Smokes', 'How many cigarettes a day?'],
  m21: ['Do you drink alcohol?', 'Drinks alcohol', 'How often?'],
  d1: ['Do you brush your teeth regularly?', 'Does not brush regularly'],
  d2: ['Do you use dental floss?', 'Does not floss'],
  d3: ['Do you use mouthwash?', 'Mouthwash', 'Which one?'],
  d4: ['Do you use any other dental care product at home?', 'Other care product', 'Which one?'],
  d5: ['When did you last see a dentist?', 'Last dental visit'],
  d6: ['Have your teeth hurt or felt uncomfortable lately?', 'Toothache or discomfort', 'Which tooth, and how does it feel?'],
  d7: ['Do your gums bleed?', 'Bleeding gums', DESCRIBE_EN],
  d8: ['Are any of your teeth loose?', 'Loose teeth', DESCRIBE_EN],
  d9: ['Do you wear a full or partial denture?', 'Wears a denture', DESCRIBE_EN],
  d10: ['Have you ever been diagnosed with gum disease?', 'Gum disease', DESCRIBE_EN],
  d11: ['Are your teeth sensitive to heat, cold, sweets or pressure?', 'Sensitive teeth', DESCRIBE_EN],
  d12: ['Does your jaw joint click?', 'Clicking jaw', DESCRIBE_EN],
  d13: ['Do you grind your teeth?', 'Grinds teeth', DESCRIBE_EN],
  d14: ['Do you wear a bite guard?', 'Wears a bite guard', DESCRIBE_EN],
  d15: ['Have you ever had orthodontic treatment?', 'Had orthodontic treatment', DESCRIBE_EN],
  d16: ['Do you have a dry mouth?', 'Dry mouth', DESCRIBE_EN],
  d17: ['Does food get stuck between your teeth?', 'Food gets stuck', DESCRIBE_EN],
  d18: ['Have you had any problem or unpleasant experience with dental treatment before?', 'Unpleasant experience before', DESCRIBE_EN],
  d19: ['Have you felt fear or worry about dental treatment before?', 'Fear or worry', DESCRIBE_EN],
  d20: ['Have you ever needed medical treatment before dental treatment?', 'Needed medical treatment first', DESCRIBE_EN],
  d21: ['Have you ever reacted to the anaesthetic used in dental treatment?', 'Reaction to anaesthetic', DESCRIBE_EN],
  d22: ['Are you happy with your smile?', 'Not happy with their smile', 'What are you not happy with?'],
  d23: ['What would you like to change about your dental health now?', 'Would like to change', DESCRIBE_EN],
}

/** The paper form as it is kept: version 1, with its English. */
export const PAPER: QuestionSet = {
  version: 1,
  pages: PAGES.map((p) => ({
    ...p, titleEn: PAGE_TITLES[p.title] ?? null,
    questions: p.questions.map((q) => {
      const [text = null, short = null, detail = null, hint = null] = WORDINGS[q.id] ?? []
      return { ...q, record: RECORDS[q.id] ?? null, en: { text, short, detail, hint, options: Object.fromEntries(q.options.map((o) => [o.value, LABELS[o.value] ?? o.label])) } }
    }),
  })),
}

/** One question as a reader gets it. What nobody wrote in English is read in Vietnamese. */
function readIn(language: Language, kept: KeptQuestion): Question {
  const { id, number, text, short, hint, choices, opensOn, options, detail, notice, isPrivate, en } = kept
  const same = { id, number, opensOn, notice, isPrivate }
  if (language !== 'en') return { ...same, text, short, hint, choices, options, detail }
  return {
    ...same, text: en.text ?? text, short: en.short ?? en.text ?? short,
    hint: hint === null ? null : (en.hint ?? hint), detail: detail === null ? null : (en.detail ?? detail),
    choices: choices.map((c) => ({ ...c, label: LABELS[c.value] ?? c.label })), options: options.map((o) => ({ ...o, label: en.options[o.value] ?? o.label })),
  }
}

/** The form's pages as the reader's language has them. */
export const pagesIn = (set: QuestionSet, language: Language): readonly Page[] =>
  set.pages.map((p) => ({ part: p.part, title: language === 'en' ? (p.titleEn ?? p.title) : p.title, questions: p.questions.map((q) => readIn(language, q)) }))
