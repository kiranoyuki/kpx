import js from '@eslint/js'
import globals from 'globals'
import tseslint from 'typescript-eslint'

import { noAmbientTime, noAwaitInTransaction } from '../../db/eslint.rules.js'

/**
 * `conventions.md` §2 — the dependency boundary.
 *
 * `shared/` and every `modules/<name>/domain/` directory may import **nothing**:
 * not Kysely, not Fastify, not `better-sqlite3`, not `node:*`, not another
 * module. `domain/` may import `shared/`. That is what makes these files
 * testable with no database, no mocks and no async.
 *
 * The relative patterns cover the only way a file can actually reach another
 * module today (there are no path aliases): `../../<other-module>/…` from a
 * domain file. `../../*` is the module root itself, the same pattern with a
 * globstar is anything below it. `../../../shared/…` is three levels up and
 * deliberately allowed — the dot segment keeps `*` from swallowing it.
 */
const BOUNDARY_MESSAGE =
  'This layer may not import that (conventions.md §2). shared/ and domain/ get ' +
  'plain values passed in; persistence and transport stay outside the boundary.'

// Zod is here because it is HTTP validation: it lives in `.http.ts` and
// `platform/http/`, never in a pure layer (conventions.md §2, "Zod stops at
// the boundary").
const FORBIDDEN_PACKAGES = ['kysely', 'fastify', 'better-sqlite3', 'node:*', 'zod']

const NO_MODULES_MESSAGE =
  'shared/ may not import modules/ (conventions.md §2). The dependency arrow ' +
  'points the other way: modules import shared, never shared importing modules.'

const NO_PLATFORM_MESSAGE =
  'shared/ may not import platform/ (conventions.md §2). platform/ is the ' +
  'Fastify-facing plumbing (auth, error handler, request parsing); it imports ' +
  'shared, never the other way round.'

const NO_CROSS_MODULE_MESSAGE =
  'A domain/ file may not import another module (conventions.md §2). Move the ' +
  'shared rule into shared/, or pass the answer in as a plain value.'

export default tseslint.config(
  {
    ignores: ['dist/**', 'node_modules/**'],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      globals: {
        ...globals.node,
      },
    },
    rules: {
      ...noAwaitInTransaction,
    },
  },
  {
    // Where business logic lives. Ambient time makes a rule untestable (§4).
    files: ['src/shared/**/*.ts', 'src/modules/**/*.ts'],
    rules: {
      ...noAmbientTime,
    },
  },
  {
    // The one module allowed to read the machine clock — that is its whole job.
    files: ['src/shared/clock.ts'],
    rules: {
      // Re-stated rather than switched off: dropping no-restricted-syntax
      // entirely would take the transaction guard with it.
      ...noAwaitInTransaction,
    },
  },
  {
    // The dependency boundary, shared half: no runtime libraries, no node:*, no
    // modules. A shared file is a pure function of its arguments.
    //
    // Tests are exempt: they read SQL fixtures from disk and boot a Fastify
    // instance, and none of that ships. The boundary is about what production
    // code may depend on.
    files: ['src/shared/**/*.ts'],
    ignores: ['src/shared/**/*.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: FORBIDDEN_PACKAGES, message: BOUNDARY_MESSAGE },
            {
              group: ['../modules/*', '../../modules/*', '**/modules/**'],
              message: NO_MODULES_MESSAGE,
            },
            {
              group: ['../platform/*', '../../platform/*', '**/platform/**'],
              message: NO_PLATFORM_MESSAGE,
            },
          ],
        },
      ],
    },
  },
  {
    // platform/ serves every module, so it may not depend on any one of them.
    files: ['src/platform/**/*.ts'],
    ignores: ['src/platform/**/*.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['../modules/*', '../../modules/*', '../../../modules/*', '**/modules/**'],
              message:
                'platform/ may not import modules/ (conventions.md §2). Modules ' +
                'import platform, never the other way round.',
            },
          ],
        },
      ],
    },
  },
  {
    // The dependency boundary, domain half: the same bans, plus every relative
    // import that leaves the module. `../../../shared/…` stays allowed.
    files: ['src/modules/*/domain/**/*.ts'],
    ignores: ['src/modules/*/domain/**/*.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: FORBIDDEN_PACKAGES, message: BOUNDARY_MESSAGE },
            {
              // A glob cannot express this. ESLint matches `group` with the
              // `ignore` package, which collapses leading `..` segments, so
              // `../../*` also matches `../../../shared/…` and would forbid the
              // one import `domain/` is supposed to keep. A regex reads the
              // literal source: `../../` followed by anything except
              // `../shared/`.
              regex: '^\\.\\./\\.\\./(?!\\.\\./shared/)',
              message: NO_CROSS_MODULE_MESSAGE,
            },
          ],
        },
      ],
    },
  },
)
