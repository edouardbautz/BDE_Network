# Architecture and conventions

Reference document for working on BDE_Network: how the project is organised, the rules that hold it
together and the pitfalls already met. Read it before making structural changes. The contributor
guide (`docs/en/contributing.md`, in French `docs/fr/contributing.md`) covers setting up a development environment.

## Context

BDE_Network is an open-source, self-hosted management platform for Bureaux Des Étudiants (BDE) —
student associations at 42 network schools. Each BDE forks this repo and deploys its own
mono-tenant instance (their own database, their own `bde.config.yml`, their own OAuth app).

The repo is public and will be read by developers outside the project — code quality,
consistency, and absence of dead/half-finished code matter more than usual. The people
_using_ the deployed app (BDE members) are not necessarily technical — the UI must stay simple.

## Stack

- **Next.js 16** (App Router, `src/` directory), **TypeScript strict**, no `any`. Pinned to an **exact** version, with
  `eslint-config-next`. **Why 16 and not 15.5**: Next.js 15.5 ships a React from August 2025 with a hydration bug that made
  about one page load in seven raise errors on a slow connection (see "A hydration error on a slow connection"); the React of
  Next.js 16 carries the fix, and 15.5 will not get it. The **bundler stays webpack** (`next build --webpack`, `next dev
--webpack`): Turbopack is the default of 16 and builds this application, but it traces the whole project for the few
  dynamic file reads (`bde.config.yml`, the uploads folder) and nothing here needs it; switching is a decision of its own.
- **PostgreSQL** via **Prisma 7**, using the `@prisma/adapter-pg` driver adapter — no Rust
  query engine binary, no `DATABASE_URL` in `schema.prisma` (it lives in `prisma.config.ts` for
  the CLI, and is passed to `PrismaPg` explicitly in `src/lib/prisma.ts` for the app).
  **The client reads relations with a join** (`previewFeatures = ["relationJoins"]` in the generator): with it on, a join is the default of every query that
  includes or selects a relation, so a page sends 2 to 5 statements where it sent 10 to 12 (the session: 1 instead of 3, `auth/callbacks.ts`: the
  `session` callback uses what the `jwt` callback of the same request read, through a `WeakMap` keyed by the token). Measured on 1 CPU and 1 GiB with the
  load of 20 people: 12 % more requests answered, 95 % of the answers 15 % faster. It is a preview feature of Prisma, so a Prisma upgrade is
  followed by the access matrix and the browser tests (every page reads relations); `prisma-relations.test.ts` fails if the line leaves the schema.
  The database time of a list grows (1.7 → 5.9 ms for the dashboard, aggregated in the database) and the application time falls by more: judge a
  change of strategy on the load, not on one request. Mutation-checked (`qa/mutations/database.json`).
- **Tailwind CSS v4** + **shadcn/ui** (`base-nova` style, **Base UI** primitives — not Radix.
  Components use a `render` prop for custom elements, not `asChild`).
- **NextAuth v5** (`next-auth@beta`), JWT session strategy, **no adapter** (the schema has no
  Account/Session/VerificationToken tables — see Auth section). **A beta, on purpose**: 5.x is only
  published under the `beta` dist-tag, and the whole auth layer relies on its universal `auth()`.
  It is pinned to an **exact** version, together with `@auth/core` (which we import directly for
  the JWT types and must match what `next-auth` uses). Never bump either on its own: change both,
  run the tests (`removed-account.test.ts` is the one that matters), read the release notes.
- **Dependency hygiene**: `next` and `eslint-config-next` share one exact version.
  `package.json` `overrides` aligns NextAuth's optional `nodemailer` peer (7/8) with ours (10) —
  we never use its email provider. It also pins `effect`, `cross-spawn` and `mysql2` above their advisories: they come in through the dependency tree of the Prisma CLI, which pins them, so an override goes once Prisma itself requires a fixed version. `npm run audit:prod` runs in CI and fails on a new
  high/critical advisory in production dependencies; the few that cannot be fixed without a major
  upgrade of Next.js or Prisma are in `scripts/audit-allowlist.json` with a reason (drop an entry
  when its dependency is fixed). Never run `npm audit fix --force`: it proposes downgrading
  Prisma and next-auth. Dependabot batches updates weekly (`.github/dependabot.yml`).
- **next-intl** for i18n: French default, English available, routes live under `src/app/[locale]/`.
  **Each page carries its own words, and no others** (`i18n/browser-messages.ts`, `client-messages.tsx`; mutations `qa/mutations/light-pages.json`). The catalog (34 KiB compressed) used to be in every page.
  The root layout gives the browser `SHELL_MESSAGES` (the menu of the account, the error page, the buttons of `ConfirmDialog`); a Server Component that draws a client component needing more puts it in
  `<ClientMessages of={['events.form']}>` (a list of literals: the test reads it). A nested provider replaces the messages instead of adding to them, so it always contains the shell. **`browser-messages.test.ts` walks the
  imports of every route** (`client-graph.ts`, what is fetched later included) and fails when a component of the browser reads words its page does not give, and when a page gives words nobody reads. A translator that is
  handed to a function, or called with a computed key, needs its whole namespace: narrow the namespace of the hook rather than give a larger one.
- **Zod v4** for `bde.config.yml` validation.
- **Vitest** for unit tests, **GitHub Actions** (ubuntu + windows matrix) for CI.

## Directory structure

```text
src/
  app/
    [locale]/
      layout.tsx          root layout: html/body, ThemeProvider, accent color, i18n provider
      page.tsx             login page (public)
      pending/page.tsx      waiting page for PENDING users
      auth-error/page.tsx    sign-in denied page (public)
      privacy/page.tsx       RGPD privacy policy (public)
      (app)/                route group: authenticated shell (sidebar/footer), guards auth+PENDING
        layout.tsx           builds navItems, delegates chrome to AppShell
        dashboard/page.tsx + loading.tsx
        members/page.tsx + actions.ts + loading.tsx   approve/refuse/remove members, give each one a role (server actions)
        roles/                 page + new/ + [id]/ + actions.ts + loading.tsx: custom roles (needs roles.manage)
        audit-log/page.tsx + loading.tsx               OWNER-only
        settings/              page + actions.ts + loading.tsx: the platform's settings, OWNER-only (see "Settings in the database")
        events/                events module (404 unless enabled): page, new/, [id]/, [id]/edit/,
                               review/ (the proposals to validate: events.validate), shared-calendar/ (events.shared_calendar:
                               BDE link), intra/ (the requests to publish on the intra: the list, [id]/ the page to copy and answer, actions.ts),
                               actions.ts (server actions), loading.tsx for each route
        profile/                page + actions.ts: account info, personal calendar feed link
    api/
      auth/[...nextauth]/route.ts
      me/export/route.ts                 self-service RGPD data export
      logo/route.ts                      the logo the BDE uploaded (public, an image checked by its bytes)
      calendar/[token]/route.ts          personal .ics subscription feed (token-authenticated)
      calendar/bde/[token]/route.ts      BDE-wide .ics feed (token-authenticated, confirmed events only)
      events/[id]/ics/route.ts           "add to my calendar" download (session-authenticated)
      health/route.ts                    liveness + database check (Docker HEALTHCHECK, unavailable page)
  instrumentation.ts       startup checks (bde.config.yml + .env), then the events reminder scheduler (Node runtime only)
  components/
    ui/                    shadcn/ui primitives — do not hand-edit, regenerate via shadcn CLI
                           (`dialog.tsx` was written by hand in the same style: the CLI would overwrite
                           button.tsx and add a stray dependency)
    confirm-dialog.tsx     the one confirmation for destructive actions (see "Design system")
    layout/                app-shell (rail + tab bar), section-tabs (the pages of one entry of the menu), page-header, user-menu and account preferences, footer, status card
    galets/                what the design system shares outside `ui/`: pill/card classes, empty state, spinner
    dashboard/             the cards of the dashboard (next event, upcoming list, shortcuts, account)
    events/                calendar, list, form, toolbar, category badge (module UI)
    roles/                 role form (permission checkboxes), list actions, permission groups for the form
    members/               role menu, approve/refuse and remove controls of the members panel
    notifications/         the page of the notifications: channels, style, one notification (its picture, whose texts are changed in place)
    save-bar.tsx           what is not saved yet, on a page saved as a whole (unsaved-sections.tsx: a page made of sections)
    settings/              the settings: the list, the panels (the installer's forms in "section" mode), owners, 42 refusal alert
    theme-provider.tsx, theme-toggle.tsx, locale-switcher.tsx (FR/EN, in the menu and on the public pages)
  config/                  bde.config.yml loader + Zod schema (src/config/index.ts, schema.ts)
  i18n/                    next-intl routing/request config; `navigation.ts` is what code imports (`Link` is ours, `link.tsx`,
                           see "Navigation"; the rest comes from `intl-navigation.ts`)
  lib/
    auth/                  NextAuth config + 42 OAuth provider
    notifications/         NotificationAdapter + email/discord/slack adapters, the templates of what a BDE changes (`templates/`)
    events/                events module domain: time, the form of the staff (`staff-template.ts`), repeat rules (`repeat*.ts`, see "Repeat rules"), recurrence, series (dates of their own), series-operations
                           (cutting a series), ics, access, review (the rules of the proposal circuit), the requests to publish on the
                           intra (`intra-request.ts` pure, `intra-sync.ts`, `intra-queries.ts`, `intra-audit.ts`), queries, actions
                           helpers, notifications, reminders, scheduler (see "Events module")
    permissions/           registry (the list of permissions) + resolution and `can()`
    roles/                 escalation rules (guards), input validation, transactional operations, `execute`
    settings/              the platform's settings in the database: runtime cache, sealing (AES-GCM), store + import,
                           `update.ts` (changing them from the settings page), owners, access (OWNER-only)
    home/                  the home page: its sentence (intro.ts), the first steps and when each is done (steps.ts, pure), what is read for them (queries.ts).
                           A step is never recorded, it is read from what the platform knows; only "Hide" is stored (`User.homeStepsHidden`)
    roles/view.ts          what pages need to show the right choices (actor from a session, role facts) — display only
    branding/              the uploaded logo: what is accepted (image.ts), where it lives (storage.ts)
    backups/               the nightly backups: retention and schedule (pure), the run, the check by reading it again, the status file, the encryption of a download (see "Automatic backups")
    navigation.ts          the entries of the menu and their tabs, from what the person may do (pure, see "The menu")
    public-address.ts      the platform's public address, in one place (see "The public address")
    markdown.ts            the Markdown of a description (see "Markdown for a description")
    audit-log.ts, account-label.ts, health.ts, prisma.ts, color.ts (the accent), utils.ts (`cn`)
  types/next-auth.d.ts     Session/User/JWT module augmentation
  test/                    session fixtures, in-memory roles database, migration tests
  proxy.ts                  next-intl locale routing and the installer gate, Node.js runtime (called `middleware.ts` before Next.js 16)
prisma/
  schema.prisma, seed.ts (+ seed-events.ts), migrations/ (20261005180000_custom_roles converts the old roles)
scripts/
  backup.sh, restore.sh     POSIX sh, need only Docker on the server (no Node): one tar.gz with the database dump
  compose-files.sh          read by both: the compose files this platform was started with (see "The scripts start the same platform again")
  audit-prod.mjs            CI gate on production dependency advisories (+ audit-allowlist.json)
  release.mjs               what a release is made of (tag = package.json = compose default = CHANGELOG)
docker-compose.yml          the published image of one version; docker-compose.build.yml builds it from the folder instead
e2e/                        browser tests run by CI against the real image (installer, settings page, sign-in) + a stand-in 42 API
qa/                         the quality campaign: personas, dataset, invariants, the platform script, and the suites built on them
                            (see "Quality campaign")
docker/
  prisma.config.mjs         Prisma config used by the production image to run `migrate deploy`
  master-secrets.mjs        the keys of the `secrets` volume (session secret, settings key), created once
  start.mjs                 the image's command: migrations, then the application, and the explanation page
                            when either cannot start (see "A startup problem is shown, not looped")
  startup-problems.mjs      its pure parts: Prisma failure classifier, redaction, database address, the page
  safe-update.mjs           the pure rules of a safe update (stack contract, migrations plan, copies and retention)
  database-tools.mjs        what it does to the database with psql and pg_dump: inspect, copy, put back, prune
messages/
  fr.json, en.json          next-intl message catalogs
docs/en/, docs/fr/           the documentation, the SAME files in both languages (README = index by reader, glossary, faq,
                             troubleshooting, installation, deployment, upgrading, configuration, user-guide, roles,
                             events, notifications, contributing); docs/architecture.md and docs/design.md = the technical
                             references, English only; images/{en,fr}/ = screenshots (WebP); slack-app-manifest.yml
README.md / README.fr.md     the storefront, in English and French: keep them in step, promise nothing that does not exist
CONTRIBUTING*.md, CODE_OF_CONDUCT*.md   English at the root, `.fr.md` for French; SECURITY.md is bilingual in one page
SECURITY.md                  private vulnerability reporting; .github/ has issue forms and the PR template
```

## Data model (Prisma)

`User`, `UserStatus` (enum), `Role`, `AuditLog`, `PlatformSettings` (see "Settings in the database"), plus the events module's `Event`,
`EventAssignee`, `EventCancellation`, `EventOccurrence` (+ `EventOccurrenceAssignee`), `EventReminder`,
`BdeCalendarFeed` and `IntraRequest` (see "Events module"), and the notification templates' `NotificationTemplate`, `NotificationTemplateVersion`, `NotificationMention`, `NotificationStyle` and `NotificationStyleVersion` (see "Notifications"). Finances and
meetings do not exist yet.

- **`UserStatus`**: `OWNER | MEMBER | PENDING`. OWNER comes only from the list of owners in the platform's
  settings (`auth.owners`; edited by an OWNER on the settings page, never from the members or roles pages) and holds every
  permission; PENDING waits for approval and holds nothing; MEMBER's rights are those of its **one custom
  role**. Neither OWNER nor PENDING is a role.
- **`Role`** (custom, created by each BDE): `name` (unique, case-insensitively), `description`,
  `permissions: String[]` (free-form keys checked against the registry in code, like module keys — a
  new permission needs no migration), `allPermissions` ("everything, including future modules", the default
  Admin role) and `isDefault` (exactly one: offered at approval, and where a former owner lands).
  The migration adds database guards the Prisma schema cannot express: a CHECK that a member has a role and
  nobody else does, a partial unique index on `isDefault`, and `onDelete: Restrict` on `User.roleId` (a role
  still held cannot be deleted). CI checks the migrations leave no drift from `schema.prisma`.
- **`User`**: synced from the 42 API on every login (`login`, `fullName`, `email`, `photoUrl`,
  `campus`). Removing a member **deletes the row** — there's no soft-delete: it keeps the RGPD story
  simple (real erasure). `status` + `roleId` replace the old `role` enum; the per-user `ModulePermission`
  table is gone (permissions live on roles).
- **A column that can hold a person** (a foreign key to `User`, or a login, an e-mail, a name, a picture, a campus, a token) is
  classified in `qa/privacy/personal-data.test.ts`, which reads the schema: where the self-service export (`api/me/export`) finds it,
  and that an account can be deleted whatever points to it (`onDelete: SetNull` or `Cascade`). A new such column fails that test until
  it says so.
- **`AuditLog`**: append-only, OWNER-only to read, never edited/deleted from the app. Every row
  stores `actorLogin: String` (plain text) **and** an optional `actorId` FK (`onDelete: SetNull`).
  This is the pattern to replicate on any future business entity: keep a text field with the
  author's login so history survives the author being removed, alongside the normal relation for
  when the account still exists.
  **The page says it in words** (`lib/audit-view.ts`): the row keeps its code (`member.approve`), the catalog has a sentence for each (`auditLog.actions`, at the place the code
  names), and `audit-view.test.ts` reads the source and fails for a code without one, or a sentence without a code. A code the catalog does not know is shown as it is. These words
  are read by the server alone and never sent to the browser (see "Each page carries its own words").

**Convention for business entities** (`Event` is the reference implementation; finances and
meetings will follow): give each one a `schoolYear: String` field (format `"2025-2026"`, September
to August, computed by `schoolYearOf` in `src/lib/events/time.ts`) so the UI can filter by
academic year. Follow the same `authorLogin` + optional `authorId` (`onDelete: SetNull`) pattern
as `AuditLog` for any member-authored record, and keep a plain-text `login` on join rows that
point at a user (see `EventAssignee`).

## Authentication & permissions

- **42 OAuth only**, no passwords. Provider defined in `src/lib/auth/fortytwo-provider.ts` (generic
  OAuth2 config — there's no maintained official 42 provider for next-auth v5).
- **No database adapter.** JWT holds only `login` (see `src/types/next-auth.d.ts` — the module
  augmentation for `JWT` must target `@auth/core/jwt`, not `next-auth/jwt`: the latter only
  re-exports the type and declaration merging silently fails against it, which surfaces as
  `token.id` typing as `{}` instead of `string`, not as an import error).
- **`signIn` callback** (`signInCallback` in `src/lib/auth/callbacks.ts`, wired in `index.ts`): rejects if the user's primary 42 campus isn't
  in `bde.config.yml`'s `auth.allowedCampuses`. Otherwise upserts the `User` row: status becomes
  `OWNER` if the login is in `auth.owners`, `PENDING` on first login otherwise. An existing owner
  who is no longer listed becomes a `MEMBER` with the **default role** (`src/lib/auth/account.ts`; no default
  role: `PENDING`) on next login — the list of owners in the settings is the source of truth for `OWNER`, checked every
  login, and settable only by an OWNER on the settings page (never through a role or the members page). The accounts
  follow the list at once, not at the next login (`syncOwnerAccounts`, in the same transaction as the change; at start-up
  `reconcileOwnerAccounts` does the same for a list changed through the files).
- **`jwt` and `session` callbacks** (`src/lib/auth/callbacks.ts`) re-read the `User` row **and its role** from
  the DB on every call (not just at login) and resolve the permissions into the session
  (`session.user.status / roleId / roleName / permissions / holdsAll`, built by `lib/auth/access.ts`). Role
  changes made by an admin take effect on the affected user's very next request, without them needing to log
  out — worth the extra query for a small BDE app. The same lookup is what signs out a **removed member**: their
  row is gone but the JWT stays valid for 30 days, so `jwt` returns `null` (Auth.js then clears the cookie and
  `auth()` resolves to null) and `session` throws rather than return a user without id/status (or a member
  without a role, which the database refuses to store).
- **The public address** (`src/lib/public-address.ts`, **non-negotiable**). Everything the platform sends out is built from
  the address registered in the settings (`APP_URL`): the `redirect_uri` given to 42 on the way out **and** on the way
  back, Auth.js's redirects (the error page), the links of notifications and cards, the feed links. Never from what the
  server believes its address is. In the production image the server listens on `0.0.0.0` and Next.js builds every
  `request.url` from that (`http://0.0.0.0:3000/api/auth/callback/42-school` while the browser asked for
  `localhost:3000`): Auth.js made its `redirect_uri` from that URL, so 42 answered `invalid_grant` ("does not match the
  redirection URI used in the authorization request") and the visitor was sent to `0.0.0.0`. Reproduced against the real
  image, fixed in two places that must stay together: the NextAuth config function sets `AUTH_URL` from
  `registeredAddress()` (read by `signIn()` and `auth()` through `createActionURL`, and by `reqWithEnvURL` for the
  handlers), and the route handlers (`api/auth/[...nextauth]/route.ts`) rewrite the request to `publicOrigin()` first
  (`auth/public-request.ts`) — which is also the fallback when no address is registered: the forwarded host / `Host` of
  the request, **`0.0.0.0` becoming `localhost`**. `registeredAddress()` returns an origin, or null when the value is not
  http(s) or is an unspecified host (an older installation may have saved `0.0.0.0`: it is ignored, and a start-up warning
  says so, rather than locking the sign-in). `isUnspecifiedHost` (`0.x.x.x`, `::`) is refused by `validateAddress` (the
  installer and the settings page: code `addressUnspecified`) and by the `.env` rescue. **`127.0.0.1` / `::1` are written
  `localhost`** (`canonicalHost`, in `validateAddress` and `registeredAddress`): Next.js's `NextURL` rewrites them to
  `localhost` in every URL it builds, so an address saved as `127.0.0.1` gave `127.0.0.1` on the way out and `localhost`
  on the way back. A new place that needs the platform's URL calls `registeredAddress()` / `publicOrigin(headers)`; it does
  not read `APP_URL`, `request.url` or `Host` itself. Tests: `auth/public-address-signin.test.ts` (a server listening on
  `0.0.0.0` that builds `request.url` like Next, the real handlers and config, a 42 that refuses a code whose
  `redirect_uri` differs from the authorization's; mutation-checked: without the rewrite or `AUTH_URL` it receives
  `http://0.0.0.0:<port>/…`), `public-address.test.ts`, and `e2e/signin.mjs` in CI (the whole sign-in in a browser, the
  stand-in 42 playing `/oauth/authorize`, `/oauth/token`, `/v2/me`).
- **The session is resolved once per request.** `getEffectiveSession` is wrapped in `React.cache`: the
  layout, the page and every access check of one render share one resolution, instead of replaying the
  `jwt` + `session` callbacks (3 SQL queries) each time — a page went from 13 statements to 7. It is
  per request, never shared, so a removal or role change still shows on the next request. A page that
  shows only the signed-in person's own data (dashboard, profile) calls `requireApprovedSession()`
  (`lib/auth/require-session.ts`) itself instead of trusting the layout. The `signIn` callback tolerates two
  simultaneous first sign-ins (the loser of the `P2002` race carries on as a return visit) and the
  e-mail is **not unique**: the login is the identity.
- **Fail closed on identity.** `getEffectiveSession` returns null unless the session carries an id, a login, a
  known status, resolved permissions and (for a member) a role; `isApproved` is an allow-list
  (`APPROVED_STATUSES`), never `!== 'PENDING'`; `can()` is false for anything missing or unknown; and any query
  keyed on a user id must never see `undefined` — **Prisma drops a filter whose value is `undefined`**, so
  `where: { userId }` returns every row. Guard the id before the query (`requireUserId` in
  `events/export.ts`). The regression test is `src/lib/auth/removed-account.test.ts` (real NextAuth config +
  forged cookie; its fake database reproduces Prisma's `undefined` behaviour).

- **What Auth.js logs** (`src/lib/auth/logger.ts`). A request refused because of what the visitor sent (a cookie that cannot be
  read, a missing CSRF token, an unreadable callback address or state, an unknown action: `REFUSED_REQUEST_ERRORS`) is
  a one-line warning with no trace and no echo of the value; every other error keeps Auth.js's complete report. A new
  kind of refusal that floods the logs is added to that list; an error that matters never is. The attacks of the quality
  campaign read the logs at the end (`qa/security/logs.ts`).
- **Route guards live in Server Components**, not middleware (`(app)/layout.tsx` redirects
  unauthenticated users to `/`, `PENDING` users to `/pending`; `members/page.tsx` and
  `roles/`, `audit-log/page.tsx` and `settings/` additionally check `can(user, 'members.manage' | 'roles.manage')` /
  `canViewAuditLog` / `canManageSettings`). Every
  session/DB-backed route has `export const dynamic = 'force-dynamic'` — verify this stays true
  when adding new authenticated pages, otherwise Next's static optimization could theoretically
  cache one user's render for another (checked against the prerender manifest when this was
  built: none of these routes were actually being prerendered despite the build output's
  misleading `●` SSG marker, but the explicit export makes it a guarantee, not an accident).
- **Permissions** (`src/lib/permissions/`): the list lives in code (`registry.ts`): core `members.manage`,
  `roles.manage`, plus `<module>.view` / `<module>.manage` for **every enabled module** (managing implies
  viewing) and the extras a module declares in `MODULE_EXTRA_PERMISSIONS`, each with what it implies (an implication
  is not followed transitively: list everything). The events module is the one that has **no `manage`**
  (`MODULES_WITHOUT_MANAGE`): it has `events.propose` (implies view), `events.validate` (implies propose and view) and
  `events.shared_calendar` (see "The proposal circuit"). Check
  with `can(session.user, key)`; server actions and pages re-check themselves — never rely solely on a hidden
  button. The audit log and the settings are **not** permissions: `canViewAuditLog` and `canManageSettings` are OWNER-only
  (a permission a role could hold would let its holder make themselves an owner). Always build on
  `getEffectiveSession`, never `auth()` directly. A module's pages/actions get their access through one
  function (for events: `getEventsAccess` / `requireEventsProposer` / `requireEventsValidator` in
  `src/lib/events/access.ts`) that returns null when the module is disabled — pages treat null as `notFound()`,
  actions throw `Forbidden`.
- **Roles and privilege escalation** (`src/lib/roles/`, **non-negotiable**). One idea: you can only hand out,
  edit or take away what you hold. `guards.ts` has the pure rules (a role is _covered_ by the actor when they
  hold every permission it grants; a role with `allPermissions` is covered only by someone who holds all): no
  granting a permission you lack; no editing/deleting/re-flagging **your own role** or one above you; no
  changing **your own** role; no moving or removing a member whose current role you do not cover, nor assigning
  one you do not cover; never an owner; a role still held (or the default) is not deleted. Colleagues with
  exactly your rights _can_ be moved (everything is audited). `service.ts` applies them and writes the audit
  entry **in the same transaction**; `execute.ts` wraps every action: permission gate, the actor's rights **read
  again from the database inside the transaction**, SERIALIZABLE with retry, a refusal rolls back and comes out
  as a code (`errors.ts`, translated under `roles.errors.*`). While the dev owner simulates a role, the
  simulated rights bind the action and the audit entry says so. Tests: `escalation.test.ts` (real actions on
  `test/fake-roles-db.ts`, which also enforces the database guards), `guards.test.ts`, `execute.test.ts`; they
  were mutation-checked (each rule re-broken must fail a test) — redo that when touching a rule.
- Permissions of a module that is not enabled stay in the role but are ignored (and an edit preserves them);
  the form only offers enabled modules and the server refuses an unknown key rather than dropping it.

## Settings in the database (`src/lib/settings/`)

What used to be two files read at start-up, `bde.config.yml` and `.env`, lives in the database once the platform
has started once: one `PlatformSettings` row (id `platform`; its existence means "installed"). The aim is that
nobody opens a configuration file, and that a setting changes with no rebuild and no restart.

- **Row** : `config` (what `bde.config.yml` held, validated by `src/config/schema.ts` on every load),
  `environment` (the non-secret former `.env` values: `APP_URL`, `FORTYTWO_CLIENT_ID`, `SMTP_HOST/PORT/USER/FROM`),
  `secrets` (a sealed text: `FORTYTWO_CLIENT_SECRET`, `SMTP_PASSWORD`, `DISCORD_WEBHOOK_URL`,
  `SLACK_WEBHOOK_URL`), `source`. The managed keys are listed once, in `settings/runtime.ts` (`SETTING_KEYS`,
  `SECRET_SETTING_KEYS`): a new setting is added there and nowhere else.
- **Sealing** (`crypto.ts`): AES-256-GCM, a random IV each time, the format versioned (`v1.<iv>.<tag>.<data>`) and
  authenticated. The key is **not in the database**: `docker/master-secrets.mjs` creates it once in the `secrets`
  volume and the supervisor hands it to the server as `SETTINGS_KEY` (without it, `npm run dev` and the tests,
  it is derived from `AUTH_SECRET` with HKDF). A database dump alone gives no secret away.
- **Runtime cache** (`runtime.ts`): the settings are loaded into memory when the server starts (`instrumentation.ts`
  → `initializePlatform`) and `getConfig()` / `setting(KEY)` read it, so the 35 readers of the configuration stay
  synchronous. It sits on `globalThis` (Next.js bundles the instrumentation hook and the pages separately: a module
  variable would exist twice). Until something is loaded, every reader falls back on the files and `process.env`,
  exactly as before (`npm run dev`, the tests, an installation not imported yet). **Never read one of the managed
  variables from `process.env` directly: use `setting()`.** Once the database is the source, a stale variable of `.env`
  is ignored on purpose.
- **NextAuth's configuration is a function** (`NextAuth(() => ({ ... }))`, supported by the version we pin): the 42
  application's identifier and secret are read for each request, so they can change while the server runs.
- **Existing installations are imported, once.** At the first start after the update, when there is no row,
  `bde.config.yml` and `.env` are read for the last time: when they are complete (a real owner in place of the
  template's `votre-login-42`, and `.env` passing `validateEnvironment`), they are copied into the row (secrets
  sealed) and the platform is installed; otherwise it runs from the files as before and the start-up checks say
  what is wrong. `BDE_REIMPORT=1` replaces the row by the files again at every start while it is set (for
  deployments driven by files, and to change a setting by hand until the Settings page); incomplete files are
  ignored and the database kept. A concurrent first start is safe (the loser of the unique violation loads the
  winner's row).
- **Losing the `secrets` volume** is survivable by design: the row's non-secret part still loads; the sealed part
  cannot be opened, so the secrets of `.env` (if it is still there) are sealed again with the new key, or are missing
  and the checks name them. **The two halves of a lost volume** (`e2e/lost-secrets.sh`; mutations `qa/mutations/lost-secrets.json`): (1) _the password of PostgreSQL_. The `secrets` service makes a new one and
  PostgreSQL reads `POSTGRES_PASSWORD_FILE` only when it creates a database, so the platform was locked out of its data by a password nobody had ever seen, and neither `POSTGRES_PASSWORD` in `.env` (read only when
  the volume has none) nor `restore.sh --secrets` (that password is in no backup) helped. The `postgres` service of `docker-compose.yml` therefore sets the password of the volume on an existing database **before it
  starts** (`postgres --single`, once for each container: a volume cannot be deleted while its container exists); the volume is always right. It never stops the database, and prints nothing PostgreSQL says, which repeats
  the password. (2) _the sealed settings_. Without the secret of 42 the checks refuse to start, so nobody can type it in Settings: the page is `settings-missing` whenever what is missing lives in the
  database, and gives `BDE_REIMPORT=settings`, the way that works (a value of `.env` alone is read once, when the settings cannot be opened, and never again). Backups therefore save the volume's keys apart (`scripts/backup.sh` writes
  `bde-secrets-*.tar.gz`, `restore.sh --secrets` puts them back; the postgres password is deliberately not in it:
  it only serves to create the cluster, a dump restores into any password).
- **Why a volume and not a file of the project folder**: a named volume belongs to the Docker daemon, so it behaves
  the same on Windows, macOS, Linux and with rootless Docker, where a mounted file was not reliable (see "The
  configuration is baked into the image").

### The settings page (`src/app/[locale]/(app)/settings/`, `src/lib/settings/update.ts`)

OWNER-only (`canManageSettings`; a role simulated in development counts for what it simulates), and read only
while the settings are still in the files (`isSettingsEditable`: no runtime cache, nothing to write to). It reuses the
installer: the same step components (`components/setup/*`) in **"section" mode** (`FrameModeContext`: no
button of their own, nothing takes the focus), the same validators (`lib/setup/validate.ts`, `notifications.ts`, `fortytwo.ts`,
`notify-test.ts`), one copy of each. The forms call an `api` object (`StepApi`) that is the installer's actions on
`/setup` and the settings actions here; both answer `ActionResult` with the same codes (`setup.errors.<code>`).

- **A short list, and one page for each subject** (`lib/settings/sections.ts`, `overview.ts`, `components/settings/settings-list.tsx`; mutations `qa/mutations/menu-settings.json`). `/settings` is nine lines,
  each with what is set today (`settingsStates`, pure: read from the settings and the backups' status, so the list costs no statement of its own); a subject is `/settings?section=<key>` (`readSection`: a closed list, anything else is
  the list), drawn by the same `SettingsPanels`, asked for the panels of that subject only. **The query is a choice of what to draw, never a right**: the page checks the owner first, and every action still checks itself (the matrix
  probes each section as each persona). A platform that reads its settings from files can open the backups and nothing else. The history and the notifications keep their own pages and have a way back to the list. A link to a setting names its
  section (`sectionHref`): the alert when 42 refuses the application leads to `connection`, the first steps to `identity`, the backups' action comes back to `backups`.
- **One bar saves the page, section by section** (`components/unsaved-sections.tsx`; mutations `qa/mutations/settings-save-bar.json`). Each section tells the page how many
  of its values differ from what is saved and how to save them (`useUnsavedSection`: the title, the count, the save that answers whether it went through); the bar
  (`SaveBar`, the one of the notifications) shows the total and the sections, and Save calls **only the sections that changed**, one after the other, each through its
  own action: nothing is written over a section somebody else changed. A refusal holds back none of the others, stays in the bar and takes the focus; a server that
  does not answer keeps what is typed. Cancel draws the sections again from what is saved. A new section calls the hook and has no Save button; the owners and
  "back to the default logo" are not changes waiting to be saved: they happen when their dialog is confirmed.
- **One section, one save, one transaction.** `updateSettings(change, actor)` takes a `SettingsChange` (identity,
  address, oauth, campuses, owner-add, owner-remove, modules, notifications), reads the row **again inside the
  transaction**, applies the change, re-validates the whole result with the Zod schema and `validateEnvironment` (what
  is written always starts), writes only if nobody changed the row meanwhile (`updatedAt` compare-and-set, 3 tries, then
  `conflict`), writes the **audit entry in the same transaction** and only then loads the new settings into the runtime
  cache (`setRuntimeSettings`): `getConfig()` and `setting()` answer the new values for the next request. Nothing to
  restart or rebuild. A change that changes nothing writes nothing (`changed: false`).
- **Every action is an entry point**: `requireSettingsManager()` first (throws `Forbidden` for a crafted request), the
  input parsed again with Zod, validation again in `updateSettings`. A refused change is a code, never a throw.
- **A secret is not a field once it is saved, and no field is a password** (`components/secret-field.tsx`; `lib/settings/secret-tail.ts`; `components/no-password-field.test.ts`,
  `qa/browsers/secrets.spec.ts`). **The incident**: on a fresh installation a browser filled the mail server's user (the text field before a `type="password"` field) with an
  address of another site and put a saved password in the Discord webhook, which was a password field with `autocomplete="off"` (Chrome and Firefox ignore it on a password
  field); the owner then saved, without seeing it, a personal password in place of a secret, and "Send a test" sent it as the address. So: **no `type="password"` anywhere** (a
  test reads every component and fails on one, and on `new-password`), a secret is typed in a `MaskedInput` (a text field with `-webkit-text-security: disc`, which Chrome, Edge, Safari
  and Firefox draw) carrying `NO_AUTOFILL` (`autocomplete="off"`, `data-1p-ignore`, `data-lpignore`, `data-bwignore`, `data-form-type="other"`, no correction, no capital), and the
  identifiers of a service (the user and the sender of the mail server, the UID of 42) carry the same attributes. A **saved** secret is not an `<input>` at all: `SecretField` says
  "Configured" (and "ends with …a1b2" when the server sent `secretTail`: the last four characters of a secret of 16 characters or more, never of a mail password), with
  **Replace** (an empty field) and **Remove**; the server's rules did not change and are tested: a blank secret keeps the saved one, a test uses the saved one when none is typed.
  What could not be played: a browser with a saved password (a headless engine has no manager), so the suite holds what a manager reads, in the three engines, and the real
  installation of a person with a password manager is the check that remains to do by hand.
- **Secrets never go back to the browser, nor to a log or the audit log.** The page gets `settingsView()` (only
  `hasClientSecret`, `hasDiscordWebhook`...); a blank secret field keeps the saved one; the audit metadata says
  `secretChanged` / `changedSecrets: [names]`, never a value.
- **The 42 application is asked to 42 before it is saved** (`verifyFortyTwo`): a wrong pair would lock everybody out.
  Only when 42 cannot be reached can the owner save without the check (`skipFortyTwoVerification`). The campus list and
  the owners' logins are checked with a token of the saved application (`fortytwo-token.ts`, cached, forgotten when the
  credentials change).
- **Owners.** `addOwner` re-checks the login on the intra (a login 42 does not know is refused; a 42 that cannot answer
  needs an explicit `acceptUnverified`); adding and removing both go through a `ConfirmDialog`. The rules are in
  `updateSettings` and tested there: **never oneself** (`ownerSelf`), **never zero** (`noOwner`), no duplicate, at most 30.
  The accounts follow in the same transaction (`syncOwnerAccounts`: listed becomes OWNER, no longer listed becomes a member
  with the default role); the audit entry records who was promoted or demoted.
- **Logo, events, contact address.** The logo (`saveLogo` takes a `FormData`, so the 3 MB `serverActions.bodySizeLimit` of
  `next.config.ts` applies to every action): the size is refused before the file is read, the bytes are checked and
  stored, **then** the settings point to them, and only after that are the older files removed (a failed save leaves
  the previous logo working). The events section (`section: 'events'`): categories are renamed and recoloured freely
  and a new one gets a key made from its name (`categoryKeyFor`, unique, never changed afterwards: events refer to
  it); taking one out while events use it **needs a category to move them to** (`reassign`), and the move happens in
  the same transaction as the settings write, which the audit entry counts (`removed: [{ label, events, movedTo }]`);
  at least one category stays; the hour of the reminder is read on every tick, so it is immediate. The contact address
  (identity section, also asked by the installer) is optional and blank removes it.
- **Effect on running parts.** NextAuth reads the 42 identifiers for each request (function config), so a new secret
  applies to the next sign-in. The reminder scheduler is started when the events module is turned on and **stopped**
  (`stopEventReminderScheduler`) when it is turned off. A change of name, colour or modules is shown by
  `revalidatePath('/', 'layout')`.
- **If 42 refuses the application** (`oauth-check.ts`), the login page says to warn an owner, and an owner who still has
  a session sees an alert with a link to the settings on the dashboard (`OAuthRejectedAlert`) and on the page itself. A
  visitor is never told more than that (the login page cannot know who is an owner). When nobody can sign in at all,
  `BDE_REIMPORT=settings` copies the values of `.env` (and nothing else) into the settings at the next start. It is also
  **the rescue for a wrong address** (`APP_URL=…` + `BDE_REIMPORT=settings`, documented in `docs/en/troubleshooting.md`, `docs/fr/troubleshooting.md`): the
  address is run through `validateAddress` first (so it is written like the installer writes it, and `0.0.0.0` is
  refused), and the log says `ancienne → nouvelle`. There is deliberately no second mechanism. **`BDE_OWNER=<login>`** goes with it: it adds one owner (`withOwner`; it never takes one out),
  for a platform whose only owner was mistyped; whoever can write `.env` already could, by replacing every setting. `e2e/rescues.sh` (the `recovery` job) reads the lines and the commands of these
  sections in the French guide and does them.
- **The page always shows the backups** (`BackupsSection`, see "Automatic backups"), the keys not being in the database, and
  says so loudly when the secrets were found unreadable (`secretsStatus` of the runtime cache: `lost`, `resealed`).
- **Tests**: `update.test.ts` (every section, the owner rules, the concurrent save, no secret in the audit), `actions.test.ts`
  (every action refused unless OWNER, read-only mode), `page.test.tsx`, `settings-ui.test.tsx`, `scheduler.test.ts`, and
  `e2e/settings.mjs` (a real browser against the real image, run by CI after the installer: logo upload and removal, categories, language switch, contact address). The access tests were
  mutation-checked: re-break a guard (`canManageSettings`, `requireSettingsManager`, an action's first line) and one fails.

## The web installer (`src/lib/setup/`, `src/app/[locale]/setup/`, `src/components/setup/`)

A platform with nothing decided (no `PlatformSettings` row and `bde.config.yml` is the unfilled template, the
`votre-login-42` owner) is installed from the browser: `initializePlatform` answers `{ source: 'setup' }`,
`instrumentation.ts` calls `enterSetupMode` and returns **without running the start-up checks, the 42 warning or the
reminder scheduler** (none of them can pass on a platform that has no configuration). A platform whose files are
filled (an installation that predates the database, or a deployment driven by files) is imported instead and never
sees the installer.

- **The only installation path.** A terminal questionnaire (`setup/`, run through its own Docker image and writing
  `.env` and `bde.config.yml`) existed before the installer and was removed with it in place: two ways to do the same
  thing meant two sets of questions, messages and tests to keep equal, and the files it wrote are no longer where the
  settings live. The quick start of the READMEs and `docs/en/installation.md` describe only `docker compose up` (without
  `-d` the first time, to see the box with the code in the terminal or in the Logs tab of Docker Desktop), then
  `docker compose up -d`. Do not bring a second installer back: extend the one in `src/lib/setup/`, which the settings
  page shares.
- **Protection** (`guard.ts`, all of it on `globalThis`, like the runtime settings). A code of 8 characters from a
  31-letter alphabet without look-alikes (`K7QM-4XPD`), made at every start and kept in memory only, written to the logs
  in a box (`mode.ts`; `BDE_HOST_PORT`, passed by compose from `APP_PORT`, is only there to print the right address).
  5 wrong tries lock the entry for 30 s, doubling to 15 min (never a guess, only a delay; a restart gives a new code
  and clears the lock). The right code gives a session: 256 random bits in an `HttpOnly`, `SameSite=Strict` cookie (`Secure`
  behind an HTTPS proxy), 2 h, of which the server keeps only the SHA-256. At most 20 sessions.
- **Nothing is served but the installer** (`src/proxy.ts`, Node.js runtime): every page redirects to
  `/<locale>/setup`, every API route answers 503 `not-installed`, except `/api/health`. The state is read from
  `globalThis`, which the proxy shares with the server. **Two traps met while building it**: the `matcher` is a
  regular expression compiled by Next, and a lost backslash (`.*..*` for `.*\..*`) made the proxy see only `/`
  (`proxy.test.ts` checks which paths it sees); and a redirect built from a relative `Location`, or from
  `request.url` (the container's own host name behind Docker), is refused or wrong, so it is cloned from
  `request.nextUrl`, which carries the host the visitor used.
- **The address step never proposes nor accepts `0.0.0.0`** (see "The public address"): the proposal is
  `originOfRequest(headers)` (a browser on `0.0.0.0` gets `localhost`), `validateAddress` refuses it, and the screen
  **warns, without blocking**, when the address typed is not the one of the browser (`addressNotice`, compared with
  `window.location.origin` after hydration: 42 sends the visitor back to the saved address, and the sign-in cookies belong to
  the address it started from, so another name or port cannot succeed). The same component serves the settings page.
- **Server actions** (`actions.ts`, one per step). Every one answers 404 once installed (`isSetupMode`), `session` without
  the installer cookie, re-validates its input with Zod and the validators of `validate.ts` (the browser is not
  trusted), and keeps the answer in the server's memory (`draft.ts`: per session, lost on restart, which also changes the
  code). **A `'use server'` file may only export async functions, and each export is a public entry point**: the
  helpers (`session.ts`) live outside. What goes back to the browser is a **code** of what is wrong (translated by the
  page: `setup.errors.<code>`, a test checks every code the actions can answer has a sentence in both languages) or a
  `DraftView` (`toView`): no secret, only whether there is one. The 42 secret travels in the body of the token request
  only; the token of the application stays server side to list the campuses and check the logins.
- **Finishing** (`finishInstallation`): `buildInstallation` assembles the configuration and the settings from the draft
  and checks them with the schema and `validateEnvironment` the platform applies at start-up (so what is written always
  starts), `installPlatform` creates the row (`source: 'installer'`, unique id: two people finishing at once, the loser
  gets a 404) and loads it into the runtime cache, then the code, the sessions and the drafts are forgotten and the reminder
  scheduler starts. The action **does not touch a cookie**: that would make Next reload the page, which no longer
  exists, before the last screen is read. From then on `/setup` is a 404 for good; there is no way to reopen it.
- **The 42 client** (`fortytwo.ts`): the credentials are checked with the client-credentials grant, the campuses listed
  (paged, 600 ms apart, a 429 waited out), a login looked up; 8 s timeouts; every failure is a code
  (`invalidCredentials`, `rateLimited`, `network`) and the person may go on without the check (campuses typed by hand).
  `FORTYTWO_API_URL` replaces the address of the API for the end-to-end tests (`fortyTwoApiBase`, used by the installer's
  checks and by the sign-in provider: `e2e/signin.mjs` plays a whole sign-in). It is never set in a real installation.
- **Tests**: unit tests for each piece, the real French messages in `setup-ui.test.tsx`, and `e2e/install.mjs`, run
  by CI against the real image: a browser (`puppeteer-core` driving the installed Chrome) goes through every step with
  `e2e/mock-fortytwo.mjs` standing in for the 42 API, then checks the installer is a 404 and no secret was in a page, a
  log or the database in clear.

## Configuration: bde.config.yml vs .env

- **`bde.config.yml`** is _versioned_ (committed) — each BDE's fork edits it directly, no
  secrets in it. Validated with Zod (`src/config/schema.ts`) on every load, cached after first
  read (`src/config/index.ts`). `bde.config.example.yml` is the annotated reference copy.
  An optional git-ignored `bde.config.local.yml` replaces it when present (full file, no merge) so
  personal values stay out of commits — see `docs/en/configuration.md`.
- **`.env`** holds only secrets/machine-specific values (DB credentials, `AUTH_SECRET`, 42 OAuth
  client id/secret, SMTP, webhook URLs) — never committed.
- **Startup validation, in two places.** `bde.config.yml` is validated in `next.config.ts` (it fails
  `next build`/`next dev` fast, before any compilation) **and** again when the server starts, from
  `src/instrumentation.ts` → `src/lib/startup-checks.ts`. The second one is not redundant: a
  standalone production build (the Docker image) **never evaluates `next.config.ts` at start-up**,
  its config is inlined in `server.js`. `.env` is checked only there (`src/config/env.ts`, pure and
  unit-tested): required variables (`AUTH_SECRET` ≥ 32 characters, 42 OAuth id/secret, `DATABASE_URL`),
  plus the SMTP/webhook variables of the channels the _events_ notifications actually use (the
  `member*` notifications are not wired, so they don't count). Errors refuse to start with a French
  message a non-developer can act on (the container then restarts in a loop; `docker compose logs
app` shows it); warnings (placeholder owner `votre-login-42`, public `http://` `APP_URL`) don't block.
  **Never check `.env` at build time**: the image is built without it — `instrumentation.ts` skips
  `NEXT_PHASE === 'phase-production-build'`.
- `src/instrumentation.ts` is compiled for the Edge runtime too, so it does nothing but
  `await import(...)` its Node-only modules behind `process.env.NEXT_RUNTIME === 'nodejs'`
  (static imports of `node:fs`/Prisma there fail the Edge bundle with `UnhandledSchemeError`;
  verified: `next build` emits only `instrumentation.js`). Keep every import in it dynamic and guarded.
- `bde.config.local.yml` (git-ignored) replaces `bde.config.yml` when present, whole-file, no merge.
- `src/proxy.ts` (`middleware.ts` until Next.js 16, which renamed the file convention) runs on the **Node.js
  runtime**, the only one a proxy has. It doesn't read `bde.config.yml`: the interface
  language comes from the URL (`/fr`, `/en`; the default `"fr"` is hardcoded in `i18n/routing.ts`, which
  client code imports and so cannot read the config). `bde.defaultLocale` is **the language of outgoing
  notifications**, nothing else — wiring it into routing was judged not worth a config read in the
  proxy for a visitor whose browser language is neither French nor English.

## Notifications

- **One message per fact** (`channelsFor`, `PERSONAL_NOTIFICATIONS`, `events/notifications.ts`, `events/one-message-per-fact.test.ts`). Validating a proposal is ONE fact. It used to send
  `eventApproved` (a team card) and `eventConfirmed` (the announcement) to the same room in the same second. Now the room gets the announcement only, and
  `notifyEventConfirmed(eventId, { reviewerLogin })`, called by `announceStatusChange` for a move `approve`, adds the `review` facts (author, validator) when the event has a
  `proposedAt`; the answers to a proposal (`eventApproved`, `eventRefused`) are **personal**: `channelsFor` keeps only their e-mail (like the e-mail of `memberRemoved`, read time:
  **nothing is rewritten**; `isOffered` hides the chat boxes, `parseNotifications` forgets them when the page saves, `channelsOfType` offers the e-mail template only, the stored
  Discord and Slack templates stay in the database), and the announcement e-mail leaves out the author who gets the personal one. The other chains were audited and send one message per
  fact: a refusal (an e-mail, no announcement); the requests to the staff (`intraRequested`, another audience: the staff, in its own room or, without a webhook, the BDE's room);
  `intraPublished` / `intraRefused` (the answer of the staff, another fact); the edit of a published event (nothing for the members, `intraChanged` for the staff only); a deletion
  (`intraCancelled` only for an event that was on the intra); a series (one message for the confirmed part, one for a date confirmed alone, a cut inherits the claim); the approval of a
  member (an e-mail to the member and a team message: two audiences). A new notification for a fact that another already announces to the same audience is a mistake: say it in the
  existing message. **`{@author}`** (a group of `mention-groups.ts`) in the announcement: one person, the author of a proposal that somebody else validated, by the id of their
  profile; the platform's own message above the card (`TemplateContext.defaultAbove`, set by `templatesFor` only for a channel where the BDE saved **no** template and only when
  the author gave an id) is "`{@author}` your proposal was validated"; a saved template is never completed behind its back. The ids are asked on the profile as soon as the events module is on.
- **Several channels per notification, independent** (`src/config/schema.ts`, `lib/notifications/deliver.ts`, `lib/setup/notification*.ts`,
  `components/setup/step-notifications.tsx`). `notifications.<type>` is a **list** of channels among `NOTIFICATION_CHANNELS`
  (`discord`, `slack`, `email`), written once and in that order; `[]` sends nothing (there is no `none` channel, no adapter that
  does nothing). **The schema still reads the old value** (`'discord'` is `['discord']`, `'none'` and a missing key are `[]`, in
  `readNotifications`): a `bde.config.yml`, and the `config` JSON of a settings row written by 1.0.0 to 1.4.0, keep their meaning with
  no migration and no rewrite (the update suite ticks them: `NOTIFICATION_BOXES`); the lists are written the next time the settings
  page saves. **Every reader goes through `channelsFor(config, event)`**, which also drops the e-mail of `memberRemoved` (the person
  removed is never written to: an older file could list it). `deliver()` sends on **every** channel of the list at the same time
  (`Promise.all` over channels that each catch their own error): a webhook that is down never holds back the e-mails or the other
  channel, cancels nothing already sent, and the result says what happened on each (`channels: { discord: { sent, failed } }`); the
  caller stays in `after()`. The presentation of each channel is isolated the same way (`rich.ts`, `isolated()`): a card that cannot be
  built leaves the message plain for that channel, the others untouched. One message carries the presentations of all its channels
  (`discord`, `slack`, `email`), and each adapter reads its own; what differs by audience is the e-mail's own (`EmailContent.subject`:
  `memberApproved` speaks to the member by e-mail and informs the team on a chat channel, from one notification).
- **Templates: what a BDE changes, over what the platform sends** (`src/lib/notifications/templates/`). A template (`TemplateContent`) is
  **a set of changes, every field optional, and an absent field means "as the platform does it for that channel"**: its own title icon, its own
  order of facts, its own button label. A template that says nothing renders exactly the notification as it has always been, which
  `golden.test.ts` holds to the byte (the files of `notifications/__golden__/`: every kind of every channel, in both languages, for a complete
  case, a bare one, one longer than any limit and a hostile one; a change of look is a change of these files, read by a person) and
  proves for an empty template and for a template that lists every fact in its native order. So a BDE only writes down what it wants
  different, and what it did not touch follows the platform when a later version improves it. The builders of the three channels
  (`events/discord-embed.ts`, `slack-blocks.ts`, `email.ts`, `members/…`) take `context: { template?, bdeName?, locale? }` as their last
  argument. The senders (`events/notifications.ts`, `reminders.ts`, `members/notifications.ts`) get them from `templatesFor(type)` (below).
  - **Items.** What a notification shows is a list of items (`ItemId`: `when`, `where`, `description`, `category`, `assignees`, `repeats`, the proposal
    circuit's `proposedBy`, `reviewedBy`, `reason`, a member's `summary`, `login`, `campus`, `role`, `actedBy`, and the free texts `text:<key>`), the set
    depending on the type (`catalog.ts`: `ITEMS`, `nativeOrder`, `VARIABLES`). **Each channel has its own native order, and they differ** (Discord leads with
    the date and the place as headings, Slack with the description, an e-mail lists the facts in a table), so `items.order` is `native` (the BDE
    switched facts on and off, each channel keeps its order) or `custom` (the BDE's order, applied **within what each channel can order**: Discord orders its headings
    and its fields each on their own, Slack its top sections and its columns). An item that is not in the list is not shown, which is how a fact a later version adds does not
    appear in a template that predates it. `resolveItems` is the one function that decides; a builder loops over its result and routes each item to the place its channel
    gives it.
  - **Text.** A text of a template holds words, `{variables}` (`VARIABLES` per type, replaced by `eventValues` / `memberValues`) and, **in the free texts only**,
    `**bold**` and `_italic_`, turned into each channel's markup (`toDiscord`, `toSlack`, an e-mail's `<strong>` and `<em>`). `{{` and `}}` write a brace. **Only what is
    typed in the template is read as a variable or as formatting**: what a variable stands for comes from members, is put in as plain text and never read again (`text.test.ts`).
    Titles, labels, footers and subjects are plain: no formatting there, a subject is text for the mail client and not HTML.
  - **"Absent" means different things, on purpose**: no `emoji` is the channel's own (Discord has one for each fact, Slack and e-mail none) and `''` is none; no
    `button.enabled` is what the channel does (a button in Slack and e-mail, a link line in a Discord card for a request); no `preheader` is built from the kind, the date and the place;
    no `note` is the note about the calendar file when one is attached; no `color` is automatic (the category's, or the kind's for a member).
  - **A channel's template starts as a copy of the shared one** (`cascade`: the channel's field over the shared one, field by field, then the platform's): customising a channel keeps what
    was shared at that moment, and the two no longer move together. The e-mail of an approved member speaks to that person while the chat channels inform the team: it is its own
    message and the shared template does not reach it (`sharedChannels`), and nobody writes to a removed member (`channelsOfType`).
  - **Storage** (`NotificationTemplate`, `NotificationTemplateVersion`, `NotificationMention`; migration `20261023120000_notification_templates`). **No row is the platform's
    own**, so nothing is written for a BDE that customised nothing and the migration holds no data: a template exists exactly when a person saved one, for a (type, scope)
    where the scope is `all` or one channel. The history is append-only (a version for each save, reset and restore, the last 50 kept, `version` counted by the
    history so a number is never reused after a reset), `basedOnRevision` records the platform's revision the template was written over (`revisions.ts`: what the BDE wrote is never replaced
    when the platform changes, the editor says what changed and the BDE decides; a variable is never removed and an item never changes meaning in a minor version),
    and CHECKs of the migration hold what Prisma cannot (the scopes, the shape of a mention's name and of a Discord or Slack identifier, which kind belongs to which platform).
    The authors are plain-text logins next to a `SetNull` key, like `AuditLog`.
  - **Writing** (`service.ts`). Every operation (`saveTemplate`, `resetTemplate`, `resetType`, `restoreVersion`, `acknowledgeRevision`, `addMention`,
    `removeMention`) runs in one SERIALIZABLE transaction with its audit entry (retried, then a `conflict`: two saves at the same time once both went through, found by
    `service.db.test.ts` on a real PostgreSQL), validates again what it is given with `validateTemplate` (`schema.ts`: the same function the editor will use, every refusal a
    code and a place, `items.list.2.label`), refuses a save over a version the editor did not see (`expectedVersion`), writes nothing when nothing changed, and answers a code
    for what happens to somebody who did nothing wrong. A restore **checks the old version again** (a mention deleted since would make it unusable). A mention cannot be
    deleted while a template spells it. The audit entry says who, which notification and scope, the fields that changed, the mentions the template reaches and the address of its button
    (both reach other people), never the text. The in-memory fake (`test/fake-templates-db.ts`) serves the unit tests; the real database serves `service.db.test.ts`, which
    runs in the `migrations` job.
  - **Sending** (`resolve.ts`). `templatesFor(type)` reads the rows and the directory when a notification is sent and gives each channel its context: the channel's template over the
    shared one over the platform's, field by field. **A template that cannot be used is not used and the platform's own is sent**: a content that is no longer valid
    (checked again with `validateTemplate`, the directory of the moment), one half of which is (nothing is half applied), a build that throws (`build` builds again without the template),
    the database being unreachable. The reason is logged and noted on the row (`lastFallbackAt`, `lastFallbackReason`, at most hourly) for the editor to say. A notification is never lost
    to a template.
  - **Mentions** (`mentions.ts`, **non-negotiable**). A mention is the only way a message of the platform ever pings, and it is written by the BDE in a template. **Only the message above the
    card (`above`) can ping** (Discord does not notify for a mention inside a card): `renderAbove` writes it for a platform, defusing every word typed in the template and everything a variable
    stands for, and writing in Discord's or Slack's markup only the mentions the template spells (`{@everyone}`, `{@here}`, `{@channel}`, a group of accounts, `{@role:bureau}`, `{@user:paula}`,
    `{@group:bureau}`, the names standing for identifiers of the BDE's directory). What comes out is a `TrustedText` that the adapters post as it is and are given by nothing else
    (`DiscordPayload.above`, `SlackPayload.above`), with, for Discord, the list of whom it may ping (`allowed_mentions`: everyone only if the template says `@everyone` or `@here`, plus the
    listed roles and users, which must still be in the text after it was cut to 2000 characters). Everything else in a card is neutralized by the adapters, as before, whether a template is applied or not.
    A template for all channels may mention what either platform's directory knows (the other platform's message leaves it out), and no other field of a template may hold a mention
    (`validateTemplate`: `mentionNotAllowed`). The button's own address (`button.url`) is `https` only, with a host and no credentials, and audited.
  - **The style of the BDE** (`style.ts`, `style-store.ts`, model `NotificationStyle`; mutations `qa/mutations/notification-style.json`). What every notification looks like, said once: the tone (sober,
    detailed, fun), the colour, the emoji of the title, the signature, and whether the people a message concerns are mentioned (`CONCERNED`). It is **one more layer of `cascade`**, under the
    templates: `styleLayer(type, channel, style)` is an ordinary `TemplateContent`, so the builders know nothing of it, and an absent field is the platform's own. **No style is the
    notification of before, to the byte.** The fun tone brings a sentence (`templates.style.words`, in the BDE's language) in `intro`, a field any template can have: a sentence before the facts. Bad news (a
    refusal, a removal, a failed backup) has none, and no tone hides what a message is for (`ESSENTIAL`). A style that cannot be read is no style. The mention of the author of a proposal follows
    the style when it says something (`mention`), and the rule of before when it does not.
  - **The conversion of the templates written before the style** (`convert.ts` pure, `convert-run.ts`). The migration `20261223120000_notification_style` leaves a row that asks for it
    (`conversion: { status: 'pending' }`) **only where there are templates**; the next start does it, before anything is sent, in one SERIALIZABLE transaction with its history (action `convert`) and its audit
    entry (`notification_style.convert`). What every notification that is sent repeats (colour, emoji, footer; two notifications at least) becomes the style; what a notification says the same way on every
    channel is written once; the rest stays on its channel. **A plan is written only if every message is drawn exactly as before** (`differences`: each type and channel, old templates against new ones, by the code
    that draws the real ones), else a smaller plan is tried, then none. A failure never stops the platform: the templates stay, and it is tried again at the next start. A random test (60 seeds) holds the
    rule itself; `convert-run.db.test.ts` the transaction, on a real PostgreSQL.
  - **Groups of accounts** (`mention-groups.ts`, `mention-people.ts`; mutations `qa/mutations/mention-groups.json`). `{@assignees}` (the members in charge **of the date** the message is about),
    `{@author}`, `{@validators}`, `{@managers}`, `{@staff}` and `{@owners}` stand for accounts, each pinged by the id of its profile. `GROUPS_OF` says which notification offers which group: a group a
    message has nothing to say to is not offered and is refused (`mentionNotForType`). `templatesFor(type, subject)` looks up **only the groups the saved templates spell** (`subject` carries the author and the
    logins in charge; whoever holds a right is read like the recipients of the e-mails, `holdersOf`), a group that cannot be read mentions nobody and the message goes. Somebody in two groups is written once; a
    long group is cut between two people, so that what Discord is told is what is written.
  - **"Whom to mention?" are boxes over the text** (`mention-choice.ts`, `MentionChoices`): a ticked box IS the mention spelled in `above`, so there is one thing stored, and templates of before need no conversion.
  - **The permission** `notifications.templates` (core, in the registry) is the only way in: the generic escalation rules of `roles/` apply unchanged (nobody grants it without holding it). `requireTemplateEditor` is the
    gate of every action (`templates/access.ts`). The settings of the channels themselves (the webhooks, the mail server) stay the owners'.
  - **Privacy.** The columns that can hold a person are classified in `qa/privacy/personal-data.test.ts` and the personal export lists what the account did (the notifications it customised and
    the versions it wrote, the mentions it added), never what the templates say.
  - Tests: `templates/*.test.ts` (the text, the items, the catalog, and `render.test.ts`: what each field of a template changes in each channel and in no other), mutation-checked
    (`qa/mutations/notification-templates-engine.json`, and `notification-templates-storage.json` for the storage, the mentions and the resolution).
  - **The page** (`app/[locale]/(app)/notifications/`, `components/notifications/`). Everything about the notifications is on one page (menu entry "Notifications"; `getTemplateEditor`, otherwise
    back to the dashboard): where to send, the style of the BDE, each notification. A BDE that stops after the style is done; changing one notification (`?type=`) is a second page and is optional.
    - **Two rights on one page.** The addresses and passwords of the channels are the owners' (`getSettingsOwner`; the actions of the settings, `requireSettingsManager`), and the page gives nobody else their details.
      The style, the words and **which notification goes to which channel already linked** belong to whoever holds `notifications.templates` (`saveNotificationsPage`, section `notification-matrix` of `updateSettings`,
      which cannot touch a secret). An owner who still owes an id sees the channels only (`channels-only.tsx`): see "The owner is never locked out".
    - **A channel is linked by a message that went through** (`channel-tiles.tsx`): the window of a channel sends the test, takes the owner's own id for that platform (`saveMentionIds` with `linking`, which counts from an
      owner only), then saves. A test that fails saves nothing, says why and gives the focus to the field. Removing a channel asks first and takes its notifications with it.
    - **One bar says what is not saved** (`components/save-bar.tsx`): the count, Save, Discard; a link out of the page asks first, and so does the browser. The passing messages (`sonner.tsx`) stand over the bar
      (`--save-bar`): they covered its buttons for four seconds, which Playwright, who waits, did not show and `e2e/actions.mjs` did. A first fix gave the bar a fixed height; the same script then lost a click one time in
      three on `main`: a message slid in from the bottom, in front of Save, and at the end of the page the bar is higher than that height. So the bar **measures** where it is, and a message fades in place.
    - **A text is changed where it is** (`editable-text.tsx`, `slots.ts`): the picture is the real notification (`previewTemplate` → `renderPreview`, the code that draws the real one, debounced and ignoring stale answers)
      drawn with a marker in place of each text that can be changed, and the browser puts a field there. The variables are pills, a paste is plain text, what is typed is read back as identifiers (`variable-names.ts`). A text
      node that holds only a zero-width space stands next to a pill, because Firefox types nothing where the cursor has no text; it is never stored.
    - **Only what differs is stored** (`edit.ts`, pure): a text, a fact or a mention that says what the style says is not written down, so it keeps following the style. The subject of the e-mail follows the title. A
      change goes to the template for all channels; a channel that already had its own text keeps it until somebody takes the common one: no new text for one channel is created here.
    - **Saving**: `saveNotification` takes every changed scope with the version the page read. Each is one transaction; what was saved before a refusal is said with its version, so that saving again is not a conflict with
      oneself. A version somebody else saved is a notice, never an overwrite. Restoring a version and marking an improvement as seen load the page again (`ActionTarget`, `?notice=`); `e2e/actions.mjs` plays each.
    - **The test message** (`test-send.ts`): the channel's real adapter, what is on screen, one per channel every ten seconds (a failed one counts), the e-mail to the address of the person who asked. A test mentions
      **only the person who asks**, by the id of their profile, in the place of every mention (`testMentions`, `withTesterOnly`), and one sentence says whom the message will mention for real (`templates.testMentions`): the plain name
      of a group behind an "@" looked like a mention that was broken. Without an id nobody is mentioned, no "@" is written and the sentence says it. The person can turn the real mentions on and confirm (they then stand for the author and the members in charge); a failure is a short reason with no address (`describeSendError`).
    - **The directory of mentions** (`mention-tools.tsx`): names are made from the label (`mentionKeyFor`), the identifier is checked by the service, a name still used cannot be removed (`mentionInUse`).
    - Tests: the pure files next to them, `notifications-home.test.tsx` and `notification-editor.test.tsx` (real French messages, mocked actions), `actions.test.ts`, `pages.test.tsx`; `qa/access`,
      `qa/security/templates.ts`, `qa/browsers/notifications.spec.ts` and `templates.spec.ts` (three engines, a phone; `channels.ts` links a channel through the action, since the page wants a real one), axe and the
      visual suite; mutation-checked (`qa/mutations/notification-templates-editor.json`).
- **The table** (`lib/setup/notification-matrix.ts`, pure and tested; `components/setup/notification-table.tsx`,
  `notification-channels.tsx`). The step of the installer (the page of the notifications has its own look on the same rules): a panel per channel (what it needs, a badge, its own
  test, a **removal that is marked and only done by the Save button**) and a table of a row per type and a column per channel. **A
  box is only tickable for a channel that is configured** (saved and not removed, or typed), the e-mail box of `memberRemoved` does
  not exist, a column has a shortcut (which ticks only the boxes that can be ticked, in the rows shown: the events rows are hidden
  while the module is off and keep what they hold), and under 640 px the `Table` primitive is a list whose boxes are lines of 44
  px. The server does not trust the page: `parseNotifications` (`lib/setup/notifications.ts`) refuses a box on a channel that is not
  set up (`channelNotConfigured`) and the removed member's e-mail (`removedNotEmailed`), keeps a blank field's saved secret, and
  forgets a removed channel's; `updateSettings` audits the types that changed (`channels: { type: { from, to } }`), never a secret.
- **The test message** (`lib/setup/notify-test.ts`, `lib/notifications/test-message.ts`). One test per channel, through what is typed
  or saved for that channel only (`parseChannelForTest`: a typo in another channel does not stop it), by **the adapter a real
  notification uses** (constructed with the typed webhook or server) and with **the real card or e-mail** of an invented event, kind
  `test` of the event builders: the person sees their channel as it will look, with the name, the colour and (installed) the logo. A
  failure is a short reason, with no address and no secret. **A mail test says one of four words** (`describeMailError`: `authentication`, `rejected`, `connection`, `failed`): the mail server is the one typed, so the test is a way to knock at any address the platform can reach, and what each refusal says (a closed port, an open one that is not SMTP, a metadata service) would tell which doors are open. Every way of not reaching a server is `connection`.
- `src/lib/notifications/`: `NotificationAdapter` interface, adapters for email (nodemailer/SMTP),
  Discord webhook and Slack webhook. `notify(channel, message)` and `notifyMany(channel, messages)` send through one channel. The events
  module sends `eventConfirmed` / `eventReminder` and, for the proposal circuit, `eventProposed` / `eventApproved` /
  `eventRefused`; `src/lib/members/notifications.ts` sends
  `memberPending` (new account created in the `signIn` callback → owners and holders of
  `members.manage` by email, or the chat channel), `memberApproved` (email goes to the member, chat
  gets a team message) and `memberRemoved` (**chat only, never an email to the removed member**: the
  `email` channel sends nothing). Notification keys added after the first release must default to
  an empty list in the Zod schema so old configs keep validating. Callers must treat notification as
  best-effort: run it in `after()`, never let it throw into the action that triggered it. The shared
  `deliver()` (`src/lib/notifications/deliver.ts`) sends an email batch over **one SMTP connection**
  (`notifyMany` → `EmailAdapter.sendMany`), isolates failures per recipient and only logs; text builders are pure (`members/messages.ts`, `events/messages.ts`) and use
  `getNotificationTranslate`. **Texts sent to Discord/Slack are neutralized in the adapters**
  (`sanitize.ts`: `@everyone`/`@here`/`@channel`, `<!channel>`, `<@id>`, Slack `<url|text>`; Discord
  also sends `allowed_mentions: { parse: [] }`) — every caller gets it, a new adapter must do the same (the one exception is the message above a card, `TrustedText`, see "Mentions").
  A member-notification channel that is not set up in `.env` is a **startup warning, not an error**
  (`env.ts`): those keys sat in every config before they sent anything.
- **A link a member typed is not a link of the card** (`defuseDiscordLinks`, `notifications/sanitize.ts`; audit of v1.6.0). Discord draws `[Ticket office](https://elsewhere)` as a link that says one thing and goes to another, inside a card that carries the BDE's name and logo. The two Discord builders (`buildEventEmbed`, `buildMemberEmbed`) run the facts they are given through it first: a zero-width space between `]` and `(`, in every string at any depth, so the title, the place, the names, the comment of a refusal and the template's variables are all covered; the links the platform writes itself (the title's address, the buttons) are added after. Mentions were already neutralized by the adapter. Slack escapes `<`, which is the only way to make a link there.
- **Discord cards** (`docs/en/notifications.md`). On the `discord` channel a notification is an _embed_, built
  next to what it says (`events/discord-embed.ts`, `members/discord-embed.ts`) on the Discord-specific parts
  in `notifications/discord-embed.ts` (colours, `<t:…>` date markup, `fitEmbed` = every limit of Discord:
  256/4096/1024/25 fields/6000 in total, cut with “…”). **One layout for every card**: the essentials are large
  headings in the description (`-# KIND` in capitals, `### 📅 when`, `### 📍 where`, the text as a `>` quote, a
  zero-width-space line between blocks: a truly empty line is collapsed, and `fitEmbed` keeps a field made of it),
  the secondary facts are small inline fields with an icon, and the title carries the icon of the kind. The helpers
  are `kindLine` / `headingLine` / `quoteBlock` / `oneLine` / `BLANK_LINE` (`notifications/discord-embed.ts`):
  **anything a member typed that lands in a heading goes through `oneLine`** (a place or a login must not open a
  second heading), a quote keeps every line (a blank one as `> ​`). `withDiscordCard` signs the card (`signCard`: the
  BDE's name and logo as `author`, its logo as the thumbnail of a card without a picture of its own — an event; a member
  keeps their 42 photo — and no logo when none can be read); a new card follows this layout and leaves the
  signature to it. `withDiscordCard` (`discord-card.ts`) adds the card to
  a message **only when Discord is one of the event's channels** — email and Slack never build one and keep their
  plain `subject`/`body`, which Discord also falls back to. The adapter neutralizes **every text of the card**
  (`neutralizeEmbedForDiscord`) and always sends `allowed_mentions: { parse: [] }`. The sender (`sender.ts`)
  is `bde.name`; its picture is the webhook's own (see "A picture is carried, never an address"). A new notification
  that should be a card gets a builder + a `withDiscordCard` call; who did an action is passed by the action
  (`ctx.actor.login`), the row being deleted before the message goes out.
- **Slack cards** (`docs/en/notifications.md`, Block Kit). Built like the Discord ones (`events/slack-blocks.ts`,
  `members/slack-blocks.ts`, the shared parts in `notifications/slack-blocks.ts`) and chosen with the others by
  `withRichMessage` (`notifications/rich.ts`: only the builders of the event's channels are ever called). **The
  message is `{ attachments: [{ color, fallback, blocks }] }` and has no top-level `text`**: Slack shows a message's
  `text` in the channel above the card, which would say everything twice; the summary for push notifications is
  the attachment's `fallback` (a test forbids a top-level `text`). A member's text in a `mrkdwn` field goes through
  `neutralizeForSlack` (cut first, then escaped, never mid-entity); the platform's own `<!date^…>` markup is added
  after, and `fitSlackPayload` — applied by the adapter to whatever a caller built — lets nothing through but that
  strict markup (every other `<…>` becomes text), cuts to Slack's limits, drops blocks Slack refuses. The app
  that posts is the BDE_Network Slack app created from `docs/slack-app-manifest.yml` (a test ties the docs link to it):
  name and icon are the app's, a webhook cannot change them per message.
- **A picture is carried, never an address** (`lib/branding/message-logo.ts`, `outgoing-pictures.test.ts`, mutations `qa/mutations/message-pictures.json`). Discord, Slack and most webmails load a picture from **their own** servers. The
  platform of a BDE is often reachable from its school's network only, and **a request the server makes to its own address succeeds there**: it proves nothing, and the card showed a broken picture. So no message holds an address of the
  platform for an image. A Discord card gets the file (`multipart/form-data`, `attachment://logo.png` for the author's icon and the thumbnail; the adapter sends only the files a card shows, since Discord draws the others under the message); an
  e-mail carries it inside (`cid:bde-logo`, `LOGO_CID`), 256 KiB at most because each person gets a copy; a Slack webhook takes no file, so the footer has the name alone; the avatar of a Discord webhook can only be replaced by
  an address (`avatar_url`), so it is not. The file is the 192 px icon of the logo, else the logo, else the platform's. The one picture given by its address is the 42 photo of a member, on the public site of 42. `resolveLogoUrl` is for the
  browser of whoever edits a notification, and for nothing that leaves: the test of a template once went out with it, `localhost` included.
- **Designed e-mails** (`docs/en/notifications.md`). On the `email` channel a notification carries an
  `EmailContent` (`html` + `text` + optional logo and `.ics`) next to its plain `subject`/`body`: built by
  `events/email.ts` / `members/email.ts` from the one layout `notifications/email-layout.ts` (`renderEmail`, a
  pure function of a model) and added by `withEmailContent` **only when e-mail is one of the event's channels**. The
  layout is for the worst clients, not browsers: tables, inline styles, `bgcolor`, a VML button for desktop
  Outlook, a hidden preheader, a `<style>` only for dark mode / narrow screens. **Everything inserted goes
  through `escapeHtml` / `httpUrl` / `normalizeHex` in that file** (never concatenate a member's text into the
  HTML elsewhere). The logo is inside the mail (`signedEmail`).
  **The look is the interface's, written out** (a mail client has no stylesheet of ours): the grounds and inks of each theme are
  `EMAIL_TOKENS` (`notifications/colors.ts`: `--bg`, `--surface`, `--ink`, `--muted`, `--line` of the light and the dark theme), the
  corners are the radii of the interface (card 24, logo 12, a pill for the button), the **button is the BDE's colour** worked out by
  `deriveAccent` as on the platform (`brand.accent`: kept when white or near-black text reads on it at 4.5:1, else darkened), and the
  **bar says what the message is about** (the category of an event, the status of a member notification). The status colours of the
  cards (`MEMBER_COLORS`: request, approval, removal) are the `--warning`, `--success` and `--danger` tokens halfway between their light
  and dark values, so that the bar reads on both themes of Discord and Slack. `colors.test.ts` reads `globals.css` and fails when
  one of them drifts. One word per thing in the texts: an access request is **approved** or refused (the glossary), never "validated".
  A confirmation attaches the `.ics` through nodemailer's `icalEvent` (every occurrence to come, same UIDs as the
  feeds); a reminder does not. `memberRemoved` never sends an e-mail. In development `docker-compose.dev.yml`
  points `SMTP_*` at Mailpit (<http://localhost:8025>) unless `DEV_SMTP_*` say otherwise.
- **The icons and the preview of a link** (`lib/branding/icon-links.ts`, `icons.ts`, `draw-icons.ts`, `serve.ts`; `app/api/logo/icon/[size]`, `app/api/manifest`, `app/favicon.ico`; `public/icons/`; tests `icons.test.ts`,
  `metadata-private.test.ts`, `qa/browsers/icons.spec.ts`; mutations `qa/mutations/icons.json`). The head of every page comes from the layout (`brandMetadata`): the tab (48, 192), the iPhone (180, opaque), the manifest, and
  `og:`/`twitter:` tags that say **the BDE's name, its logo and one generic sentence, and nothing else**: the platform is private, so the preview of a link to an event must not name the event or a person. That is
  held by structure: every page's `generateMetadata` is `pageTitle(...)` (a catalog message), the layout is the only file that writes `openGraph`/`twitter`, and a page that wants more adds itself to a list in
  `metadata-private.test.ts`, which is a decision. By default the icons are the files of `public/icons` (made from `public/logo.png`); with a logo of the BDE they are `/api/logo/icon/<size>?v=<version>`, **the version in
  the address** so that a new logo is a new address (no cache keeps the old icon) and the default comes back when it is removed. **The sizes are drawn by the owner's browser** (a canvas, when the logo is sent; the image has
  no sharp or any codec, ~25 MiB it would weigh) and the server re-reads each one on its bytes (`checkIcon`: a PNG of exactly the size, 256 KiB at most), dropping what is wrong without refusing the logo; a size that is
  missing is the logo itself. They are stored `logo-<version>.<size>` next to the logo and pruned with it (and are in the backup like the logo). `/favicon.ico` is a redirect to the 48 px icon, the manifest and the icon route
  answer while the platform is not installed (a page of the installer links to the manifest), and the icon route sits under `/api/logo` so that it has the logo's own policy. A preview needs an absolute address: with no
  registered public address the pages say no `og:image` rather than a wrong one (`metadataBase` is `registeredAddress()`, never the host of the request).
- **The one file the platform stores is the BDE's logo** (`src/lib/branding/`, `src/app/api/logo/route.ts`). An
  earlier local-disk adapter with a public `/api/files/[...key]` route was removed because nothing wrote to it and
  it would have been a stored XSS the day something did (no authentication, SVG served without `nosniff`). The logo
  is built the way that note asked: the format is **read from the bytes** (PNG, JPEG, GIF, WebP; never trusted from
  the name or the browser's type; **no SVG**, which can carry a script and which Discord, Slack and mail clients do
  not show), 2 MB at most, 64 to 4096 px; the file lives in the `uploads` volume (`UPLOADS_DIR`, `/uploads` in the
  image) under a name made of its SHA-256 (`logo-<16 hex>`), written to a temporary name and renamed; the route
  answers `404` for anything that is not an image **when read back**, with `nosniff` and
  `Content-Security-Policy: default-src 'none'; sandbox`, and never builds a path from the request (the version must
  match `^[a-f0-9]{16}$`). It is public on purpose (login page, the preview of a shared link). `bde.logoPath` is
  `/logo.svg` (the default) or `/api/logo?v=<version>`: a new logo is a new address, so nothing keeps showing the old
  one (see `resolveLogoUrl`, which knows that path is an image). `scripts/backup.sh` puts the file in the database
  archive (`logo.tar`: it holds nothing secret) and `restore.sh` puts it back. Anything else that needs uploads
  gets the same treatment, with its own checks: do not widen this one.

## Events module (`modules.enabled: [events]`)

User guide: `docs/en/events.md`. The shape worth knowing before touching it:

- **An event is one row, a series is one row plus what its dates have of their own.** A recurring event is a
  "series master" (`startsAt`, `endsAt`, `repeat`, `recurrenceUntil`); its dates are
  **computed**, never stored (`allOccurrences` in `src/lib/events/recurrence.ts`, which asks `repeat.ts`), on the wall clock of
  `bde.timezone` so DST doesn't shift local times. What one date has of its own is stored sparsely (see "Dates
  of a series" below): `EventOccurrence` (the fields that differ from the series), `EventCancellation` (a
  cancelled date), `EventReminder` (reminder already claimed). All instants are UTC in the database; anything
  typed or shown goes through `src/lib/events/time.ts` (Intl only, no date library) and `format.ts`.
- **Repeat rules** (`src/lib/events/repeat*.ts`; user guide: `docs/en/events.md`). A series is **a rule**, not one of four shapes.
  - **Model.** `Event.repeat` is a JSON column (`RepeatRule`, `repeat.ts`, validated by `repeatRuleSchema`, strict):
    `freq` (`DAILY | WEEKLY | MONTHLY | YEARLY`), `interval` (1 to 99), optional `weekdays`, `monthly`
    (`{ kind: 'day', day }`, `{ kind: 'lastDay' }` or `{ kind: 'nth', nth: 1..4 | -1, weekday }`) and `count`. **What a
    rule leaves out means "like the first date"** (the weekday, the day of the month, the month of a year), which is why
    moving the first date moves a series that left it out, and why `resolveRule` / `sameRepeat` always work from a first
    date. `readRepeatRule` never trusts what is stored: a value that is not a rule is an event that does not repeat, not a
    crash. The end stays in `recurrenceUntil`: the end date typed (23:59 local of that day), or, for a rule that ends
    after `count` dates, **the start of its last date** (`endOfCountedRule`, worked out from the dates themselves), so that
    the database can keep filtering on it (`queries.ts`, `reminders.ts`). The invariant is **`repeat IS NULL ⇔
recurrenceUntil IS NULL`**, a CHECK of the migration (`Event_repeat_has_an_end`) that Prisma cannot express; an event
    that repeats is recognised by `isRepeating`, never by one column alone.
  - **One engine, in a pure module** (`expandRepeat`): the calendar days of the rule (`calendarDays`) at the wall clock of
    the first date in `bde.timezone` (so the hour does not move at a change of clock), stopped by `recurrenceUntil`
    (inclusive), `count` or **`MAX_OCCURRENCES` = 400** (`truncated`: the form and the server refuse it, `planRepeat`).
    Choices that are decisions, not accidents: a day a month lacks is its last day (the 29th of February is the 28th);
    weeks start on Monday (RFC 5545 with `WKST=MO`); a first date that does not fit the rule **moves to the first that
    does** (`alignStart`), and **the interval is counted from that day, not from the date typed**: a Friday start with
    "every 2 weeks on Monday and Wednesday" starts on the Monday after and gives the 26th and 28th of October, then the
    9th and 11th of November (`calendarDays` starts its week, month or year from the first day that has a day of the
    rule; it used to count from the week of the Friday and skipped the Monday after, which started the series two weeks
    later and surprised the person who typed the date). A first date that already is a day of the rule is its own
    anchor, so **a series saved before this change keeps every date to the day**: every start the application ever
    saved was already moved to a day of the rule (`planRepeat`), cut series start on one of their dates, and the demo
    and the QA series start on theirs (`repeat.test.ts` holds it against the previous counting kept in the test, for a
    thousand random rules in five zones). A yearly rule has one month, the one of the first date. Known limit: a row holds one instant for its first date, so when a series is **cut exactly on a
    date that falls in the hour a clock change skips** (02:30 the night the clocks go forward), the second row starts an
    hour later and keeps it (`repeat-cut.test.ts` pins it).
  - **The form and the server are the same code** (`repeat-input.ts`, pure, imported by both): the raw fields
    (`RawRepeat`: `repeat`, `repeatFreq`, `repeatInterval`, `repeatWeekdays`, `repeatMonthly`, `repeatMonthDay`,
    `repeatEnd`, `recurrenceUntil`, `repeatCount`), the choices of the list (`presetRule`, worded from the first date by
    `describeRepeat`; a fifth weekday offers "the last"), `presetOf` / `rawRepeatOf` (a stored rule back into the form),
    `parseRepeatInput` and `planRepeat` (the rule, the first date and the end, or the errors, each on its field). `parseEventInput`
    calls `planRepeat`, so **the first date saved can differ from the one typed**; the server runs it again, the browser is not trusted.
    The preview of `components/events/repeat-fields.tsx` (sentence, three next dates, total) is computed by those same
    functions, never by a second implementation. **A date typed that is not a day of the rule is told in a notice of the
    design system** (`Alert`, `role="status"`: polite, not the assertive `alert` of an error; not the small grey text of the
    preview), "_the 23rd of October does not match this rule: the series will start on Monday the 26th of October_", with a
    button that calls `onStartChange` (the form holds the start and the end in state and gives the new ones: the same
    hour, the same duration, the focus back on the start field since the button leaves with the notice). The year is said
    only when the series starts in another year than the one typed.
  - **One sentence** (`repeat-summary.ts`, messages `events.repeat.summary.*`): the form, the page of an event, the page
    of proposals and every notification say a rule with `summarizeRepeat`, so they never say it differently
    (`NotificationEventData.repeat` is that sentence, or null). The names of days and months come from Intl; French elides
    "de" before a vowel (`elide`, picked by the message).
  - **Cutting** (`cutRule`): the first row keeps the dates before the cut, the second those from it on. What the rule left
    out is "like the first date", which is no longer the same date for the second row, so `cutRule` **writes the day of the
    month** into the second row; a series that ends after N dates **shares them** (`index` for the first row, the rest for
    the second). **The form describes the dates from the one it was opened on** (`edit/page.tsx` prefills the rest of
    the series, so a counted series says how many dates are left), and `updateFollowing` compares it with that same rest,
    never with the whole rule: otherwise "10 times" counted again from the 5th date would grow the series.
  - **Identifiers do not depend on the rule**: a UID is the series key and the date's original start, so a change of rule
    keeps the identifier of every date that stays, and a cut changes none (`series-feed.test.ts`).
  - **Migration** (`20261017100000_event_repeat_rules`): every old series becomes the rule that gives exactly its dates
    (weekly, every 2 weeks, monthly, monthly on `monthlyDay`), `monthlyDay` and the `EventRecurrence` enum are dropped.
    Tested on legacy series to the millisecond (`repeat.test.ts`: 1500 random series against the old algorithm kept in the
    test) and on a real PostgreSQL in CI (`test/migrations/event-repeat-rules.test.ts`; `e2e/safe-update.sh` looks for
    the new column in the pre-update copy).
  - **Tests, mutation-checked** (re-break a rule and one must fail): `repeat.test.ts` (cases, an oracle that looks at
    every day on 1000 random rules, DST in four zones), `repeat-cut.test.ts` (dates before + dates after = the dates of the
    series, at every cut of random series), `repeat-input.test.ts`, `input.test.ts`, `repeat-summary.test.ts` (the real
    French and English messages), `repeat-fields.test.tsx` (the form), `series-operations.test.ts`, `pages.test.tsx`, and
    `e2e/repeat.mjs` in a real browser (run by CI, and by the stress workflow).
- **Dates of a series** (`series.ts`: the pure rules; `series-operations.ts`: what they do to the database;
  `transaction.ts`: SERIALIZABLE, retried, `null` after the third try; tests `series.test.ts`,
  `series-operations.test.ts` on `test/fake-events-db.ts`, `actions-series.test.ts`, mutation-checked).
  Every action on a date of a series asks **"only this one" or "this one and the following"** in one dialog
  (`ConfirmDialog` with `choices`; the narrowest is selected first); on the first date the second is the whole
  series, and an event that does not repeat has no scope at all.
  - **The key of a date is where the series puts it** (`occurrenceStart`, the "original start", like an
    iCalendar RECURRENCE-ID), whatever the date was moved to: `?occ=`, `EventCancellation`, `EventReminder`,
    `EventOccurrence`, the UID in calendar files. A moved date has `EventOccurrence.startsAt/endsAt` (both or none:
    a CHECK the schema cannot express). `resolveOccurrences` puts a date's own values on top of the series'
    and is the one function every consumer goes through (pages, feeds, reminders, notifications).
  - **Only this one** (`updateOccurrence`): the fields that changed are written to the date's row, and a field
    that equals the series' value is not stored (a date never keeps a value that says nothing). A row with
    nothing left is deleted **unless it carries a claimed notice** (`confirmationNotifiedAt`): confirming
    again must not announce again.
  - **This one and the following** (`updateFollowing`): the series is **cut into two `Event` rows** at the
    date (the first stops at the date before, or becomes an ordinary event when one date is left; the second
    starts at the date), in one transaction that also moves the dates' rows, cancellations and reminders from
    that date on, copies the members in charge and **inherits `confirmationNotifiedAt`** (a series is announced
    once, not again because it was cut), the author and `seriesId` (the first row's id: the base of every UID,
    so the cut changes no identifier in any calendar). On the first date nothing is cut. A change that changes
    nothing (compared with the date as it is **inside the transaction**) writes and cuts nothing.
  - **What the following keep** (Google Calendar's rule): the fields the edit changed are cleared from the
    dates that had their own (`clearOverride`), the others stay; "confirm the following" is a change of the
    status field, so it also confirms the drafts (the dialog counts them: `scopeFacts`). Dates, cancellations
    and reminders are re-keyed by **local calendar day** when only the hour changed (`remapByLocalDay`, DST
    safe) and dropped when the day or the frequency changed (counted in the audit entry: `alignedDates`,
    `droppedDates`). A monthly series cut on a day a short month had moved (the 28th of a "31st") keeps its
    day: the rule of the second row says it (`cutRule`, see "Repeat rules").
  - **Deleting**: only this one stays the restorable cancellation; the following (`deleteFollowing`) stops the
    series at the date before and deletes what was stored from that date on, or the event on the first date.
  - **Audit**: every entry of an event that repeats says `scope: 'occurrence' | 'following'`, the date
    (`occurrenceStart`), `fromFirst: true` when it covered the whole series, and for a cut `splitInto`; the entry
    is written **in the same transaction** as the change (`auditEventAction(..., tx)`).
  - **A conflict is a notice, not an error**: two people cutting the same series at once is retried, then answered
    with `?notice=seriesBusy`; a date that is gone is `occurrenceGone` (`lib/events/notice.ts`).
- **Duplicating an event** (`lib/events/duplicate.ts`, `events/new/page.tsx`; `duplicate.test.ts`, `pages.test.tsx`, `actions.test.ts`, `qa/browsers/duplicate.spec.ts`; mutations `qa/mutations/duplicate-event.json`).
  The button of an event's page links to `/events/new?from=<id>&occ=<date>`: **the creation page and `createEvent`, not a second way in**, so the rights, the validation, the status offered (a draft for a
  validator, a proposal for a proposer) and the notifications are those of any new event. The source goes through `getVisibleEvent` and `readableDates` (the one rule of the dates a reader sees, shared with the
  event's page): what the reader may not see is a 404. The date is **left empty on purpose** (a guessed one would be sent by mistake, and a proposal tells the validators at once); `endAfter` gives the end the
  duration of the original until an end is typed. A repetition is not copied. The form carries `duplicatedFrom` for the audit entry only; the server reads the source again and writes nothing for one the person may not see.
- **Quick add from the calendar** (`lib/events/defaults.ts`, `month-calendar.tsx`, `events/new/page.tsx`; scenario "the
  form opens on that day" and the member check of `e2e/events.mjs`). A "+" in each cell (from `md` up: `hidden md:flex`,
  revealed by `[td:hover_&]` (an arbitrary variant, not `group-hover`: Tailwind wraps `hover:` in `@media (hover: hover)`, which a headless Chrome without a pointer, the CI's, does not match) and `group-focus-within/cell`, always shown under `pointer-coarse`, right after the day
  link in the tab order, named "Add an event on" plus the day) and, below `md`, an "add on this day" button in the panel of the
  selected day (`#add-on-selected-day`) both link to `/events/new?date=YYYY-MM-DD`. **Permission**: they are rendered only
  when `access.canCreate` (propose or validate), which is a courtesy; `/events/new` redirects anybody else (with or without
  the date) and `createEvent` calls `requireEventsProposer()`: the day in the address grants nothing. The date is read
  defensively (`requestedEventDay`: a real day of 2000–2100, anything else is ignored and the form starts from tomorrow as
  from the button; a past day is kept, events are recorded after the fact). **Default time**: 18:00–20:00 on that day in
  `bde.timezone` (`defaultEventTimes`, the same wall-clock helpers as the form: DST days stay 18:00 local; the browser's
  time zone plays no part). Cancel returns to that day of the calendar (`cancelHrefFor`).
- **The form in steps** (`lib/events/form-steps.ts`, `form-start.ts`, `components/events/event-form.tsx`, `form-steps.tsx`, `events/new/actions.ts`; mutations `qa/mutations/event-form-steps.json`, `qa/browsers/event-steps.spec.ts`).
  A new event (or a copy) is asked in two steps, three when the platform publishes on the intra. **It is one form and one tree**: every field stays in the page and the steps that are not on screen are `hidden`, so
  changing step or view loses nothing and the server receives what it always did. "Continue" shows only the errors of the steps already asked (`errorsUpTo`); a refusal of the server goes back to the first step that has one.
  What the last button does is `finalStatus(statusChoices)`, a choice of display: `canCreateWithStatus` still decides. `User.eventFormShowAll` keeps "Show everything" (`saveEventFormView`, the caller's own account); editing
  never has steps. **A new draft may leave the answers for the staff for later** (`staffLater`, honoured by `parseEventInput` for `DRAFT` and with `draftWithoutStaff`, which only `createEvent` passes); nothing is proposed from the form or confirmed
  without them. What stays the same from one event to the next (the fields prefilled with the last answer, `lastAnswer`: in the usual form the organizer, the audience, the kind and the last moment to unsubscribe) starts from the person's **own** last event, never from somebody else's, and each of these fields is marked "Prefilled" until it is changed; the others are never carried over (a copy of an event, which is asked for, keeps everything). The page of the form sends 2 statements, a third where the platform publishes on the intra (the choice of the person comes with the session).
  A journey that is not about the steps asks for the whole form (`showWholeForm`, `e2e/whole-form.mjs`).
- **Event input is validated by one pure Zod module** (`src/lib/events/input.ts`): required =
  title, description, location, category, start, end (+ how a series ends); only the assignees are
  optional. The form imports the very same `parseEventInput` to show errors before sending, and
  the server actions run it again — never trust the browser. `Event.description`/`location` stay
  nullable in Prisma on purpose: rows created before the rule must keep rendering, and are only
  blocked at their next edit through the form (status toggle / cancel-a-date don't go through it).
- **The form of the staff** (`src/lib/events/staff-template.ts` pure, `staff-content.ts`, `intra-config.ts`; `components/events/staff-fields.tsx`; migration `20270102120000_staff_form_answers`). What a
  school's staff asks is not the same anywhere, so it is not in the code: each BDE writes it, as a list of fields (`StaffTemplate`), and an event answers it. One list, three uses: what is
  asked when an event is created, what the page of a request gives to copy, what the staff's own form is filled with.
  - **The model.** The form is in the settings (`events.form`, `staffTemplateSection`; absent: `defaultTemplate`, the fields of the 42 intra, in the language of the BDE). A field has an `id`, a question, a
    type (`FIELD_TYPES`) and where its answer comes from (`ANSWER_MODES`: asked, taken from the event, prefilled, always the same). The answers are one JSON object on the event, `Event.formAnswers`, a value for the
    `id` of a field (the CHECK `Event_form_answers_object`), or null. **An id never changes**, a field's or a choice's: renaming, moving or removing touches no answer, and a type changes only when every answer given
    stays one (`typeKeepsAnswers`; otherwise the editor makes another field). `isFieldId` refuses the names every object has. What is stored is read against the form of today (`readAnswers`: a value that no longer fits is no
    answer), and saving keeps the answers of the fields that are not asked any more (`mergeAnswers`).
  - **`events.intraPublication` decides everything** (**off by default**): off, nothing is asked and a crafted request that sends answers is ignored. On, `parseAnswers` (the same function for the form and the server) asks for the required ones, and
    **nothing is confirmed without them** (`setEventStatus`: the notice `intraFieldsMissing`). Going back to draft, proposing and cancelling a date never ask. **The answers belong to the series**: `splitSeries` gives them to the second row,
    `updateFollowing` takes them, "only this one" leaves them alone, unless the event has none.
  - **The form may change while somebody writes an event**: the page carries `templateVersion`, and a stale one is the answer `formChanged` with the form of now and everything that was typed. Nothing is saved.
  - **A change of the form never makes an event "to update".** What the staff received is kept field by field with its question and its words (`SaidField[]` in `publishedContent`), so it can still be read, and the comparison is between what the event
    said then and says now, not between two forms.
  - **Who**: the owners alone (`saveStaffForm`, section `staff-form` of `updateSettings`; the page `?section=staff`, `staff-form-section.tsx` and `staff-field-editor.tsx`). The audit entry keeps the form that was replaced, and the page offers it again (`staff-form-history.ts`).
  - **Starting from a form** (`staff-import.ts` pure, `lib/settings/staff-import.ts` what the server asks; `staff-form-start.tsx`): one box takes the address of the form or its questions copied, and `kindOfText` says which (a public Google form, an Airtable base, questions, an address that cannot be read); under it, a model, the file of another BDE, a form that was replaced. Whatever the way, what is read is
    **proposed** in the editor, unsaved, with "To check" on what is not sure (the first one opens), and `proposeFields` gives a known question its usual id, so that it keeps its answers. Only Google and the official Airtable API are ever asked, on a click, at
    an address rebuilt from the identifier that was typed (three hosts, 5 s, 2 MB, redirects followed by hand): what was typed is never the address. The Airtable token is used once and neither saved nor logged, and the page says to ask for the single right `schema.bases:read` on one base. `staff-import-network.test.ts` plays a real server that drips, never ends, sends a gigabyte in a small gzip or redirects inside the network. The file is read by the browser with a shape of its own (`isForm`, no Zod there), which a test holds equal to `staffTemplateSection` on some 700 broken files. **An Airtable form is never read by its address** (a decision of the
    maintainer); the page of a Google form holds its questions in a variable that Google does not document, so a form that cannot be read says to paste the questions. Tried on four real public forms on 2027-01-02, read only (7, 14 and 9 questions with their types and choices; a closed one said to be closed). **Reading it is allowed**: the terms of Google (30 July 2026) forbid automated access against the machine-readable instructions of a service, and `docs.google.com/robots.txt` allows `/forms` (checked 2027-01-02); one request for one click, never in a loop.
  - **What an owner is not asked** (`staff-form-section.tsx`, `more-options.tsx`): the kind of form comes from its address (`providerOf`), an address of Google is typed once, the questions pasted from an Airtable are proposed as the names of its columns (the page says they are supposed), and the format of the dates, the words of a box, the repetition and the reminder are folded. A name written for a field or a choice survives questions pasted again. The test is the last thing of the page.
  - **Privacy**: an answer can hold a login, so `formAnswers` is classified in `qa/privacy/personal-data.test.ts`, exported (`events-naming.ts` finds the events that name somebody), kept when the account goes (the policy says so).
  - **The update from 1.7** copies the seven columns of the intra (`intraOrganizerLogin`…) into the answers and the copies of the requests into the new shape, **reads them again and stops on any difference**. The columns are left as they were, no longer read nor written, for the whole of 1.8: a later version drops
    them. The settings are converted when they are read (`upgradeStaffForm`, a `z.preprocess` of the whole schema), so a `bde.config.yml`, a row and a backup of 1.7 are all understood; they are written the new way at the next save. With the usual form, the notifications are the same to the byte (`golden-intra.test.ts`).
  - Tests: next to the files, `test/migrations/staff-form-answers.test.ts` and `events-naming.test.ts` (a real PostgreSQL), `qa/browsers/staff-template.spec.ts` and `intra-fields.spec.ts` (three engines), `qa/security/staff-template.ts`, the update suite from 1.7.0, mutations `qa/mutations/staff-template.json` and
    `intra-fields.json`. The invariants (`qa/invariants-intra.sql`) check the answers of the QA dataset, which has the usual form and leaves one event in five without.
- **Markdown for a description** (`src/lib/markdown.ts` reads, `src/components/markdown.tsx` draws; the form's preview, the page of an event). **Never HTML**: the reader
  builds a tree (`Block`, `Inline`) that a component turns into elements, so a tag a member typed is text, a picture is its description (the platform never loads an
  address an author chose), and a link is kept only when `safeHref` says `http`, `https` or `mailto` (checked on the parsed URL, so a scheme split by a control character, or written in mixed case, fails).
  Not a library on purpose: the preview must not be turnable against the platform and the script of the form page has a tight budget (`qa/perf/budgets.json`).
  What is supported is written at the top of the file; the stored description is the typed text, untouched (it is copied as it is). The input is cut at 20 000 characters
  and nesting at 4, and the hostile cases (`markdown.test.ts`, `markdown.test.tsx`) include a quadratic one.
  - **Standard Markdown, and nothing of our own**: the description is copied to the intra 42 by the staff, so a mark means what CommonMark says, plus the strikethrough and the bare
    addresses of GitHub's Markdown. The documentation of the intra's API is behind a sign-in and says nothing public of what its event page draws (looked for on 2026-12-23): what is
    typed there stays readable as text even where a mark is not drawn. **No underlining**: Markdown has none, `__` is bold there and underlined on Discord alone, and `<u>` would be HTML. A list goes
    inside another one only when it starts under the text of the item above (two columns after a bullet, three after `1.`), as CommonMark wants it: the preview never promises more than what another reader draws.
    One liberty, older than this: a line break is kept. Mutations: `qa/mutations/markdown.json`.
  - **In a message the description is written from the same tree, never from what was typed** (`lib/markdown-text.ts`, and `blocksHtml` of `notifications/email-layout.ts`; `golden-description.test.ts`; mutations
    `qa/mutations/description-in-messages.json`). `EmailModel.leadBlocks` is what the HTML draws (each piece through `escapeHtml`, each address through `safeHref`, a quote and a block of code as tables for Outlook, every
    ink and ground with a class the dark theme changes) and `lead` is the same without a mark, for the text version. `markdownToDiscord` and `markdownToSlack` write the marks each one draws; a link is "words (address)" there, because
    a card must not hide where it leads. `clipMarkdown` cuts the tree and not the text: no mark is left open and no address is cut in two. On Discord the description is read **before** `defuseDiscordLinks`
    (a defused link is no longer read as one) and what comes out goes through it. The calendar files hold the text version (`descriptionText` of `events/ics.ts`, a typed tag broken: Google Calendar reads HTML); only the page the staff copies from keeps the text as it was typed.
  - **Nobody has to know Markdown** (`components/events/description-field.tsx`, `lib/markdown-edit.ts`). A bar of thirteen buttons (bold, italic, struck, three headings, two kinds of
    lists, into and out of a sub-list, quote, code, link) above the field and the shortcuts of `SHORTCUTS` put the marks in (a digit is known by its place on the keyboard: Shift types something else on each layout;
    **Tab is never taken**, it would trap the keyboard); the text stays Markdown, typed as it is (it is copied as it is). The help is generic and names no school nor format
    ("Formatting is possible: bold, italic, strikethrough, headings, lists, quotes, code, links"): the form of one school is never the form of every BDE's. What a button does is a pure function of the text and the selection
    (`applyFormat`: marks around the selection or a word to type, taken off by a second press, a bullet or number on every line selected and never two kinds on one line, a link with its
    address selected to be typed over; `null` when the result would pass the limit), tested by itself; **the component types the result into the field with `insertText`** (only the part
    that differs, `difference`) so that the browser keeps it in the undo history, and sets the text through the state only where the command is missing or refuses. The bar is a
    `toolbar`: one stop of the keyboard, moved by the arrows, Home and End (a roving tabindex), buttons of 44 px on a phone. Where there is room the preview is beside the field; on a
    phone it is a tab. `description.spec.ts` plays it in the three engines (the formatting, undo, the shortcuts, the keyboard, the phone); it fails on the form without the bar.
- **The school's staff** (permissions `events.intra_publish`, `events.intra_view`, `events.intra_request`; `access.ts` names them `EVENTS_INTRA_*`). The staff of the school
  publishes the events on the intra; it has an account like any member (42 sign-in, approved by the BDE, a role such as "Staff intra") and the rights below, which only
  do something once `events.intraPublication` is on (the registry lists them whenever the module is enabled: it is a pure function of the enabled modules, and a role that
  holds them with the feature off simply gets nothing from them). **`intra_publish` implies nothing** (`implies: []`), where every other extra implies `view`: a
  role that holds only it sees the page of the requests and neither the calendar, the members nor the settings (least privilege; the matrix plays it as the persona
  `staff`). `intra_view` (follow the status, read only) and `intra_request` (send a request again, ask for one for an event that is already confirmed; validating
  already allows it, by a helper and not by `implies`, so no stored role changes meaning) both imply `view`. The rules of `roles/guards.ts` apply unchanged (nobody hands
  out what they do not hold: `escalation.test.ts`, "the staff of the school that publishes events on the intra").
  - **How a person is mentioned** (`lib/members/mention-ids.ts`; `User.discordUserId`, `User.slackUserId`; migration `20261024120000_user_mention_ids`). Two optional columns the person
    fills in on their profile (card shown only while the module and the publication on the intra are on; the action `profile.saveMentionIds` throws `Forbidden` otherwise, for a
    pending account and for a session without an id). **An id, never a name**: 17 to 20 digits for Discord, a U or W and 8 to 12 capitals or digits for Slack, read strictly
    (`<@123…>` pasted is unwrapped, `@everyone`, a role, `<!channel>` and a name are refused) and refused again by two CHECKs of the database, because the value ends up in a message
    that pings. The account is the session's, never the request's. They are exported (`user.discordUserId`), classified in `personal-data.test.ts` (its pattern now knows
    these two names) and erased with the account (`erasure.test.ts` puts one of each on the removed validator and looks for it in every column), and the policy says what they are for.
  - **The staff room** (`lib/settings/staff-channel.ts`; secrets `DISCORD_STAFF_WEBHOOK_URL`, `SLACK_STAFF_WEBHOOK_URL`, the section `staff-channel` of `updateSettings`, actions
    `saveStaffChannel` and `testStaffChannel`, panel `StaffChannelSection`, shown once the publication on the intra is on). The staff is not necessarily on the BDE's server, so the messages
    for the staff go to a webhook of their own when one is set and to the BDE's own room (with the mentions) when not. Kept like the BDE's webhooks: sealed, never sent back to the page, a blank
    field keeps the saved address, a removal is staged until Save, the audit entry says `changedSecrets` and never an address, and the test goes through the real adapter with the
    typed or the saved address.
- **The requests to publish on the intra** (`lib/events/intra-request.ts` pure, `intra-sync.ts`, `intra-queries.ts`, `intra-audit.ts`, `intra-notice.ts`; pages
  `events/intra/` and `events/intra/[id]/`, actions `events/intra/actions.ts`; migration `20261024140000_intra_requests`). **One `IntraRequest` row per event** (`eventId`
  unique, `onDelete: Cascade`): a series is one event and one request, with the list of its dates. Its `status` is `PENDING` (sent, waiting for the staff), `PUBLISHED`,
  `OUTDATED` ("to update": on the intra, and the event changed since) or `REFUSED` (with `refusalComment`). `publishedContent` is a **copy of what the intra holds** (set when
  the staff says "published" or "intra updated"; JSON that is never trusted, read back with `readContent`), `contentHash` the hash of the event's content as it was last looked
  at. The database holds what the schema cannot say (`IntraRequest_state_shape`: a waiting request has nothing published and nobody who answered, a refusal has its comment and
  its author, a request on the intra has its copy, its date and who answered; the hash is 64 hexadecimal characters; the link is an `https` address of `intra.42.fr`).
  - **The content** (`intraReadiness`): the fields of the staff's form with their questions (`saidFields`) and the **dates that are published** (`CONFIRMED` and not cancelled,
    from `resolveOccurrences`), each with its own title, description or place **only when it differs from the series'**. It is nothing (and so there is no request) while the
    fields are missing or no date is published. What is not on the intra (the category, the members in charge, the school year) is not in it, so a change of those changes
    nothing. `canonicalContent` writes it with a fixed order of keys and `hashContent` hashes that: the **version** of an event, which the staff's page carries to its answers.
  - **The sync keeps the request in line with the event** (`syncIntraRequest`, idempotent, inside the transaction of the action that changed the event: `createEvent`,
    `updateEvent`, `setEventStatus`, `deleteEvent`, `deleteFollowingDates`, `cancelOccurrence`, `restoreOccurrence`; the two last became transactions for it). A request is
    **only made when the event is confirmed** (`create`, the actor being the sender) or when somebody asks (`sendRequest`): an edit of a confirmed event that has none makes none.
    Then: no longer to be published (back to draft, deleted, every date cancelled) → the request is removed (`withdrawn`, and says whether it had been on the intra); waiting or
    refused → it follows the event (the staff sees the current version); on the intra → the same as the copy: `PUBLISHED` (a change that is undone brings it back, with nothing to
    tell), otherwise `OUTDATED` and a `changed` outcome with the old and the new content. **A series cut in two** (`splitSeries`) goes through `inheritIntraRequest`: the second
    row gets the request of the first, carrying the copy of the dates from the cut on (the intra has no notion of a cut), then both rows are synced, so both show what changed.
    The outcomes (`requested`, `changed`, `withdrawn`) are written in the audit entry of the change (`intra: [...]`, `intraAuditFields`); they carry what the messages to the
    staff will need.
  - **The answers** (`publishRequest`, `refuseRequest`, `markRequestUpdated`, `sendRequest`) are compare-and-set in a SERIALIZABLE transaction (`inSeriesTransaction`) with their
    audit entry (`intra.publish|refuse|update|request`): the status must still be the one expected (`updateMany` with the status in the filter), and "published" and "intra
    updated" carry the **version the page showed** (`expectedHash`): an event that changed while the page was open is the notice `changedMeanwhile`, never a silent answer for
    something else. Somebody answering first, a request that is gone, an event that cannot be asked for, a request already made: notices (`?notice=`, a closed list read by
    `readIntraNotice`, never echoed), not errors. A crafted request (a version that is not a hash, a link that is not the intra's, a refusal with no reason, a page to come back
    to that is not in the closed list) throws. The link goes through `parseIntraUrl`: `https`, `intra.42.fr` or one of its sites, no credentials, no port, written as the URL
    normalises it (the database checks the same).
  - **Who** (`access.ts`): `getIntraAccess` is null while the module or `events.intraPublication` is off, for a visitor, and for an account with none of the rights; `canPublish`
    answers, `canRequest` asks (`events.intra_request` **or validating**), and following is any of the three or validating. `requireIntraPublisher` / `requireIntraRequester` are
    the first line of every action. The staff does not need the calendar: the pages do not go through `getEventsAccess`, and the layout offers the entry **To publish on the intra**
    (`NavItem` `eventsIntra`, counted for those who can answer, `countIntraToDo`: waiting + to update) and the dashboard a line of "To do". Whoever also sees the calendar finds it as a tab of Events.
  - **The page of a request** shows the fields **in the order of the BDE's form**, each with a `CopyButton` (clipboard, with the hidden field as fallback on a page without HTTPS; the button's
    name is its visible word followed by the field, WCAG 2.5.3). Dates are `DD/MM/YYYY` and times `HH:mm` **in the BDE's zone whatever the language of the interface** (`intraDay`,
    `intraTime`): it is what the staff types on the intra. The description is shown as typed, not drawn. A request to update shows `diffContent` (the fields with the old and the new value,
    the dates to remove and to add, the dates whose own text changed). The answers use `ConfirmDialog` and answer an `ActionTarget` to the list (another pathname); only
    `requestOnIntra` stays on the page it was asked from (also an `ActionTarget`, rule 2 of "Navigation"; scenario "send a refused request again" of `e2e/actions.mjs`).
  - **Messages** (`events/intra-notifications.ts`, `intra-facts.ts`, `intra-card.ts`, `intra-audience.ts`; `notifications/rooms.ts`). Five notifications of the configuration
    (`INTRA_NOTIFICATION_EVENTS`: `intraRequested`, `intraChanged`, `intraCancelled`, `intraPublished`, `intraRefused`), **empty by default** like the others, shown in the
    table and in the editor only while `events.intraPublication` is on, and **optional in what a page sends** (`notificationsSchema`: a page drawn before they existed sends
    eight keys, and what was saved for the five is kept, `parseNotifications(…, before)`). The senders are best-effort and run in `after()`: the events actions hand the sync's
    outcomes to `announceIntraOutcomes` (`requested` asks the staff, `changed` carries the old and the new content, `withdrawn` is told only when the request **was on the
    intra**, with its cause: draft, deleted, no date left), the answers call `notifyIntraAnswered` (published, refused; "intra updated" tells nobody) and `requestOnIntra`
    calls `notifyIntraRequested`. A sender **re-reads the request and sends nothing for an answer that was changed or taken back meanwhile** (like `announceReview`), and builds
    its text from the **content of the request**, what the staff is shown, not from the event (which may be gone). Nothing is sent while the platform does not publish on the
    intra or the notification has no channel.
  - **Whom, and where.** The three for the staff (`STAFF_TYPES`) go to the **staff room** and, by e-mail, to `staffAudience()`: the members whose role **lists** `events.intra_publish`
    (a role that holds everything, the Admin role, is not the staff: it would receive every request), the **owners** only when nobody does. The two for the author go to the
    BDE's room and to the author's e-mail. The room is a parameter of `deliver(…, room)`: `webhookOf(channel, 'staff')` is the staff's own webhook when the owners set one
    (`DISCORD_STAFF_WEBHOOK_URL`, `SLACK_STAFF_WEBHOOK_URL`) and nothing otherwise, so the adapter reads the BDE's; a test message of the editor goes where the real one would.
  - **What they say.** The existing builders with five more card kinds (`EventCardKind`: `intraRequested`…), `data.intra` (`IntraFacts`: who, why, the fields of the form, what changed,
    the address on the intra), the items `requestedBy`, `changes`, `intraFields`, `intraLink` (and `actedBy`, `reason` with their own words for these kinds), the variables
    `requester`, `editor`, `cause`, `answerer`, `intra_link`, and `intra-card.ts`, which draws the parts once for Discord, Slack and e-mail. The e-mail to the staff has its own
    footer, its button opens the platform's page (`staffAction`). They are templates like the others (editor group "Publication on the intra", platform words in `defaults.ts`,
    examples in `samples.ts`, revision 1); their references are `__golden__/intra-*.json`, **separate files so that those of the older notifications stay exactly as they were**.
  - **`{@staff}`** (a group of `mention-groups.ts`): the mention of the staff, written in the message above the card of the three messages for the staff only (`mentionNotForType`
    elsewhere, `notForEmail` for an e-mail, as for every mention). It stands for the people who gave their Discord or Slack id (`staffAudience` ids, read when the message is sent
    through `templatesFor`), each pinged by that id, and Discord is told exactly those (`allowed_mentions.users`); nobody who gave none is pinged, and a mention cut off by the limit of a
    message does not ping. A test message mentions the person who asks in their place, unless they ask for live mentions.
  - **Privacy**: the four person columns (`requestedById/Login`, `answeredById/Login`) are classified in `personal-data.test.ts` and exported (`events.intraRequestsSent`,
    `intraRequestsAnswered`), the foreign keys are `SetNull`, and `publishedContent` (which names the organizer, like the intra does) is among the places the login stays, as the
    policy says.
  - **QA**: the dataset gives most confirmed events a request in every state, computed with the real engine (`intraRequestRows`: content, hash, answered by the staff persona),
    plus four fixtures (`intraPending`, `intraPublished`, `intraOutdated`, `intraRefused`) that the access matrix answers; `qa/invariants-intra-requests.sql` (a request is for a
    published event that has its fields, the logins match their accounts) and a check that every copy is a content the engine reads. Tests: `intra-request.test.ts`,
    `access-intra.test.ts`, `intra-circuit.test.ts` (the whole circuit on the in-memory database: made on confirmation, follows the event, "to update", the cut of a series, every
    answer and who may give it), `intra/pages.test.tsx`, `copy-button.test.tsx`, `test/migrations/intra-requests.test.ts` (a real PostgreSQL), `qa/access` (two pages, four actions,
    nine personas), mutation-checked (`qa/mutations/intra-circuit.json`). The messages: `intra-notifications.test.ts` (whom, which room, when nothing is sent), `golden-intra.test.ts` (every card, in both languages), `staff-mention.test.ts`, `intra-audience.test.ts`, `rooms.test.ts`, the rows of the table (`step-notifications.test.tsx`) and who is told after the response (`intra-circuit.test.ts`), mutation-checked (`qa/mutations/intra-messages.json`).
- **The staff's own form** (`events.staffDelivery: 'form'`, `events.staffForm`: the address and how it is sent; what goes in it is the form of the staff, where each field carries its name over there, `external`; `lib/events/staff-form.ts` pure, `staff-form-state.ts` pure, `staff-form-reminders.ts`; `components/events/staff-form-card.tsx`,
  `staff-form-sending.tsx`, `components/settings/staff-form-section.tsx`; migration `20270101120000_staff_form_reminder`; `qa/security/staff-form.ts`, `qa/browsers/staff-form.spec.ts`; mutations `qa/mutations/staff-form.json`).
  A school that asks for the events through a form (42 Nice: Airtable) has nobody on the platform to answer. `staffForm()` (`intra-config.ts`) is the one question: null is the staff on the platform, and nothing changed for it.
  - **The platform fills an address and never sends anything.** `fillStaffForm` builds `https://…?prefill_<name>=…` (Airtable: the name of the column, not the question) or `entry.<number>=…` (Google Forms, read from a pre-filled link by `readFilledAddress`);
    it is a link the person follows, in a tab that is not told where it was opened from. **No test ever sends a real form**: the site is played by `page.route`, and a check by hand on a real one lets only GET requests through.
    What was learnt on Airtable: an unknown name or a choice that is not written exactly is dropped **with no message** (hence "Try the form"), dates are `YYYY-MM-DD` whatever the language, and an address over about 8,000 characters is refused (`MAX_FORM_ADDRESS`;
    the description, then the keywords, are left out and given to copy).
  - **The same row as the requests to the staff** (`IntraRequest`), with another reading: `PENDING` to send, `PUBLISHED` sent, `OUTDATED` to send again, `publishedContent` what was sent. A member says it (`markSentToStaff`: compare-and-set on the version of the page,
    audit `intra.send`), since the platform cannot know. `canSend` is validating or `events.intra_request`; an author who only proposes sees nothing of it, and `canPublish` is false for everybody: the three answers of the staff throw.
  - **Sent a date at a time** (`staffForm.series: 'date'`, the other answer a staff may give): `publishedContent` holds the dates sent, and a date keeps in `sentAs` what the series was when that date was sent, so that sending one again after a change does not hide the others.
    A date that is over no longer counts (`staffIsUpToDate`), and the loop of the reminders closes such a request.
  - **Nothing is said to the staff by message**: with a form, the five notifications of the circuit send nothing and `intraReminder` is the only one (`send()` of `intra-notifications.ts`). It is claimed on the request (`remindedFor`, the start of the date) before it goes, once for each date (an event moved to another day, earlier included, is another date), never within a day of a change
    (an hour on the last day). Whoever takes back an event that was sent is told to tell the staff (`?notice=staffToTell`).
  - The platform variant `events-form` of `qa/platform.sh` plays it: the access matrix and the attacks (what a member types stays one value of one field of that one address).
- **Visibility is decided in one place, date by date.** `expandEvents` (`occurrences.ts`) drops the dates that are not
  published (a draft or a proposal) unless `includeDrafts`, or unless the event is the reader's own (`ownLogin`; a series
  can be confirmed with one date back to draft, or a draft with one date confirmed alone); the queries also exclude them in
  SQL (`visibleTo` in `include.ts`: `VISIBLE_WITHOUT_DRAFTS` = a confirmed event, or one with a date confirmed alone, plus
  `authorLogin = ownLogin` for a proposer; `queries.test.ts`). Every consumer (calendar, list, dashboard, `.ics` download)
  passes `draftVisibility(access)` (`review.ts`): everything for a validator, one's own for somebody who only proposes,
  nothing for the others. The subscription feeds are stricter: only a validator's personal feed holds drafts and proposals.
  An unpublished event the user can't see is a 404, not a 403; a draft event with a date confirmed alone shows that date only.
- **The proposal circuit** (`src/lib/events/review.ts`, **non-negotiable**; user guide: `docs/en/events.md`). Two rights
  replace `events.manage`: **`events.propose`** (create events that wait, edit one's own until they are published) and
  **`events.validate`** (validate, refuse, edit and delete anything, publish directly; it includes propose and view). A
  migration (`20261016120000_event_proposals`) turns every `events.manage` of a role into `events.validate` plus what it
  includes, with a `role.migrate` audit entry listing the roles as they were: the server refuses a permission it does not
  know, so a role must never keep the old key. A role that held `manage` loses nothing.
  - **The rules are one pure module** (`review.ts`, like `roles/guards.ts`), asked by every page and action and by nothing
    else: `editRefusal` / `canEditEvent` / `canDeleteEvent` (a validator anything; a proposer **their own events that are not
    published**, and `isPublished` counts a date confirmed alone), `canCreateWithStatus`, `canChangeStatus` (a proposer moves
    between draft and proposed and **never to confirmed**; a validator publishes, unpublishes and keeps a proposal, **never
    makes one and never sends one back to draft: that is a refusal, which has a comment**), `statusChoices` (what the form
    offers: only what `canChangeStatus` accepts), `statusMove` (what a change is called in the audit log),
    `parseRefusalComment` (1 to 1000 characters, spaces ignored), `draftVisibility`.
  - **Statuses.** `EventStatus` is `DRAFT | PROPOSED | CONFIRMED`. A refusal is a `DRAFT` that carries `refusalComment`,
    `refusedByLogin`, `refusedAt` (set together: a CHECK of the migration), cleared when it is proposed or confirmed;
    `proposedAt` orders the list of proposals. A proposal is **the whole event, never one date of a series**: a proposer
    edits and moves a series as a whole (`updateEvent` and `setEventStatus` force the scope `following` from the first date,
    whatever the request says), so no date of a series is ever proposed on its own and the cut of a series needs no rule.
    A date confirmed alone by a validator makes the event partly published: its proposer can no longer touch it.
  - **Answering a proposal is answering the version that was read** (`events/version.ts`, `assertSameVersion`; audit of v1.6.0). A proposal is editable by its author until it is published, so between the validator opening the page and clicking, the author could rewrite it and the new content was published and announced in the validator's name. The pages carry `eventVersion(event)` (SHA-256 of the title, description, place, category, dates, rule, members in charge and the intra's fields) to `setEventStatus` (for a proposal moving to `CONFIRMED`) and `refuseEvent`; a missing or malformed version is a crafted request (throws), a stale one is the notice `changedMeanwhile` (each proposal of the "To validate" page carries its version twice, in the two buttons: 64 characters each, which is why the budget of that page's HTML went from 72 to 76 KiB, then to 78 and 80: see "Budgets") and nothing is written, audited or sent. The comment of a refusal is shown to the author and to the validators only: a draft series with one date confirmed alone is readable by every member.
  - **The rules of `roles/` compare what a role stores, not what is enabled** (`resolveStoredPermissionSet`; audit of v1.6.0). The keys of a disabled module stay in the role and come back with the module, so a role that stores `events.validate` while events is off is not a role of nothing: the rules (`facts`, the actor's set in `execute.ts`, `roles/view.ts`) read both sides as stored. The session's own rights (`can()`) still ignore a disabled module.
  - **A published event is never touched by a proposer**, not even their own (the page shows an explanation where the Edit
    button would be, `/edit` redirects to the event), so it never leaves the calendar without a validator's action. There is
    no "pending changes" copy of a published event, on purpose.
  - **Every action asks twice.** `requireEventsProposer()` / `requireEventsValidator()` (the right), then the rules of
    `review.ts` against the event as read (`canEditEvent`, `canChangeStatus`, `canCreateWithStatus`: a request that breaks one
    is crafted and throws `Forbidden`), then **again inside the transaction** (`assertMayEdit`: a validator may have published
    the event since the page was drawn). Validator-only: `refuseEvent`, `cancelOccurrence`, `restoreOccurrence`,
    `deleteFollowingDates`. `createEvent` now writes the event and its audit entries in one transaction.
  - **Validating is a status change** (`setEventStatus(…, 'CONFIRMED')` or the form), recognised by `statusMove` (`PROPOSED` →
    `CONFIRMED`) and audited `event.approve`; proposing is `event.propose` (from the form, a button, or the creation, which
    writes `event.create` and `event.propose`), withdrawing `event.withdraw`, refusing `event.refuse` (with the comment and
    the author). `refuseEvent` answers a notice, not an error, when somebody answered first (`?notice=alreadyReviewed`).
  - **Notifications** (`eventProposed` → the owners and holders of `events.validate` by e-mail, or the chat channel;
    `eventApproved` and `eventRefused` → the author **by e-mail only**, never the person who gave the answer, never a chat channel: see "One message per fact").
    They are `optional` and empty by default, take the channels the installer or the settings page chose, and count in
    `env.ts` like the other events notifications. `announceReview` (`notifications.ts`) re-reads the event and **sends nothing when
    the notice is stale** (a proposal withdrawn or answered meanwhile): unlike the confirmation there is no once-only claim,
    because a proposal can be made again after a refusal, so the transition itself (in the transaction) is what triggers
    exactly one `after()`. The cards are the existing builders with three more kinds (`EventCardKind`: `proposed`,
    `approved`, `refused`; `data.review` carries the author, the validator and the comment); the comment is a quote that
    keeps every line, first in the card, and is neutralized by the adapters like any text a member typed.
  - **The "To validate" page** (`events/review`, a 404 for anybody who cannot validate) lists `listProposals()` (the oldest
    first) with validate and refuse. Its tab and the entry Events (`NavItem.badge`, counted by `countProposals()` in `(app)/layout.tsx`
    only for validators) shows the count, with the number for a screen reader (`badgeLabel`) and in a neutral colour (the accent
    stays for primary actions). Refusing asks for the comment in a `ConfirmDialog` with a `field`.
  - **Navigation.** Every action of the circuit that stays on its page answers an `ActionTarget` (rule 2 of "Navigation"):
    the browser loads the page, so the counter, the list and the banners are always the real ones. `setEventStatus` and
    `refuseEvent` take a `returnTo` from a closed list (`event`, `review`), never an address.
  - **Tests, mutation-checked** (re-break a rule and one must fail): `review.test.ts` (every row of the tables),
    `access.test.ts`, `events/actions.test.ts` (what a proposer can never do, what a validator can never do to a proposal),
    `actions-series.test.ts` (the circuit end to end on the in-memory database), `pages.test.tsx`, `occurrences.test.ts` and
    `queries.test.ts` (who sees what), `review-notifications.test.ts`, `escalation.test.ts` (somebody who only proposes cannot
    hand out the right to validate: the generic rules of `roles/` apply unchanged), `layout.test.ts`, `app-shell.test.tsx`, and
    `e2e/review.mjs` in a real browser (run by CI, and by the stress workflow).
- **Subscription feed** (`/api/calendar/[token]`): token = 32 random bytes in `User.calendarToken`,
  stored in clear (so the profile can show the link), recomputed per request from the token owner's
  _current_ role/permission, same bare 404 for every failure. Removing a member deletes their row,
  so their token stops resolving immediately. Never log the token.
- **BDE-wide feed** (`/api/calendar/bde/[token]`, `BdeCalendarFeed` singleton row `id = "bde"`,
  `token` null = disabled): a second, independent secret from the per-member tokens. It has no owner,
  so it can never widen: `buildBdeSubscriptionFeed` asks for `includeDrafts: false` _and_ re-filters
  to `CONFIRMED`. Managed only with the `events.shared_calendar` permission (`canManageSharedCalendar` /
  `requireSharedCalendarManager` — _not_ `events.validate`) from
  `events/shared-calendar`. Enable is idempotent; regenerate/disable overwrite the single column, so the
  old link 404s at once. Audit actions `calendar_feed.enable|regenerate|disable` with targetType
  `CalendarFeed` and **never the token** (nor in logs). Removing a member does not touch it: the members
  page, reached with `?removed=<login>` (login pattern-checked), _offers_ regeneration when a link is
  active — never automatic, because it forces pasting the link again. Its honest limit is documented:
  access to a shared Google/Outlook calendar is managed there, not here. Both feed routes share
  `calendarFeedResponse` (`feed-response.ts`).
- **Notifications are best-effort and after the response.** `after(() => notifyEventConfirmed(id))`
  in the actions; the once-only guarantee is the atomic `confirmationNotifiedAt` claim. Confirming the following
  announces **once for the whole confirmed part** (the row that holds it; one calendar file with every date to
  come, never one message per date); confirming one date alone announces **that date** once
  (`notifyOccurrenceConfirmed`, claimed on the date's own row, and only when the date has its own CONFIRMED status:
  a date simply confirmed again like the rest of its series announces nothing).
- **Reminders** (`reminders.ts` + `scheduler.ts`): an in-process loop (every 5 min) started from
  `instrumentation.ts`. Exactly-once-or-lost: insert `EventReminder(eventId, occurrenceStart)` (unique)
  _before_ sending, ignore `P2002`. Due from `reminderHour` the day before the date's **effective** start;
  catch-up until it starts. The claim is keyed by the date's original start, so a date moved after its reminder is
  not reminded twice, and a cut moves the claims with the dates. The time, place and members in charge are the
  date's own; a draft or cancelled date is not reminded. Tested in `reminders.test.ts` including restart and
  concurrent callers.
- **Tests that must keep passing** when you change access rules: `access.test.ts`, `review.test.ts`,
  `events/actions.test.ts` (every action refused for PENDING / member without permission / a role that
  only views / module disabled; a proposer's limits), `events/pages.test.tsx`, `export.test.ts`, `export-bde.test.ts`, `shared-calendar/*.test.ts(x)`;
  and, when you change a series rule, `repeat*.test.ts`, `series*.test.ts`, `actions-series.test.ts`, `queries.test.ts`,
  `series-feed.test.ts` (UIDs, the BDE feed never holds a draft date), `series-notifications.test.ts`,
  `reminders.test.ts`, `e2e/series.mjs` (the dialogs in a real browser, run by CI) and `e2e/repeat.mjs`. Re-break a rule (the draft
  filter, the clearing of changed fields, the move of the reminders, the claim kept on a row) and one must fail.
- **Adding another module** follows the same recipe: a key in `modules.enabled` + a config section
  validated in `src/config/schema.ts` (required only when enabled), one `getXAccess()` gate
  returning null when disabled, `notFound()` on pages, a nav entry in `(app)/layout.tsx` + `NavItem`
  - `NAV_ICONS`, its permissions (`<module>.view`/`.manage` are automatic; extras go in `MODULE_EXTRA_PERMISSIONS` with
    their `permissions.items.<module>.<name>` messages), audit entries for every mutation, FR/EN messages, `loading.tsx` per route, seed data, a `docs/en/<module>.md` and its twin `docs/fr/<module>.md`.

## The tutorial (`src/lib/tutorial/`, `src/components/tutorial/`, `app/[locale]/(app)/tutorial/`)

A guide on the first visit: each step circles a real element, says in a sentence what it is for, and is done when that element is used. Tests next to the files, `qa/browsers/tutorial.spec.ts` (each track in three engines, on a computer and
a phone), `qa/security/practice.ts`, mutations `qa/mutations/tutorial.json`.

- **The tracks are data** (`tracks.ts`, pure): 5 to 7 steps for an owner, somebody who validates, who proposes, the staff of the school, a member; `trackFor` chooses from the real rights of the moment (`access.ts`). A step names the `data-tour`
  mark of its element, its page, and what finishes it: a click, something that shows up, or what a training page says was done (`signal.ts`). Its words are `tutorial.steps.<key>`; a test checks that the marks exist in the source and that a sentence that
  names a button uses the words on that button. **A component that carries a `data-tour` keeps it** when it is rewritten.
- **The card does not move under a press.** It waits in the corner while a page loads and goes beside its element when it arrives; a button that moves between the press and the release gets no click from the browser
  (found by WebKit in the CI: "Quit" had the focus and nothing happened). So it stays put from the press to a moment after the release (`pressed`, `PRESS_MS`), and `tutorial.spec.ts` plays it by holding the calendar back.
- **Nothing done in training is real, and it is held three times.** (1) The training pages (`/tutorial/<scene>`, a 404 for whoever does not have the scene on their track) draw the platform's own components with invented data and functions of
  the browser: no request leaves. That is why `ChannelTiles` takes its `actions`, and why the rows of the proposals and of the intra are components that are given what to do: a test walks the imports and fails if a training page reaches a `'use server'` file. (2) **A
  write that comes from a training page is nobody's** (`practice.ts`): the proxy marks every request but GET and HEAD sent to `/<locale>/tutorial…`, and `getEffectiveSession` answers a marked request like a visitor's, so every action refuses with no line
  to remember, those of tomorrow included. A mark sent by hand can only take rights away. (3) The proof: `qa/security/practice.ts` sends **every** case of the access matrix to a training page as the owner and no row changes; the webhook suite sees no
  connection for an approval asked from one; the journeys compare every table before and after, and list what the browser asked for.
- **Where one stands** is three columns of the account (`tutorialState`, `tutorialStep`, `tutorialTrack`; they come with the session, and are in the export), written by `POST /api/me/tutorial` for the caller alone. It is a route and not an action: an action waits behind the navigation
  that the same click started, and draws the page again. The tab remembers too (`progress.ts`), because a page can load before the account was written. The accounts that exist at the update are `NEW`: they are invited once, on Home.
- **Nobody pays for it who is not in it.** The layout draws `<Tutorial>` only for `NEW` and `ACTIVE`, with the words of one track; the guide itself is a file fetched after the page, for whoever is in it or is invited, and one that does not come leaves the page as it is.
- **It never holds anybody**: no veil, no focus trap, skip and quit on every step, a link back for whoever went elsewhere; the account menu resumes it, or starts it again once finished. The last screen is over when it is closed, not when the last step is done.
- The accounts of the QA dataset and of the `e2e/` scripts are `DONE`, so that no other suite meets the invitation. A script that inserts an account says so.

## Automatic backups (`src/lib/backups/`, `qa/backup/`, `docs/en/backups.md`)

The platform backs itself up every night at 03:00 in `bde.timezone`, with nobody there. The aim is one file that holds the data to start again on a
server with nothing, that **has been read again** before it is trusted, and that survives `docker compose down -v`. **It holds no key** (see "No key at rest").

- **A folder of the host, not a volume.** `docker-compose.yml` mounts `${BDE_BACKUP_DIR:-./backups/auto}` on `/auto-backups` (the image sets
  `BDE_BACKUP_DIR=/auto-backups`: inside the container the variable is the image's, outside it is the host's path). A named volume goes with
  `down -v`; a folder does not. The one-shot `secrets` service, which is root, mounts it too and hands it to uid 1001 (`chown`, `chmod 755`: a folder Docker
  makes on the host belongs to root, and a rootless Docker has no other way to make it writable by the application); the archives in it are `0600`. It is
  `backups/auto`, not `backups`, because `scripts/backup.sh` writes the latter as the host's user. `BDE_STACK` went from 2 to 3 with this: an image that
  expects the mount, started by a compose file that does not give it, would write the backups inside the container and lose them at the next
  recreation; the image now refuses that with a page (`stack-old-compose`).
  - **One folder holds every copy the platform makes** (the guide has the table): the nightly backups (`backups/auto/` of the host, mounted on `/auto-backups`) and, in its
    `pre-update/` folder, the copies made before an update (`pre-update_*.sql.gz`, `docker/database-tools.mjs`, retention 5 / 90 days unchanged); `scripts/backup.sh` writes
    `backups/` of the host. They used to be in a `backups` volume mounted on `/backups`, which `down -v` removed, and a report looked for a nightly backup there. **Stack 4**
    (`STACK_VERSION`, `BDE_STACK`) is this change: the volume is no longer where the copies go, but it stays declared and mounted **read only** on `/legacy-backups`, and the
    supervisor carries its copies over at every start (`importLegacy`, before it looks at the database, so that `latestBackup` and the retention see them; it copies what the
    folder does not have, through a `.partial` file, never overwrites, never deletes). Do not remove the declaration while installations that were made before it can still update.
    `restore.sh --pre-update` lists both places and reads the folder first, so it works before the first start of the new version. The nightly rotation touches only `bde-auto-*`,
    so `pre-update/` and the status file stay out of its way.
  - **A file system that refuses the change of owner** (a network disk or a home on NFS under a rootless Docker, a Windows mount): the preparation step of
    the `secrets` service used to chain `chown && chmod 755` in one list, so a refused `chown` left the folder as the host user made it (often `700`), and the
    application, another user for it (a number of the user's sub-range, in the image `nextjs`, whose primary group is `nogroup`: harmless), could not even list it:
    "the folder cannot be read". The step now tries the hand-over, else `chmod 1777` (sticky: the archives stay `600`), else says it cannot, in that order, and
    never stops the platform. The application looks at the folder itself (`lib/backups/folder.ts`, `diagnoseFolder`): missing, not a folder, cannot be listed,
    cannot be written, or in the container instead of on a mount (`st_dev` of the folder equal to that of `/`, only inside a container); the Settings page and the
    log at start (and the log of a refused backup) give the path checked, `BDE_BACKUP_HOST_DIR` (the host path, passed by compose only to be named), the user,
    the owner and rights, the system's code and what to do. The check never changes anything (`access(2)`, not a test file), so reading the page changes nothing.
    A test of the compose file plays the step with stand-ins for `chown` and `chmod` (`scripts/compose.test.ts`, Linux), and `qa/backup` plays it for real
    (below).
- **No key at rest** (`keys.ts`, `download.ts`; the mutation list `qa/mutations/backups.json`). The first versions put `secrets.tar` (`auth_secret`, `settings_key`) in every archive,
  in clear, so that one file was enough on a server with nothing; whoever could read `backups/auto/` then held the key that opens the sealed settings, one step from the 42
  secret, the SMTP password and the webhooks. **An archive kept on the server no longer holds any key** (`manifest.secrets` is false); the check reads the keys of the
  running platform for itself (`readKeys`, `sealingKeyOf`) and never writes them. **The file an owner downloads carries them**: `openDownload` opens the archive in a work folder
  (`.work-dl-*`, a leftover for the rotation if the server dies meanwhile), adds `secrets.tar` and lists it in the manifest (`secrets: true`, size and SHA-256), packs it again and
  streams it through the passphrase's encryption; the copy on the server is not touched, nothing but the encrypted bytes leaves, and the audit entry says `keys: true`. The
  pre-update copies are a `pg_dump` and never held keys. Existing archives that still hold `secrets.tar` are restored as before (and downloaded as they are); the page and the
  documentation tell the owner to **download a backup regularly and keep it elsewhere, with its passphrase**: it is the only file that restores everything with no secret to type.
  A restore without keys (`--auto`, a kept archive) on a **server with nothing** leaves that server's own keys: the sealed settings cannot be opened, which is the
  `secretsStatus` `lost` (or `resealed` when `.env` still has the values; without the secret of 42 the platform stops on the page `settings-missing`, see "Losing the `secrets` volume"), and every session of before is closed; on the **same** server the volume's keys
  are kept and nothing is lost. `restore.sh` says which case applies.
- **One archive** (`run.ts`): `database.sql` (`pg_dump --clean --if-exists`, the dump `backup.sh` makes, reached with `PG*` variables
  built from `DATABASE_URL` by `connection.ts`: the password never on a command line), `logo.tar`,
  `info.txt` and `manifest.json` (size and SHA-256 of each). `postgres_password` is not saved anywhere: a dump restores into any password. The archive is made under a temporary name, checked, and **renamed**: a name appears whole or not at all.
  The names are `bde-auto-<UTC>.tar.gz` (`names.ts`), so `backup.sh --keep` (`bde-backup-*`) and the rotation never touch each other's files, and the
  rotation touches nothing else in the folder.
- **Read again, not just written** (`verify.ts`): the archive opens and holds exactly what the manifest lists, every SHA-256 matches, the dump ends with PostgreSQL's
  own last line, the dump **loads into a scratch database** (`bde_verify_*`, created and dropped by the platform, `--single-transaction`, `ON_ERROR_STOP`) with
  migrations and tables in it, and the sealed settings of that copy are **opened with the keys of the running platform** (the archive has none): the copy and the keys
  of this server go together, which is the check nobody does until the day it matters, and a `secrets` volume that is not this database's fails it (`verify-secrets`). A server that refuses `CREATE DATABASE`
  (`permission denied`: a managed PostgreSQL) gets the first two checks and the level `read`, which the status says. A failed check deletes the
  new file and leaves every other backup as it was.
- **Archives made before the keys left them** (`strip-keys.ts`, called by the scheduler at its first tick, under the lock of the backups, again at the next tick while a backup holds it): each `bde-auto-*` archive that lists `secrets.tar` is unpacked in a `.work-strip-*` folder (0700), the file dropped, the manifest rewritten (`secrets: false`, entry removed), packed, **read again** (the files against the manifest, the dump whole) and renamed over the old one with its date kept; a failure leaves the archive as it was and is logged. Idempotent (an archive without the keys is not opened). The `bde-secrets-*` file of `scripts/backup.sh` is not an archive of the platform and is never touched.
- **What `restore.sh` checks first** (audit of v1.6.0): the archive is streamed into the application's image and its files compared with `manifest.json` (size, SHA-256, nothing unlisted: `BDE_CHECK_JS`, tested with the real program in `restore.test.ts`; required for a `bde-auto-*` name, optional for `backup.sh`'s), and `--auto` takes only a file whose owner is the application's user (`id -u` against `stat -c %u` in the container): with the `chmod 1777` fallback the folder is open to every local user, who could otherwise drop an archive that is restored as the database's superuser. The archive is written inside the `0700` work folder, never in the folder itself, so it is not readable by others while `tar` writes it.
- **Rotation** (`retention.ts`, pure): 7 daily (the newest of each of the last 7 days that have one), 4 weekly (the **oldest** of each of the last 4 weeks, Monday to
  Sunday), 6 monthly (the oldest of each of the last 6 months), in the days of the BDE. The oldest of a period, so that the one kept as the weekly or the monthly
  does not change every night. Days are counted where there is a backup: a server that was off for a month keeps 7 days. The newest is never removed.
- **When** (`schedule.ts`, pure; `scheduler.ts`, started like the reminders from `instrumentation.ts` and by the installer when it finishes, production only): a tick every
  5 minutes, the first 60 s after the start. A backup is due from 03:00 BDE time while no successful one is dated since that 03:00 (one made by hand at 10:00 counts for the
  day; one made at 01:00 does not), so a platform that was off catches up the same day. A failure waits 30 minutes, three attempts a day at most. The state is a
  file next to the backups (`.status.json`, written whole and renamed), **not** the database: it must be readable when the database is the problem. One backup at a time
  (`.lock`, exclusive file, taken over after 2 hours). Free space of at least 50 MiB and three times the last backup is checked first (`space`).
- **Failures are codes** (`FailureCode`: `folder`, `space`, `dump`, `secrets`, `archive`, `verify-archive`, `verify-restore`, `verify-secrets`, `unexpected`; `busy` is only answered), logged in
  French on one line with no secret and no output of a tool, and kept in the status. A folder that cannot be created or written (the rights of a rootless Docker, a read-only disk) is `folder`.
- **A full disk** (`memory.ts`, `full-disk.test.ts`, `qa/backup/full-disk.ts`; mutations `qa/mutations/full-disk.json`). A full disk **makes a file and refuses what is put in it**: the lock and the status file stayed behind, empty, and a lock left behind says "another backup is running"
  for two hours, to nobody. So the lock is the file and not what it holds, a status that cannot be written leaves no temporary file, and **an attempt that cannot be written down is kept in memory** (`noteAttempt`, on `globalThis`: the loop and the Settings page both read
  `readState`, never the file alone), or it would be neither told, nor shown, nor spaced. Whatever step the disk fills at (`ENOSPC`, or the sentence of a program), the reason is `space`. The scenario plays it on a small disk that is really filled, before and during a backup.
- **`restore.sh` starts by making sure of the image** (one `docker compose run … true`, before anything is read): every read of a backup goes through the platform's image, and each of them, without it, failed by accusing something else (a damaged archive, an empty folder, a wrong passphrase). A new
  read needs no check of its own. What Docker answered decides between "could not be downloaded" and "could not be started" (`restore.test.ts`).
- **Restore** (`scripts/restore.sh`): `--auto [name]` reads the folder through the application's container (so rootless and root-owned files do not matter) and restores the newest or the
  named one; an archive that holds `secrets.tar` (a downloaded file, or an older archive) puts the keys back without `--secrets` (which still wins when given); a file ending `.enc` is decrypted first in the image
  (`openssl` is installed in it) with the passphrase from `BDE_BACKUP_PASSPHRASE` or asked without echo, passed to the container by name and never on a command line. The server only needs Docker.
  `encrypt.ts` writes that format for the download: **`openssl enc` compatible** (`Salted__`, AES-256-CBC, PBKDF2-SHA256, 600 000 rounds), made by Node's `crypto`, nothing of our own;
  `encrypt.test.ts` opens what it writes with the real `openssl`, and the other way round. CBC does not authenticate: the manifest's SHA-256 inside the archive is what says it is whole.
  The archive kept on the server is **not** encrypted (it is made at 03:00 with nobody to type a passphrase); only a download is.
- **The Settings page** (`components/settings/backups-section.tsx`, owners only like the rest of the page; `lib/backups/list.ts`): the last backup (date in the BDE's zone, size,
  how far it was checked), a warning when none succeeded for two days (`isStale`, counted from the first look when there never was one) and the reason of the last failure, the list of the
  backups kept with a download each, and **Back up now** (`runBackupNow`, the same `runBackup` as the night's, kind `manual`, audited as `backup.run`). It reads the folder and the status
  file, never the database: it has to be able to say that the database is the problem. The action answers an `ActionTarget` to `/settings?backup=<outcome>` (rule 2 of "Navigation"; the
  outcome is a closed list, `notice.ts`, never echoed) and `e2e/actions.mjs` plays it ("settings: back up now").
- **The download** (`POST /api/backups/download`, `download.ts`, `encrypt.ts`): a POST with the passphrase in the body (so in no address or log), owners only and a bare 404 for the rest, refused
  when the `Origin` is another site, the name checked against the pattern of our own names (nothing from the request reaches a path), the passphrase 12 to 200 characters (`passphrase.ts`, pure,
  the form applies the same rule), the file streamed through the encryption (nothing held in memory), `Cache-Control: no-store`, `nosniff`. The audit entry (`backup.download`, who and which
  backup, never the passphrase) is written **before** the first byte, and if it cannot be written no byte leaves. The dialog (`backup-download.tsx`) asks the passphrase twice and says, before
  the file is made, that a lost passphrase cannot be recovered by anybody. The access matrix probes the route without ever succeeding (a success would write the audit log): a short passphrase
  gives the owner 400 and everybody else 404, another origin 403 for the owner; the success is played by `qa/backup`, which restores a downloaded file on a new server.
- **Telling the owners** (`tick.ts`, `notifications/`): two more notification types of the templates system, `backupFailed` and `backupStale` (`BACKUP_NOTIFICATION_EVENTS` in the
  configuration: empty by default, optional in what a page sends like the ones about the intra, a group "Backups" of the table that is always shown because the owners are
  the ones told). Items `summary`, `failure`, `lastBackup`, variables `{reason}`, `{last}`, `{days}` (+ `{bde}`, `{link}`); the builders for the three channels sit next to the members' (`backups/notifications/`),
  the editor, the preview, the test message and the defaults know them like any other type (`catalog.ts`, `preview.ts`, `defaults.ts`, `samples.ts`, `revisions.ts`). They go by e-mail to
  every owner (`emailsOfOwners`) and to the BDE's room. **When** is decided by `backupTick`, one look of the loop: "no backup has succeeded for two days" is checked at every tick, before the
  backup is due (so it is said at 01:30 too), and the first failure of the day of a scheduled backup is told at once; **each once per day of the BDE**, written to `.status.json`
  (`alerts`) **before** the message is sent, so that a crash or a webhook that is down cannot make it repeat. What a folder that cannot be written cannot hold (`folder`) is kept in memory for the
  life of the process, retry spacing and once-a-day rule included, so the owners are still told. A backup asked for by hand never notifies (the owner is looking at the page). While no channel
  is chosen for either, the Backups section says nobody is told by message (`told`). `golden-backups.test.ts` holds the words to the byte, in both languages.
- **Tests**: `retention`, `schedule`, `names` (`backups-plan.test.ts`: the rules, a year of nights, DST, the days of the BDE), `run.test.ts` (a real `tar` and real files, PostgreSQL played by a stand-in: the
  password is not in a command line, every failing step leaves the previous backups and no leftover, the lock, the rotation, a tampered archive), `service.test.ts`, `tick.test.ts` (the first failure of the day, the second day, two days without, the folder that cannot be written, a message that cannot be sent), `notifications/send.test.ts`, `golden-backups.test.ts`, `encrypt.test.ts`,
  `scripts/restore.test.ts` (Linux only: `--auto`, the keys inside, the passphrase), `scripts/compose.test.ts`, and **`qa/backup/run.ts`** (the `backups` job of `qa.yml`): a real compose
  stack with the clock of the platform set to 03:10, the backup made by itself, `docker compose down -v`, a second stack with nothing, `restore.sh --auto`, and the same rows, the
  invariants, the archive without any key (the key of the old server is nowhere in it), the keys of the new server kept, the cookie of before refused and the Settings page saying the saved
  secrets could not be opened; then the downloaded file, which brings the keys of the old server and the cookie of before back. Mutation-checked (`qa/mutations/backups.json`).

## Production image & hardening

- **Dockerfile** (multi-stage): `next build` with `output: 'standalone'` (server.js + only the
  node_modules it uses; `outputFileTracingExcludes` drops sharp/typescript, `images.unoptimized`
  removes the `/_next/image` endpoint), run with `node server.js` — no npm in the final image: **the final stage is Alpine plus the one binary of Node.js**
  (`COPY --from=node-binary`), because the image of Node carries npm, yarn and corepack (24 MiB) and deleting files in a later layer gives nothing back.
  The Prisma CLI (a dev dependency, so not in the bundle) is installed separately into `/opt/migrate` **from the project's own lockfile**
  (`docker/migrate-lock.mjs` cuts its tree out of `package-lock.json`: same versions, same integrity hashes, the overrides of the project; `npm ci --ignore-scripts`,
  then the one script it needs, `@prisma/engines`' download, run alone; never `npm install` of a package from the registry, which the audit of v1.6.0 found unchecked)
  at the lockfile's exact version and **pruned of what only Studio / `prisma dev` use** (~120 MB), then of what `migrate deploy` never loads
  (the sources and type declarations of `effect`, its unused ESM build, the three files of the local database of `prisma dev`, the build metadata
  of Studio, the wasm of the schema engine (the native one does the work), the drivers of databases we do not use: 139 → 76 MiB; each removal was tried alone against a real PostgreSQL, and what could not
  go — `effect/dist/cjs`, `@prisma/dev` itself, the wasm that validates the schema — stays). The image went from 365 to 268 MiB measured on one machine.
  **`NODE_OPTIONS` is set in the image** (`--max-old-space-size=384 --max-semi-space-size=32`): without it Node.js lets its heap grow past 1 GiB under
  the load of 20 people on a machine with memory to spare (1,060 MiB), with it the same load peaks at 335 MiB with the same throughput. On the
  five-years dataset (1,500 accounts) the cap costs 6 % of throughput and the peak is 528 MiB instead of 1,002: a known limit, written in the
  deployment guide with the size of the server. A smaller semi-space (16) or a larger heap (512) were tried: more memory, nothing gained.
  `CMD` is `node /opt/start/start.mjs`, which runs `prisma migrate deploy --config /opt/migrate/prisma.config.mjs`
  then `node server.js` (next bullet) — **except when the database is already `current`** (`planMigrations`): Prisma would only say so, after a second
  to start its tool (a restart went from 2.8 s to 1.6 s to a healthy platform).
  If a Prisma bump ever makes `migrate deploy` need a pruned file, the CI `docker` job (build + start
  against Postgres + `/api/health`) fails. `.dockerignore` must keep `.audit`, `.env*` and
  `bde.config.local.yml` out of the image. `HEALTHCHECK` calls `/api/health` (503 when the DB is down).
- **The operating system of the image is kept up to date, and checked.** The runner stage starts with `apk upgrade`: a fix of
  a library of Alpine (OpenSSL, for `psql` and `pg_dump`) is published before it reaches the next Node image. The `docker image` job
  of CI then scans the image with Trivy and **fails on a HIGH or CRITICAL vulnerability that has a fix** (`--ignore-unfixed`:
  what nobody can fix yet stops nobody). What is accepted is in `.trivyignore`, each with its reason and the same wording as
  `scripts/audit-allowlist.json`. **The image of `qa.yml` is built with no layer cache** (`--no-cache`): with the cache its `apk upgrade` layer kept the packages of the day it was first built, and the scan was red every night from 2026-11-13 on busybox fixes published since (the CI of a pull request and the release build use no cache).
- **One image for a campaign** (`scripts/workflows.test.ts`; the `image` job of `qa.yml`, `measures.yml` and `browsers-stress.yml`). Each job used to build the image over a layer cache of
  GitHub that the twenty of them wrote to at once. On 2026-12-31 the WebKit journeys failed 241 times out of 248 on a sound version: `webpack-….js` was named by every page and was not in the image. The
  log of another job says how: some layers of the cache were gone (`blob … not found`), so BuildKit took the `standalone` layer (the server, which names the scripts) from the cache, ran `npm run build` again because
  the layer of the build was among the missing, copied the `static` of **that** build (the names of the scripts change with each build), and put the mix back in the cache, where three other jobs took it. So: the image is
  built once, from nothing, and handed to the jobs as a file, and **the two halves of a build go into the image in one layer** (the Dockerfile puts `static` and `public` with the server before
  the copy), so that no cache can mix them, that of a BDE that builds from its folder included. No workflow keeps the layers of an image in a shared cache.
- **The `docker image` check is the sum of its jobs** (`ci.yml`; it used to be one job of 15 minutes, 10 of them the browser scripts one
  after the other). `docker build` builds the image once (and checks that the build file of Docker Compose builds the same one) and
  keeps it as a file for the others; `docker checks` scans it, starts it against PostgreSQL and tries the safe update and the start-up
  problems; `browser tests` are six shards that each load the image, install a platform of their own and play the scripts of
  `e2e/ci-browser.sh` (balanced by the time each takes, two minutes at most after the installer; the scenarios of `e2e/actions.mjs` that the
  first shard does not name run in the second, by `EXCEPT`, so a new scenario is played without anybody placing it); `lost secrets` plays
  the loss of the `secrets` volume with the real compose file and scripts (`e2e/lost-secrets.sh`); `recovery` follows the pages of a platform that does not start (`e2e/recovery.sh`); `docker compose`
  builds from the folder twice (a fresh installation, an installation imported from its files), which needs a build of its own because
  the image carries `bde.config.yml`. `tests in <zone>` are the unit tests in the two other time zones, one machine each (the three runs at once on one machine took 2.8 times
  as long as one, and two tests do not hold two suites at the same time: parallelism needs another machine, not another process).
  **The job named `docker image` only reports whether those passed** (`needs`, `if: always()`):
  it is the check `main` requires, so the five can change without touching the branch protection, and a job that was skipped or
  cancelled is not a pass. A new script of `e2e/` goes in a shard of `ci-browser.sh`; `e2e-stress.yml` still plays each script alone
  on a platform of its own, which is what proves a shard can hold it.
- **`ci (ubuntu-latest)` and `ci (windows-latest)` only report too**, for the same reason: `static checks` (lint, format, types, on both systems; the
  audit of the dependencies on Linux, the production build on Windows) and the tests are jobs of their own, the tests on Windows in two halves
  (`--shard`); those on Linux stay on one machine, because the floors of the coverage are judged on the whole suite. The objective is a pull
  request checked in **under 6 minutes**; it had drifted from 5.4 to about 9 as the tests grew, and Windows alone took up to 9. To see where the time goes,
  read the start and the end of each job (`gh api repos/<owner>/<repo>/actions/runs/<id>/jobs`): only the longest chain counts, which is `docker build`,
  then the longest shard. GitHub runs twenty jobs of the account at once: a pull request starts about seventeen, so one more machine is
  not free, and two runs at the same moment wait for each other. `scripts/workflows.test.ts` fails for a job no required check waits for, a shard
  that is not in the matrix, a script of `e2e/` that no shard plays, and a report that lets a failed part through.
- **The published image** (`.github/workflows/release.yml`, `scripts/release.mjs`; tests in `scripts/release.test.ts`).
  `docker-compose.yml` starts `ghcr.io/edouardbautz/bde_network:${BDE_VERSION:-X.Y.Z}`: the version is **written in the
  file**, never `latest`, so that `git pull` + `docker compose up -d` is the whole update and an older checkout runs its
  own image. `BDE_VERSION` is an escape hatch for pinning, not something to set. A test ties the default to
  `package.json` and to a CHANGELOG section: bumping one without the others fails CI, and so does the release.
  - **`docker-compose.build.yml`** is the way to build from the folder (`build: .`, image `bde-network:local`, which
    can never be taken for the published tag). The CI steps that need a freshly built image set `COMPOSE_FILE` to both
    files; so do `scripts/docs-screenshots.mjs` and a contributor's `.env` (`COMPOSE_FILE` +
    `COMPOSE_PATH_SEPARATOR=:`, which `backup.sh` / `restore.sh` follow first). A platform
    driven by files needs it too: **the published image holds the template `bde.config.yml`**, not an owner's file, and
    the `release.yml` build checks it (`votre-login-42` in the image). The messages that tell a files-driven operator
    to rebuild name that command (`src/config/rebuild.ts`, the pages of `docker/startup-problems.mjs`).
  - **A release is a tag `vX.Y.Z` on main**, nothing else, but for one case: a correction of a version already out while main holds what comes next is
    made on `release/X.Y.x`, a branch started from the tag it corrects, by a pull request to that branch, with the corrections alone (1.6.2 was the first). The
    workflow accepts a tag on main or on the branch of its own line. Main then takes the version, the compose default and the CHANGELOG section: people update with
    `git pull` on main, so it is main's `docker-compose.yml` that gives them the image. `check` (the four places agree, the tag is an ancestor of
    main) → `build` (each architecture built **natively**, amd64 on `ubuntu-latest` and arm64 on `ubuntu-24.04-arm`, no
    emulation; pushed **by digest, with no tag**, then `e2e/safe-update.sh` runs against that digest on that
    architecture) → `publish` (only when both passed: `imagetools create` makes `X.Y.Z`, `X.Y` and, without a suffix,
    `latest`; provenance and SBOM are attached as attestations). An image that failed its test is never named. On a pull request that
    touches the workflow, the Dockerfile, `docker/` or the test, `check` and `build` run **without pushing**, so
    the part that cannot be tried on the day (arm64, the smoke test) is tried before. A fork skips the workflow.
  - **Preparing one**: a pull request that moves `package.json` (and the lock: `npm version X.Y.Z --no-git-tag-version`,
    then `npx -y npm@10 ci --dry-run`), the compose default, and the CHANGELOG (`## [Unreleased]` becomes
    `## [X.Y.Z] - date`, with the link list at the bottom). Then, once merged, `git tag vX.Y.Z && git push origin
vX.Y.Z`. **The GitHub release is created by the maintainer, not by the workflow**, once the images are out
    (`gh release create vX.Y.Z --title vX.Y.Z --notes-file …`): the CHANGELOG is the complete record, the release notes
    are written for the people who run a BDE (English, with a short French summary, nothing technical) and the release
    is then published under the maintainer's name. The first publication of a package on GHCR is private: make it public once, in the package's settings.
    Mistakes are fixed forward (a new patch version); an image that is already pulled is never replaced under the same
    tag.
- **A platform is started again with the command that started it** (`src/config/rebuild.ts`, `docker/startup-problems.mjs`). Met by a person: the platform was built from the
  folder (`docker-compose.build.yml`), the last page of the installer said `docker compose up -d`, which started the published image, older, on a database already migrated, and it was
  refused. `docker-compose.build.yml` therefore tells its container so (`BDE_IMAGE_SOURCE: local`; `docker-compose.yml` passes `BDE_STACK`, and a container that has neither was
  started some other way), and `startCommand()` answers the command that builds, `docker compose up -d`, or null when nobody knows (the installer then says "the same command as at the
  start, with `-d`"). **A text that tells somebody to start the platform takes the command from there** (`{command}` in the catalog), never written out: the end of the installation, the notice of a new
  version, the folder of the backups, the login page when 42 refuses. The explanation pages do it in `problemSteps` (`localSteps` where the advice itself differs). It is what the compose file says
  and not what the image is: the image that is started by mistake is the published one, which rightly answers with the page `database-newer` naming this cause.
- **bde.config.yml is never bind-mounted; it is the seed of an import.** `docker-compose.yml` has no volume for
  it: a file mount is resolved by the Docker **daemon**, on its side, with the rights of the container's user. On a
  rootless daemon, a remote one, or a home on a network/FUSE share, the file is either not visible (the daemon
  creates an empty directory) or visible but unreadable by the app's uid 1001 (a `chmod 644` changes nothing), and
  the app used to report "introuvable" for every one of those. The file now travels in the **build context**, which
  the docker client sends itself with the user's own rights, through the `builder` stage (`COPY --from=builder`); a
  missing file is replaced there by `bde.config.example.yml` (the template: "nothing decided"). Only an image built on
  the spot (`docker-compose.build.yml`) carries the operator's file; the published one carries the committed template. **The build does not
  read it** (`next.config.ts` no longer validates it: a broken file must not stop a rebuild once the database is the
  source), and **the build output must never depend on the configuration** (the only prerendered page,
  `/_not-found`, holds none: keep it so). At runtime the file is read only by an installation that has not been
  imported yet (`src/config/index.ts`: `describeReadFailure` tells a missing file, a directory in its place, an
  unreadable file, an empty one and an invalid one apart, with the exact path checked). Reproduced and fixed against
  a rootless Docker-in-Docker (`docker:dind-rootless`, project mounted from a client container so the daemon cannot
  see it). The commands that read what the container sees are under "Problèmes fréquents" in
  `docs/en/installation.md`.
- **The scripts start the same platform again** (`scripts/compose-files.sh`, `compose-files.test.ts`, `qa/mutations/compose-files.json`). `restore.sh` ended with a plain `docker compose up -d app`, so on a platform
  built from its folder it started the published image, which refused the database that had just been restored. Both scripts now read the compose files first: `COMPOSE_FILE` (environment or `.env`: the operator said it),
  else **the labels Docker writes on the container of the application** (`com.docker.compose.project.config_files` and `working_dir`, there on a stopped container too), exported as `COMPOSE_FILE` so that every
  `docker compose` of the script, the one-off containers and the safety copy included, uses the image of this platform. It is what started it and not what the folder suggests: files of the operator are kept. The container of
  PostgreSQL is never asked: `restore.sh` may have made it itself. No container, a container of another folder, a file that is gone: **not known**, so the data is restored, the application stays stopped, both commands are
  given and the exit code is 3; a restore that fails then starts the container it stopped (`docker compose start`), as it is. A new script that starts the application reads this file.
- **The notice of a new version** (`src/lib/updates/`, `src/app/api/updates/route.ts`,
  `src/components/updates/update-banner.tsx`, setting `updates.check`; tests next to them and the scenario "turn the
  notice of new versions off and on" of `e2e/actions.mjs`). The one thing the platform asks the outside world about
  itself: GitHub's `releases/latest` of the project, a `GET` carrying nothing but `User-Agent: BDE_Network/<version>`.
  - **Never on the way of a page.** The banner is a client component that asks the platform's own route **after** the
    page is shown; the route is owner-only (`getSettingsManager`, a bare 404 for anybody else), answers `no-store`, and
    reads a cache on the server: a success is kept 6 hours, a failure 30 minutes, simultaneous asks share one request,
    the timeout is 3 s, and nothing ever throws (`latest-release.ts`). Pages only pass `enabled` (`updates.check`) to it,
    so turning the setting off removes the banner at the next refresh and nothing is asked any more.
  - **What GitHub says is not trusted.** Only a published (not draft, not preview) release whose tag is `vX.Y.Z` and
    whose page is under `github.com/edouardbautz/BDE_Network/releases/` is believed (`readRelease`); the notes are
    reduced to one plain-text paragraph of 320 characters at most (`summarizeNotes`) and shown as text, never as markup;
    the link is the validated page. The running version is the one written into the image (`BDE_VERSION`, see
    `runningVersion`): unknown in development, where nothing is asked.
  - **No update button, on purpose.** The application has no control over Docker and must not get one (that would be
    the container being able to replace itself, or a mount of the Docker socket): the banner shows the two commands
    and the platform's own safe update does the rest. A dismissed banner is remembered per browser, per version
    (`localStorage`, optional).
  - `RELEASES_API_URL` replaces `api.github.com` for the end-to-end tests (`e2e/mock-fortytwo.mjs` answers with
    `MOCK_LATEST_RELEASE`); it is never set in a real installation.
- **docker-compose.yml needs no `.env`.** There is no `env_file`: the variables an installation that predates the
  database needs from `.env` are passed by name (`${VAR:-}`; compose reads `.env` itself when it exists and does not
  mind when it does not, with any Compose v2), to be copied into the database once. A one-shot `secrets` service
  (`postgres:17-alpine`, already pulled) writes the password of PostgreSQL into the `secrets` volume the first time
  (or copies the `POSTGRES_PASSWORD` of an existing `.env`, because the database exists with it), `postgres` reads
  it with `POSTGRES_PASSWORD_FILE`, and the supervisor reads it to build `DATABASE_URL`. `APP_PORT` and `APP_BIND`
  are the only settings left to `.env`: they are the daemon's, the application cannot change them. `/secrets` exists
  in the image (owned by uid 1001) so that `docker run` without the volume (the CI) still works.
- **A startup problem is shown, not looped** (`docker/start.mjs`, `docker/startup-problems.mjs`; tests next to
  them). `restart: unless-stopped` turned every fixable mistake (a typo in `.env`, a changed
  `POSTGRES_PASSWORD`, a database that is not up yet, a failing migration) into a silent restart loop whose only
  explanation was in `docker compose logs`, half of it Prisma's English. The container's command is now a small
  supervisor (plain JavaScript: the image has `node` and nothing else) that **never exits for a problem the
  operator can fix**: it classifies a failed `migrate deploy` by its Prisma code (`P1000`/`P1003` wrong
  credentials, `P1001`/`P1002`/`P1017` database not there, `P1012`/`P1013` bad address, anything else a failed
  migration), and the application leaves exit code **78** (`EXIT_CONFIG`, kept equal in both files by a test)
  with a report (`BDE_STARTUP_REPORT`: `{ kind: 'env' | 'config', variables: [names] }`, written by
  `refuseToStart` in `startup-checks.ts`) when `.env` or `bde.config.yml` is unusable. In both cases it answers every
  request itself with a **503 page** (FR/EN by `Accept-Language` or `?lang=`, `no-store`, `noindex`, CSP, no script)
  and `/api/health` with 503 (the container shows as unhealthy), and logs one French line. A database that is not
  there yet (and a refused password, which the operator may fix inside PostgreSQL) is awaited every 15 s and the
  application starts by itself, giving the port back; a failed migration or a bad `.env` waits for the operator
  (`docker compose up -d` recreates the container). A real crash of the application still ends the container with
  its exit code: that is what the restart policy is for. **Nothing a person typed reaches the page**: it is
  fixed sentences, a kind from a closed list, a Prisma code matched by `^P\d{4}$` and the NAMES of variables
  matched by `^[A-Z][A-Z0-9_]+$`; Prisma's own output goes to the logs only through `redact` (every secret of
  the environment, clear or URL-encoded, and any `postgres://` address). The page has its own inline CSS: a test
  keeps its tokens equal to those of `globals.css`. The in-app pages (login, error) are unaffected.
- **A page is a list of commands, and the commands are run by a test** (`e2e/recovery.sh`, the `recovery` job; mutations `qa/mutations/recovery-pages.json`). Every page
  of the supervisor was provoked on a throwaway platform and followed to the letter: half of them led nowhere. What was learnt, and holds for any new page:
  **`docker compose up -d` does nothing to a container whose configuration did not change**, so the supervisor stays on its page (`--force-recreate`, which also runs the `secrets` step again); **starting
  again erases `docker compose logs app`**, so keeping the log is the first step; `git checkout v…` needs `git fetch --tags` first and `git switch main` before the next `git pull`. The release to go back to is read from CHANGELOG.md when the
  image is built (`/opt/start/previous-version`). A page proposes a copy only when it was made for **this** update (`copyMadeFor`: within the hour before the migration started); an older one would take the data back weeks, so the
  last nightly backup is given instead (`withoutCopy`). Stored settings that cannot be read are `settings-invalid`, not `config`: the file is no longer read. The script reads the steps on the page and runs them:
  a step that is a command is written as one, in backquotes, in the order to run it.
- **A safe update** (`docker/start.mjs`, `safe-update.mjs`, `database-tools.mjs`; tests next to them, and
  `e2e/safe-update.sh` against the real image and a real PostgreSQL, run by CI). Before the migrations the
  supervisor looks at three things and answers each in the browser, not in a loop:
  - **the stack**: `docker-compose.yml` passes `BDE_STACK` (a number, `STACK_VERSION` in `safe-update.mjs`, raised
    when the file and the image have to change together). An image older than its compose file (the incident that
    made this: an old image kept by `docker compose up -d` after a `git pull`, which answered "Connection url is
    empty" in a loop), or the reverse, is a page (`stack-old-image`, `stack-old-compose`). A plain `docker run` passes
    nothing and is not checked. A database address that cannot be built is a page too (`database-url`), before
    Prisma is run;
  - **the database against the image** (`planMigrations`, from `_prisma_migrations` read with `psql` and the folders of
    `/app/prisma/migrations`): `newer` (migrations this image does not have: refused, untouched), `stuck` (a migration
    failed earlier and was neither finished nor rolled back: Prisma refuses to go on), `pending`, `current`,
    `fresh`;
  - **a copy** when migrations are `pending`: `pg_dump --clean --if-exists` (the dump `scripts/backup.sh` makes) to
    `pre-update/` of the folder of the backups (`/auto-backups/pre-update`, `backups/auto/pre-update/` on the host), compressed, checked complete (its last line), named
    `pre-update_<UTC>_v<version>.sql.gz` (`BDE_VERSION` is written into the image from `package.json`); 5 kept, nothing
    older than 90 days, never the newest; none for `current` or `fresh`; one per set of pending migrations even if the
    attempt is repeated. A copy that cannot be made **stops the update** (`backup-failed`; `BDE_SKIP_BACKUP=1` goes on
    without, knowingly).
  - **A failed migration puts the copy back**, but only a real failure (`classifyMigrationFailure` says `migration`:
    a database that is slow or refuses a password is waited for, and nothing was changed). The restore **drops the
    schema first** (a migration that failed halfway may have added tables the copy does not know, and the next attempt
    would stop on "already exists"), in one transaction (`--single-transaction`, `ON_ERROR_STOP`), then the plan is
    read again and must be the one from before; otherwise the page says the database could not be put back
    (`migration-restore-failed`) and names the copy. Either way the platform stays stopped, `/api/health` answers 503,
    and the application never ran on that database. `scripts/restore.sh --pre-update` restores a copy by hand, with
    the same confirmation and safety copy as any restore.
  - **Existing data, no settings.** The application, not the supervisor, knows whether the files hold a complete
    configuration: when it would open the installer (`initialized.source === 'setup'`) **on a database that has
    accounts**, it refuses (`refuseToStart('existing-data')`, exit 78, the page `existing-data`): the installer would
    replace the settings of a platform that was installed before it. (A platform whose image does not hold its
    `bde.config.yml`, which is what a published image is: build once with `docker-compose.build.yml`, see "If your
    platform predates the installer" in the upgrading guide.)
  - What goes on the pages is fixed sentences, a file name matching `BACKUP_PATTERN`, migration names matching
    `^[0-9]{14}_[A-Za-z0-9_]+$` and a version: nothing read from the database or the environment as it is
    (`renderProblemPage` filters again).
    Add a row to `e2e/safe-update.sh` for every new case, and a page in `PROBLEMS` in both languages.
- **The terminal shows the address to open, not the one the server listens on.** Next.js prints
  `Network: http://0.0.0.0:3000` and the container's port; the supervisor passes the application's output through
  `terminalLine` (`startup-problems.mjs`): the Network line is dropped and `Local:` becomes
  `http://localhost:<BDE_HOST_PORT>`. The installer's code box already said `http://localhost:<port>`.
- **The database address is built in the container, encoded.** `docker-compose.yml` sets `DATABASE_URL: ''` (it
  overrides the one of `.env`, which is for `npm run dev`) and `start.mjs` builds
  `postgresql://user:password@postgres:5432/db` from `POSTGRES_*` with `encodeURIComponent`. Interpolated by
  compose, a password with `@ / : ? #` cut the address in the wrong place and Prisma printed pieces of it in
  the logs. A `DATABASE_URL` given to `docker run` (the CI) is used as is.
- **42 refusing the application is told, not guessed** (`src/lib/auth/oauth-check.ts`). A secret that expired or
  was regenerated on the intra breaks nothing until someone signs in, and Auth.js then only says "failed". The
  `client_credentials` grant (no member needed) tells "refused" (`invalid_client`) from "42 is slow": cached
  10 min (a refusal 2 min, "unknown" 30 s), 2.5 s timeout, never throws. Used by the login page (an alert and a
  disabled button), by `auth-error` (`OAuthCallbackError` / `Configuration` become "the platform cannot sign in
  with 42" only when 42 says so; a visitor who cancelled still gets "try again") and, once at start-up, as a
  warning in the logs. The secret only travels in the body of the request.
- **docker-compose.yml** publishes the app on `${APP_BIND:-127.0.0.1}:${APP_PORT:-3000}`: only the reverse proxy
  reaches it unless the operator opts out (`APP_BIND=0.0.0.0`, documented in `docs/en/deployment.md`). **PostgreSQL
  publishes no port** (only the app, on the compose network, reaches it); `docker-compose.dev.yml` still
  publishes 5432 on 127.0.0.1 for `npm run dev` outside Docker.
- **The application container holds nothing it does not need** (`docker-compose.yml`, `scripts/compose.test.ts`; audit of v1.6.0): `no-new-privileges`, `cap_drop: [ALL]` and `read_only: true`, with the volumes (`/secrets`, `/uploads`, `/auto-backups`, `/legacy-backups` read only) and two `tmpfs` (`/tmp`, `/app/.next/cache`, owned by uid 1001) as the **only** places it writes: a test lists them, so a new one is a decision. The image already ran as `nextjs` (1001), so no capability was in use. Not applied to `postgres` (the official image changes the owner of its data folder, then drops to its user) nor to the one-shot `secrets` service (root, `chown`). `qa/platform.sh` and the installer of `e2e/ci-browser.sh` start the image under the same flags (with volumes for the keys, the logo and the backups, as in the compose file), so the access matrix, the attacks, the browsers (the logo upload among them), the installer and the settings are played read only; `qa/backup` and the update suite use the compose file itself, and the `docker compose` job reads `NoNewPrivs`, `CapEff` and the writability of each place in the running container. A tool added to the image that writes elsewhere fails at its first write, in the logs of those jobs.
- **A platform that nobody watches** (`docker-compose.yml`, `scripts/compose.test.ts`). A container's log is a file that Docker never cuts: `x-logging` keeps three
  files of 10 MB at most per service. Each service that keeps running has `mem_limit` (`APP_MEMORY`, default 768m, and `DB_MEMORY`, default 384m, in `.env` like
  `APP_PORT`): a ceiling, not a reservation. The numbers come from the measures (the application peaks at 431 MiB on 1 CPU under the load of 20
  people, PostgreSQL at 70 MiB, 157 MiB with five years of data), and the test fails for a service that runs without them. Nothing needs to change
  in the image for these: `BDE_STACK` stays as it is. The data grows by about 1 MiB a year over the 8.2 MiB of an empty database (`qa/optim`, `growth`),
  and the audit log by 0.2 MiB: nothing is purged.
- **A method the platform does not answer is a 405** (`docker/method-guard.cjs`, loaded by the supervisor with `node --require … server.js`; audit of v1.6.0). Next.js cannot build a request for TRACE and the like: it fails with a 500, a stack trace in the logs and none of the platform's headers, for anybody, signed in or not. **That happens before `src/proxy.ts` is given the request** (a first attempt there passed its unit test, which could only build requests the `Request` class accepts, and failed against the real image: `'TRACE' HTTP method is unsupported`), so it is answered on the HTTP server itself: the guard wraps `http.Server.prototype.emit` and answers `405` with `Allow` for any method outside `GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS`, before any listener. It is a flag of the start command, not of `NODE_OPTIONS`, so that a server that sets its own `NODE_OPTIONS` keeps it. `docker/method-guard.test.ts` plays it in a child process with a real server; the `headers` attack suite sends a raw TRACE and PROPFIND to the real image.
- **Security headers** (`src/lib/security-headers.ts`, wired in `next.config.ts`): CSP (production
  only; `'unsafe-inline'` is needed by Next hydration and next-themes; no `upgrade-insecure-requests`
  so an instance without an HTTPS proxy still works; profile pictures from `cdn.intra.42.fr`),
  nosniff, X-Frame-Options, Referrer-Policy, Permissions-Policy, and HSTS only when the request came
  with `X-Forwarded-Proto: https`. A new external image/script host must be added to the CSP. **Nothing of ours may violate it**: Zod compiles its schemas with
  `new Function` and finds out by trying, which was a `script-src` violation on every page (found by the browser suite, which
  listens to `securitypolicyviolation` in the three engines), so every module that brings a schema to the browser imports
  `lib/zod-config.ts` (`jitless`) first; `zod-config.test.ts` lists them and fails if one asks to evaluate a string. **A header set in
  `next.config.ts` replaces the one a route sets for the same name** (the unit test of the route sees only the route, so it
  cannot tell): an address that needs a policy of its own, like the logo (`OWN_POLICY_PATH`), is left out of the rule of the
  pages. The attacks of the quality campaign (`qa/security/`) read the headers of the running image.
- **Error pages**: `[locale]/not-found.tsx` + `[locale]/[...rest]/page.tsx` (unknown URLs, a catch-all so
  the localized 404 renders instead of Next's English one), `[locale]/(app)/not-found.tsx` (inside the
  shell), `error.tsx` at both levels (`components/layout/error-view.tsx`: apology, retry, back to the
  dashboard, and only the error's `digest` — never its message), and `app/global-error.tsx` +
  `app/not-found.tsx`, which have no layout, locale or provider to rely on and so are the only places
  with bilingual hard-coded text. Server actions must **not throw for an expected situation** (already
  approved, already deleted, role gone): return a code the UI translates (`ActionResult`, see
  `lib/roles/errors.ts`) or, for the events module, redirect with `?notice=` (`lib/events/notice.ts`).
  `throw` stays for a crafted request (`Forbidden`, invalid status).
- **Database down**: Auth.js turns a failing session lookup into "no session", which looks like a
  logged-out visitor. `(app)/layout.tsx` and the login page therefore call `isDatabaseReachable()`
  (`src/lib/health.ts`) before redirecting to `/` and send to `/unavailable` instead (translated,
  reassuring, polls `/api/health` and brings the visitor back). The pool connect timeout is 3 s.

## Navigation: a link to the page you are on (`src/i18n/link.tsx`)

**Symptom met in production** (reported by a member): on the events page the month buttons, and on a computer the
calendar/list switch, did nothing. Nothing in the console, nothing in the logs, `next dev` fine. Reproduced against the
production image in a real browser (and then against a local `next build` + `next start`), with a request that leaves, a
`200`, and a page that does not move: not even the address.

**What happens.** Clicking a link whose pathname is the one you are on and whose query differs (`/events` →
`/events?view=list`) makes the production router reuse the entry it cached for that pathname (an _aliased_ prefetch entry:
it is only used outside development, and it only exists for a route that has a `loading.tsx`, which every `(app)` route has),
show the "loading" state, then fetch the page. The navigation resolves, the follow-up `server-patch` action is applied, and
the transition **never commits**: the old page stays and `history.pushState` is never called. The same click on a link to
another pathname (sidebar, a card to `/events/<id>`) works, which is why it went unnoticed; timing decides for some pages, the events page always fails. We did not isolate the line that
holds the commit. It is the family of Next.js 15 client-router bugs reported upstream (vercel/next.js #86151 "`loading.js`
sometimes causes soft-navigation to get stuck", #90008 on aliased entries; the React side is facebook/react #35821,
`useDeferredValue` stuck on a stale value), reported fixed in 16.x. **Checked again on Next.js 16.4.1: it is still
there** (an image built without the workaround fails `e2e/events.mjs` four runs out of four, on the list button), so the
rule below stays.

**Rule.** Every link goes through `Link` from `@/i18n/navigation`, never `next/link` or `next-intl/navigation` directly.
That `Link` is next-intl's, except that a link to the page you are already on is a plain `<a>` (the page loads again, which is
what the server-rendered, JavaScript-free calendar already is; the menu entry of the page you are reading does the same).
The address is built by next-intl's `getPathname`, so it is the one the real `Link` would write; a link that changes the
language (`locale` prop) stays the router's. **Do not call `router.push`/`replace` to the pathname you are on.** The only such call, the member removal, was
checked by hand; the CI test below does not cover it.

**Actions that stay on the page** (every button that changes something and leaves you on the same page) can leave the
old state on screen in the production build: the action is done, the audit entry written, the page not updated, nothing in
the console, and `next dev` never does it. It is the same family of router bug, but it is **not** random across the
platform: it was **measured**, in a real browser on the real image (`e2e/actions.mjs`, `MEASURE=1`, 15 plays of each
scenario, a reload telling "the page did not follow" from "the action did not work"):

| Action (page)                                                                                       | Stale in the production build          |
| --------------------------------------------------------------------------------------------------- | -------------------------------------- |
| confirm, back to draft, cancel, restore (event page, before `ActionTarget`)                         | about 1 click in 2                     |
| turn the BDE calendar link on / regenerate / turn off (`redirect()` to itself)                      | 14 plays in 15                         |
| approve, refuse, remove, change the role of a member                                                | 0 in 15 each                           |
| make a role the default, delete a role, create, edit a role                                         | 0 in 15 each                           |
| settings: identity, owners (add, remove), logo, modules (the menu follows)                          | 0 in 15 each                           |
| regenerate one's personal calendar link (`ActionTarget` since the CI saw it stale once in 45 plays) | 0 in 15 before; 1 in 45 in a later run |
| switch language                                                                                     | 0 in 15                                |

We could not isolate why the members, roles, settings and profile pages are spared (they have the same `loading.tsx`,
the same `revalidatePath`, the same `ConfirmDialog`), so **do not assume a new page is spared**.

**Rule.**

1. An action that stays on the page and **redirects to the page it is on** is never acceptable (it is the same click on
   a link to the page you are on, see above).
2. An action whose result the page must show (a row that disappears, a link that changes, the menu) **returns an
   `ActionTarget`** (`{ href }`, `lib/action-target.ts`, built with `getPathname`) and the browser **loads** it:
   `ConfirmDialog` does it when `onConfirm` answers one, `ActionButton` for what asks no question. This is what the
   events and the shared calendar do. The cost is a page load, which keeps the scroll position but not a toast or the
   local state of a form: say what happened in the page itself (a `?status=` notice, as the shared calendar does).
3. An action may keep the soft refresh (a server action that returns a result, then `revalidatePath`) **only if a
   scenario of `e2e/actions.mjs` plays it in a real browser and the table above says 0 stale**. Members, roles and settings
   are in that case today: converting them would only cost their toasts. If a scenario ever goes STALE,
   the action moves to rule 2; the CI fails it.
4. An action that leaves for **another pathname** (the edit form, deleting an event, sign-out) may `redirect()`.

**Nothing is left to memory.** `src/lib/server-actions-coverage.test.ts` lists the exported actions of every `'use server'`
file and fails until each one is named in a `// covers: <folder>.<action>` line of an `e2e/*.mjs` script or in its `EXEMPT`
list with the reason it needs none. A module's author therefore writes the scenario (a few lines in `e2e/actions.mjs`:
create what it needs with `sql`, click, `expectPage(...)`) before the CI is green. `e2e/actions.mjs` runs in CI on the real
image (3 plays of each scenario: a defect that was 1 in 2 is missed 1 time in 8 per scenario, and one that is 14 in 15 is
never missed); `MEASURE=1 ROUNDS=15 node e2e/actions.mjs` is how to measure a new page before choosing rule 2 or 3.

**Prefetch.** Next.js prefetches the links it sees, and each prefetch of a page with data is a rendering by the server. A link that
is repeated many times on a page (the events of the calendar: up to a hundred a month) is `prefetch={false}`: measured, the calendar
made 110 prefetch requests against 13 to 18 for the list and the dashboard.

**Tests.** `src/i18n/link.test.tsx` (the choice of the element, the address, no router option on the anchor). The proof that
the buttons work is `e2e/events.mjs`, run by CI against the real image: it clicks next/previous month and "today", a day of
the grid, the list and calendar buttons, another date of a series and the menu entry of the page itself, on a computer-sized and
a phone-sized screen, in French and in English, and waits for the **page to change** (a request leaving proves nothing). It
fails on the image without the fix (checked) and passes with it. A new button that changes only the query of the page it is
on belongs in that file.

## A hydration error on a slow connection (Next.js 16 and `e2e/hydration.mjs`)

**Symptom met in the CI**, one run out of three or four, in `e2e/events.mjs` and `e2e/series.mjs`: `Minified React error #418` (args `HTML`: the server's HTML does not match
what the client drew) followed by up to a dozen `TypeError: Cannot read properties of null (reading 'parentNode')`. Never on
a developer's computer. First read as "a click that left a page that was still hydrating" (the test's own doing), and
tolerated for a while by ignoring the errors that came before a navigation. **That reading was wrong**: the stress workflow
(`.github/workflows/e2e-stress.yml`) caught errors on pages that were never left, `111 ms after the document began`.

**What it is** (the upstream report that matches the symptoms, the versions and the fix we measured; we did not bisect React). A bug of the React that Next.js 15.5 vendors (`19.2.0-canary-0bdb9206-20250818`), in the client's
time-sliced hydration of a page whose RSC data is still streaming: when a lazy child suspends and its data arrives while
React yields, React replays the unit of work **without putting the hydration cursor back** (facebook/react issues 35210 and 37584, fixed by pull request 35494 in January 2026, released in react-dom 19.3.0; maintainers do not backport to 19.2). The client then
finds "different" HTML on an identical tree, throws the server's DOM away and draws the page again; the `$RC` scripts that
finish the streamed boundaries afterwards find their placeholders gone (`parentNode` of null, once per boundary). The page
still ends up complete, which is why nobody saw it: a visitor gets a flash and a late page, and the console gets a dozen
errors. A related open React bug (issue 37321) is hydration starting before the HTML parser has the whole shell.

**Why it comes and goes.** It needs the scripts in the browser's cache (so hydration starts early) and the HTML arriving in
several pieces (a 200 KB page with its data). A fast local connection never does it; the slower, busier runner of the CI
did in about one load in twenty; a throttled connection (1.5 Mbps, 20 ms) did it for **17 loads in 120** (events, an event, the
dashboard, the members) on Next.js 15.5.27. It is also hidden by anything that slows the page down (with the debugger attached, 120 runs of the
scripts were clean): do not conclude from "it passes on my machine" or "it passes with logging on".

**What we did.** Moved to **Next.js 16.4.1** (React `19.3.0-canary-278794d7-20261002`): **0 errors in 120 loads** of the same
pages under the same conditions, on the webpack image that we ship (and 0 in 100 on a Turbopack build). The move brought three changes, no more:
`middleware.ts` became `proxy.ts` (same code, Node.js runtime only), `eslint-config-next` 16 is a flat config of its own
(`eslint.config.mjs` no longer needs `FlatCompat`), and its React-hooks rules, now stricter, made four effects that set
state into something the React documentation prescribes (state that follows a prop while rendering, an external value
read with `useSyncExternalStore`, an event handler that owns a temporary address).

**The guard.** `e2e/hydration.mjs` (run by CI on the real image) loads the events pages, the dashboard and the members page
40 times each, the first load warming the cache and the others on a 1.5 Mbps, 20 ms connection, and fails on any page error.
It fails on Next.js 15.5.27 (about one load in seven) and passes on 16.4.1. A framework or React bump that brings the bug back
is found there. To hunt this kind of error, `HYDRATION_DEBUG=1` makes `e2e/watch-page.mjs` stop the page at the moment React
throws its internal #519 and write down the components being hydrated and the DOM it was given.

**Browser tests that fail now and then.** Never "retry until green", never "ignore the errors that come before a
navigation". `.github/workflows/e2e-stress.yml` (Actions → e2e stress → Run workflow; also run on a pull request that
touches it) plays each script 20 times (the actions script, whose round is ten minutes, 3 times), on three platforms at once, with the browser in a different time zone each round
(UTC, Auckland, Los Angeles, Kolkata: a page drawn differently by the server and the browser according to the time zone
would show), and keeps for each failure what `e2e/watch-page.mjs` collected: in which document the error was raised, by
which script, and the HTML the browser drew against the HTML the server sent. A script is trusted when it holds for all the
rounds. The races found this way in the scripts themselves: the settings script reloaded before the server had answered a
confirmed removal (the dialog closes at once), and `e2e/settings.mjs`/`events.mjs` take `LATENCY_MS`, `TIMEZONE` and
`CPU_THROTTLE` to reproduce a slow server, another time zone and a slow processor.

**`page.waitForNetworkIdle` is never used in a script (`e2e/network.mjs` does it).** Puppeteer counts a request until the
browser reports it ended, and the browser never reports one that a navigation cut short before its answer: the prefetches
that Next.js makes of the links it sees, a request of the page being left. Each stays counted for as long as the page lives
(measured on its own: four requests cut by a navigation are counted four times for good, then eight, then twelve), so once a
single prefetch was still waiting for the server when a script moved on, **every later wait of that page timed out**. That
was the "intra" scenarios of `e2e/actions.mjs` failing three rounds out of three in about one CI run in five (and every time in
the stress workflow, where a script navigates hundreds of times), always on the wait after saving the settings, while the
scenario passed alone and on a developer's computer (a faster server cuts fewer prefetches). It was never the product, and it
hid in `events.mjs`, whose waits ignored their timeout and so lasted their whole 15 seconds. `watchNetwork(page)` counts the
requests of the document on screen from the browser's own events, a new document forgets those of the one it replaces, and a
wait that times out says what the page still had on its way (`network.describe()`; the query is left out, it may hold a token).
**`waitUntil: 'networkidle0'` has the same kind of hole**, on the browser's side: with the processor slowed down twenty times, Chrome raised
no `networkIdle` for three loads in ten, with nothing left on its way. `e2e/actions.mjs` waits
for `load`, then for `network.rests()` (`loaded`). `network.test.ts` plays the browser's events, mutation-checked (`qa/mutations/e2e-network.json`). Found with the stress
workflow and the evidence it keeps: the log of the platform when a script fails, and the notes of each failed scenario.

The Playwright journeys have their own stress workflow, **`.github/workflows/browsers-stress.yml`** (Actions → browsers stress → Run
workflow: `engine`, `rounds`, `files` or `all`; also run on a pull request that touches it): three shards, each a platform of its
own made from the image, each playing the files `rounds` times, so a defect that comes one time in twenty is seen three times in
sixty. It keeps, for each failed round, the whole log, the trace and the screenshot. Two lessons from its first runs, both about
the watcher and the cleanups of the journeys, not the product: (1) an engine can raise the word for an aborted fetch without a
`requestfailed` (the departure rule above); (2) a `finally` that asks the page what it shows with `isVisible()` / `isEnabled()` /
`count()` is a race, because those answer at once and do not wait: a cleanup first waits for the page to be drawn and at rest, then
asks, and a journey that depends on the platform starting clean says so (the logo journey first expects the default logo), so that
a leftover is named instead of failing somewhere else.

## Quality campaign (`qa/`, `.github/workflows/qa.yml`)

The platform is checked well beyond its unit tests before real BDEs rely on it. The campaign is a set of suites that all
start from the same three things, so that what one finds the others can replay.

- **Three levels of CI.** (1) Every pull request: `ci.yml`, fast and deterministic, what makes a change safe to merge.
  (2) `qa.yml`, every night and on demand (Actions → qa → Run workflow), and on a pull request that carries the label
  `full-qa`: the heavy suites, on the real image, a real PostgreSQL and the QA dataset. (3) A release: the last run of
  `qa.yml` on the commit to tag must be green. A suite goes in the level its duration allows: the budget of a pull request
  is a few minutes more, the rest is nightly. Never "retry until green" (see "Browser tests that fail now and then").
  **A red night is told, not found**: the `alert` job of `qa.yml` opens an issue labelled `qa-nightly` (assigned to the maintainer, so GitHub notifies)
  or comments on the one that is open, and closes it on the first green night. It was added after the night was red for a day (2026-11-04) with nobody
  knowing. That night's cause is a lesson for every suite: **a platform that posts on Discord or Slack asks everybody for their id, and a persona
  without one is shown the step and not the page** ("The ids asked of everybody"). A suite that configures a webhook gives the accounts it uses their ids
  first (`qa/browsers/owner-ids.ts`, the update suite after the update, the webhook suite of the resilience job), except the one that plays the step.
- **The personas** (`qa/personas.ts`): the ten profiles every suite plays — visitor, account waiting for approval,
  member, member who proposes, member who validates, member with a custom role, **member of the school's staff (the right to publish on the intra and nothing else)**,
  member with the Admin role, owner, and a removed member whose cookie is still valid. "Module disabled" and "publication on the intra turned on" are not somebody but ways of
  running the platform (`PLATFORM_VARIANTS`: `events-enabled`, `events-disabled`, and `events-intra`, which `platform.sh --variant events-intra` makes with `intraPublication: true`, and `events-form`, the same with a staff that has a form of its own; the access
  matrix runs on all four, the other suites on the first). `cookieHeaderFor` forges the session cookie of a persona with the platform's own secret, exactly
  as Auth.js writes it (the same technique as the `e2e/` scripts: nobody signs in through 42 in a test). A new suite uses
  these, it does not invent accounts.
- **The dataset** (`qa/dataset.ts`): about 300 members, 600 events over two school years — single events, series of
  every frequency, series cut in two, drafts, proposals, refusals, dates that were cancelled, edited, moved or reminded
  — and the audit trail of all of it, as SQL. **Deterministic** (a seeded generator: the same options give the same SQL, a
  failure can be replayed; no row is ever dated after the dataset's `now` (only the starts, ends and series keys that are meant to be in the future; `qa/dataset.test.ts` reads every timestamp column of a real database and fails on a late one), because a platform made with `--now` writes at its own clock and a list that keeps the latest changes would otherwise not show what a test just did) and built with the real series engine (`repeat.ts`), so it is what the application would have
  written. It also holds a BDE that customised its notifications (`TEMPLATES`, `MENTIONS`: a template for all channels with a button, a channel with
  a mention and a free text, an e-mail, a Slack message, a history with a reset and a restore, written by accounts of the dataset). `npx tsx qa/cli.ts load --database <url>` writes it, `sql` prints it. Only the persona `qa-owner` is an OWNER
  (the others would be demoted at the next start, `reconcileOwnerAccounts`).
- **The invariants** (`qa/invariants.sql`, `qa/invariants-templates.sql` for the notification templates and `qa/invariants-intra.sql` for the intra's fields, each run only on a database that has them: the update suite looks at an older one, before the update and after the way back, `qa/invariants.ts`): what must be true of the database after any scenario —
  one default role, a member has a role and nobody else does, a rule is a rule, a series and its end come together, the
  school year is the one of the start, a refusal is a draft with its three fields, a cut series' first row exists, every
  date a cancellation, a date of its own or a reminder refers to is a date of its series (checked with the engine), no
  webhook address or key in the audit trail… An empty result is a healthy database. `npx tsx qa/cli.ts check` runs them. They
  are tested against corruption (`qa/dataset.test.ts`: each is broken on purpose and must be seen), and a suite that
  changes data (resilience, updates, long time) ends by running them. **When an invariant fails, the invariant is
  not the first suspect: a violation is a bug, or a wrong reading of the contract, and the second needs a note here**
  (example: `proposedAt` is never cleared, so "only a proposal has one" was wrong, "a proposal has one" is the rule).
- **The platform** (`qa/platform.sh`): `up` starts the production image against a PostgreSQL 17 container and installs
  a BDE by importing the settings from a configuration file (no browser needed), then loads the dataset; `down` removes
  everything; `env` prints `QA_BASE_URL`, `QA_AUTH_SECRET`, `QA_DATABASE_URL` for the suites. It takes about 10 seconds with the
  image built. The 42 API and the release API are pointed at an address that answers nothing: the platform must work
  without them. `--variant events-disabled` runs it without the module. **`--now <ISO date>` sets the clock of the application**
  (`qa/fake-clock.cjs`, loaded with `NODE_OPTIONS=--require`; tested by `fake-clock.test.ts`): from that moment the clock runs at the
  normal speed, so the dates to come, the day marked as today and the reminders are those of the dataset (built around
  2026-10-16T12:00:00Z) whenever the platform is made. Only `Date` is changed (a Proxy: `new Date()`, `Date.now()`, `Date()`; a date
  built from arguments is untouched and the objects stay real dates); the database keeps its own `now()`. QA tooling only: nothing of
  the application reads `BDE_QA_NOW`. The suites that need a stable "today" (visual references) use it, and so will the long-time
  suite. POSIX `sh`, like the scripts of `scripts/`.
- **The smoke test** (`qa/smoke.ts`): is the platform up, does it tell the personas apart, do the invariants hold. It is the
  first step of every run of `qa.yml`.
- **Run it by hand**: `docker build -t bde-network .`, then `sh qa/platform.sh up`, `eval "$(sh qa/platform.sh env)"`,
  `npx tsx qa/smoke.ts`, `sh qa/platform.sh down`. Docker is the only requirement besides Node. A suite that needs a
  database without the image uses `qa/test-database.ts` (a migrated database, thrown away), like the tests of the
  data migrations, and runs only when `MIGRATION_TEST_DATABASE_URL` is set (the `migrations` job of CI sets it).
- **The access matrix** (`qa/access/`; `matrix.ts`, `actions.ts`, `discover.ts`, `run.ts`, `actions-run.ts`,
  `coverage.test.ts`). Who may open what, written down on its own (`model.ts` does not import `lib/permissions`: it is the
  expectation, so when it disagrees with the code one of the two is wrong and finding which is the point), and played
  against the real image: **every page and API route** (`PAGES`, `API`: several probes for the routes that take an
  id, a token or a state: a published event, a draft, the proposal of somebody else, one's own, one that does not exist…)
  and **every server action** (`CASES`), as each of the ten personas, with the events module off, on, and on with the publication on the intra. Rules of the
  matrix: (1) **"denied" is any answer that shows no content** (not found, or sent elsewhere), where the platform's
  rule is precise (a visitor goes to the login page, a pending account to the waiting page) the expectation says so;
  (2) **a refusal never carries somebody's data** (the addresses of the members, a feed link: looked for in the body);
  (3) **reading changes nothing** (a fingerprint of every table before and after the whole run; the reminder loop's claims, `EventReminder`, are left out: the platform writes them by itself when a date becomes due, and the first nightly run found it out); (4) a page that Next.js
  has already started to stream answers 200 and says the rest inside it (the not-found page marks itself `noindex` and
  `NEXT_HTTP_ERROR_FALLBACK`, a redirect is a `__next-page-redirect` meta refresh): the runner reads that, not the status.
  **Server actions** are called over HTTP the way a browser does (the id of the action in `Next-Action`, the arguments
  encoded by Next's own `encodeReply`), the ids and the list of what exists coming from the image's
  `server-reference-manifest.json` (73 entry points: 51 exported actions and 22 written inside components). Each case has
  the persona who is allowed, the arguments (a crafted request sends anything: valid ones, so that a missing gate would
  change something), and, for what is allowed, **the tables that must change** (the audit log among them): (a) every
  persona that must be refused changes nothing in the database (and, where the gate is the first thing the action does,
  `strictThrow`, it throws); (b) the least privileged persona that is allowed, and the owner, get through and change
  exactly what the case says (a gate that refuses everybody, or arguments that are wrong, would otherwise pass as
  "secure"). The database goes back to the dataset between cases (`qa/reset.ts`). An action written inside a component is
  an entry point of its own: `coverage.test.ts` fails unless each is declared (`INLINE_ACTIONS`) and only hands over to an
  exported action (never a query of its own). **A new page, route or action fails the CI of the pull request that adds it
  until it is in the matrix** (`coverage.test.ts` runs with the unit tests; the HTTP run is the `qa` workflow's, ~1 minute
  per variant). `npx tsx qa/access/run.ts --variant events-enabled` plays it on a platform made by `qa/platform.sh`.
- **Static security** (`.github/workflows/security.yml`, `codeql.yml`, the image scan of `ci.yml` and `qa.yml`; `qa-rules/`,
  `.gitleaks.toml`, `.trivyignore`, `scripts/sarif-gate.mjs`). Every pull request is read by: (1) **Semgrep with the rules of
  the project** (`qa-rules/`: a managed setting read from `process.env`, `eval`, a process started by the application (but for `src/lib/backups/exec.ts`, the one door: no shell, fixed arguments),
  `Math.random()`, raw SQL built from a string, a link that does not go through the i18n `Link`, a cookie that is not
  `httpOnly`, a secret in a log, `dangerouslySetInnerHTML`, a `target="_blank"` without `rel`): the rules of this document
  that a reviewer would otherwise have to remember, each with a case it must find and a case it must leave alone
  (`semgrep --test qa-rules`; the cases are not formatted by Prettier, a comment applies to the line under it); (2) **gitleaks
  over the whole history** (the generic "looks like a key" rule is relaxed in test files, which write fake secrets, and
  only there, and the one fake Discord user id the tests share is allowed for the Discord rule: `qa-rules/gitleaks-selftest.sh` checks that a token of a known service is still found in a test file); (3) **Trivy**
  on the lockfile (production dependencies), on files (secrets) and on the Dockerfile; (4) the **dependency review** of
  what the pull request adds (a known vulnerability, a license outside the list of what the production dependencies have
  today); and (5) **CodeQL** on the code and on the workflows (`security-extended`), whose HIGH and CRITICAL alerts (and
  anything of level `error`) fail the job through `scripts/sarif-gate.mjs` instead of waiting in the Security tab; a false
  positive is dismissed there, by a person, with the reason. The **production image** is scanned for known vulnerabilities
  in the `docker image` job (a HIGH or CRITICAL one that has a fix fails) and every night in `qa.yml`. Every scanner runs from a
  pinned Docker image, so a new version never changes a result by itself (Dependabot proposes it). What is accepted is in
  `.trivyignore`, with the same reasons as `scripts/audit-allowlist.json`. **The workflows themselves are held** by
  `scripts/workflows.test.ts`: each declares its token's permissions, and every action that is not GitHub's is used by its full commit
  with the tag in a comment (a tag moves, a commit does not; Dependabot updates the commits). CodeQL had both as alerts.
- **Attacks** (`qa/security/`, the `Attacks` step and the `zap` job of `qa.yml`; `npx tsx qa/security/run.ts [--only suite,…]`
  on a platform made by `qa/platform.sh`). What somebody who is not a member, or is and wants more, can try against the real
  image; each suite says, check by check, what it saw (`Report`: one line per failure, and a table by suite in the job
  summary). `headers`: every kind of answer against what a hardened interface sends (the policy is **written down in the
  suite**, not read from `security-headers.ts`: when the two disagree, one is wrong), what a cache may keep, no trace of
  the code in an error, HSTS only behind HTTPS, no CORS, the cookies of the sign-in. `sessions`: a cookie nobody issued
  (wrong secret, expired, cut, another salt, a login that does not exist, two with the same name, 8 kB of garbage) is a
  visitor and nothing more, with exactly the answer of the visitor with no cookie, on a page and on an API route. `csrf`: an
  action called from another site, from a sandbox (`null`), or through a plain form of another site, changes nothing,
  and the same call from the platform's own origin works (so that a refusal means something). `feeds`: 300 random links
  give one and the same bare 404; near misses and injections in the link too; a new link revokes the old one at once;
  neither kind of link opens the other's door; a draft never leaves through a feed that must not hold one; text typed
  into an event cannot add a line, a property or an event to the calendar file (every line must be a property the platform
  writes). `uploads`: what the logo accepts and refuses on its bytes (a script as SVG, a page named `.png`, a bomb that
  claims 100000 × 100000 pixels, a file just over 2 MB, a body of 4 MB), who may change it, and what the public route sends
  back for a polyglot (the type of the image, `nosniff`, a policy that forbids everything, no path built from the
  request). `injection`: one corpus of hostile text, stored in every field a page shows (events, roles, names, the audit
  log), put in the address of every page that reads one, and, for the database, in every address; the answers are read
  **as a browser would build them** (jsdom): no handler, no `javascript:` address, no frame or form that the text made,
  no tag as it was typed; nothing changes in the database; a forged `Host` or `X-Forwarded-Host` moves no link and no
  redirect; `callbackUrl` and addresses like `//evil.example` never leave the platform. `sql` (`qa/security/sql.ts`, `sql-targets.ts`, `sql-args.ts`, `sql-proven.ts`): the pairs ZAP's active scan sends (a condition that is true and one that is false, each way a value can be closed) and hostile statements (`DROP TABLE`, `UPDATE`, `UNION`), in **every string, number and boolean of the arguments of every server action**, called against the real image as the owner. **The list of actions is not written here**: the arguments to start from are the cases of the access matrix (`qa/access/actions.ts`), which the CI already forces to hold a case for each action of the image, and for the actions whose case only tests the gate (the settings and the installer pass `{}`) `TEXT_ARGUMENTS` holds the shape a page sends. `sql-coverage.test.ts` reads the source (`discoverActionParameters`, the parameters of each exported action, like `server-actions-coverage.test.ts` reads the actions) and fails for an action that has a parameter and is attacked through none (or says in `NO_TEXT`, with its reason, why it takes nothing a request could change): **a new action is attacked as soon as it has a case, and has no case only by failing a test**. The fields a form does not hold are found in the source too (`fieldsRead`), those read through a helper (`text('title')`) included. For each string, the pairs must give **the same outcome whether the condition is true or false** (the status of the answer and the tables written: all the scan's rule 40018 looks at; a pair that differs is played again from a database put back to the dataset, because what the first call wrote may be the reason), and the statements must change **no table that the action does not change** (the tables of its cases, and the audit log); a text typed in the event form is also checked to be stored byte for byte. The suite writes to a throwaway platform: a name saved in the settings stays, like what the scan does. `limits`: a request that names 3,750 languages (`Accept-Language` is cut to 500 characters by the proxy, `i18n/accept-language.ts`: next-intl compares each with ours, 359 ms a request before 4.17.5 and 147 with it, on the one thread of the server; mutations `qa/mutations/accept-language.json`), 300 requests at a time of
  each wrong kind, bodies of 1 and 20 MB, headers far too large: no server error, and the platform answers a member
  afterwards; **there is no rate limit** outside the installer (the reverse proxy of the BDE is the place, see
  `docs/en/deployment.md`) and the suite writes down what it accepted. `templates`: the notification templates attacked three ways
  (`qa/security/templates.ts`) — a template and a directory of mentions full of the hostile corpus **stored** in the database, the page that edits them opened as the owner on two tabs;
  the same text **drawn** by the preview of every channel (what comes back is text, and the e-mail built like a browser would build it has no handler, no `javascript:` address, nothing that
  loads from elsewhere); and the action that writes a template **forged** from another site or a sandbox (refused, nothing written, with the control that it works from its own origin), or
  called by somebody who may not write one. `intra` (`qa/security/intra.ts`, played on the variant `events-intra`; on another it checks that the pages do not exist): hostile text stored in
  the title, description, place, keywords, the copy the intra holds and the reason of a refusal, opened on the staff's list and page and on the event's, all read as a browser
  would build them; **Markdown** that tries to become something else (a `javascript:` or `data:` link in any case or split by a control character, a picture from elsewhere, a tag, nesting and
  repetition meant to be slow) and must stay text or a link opened apart; **identifiers** that ping (`@everyone`, `<@id>`, a role, a channel, a line break, digits of another script) and
  **links** that are not an https address of the intra, which the database itself must refuse; and **forged answers** (a link that runs, one that looks like the intra, a version that is not
  a hash, a refusal with no reason or a hundred thousand characters, a page to come back to that is an address, an answer by somebody who does not hold the right) that change nothing,
  with the control that the same answer works with what the page sends. `staff-template` (`qa/security/staff-template.ts`): a form whose every question, help and choice is hostile, read on the pages that show it; what is not a form, or comes from anybody but an owner; and addresses that are neither Google's nor Airtable's, which the server never asks. `creation` (`qa/security/creation.ts`): the form of a new event and what an account keeps for itself: somebody who proposes never
  publishes, whatever the step or the copy the request claims; the fields of the intra left "for later" are for a new draft alone, and nothing is
  published without them; an author or an identifier added to the request is not read; an event one may not read gives nothing of it to a copy, on the page or in the
  history; a choice of display and the export of one's data are the caller's own, whatever the request adds. `logs`, last: none of the secrets met during the
  run (the signing secret, the 42 secret, the database password, every calendar link and cookie) is in the logs, and no
  error is there that an attack should not have caused (the framework's own refusals are listed in `REFUSALS`). The
  detectors have unit tests (`detectors.test.ts`: what each must catch and what it must leave alone): a check that cannot
  fail proves nothing. **ZAP** (`zap.sh`, `zap-gate.mjs`, a pinned `ghcr.io/zaproxy/zaproxy`): every night the baseline then
  the active scan (**bounded to 25 minutes**, `QA_ZAP_ACTIVE_MINUTES`, by a plan of ZAP's automation framework, `zap-active.yaml`: the active scan of `zap-full-scan.py` has no end, and a limit given to it was not applied, so it ran past the hour of the job on the 489 addresses the spider finds, which the first runs that really started it found out; the report is the same `traditional-json`, read by the same gate), on a pull request with the label the baseline only, signed in as the owner by a cookie the harness forges;
  an alert of medium level or above fails unless it is in `zap-accepted.json` **with its reason** (the unsafe-inline policy,
  documented above, and the forms of server actions, which the `csrf` suite plays), and an accepted entry that no longer
  shows up is reported. **An entry can be accepted only where it is proven** (`"proven": "sql"`, the SQL injection rule 40018): `sql-proven.ts` writes, from the cases of the matrix and the image's own manifest (the pages that hold each action), the pages and the fields the `sql` suite attacked, and the gate (`--proven`) accepts the rule on a page that holds an attacked action and on a field one of them was attacked through (or an internal field of a server action, `$ACTION_REF_1`), **and nowhere else: an alert on anything the suite did not attack fails the job**, whatever its path, and an entry with no such file accepts nothing. **An alert on the address of a page is accepted for the parameters its entry lists** (`"proven": "query"`, `params`; the time-based rule 40024 on `/en/events`, `view` and `category`, and on `/fr/events`, `view`): the `sql-query`
  suite attacks those parameters on that page (its list is held equal to the entries by a test: sizes from 1 byte to 1 GB and `pg_sleep` one request at a time, medians compared; a true and a false condition give the same page; the statements PostgreSQL logs hold nothing of what
  was sent, while an identifier known to reach it is there), so an entry nobody attacks cannot exist, and the same rule on any other page or parameter fails the job. That rule measures each size once while the scan loads the server: it comes and goes, so a night without it proves nothing. The first run of these suites found five defects, each fixed in its own pull request (a malformed
  address, the export's cache header, the logo's policy replaced by the pages', an unreadable `callbackUrl`, a log that
  shouted): see the CHANGELOG. **The attacks are mutation-checked on the image** (`qa/mutations/attacks.json`,
  `qa/mutate-image.mjs`: a guard is broken in a throwaway worktree, an image is built, the attacks must fail): one image build per
  mutation, so it runs in the `mutations` job of `qa.yml` (label `qa-mutations` on a pull request, or by hand; three machines, `MUTATION_PART`: ten minutes each, the list went over three hours on one), not on a computer. Like
  the other heavy tools (ZAP's active scan included), it is a CI job. A guard that two layers hold (the logo's `nosniff` is written by
  its route **and** by the headers of every address) cannot be broken from one layer: that mutation survives, and is replaced by
  one on the layer whose loss the image shows, the other being held by the unit tests of the route.
- **Browsers** (`qa/browsers/`, the `browsers` job of `qa.yml`: one job per engine; `npx playwright test -c qa/browsers
--project=chromium|firefox|webkit` on a platform made by `qa/platform.sh`). The journeys of the platform in Chromium, Firefox
  and WebKit (Safari's engine), written with Playwright (the older `e2e/` scripts stay on Puppeteer: Playwright is for the new
  suites only). Accounts are the personas, signed in with the forged cookie (`fixtures.ts`: `as('member')` gives a page of a fresh
  browser context); locators are by role and accessible name, so a page that loses an accessible name fails the suite. `public`
  (visitor, pending account, removed member), `member` (calendar buttons, list, filter, calendar file download, theme, phone
  menu, what a member is never shown), `circuit` (a proposer proposes a weekly event, a validator validates it, a member reads
  it; a refusal with a comment; the confirmation dialog's focus, trap and Escape), `calendar` (French, the + of a day, the
  keyboard), `owner` (every page of the board; the logo's file input, preview, upload and reset; a file that is not an image),
  `notifications` (the table of the settings page: no box before a channel is set up, the shortcut of a column, two channels saved and found again, a refused address, and on a phone a list that does not scroll sideways with boxes of 44 px, which each journey leaves without a channel), `rows` (the rows that carry actions are measured in the engine: a request to approve is one line on a computer, the menu as wide as its roles, and stacks on a phone with 44 px targets and nothing that scrolls sideways), `self-hosted` (nothing a page loads comes from outside the platform, and the font drawn is Manrope served by it), `intra-fields` and `intra-circuit` (the publication on the intra: the form that asks for the fields once an owner turns it on, then a validator confirms, the staff finds the request, sees the fields in the order of the intra's form, refuses with a reason, the author reads it and sends the request again, the staff publishes with a link, the author changes the event, the staff reads what changed and confirms; the staff is shown nothing else of the platform; a phone does not scroll sideways), and `watcher` (the watcher itself, see below). **No retry, ever**: a journey that fails now and then is a defect to find (see
  "Browser tests that fail now and then"); `workers: 1`, because the journeys change the one database, and each makes events of
  its own, named after its engine.
  - **Every journey ends by asking what its pages raised** (`fixtures.ts`, a fixture every test uses): an exception, an error
    written to the console, a **violation of the content policy** (the `securitypolicyviolation` event, the same in the three
    engines: Firefox also writes it to the console, Chromium does not), a request that failed otherwise than by being cancelled,
    a 5xx. `watcher.spec.ts` makes a page do each on purpose and checks it is seen: a watcher that sees nothing would let every
    journey pass. Found this way in its first runs: **every page violated the platform's own policy** (Zod's probe for `eval`:
    see "Security headers"), fixed in its own pull request.
  - **What is let through, and why it is narrow.** (1) `Failed to load resource` (Chromium's word for any failed request, which
    the network events say better). (2) How the engines word a fetch that a navigation cancelled (Next.js prefetches the pages
    a link leads to, and the click that comes next cancels the ones still on their way): an error worded like that is let
    through only if a request was really cancelled within 5 s of it, judged at the end of the journey because an engine can
    report the error before the request; and WebKit's rejection of an interrupted `_rsc` prefetch (`…_rsc=… due to access control
checks`), only that exact message, a known behaviour of Next.js's client in Safari that the router should catch. (3)
    Playwright's own tracer reads the images of the page again with `fetch`, which `connect-src 'self'` refuses for the `blob:`
    preview of a file just chosen: let through for that one directive and that one address (no violation without a trace:
    checked). Anything else is a failure. **Never widen these to "the errors that come before a navigation"** (see the
    hydration section). (4) The same cancellation words when the page **left its document** (a main-frame navigation committed,
    or the page closed) within 2 s after the error, or 200 ms before it (`LEAVING_MS` in `fixtures.ts`). WebKit does not always say
    which request a navigation cut short: in CI (Linux), one journey in about twenty that clicks right after something the page
    started, the page raised `TypeError: Load failed` / `Fetch API cannot load … due to access control checks` with no
    `requestfailed` and no request the page could have been waiting for (the watcher's trail, written under any suspect it cannot
    excuse, showed it: the requests all `finished`, then a navigation). Nothing in flight and no departure is still a failure
    (`watcher.spec.ts` tests both, and a mutation of the rule fails it). It was the product's console noise, never a visitor's:
    nobody can confirm a dialog in the 350 ms of the editor's debounced preview. (5) The sentence Chromium writes when a **sandboxed frame** refuses the init script of the watcher
    (`Blocked script execution in 'about:srcdoc' because the document's frame is sandboxed`): the preview of an e-mail is a frame with `sandbox=""`, Playwright puts that script in every
    frame, and the browser refusing it there is the sandbox doing its work. Only that frame and that sentence; `watcher.spec.ts` checks an error of the page next to such a frame is still seen.
    It stayed hidden until a probe (`?scope=email`) opened an e-mail tab for the first time.
  - **Traps met writing it.** Role queries skip what is `aria-hidden`, and a dialog hides the page behind it: after "Approve" the
    row vanishes from the tree while the dialog is open, so "the row is gone" is true at once; wait for the real page drawn again
    (rule 2 of "Navigation": the action loads the page, and the loading skeleton has no row either). Code run inside
    `page.evaluate` is exempt from the content policy (the debugging protocol lets evaluation through), so a violation meant to
    test the watcher is asked from a `setTimeout`. The focus of an open dialog passes through guards at its edges: it is polled,
    not read once. A phone starts on the list, not the calendar (no choice made: "the layout adapts to the screen").
  - **Browsers are installed where they run** (`npx playwright install --with-deps <engine>` in the job); the artefacts
    (`test-results/`, `playwright-report/`) are ignored by git, Prettier, ESLint, markdownlint and Docker. The suite compares no
    screenshot (phase 6).
  - **Accessibility** (phase 5: `a11y.spec.ts` and `keyboard.spec.ts`). **axe** (`@axe-core/playwright`, pinned) checks every page
    of the platform against WCAG 2.2 level AA, in **Chromium only** (what it reports is the page's, not the engine's; the
    project is the only one that runs the file, `testIgnore` in `playwright.config.ts`). The pages are **those of the access matrix**
    (`PAGES` in `qa/access/matrix.ts`): a page added to the matrix is checked with nothing to write. Each page is opened as two
    personas (the first who sees it and the one with the most rights, from the matrix's own expectations) in two combinations
    (English, light, computer; French, dark, phone), with the loading skeleton waited out, `<html lang>` and the theme asserted
    (a check on the wrong theme proves nothing) and a title of its own (WCAG 2.4.2). A violation fails with its elements, there
    is **no list of accepted ones**; an exception would be written in the file with its reason, next to the page. The first test
    gives the page what axe is for (a control with no name, pale text, an image with no alternative) and checks it is seen.
    **The keyboard** (all three engines, because they differ most there): the skip link (reached by Tab, or put under the focus
    in WebKit, whose default is not to stop on links), the menus (Enter, arrows, Escape, the focus given back), the phone's
    drawer, a form's first error (focus on the field, message linked), and **every control Tab reaches on six pages shows its
    focus** (outline or ring), plus the menu of the signed-in person. Two limits of the measure, both written in the probe: the
    focus inside a date and time field is drawn by the engine (the field is the active element but not the `:focus-visible` one),
    and WebKit does not stop on links with Tab.
  - **What the first runs found** (each its own pull request, the numbers are in the CHANGELOG): the facts of an event were an
    invalid description list; the button "Make default" was not named with its visible words (and a test now checks every
    control named by `x` / `xLabel`); tables that scroll sideways could not be scrolled by keyboard (`ScrollableTable`); the
    destructive red had 3.8–4:1 on its own tint (a test, `design-tokens.test.ts`, plays the contrast table of the design document
    on the real tokens); the chips of the calendar were 20 px high and a draft was faded below readable contrast; a `<select>` showed
    no focus in Safari (it ignores `box-shadow` there); and **the menu of the signed-in person crashed on opening, in every browser
    and every released version** (a Base UI menu label outside a group, which Base UI refuses only when the menu opens: no test
    opened the menu, nor did any script; `user-menu.test.tsx` and the journey "opens the menu of their name… and signs out" do).
    **A component that only does something when it is opened, hovered or focused is tested opened, hovered or focused.**
- **Visual regression** (`qa/browsers/visual.spec.ts`, the `visual` project of the Playwright config, the `visual` job of `qa.yml`, the
  workflow `qa-visual-references.yml`). 20 pages × a computer and a phone × the light and the dark theme, plus 4 pages in French
  (84 pictures), compared with `toHaveScreenshot` in **Chromium only** (`maxDiffPixelRatio` 0.2 %, animations off, the page
  waited out by `rest.ts`, which axe uses too), on a platform made with `--now 2026-10-16T12:00:00Z`: the page is the same today
  and in a month (checked: a second pass, then a platform made again from nothing, are 80/80 identical). A page of 300 rows is a
  picture of what the screen shows, not of the whole page. A change of look nobody meant is a picture that differs, with the
  reference, the page and the difference kept as an artifact; **a change that was meant is accepted by making the references
  again, which is a commit of pictures that a person reads.**
  - **The references live on the branch `qa/visual-baselines`**, which holds the pictures and a README and nothing else, so that
    pictures never weigh on main or its history. **They are made where they are compared**: `qa visual references` (run by hand, or
    by the label `visual-references` on a pull request of the project, before it is merged so that its own `visual` job passes)
    builds the image, starts the platform, takes the pictures with `--update-snapshots` and commits them with the identity of
    whoever started it. **Two jobs, because the first runs the code of a pull request**: it reads only and keeps no credential
    (`persist-credentials: false`), and hands the pictures over as an artifact; the second, the only one that can write, runs nothing
    of the project, downloads them and commits (`scripts/workflows.test.ts` holds both). The same page is not drawn pixel for pixel the same by two systems (fonts, anti-aliasing): references made
    on a developer's computer would differ everywhere. The `visual` job fails, with the command to run, when the branch does not
    exist yet; it never passes by comparing with nothing.
  - **Locally**, `QA_VISUAL_DIR` is a folder of your own (default `qa/browsers/.visual-local`, ignored by git): make your own
    references there on your system to see a change of look before the pull request (`--update-snapshots`), then compare.
    They are not the ones of the branch and never will be.
  - **What a failure is**: a token, a class, or a library that draws a control another way, a page that gained or lost a block, a
    string that wraps differently. The question is "did we mean this look?": if yes, make the references again and read the
    pictures that changed in the commit; if no, it is a defect. A picture that differs by itself, run after run, is never
    "retried until it passes": it is a page that depends on something (a date, a random value, an animation) that must be
    fixed or masked in the test, with the reason written.
- **Performance and load** (`qa/perf/`, the `performance` job of `qa.yml`, `performance.spec.ts` of `qa/browsers`). Two tools that are not
  dependencies of the project (they bring hundreds of packages it never ships, so no lockfile, no audit noise), each pinned where it
  is run: **Lighthouse** (`lighthouse@13.5.0` through `npx`, driving the Chrome of Playwright) and **k6** (the image
  `grafana/k6:2.3.0`, on the network of the platform).
  - **Lighthouse** (`lighthouse.ts`, `lighthouse-report.ts`, `budgets.json`). Seven pages (login, dashboard, calendar, an event,
    the event form, the members, the settings), on a phone (Lighthouse's own slow network and processor: what the budgets are
    about) and, for four of them, on a computer; signed-in pages carry the cookie of a persona, written to a file of its own (a
    shell would take a command line apart). Each is held to a **budget**: the four scores (performance, accessibility, best
    practices, SEO), the largest contentful paint, the blocking time, the layout shift, the weight (transferred, scripts) and the
    number of requests. **Each page is run three times and the median run is judged** (`medianRun`: the run with the median performance
    score, whole; on a shared runner the blocking time of one page went from 468 to 712 ms between two runs of the same code, and the
    median of three is what Lighthouse's own continuous-integration tool takes). A budget is a written number: `budgets.json` has defaults (phone), those of the computer, and what a page
    says of its own (`members`, `members:desktop`). The report has no verdict of its own: the budgets are the verdict, and raising
    one is a pull request that says why. The pure parts (what is read of a report, the budgets, the verdict) are
    `lighthouse-report.ts`, unit-tested.
  - **k6** (`load.ts`, `report.ts`, `k6/browse.js`). 20 virtual people for 40 seconds (ramped), a mix weighted like a day of a BDE:
    the calendar and the dashboard most, the event, the list, the heavy pages (300 members, the audit log, the settings) less,
    the login page and the calendar feed that calendar applications fetch by themselves. **Who asks is the personas**, with their forged
    cookies (and the feed link of the member of the dataset). Thresholds are written in the script: almost no request fails
    (0.5 %), what answers is the page that was asked for (a check on the content, because an error page can answer 200), and each
    page has its own limit for 95 % of its answers (`p95`), which `load.ts` prints with the numbers. **The memory of the application
    is measured after the load** (`docker stats` before and after, a limit of 1.5 GiB for runaway growth): Node's heap grows to what the
    machine lets it and is cleaned when it likes, so the figure moves with the timing: 520 to 700 MiB over five successive
    runs of 2 500 requests locally (no drift), 662 and then 976 MiB in two runs of the CI. It is a limit for a leak that eats the
    server, not a measure of the application's size.
  - **What neither sees** is what a browser does of its own accord: `performance.spec.ts` counts, in Chromium, the prefetches
    Next.js makes (a header marks them). That is how the calendar's 110 prefetch requests (a rendering of an event page by the
    server for each, for a month of 100 events) were seen: Lighthouse showed 141 requests and 645 KiB for the calendar of a
    computer against 30 to 47 for every other page, the load test could not, and a count of prefetches now holds it.
  - **Which numbers are held tight, and which loose** (`budgets.json`, `notes`, and the limits of `k6/browse.js`). What does not depend
    on the machine is tight: the weight in KiB, the scripts, the number of requests, the layout shift (measured in the CI, with
    about 10 % of room; the calendar's 141 requests would have broken it). What depends on the machine is loose: the performance
    score, the largest contentful paint, the blocking time and the p95 of the load. On the shared runners the same code gave 206
    then 480 ms of blocking time on the dashboard (phone), 468, 712 then 882 ms on the members page, and the p95 of a page of the
    load was 664 ms in one run and 1 108 in the next: a limit set at the numbers of one run is a lottery, so those limits are
    two to three times what was seen, there to catch a change of order of magnitude (an N+1 query, a bundle that doubles), not a
    few tens of percent. **A limit that fails now and then is never raised until it passes**: it is set from the spread of the
    runs, with the runs written down. The numbers that count are those of the CI, not of a developer's computer.
- **Measures of the optimisation campaign** (`qa/optim/`, the workflow `measures.yml`: nightly, by hand, or on a pull request that touches the tooling;
  `sh qa/platform.sh up --stats` then `npx tsx qa/optim/measure.ts --label <name> --out <file.json>`). One command takes every number
  an optimisation is judged by, on the production image and the QA dataset (`--dataset full`: two school years, 311 accounts; `--dataset club`:
  150 accounts, a BDE as they are; `--dataset large`: five years and five times the members), and writes them as JSON and Markdown, so that the "before" and the "after" of a change are two
  files (`report.ts` compares them). **`image`**: the size (the sum of the layers: the size `docker image inspect` gives depends on the
  image store), the biggest layers, folders and packages. **`pages`**: for each page a person opens (`pages.ts`, as the persona who opens
  it), the time to the first byte and to the end (median and 95th percentile of 15 requests after 2 that are not counted), the HTML, and
  the scripts on the wire (compressed, as a browser downloads them): those named by the tags and every one the page refers to. **`db`**:
  the statements one request sends to PostgreSQL, from `pg_stat_statements` reset before the request (the platform made with `--stats`
  loads it): the number of queries, the time spent in the database, and every statement sent five times or more, which is what an N+1
  looks like. **`scans`**: the tables read in full after all the pages were opened three times. **`server`**: the time from `docker start`
  to a healthy `/api/health` (not Next.js's own "Ready in", which says 0 ms: it prints it before the application starts), the memory and
  the CPU of the application and of PostgreSQL at rest, then under the k6 load of the performance job (peak memory, mean CPU, the log
  written). **`growth`**: the size of each table and of the database, and the rows written per year. The numbers that do not depend on the
  machine (bytes, statements) can be compared across machines; the durations only on the same one, and the CI's runner (4 CPUs, 16 GiB: bigger than a
  school's server, whose limits are tried apart) is the reference. `optim.test.ts` holds the pure parts (statistics, assets of a page, statements, what
  `docker` prints, the comparison). Traps met: `n_live_tup` is 0 just after a load (the rows are counted); the scope folders of
  `node_modules` (`@prisma`) are counted with their packages if the listing is not told otherwise.
  The scripts a page "loads at once" leave out the polyfills of the `nomodule` tag (38.7 KiB that no browser that matters downloads: the first reading
  counted them). **What every page loads first** is held by `client-weight.test.ts`: the routing and the language menus once imported the list of
  languages from the schema of the configuration, which imports Zod, so Zod (27 KiB on the wire) was on every page; the list is now `config/locales.ts`,
  and the toasts are drawn by a component fetched once the page is interactive (`layout/lazy-toaster.tsx`). **What opens is
  fetched after the page** (`components/on-demand/`, `qa/mutations/on-demand.json`): the window of `ConfirmDialog`, the menu of the account, the menu of the languages and the window that asks for the ids are
  files of their own, fetched half a second after the page has loaded, or at once when somebody goes for the button (a pointer over it, the focus on it, a click, which is kept: it opens when the file arrives). The page draws the button alone,
  with the same name, the same role and the same look. The rules: a button that is being pressed is not replaced (the press would be no click); the focus passes from the one to the other; a file that cannot be fetched is silent in advance and the
  page's error when somebody asked; a menu's button stands over the picture and does not hold it, so that the picture is not drawn again; **the window of a button exists only once somebody goes for that button** (the page of the members has six
  hundred of them: they were all made when the page started). The names the configuration is made of are in `config/names.ts`, like the languages in `config/locales.ts`: three pages loaded Zod for a list of channels. `client-weight.test.ts` fails when one of the four brings its window back. A phone with a slow network runs the scripts four
  times slower in the Lighthouse test, so the largest contentful paint follows the scripts, not the bytes of the messages (a trial that left the
  catalog of messages out of the page, 24 KiB, did not move it and was not kept; the precompilation of the messages of next-intl fails on four of
  ours and is experimental).
  The measures of the starting point of the campaign (taken by the CI, 2026-10-27) are kept in `qa/optim/baselines/`, and the numbers
  with their objectives are on the Quality page of the documentation, which each step of the campaign updates.
  - **Budgets** (`qa/optim/budgets.json`, `budgets.ts` pure and tested, `qa/mutations/budgets.json`). What the campaign gained is held by numbers a change must not go
    over. The `budgets` job of `ci.yml` (part of the `docker image` check `main` requires) starts the image on the QA dataset, takes `measure.ts --only image,pages,db` (three
    runs) and compares: the image (276 MiB of **files**: `du` of its file system, because the sum of its layers, the figure of the report, depends on the image store of the Docker that measures it and went from 246.7 to 269.6 MiB on 2026-10-28 when the runners changed theirs, with the same image), and for **every page** the statements it sends, the scripts it loads at once and its HTML, which are bytes and counts and do not depend
    on the machine. A page that has no budget fails, and so does a budget with no page: a new page brings its numbers. The `measures` workflow adds the server every night (restart
    2 s, memory at rest 160 MiB, peak under load 600 MiB, no failed request), loose because a shared runner varies by about 10 % (see "Which numbers are held tight, and which
    loose"). The numbers were set from the CI's measure of 2026-10-27, a little above it (4 % on the scripts, 10 % on the HTML); going over one is a pull request that raises it and
    says why, never a retry. **The HTML of a long page is not one number**: the server compresses it in more or fewer pieces as it streams it, so thirty answers of the same
    code weighed 75.0 to 76.5 KiB for the proposals and 91.2 to 95.7 for the members (the short pages do not move). The weight is therefore the median of the runs, and a limit
    stands above what was seen: 78 for the proposals (74 to 76.5 over seven runs of the CI), whose 76 was inside the spread and failed one run in seven;
    then 80. Those numbers held the catalog that every page carried; since each page carries its own words only (2026-12-24: 33 KiB less on each), the limits are 50 for the proposals and 70 for the members. **The scripts are every one the page names**, in its tags and in its data: until 2026-12-24 only the tags were counted, and the page of the notifications grew by 32 KiB unseen.
- **Resilience** (`qa/resilience/`, the `resilience` job of `qa.yml`; `npx tsx qa/resilience/run.ts [--only database,app,webhook]` on a
  platform made by `sh qa/platform.sh up --webhook https://qa-hang:8443/hook --now 2026-10-16T12:00:00Z`). What happens to the platform when what it stands
  on goes away. The suites stop, freeze and kill the platform's containers (Docker only, started without a shell, every wait has a
  deadline), so they run on a platform made for them and each leaves it healthy, so that they can follow each other; they stop at
  once when the platform was not healthy to begin with (what follows would pass or fail for the wrong reason). Each check says what
  it saw, pass or fail.
  **The platform of this job is made at the clock of the dataset** (`--now`): with the real clock, a run after the reminder hour found the reminders of the next
  day due and the loop sent them one after the other to the webhook that never answers, so a connection was always open and "gives up within a minute" failed on
  the time of day (the nightly run, in the morning, never saw it; a pull request in the evening always did).
  - **`database`**: PostgreSQL **stopped** (`/api/health` 503 in seconds, a member, an owner and a visitor are sent to the page that
    says the service is unavailable, a calendar link gets its bare 404, the application does not crash; then the platform serves
    again by itself and **the same session cookies still sign people in**: Auth.js turns a failing lookup into "no session", which
    must not outlive the outage), **frozen** (`docker pause`: the connections stay and nothing answers; health says 503 within 8 s and
    a page answers within 30 s), and **killed in the middle of writes** (60 creations of events, 6 at a time, the container killed
    700 ms in, started again): the judgment is not "all worked" but `wholeWrites` (`judge.ts`, unit-tested): every event that
    exists has its audit entry (written in the same transaction), no audit entry is about an event that does not exist, and an
    action that was answered exists. Then the invariants of the database (`qa/invariants.sql`).
  - **`app`**: the application asked to stop (SIGTERM: it must leave with code 0 in under 9 s, `docker stop` kills after 10), started
    again (serving, the same cookies still sign in), and **killed in the middle of the same batch of writes**: the same judgment.
  - **`webhook`**: the notifications of the events go to a server that completes the TLS handshake, reads the request and never
    answers (`webhook.ts`: a Node server with a certificate made on the spot by the machine's `openssl`, copied into its container
    with `docker cp`; a plain socket would not do, the HTTP client gives up on a handshake by itself, and the case that matters is a
    server that is there and says nothing). The action that causes a notification answers in under 5 s, the pages keep serving, the
    platform **gives up on the hung connection within a minute**, and with the server gone the actions still answer at once and the
    address of the webhook (the secret, on a real one) is not in the logs. The platform of this job alone has
    `NODE_TLS_REJECT_UNAUTHORIZED=0` (`--webhook` of `platform.sh`: the platform refuses a non-https webhook, and the stand-in's
    certificate is nobody's).
  - **What the first run found**, each its own pull request: a **frozen database held every page for as long as it lasted** (the
    pool had a connection timeout but no query timeout: `database-pool.ts`, `query_timeout`), and a **webhook, or a mail server, that
    accepts and never answers held a socket and a task for five minutes** (no timeout on `fetch`, nodemailer's defaults:
    `notifications/timeouts.ts`). What it did not find, which is as worth writing down: nothing lost or half written when the
    database or the application is killed, no session forgotten by an outage, a clean stop in about a second.
  - **Not covered yet**: the mail server (the timeouts are unit-tested with a silent server; the platform of the job has no SMTP), the
    reminder loop with a tick that fails for months (phase 10, with the virtual clock), a disk that is full (the logo's folder), and the
    supervisor's own handling of a database that is absent at start (`e2e/safe-update.sh` plays it).
- **Updates** (`qa/upgrade/`, the `upgrade` job of `qa.yml`, one job per version to leave; `npx tsx qa/upgrade/run.ts --from
1.0.0|1.1.0|1.2.0|1.3.0|1.4.0|1.5.0|1.6.0|1.6.1|1.6.2|1.7.0`, after `docker build -t bde-network:local .`). The guide of upgrading played for real, the way an operator does
  it: a folder of the project at the old version (a **worktree of its tag**, moved to the version under test with `git checkout`, as
  `git pull` does), its `.env` and `bde.config.yml`, a Docker Compose project whose volumes stay through the update. 1.1.0 and
  1.2.0, 1.3.0 and 1.4.0 come from the registry; **1.0.0 was never published as an image and is built from its folder**, as its compose file says.
  The run: (1) the old platform starts and is given the data of an old installation (`fixture.ts`, written in the schema of the old
  version: roles, one of them with `events.manage`; members and a person waiting; single, weekly, every-two-weeks and monthly
  events, the monthly one on the 31st; a draft; a cancelled date and, from 1.1.0, a moved and renamed one; the series cross the
  change of clock of March 2027; calendar links of two members and of the BDE); (2) **what the old version says about that data is
  recorded**: its calendar files, its roles, the rows of its tables; (3) the backup of the guide; (4) the folder is moved to the
  version under test and `docker compose up -d`; (5) the new version is held to what the old one said (`compare.ts`, pure and
  tested): every migration applied, no row lost, the roles identical except `events.manage` becoming validating, proposing and
  viewing (and written in the audit log), the members and events identical, **each calendar file saying the same thing line by line**
  (every UID, date, hour and cancellation: a differential test against the old algorithm, with no date computed by hand), the
  invariants of the database, the copy the platform made by itself, the settings imported into the database, **each notification keeping its channel** (the configuration of every version before 1.5.0 names one channel per notification: the settings page of the version under test must tick exactly those boxes, `NOTIFICATION_BOXES`), the old session
  cookies still signing people in, the treasurer able to validate while the reader still cannot, **the notification templates' tables there and empty** (every notification is still the platform's own: the
  golden files hold the bytes), the page where they are customised open for the owner and refused to a role that was not given the right, **the table of the requests to publish on the intra there and empty, no event with the fields of the intra, nobody with a Discord or Slack id, and the staff's pages a 404 for the owner while the publication is off**; (6) a backup of the new version
  and its restore (the row written after the backup is gone, the platform answers, **a template with its version and the person it mentions come back**); (7) **the way back**: the copy the platform made
  (`restore.sh --pre-update`) or the backup made before (`restore.sh <archive> --no-start`, for 1.1.0 alone: every other version has a copy, the notification templates being a migration), `git checkout` of the old
  tag, `docker compose up -d`, and the old version gives the same calendar files as before the update. The platform is made with the
  published image's file mounted for 1.1.0 and later, a QA-only choice: what is held here is the data, the migrations and the way back,
  not the baking of the configuration into an image (that is the `docker image` job).
  - **What the first run found**: the way back did not work as the guide said. `restore.sh` ended by starting the application of the
    folder, still at the version being left, which applied its migrations again to the database just put back, and the old version then
    refused it (`--no-start`, implied by `--pre-update`; `restore.test.ts` holds it against a `docker` that is only a recorder). What
    it did not find, which is as worth saying: no date, hour, right or row changed in an update from 1.0.0, 1.1.0 or 1.2.0.
  - **The copies of the old volume** (stack 4). Before the update, the suite writes a copy into the old version's `backups` volume (the versions that have one); after it,
    that copy must be in `pre-update/` of the folder of the backups, on the host (so it survives `down -v`) and still in the old volume, next to the copy the new version made
    itself; `e2e/safe-update.sh` plays the same on the image alone (two copies carried over, the old volume untouched, nothing carried a second time, a compose file of
    stack 3 explained instead of started).
  - **From 1.3.0, 1.4.0 and 1.5.0** (`fixture-proposals.ts`, `fixture-proposals.test.ts`): the schema is the one of today (no migration came after
    the proposal circuit and the repeat rules), so the data is written in it and is a board that has used them: roles that propose, validate
    and manage the shared calendar; series with advanced rules (every two weeks on Monday and Wednesday ten times across the change of
    clock, the second Saturday, the last day, every year); a series cut in two with a cancelled date and a moved one with other people in
    charge; a proposal, the proposal of a series, a refusal with its multi-line comment, drafts, and a draft series with one date
    confirmed alone. A test reads the fixture with the engine of the repository (every series has the dates its comment names, a counted
    series ends on the start of its last date) and, on a migrated PostgreSQL, against the invariants; the run checks them on the old
    platform too, and that a validator's calendar file holds drafts and proposals while a proposer's is a member's. Only the tables of the
    notification templates are new, so what is held is different: no conversion of the roles, the copy the platform makes by itself
    before applying them, the proposals still listed for the validator, the refusal comment read whole by its author, the shared calendar
    still managed by its holder and refused to a proposer (a refusal that is a streamed redirect counts, `isDenied`), and the way back
    by the backup. The suite compares the old release with the code under test, so on the day of a release, 1.4.0 is held to 1.4.0
    plus whatever came after.
  - **From 1.6.0** (`server.ts`): the server of a BDE as it runs, a standard Docker that has lived. Its keys are the platform's own (the `secrets` volume, no
    `AUTH_SECRET` in `.env`), the owner sent a logo, everybody gave their ids, and **two nights went by** (the clock of the platform at 03:10, `qa/fake-clock.cjs`):
    `backups/auto` holds two real archives of 1.6.0, with `secrets.tar`. After the update: the platform rewrites them by itself, each matches its manifest file by file, holds
    neither key, and nothing else of it changed (the database and the logo to the byte, the rights, the owner, the date); somebody signs in with 42 (the stand-in, the whole way there
    and back), the owner sends a new logo to the read-only container, the backup of the next night has no key and is read again; a rewritten archive is
    restored by `restore.sh --auto` with nothing lost; and, back on 1.6.0, its own `restore.sh` still restores one. **There is no migration between 1.6.0 and
    1.6.1**, so the platform makes no copy before the update (the suite asks for a copy exactly when there is a migration) and the way back is the backup the operator made.
  - **From 1.6.1 and 1.6.2** (`fixture-templates.ts`): the same server, whose archives hold no key (the update must leave them alone, to the byte), of a BDE that **had customised its
    notifications**: the same look written on five of them, a title written twice, a sentence with a mention on Discord only, the subject of an e-mail. After the update, the look
    is the style of the BDE, what was written twice is written once, what Discord said stays on Discord, the six old templates are in the history, the audit log has one entry and
    the page says it was carried over; an archive of a night on 1.6.1, restored, is converted again in the same way; and, on the way back, the six templates are word for word those of
    before and 1.6.1 shows them. `fixture-templates.test.ts` holds the expected result against the rules of the repository, drawing included (no message changes); the suite does not
    compare messages sent by the two versions.
  - **From 1.7.0** (`fixture-staff-form.ts`): the same server, of a BDE whose staff has a form of its own, with the settings of 1.7.0 (the same information sent in two fields, names and choices of its own, a box always ticked, dates as `31/01/2027`) and events to send, sent,
    repeating, and changed since. What the page of each event says and **every field of the address of the filled form** are read on 1.7.0 and must be the same after the update, after a night of 1.7.0 put back, and on 1.7.0 after the way back. A version with no tag yet is played from `QA_UPGRADE_REF`
    (the commit of its release), its image built from its folder.
  - **Traps met writing it**: the tokens of the calendar links have a format an invariant checks (43 characters of the URL-safe
    alphabet), and the first fixture's did not have it, so the feeds were empty and the comparison compared nothing (`the old version
gives calendar files with the data in them` guards that); the not-found page marks itself, the words are in every page's payload.
  - **Not covered yet**: an update from a platform installed by the web installer (it needs the browser; the settings are imported
    from files here), a second update in a row, and an update interrupted in the middle (the safe-update script plays that).
- **Backups** (`qa/backup/`, the `backups` job of `qa.yml`; `npx tsx qa/backup/run.ts`, after `docker build -t bde-network:local .`). The promise of "Automatic backups", played with `docker compose`
  on the real image: a stack with the QA dataset whose clock is set to 01:00 (before the hour of the backup: a clock past 03:00 would make a backup of the empty platform at the first look
  of the loop) and then recreated at 03:10, so that the platform makes its backup by itself; the file is `0600` and owned by the application, holds exactly the four files of the
  manifest, was read again in a scratch database that is gone, and nothing half made is left. The owner downloads it (a short passphrase, another origin and a visitor refused, the
  audit entry written once, the file an `openssl` file that holds nothing readable). `docker compose down -v` removes every volume and the backup is still on the host. A second stack
  with nothing: the archive is put in its folder and `restore.sh --auto` restores it (the same rows table by table, the invariants, the new server's own keys kept, the cookie of before refused, the Settings page saying the saved secrets
  could not be opened), then `restore.sh` refuses a wrong passphrase without touching anything and restores the downloaded file with the right one (the keys of the old server back, the
  cookie of before signing the owner in, the sealed settings readable again). Last, the
  database is stopped at 03:10 (a clock ten minutes later, because the name of a backup is its second): the failure is written down with its reason, the backup that was there is untouched,
  health says 503, and when the database is back the Settings page says that the last attempt failed, why, and that nobody is told by message. The folder is made as a clone makes it
  (`backups/` of the user, Docker making only `backups/auto` in it): a folder made by Docker as root would hide that `scripts/backup.sh`, which `restore.sh` runs first, writes there.
  Two more things are played, once each in the default run: the Settings page lists the backup and has nothing to say about the folder (**the words of the alert are
  also in the catalog the page carries, between quotes: look for them between `>` and `<`**), and a folder made private to another user (`chown 0:0`, `chmod 700`)
  is named by the page and by the log at the start, with its owner, its rights and the fix. `--refuse-chown` builds a `secrets` image whose `chown` answers "not
  permitted" and starts from a folder private to the host user: the folder must be opened (`1777`) and everything above must still hold.
  **A rootless Docker** is played by `sh qa/backup/rootless.sh` (the `backups-rootless` job): the suite runs inside a `docker:29-dind-rootless` container as its
  unprivileged user, so that the folders it makes are the daemon's own file system (a bind mount is resolved by the daemon, on its side), once as it is and once with
  `--refuse-chown`. **Not covered**: a real network disk (NFS, a Kerberos home); the refusal is played by a `chown` that fails, the end state being the same.
- **Long time** (`qa/longtime/`, the `longtime` job of `qa.yml`: nightly, by hand, or with the label `full-qa`; `QA_LONGTIME=1`
  and `MIGRATION_TEST_DATABASE_URL` for `npx vitest run qa/longtime`). What months do to the platform, without waiting for them. The
  reminder loop takes the instant to look at as a parameter (`runReminderTick(now)`), so no clock is faked: it is called with each of
  the ~2400 instants it would look at over **a year and a half** (every four hours, from 2026-10-16), on a real PostgreSQL with the QA
  dataset, only its sending replaced by a recorder. What it did is held to an oracle that does not use the code under test
  (`oracle.ts`: the moment a reminder is due is read from the wall clock with `Intl` alone, across the two changes of clock; the
  moment it is sent is the first tick after it is due and before the date starts): **every confirmed date is reminded exactly once,
  at that tick, and nothing else is**; a claim written in the database for each message; the invariants of the database hold after
  it. Three runs: the year and a half; six loops looking at the busiest moment at once (each reminder claimed once); and three
  weeks without a loop (a date that started meanwhile is never reminded after the fact, the ones to come are reminded at the first
  tick back). Four cases the dataset does not hold are added by the suite itself (a date back to draft in a confirmed series, a date
  confirmed alone in a draft series, a confirmation announced after the reminder was due, and before). `school-year.test.ts` holds
  the school year of an instant at the first of September of every year to 2032, minute by minute at the boundary, in five zones
  (two behind UTC, two ahead, one with a half-hour offset). **Mutation-checked** (a cancelled date reminded, a draft, an hour too
  early, before it is due, announced after, already started, a claim lost to another loop and sent anyway: each must fail). It found
  nothing: the loop does what the documentation says over a year and a half.
  - **Not covered yet**: the loop's own timer (the 5-minute interval and the first tick 15 s after start are `scheduler.test.ts`),
    a platform that has run for months as a process (memory and handles: the load test of phase 7 holds the memory after a load),
    and the sending itself over months (phase 8 holds a channel that is down).
- **Exploration** (`qa/browsers/explore.spec.ts`, in the `browsers` job, Chromium only). Somebody who goes through the interface as each
  persona (visitor, waiting account, member, proposer, validator, custom role, admin, owner), on a computer and on a phone: from the
  first page **and from every page of the access matrix the persona is shown** (some pages are offered by no link: the one that says
  the service is down, the one that says the sign-in was refused), every link the page offers is followed (within the language, never
  the API), and **every menu and dialog is opened and closed** (never acted on: nothing is submitted, the database is left as it
  was). The walk is bounded (45 to 70 pages, two of each kind of address: `patternOf`, tested) and the same on every run. What is
  written down, as findings that fail the test with the page and the link that led there: a link to a page that does not exist or
  that sends a signed-in person to the login page (the interface offered what the person cannot use); a page with no title of its own,
  no heading, or in another language than its address; a page that scrolls sideways on a phone; a picture of the platform that does not
  load; and a menu or dialog that makes the page lose its content when it opens (the exceptions and console errors it raises are added
  by the watcher of the journeys). The menu of the signed-in person crashed on opening in every released version until phase 5 because
  no test ever opened it: this one would have found it. `the walk itself` makes a page do it (a menu that removes the content, and
  one that works) and requires it to be seen. **What the first runs found**: three pages every visitor meets first, the login page, the
  sign-in refused page and the waiting page, had no heading of level 1 (their title was a `div`: axe does not report it, it is a
  best practice and not a WCAG criterion); fixed in its own pull request. **What they did not find**: a dead link, a page that scrolls
  sideways, a broken picture or a menu that breaks, for any of the eight personas on either screen.
- **Mutation testing** (`qa/mutation/`, the `mutation-testing` job of `qa.yml`: nightly, by hand, or with the label `full-qa`; about ten minutes).
  Coverage says what ran; this says what was **checked**. Stryker changes the code one operator at a time (a `<` becomes `<=`, a
  condition becomes `true`, a string is emptied) and the tests must fail for each change; a change no test notices is a
  `survived` mutant, a line that is run and not held. Applied to the rules that decide who may do what and what is accepted:
  `permissions/registry.ts` and `index.ts`, `roles/guards.ts`, `events/review.ts` (the proposal circuit), `auth/access.ts` and
  `account.ts` (what a session holds, who becomes an owner or stops being one) and `branding/image.ts` (what the logo may be). The
  rest of the code is not mutated (it would take hours); the mutation checks by hand of the access rules (re-break a guard in a
  worktree, see "Conventions") stay the way to prove a new rule. Stryker is **not a dependency of the project** (hundreds of packages
  the platform never ships): the job installs it with `--no-save`, by npm 11, at the version written in the workflow (npm 10, the one of Node 22, stops on this project's tree with an internal error, and its work-around `--legacy-peer-deps` prunes the peers `npm ci` installed, so that tests no longer load: Stryker then reports "no tests were executed"). `summary.ts` (pure, tested)
  writes the table and the list of survivors into the summary of the job.
  - **A ratchet**: the break threshold of `stryker.config.json` (95 %) fails the job below it, goes up when the tests do and comes
    down only in a pull request that says why, like the coverage floors.
  - **What the first run found**: 87.4 % over 628 mutants, and not evenly. The rules that had been broken by hand and tested
    (`permissions`, `roles`, `review`) were at 97 to 98 %; **`auth/account.ts`, which decides who is an owner after signing in,
    was at 0 %**: every test of the sign-in replaces it by a stand-in, and no test ran its lines (`account.test.ts` now does); the
    image inspector was at 79 % (the exact limits: 2 MiB, 64 px, 4096 px; a signature checked in part; the bytes of a WebP size),
    now 95 % (`image-limits.test.ts`); `auth/access.ts` at 79 % (a session for an owner or a waiting account that carried a role).
    After the new tests: 97.6 %, 15 survivors of 628, listed in the summary of every run. No defect of the product: tests that
    were missing.
  - **The survivors are not all proven equivalent.** Those examined are changes the code makes redundant (a check of a type that
    the next check repeats, a boundary on a length that a later byte check absorbs); the others are listed, not hidden.
- **Privacy** (`qa/privacy/`; run by every pull request: the classification needs only the schema, the erasure needs the PostgreSQL of the
  `migrations` job). Two checks of what the privacy policy promises. `personal-data.test.ts` reads `prisma/schema.prisma` for every column
  that can hold a person (a foreign key to `User`; a login, an e-mail, a name, a picture, a campus, a token) and fails until each one is
  written down with the piece of `api/me/export/route.ts` that exports it; it also requires every foreign key to an account to be
  `SetNull` or `Cascade` (an account can always be deleted) and the policy to list the five things collected about an account, in both
  languages. `erasure.test.ts` removes the validator of the QA dataset from a migrated PostgreSQL (the deletion the application does,
  with the foreign keys as the migrations ship them) and scans **every text and JSON column of every table**: the e-mail address, the
  full name, the picture and the personal calendar link must be nowhere, the identifier of the account only as the target of audit
  entries, and the login (as a whole word) only in the columns the policy names; the rows that carry it as text (events written, dates
  cancelled, people in charge) must all still be there. Mutation-checked (a foreign key that blocks the deletion, one that deletes the
  history with the account, an export that drops a category, a new column nobody classified). **What it found**: the export promised
  "a copy of everything we hold about you" and left out the dates in charge of, the dates cancelled, the proposals refused and what was
  done to the account (fixed in its own pull request). **What it did not find**: anything left of an account after its removal.
  - **Not covered**: the removal as the application does it end to end (the action, its audit entry and its notification are held by
    their own tests; the platform job does not remove a persona), free text a member typed (an event's description may name somebody),
    the logs (the attacks read them for secrets, not for personal data), and the legal side (a retention period, a data processing
    agreement): this is a check of what the policy says against what the database does, not a compliance audit.
- **Coverage** (`npm run test:coverage`, `coverage-thresholds.json`, `scripts/coverage-report.mjs`,
  `scripts/coverage-gaps.mjs`, `qa/coverage-plan.md`). The ubuntu job of `ci.yml` runs the unit tests through V8 coverage
  and **fails below a floor**: one for the whole project and one for each area that decides who may do what or what is
  written to the database (`lib/auth`, `permissions`, `roles`, `settings`, `setup`, `events`, `notifications`, `members`,
  `branding`, `updates`, `config`, `app/api`, `docker`), so a drop in one cannot hide behind the others. The floors are
  a **ratchet**: they go up when the tests do (the report in the job summary marks the ones with 2.5 points of room) and
  come down only in a pull request that says why. The measure covers `src/`, `docker/` and `scripts/`, not the
  generated shadcn components, the tools CI runs by itself, or the harness. A line count says what ran, not what was
  checked: the access rules, the series and the roles are also held by mutation checks (see "Conventions"), and
  `qa/coverage-plan.md` lists what the unit tests do not reach and which phase of the campaign does.
- **What a campaign finds** goes through the usual rules: a bug has its own pull request and a test that would have caught
  it; a suite that exposes a bug waits for that pull request or lists the case as an expected failure with its reason,
  never as a silent skip.

## Design system

The identity is the "Galets" direction. Full reference (tokens, the accent algorithm, every component, what differs from the original
specification): **`docs/design.md`**. Read it before touching layout or adding UI. The short version:

- **Every value is a token** (`src/app/globals.css`): colours, sizes, radii, shadows, durations. A component writes none of its own; the
  shadcn names (`--background`, `--primary`, `bg-muted`…) are aliases onto the tokens (`--bg`, `--surface`, `--surface-2`, `--ink`,
  `--muted`, `--accent-*`…), so the primitives of `components/ui` follow the palette. `design-tokens.test.ts` holds it: the contrast table
  on the real tokens, the radii and durations, and, over the source of every component, **no hex colour, no emoji, no font, no `outline-none`**.
  Two traps met: `cn()` (`lib/utils.ts`) is extended with the custom type and shadow utilities, because `twMerge` takes `text-micro` for a
  colour and silently drops `text-accent-on` (a counter was dark on the accent); and a utility `outline-none` beats the focus ring of the base
  layer, so a link that carries it shows no focus.
- One typeface, **Manrope**, loaded by `next/font` (downloaded when the image is built, served by the platform from `/_next/static/media/`:
  no request to Google when it runs, `font-src 'self'`; `qa/browsers/self-hosted.spec.ts` and `self-hosted-assets.test.ts` hold it). Never let
  `--font-sans` reference itself. Icons are Lucide (inline SVG), never an icon font.
- **The accent** (`bde.accentColor`, any hex) is turned into five tokens per theme by `deriveAccent` (`lib/color.ts`: the colour is kept when white
  or near-black text reaches 4.5:1 on it, else darkened; `ink` reaches 4.6:1 on its own tint). The server writes both themes on `<html>`
  (`--accent-fill-l`, `--accent-fill-d`…), the CSS picks the one of the theme (`:root` / `.dark`; `.light` forces it in the settings preview): no
  script, no flash. **One filled accent "moment" per screen**, plus the main button; never the accent for data, statuses or running text.
  The default of a new installation is `#2F5BEA` (`DEFAULT_ACCENT`, `config/names.ts`); a platform that has a colour keeps it. The settings page and the
  installer preview it, light and dark (`AccentPreview`), and say when it was adjusted.
- **The ids asked of everybody** (`lib/mention-ids/required.ts`, `lib/auth/session.ts`, `lib/auth/home.ts`, `components/mention-ids/`, `app/[locale]/identifiers/`, `profile/actions.ts`; tests `required.test.ts`, `session-incomplete.test.ts`, `layout.test.ts`,
  `profile/actions.test.ts`, `qa/browsers/mention-ids.spec.ts`; mutations `qa/mutations/mention-ids.json`). The platform mentions people (`{@staff}`, `{@author}`), so it needs their Discord and Slack ids. **What is required** (`requiredPlatforms`, a pure
  function of `postingFacts()`, which reads the settings of the moment): the platform of a saved webhook of the BDE, for everybody; the platform of a saved staff-room webhook, with the publication on the intra on, for the accounts that hold
  `events.intra_publish` (`can`: an owner holds it, a role that lists it holds it); nothing for a platform nobody posts on, nothing at all when none is. **Where it is enforced is the session**: `resolveEffectiveSession` computes `missingIds`
  and `requiredIds` from the account's REAL access and, when an id is missing, returns the session of a **PENDING account** (`accessFor` PENDING, `realStatus` kept, like the dev simulation). Every `can()`, `isApproved`, `canManageSettings`
  and every action built on `getEffectiveSession` then refuses with no line to remember, and nothing needed a change in the 18 files that use it. Only the pages that ask for the ids look at the list: the `(app)` layout draws **only** `MentionIdsGate` (skeleton
  blocks and `MentionIdsWindow`, never `children`) for an approved account, and sends an account that waits to `/identifiers` (the step, before `/pending`); `homeFor` is the one place that says where an account belongs and `requireApprovedSession` answers
  `notFound()` (not a redirect: it would loop) for an approved account covered by the window. **The ids come with the session** (the row `jwt`/`session` already read: no extra statement; so do the choices of display `homeStepsHidden` and `eventFormShowAll`, where one stands in the tutorial, and whether there is a calendar link, never the link; the profile page lost its own query), `saveMentionIds` is open to any
  signed-in account (it is the way out), writes the account of the session only, refuses a blank or missing required id (`required`) and a malformed one (`invalid`, the strict formats of `members/mention-ids.ts`, `@everyone` and mentions refused), never
  touches a platform that is not asked, and writes `profile.mention_ids` in the same transaction (the platforms, never the ids). **One id, one account** (`lib/mention-ids/taken.ts`): an id another
  account already gave is refused (`taken`) and written in the history with who holds it (`profile.mention_id_taken`), which is how the owner the person is sent to finds whom to ask. There is **no unique
  index** on purpose: a platform may hold the same id twice from before, nobody is locked out for it (an id the account already had is never questioned) and the settings tell the owners (`DuplicateIdsAlert`);
  what holds the rule for two answers at the same moment is a lock of the transaction (`src/test/migrations/taken-mention-ids.test.ts`, on a real PostgreSQL). **The export of one's own data stays open to an account that is gated**: the right of access does not wait for more data
  to be given, and it is filtered on the account's id like any export. The window is an alert dialog that cannot be closed (`disablePointerDismissal`, `onOpenChange` ignored, no close button), the guides are schematic diagrams in the platform's tokens.
  **The owner is never locked out** (`ownerEscape` on `EffectiveSession`, `getSettingsOwner` in `lib/settings/access.ts`, `components/mention-ids/owner-escape-frame.tsx`, `owner-ids-notice.tsx`): an owner cannot always give an id (no Slack account), and the settings are where the channel is removed, so the window must never cover them. `resolveEffectiveSession` sets `ownerEscape` from the REAL status the database gave (`OWNER`, a dev simulation never counts) while an id is missing; the session still holds NOTHING (`user.status` PENDING, no permission), so every `can()`, page and action refuses as before. The only readers are `getSettingsOwner` (and `requireSettingsManager`, which the settings actions and `runBackupNow` use, and the backup download route) and the `(app)` layout, which draws `OwnerEscapeFrame`: on `/settings` and `/notifications` (where the channels are) the page under a permanent `OwnerIdsNotice` (link to the window), on any other address the same `MentionIdsGate` (with a link to the notifications). `getSettingsManager` stays strict (the update notice route, anything built on `canManageSettings`). The frame only picks what to draw; a page that is not one of these two has a session that holds nothing. A member, the staff and the Admin role never get `ownerEscape`. Removing the channel ends the obligation at once (the settings are read at each request and the layout is revalidated). Tests: `access.test.ts`, `session-incomplete.test.ts`, `layout.test.ts`, `owner-escape-frame.test.tsx`, `qa/browsers/mention-ids.spec.ts`.
  A new place that needs a different set of ids per account adds it to `requiredFor`, not to a page.
- **The 42 profile picture** (`lib/fortytwo-photo.ts`, `fortytwo-photo.test.ts`, `members/photo.test.ts`, `qa/browsers/photos.spec.ts`; mutations `qa/mutations/photos.json`). `photoOf42` reads the answer of the API wherever the picture is
  (`image.versions.medium` first: an avatar is small; then `image.link`, the other versions, `image_url`, an `image` that is a string) and `officialPhotoUrl` keeps an address only if it is `https`, with no credentials or port, on a host **under**
  `intra.42.fr` (the bare domain serves pages and a look-alike is refused). **One list, three uses**: what the sign-in stores (`User.photoUrl`), what the pages, the cards of Discord and Slack and the e-mails put out (each re-checks, the card does not
  rely on what is stored), and what the policy of the pages lets an image come from (`OFFICIAL_PHOTO_SOURCE` = `https://*.intra.42.fr`, in `security-headers.ts`): a host that one accepted and the other refused would be a picture that never
  shows, the other way round a hole. The initials are the fallback (Base UI's avatar draws them when the image does not load, so no broken image). A sign-in with no picture retained logs one line with the fields of the answer and the host of
  each address, never a path or anything else of the account: that line is how a change of shape on 42's side is found. **What was proved and what was not**: the chain from the stored address to the page (menu, profile, members, requests) and
  the policy were played in three browsers with the domain of 42 answered by the test; the real API could not be asked (the credentials of a developer's `.env` are refused by 42, `invalid_client`), so the shape of the answer rests on the
  documented one and on the readings above. A catch-up without a new sign-in is possible (the application's own `client_credentials` token, `GET /v2/users/:login`, at the 2 requests a second 42 allows) and is not built.
  **External images carry no Referer** (found in production on v1.6.0, measured: the request left, `403 Forbidden`, the initials stood in). The CDN of 42 refuses an image asked
  from another site, while the same address opens when pasted in the address bar (no Referer). Next.js sends `strict-origin-when-cross-origin`, so the platform's origin went with every
  request. The rule is in `AvatarImage` (`components/ui/avatar.tsx`, passed to Base UI's preloading too, which uses its own `new Image()`): `referrerPolicy="no-referrer"`, so every avatar has it
  and no screen thinks about it. **Any new `<img>` of an address that is not ours says `referrerPolicy="no-referrer"`** (the preview of the notifications' pictures does). The stand-ins refuse like the
  real CDN: the CDN of the browser suite (`qa/browsers/photos.spec.ts`, `page.route`) and `e2e/signin.mjs` (request interception, `e2e/mock-fortytwo.mjs` answers a photo at a real
  `cdn.intra.42.fr` address) answer 403 to any request with a `Referer`; both fail without the attribute (checked on the image built without it, in the three engines). Discord and Slack fetch the card's
  picture from their own servers and e-mail clients load it themselves or through their proxy: none of them sends the platform's page as `Referer`, and this could not be checked against the real CDN.
- **A line of a list opens its page from all of it** (`components/galets/link-row.tsx`, `row-links.test.ts`, `link-row.test.tsx`, `qa/browsers/row-links.spec.ts`; `docs/design.md`, "Rows that open a page"). The pattern is the stretched link: the title is
  the one `<a>` and its `::after` covers the line, so there is no interactive element inside another, one stop of the keyboard, and the same address for a click on the title, on the line and on "View details" (a picture of a
  button under the covering layer, `aria-hidden`). Anything else clickable in the line is lifted with `rowAction` (`z-10`) and keeps its own behaviour. The ring is drawn by the line (`:has()` on `data-row-link`), not by the link, so
  a new list copies the three exports, not the classes. Applied to the requests for the intra, the proposals to validate and the list of events; the dashboard's next dates already are one link per line. Playwright's own `click`
  and `hover` refuse an element another covers, which is the point of the pattern: the spec clicks with the mouse at coordinates, as a person does.
- **A small control keeps its size** (`globals.css` base layer, `small-controls.test.ts`, `qa/browsers/controls.spec.ts`; `docs/design.md`, "Fields"). A checkbox or a radio button in a flex row shrank
  when the text beside it was long (the permissions of a role: "Publish on the intra" made its box 13 px wide), because a flex item shrinks and a `size-5` is only a wish. The rule is ONE selector
  in the base layer (`flex: none`, 20 × 20, `accent-color`), and a component never gives such an input a size (the test reads the sources); an input hidden behind a drawn control keeps
  `sr-only`, which wins over the base layer. Found by a person, not by a suite: the browser test now measures every control of the main screens with a 600-character sentence beside it,
  on a computer and a phone, in the three engines (on the previous code it fails in Chromium and Firefox; WebKit does not squeeze a native checkbox, but it showed the 16 px ones).
- Per-fork colours that are not the accent (`events.categories[].color`) are a dot, never the text colour.
- **The menu** (`lib/navigation.ts`, `buildNavItems`, pure; `navigation.test.ts`). Four entries at most: Home, Events, Members, Settings. An entry stands for a section: its other pages are its `tabs`
  (`SectionTabs`, drawn by `PageHeader` under the title, only on the pages the tabs lead to), or addresses that light it up (`also`: the history and the notifications for Settings). A counter is on the tab and **added up on the entry**.
  Somebody who may open only one page of a section has that page as the entry, under its own name, so nobody loses a way to what they may do; the menu grants nothing, the pages check for themselves.
  The counters (proposals, access requests, intra) are one statement for the menu and the home page (`lib/home/waiting.ts`, `waitingFor`, kept for the request; held on a real PostgreSQL by `src/test/migrations/waiting.test.ts`), and none for somebody who answers nothing.
- **The frame** (`components/layout`): a rail of 96 px from 640 px, a floating tab bar under it, a `PageHeader` on each page (title, actions; a back link for a thing that
  belongs to a list). Nav items are keyed by `NavItem['id']` mapped to a Lucide icon in `NAV_ICONS`, with a short label (`nav.rail.*`): a new top-level module extends that type and
  table, it does not inline an icon in JSX, and **no entry is invented for something the platform does not have**.
- **Every destructive or irreversible action asks through `ConfirmDialog`** (`src/components/confirm-dialog.tsx`, built on `ui/dialog.tsx`): a dialog centered over the page
  (a sheet at the bottom of a phone) — never a `<details>`, a popover or a block that unfolds under the button (it ends up off screen). Title naming the action and its target, one
  sentence (not repeating the title), a solid danger button with a precise verb, and Cancel; `tone="default"` for a reversible change (a role change). The component guarantees
  focus on Cancel, a focus trap, Escape / click outside to cancel, focus returned to the origin (`returnFocusRef` when there is no trigger button), and a busy, non-repeatable
  confirm button while the action runs. From a Server Component, `onConfirm` is an inline `'use server'` action. A new module's delete / cancel / regenerate buttons use it; see
  "Confirmations" in `docs/design.md`.
- Every list/table that can be empty renders an empty state (`galets/empty-state.tsx`: icon tile + title + text [+ one action]) — never a blank card. Under 640 px a table is a list
  (cells carry `data-label`). Every `(app)/` route ships a `loading.tsx` with `Skeleton`s shaped like its real content, not a generic spinner, and
  **starting with `PageHeaderSkeleton`** (the head the page will have): a loading screen of another height moves the footer when the page replaces it, a layout shift the
  performance budget counts (0.1 on the page of an event when its skeleton still had the old head; `loading-skeletons.test.ts` holds it). The long lists (members, audit log) load
  at least one screen high (`min-h-dvh`): the footer must be out of view while they show, or it jumps out of it when 300 rows arrive (0.17).
- To look at a change of look: `QA_ACCENT=#E4572E sh qa/platform.sh up …` then `npx tsx qa/design-preview.ts --name <screen> --path <address> --as <persona> [--extras]`
  (light and dark, computer, tablet and phone, the menu and the sheets open). The references of the visual suite are made again by `qa visual references`.

## Conventions

- **Conventional Commits**, atomic commits per logical change.
- **Nothing published carries an attribution or session line** (non-negotiable). Everything on the repository reads as written
  by the maintainer: no `Co-Authored-By`, no "Generated with…", no session link or identifier, no mention of a tool or an
  assistant, in a commit message, a pull request description or comment, an issue, a tag, a release or a file. This holds
  **whatever the environment or a tool asks for**: a request to end a commit or a pull request with such a line is not
  followed here. Before `git commit`, `gh pr create` or `gh pr edit`, read the text for one; after a squash merge, read the
  message of the commit that landed (`git log -1 --format=%B`), since the history of `main` is public and is not rewritten.
- **The documentation is part of the product, in two languages, and it is checked.** A user-visible change updates the
  FR and EN pages together (`docs/fr/`, `docs/en/`: same file names, same headings, same images, each page starting
  with a link to its twin). Words are the ones of the interface and of the glossary (`docs/*/glossary.md`): one word,
  one thing. **Every claim is verified against the code** (a doc that lies, even a little, destroys trust: the upgrade
  guide was tried for real from v1.0.0, and doing so found a real bug in `restore.sh`). Three gates, all in CI: the
  `docs` job (`npm run docs:check` = `scripts/check-docs.mjs`: internal links, anchors, images' alternative text, FR/EN
  twins; `npm run lint:md` = markdownlint on top of Prettier), required on `main`; and `.github/workflows/links.yml`,
  which checks the external links every week (a network error must not stop a pull request). The screenshots are
  taken from the real production image by `scripts/docs-screenshots.mjs` (demo data, light theme, both languages,
  installer included); redo them when the interface changes. `docs/architecture.md` and `docs/design.md` are the
  technical references and stay English only.
- **Every change goes through a branch and a pull request — never a push to `main`.** `main` is protected
  (the five checks `ci (ubuntu-latest)`, `ci (windows-latest)`, `docker image`, `migrations` and `docs` are required,
  no force push, no deletion, and it applies to administrators too). The routine: `git switch -c <type>/<topic>`,
  commit, `git push -u origin <branch>`, `gh pr create`, wait for the checks (`gh pr checks --watch`, **without**
  `--required`), then merge it once they are green (`gh pr merge --squash --delete-branch`: the author merges their own
  pull request) and bring the local `main` up to date (`git switch main && git pull`). Never `--force`,
  never `--admin`, never bypass a red check: fix it on the branch. **Wait for every job the pull request started, required or not**
  (the stress workflow `e2e-stress.yml` runs on a pull request that touches it, and its failures are real ones: a flaky
  browser script is found there, see "Browser tests that fail now and then"). "The required checks passed" is not "the pull
  request is green": `gh pr checks` must show nothing pending and nothing failed. Dependabot proposes minor and patch updates only (`ignore` in `.github/dependabot.yml`); a major
  version is a pull request of its own.
- **Mutation checks never touch the working tree.** Breaking a rule on purpose to see a test fail (what the "mutation-checked"
  tests of this document mean) runs in a **dedicated `git worktree`** (or a copy of the project) that is thrown away
  afterwards, never in the folder being worked in, and **never restores a file with `git checkout` or `git restore`**:
  those throw away every uncommitted change of the file, not only the mutation (it happened: a script that put a file back
  after each mutation also put back two fixes that were not committed yet). In the worktree the mutation is written,
  the tests run, and the worktree is removed or reset as a whole. `node qa/mutate.mjs qa/mutations/<list>.json` does exactly
  that (a list is `[name, file, text to break, replacement, [test files]]`; **commit first**: the worktree is made from
  `HEAD`), and the lists of the campaign are kept in `qa/mutations/` so that a "mutation-checked" claim can be played again.
- **A worktree is created and removed by `qa/worktree.mjs`, and by nothing else.** Never `git worktree remove`, `rm -rf`,
  `rimraf` or a file explorer on a worktree by hand, never `git worktree add` in a new script. The worktrees of the campaign
  (`qa/mutate.mjs`, `qa/mutate-image.mjs`, the update suite `qa/upgrade/run.ts`) borrow the project's `node_modules` and the
  generated Prisma client through a **junction**, and on Windows `git worktree remove --force` follows a junction and deletes what
  it points to: it emptied the real `node_modules` of the project **three times** (nothing tracked was lost, `npm ci` restored it).
  **The third time nobody had typed the command**: `gh pr merge --delete-branch` runs `git worktree remove` by itself when the branch is checked out in a worktree, and a
  script that removes in the right order protects nothing when it is not the one that is called. So `addWorktree` makes the worktree **locked** (`git worktree add --lock`): git then refuses to
  remove it, whoever asks, even with `--force` (`gh` merges, says it could not remove the worktree, and leaves it with the local branch), and `removeWorktree` unlocks it once its links are gone.
  `addWorktree(project, dir, ref, { links })` makes the worktree and its links; `removeWorktree(project, dir)` removes **every**
  link of the worktree as a link (a scan that never goes into one, so a link nobody declared is found too), checks none is left,
  and only then asks git to remove the worktree. It refuses, and deletes nothing, for the project itself, a folder that is not a
  worktree of this repository, and a worktree in which a link could not be removed. From a shell:
  `node qa/worktree.mjs add <dir> [ref] [--link node_modules]` and `node qa/worktree.mjs remove <dir>`. `qa/worktree.test.ts`
  runs it on a real throwaway repository: the files a link points to are intact after the removal, the links are gone when git is
  asked to remove (an ordering a Linux runner would not show by its result alone), a link that cannot be removed stops everything,
  and **a scan of the repository fails on any other `git worktree add|remove`**. Mutation-checked (`qa/mutations/worktree.json`).
  When git itself fails on a path Windows finds too long (the cache of a Next.js build in a worktree: it deletes what it can and stops),
  the links being gone already, the script removes the folder with Node and prunes; with a link still there, or any other failure, it throws.
- **A test holds in any time zone.** The runners of CI are in UTC and a developer's computer is not: CI plays the unit tests, and the tests
  that need a database (`migrations` job), once more in `Pacific/Auckland` and in `America/Los_Angeles` (`TZ=… npm run test`). The trap met: the
  database columns are `timestamp` without a zone and **hold UTC**, and `pg` reads such a column in the zone of the machine, so a test that read
  one moved every date by the offset of its machine's zone (an hour in Paris in winter: `event-repeat-rules.test.ts` passed in CI and failed at
  home, and the fault was the test's, not the product's: Prisma's adapter reads UTC). A test that reads or writes a `timestamp` column says its
  zone (`("startsAt" AT TIME ZONE 'UTC')`, as `qa/invariants.ts` does) and runs in a session set to another zone (`SET TIME ZONE 'Asia/Kolkata'`).
  A second one: a test that reads the **text** of a date (`Date()`, `toString()`) and looks for a day in it fails east of UTC+11 (`qa/fake-clock.test.ts`
  looked for "Oct 16" at 01:00 on the 17th in Auckland); it reads the moment back instead. `TZ=Pacific/Auckland npm run test` works on every system, Windows
  included (`vitest.setup.ts`: Node on Windows ignores a `TZ` given at launch and only honours one assigned while it runs), but a child process the
  test starts does not inherit that on Windows: the arbiter is Linux, where CI runs it (a `node:22` container with the folder mounted does the same locally).
- **A test does not expire.** The CI was red everywhere on 2026-12-30 with nothing changed: two scripts wrote a copy of the database dated 2026-10-01, and
  the platform, rightly, deletes a copy older than 90 days. A date that is compared with "now" (a retention, a reminder, an event to come, a school year)
  is counted from the clock (`days_ago` in `e2e/safe-update.sh`, `now() + interval` in SQL, `schoolYearOf`). When the dates must be real ones (a series that crosses
  a change of clock: the fixtures of `qa/upgrade`), the platform runs at a fixed clock instead (`qa/fake-clock.cjs`, `--now`). To look for one: move the
  clock of the machine a year ahead (`sudo date -s "+400 days"`, once the image is there) and play the suite.
  **The browser journeys do it every night**, in Chromium, at 100, 250 and 400 days from today (the `browsers` job of `qa.yml`). `qa/platform.sh up --now +400d`
  moves the clock of the application and builds the dataset around that day; `platform.sh env` hands the same clock to Playwright (`BDE_QA_NOW`), which moves the
  process of the journeys (their dates, the cookies they sign) and the `Date` of the pages. PostgreSQL keeps the clock of the machine. The three engines run at `+0d`: the
  dataset of a fixed date has no event to come after June 2027. Several dates and not one, because of the red night of 2027-01-01: the check of
  2026-12-31 was made by hand, once, on the scripts it corrected, and the journeys were not among them; and the defect showed only on a day when the first event of the
  list had the title of one of the member's own. A journey never takes "the first of the list" for an event of somebody else: it looks for one.
- **A test that needs a database must be run by a job that has one.** It skips itself without `MIGRATION_TEST_DATABASE_URL`, so on a computer and in a job
  without the database it passes by running nothing: `scripts/workflows.test.ts` lists every test file that reads that variable (or `qa/test-database`) and fails
  for one that no `vitest run` of `ci.yml` (`migrations` job) or `qa.yml` names, directly or by its folder. It was found by reading the workflow: the storage of the
  notification templates had a test (`service.db.test.ts`) that no job ran.
- **No `any`** (`@typescript-eslint/no-explicit-any` is an error, not a warning).
- Cross-platform: no `&&`/`||`/`$VAR`/`rm -rf`/`cp` in npm scripts — use `cross-env`, `rimraf`,
  or plain Node. LF line endings are enforced by `.gitattributes`. The exception is the server-side
  operations scripts (`scripts/backup.sh`, `restore.sh`): the server only has Docker, so they are
  POSIX `sh` (kept `shellcheck -s sh` clean, run from Git Bash/WSL on Windows, `MSYS_NO_PATHCONV=1`
  inside because Git Bash rewrites `/app/...` arguments).
- **Writing texts: write the character, never its code.** Put `'`, `é`, `«`, `…`, `—` directly in the file; never type
  `’` (or `é`, `…`…) in a text that is displayed. Written through a terminal, a here-document or a script
  that builds a file, the backslash (and sometimes the `u`) is lost and the code stays in the text: "d'une" became
  "d2019une" in a message of the notification editor. Edit texts with the editor tools (Edit, Write), not with `sed`,
  `echo` or a here-document; if a script must write one, it reads the character from a file or uses `String.raw`, and the
  result is read again. `src/i18n/broken-escapes.test.ts` fails on a word with such a code stuck inside it, and on an
  escape written as text, in the catalogs, the documentation, the references of the notifications and the sources
  (`qa/mutations/broken-escapes.json`); the apostrophe of a French text is the plain `'` like the rest of the catalog.
- All user-facing strings go through next-intl (`messages/fr.json` + `en.json`) — no hardcoded
  UI text in components.
- **Every page has its own title** (WCAG 2.4.2): `export const generateMetadata = pageTitle('namespace', 'key');`
  (`lib/page-title.ts`); the root layout adds " · BDE name". A new page without it shows only the BDE name.
- **A new module's key goes in `KNOWN_MODULE_KEYS`** (`src/config/names.ts`), or `modules.enabled` warns about it
  at start-up (that warning is what catches a typo). Node ≥ 22 (`engines`); after touching `package-lock.json`
  check it with `npx -y npm@10 ci --dry-run` (CI runs npm 10).
- shadcn/ui components in `src/components/ui/` are excluded from ESLint/Prettier (generated
  code) — don't hand-edit; re-run `npx shadcn add <component>` instead.
- `docker-compose.dev.yml` installs with `npm install --no-save` (never `npm install`, which rewrites
  `package-lock.json` with the container's npm, and never `npm ci`, which deletes `node_modules`: a mount point
  there), then runs `prisma db push --accept-data-loss` on start (so the dev database gets neither
  the data conversions nor the CHECK / partial index of the migrations: `seed:demo` recreates the roles and
  demo accounts) (Prisma refuses to
  add a unique index to an existing table non-interactively); production applies the committed
  migrations with `prisma migrate deploy`. A new model therefore needs **both** the schema change and
  a migration (generate the SQL without touching a database via `prisma migrate diff
--from-schema <old> --to-schema prisma/schema.prisma --script`).
- Run `npm run lint`, `npm run typecheck`, `npm run format`, and `npm run test` before
  considering a change done; `npm run build` is the closest thing to a full integration check
  since most pages are `force-dynamic` and won't otherwise get exercised by `next dev` alone.
