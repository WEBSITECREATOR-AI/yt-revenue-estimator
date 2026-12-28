import { CurrencyCode, EstimatorResult } from "@/lib/estimator/types";

export function formatMoney(usd: number, inr: number, currency: CurrencyCode): string {
  if (currency === "INR") {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 0,
    }).format(inr);
  }
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: usd < 100 ? 2 : 0,
    maximumFractionDigits: usd < 100 ? 2 : 0,
  }).format(usd);
}

export function exportEstimateToCsv(result: EstimatorResult, currency: CurrencyCode): void {
  const rows: string[][] = [
    ["Field", "Value"],
    ["Channel", result.channelLabel],
    ["Period", result.periodLabel],
    ["View Method", result.viewMethod],
    ["Validation Status", result.validationNotice],
    ["Range Definition", result.rangeDescription],
    ["Country Adjustment Applied", result.countryAdjustmentApplied ? "Yes" : "No"],
    ["Display Currency", currency],
    ["Exchange Rate (USD -> INR)", `${result.exchangeRate.usdToInr} (${result.exchangeRate.asOf.slice(0, 10)})`],
    ["YPP Estimated Tier", result.ypp.tier],
    ["Shorts Creator Pool Eligible", String(result.ypp.shortsPoolEligible)],
    ["Total Ad & Premium LOW (USD)", result.totalAdAndPremium.lowUsd.toFixed(2)],
    ["Total Ad & Premium MID (USD)", result.totalAdAndPremium.midUsd.toFixed(2)],
    ["Total Ad & Premium HIGH (USD)", result.totalAdAndPremium.highUsd.toFixed(2)],
    ["Total Ad & Premium LOW (INR)", Math.round(result.totalAdAndPremium.lowInr).toString()],
    ["Total Ad & Premium MID (INR)", Math.round(result.totalAdAndPremium.midInr).toString()],
    ["Total Ad & Premium HIGH (INR)", Math.round(result.totalAdAndPremium.highInr).toString()],
    ["Long-Form Views", String(result.formats.longForm.views)],
    ["Long-Form Effective MID RPM (USD)", result.formats.longForm.effectiveMidRpmUsd.toFixed(4)],
    ["Long-Form MID (USD)", result.formats.longForm.revenue.midUsd.toFixed(2)],
    ["Shorts Views", String(result.formats.shorts.views)],
    ["Shorts Effective MID RPM (USD)", result.formats.shorts.effectiveMidRpmUsd.toFixed(4)],
    ["Shorts MID (USD)", result.formats.shorts.revenue.midUsd.toFixed(2)],
    ["Live Views", String(result.formats.live.views)],
    ["Live Effective MID RPM (USD)", result.formats.live.effectiveMidRpmUsd.toFixed(4)],
    ["Live MID (USD)", result.formats.live.revenue.midUsd.toFixed(2)],
    ["Speculative Non-Ad Enabled", result.speculative.enabled ? "Yes" : "No"],
    ["Speculative Non-Ad Total (USD)", result.speculative.totalUsd.toFixed(2)],
  ];

  const csv = rows
    .map((r) => r.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(","))
    .join("\n");

  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `yt-estimate-${result.channelLabel.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
