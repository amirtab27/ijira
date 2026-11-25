# QA-6 scripts (Phase 3 reports and dashboards)

Plain Node scripts, not part of `npm run qa`. They need a stack on API port 4130 and web port 5340 with the demo seed, in database `ijira_qa6_test`:

1. `QA_SERVER=worktree node ../scripts/build-server.mjs`, then `echo '{"type":"commonjs"}' > ../.build/worktree/server/package.json`
2. `node mk.mjs` (creates and migrates the database), then `DATABASE_URL=postgres://ijira:ijira@127.0.0.1:5433/ijira_qa6_test node ../.build/worktree/server/dist/seed/seed-cli.js`
3. Start the API (`PORT=4130 NODE_ENV=test COOKIE_SECURE=false DATABASE_URL=... node ../.build/worktree/server/dist/main.js`) and the client (`QA_SERVER=worktree QA_API_PORT=4130 QA_WEB_PORT=5340 node ../../node_modules/vite/bin/vite.js --config ../vite.qa.config.mjs`).

API and hand calculations: `h1.mjs`, `h2.mjs` (figures against SQL), `h3.mjs` (permissions on reports), `d1.mjs` (dashboard permissions and rules), `s1.mjs` (working days, board filter note, banner), `s2.mjs` (units), `s3.mjs` (gadget data permissions). `d1.mjs` and `s3.mjs` change data (they delete group 1, add a person to a group): reseed afterwards. Browser: `u1` to `u12` (Chrome, 1440x900 by default; pass width and height).
