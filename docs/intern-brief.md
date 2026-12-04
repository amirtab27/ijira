# Intern brief: testing, then single sign-on

Welcome to iJIRA, Integra's internal work tracker modelled on Jira Cloud. Your work has two parts:
first a week of testing to learn the app, then building single sign-on (SSO) with Microsoft Entra ID.

Start by reading:
1. CONTRIBUTING.md: how we work together without merge conflicts.
2. The functional overview doc (link from Amirta): what the app does.
3. docs/RUN.md: running it locally.
4. docs/DEMO.md: the demo path through every feature.

## Part 1: testing (first week)

**Where:** the test site https://ijira.vercel.app (demo data only).
Sign in as asha.rao (site admin), priya.nair (space admin), ravi.menon (member) or grace.liu (viewer). The password for all is `ijira-demo-pass1`.
The first page after a quiet spell can take up to a minute: the free server sleeps.

**What to do:**
1. Walk through docs/DEMO.md step by step as each user. Note anything broken, confusing or ugly.
2. Then explore freely: boards, sprints, search and the query language, time tracking, reports, dashboards, admin settings.
3. Try to break things: empty fields, very long text, a viewer trying to edit, two browsers changing the same item.
4. Check layouts at different window sizes, and in a second browser (Edge or Safari).

**Log each problem as a GitHub Issue** on amirtab27/ijira, one per problem:

```
Title: <where> - <what goes wrong>, e.g. "Backlog - dragging to Sprint 4 drops into Sprint 3"
User: priya.nair
Steps: 1. ... 2. ... 3. ...
Expected: ...
Actual: ...
Severity: S1 blocks work / S2 major / S3 minor / S4 cosmetic
Screenshot: (attach)
```

Search the issues first so you don't log the same thing twice. Known limits are listed in the overview doc; don't log those.

## Part 2: single sign-on with Microsoft Entra ID

**Goal:** people sign in with their Integra Microsoft account instead of an iJIRA password.

**Where the code goes** (see CONTRIBUTING.md): a new `server/src/sso/` module, using the existing session service in `server/src/auth/` to create the session after a successful sign-in. The sign-in page is `client/src/pages/SignIn.tsx`. Use migrations `0030` to `0039`.

**Suggested approach:** OpenID Connect authorization-code flow with PKCE against Entra ID. Use a maintained library (for example `openid-client`); never hand-roll token checks. The callback validates the ID token, finds the iJIRA user and starts a normal iJIRA session, so the rest of the app is unchanged.

**Before writing SSO code, these need decisions from the product owner** (write your proposal in docs/sso.md and ask):
1. **Matching people:** match an Entra account to an iJIRA user by email, or store the Entra object ID on first sign-in?
2. **New people:** does a first SSO sign-in create an account automatically, or must an admin create it first?
3. **Passwords:** keep password sign-in alongside SSO (for example for admins or as a fallback), or switch it off once SSO works?
4. **Who can use it:** everyone in the Integra tenant, or only a group?

**You will also need** someone at Integra with Entra ID admin rights to register the app, give you a client ID, tenant ID and client secret, and set the redirect address. Ask Amirta to arrange this early, as it can take days. Never commit the client secret.

**Done means:**
- "Sign in with Microsoft" works locally and on the test site.
- Sign-out works. A deactivated iJIRA user cannot sign in through SSO.
- Tests cover the callback: a valid token, an invalid or expired one, an unknown person, and a deactivated person.
- docs/RUN.md lists the new settings, and docs/sso.md explains the design.
