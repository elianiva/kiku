# Guardrails

These are the rules Kiku keeps, and how each one is checked. Change a rule and its check in the same commit.

| Concern          | Rule                                                                                                                                                         | Check                                                          |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------- |
| Pure model       | `packages/domain` holds no host code: no Cloudflare, Sentry, or Worker types. Host adapters implement its ports in `packages/server`.                        | Its dependencies in `package.json` and review                  |
| Browser boundary | `packages/web` imports `@kiku/domain`, never `@kiku/server` or an Alchemy or Cloudflare adapter. The website Worker entry may import `@sentry/cloudflare`.   | `packages/web/package.json` and review                         |
| Authorization    | Every command decides who may send it in `decide`, and every owner-only view checks in `validate`.                                                           | `packages/domain/test/Kiku.story.test.ts`                      |
| Library store    | The D1 store answers every read the way the in-memory store does, so a story proves what production serves.                                                  | `packages/server/test/D1LibraryStore.test.ts`                  |
| ListenBrainz     | Paths, the `Token` header, and the JSON bodies match ListenBrainz, so a scrobbler needs only the base URL.                                                   | `packages/server/test/ListenBrainz.test.ts`                    |
| Unstable APIs    | Unstable Effect APIs are allowed only in the files a tsconfig override names.                                                                                | `effect-tsgo diagnostics --strict` in `pnpm typecheck`         |
| Routing          | The API paths have one definition.                                                                                                                           | `packages/domain/src/Paths.ts`                                 |
| API surface      | The `KikuWorker` has no public URL. Access guards the hostname, except the ListenBrainz path.                                                                | `workersDev: false` and `OwnerAccess` in `packages/server/src` |
| Rate limits      | The website Worker limits each IP and fails open when the limiter is missing or down.                                                                        | `packages/web/src/worker.test.ts`                              |
| Dependencies     | Effect has one version. TypeScript 7 is installed only for `effect-tsgo`; `tsrs` and `effect-tsgo` are the only type checkers, and Vite+ is the only linter. | `package.json`, `pnpm-workspace.yaml`, and review              |
| Deploy           | Deployment changes Cloudflare infrastructure. CI deploys `main` only after every check passes; `pnpm deploy` is not part of routine verification.            | The `deploy` job in `.github/workflows/ci.yml`                 |

## Unstable API allowances

`effect-tsgo diagnostics` fails typecheck when code calls an Effect API marked `@stability unstable`. A tsconfig override grants the exception per file:

- `packages/domain` allows `effect/rpc` in `src/*.middleware.ts`, where the session middlewares are declared, and `@effect/vitest` in its tests.
- `packages/server` allows `effect/crypto`, `effect/http`, `effect/http-api`, and `effect/jose` for the Access check and the ListenBrainz API, and `@effect/vitest` in its tests.
- `packages/web` allows `effect/ui` and `effect/reactivity` in all of `src/`, because every `effect/ui` module is unstable. It allows `effect/http` and `effect/socket` in `src/platform/**/*.ts` and `src/entry.ts`, where the Api connection lives.

Add an allowance only when the unstable call is the point of the file, and keep the pattern narrow.

## Review checklist

- Does a new write go through a command, and does its `decide` check the actor?
- Does a new read that only the owner may see declare `OwnerSession` and check in `validate`?
- Does a new store method have the same answer in `MemoryLibraryStore` and `D1LibraryStore`?
- Does a ListenBrainz change keep the wire shape clients expect?
- Did you edit an allowlist, and is the new entry as narrow as the code needs?
- Do `pnpm check`, `pnpm typecheck`, `pnpm test`, and `pnpm build` pass?
