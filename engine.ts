import benchmarks from "@/config/benchmarks.json";
import {
  AudienceMixItem,
  ConfidenceAssessment,
  EstimatorInput,
  EstimatorResult,
  FormatBreakdown,
  MoneyRange,
  ScenarioTotals,
  SpeculativeResult,
  TraceItem,
  YppEvaluation,
} from "./types";
import { evaluateYppEligibility } from "./ypp";

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function clampNonNegative(n: number): number {
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function normalizeAudienceMix(mix: AudienceMixItem[]): AudienceMixItem[] {
  const valid = mix.filter((m) => m.share > 0 && Number.isFinite(m.share));
  if (valid.length === 0) {
    return [{ country: "GLOBAL_AVG", share: 1 }];
  }
  const sum = valid.reduce((acc, m) => acc + m.share, 0);
  return valid.map((m) => ({ country: m.country, share: m.share / sum }));
}

function toMoneyRange(lowUsd: number, midUsd: number, highUsd: number, fx: number): MoneyRange {
  const safeMid = clampNonNegative(midUsd);
  const safeLow = Math.min(safeMid, clampNonNegative(lowUsd));
  const safeHigh = Math.max(safeMid, clampNonNegative(highUsd));
  return {
    lowUsd: safeLow,
    midUsd: safeMid,
    highUsd: safeHigh,
    lowInr: safeLow * fx,
    midInr: safeMid * fx,
    highInr: safeHigh * fx,
  };
}

function getViewsWideningPct(input: EstimatorInput): number {
  const override = input.overrides?.rangeAdjustments?.viewsWideningPct;
  if (override !== undefined && Number.isFinite(override) && override >= 0) {
    return override;
  }
  switch (input.viewMethod) {
    case "manual":
    case "owner_analytics":
      return 0;
    case "snapshot_30d":
      return benchmarks.rangeAdjustments.viewsSnapshotWideningPct.value;
    case "fallback_recent":
      return benchmarks.rangeAdjustments.viewsFallbackWideningPct.value;
  }
}

function computeLongFormGeoMultiplier(mix: AudienceMixItem[]): {
  multiplier: number;
  usesCpmProxy: boolean;
  cpmProxyShare: number;
} {
  let multiplier = 0;
  let cpmProxyShare = 0;
  for (const item of mix) {
    const market = benchmarks.countries.markets[item.country];
    multiplier += item.share * market.longFormMultiplier;
    if (market.isCpmProxy) {
      cpmProxyShare += item.share;
    }
  }
  return { multiplier, usesCpmProxy: cpmProxyShare > 0, cpmProxyShare };
}

function computeDirectShortsRpm(mix: AudienceMixItem[]): number {
  let rpm = 0;
  for (const item of mix) {
    const market = benchmarks.countries.markets[item.country];
    rpm += item.share * market.shortsRpmUsd;
  }
  return rpm;
}

function buildSpeculativeResult(input: EstimatorInput, fx: number): SpeculativeResult {
  const spec = input.speculative;
  const disclaimer =
    "Speculative non-ad estimate (off by default). Sponsorships, memberships, affiliates, and merch vary drastically by creator and are never included in Ad & Premium RPM.";
  if (!spec || !spec.enabled) {
    return {
      enabled: false,
      sponsorshipUsd: 0,
      membershipsUsd: 0,
      affiliateAndMerchUsd: 0,
      totalUsd: 0,
      totalInr: 0,
      disclaimer,
    };
  }
  const sponsorCpm = clampNonNegative(spec.sponsorCpmUsd ?? 0);
  const sponsorShare = Math.min(1, clampNonNegative(spec.sponsoredViewShare ?? 0));
  const sponsorshipUsd = (clampNonNegative(input.views.longForm) / 1000) * sponsorCpm * sponsorShare;
  const membershipsUsd =
    clampNonNegative(spec.paidMembersCount ?? 0) * clampNonNegative(spec.memberNetUsd ?? 0);
  const affiliateAndMerchUsd = clampNonNegative(spec.affiliateAndMerchUsd ?? 0);
  const totalUsd = sponsorshipUsd + membershipsUsd + affiliateAndMerchUsd;
  return {
    enabled: true,
    sponsorshipUsd,
    membershipsUsd,
    affiliateAndMerchUsd,
    totalUsd,
    totalInr: totalUsd * fx,
    disclaimer,
  };
}

function computeScenario(
  input: EstimatorInput,
  mix: AudienceMixItem[],
  ypp: YppEvaluation,
  applyCountry: boolean,
  fx: number
): ScenarioTotals {
  const monthIdx = Math.min(12, Math.max(1, Math.round(input.month)));
  const monthKey = String(monthIdx) as keyof typeof benchmarks.seasonality.longForm.monthlyMultipliers;

  const adj = input.overrides?.rangeAdjustments;
  const wKnown =
    adj?.countryWideningKnownMarket ?? benchmarks.rangeAdjustments.countryWideningKnownMarket.value;
  const wProxy =
    adj?.countryWideningCpmProxy ?? benchmarks.rangeAdjustments.countryWideningCpmProxy.value;
  const shortsSpread = adj?.shortsSpreadPct ?? benchmarks.rangeAdjustments.shortsSpreadPct.value;
  const knownBand = adj?.knownRpmBandPct ?? benchmarks.rangeAdjustments.knownRpmBandPct.value;
  const viewsWidening = getViewsWideningPct(input);

  const { multiplier: rawGeoMult, usesCpmProxy, cpmProxyShare } = computeLongFormGeoMultiplier(mix);
  const geoMult = applyCountry ? rawGeoMult : 1.0;
  const countryWidening = applyCountry
    ? (1 - cpmProxyShare) * wKnown + cpmProxyShare * wProxy
    : 0;

  const videoLengthMult =
    input.overrides?.videoLengthMultiplier && input.overrides.videoLengthMultiplier > 0
      ? input.overrides.videoLengthMultiplier
      : 1.0;

  const monetizedShareEnabled = Boolean(input.overrides?.enableMonetizedShareAdjustment);
  const monetizedShareMult =
    monetizedShareEnabled &&
    input.overrides?.monetizedShare !== undefined &&
    input.overrides.monetizedShare > 0
      ? input.overrides.monetizedShare / benchmarks.longFormNiches.medianMonetizedViewShare
      : 1.0;

  const knownEnabled = Boolean(input.knownRpm?.enabled);

  // --- 1. LONG-FORM (AIR P25 / Median / P75, or "I know my RPM") ---
  const longViews = clampNonNegative(input.views.longForm);
  const nicheData = benchmarks.longFormNiches.niches[input.niche];
  const longSeasonMult = benchmarks.seasonality.longForm.monthlyMultipliers[monthKey];

  const useKnownLong =
    knownEnabled &&
    input.knownRpm?.longFormUsd !== undefined &&
    input.knownRpm?.longFormUsd !== null &&
    input.knownRpm.longFormUsd >= 0;

  let longForm: FormatBreakdown;
  if (useKnownLong) {
    const r = input.knownRpm!.longFormUsd!;
    const totalW = knownBand + viewsWidening;
    const effLow = r / (1 + totalW);
    const effMid = r;
    const effHigh = r * (1 + totalW);
    longForm = {
      format: "longForm",
      views: longViews,
      usedKnownRpm: true,
      baseLowRpmUsd: r,
      baseMidRpmUsd: r,
      baseHighRpmUsd: r,
      geoMultiplier: 1.0,
      seasonMultiplier: 1.0,
      videoLengthMultiplier: 1.0,
      monetizedShareMultiplier: 1.0,
      wideningFactor: 1 + totalW,
      effectiveLowRpmUsd: effLow,
      effectiveMidRpmUsd: effMid,
      effectiveHighRpmUsd: effHigh,
      revenue: toMoneyRange(
        (longViews / 1000) * effLow,
        (longViews / 1000) * effMid,
        (longViews / 1000) * effHigh,
        fx
      ),
      notes: [
        `Uses creator-supplied RPM ($${r.toFixed(2)}), replacing niche benchmark and country adjustment, with a tighter ±${Math.round(totalW * 100)}% band.`,
      ],
    };
  } else {
    const mult = geoMult * longSeasonMult * videoLengthMult * monetizedShareMult;
    const widen = (1 + countryWidening) * (1 + viewsWidening);
    const effLow = (nicheData.p25Usd * mult) / widen;
    const effMid = nicheData.medianRpmUsd * mult;
    const effHigh = nicheData.p75Usd * mult * widen;
    const notes: string[] = [
      `Anchored to AIR Media-Tech P25 ($${nicheData.p25Usd.toFixed(2)}), Median ($${nicheData.medianRpmUsd.toFixed(2)}), and P75 ($${nicheData.p75Usd.toFixed(2)}) — middle half of comparable channels.`,
    ];
    if (applyCountry) {
      notes.push(
        `Country adjustment ON (${geoMult.toFixed(4)}x; range widened by ${Math.round((widen - 1) * 100)}% for unknown AIR geographic baseline${usesCpmProxy ? " and India CPM proxy" : ""}).`
      );
    } else {
      notes.push("Country adjustment OFF (unadjusted AIR niche distribution × seasonality).");
    }
    longForm = {
      format: "longForm",
      views: longViews,
      usedKnownRpm: false,
      baseLowRpmUsd: nicheData.p25Usd,
      baseMidRpmUsd: nicheData.medianRpmUsd,
      baseHighRpmUsd: nicheData.p75Usd,
      geoMultiplier: geoMult,
      seasonMultiplier: longSeasonMult,
      videoLengthMultiplier: videoLengthMult,
      monetizedShareMultiplier: monetizedShareMult,
      wideningFactor: widen,
      effectiveLowRpmUsd: effLow,
      effectiveMidRpmUsd: effMid,
      effectiveHighRpmUsd: effHigh,
      revenue: toMoneyRange(
        (longViews / 1000) * effLow,
        (longViews / 1000) * effMid,
        (longViews / 1000) * effHigh,
        fx
      ),
      notes,
    };
  }

  // --- 2. SHORTS ---
  const shortsViews = clampNonNegative(input.views.shorts);
  const shortsGatedToZero = ypp.shortsPoolEligible === false && shortsViews > 0;
  const useKnownShorts =
    knownEnabled &&
    input.knownRpm?.shortsUsd !== undefined &&
    input.knownRpm?.shortsUsd !== null &&
    input.knownRpm.shortsUsd >= 0;

  let shorts: FormatBreakdown;
  if (useKnownShorts) {
    const r = input.knownRpm!.shortsUsd!;
    const totalW = knownBand + viewsWidening;
    const effLow = r / (1 + totalW);
    const effMid = r;
    const effHigh = r * (1 + totalW);
    shorts = {
      format: "shorts",
      views: shortsViews,
      usedKnownRpm: true,
      baseLowRpmUsd: r,
      baseMidRpmUsd: r,
      baseHighRpmUsd: r,
      geoMultiplier: 1.0,
      seasonMultiplier: 1.0,
      videoLengthMultiplier: 1.0,
      monetizedShareMultiplier: 1.0,
      wideningFactor: 1 + totalW,
      effectiveLowRpmUsd: effLow,
      effectiveMidRpmUsd: effMid,
      effectiveHighRpmUsd: effHigh,
      revenue: shortsGatedToZero
        ? toMoneyRange(0, 0, 0, fx)
        : toMoneyRange(
            (shortsViews / 1000) * effLow,
            (shortsViews / 1000) * effMid,
            (shortsViews / 1000) * effHigh,
            fx
          ),
      notes: [
        `Uses creator-supplied Shorts RPM ($${r.toFixed(3)}) with a tighter ±${Math.round(totalW * 100)}% band.`,
      ],
    };
  } else {
    const isGlobalOnly =
      !applyCountry || (mix.length === 1 && mix[0].country === "GLOBAL_AVG");
    let baseLow: number;
    let baseMid: number;
    let baseHigh: number;
    let widen: number;
    let effLow: number;
    let effMid: number;
    let effHigh: number;
    const notes: string[] = [];

    if (isGlobalOnly) {
      const g = benchmarks.countries.markets.GLOBAL_AVG;
      baseLow = g.shortsLowRpmUsd;
      baseMid = g.shortsRpmUsd;
      baseHigh = g.shortsHighRpmUsd;
      widen = 1 + viewsWidening;
      effLow = baseLow / widen;
      effMid = baseMid;
      effHigh = baseHigh * widen;
      notes.push(
        "Mixed global Shorts: uses AIR Media-Tech's published $150–$250 per 1M views range ($0.15 LOW, $0.20 MID, $0.25 HIGH) — not AIR's P25/P75 middle half."
      );
    } else {
      const directRpm = computeDirectShortsRpm(mix);
      baseLow = directRpm;
      baseMid = directRpm;
      baseHigh = directRpm;
      widen = (1 + shortsSpread) * (1 + viewsWidening);
      effLow = directRpm / widen;
      effMid = directRpm;
      effHigh = directRpm * widen;
      notes.push(
        "Uses AIR Media-Tech direct country-level Shorts RPM (no long-form niche, length, or unverified seasonal multipliers stacked)."
      );
      notes.push(
        `Shorts LOW–HIGH range is an editable ±${Math.round(shortsSpread * 100)}% assumption (not AIR's empirical P25–P75 middle half, which AIR does not publish for Shorts).`
      );
    }
    if (shortsGatedToZero) {
      notes.push(
        "Gated to $0: does not meet the Feb 1, 2027 ongoing Shorts Creator Pool requirement (10M qualified Shorts views in 90 days) or full YPP eligibility."
      );
    }
    shorts = {
      format: "shorts",
      views: shortsViews,
      usedKnownRpm: false,
      baseLowRpmUsd: baseLow,
      baseMidRpmUsd: baseMid,
      baseHighRpmUsd: baseHigh,
      geoMultiplier: 1.0,
      seasonMultiplier: 1.0,
      videoLengthMultiplier: 1.0,
      monetizedShareMultiplier: 1.0,
      wideningFactor: widen,
      effectiveLowRpmUsd: effLow,
      effectiveMidRpmUsd: effMid,
      effectiveHighRpmUsd: effHigh,
      revenue: shortsGatedToZero
        ? toMoneyRange(0, 0, 0, fx)
        : toMoneyRange(
            (shortsViews / 1000) * effLow,
            (shortsViews / 1000) * effMid,
            (shortsViews / 1000) * effHigh,
            fx
          ),
      notes,
    };
  }

  // --- 3. LIVE STREAMS (Gyre niche median + AIR niche P25/P75 relative spread) ---
  const liveViews = clampNonNegative(input.views.live);
  const liveNicheData = benchmarks.liveNiches.niches[input.niche];
  const liveSeasonMult = benchmarks.seasonality.live.monthlyMultipliers[monthKey];
  const useKnownLive =
    knownEnabled &&
    input.knownRpm?.liveUsd !== undefined &&
    input.knownRpm?.liveUsd !== null &&
    input.knownRpm.liveUsd >= 0;

  let live: FormatBreakdown;
  if (useKnownLive) {
    const r = input.knownRpm!.liveUsd!;
    const totalW = knownBand + viewsWidening;
    const effLow = r / (1 + totalW);
    const effMid = r;
    const effHigh = r * (1 + totalW);
    live = {
      format: "live",
      views: liveViews,
      usedKnownRpm: true,
      baseLowRpmUsd: r,
      baseMidRpmUsd: r,
      baseHighRpmUsd: r,
      geoMultiplier: 1.0,
      seasonMultiplier: 1.0,
      videoLengthMultiplier: 1.0,
      monetizedShareMultiplier: 1.0,
      wideningFactor: 1 + totalW,
      effectiveLowRpmUsd: effLow,
      effectiveMidRpmUsd: effMid,
      effectiveHighRpmUsd: effHigh,
      revenue: toMoneyRange(
        (liveViews / 1000) * effLow,
        (liveViews / 1000) * effMid,
        (liveViews / 1000) * effHigh,
        fx
      ),
      notes: [
        `Uses creator-supplied Live RPM ($${r.toFixed(2)}) with a tighter ±${Math.round(totalW * 100)}% band.`,
      ],
    };
  } else {
    const p25Ratio = nicheData.p25Usd / nicheData.medianRpmUsd;
    const p75Ratio = nicheData.p75Usd / nicheData.medianRpmUsd;
    const baseLow = liveNicheData.medianRpmUsd * p25Ratio;
    const baseMid = liveNicheData.medianRpmUsd;
    const baseHigh = liveNicheData.medianRpmUsd * p75Ratio;
    const mult = geoMult * liveSeasonMult * monetizedShareMult;
    const widen = (1 + countryWidening) * (1 + viewsWidening);
    const effLow = (baseLow * mult) / widen;
    const effMid = baseMid * mult;
    const effHigh = baseHigh * mult * widen;
    live = {
      format: "live",
      views: liveViews,
      usedKnownRpm: false,
      baseLowRpmUsd: baseLow,
      baseMidRpmUsd: baseMid,
      baseHighRpmUsd: baseHigh,
      geoMultiplier: geoMult,
      seasonMultiplier: liveSeasonMult,
      videoLengthMultiplier: 1.0,
      monetizedShareMultiplier: monetizedShareMult,
      wideningFactor: widen,
      effectiveLowRpmUsd: effLow,
      effectiveMidRpmUsd: effMid,
      effectiveHighRpmUsd: effHigh,
      revenue: toMoneyRange(
        (liveViews / 1000) * effLow,
        (liveViews / 1000) * effMid,
        (liveViews / 1000) * effHigh,
        fx
      ),
      notes: liveNicheData.smallSample
        ? ["Fewer than 10 streaming channels in Gyre's niche sample — treat as directional."]
        : [],
    };
  }

  // --- ADDITIVE TOTALS (sum LOWs, sum MIDs, sum HIGHs — no quadrature) ---
  const totalLowUsd = longForm.revenue.lowUsd + shorts.revenue.lowUsd + live.revenue.lowUsd;
  const totalMidUsd = longForm.revenue.midUsd + shorts.revenue.midUsd + live.revenue.midUsd;
  const totalHighUsd = longForm.revenue.highUsd + shorts.revenue.highUsd + live.revenue.highUsd;

  return {
    formats: { longForm, shorts, live },
    totalAdAndPremium: toMoneyRange(totalLowUsd, totalMidUsd, totalHighUsd, fx),
  };
}

export function estimateMonthlyRevenue(input: EstimatorInput): EstimatorResult {
  const monthIdx = Math.min(12, Math.max(1, Math.round(input.month)));
  const fx =
    input.overrides?.usdToInrRate && input.overrides.usdToInrRate > 0
      ? input.overrides.usdToInrRate
      : benchmarks.exchangeRate.rate;

  const mix = normalizeAudienceMix(input.audienceMix);
  const ypp = evaluateYppEligibility(input);
  const nicheData = benchmarks.longFormNiches.niches[input.niche];

  const withoutCountryAdjustment = computeScenario(input, mix, ypp, false, fx);
  const withCountryAdjustment = computeScenario(input, mix, ypp, true, fx);
  const active = input.applyCountryAdjustment ? withCountryAdjustment : withoutCountryAdjustment;

  const warnings: string[] = [...ypp.warnings];
  const nicheSmallSampleWarning = nicheData.smallSample
    ? `${nicheData.label} had fewer than 10 channels in AIR Media-Tech's sample — treat this niche benchmark as directional only.`
    : null;
  if (nicheSmallSampleWarning) {
    warnings.push(nicheSmallSampleWarning);
  }

  const { usesCpmProxy, multiplier: rawGeoMult } = computeLongFormGeoMultiplier(mix);
  if (
    input.applyCountryAdjustment &&
    !active.formats.longForm.usedKnownRpm &&
    input.views.longForm > 0 &&
    rawGeoMult > 1.5 &&
    nicheData.medianRpmUsd >= 5
  ) {
    warnings.push(
      `AIR Media-Tech does not disclose the country mix of its ${nicheData.label} sample. Applying a ${rawGeoMult.toFixed(2)}x modeled country multiplier may overstate RPM if that niche sample was already Tier-1 skewed.`
    );
  }

  const usesKnownRpm =
    active.formats.longForm.usedKnownRpm ||
    active.formats.shorts.usedKnownRpm ||
    active.formats.live.usedKnownRpm;

  const hasShorts = input.views.shorts > 0;
  const hasLongOrLive = input.views.longForm > 0 || input.views.live > 0;

  let rangeDescription: string;
  if (usesKnownRpm) {
    rangeDescription = "Tighter range around your known RPM";
  } else if (hasShorts && !hasLongOrLive) {
    rangeDescription =
      "Shorts range is an editable assumption around AIR's country Shorts RPM (not AIR's middle half)";
  } else if (input.applyCountryAdjustment) {
    rangeDescription = hasShorts
      ? "Middle half of comparable channels (AIR P25–P75) widened for country mix + assumed Shorts range"
      : "Middle half of comparable channels (AIR P25–P75), widened for country-mix assumption";
  } else {
    rangeDescription = hasShorts
      ? "Middle half of comparable channels (AIR P25–P75, unadjusted) + assumed Shorts range"
      : "Middle half of comparable channels (AIR P25–P75, unadjusted for audience country)";
  }

  const confidence = computeConfidence(input, nicheData.smallSample, usesCpmProxy, usesKnownRpm);
  const speculative = buildSpeculativeResult(input, fx);

  const trace: TraceItem[] = [
    {
      label: "Validation Status",
      value: benchmarks.meta.validationStatus,
    },
    {
      label: "Exchange Rate (USD -> INR)",
      value: `1 USD = ₹${fx.toFixed(4)} (as of ${benchmarks.exchangeRate.asOf.slice(0, 10)})`,
      sourceUrl: benchmarks.exchangeRate.sourceUrl,
    },
    {
      label: "Long-Form Niche Distribution (AIR P25 / Median / P75)",
      value: `${nicheData.label}: P25 $${nicheData.p25Usd.toFixed(2)} / Median $${nicheData.medianRpmUsd.toFixed(2)} / P75 $${nicheData.p75Usd.toFixed(2)}${nicheData.smallSample ? " (<10 channels — directional)" : ""}`,
      sourceUrl: benchmarks.sources.air2026Stats.url,
    },
    {
      label: "Shorts RPM & Assumed Range",
      value: input.applyCountryAdjustment
        ? `Country-weighted direct Shorts RPM $${active.formats.shorts.baseMidRpmUsd.toFixed(3)}/1k (AIR 274-channel study); LOW–HIGH uses an editable ±${Math.round((input.overrides?.rangeAdjustments?.shortsSpreadPct ?? benchmarks.rangeAdjustments.shortsSpreadPct.value) * 100)}% assumption, not AIR's middle half.`
        : `Global mixed Shorts RPM $0.15/1k (lower bound of AIR's $150–$250 per 1M mixed global Shorts views); LOW–HIGH uses an editable assumption, not AIR's middle half.`,
      sourceUrl: benchmarks.sources.air2026Shorts.url,
      isJudgmentCall: true,
    },
    {
      label: "Country Adjustment (Optional Assumption)",
      value: input.applyCountryAdjustment
        ? `ON — ${rawGeoMult.toFixed(4)}x using Dynamoi modeled estimates (retrieved ${benchmarks.sources.dynamoi2026Country.retrievedDate})${usesCpmProxy ? " + AIR India/US CPM proxy" : ""}; range widened by ${Math.round((active.formats.longForm.wideningFactor - 1) * 100)}%.`
        : "OFF — showing unadjusted AIR niche middle-half distribution.",
      sourceUrl: benchmarks.sources.dynamoi2026Country.url,
      isJudgmentCall: input.applyCountryAdjustment,
    },
    {
      label: "Format Aggregation Rule",
      value: "Additive (Total LOW = sum of format LOWs; Total HIGH = sum of format HIGHs; no quadrature).",
    },
  ];

  return {
    channelLabel: input.channelLabel?.trim() || "Manual Channel Estimate",
    periodLabel: `${MONTH_NAMES[monthIdx - 1]} ${input.year}`,
    viewMethod: input.viewMethod,
    rangeDescription,
    validationNotice: benchmarks.meta.validationStatus,
    nicheSmallSampleWarning,
    countryAdjustmentApplied: input.applyCountryAdjustment,
    exchangeRate: {
      usdToInr: fx,
      asOf: benchmarks.exchangeRate.asOf,
      sourceUrl: benchmarks.exchangeRate.sourceUrl,
    },
    ypp,
    confidence,
    formats: active.formats,
    totalAdAndPremium: active.totalAdAndPremium,
    comparison: {
      withoutCountryAdjustment,
      withCountryAdjustment,
    },
    speculative,
    trace,
    warnings,
  };
}

function computeConfidence(
  input: EstimatorInput,
  smallSample: boolean,
  usesCpmProxy: boolean,
  usesKnownRpm: boolean
): ConfidenceAssessment {
  let score = 70;
  const reasons: string[] = [];

  if (input.viewMethod === "owner_analytics") {
    score = 95;
    reasons.push("Owner mode: views and revenue measured directly via YouTube Analytics API.");
  } else if (usesKnownRpm && input.viewMethod === "manual") {
    score = 82;
    reasons.push("Creator-supplied RPM ('I know my RPM') replaces niche and country assumptions.");
  } else if (input.viewMethod === "snapshot_30d") {
    score = 68;
    reasons.push("Monthly views measured from stored ~30-day snapshots.");
  } else if (input.viewMethod === "manual") {
    score = 58;
    reasons.push("Manual views entered by user; RPM is based on AIR Media-Tech P25–P75 benchmarks.");
  } else {
    score = 32;
    reasons.push("Low confidence: monthly views estimated from recent uploads without 30-day snapshots.");
  }

  if (!usesKnownRpm) {
    if (smallSample) {
      score -= 12;
      reasons.push("Selected niche had fewer than 10 channels in AIR Media-Tech's sample.");
    }
    if (input.applyCountryAdjustment) {
      score -= 6;
      reasons.push(
        "Country adjustment is an assumption based on Dynamoi modeled estimates (AIR's sample country mix is unknown)."
      );
      if (usesCpmProxy && input.views.longForm > 0) {
        score -= 8;
        reasons.push("India long-form index uses an advertiser CPM ratio proxy rather than direct country RPM.");
      }
    }
  }

  const clamped = Math.max(10, Math.min(98, score));
  const level = clamped >= 75 ? "high" : clamped >= 50 ? "medium" : "low";
  return { level, score: clamped, reasons };
}
