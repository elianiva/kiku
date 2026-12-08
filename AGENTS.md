# Repository guide

This repository is a pnpm monorepo for an Effect + Effect UI application deployed to Cloudflare with Alchemy.

## Package boundaries

Kiku is modeled with Alchemy Domain (https://alchemy.run/domain/). Follow the `alchemy-domain` conventions: one file per building block, named `<Name>.<kind>.ts`.

- `packages/domain` is the `Kiku` model: aggregates, commands, events, views, projections, queries, middleware, and the `OwnerApi` and `ScrobblerApi`. It holds no host code.
- `packages/server` hosts the model in the `KikuWorker` on Durable Objects. It owns the D1 library store, the ListenBrainz API, the cover search, the Access check, and the resources they bind (`src/Library/LibraryDatabase.ts`, `src/Site.ts`).
- `packages/web` is the Effect UI page and the website Worker. It reaches the model only through `OwnerApi`, with `DomainEffectUI` in `src/platform/kiku.ts`.
- The root `alchemy.run.ts` composes the stack. `packages/web/src/worker.ts` is a plain Worker entry and must not import Alchemy.

## Working agreements

- Keep the browser from importing `@kiku/server` or platform-specific modules.
- Every write is a command on an aggregate. Check who may send it in `decide`, and who may read an owner-only view in `validate`.
- The library lives in D1 behind the `LibraryStore` port. Change `MemoryLibraryStore` and `D1LibraryStore` together; `packages/server/test/D1LibraryStore.test.ts` compares them.
- Keep the ListenBrainz wire shapes in `packages/server/src/ListenBrainz/ListenBrainzApi.ts`. Handlers call the model through `ScrobblerApi.clientInProcess` and map its answers.
- Keep unstable Effect APIs inside the tsconfig allowlist for their file. See `docs/guardrails.md` before you widen one.
- Use Effect UI Query (`effect/ui`) for retained remote data. Loading and revalidation decisions belong in Effect UI components. Every `effect/ui` module is unstable; `packages/web/tsconfig.json` allows it under `src/`.
- Style the web app with Panda CSS: `css()` from `#styled-system/css`, with tokens in `packages/web/panda.config.ts`. Do not add global CSS rules to `src/styles.css`; it only declares Panda's layers.
- Add a workspace package only for a real reusable or independently owned boundary.
- Sentry lives at the web edges: the browser platform module and the website Worker entry. The model and the `KikuWorker` never import Sentry.
- The website Worker rate limit fails open when its binding is missing or throws.
- Use only `tsrs` and `effect-tsgo` for diagnostics. `effect-tsgo` uses the pinned TypeScript 7 binary; `vp lint` runs its type-aware rules through the `tsrs` that Vite+ bundles. Never run `tsc` or `tsgo` directly, or `vp lint --type-check`; do not turn on `typeCheck` in `vite.config.ts`.
- Effect diagnostics run in `pnpm typecheck`. `vp lint` stays on Vite+'s tsrs backend, so do not patch Oxlint.

## Commands

- `pnpm dev` runs the default Alchemy stack.
- `pnpm check` runs Vite+ formatting, lint, and configured checks.
- `pnpm typecheck`, `pnpm test`, and `pnpm build` run through Turbo.
- `.agents/setup` prepares a fresh orb: Node 26, pnpm 12, `.env`, and dependencies.
- `.agents/resume` repairs the hooks and `.env` after an orb wakes. It does not install dependencies.
- `pnpm deploy` changes Cloudflare infrastructure. Do not run it without explicit approval. A push to `main` deploys through CI once every check passes.

See `docs/architecture.md` and `docs/tooling.md` before changing workspace boundaries or tool ownership. `docs/guardrails.md` lists the rules this repository enforces and the check behind each one. `docs/deploy.md` covers deployment, and `docs/production.md` covers the launch baseline.

<!-- BEGIN:turborepo-agent-rules -->

# This is NOT the Turborepo you know

Turborepo configuration, task behavior, and CLI commands can vary between installed versions and may differ from your training data. Resolve the `turbo` package from this file's directory or relevant workspace; in monorepos, it may not be visible from the repository root. For example, run `node -p "require.resolve('turbo/package.json')"` from a workspace that depends on `turbo`.

Read `docs/README.md` inside that installed package first, then read the relevant pages from its `docs/` directory before changing Turborepo configuration or commands. Heed deprecation notices. These bundled docs match the installed package version and are available without network access.

This block is written and re-added by `turbo` before repository-scoped commands when an AI agent is detected. In the Turborepo source repository, its template is defined in `crates/turborepo-cli/src/cli/agent_guidance.rs`. Removing the managed block while updates are enabled means a later qualifying invocation will add it again. Set `"agentGuidance": false` in the root `turbo.json` or `turbo.jsonc` to opt out; this does not remove an existing block. Keep the block committed with your work to avoid an uncommitted change on the next agent invocation.
<!-- END:turborepo-agent-rules -->
