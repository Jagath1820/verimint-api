# VeriMint API

Pure-Numeric App Versioning, Cryptographic Ed25519 Release Passports, Hotfix Carry-Forward Guard & `/about` Drift Radar API — structured to match `dwellentix-api`.

## Quick Start

```bash
cp .env.example .env
npm install
npm run dev
```

The API listens on `http://127.0.0.1:4100` by default (falls back to `.verimint-data.json` if `MONGODB_URI` is unset).

## Scripts

- `npm run dev` — Start development server with `nodemon` + `ts-node`
- `npm run typecheck` — Run `tsc --noEmit`
- `npm run build` — Compile TypeScript to `lib/`
- `npm start` — Run compiled `lib/index.js`
- `npm test` — Run Jest test suite
- `npm run seed` — Seed demo apps (`journey-badging-api` & `journey-ui`)
