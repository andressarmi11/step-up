# Graph Report - step-up  (2026-10-08)

## Corpus Check
- 472 files · ~467,716 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 47 file(s) not represented in the graph (top: (none) 15, .xml 7, .plist 4)

## Summary
- 3148 nodes · 8842 edges · 168 communities (136 shown, 32 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 350 edges (avg confidence: 0.91)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `b11f8f72`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- periodAggregate.ts
- review.test.ts
- types.dart
- send-reminders/index.ts
- ReminderRuleEditor.tsx
- dashboard_screen.dart
- isSupabaseConfigured
- syncService.ts
- translate
- language.tsx
- formatMoney
- build-shortcuts.mjs
- e2e/fixtures.ts
- xlsxRows.ts
- useBreakpoint
- parseISO
- mappers.ts
- supabase/shared.ts
- SignInScreen.tsx
- HelpMeSaveScreen.tsx
- DashboardScreen.tsx
- plan.ts
- TransactionForm.tsx
- db.ts
- period.ts
- shared/balance.ts
- pushText.gen.js
- TransactionsScreen.tsx
- SharedScreen.tsx
- quincena.dart
- PaymentMethod
- format.dart
- Forms.tsx
- ingest/index.ts
- dates.dart
- package:flutter_test/flutter_test.dart
- OnboardingScreen.tsx
- materialize.ts
- NotificationsSection.tsx
- local_repository.dart
- useInboxReview
- Tarjetas de crédito múltiples, con cupo y disponible
- react
- chartLayout.ts
- tokens.dart
- parse.ts
- tombstones.dart
- AnalyticsScreen.tsx
- AppLayout.tsx
- .application
- @playwright/test
- getSupabase
- compilerOptions
- balance.dart
- domain/types.ts
- Visual & UX Overhaul (Mobile) — Design Spec
- Id
- NavBarSection.tsx
- demo_data.dart
- package.json
- cycle.dart
- TransactionsScreen
- fxRates.ts
- useT
- ExpenseForm
- Plan de acción y diffs
- status.ts
- InstallShortcuts.tsx
- expansion.dart
- main.dart
- 56-shared-accounts.spec.ts
- month_flow.dart
- devDependencies
- Step up — Rediseño v4 (oscuro, minimalista)
- scripts
- Financial logic — how every number is calculated
- generar-iconos.mjs
- bankSms.ts
- numbers.ts
- compareISO
- compilerOptions
- 13-account-isolation.spec.ts
- 48-english-everywhere.spec.ts
- dependencies
- useShared.ts
- 12-multi-select.spec.ts
- db.dart
- local_repository_test.dart
- usePlanDraft.ts
- useTurnstile
- 44-logout-clear-local.spec.ts
- BrandPanel.tsx
- useCloudSync.ts
- pushText.ts
- 55-analytics-desktop.spec.ts
- Changelog
- 17-dictation.spec.ts
- 18-card-charges-when-paid.spec.ts
- DashboardScreen
- Architecture
- switchLanguage
- Compras diferidas a N cuotas
- FlutterActivity
- generatedpluginregistrant
- Parte B · Ayúdame a ahorrar
- Step up — Presupuestos (Tope y Meta) + Ayúdame a ahorrar
- ErrorBoundary
- Automating with iOS Shortcuts
- pushSw.test.ts
- 28-cloud-sync-two-browsers.spec.ts
- README.md
- Deployment — from your computer to your iPhone
- Activation guide (for whoever administers the project)
- User manual
- [1.12.1] — 2026-10-08
- Account and sync
- iphone-preview.mjs
- csv
- io
- schedule.ts
- Contributing (the project's style guide)
- Auditoría de costos — Step up
- json
- math
- [1.4.0] — 2026-09-30
- os
- pathlib
- re
- PasswordStrength
- sys
- Testing
- Step up — native app (Flutter)
- [0.4.0] — Phases 15 to 17: E2E, deployment and final documentation
- BigAmount.tsx
- Redesign v4, phase 2: navigation
- Cost audit: C1, C2, C3
- [1.3.0] — Scheduling by voice, flexible budgets and recurring items
- Redesign v4, phase 1: foundations
- Redesign v4, phase 5: Análisis
- Step Up — notes for Claude
- Security policy
- [1.10.0] — 2026-10-07
- [1.17.0] — 2026-10-09
- [1.4.1] — 2026-10-01
- [1.5.0] — 2026-10-01
- [1.7.0] — 2026-10-03
- nowISO
- collections
- [1.7.1] — 2026-10-03
- LaunchImage.imageset/README.md
- TransactionForm
- datetime
- Step up — Cuentas compartidas
- [0.3.0] — Phases 3 to 12: complete local-first MVP
- inbox.ts
- argparse
- Project context
- Native app (Flutter) and iPhone emulator — status and decision
- [1.15.0] — 2026-10-08
- [1.16.1] — 2026-10-09
- SKILLS.md

## God Nodes (most connected - your core abstractions)
1. `useT()` - 179 edges
2. `fill()` - 124 edges
3. `formatMoney()` - 93 edges
4. `Transaction` - 86 edges
5. `react` - 84 edges
6. `vitest` - 80 edges
7. `getSupabase()` - 57 edges
8. `parseISO()` - 57 edges
9. `todayISO()` - 55 edges
10. `test` - 49 edges

## Surprising Connections (you probably didn't know these)
- `Tests` --references--> `switchLanguage()`  [INFERRED]
  CHANGELOG.md → e2e/fixtures.ts
- `Added` --references--> `useBreakpoint()`  [INFERRED]
  CHANGELOG.md → src/app/useBreakpoint.ts
- `Ajustes` --references--> `useTheme()`  [INFERRED]
  docs/superpowers/specs/2026-09-17-visual-ux-overhaul-mobile-design.md → src/app/useTheme.ts
- `5. Nuevo gasto / ingreso (`TransactionForm.tsx`)` --references--> `MoreOptions()`  [INFERRED]
  docs/rediseno/REDISENO.md → src/components/ui/MoreOptions.tsx
- `Changed` --references--> `Screen()`  [INFERRED]
  CHANGELOG.md → src/components/ui/Screen.tsx

## Import Cycles
- 4-file cycle: `src/data/local/localRepository.ts -> src/data/sync/useCloudSync.ts -> src/data/sync/syncService.ts -> src/data/sync/shared.ts -> src/data/local/localRepository.ts`

## Communities (168 total, 32 thin omitted)

### Community 0 - "periodAggregate.ts"
Cohesion: 0.08
Nodes (44): A. The bug this spec inherits, B. Granularity, D. Tests, Filters by type and status, and granularity in Analytics, Out of scope, The function already exists, What's wanted, setMonthNames() (+36 more)

### Community 1 - "review.test.ts"
Cohesion: 0.14
Nodes (22): InboxEntry, TransactionSource, TransactionType, InboxContextValue, bankFromText(), BANKS, buildDraft(), bulkable() (+14 more)

### Community 2 - "types.dart"
Cohesion: 0.03
Nodes (75): bool get, debit,
  credit,
  cash,, expense,
  income,, Frequency, Id, int?, IsoDate get, amount (+67 more)

### Community 3 - "send-reminders/index.ts"
Cohesion: 0.30
Nodes (10): ReminderRow, SubscriptionRow, TransactionRow, chunk(), CLAIMABLE_STATUS, dueWindow(), LIMITS, mapWithLimit() (+2 more)

### Community 4 - "ReminderRuleEditor.tsx"
Cohesion: 0.13
Nodes (25): ref_react_dom_server, DEFAULT_REMINDER_TIME, parseHHMM(), ReminderRule, card, groupTitle, ReminderRuleEditor(), ReminderRuleEditorProps (+17 more)

### Community 5 - "dashboard_screen.dart"
Cohesion: 0.04
Nodes (57): Category?, Color, ../../domain/quincena/balance.dart, ../../domain/quincena/quincena.dart, ../../domain/totals/month_flow.dart, acento, activa, balance (+49 more)

### Community 6 - "isSupabaseConfigured"
Cohesion: 0.13
Nodes (22): @supabase/supabase-js, daysBetween(), navItems(), SHARED_ITEM, Sidebar(), anonKey, isSupabaseConfigured(), IMPORTANT: getSupabase() is async on purpose. @supabase/supabase-js (+14 more)

### Community 7 - "syncService.ts"
Cohesion: 0.06
Nodes (55): Hallazgos, deleteWithTombstone(), applyRemoteDeletions(), DeletionRow, listRemoteTombstoneIds(), listRemoteTombstonesSince(), saveRemoteTombstones(), categoryToRow() (+47 more)

### Community 8 - "translate"
Cohesion: 0.22
Nodes (15): LazyFallback(), currentUserId(), currentUserId(), removePushSubscription(), savePushSubscription(), NotificationsSection(), PushState, usePushNotifications() (+7 more)

### Community 9 - "language.tsx"
Cohesion: 0.05
Nodes (78): Changed, 10. Checklist, 12. Plan de trabajo por fases, react-router-dom, @tabler/icons-react, Props, AnalyticsScreen, BAR (+70 more)

### Community 10 - "formatMoney"
Cohesion: 0.14
Nodes (33): Listener, listeners, showToast(), answerInvite(), deleteExpense(), leaveGroup(), stopRecurring(), memberName() (+25 more)

### Community 11 - "build-shortcuts.mjs"
Cohesion: 0.11
Nodes (15): ref_node_crypto, base, dictated, dictation, dictationEncoded, dictationKey, esc(), output() (+7 more)

### Community 12 - "e2e/fixtures.ts"
Cohesion: 0.12
Nodes (5): completeOnboarding(), e2e_fixtures_expect, test, toggle(), confirm()

### Community 13 - "xlsxRows.ts"
Cohesion: 0.05
Nodes (54): A. The library, B. `download()` has to accept binary, C. The seven sheets, D. Where it's triggered, E. Tests, Export to Excel (.xlsx), Formatting rules, Lazy loading, mandatory (+46 more)

### Community 14 - "useBreakpoint"
Cohesion: 0.16
Nodes (17): MovimientosRoute(), Breakpoint, breakpointFor(), DESKTOP_MIN, QUERIES, snapshot(), subscribe(), TABLET_MIN (+9 more)

### Community 15 - "parseISO"
Cohesion: 0.14
Nodes (34): arrowStyle, MiniCalendar(), relativeDayLabel(), relativeDate(), defaultRange(), withinHorizon(), calculateCreditCardCycle(), CreditCardCycle (+26 more)

### Community 16 - "mappers.ts"
Cohesion: 0.11
Nodes (37): listRemoteBudgets(), missingColumn(), saveRemoteBudgets(), budgetFromRow(), BudgetRow, budgetRowWithoutKind(), budgetToRow(), categoryFromRow() (+29 more)

### Community 17 - "supabase/shared.ts"
Cohesion: 0.10
Nodes (35): addExpense(), arr(), asType(), createGroup(), expense(), GROUP_TYPES, inviteContact(), InvitePreview (+27 more)

### Community 18 - "SignInScreen.tsx"
Cohesion: 0.16
Nodes (14): ACCOUNT_DELETED_KEY, forgetAccountDeleted(), forgetSignedOutEmail(), readAccountDeleted(), readSignedOutEmail(), SIGNED_OUT_EMAIL_KEY, appUrl(), bareInput (+6 more)

### Community 19 - "HelpMeSaveScreen.tsx"
Cohesion: 0.06
Nodes (68): deletePlan(), savePlan(), SavingsPlanUnit, shortAmount(), Block, documentsFor(), EN, ES (+60 more)

### Community 20 - "DashboardScreen.tsx"
Cohesion: 0.14
Nodes (25): 3. Inicio (`src/features/dashboard/DashboardScreen.tsx`), consumeSearchFocus(), onSearchFocusRequest(), SEARCH_INPUT_ID, seedDemoTransactions(), ensureMonthMaterialized(), unpaidBalances(), chargeDate() (+17 more)

### Community 21 - "plan.ts"
Cohesion: 0.10
Nodes (34): allocate(), allOf(), CategoryStats, conceptTotals(), Ctx, effortOf(), EMPTY, FIXED_IDS (+26 more)

### Community 22 - "TransactionForm.tsx"
Cohesion: 0.08
Nodes (38): CurrencyChips(), Field(), FieldGroup(), labelStyle, MethodPicker(), TYPE_KEY, TYPE_ORDER, MonthChip (+30 more)

### Community 23 - "db.ts"
Cohesion: 0.07
Nodes (25): Data model, Recurring items: rule vs. instance (`domain/recurring/expansion.ts`), 11. Pendiente: lo que la app todavía NO tiene, 9b. Moneda y método por movimiento (nuevo), DB_NAME, MyFinanceDB, Repository, RowMeta (+17 more)

### Community 24 - "period.ts"
Cohesion: 0.12
Nodes (31): calculateMonthBalance(), calculatePeriodBalance(), MonthBalance, PeriodBalance, cardPurchase(), tx(), calculatePeriod(), DEFAULT_PAY_DAYS (+23 more)

### Community 25 - "shared/balance.ts"
Cohesion: 0.14
Nodes (29): byDateThenCreated(), canLeave(), coveredDebts(), groupNet(), myBalances(), others(), pairBalance(), Receivable (+21 more)

### Community 26 - "pushText.gen.js"
Cohesion: 0.12
Nodes (31): DATE_DAY, DATE_MONTH_NAME, DATE_NEXT_MONTH, addDays(), bankConcept(), clampDay(), cleanMerchant(), contains() (+23 more)

### Community 27 - "TransactionsScreen.tsx"
Cohesion: 0.08
Nodes (27): 9g. Escritorio y tablet (responsive), QuickActionSheet(), FOCUSABLES, useDialogo(), onKeyDown(), visibleNodes(), BackupPreview, ParseResult (+19 more)

### Community 28 - "SharedScreen.tsx"
Cohesion: 0.15
Nodes (24): FormShell(), GroupHeader(), SharedHomeCard(), Totals(), BottomCta(), DesktopShared(), EmptyPanel(), homeLine() (+16 more)

### Community 29 - "quincena.dart"
Cohesion: 0.07
Nodes (28): a, aNext, aThis, b, bThis, calculateQuincena, day, end (+20 more)

### Community 30 - "PaymentMethod"
Cohesion: 0.16
Nodes (14): AvailableCredit, calculateAvailableCredit(), UnpaidBalance, usesCredit(), CardCycles, CreditCycleGroup, groupByCard(), describeDate() (+6 more)

### Community 31 - "format.dart"
Cohesion: 0.07
Nodes (27): Map, abs, _agrupar, buf, cuerpo, currencySymbol, espacio, f (+19 more)

### Community 32 - "Forms.tsx"
Cohesion: 0.15
Nodes (21): InviteForm(), Layout, copyInviteLink(), Avatar(), card, CHECK_ICON, CheckCircle(), Chip() (+13 more)

### Community 33 - "ingest/index.ts"
Cohesion: 0.17
Nodes (8): ref_npm_supabase_supabase_js_2, ref_npm_web_push_3_6_7, admin, notify(), ORIGENES, PushReport, Subscription, todayBogota()

### Community 34 - "dates.dart"
Cohesion: 0.08
Nodes (25): addDays, base, clampDay, compareIso, copyWith, d, daysInMonth, hashCode (+17 more)

### Community 35 - "package:flutter_test/flutter_test.dart"
Cohesion: 0.08
Nodes (19): main, main, main, main, tx, main, main, regla (+11 more)

### Community 36 - "OnboardingScreen.tsx"
Cohesion: 0.08
Nodes (30): Changed, 4. Movimientos (`src/features/transactions/TransactionsScreen.tsx`), Arrow(), MonthNav(), MONTHS_EN, MONTHS_ES, TODAY_IN_EVERY_LANGUAGE, requestSync() (+22 more)

### Community 37 - "materialize.ts"
Cohesion: 0.13
Nodes (27): covered, GENERATED_AT, isCovered(), materializeRecurringRules(), MAX_AHEAD_DAYS, occurrenceId(), Range, rulesSignature() (+19 more)

### Community 38 - "NotificationsSection.tsx"
Cohesion: 0.27
Nodes (6): InstallBanner(), PullToRefresh(), onEnd(), refreshApp(), isIOS(), isStandalone()

### Community 39 - "local_repository.dart"
Cohesion: 0.08
Nodes (24): Database, _borrarConLapida, db, deleteCategory, deletePaymentMethod, deleteRecurringRule, deleteTransaction, getSettings (+16 more)

### Community 40 - "useInboxReview"
Cohesion: 0.12
Nodes (23): Checklist, Notas de la implementación, Qué cambia, Step up — Bandeja v2: movimientos que llegan solos, Tareas, Checklist, Idioma (ES / EN), Moverse entre movimientos sin decidir (+15 more)

### Community 41 - "Tarjetas de crédito múltiples, con cupo y disponible"
Cohesion: 0.12
Nodes (17): Phase 8 — Hybrid credit card, A. Modelo y migración, B. El dominio del cupo, C. UI: gestión de tarjetas, D-bis. El método por defecto tiene dos fuentes de verdad, E-bis. Saldos sin pagar, en el inicio, E. CreditCardScreen con varias tarjetas, Entrega (+9 more)

### Community 42 - "react"
Cohesion: 0.08
Nodes (46): 9d. Subpantallas de Ajustes (detalle), dexie-react-hooks, react, CategoryAvatar(), CategoryIcon(), FROM_EMOJI, ICON_REGISTRY, IconName (+38 more)

### Community 43 - "chartLayout.ts"
Cohesion: 0.14
Nodes (19): Cambios, Checklist, Implementación, Step up — Análisis en escritorio (reorganización), Chart, ChartId, ChartLayout, DEFAULT_ORDER (+11 more)

### Community 44 - "tokens.dart"
Cohesion: 0.09
Nodes (22): committed, danger, line, lineStrong, mesesEs, nombreMes, paper, positive (+14 more)

### Community 45 - "parse.ts"
Cohesion: 0.13
Nodes (20): r(), guessCategory(), WORDS, normalizeText(), bankConcept(), contains(), CURRENCY_KEYWORDS, END (+12 more)

### Community 46 - "tombstones.dart"
Cohesion: 0.10
Nodes (20): DeletableEntity, byId, DeletableEntity, deletedAt, deletedIdsOf, desdeJson, entity, entityId (+12 more)

### Community 47 - "AnalyticsScreen.tsx"
Cohesion: 0.11
Nodes (17): calculateSpendByCategory(), AnalyticsDesktopLayout(), BalanceCard(), BigSplit(), card, DesktopSideCard, dot(), MethodSplit() (+9 more)

### Community 48 - "AppLayout.tsx"
Cohesion: 0.19
Nodes (15): 8. Qué se esconde, 9e. Perfil, preferencias y datos (subpantallas), AppLayout(), AppShell(), onKey(), LegalLayout(), isSearchShortcut(), requestSearchFocus() (+7 more)

### Community 49 - ".application"
Cohesion: 0.11
Nodes (14): Any, Bool, Flutter, FlutterAppDelegate, FlutterImplicitEngineBridge, FlutterImplicitEngineDelegate, FlutterSceneDelegate, AppDelegate (+6 more)

### Community 51 - "@playwright/test"
Cohesion: 0.16
Nodes (15): enWords, SPANISH_ONLY, spanishIn(), USER_DATA, userWords, words(), three(), EMAIL (+7 more)

### Community 52 - "getSupabase"
Cohesion: 0.12
Nodes (25): password(), getSupabase(), listRemoteSavingsPlans(), missingTable(), saveRemoteSavingsPlans(), savingsPlanFromRow(), SavingsPlanRow, savingsPlanToRow() (+17 more)

### Community 53 - "compilerOptions"
Cohesion: 0.10
Nodes (19): compilerOptions, baseUrl, isolatedModules, jsx, lib, module, moduleResolution, noEmit (+11 more)

### Community 54 - "balance.dart"
Cohesion: 0.11
Nodes (18): calculateMonthBalance, calculateQuincenaBalance, expense, income, key, month, MonthBalance, QuincenaBalance (+10 more)

### Community 55 - "domain/types.ts"
Cohesion: 0.06
Nodes (27): Added, ref_recurringedit_ts_raw, vitest, PRESETS, ReminderChips(), same(), TxReminder, plan (+19 more)

### Community 56 - "Visual & UX Overhaul (Mobile) — Design Spec"
Cohesion: 0.07
Nodes (27): Después de completar este plan, Fase 1 — Design Tokens v2 Implementation Plan, Global Constraints, Self-Review, Task 1: Reemplazar tokens.css con sistema iOS 18, Ajustes, Alcance del spec, Análisis (rediseño grande — pedido explícito del usuario) (+19 more)

### Community 57 - "Id"
Cohesion: 0.14
Nodes (23): Fase 3 — TransactionForm con keypad in-app + smart-fill, ConceptIndexEntry, InferenceResult, inferFromConcept(), normalize(), fallback, idx, topRecents() (+15 more)

### Community 58 - "NavBarSection.tsx"
Cohesion: 0.08
Nodes (43): Added, Checklist, Notas de la implementación, Qué cambia, Step up — Transparencia de la barra de navegación, Tareas, Textos (ES / EN), 2. Navegación: 3 pestañas + botón `+` (+35 more)

### Community 59 - "demo_data.dart"
Cohesion: 0.12
Nodes (16): ../domain/credit_card/cycle.dart, ../../domain/dates.dart, ../../domain/types.dart, List, local_repository.dart, ahora, ciclo, compraTc (+8 more)

### Community 60 - "package.json"
Cohesion: 0.09
Nodes (21): name, private, type, version, dexie, eslint, ref_eslint_js, eslint-plugin-jsx-a11y (+13 more)

### Community 61 - "cycle.dart"
Cohesion: 0.11
Nodes (17): calculateCreditCardCycle, CreditCardCycle, cutoffDay, cutoffDayClamped, cutoffThisMonth, cutoffYM, cycleCutoff, cycleStart (+9 more)

### Community 62 - "TransactionsScreen"
Cohesion: 0.12
Nodes (12): C. Type and status filters, "Pending" includes scheduled ones, actionStyle(), readCollapsed(), saveCollapsed(), TransactionsScreen(), closeForm(), handleDelete() (+4 more)

### Community 63 - "fxRates.ts"
Cohesion: 0.26
Nodes (11): fetchWithTimeout(), FX_ENDPOINT, FxState, inFlight, loadDirect(), loadShared(), sharedIsFresh(), tableFromApi() (+3 more)

### Community 64 - "useT"
Cohesion: 0.09
Nodes (50): monthName(), categoryColor(), BudgetsCard(), columnAmount(), KindToggle(), RemoveBudgetSheet(), budgetHeader(), BudgetStats() (+42 more)

### Community 65 - "ExpenseForm"
Cohesion: 0.27
Nodes (13): s(), bump(), checkSplit(), computeShares(), initExact(), initPct(), pctTotal(), SplitCheck (+5 more)

### Community 66 - "Plan de acción y diffs"
Cohesion: 0.15
Nodes (12): Auditoría de seguridad — Step up, Hallazgos, Plan de acción y diffs, Qué apliqué en esta auditoría, Resumen, S1 — Actualizar react-router (requiere confirmación: es un salto de versión mayor), S2 — Token del Atajo por cabecera (requiere confirmación: cambia cómo se arma el Atajo), S3 — Evitar el embebido en iframes (+4 more)

### Community 67 - "status.ts"
Cohesion: 0.25
Nodes (7): [0.2.0] — Phase 2: financial logic + tests, Added, Fixed, Verified in this environment, BudgetState, BudgetStatus, calculateBudgetStatus()

### Community 68 - "InstallShortcuts.tsx"
Cohesion: 0.17
Nodes (14): AUTOMATION_STEPS, copyWhenReady(), field, fileUrl(), InstallShortcuts(), install(), pill, ROWS (+6 more)

### Community 69 - "expansion.dart"
Cohesion: 0.13
Nodes (14): dates.dart, _compareYm, date, effectiveFrom, effectiveTo, endDate, expandRecurringRule, hashCode (+6 more)

### Community 70 - "main.dart"
Cohesion: 0.14
Nodes (13): data/db.dart, data/demo_data.dart, data/local_repository.dart, data/seed.dart, domain/money/format.dart, features/dashboard/dashboard_screen.dart, build, ensureSeedData (+5 more)

### Community 71 - "56-shared-accounts.spec.ts"
Cohesion: 0.21
Nodes (7): Expense, fakeBackend(), FakeShared, Group, Member, Recurring, Settlement

### Community 72 - "month_flow.dart"
Cohesion: 0.14
Nodes (13): int get, calculateMonthFlow, enCaja, MonthFlow, pagado, pendientes, porPagar, porRecibir (+5 more)

### Community 73 - "devDependencies"
Cohesion: 0.14
Nodes (14): devDependencies, eslint, eslint-plugin-jsx-a11y, eslint-plugin-react-hooks, @playwright/test, tailwindcss, @tailwindcss/vite, @types/react (+6 more)

### Community 74 - "Step up — Rediseño v4 (oscuro, minimalista)"
Cohesion: 0.17
Nodes (9): 0. Reglas generales, 1. Tokens (`src/styles/tokens.css`), 5. Nuevo gasto / ingreso (`TransactionForm.tsx`), 6. Análisis (`src/features/analytics/AnalyticsScreen.tsx`), 9. Logo — elegido: 1c "S escalonada", 9c. Análisis v2, 9f. Cuenta, login y más, Step up — Rediseño v4 (oscuro, minimalista) (+1 more)

### Community 75 - "scripts"
Cohesion: 0.15
Nodes (13): scripts, build, build:push-text, dev, lint, preview, preview:iphone, shortcuts (+5 more)

### Community 76 - "Financial logic — how every number is calculated"
Cohesion: 0.20
Nodes (9): Available / Committed / Real free (`domain/totals/available.ts`), Budgets (`domain/budget/status.ts`), Credit card cycles (`domain/credit-card/cycle.ts`), Financial logic — how every number is calculated, Pay periods (`domain/quincena/quincena.ts`), Remainders and leftover (`domain/quincena/balance.ts`), Reminders (`domain/reminders/schedule.ts`), Series for charts (`domain/analytics/series.ts`) (+1 more)

### Community 77 - "generar-iconos.mjs"
Cohesion: 0.17
Nodes (7): ref_esbuild, ref_node_fs_promises, ref_node_url, ref_playwright, root, raiz, salidas

### Community 78 - "bankSms.ts"
Cohesion: 0.24
Nodes (11): BankSms, cleanMerchant(), counterpart(), firstIndex(), IN, moneyAfterDollar(), OUT, parseBankSms() (+3 more)

### Community 79 - "numbers.ts"
Cohesion: 0.24
Nodes (8): digitsToNumber(), findAmount(), FoundAmount, HUNDREDS, SCALES, v(), UNIDADES, wordsToNumber()

### Community 80 - "compareISO"
Cohesion: 0.33
Nodes (6): calculateDebitVsCredit(), calculateFixedVsVariable(), DebitVsCredit, FixedVsVariable, monthlySeries(), compareISO()

### Community 81 - "compilerOptions"
Cohesion: 0.17
Nodes (11): compilerOptions, lib, module, moduleResolution, noEmit, noUncheckedIndexedAccess, skipLibCheck, strict (+3 more)

### Community 82 - "13-account-isolation.spec.ts"
Cohesion: 0.29
Nodes (4): ModuloBorrado, ModuloDb, ModuloDueno, Tabla

### Community 83 - "48-english-everywhere.spec.ts"
Cohesion: 0.24
Nodes (10): enWords, esWords, ROUTES, SPANISH_ONLY, spanishIn(), sweep(), USER_DATA, userWords (+2 more)

### Community 84 - "dependencies"
Cohesion: 0.18
Nodes (11): dependencies, dexie, dexie-react-hooks, react, react-dom, react-router-dom, @supabase/supabase-js, @tabler/icons-react (+3 more)

### Community 85 - "useShared.ts"
Cohesion: 0.14
Nodes (20): SharedCacheRow, withDefaults(), fetchSharedSnapshot(), materializeRecurring(), SharedError, categoryFor(), EMPTY_SNAPSHOT, materializeShared() (+12 more)

### Community 87 - "db.dart"
Cohesion: 0.20
Nodes (9): abrirDb, crearEsquema, dbName, dbVersion, execute, openDatabase, path, package:path/path.dart (+1 more)

### Community 88 - "local_repository_test.dart"
Cohesion: 0.20
Nodes (9): LocalRepository, main, repo, tx, package:my_finance/data/db.dart, package:my_finance/data/local_repository.dart, package:my_finance/data/seed.dart, package:my_finance/data/tombstones.dart (+1 more)

### Community 89 - "usePlanDraft.ts"
Cohesion: 0.11
Nodes (34): daysBetween(), draftOf(), getActivePlan(), isActivePlan(), PlanDraft, renewPlan(), ymd(), isSavingsCategory() (+26 more)

### Community 90 - "useTurnstile"
Cohesion: 0.33
Nodes (5): loadScript(), SITE_KEY, Turnstile, useTurnstile(), Window

### Community 93 - "BrandPanel.tsx"
Cohesion: 0.14
Nodes (17): Logo(), LogoColors, LogoVariant, VARIANTS, BrandPanel(), DemoCard(), figure(), LEGAL_LINKS (+9 more)

### Community 94 - "useCloudSync.ts"
Cohesion: 0.25
Nodes (11): lastSynced(), markSynced(), clearLocalData(), ensureOwner(), localOwner(), shouldWipe(), syncBidirectional(), useCloudSync() (+3 more)

### Community 95 - "pushText.ts"
Cohesion: 0.47
Nodes (4): fill(), PushLanguage, pushText(), base

### Community 97 - "Changelog"
Cohesion: 0.04
Nodes (45): [1.10.1] — 2026-10-07, [1.10.2] — 2026-10-07, [1.11.0] — 2026-10-08, [1.12.0] — 2026-10-08, [1.12.2] — 2026-10-08, [1.12.3] — 2026-10-08, [1.13.0] — 2026-10-08, [1.13.1] — 2026-10-08 (+37 more)

### Community 100 - "DashboardScreen"
Cohesion: 0.50
Nodes (4): DashboardScreen, _DashboardScreenState, State, StatefulWidget

### Community 101 - "Architecture"
Cohesion: 0.29
Nodes (6): Architecture, Code-splitting, Layers, Notifications: why the trigger lives on the server, Security: why Auth isn't optional if you use Supabase, Why local-first

### Community 102 - "switchLanguage"
Cohesion: 0.12
Nodes (6): SCREENS, SPANISH_ONLY, SETTINGS_SPANISH, SPANISH_ONLY, switchLanguage(), seedThreeMonths()

### Community 103 - "Compras diferidas a N cuotas"
Cohesion: 0.10
Nodes (20): A. Modelo, B. El dominio del reparto, C. Creación, Casos borde, Ciclos, Compras diferidas a N cuotas, Contexto de la secuencia, D. Cupo (+12 more)

### Community 110 - "Parte B · Ayúdame a ahorrar"
Cohesion: 0.12
Nodes (17): [1.6.0] — 2026-10-01, Added, Tests, Al confirmar, Análisis con plan activo (Quincena / Mes / Trimestre / Año), Checklist, ¿Cuándo empieza?, Decisiones de la implementación (confirmadas) (+9 more)

### Community 111 - "Step up — Presupuestos (Tope y Meta) + Ayúdame a ahorrar"
Cohesion: 0.40
Nodes (4): Orden de trabajo, Parte A · Presupuestos: Tope y Meta, Step up — Presupuestos (Tope y Meta) + Ayúdame a ahorrar, Tarjeta Presupuestos (móvil y escritorio)

### Community 113 - "Automating with iOS Shortcuts"
Cohesion: 0.15
Nodes (13): Automating with iOS Shortcuts, Before that: get your key, Building the shared Shortcuts (maintainer), First things first: why a link isn't enough, If you also want the app to open, One-tap install, Shortcut 1 — Dictate an expense, Shortcut 2 — From the bank's SMS, without opening anything (+5 more)

### Community 115 - "28-cloud-sync-two-browsers.spec.ts"
Cohesion: 0.17
Nodes (13): Backend, cspViolations, leaveAndReturn(), makeBackend(), filterRows(), handle(), now(), openBrowser() (+5 more)

### Community 116 - "README.md"
Cohesion: 0.14
Nodes (7): Documentation, Getting started, Scripts, Stack, Status, Step up, SQL that is NOT applied automatically

### Community 117 - "Deployment — from your computer to your iPhone"
Cohesion: 0.14
Nodes (14): 0. What you need before starting, 1. Run the project on your computer, 2. Push the code to GitHub, 3. Enable GitHub Pages, 4.1 Create the project, 4.2 Apply the schema, 4.3 Enable email login, 4.4 Connect the app to your project (+6 more)

### Community 118 - "Activation guide (for whoever administers the project)"
Cohesion: 0.17
Nodes (12): 1. Generate the VAPID keys, 2. Install the Supabase CLI and connect the project, 3. Configure the Edge Function secrets, 4. Deploy the function, 5. Schedule the cron, 6. Test it, 7. Turn it on on your iPhone, Activation guide (for whoever administers the project) (+4 more)

### Community 120 - "User manual"
Cohesion: 0.18
Nodes (11): Adding a transaction, Analytics, Budgets, Calendar, Credit card, Home (Dashboard), Installing on your iPhone, Recurring items (+3 more)

### Community 122 - "Account and sync"
Cohesion: 0.20
Nodes (10): 1. Apply the migrations, 2. Enable email + password, 3. The keys, locally and on GitHub, 4. Verify it, Account and sync, Current setup status, If something fails, Setup (one time only) (+2 more)

### Community 123 - "iphone-preview.mjs"
Cohesion: 0.22
Nodes (8): ref_node_child_process, ref_node_fs, arrancarServidor(), errores, PAGES, PORT, responde(), SHOTS_ONLY

### Community 126 - "schedule.ts"
Cohesion: 0.24
Nodes (11): Added, Changed, Redesign v4, phase 7: reminders v2 (backend), Tests, calculateReminderTime(), colombiaToUTC(), effectiveReminderRule(), planReminder() (+3 more)

### Community 127 - "Contributing (the project's style guide)"
Cohesion: 0.25
Nodes (7): Adding a new domain function, Before a commit, Branches, Commit messages, Contributing (the project's style guide), Folder structure, The non-negotiable rule: `domain/` doesn't know React exists

### Community 128 - "Auditoría de costos — Step up"
Cohesion: 0.25
Nodes (7): Auditoría de costos — Step up, Estimación de costo mensual, Lo que queda por configurar a mano, Para activar C2 y C3 (a mano, una vez), Pendiente de tu confirmación, Qué cambié (optimizaciones seguras, sin cambios visibles), Resumen

### Community 131 - "[1.4.0] — 2026-09-30"
Cohesion: 0.07
Nodes (30): [1.4.0] — 2026-09-30, Also in this release, Bank SMS amounts and the sign-up email link, Changed, Changed, Changed, Changed, Changed (+22 more)

### Community 135 - "PasswordStrength"
Cohesion: 0.17
Nodes (11): Added, Added, Changed, Changed, Integration (with phases 7 and 8), Redesign v4, phase 6: Settings, Redesign v4, phase 8: sign-in, Removed (+3 more)

### Community 137 - "Testing"
Cohesion: 0.33
Nodes (5): CI, E2E tests (Playwright), Testing, Unit tests (Vitest), What's NOT covered (on purpose)

### Community 138 - "Step up — native app (Flutter)"
Cohesion: 0.25
Nodes (8): Every time you want to install it, If the simulator doesn't show up, Installing it on your iPhone, One time only, Running on the simulator, Running the tests, Status, Step up — native app (Flutter)

### Community 140 - "[0.4.0] — Phases 15 to 17: E2E, deployment and final documentation"
Cohesion: 0.40
Nodes (5): [0.4.0] — Phases 15 to 17: E2E, deployment and final documentation, Phase 15 — E2E testing, Phase 16 — Deployment, Phase 17 — Final documentation, Verified in this environment (final state)

### Community 141 - "BigAmount.tsx"
Cohesion: 0.19
Nodes (10): Added, Redesign v4, phase 3: Inicio and Movimientos, Removed, Tests, 9h. Login con demo animada (escritorio), BigAmount(), currencySymbol(), formatCompact() (+2 more)

### Community 142 - "Redesign v4, phase 2: navigation"
Cohesion: 0.40
Nodes (5): Added, Changed, Redesign v4, phase 2: navigation, Removed, Tests

### Community 143 - "Cost audit: C1, C2, C3"
Cohesion: 0.40
Nodes (5): Changed, Cost audit: C1, C2, C3, Database, Fixed, Tests

### Community 146 - "[1.3.0] — Scheduling by voice, flexible budgets and recurring items"
Cohesion: 0.50
Nodes (4): [1.3.0] — Scheduling by voice, flexible budgets and recurring items, Added, Fixed, Known limitation

### Community 147 - "Redesign v4, phase 1: foundations"
Cohesion: 0.50
Nodes (4): Added, Changed, Fixed, Redesign v4, phase 1: foundations

### Community 150 - "Redesign v4, phase 5: Análisis"
Cohesion: 0.50
Nodes (4): Changed, Redesign v4, phase 5: Análisis, Removed, Tests

### Community 151 - "Step Up — notes for Claude"
Cohesion: 0.33
Nodes (5): Every change, Knowledge graph (graphify), Skills, Step Up — notes for Claude, Versioning (always)

### Community 152 - "Security policy"
Cohesion: 0.50
Nodes (3): Reporting a vulnerability, Scope, Security policy

### Community 153 - "[1.10.0] — 2026-10-07"
Cohesion: 0.67
Nodes (3): [1.10.0] — 2026-10-07, Added, Fixed

### Community 155 - "[1.17.0] — 2026-10-09"
Cohesion: 0.50
Nodes (4): [1.17.0] — 2026-10-09, Added, Changed, Fixed

### Community 156 - "[1.4.1] — 2026-10-01"
Cohesion: 0.67
Nodes (3): [1.4.1] — 2026-10-01, Fixed, Tests

### Community 157 - "[1.5.0] — 2026-10-01"
Cohesion: 0.67
Nodes (3): [1.5.0] — 2026-10-01, Added, Tests

### Community 158 - "[1.7.0] — 2026-10-03"
Cohesion: 0.67
Nodes (3): [1.7.0] — 2026-10-03, Added, Fixed

### Community 163 - "nowISO"
Cohesion: 0.09
Nodes (33): deleteBudgetForMonths(), existingFor(), listCategoryBudgets(), setBudgetForMonths(), setBudgetKind(), endPlan(), takeBack(), requestSyncSoon() (+25 more)

### Community 179 - "TransactionForm"
Cohesion: 0.33
Nodes (5): sharedLocked(), shortDate(), shortDateConAno(), TransactionForm(), handleSubmit()

### Community 186 - "Step up — Cuentas compartidas"
Cohesion: 0.17
Nodes (11): Checklist, Cómo afecta las finanzas de cada miembro (lo más importante), Datos (Supabase + Dexie), Entradas, Escritorio (prototipo 6a), i18n (ES / EN), Logo nuevo: 10d "Área de crecimiento", Pantallas (+3 more)

### Community 187 - "[0.3.0] — Phases 3 to 12: complete local-first MVP"
Cohesion: 0.18
Nodes (11): [0.3.0] — Phases 3 to 12: complete local-first MVP, Phase 10 — Budgets, Phase 11 — Analytics, Phase 12 — PWA + iPhone + data, Phase 3 — Transactions, Phase 4 — Dashboard, Phase 5 — Categories, Phase 6 — Income (+3 more)

### Community 190 - "inbox.ts"
Cohesion: 0.30
Nodes (10): 7. Ajustes (`src/features/settings/SettingsScreen.tsx`), createToken(), hashHex(), hasToken(), ingestUrl(), userId(), AutomationSection(), copy() (+2 more)

### Community 194 - "Project context"
Cohesion: 0.29
Nodes (6): Architecture (reminder), Decisions made, Non-negotiable business rules, Project context, Status, What it is

### Community 199 - "Native app (Flutter) and iPhone emulator — status and decision"
Cohesion: 0.50
Nodes (4): If you still want the port, Native app (Flutter) and iPhone emulator — status and decision, What was done, What was NOT done, and why

### Community 200 - "[1.15.0] — 2026-10-08"
Cohesion: 0.67
Nodes (3): [1.15.0] — 2026-10-08, Changed, Fixed

## Knowledge Gaps
- **979 isolated node(s):** `ModuloDb`, `Voz`, `USER_DATA`, `enWords`, `userWords` (+974 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 1239 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **32 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `State` connect `DashboardScreen` to `language.tsx`?**
  _High betweenness centrality (0.228) - this node is a cross-community bridge._
- **Why does `_DashboardScreenState` connect `DashboardScreen` to `dashboard_screen.dart`?**
  _High betweenness centrality (0.228) - this node is a cross-community bridge._
- **Why does `react` connect `react` to `review.test.ts`, `ReminderRuleEditor.tsx`, `isSupabaseConfigured`, `translate`, `language.tsx`, `formatMoney`, `BigAmount.tsx`, `useBreakpoint`, `parseISO`, `supabase/shared.ts`, `SignInScreen.tsx`, `HelpMeSaveScreen.tsx`, `DashboardScreen.tsx`, `TransactionForm.tsx`, `TransactionsScreen.tsx`, `SharedScreen.tsx`, `Forms.tsx`, `OnboardingScreen.tsx`, `NotificationsSection.tsx`, `chartLayout.ts`, `AnalyticsScreen.tsx`, `AppLayout.tsx`, `getSupabase`, `NavBarSection.tsx`, `package.json`, `inbox.ts`, `fxRates.ts`, `useT`, `InstallShortcuts.tsx`, `useShared.ts`, `usePlanDraft.ts`, `useTurnstile`, `BrandPanel.tsx`, `useCloudSync.ts`?**
  _High betweenness centrality (0.129) - this node is a cross-community bridge._
- **Are the 8 inferred relationships involving `Transaction` (e.g. with `Added` and `Data model`) actually correct?**
  _`Transaction` has 8 INFERRED edges - model-reasoned connections that need verification._
- **What connects `ModuloDb`, `Voz`, `USER_DATA` to the rest of the system?**
  _979 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `periodAggregate.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.08220211161387632 - nodes in this community are weakly interconnected._
- **Should `review.test.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.13666666666666666 - nodes in this community are weakly interconnected._