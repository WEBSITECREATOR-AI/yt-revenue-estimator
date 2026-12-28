# YouTube Monthly Revenue Estimator (Stage 1 — Manual Mode)

Independent monthly YouTube Ad & Premium revenue estimator showing **LOW**, **MID**, and **HIGH** estimates in **INR** (default) or **USD**, with transparent benchmarks, editable assumptions, and date-aware YouTube Partner Program (YPP) rules.

## Requirements

- **Node.js 22 LTS (`>=22.12.0`) or Node.js 24 LTS** (enforced via `engines.node` in `package.json`)
- **npm** (bundled with Node.js)

No API keys or database are needed for Stage 1.

## Setup & Run

```bash
cd yt-revenue-estimator
npm install
npm test
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

To run a production build locally:

```bash
npm run build
npm run start
```

## Editing Benchmarks & Assumptions

All RPM benchmarks, seasonality curves, YPP thresholds, widening assumptions, and the USD/INR exchange rate live in `src/config/benchmarks.json` with direct source URLs and retrieval dates.

## Current Limitations (Stage 1)

- **Independent estimate — not validated against actual earnings:** Other channels' real revenue is private, and this model has not yet been calibrated against real creator YouTube Studio earnings.
- **Manual Mode only:** YouTube Data API v3 channel lookup (Stage 2), PostgreSQL 30-day view-count snapshots (Stage 3), and Google OAuth Owner Mode via YouTube Analytics API (Stage 4) are not yet built.
- **API benchmark-mixing policy unconfirmed:** Mixing YouTube Data API data with external RPM benchmarks is treated as unconfirmed under YouTube's Derived Metrics Policy until verified directly.
- **Benchmark gaps:** AIR Media-Tech does not publish the audience-country mix or video-length baseline of its 300-channel sample, nor per-country P25/P75 for Shorts. Country adjustment is therefore an explicit assumption that widens the range (and India long-form uses an AIR advertiser CPM proxy because India is absent from Dynamoi's 81 markets).
- **Static exchange rate:** The USD/INR rate (`1 USD = ₹93.3460`, Dec 28, 2026) is stored in `src/config/benchmarks.json` and does not auto-refresh.
- **Browser print-to-PDF:** PDF export uses the browser's print dialog (`window.print()`) with print styles rather than a server-generated PDF.
