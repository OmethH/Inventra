# Inventra — Power World equipment inventory

Vue 3 + TypeScript + Vuetify, talking directly to Firebase (Auth and Firestore; runs on the free Spark plan, photos are stored compressed in Firestore). There is no backend server: Firestore security rules are the trusted layer. Project rules: [CLAUDE.md](CLAUDE.md). Design log: [docs/DECISIONS.md](docs/DECISIONS.md).

## One-time Firebase setup (dev project)

1. In the [Firebase console](https://console.firebase.google.com) create a project named **inventra-dev**.
2. **Build > Authentication > Get started**, enable **Email/Password**.
3. **Build > Firestore Database > Create database**, production mode, location `asia-south1` (Mumbai). Do this before the first deploy, or the CLI creates it in the US and the location cannot be changed.
4. **Project settings > Your apps > Add app > Web**. Copy the config values into `.env.local` (see `.env.example`).
5. **Project settings > Service accounts > Generate new private key**. Save it as `.secrets/service-account.json` (gitignored, never commit it).

Use a separate project for production later. Local dev must never point at production.

## Run

```sh
npm install
npx firebase login          # once
npm run deploy:rules        # push firestore.rules, indexes and storage.rules to the dev project
npm run seed                # demo data, dev project only
npm run dev                 # http://localhost:5173
```

Demo logins (password `Passw0rd!`): `super@pw.test`, `admin@pw.test`, `approver@pw.test`, `manager@pw.test` (Branch 1 and 2), `tech@pw.test`.

## Checks

`npm run typecheck`, `npm run lint`, `npm test`. CI runs all three on every pull request.

`npm run test:e2e` runs the real service code (transfers, import) against the dev project as the demo admin, using throw-away fixtures it cleans up.

`npm run check:rules` checks the deployed Firestore rules against the dev project as each demo user (run after `npm run deploy:rules`).

## Deploy

`npm run deploy` builds the app and deploys hosting, rules and indexes to the project in `.firebaserc`.
