# Contributing to iJIRA

Two people work on this repository at the same time. These rules keep you out of each other's way.
Read docs/RUN.md to get the app running locally.

## Who owns what

| Area | Owner |
|------|-------|
| Single sign-on (SSO): new `server/src/sso/`, `server/src/auth/`, `client/src/pages/SignIn.tsx` and `AuthCard.*` | Intern |
| Everything else in `server/` and `client/` | Amirta |
| `docs/DECISIONS.md`, `docs/PLAN.md`, `docs/HANDOFF.md`, `docs/BACKLOG.md` | Amirta |
| `docs/sso.md` (SSO design notes) | Intern |

Need a change in an area you don't own? Ask the owner, or open a small separate pull request they review.

## Branches and pull requests

1. Never commit to `main` directly. Create a branch per change: `sso/<short-name>`, `test/<short-name>`, `feat/<short-name>`, `fix/<short-name>`.
2. Keep branches short: merge within a few days. Rebase on `main` at least daily: `git fetch && git rebase origin/main`.
3. Open a pull request. The other person reviews it. Merge only when the checks below pass.
4. Before opening a pull request, run:
   - `npm test` (server tests; needs the local database, see docs/RUN.md)
   - `npm test -w client`
   - `npm run build -w client`
   - `npm run openapi:check` and `npm run gen:check -w client`, if you changed the API

## Shared files: the rules

- **Database migrations** (`server/migrations/`): numbers are reserved per person so names never clash. Amirta: `0019` to `0029`. Intern: `0030` to `0039`. Migrations are forward-only; never edit one that is merged.
- **API description** (`docs/api/openapi.yaml`, `client/src/api/schema.d.ts`): never fix a conflict in these by hand. Take `main`'s version, then run `npm run openapi` and `npm run gen -w client` to rebuild them from the code.
- **Text strings** (`client/src/i18n/en-US.json`): the intern adds strings only under keys starting `sso.`, kept together in one block.
- **Wiring files** (`server/src/app.module.ts`, `client/src/App.tsx`): add your module or route in one small pull request, merged early. After that, avoid touching them.
- **`package-lock.json`**: never hand-merge. Take `main`'s version, then run `npm install`.
- **Secrets**: never commit `.env` files, connection strings, client secrets or tokens. Put new settings in `.env.example` with a placeholder and document them in docs/RUN.md.

## Reporting defects

Log defects as **GitHub Issues** (not in docs/DEFECTS.md, which the automated tester edits). Use the template in docs/intern-brief.md.

## Product questions

Product behaviour is decided by the product owner (Amirta), not by whoever writes the code. If the spec or docs/DECISIONS.md doesn't answer a question, ask, and don't guess.
