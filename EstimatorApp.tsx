"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  Info,
  Moon,
  Plus,
  Printer,
  ShieldAlert,
  Sliders,
  Sparkles,
  Sun,
  Trash2,
} from "lucide-react";
import benchmarks from "@/config/benchmarks.json";
import { estimateMonthlyRevenue } from "@/lib/estimator/engine";
import {
  AudienceMixItem,
  CountryCode,
  CurrencyCode,
  EstimatorInput,
  EstimatorResult,
  NicheId,
  YppMembershipStatus,
} from "@/lib/estimator/types";
import { exportEstimateToCsv, formatMoney } from "@/lib/export";
import { parseRpmInput, parseViewInput, ValidationSeverity } from "@/lib/validation";
import { RevenueChart } from "./RevenueChart";

const MONTHS = [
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

const COUNTRY_OPTIONS: { code: CountryCode; label: string }[] = [
  { code: "IN", label: "India" },
  { code: "US", label: "United States" },
  { code: "UK", label: "United Kingdom" },
  { code: "CA", label: "Canada" },
  { code: "AU", label: "Australia" },
  { code: "DE", label: "Germany" },
  { code: "CH", label: "Switzerland" },
  { code: "KR", label: "South Korea" },
  { code: "ID", label: "Indonesia" },
];

const NICHE_OPTIONS = Object.entries(benchmarks.longFormNiches.niches).map(([id, n]) => ({
  id: id as NicheId,
  label: n.label,
  smallSample: n.smallSample,
}));

const PRESETS: { label: string; apply: () => Partial<EstimatorInput> }[] = [
  {
    label: "Small Indian Tech (Dec 2026)",
    apply: () => ({
      channelLabel: "Small Indian Tech Channel",
      month: 12,
      year: 2026,
      niche: "gadgets_tech",
      views: { longForm: 80_000, shorts: 0, live: 0 },
      applyCountryAdjustment: true,
      audienceMix: [
        { country: "IN", share: 0.9 },
        { country: "US", share: 0.1 },
      ],
      knownRpm: { enabled: false, longFormUsd: null, shortsUsd: null },
    }),
  },
  {
    label: "Mid-Size US Tech (Jan 2027)",
    apply: () => ({
      channelLabel: "Mid-Size US Tech Channel",
      month: 1,
      year: 2027,
      niche: "gadgets_tech",
      views: { longForm: 500_000, shorts: 0, live: 0 },
      applyCountryAdjustment: true,
      audienceMix: [
        { country: "US", share: 0.7 },
        { country: "UK", share: 0.15 },
        { country: "CA", share: 0.15 },
      ],
      knownRpm: { enabled: false, longFormUsd: null, shortsUsd: null },
    }),
  },
  {
    label: "Shorts-Heavy Ent. (Mar 2027)",
    apply: () => ({
      channelLabel: "Shorts-Heavy Entertainment",
      month: 3,
      year: 2027,
      niche: "entertainment",
      views: { longForm: 100_000, shorts: 12_000_000, live: 0 },
      applyCountryAdjustment: true,
      audienceMix: [
        { country: "US", share: 0.5 },
        { country: "IN", share: 0.5 },
      ],
      knownRpm: { enabled: false, longFormUsd: null, shortsUsd: null },
      ypp: {
        subscribers: 250_000,
        watchHours365d: 25_000,
        shortsViews90d: 36_000_000,
        membershipStatus: "existing_member",
        acceptedUpdatedTerms: true,
      },
    }),
  },
];

export function EstimatorApp() {
  const [darkMode, setDarkMode] = useState(false);
  const [currency, setCurrency] = useState<CurrencyCode>("INR");

  // Main simple inputs
  const [channelLabel, setChannelLabel] = useState("Small Indian Tech Channel");
  const [month, setMonth] = useState(12);
  const [year, setYear] = useState(2026);
  const [niche, setNiche] = useState<NicheId>("gadgets_tech");
  const [longFormViewsInput, setLongFormViewsInput] = useState("80000");
  const [shortsViewsInput, setShortsViewsInput] = useState("0");
  const [liveViewsInput, setLiveViewsInput] = useState("0");

  // Audience country mix (separate from display currency; ON by default when mix is present)
  const [applyCountryAdjustment, setApplyCountryAdjustment] = useState(true);
  const [audienceMix, setAudienceMix] = useState<AudienceMixItem[]>([
    { country: "IN", share: 0.9 },
    { country: "US", share: 0.1 },
  ]);

  // Prominent "I know my RPM" mode (entered separately for long-form and Shorts, in USD)
  const [knownRpmEnabled, setKnownRpmEnabled] = useState(false);
  const [knownLongRpmUsd, setKnownLongRpmUsd] = useState<string>("");
  const [knownShortsRpmUsd, setKnownShortsRpmUsd] = useState<string>("");

  // Collapsible sections (all collapsed by default to keep main screen simple)
  const [showHowCalc, setShowHowCalc] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showSources, setShowSources] = useState(false);

  // Advanced / YPP / editable assumptions
  const [yppStatus, setYppStatus] = useState<YppMembershipStatus>("unknown");
  const [subs, setSubs] = useState<string>("");
  const [watchHours365d, setWatchHours365d] = useState<string>("");
  const [shortsViews90d, setShortsViews90d] = useState<string>("");
  const [acceptedTerms, setAcceptedTerms] = useState(true);

  const [enableMonetizedOverride, setEnableMonetizedOverride] = useState(false);
  const [monetizedSharePct, setMonetizedSharePct] = useState(53);
  const [videoLengthMult, setVideoLengthMult] = useState(1.0);

  const [countryWidenKnown, setCountryWidenKnown] = useState(15);
  const [countryWidenProxy, setCountryWidenProxy] = useState(25);
  const [shortsSpreadPct, setShortsSpreadPct] = useState(30);
  const [knownBandPct, setKnownBandPct] = useState(10);

  // Speculative streams (off by default)
  const [specEnabled, setSpecEnabled] = useState(false);
  const [sponsorCpm, setSponsorCpm] = useState(15);
  const [sponsorSharePct, setSponsorSharePct] = useState(25);
  const [paidMembers, setPaidMembers] = useState(0);
  const [memberNetUsd, setMemberNetUsd] = useState(2.5);
  const [affiliateMerchUsd, setAffiliateMerchUsd] = useState(0);

  // Compare up to 3 channels
  const [compared, setCompared] = useState<EstimatorResult[]>([]);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", darkMode);
  }, [darkMode]);

  const longFormValidation = useMemo(
    () => parseViewInput(longFormViewsInput, "Long-form views"),
    [longFormViewsInput]
  );
  const shortsValidation = useMemo(
    () => parseViewInput(shortsViewsInput, "Shorts views"),
    [shortsViewsInput]
  );
  const liveValidation = useMemo(
    () => parseViewInput(liveViewsInput, "Live views"),
    [liveViewsInput]
  );
  const longRpmValidation = useMemo(
    () => parseRpmInput(knownLongRpmUsd, "longForm"),
    [knownLongRpmUsd]
  );
  const shortsRpmValidation = useMemo(
    () => parseRpmInput(knownShortsRpmUsd, "shorts"),
    [knownShortsRpmUsd]
  );
  const totalParsedViews =
    longFormValidation.value + shortsValidation.value + liveValidation.value;

  const input: EstimatorInput = useMemo(() => {
    const parsedLongRpm = longRpmValidation.value;
    const parsedShortsRpm = shortsRpmValidation.value;

    return {
      channelLabel,
      month,
      year,
      niche,
      viewMethod: "manual",
      views: {
        longForm: longFormValidation.value,
        shorts: shortsValidation.value,
        live: liveValidation.value,
      },
      applyCountryAdjustment,
      audienceMix,
      knownRpm: {
        enabled: knownRpmEnabled,
        longFormUsd: parsedLongRpm,
        shortsUsd: parsedShortsRpm,
      },
      ypp: {
        membershipStatus: yppStatus,
        subscribers: subs.trim() !== "" ? Number(subs) : null,
        watchHours365d: watchHours365d.trim() !== "" ? Number(watchHours365d) : null,
        shortsViews90d: shortsViews90d.trim() !== "" ? Number(shortsViews90d) : null,
        acceptedUpdatedTerms: acceptedTerms,
      },
      overrides: {
        enableMonetizedShareAdjustment: enableMonetizedOverride,
        monetizedShare: monetizedSharePct / 100,
        videoLengthMultiplier: videoLengthMult,
        rangeAdjustments: {
          countryWideningKnownMarket: countryWidenKnown / 100,
          countryWideningCpmProxy: countryWidenProxy / 100,
          shortsSpreadPct: shortsSpreadPct / 100,
          knownRpmBandPct: knownBandPct / 100,
        },
      },
      speculative: {
        enabled: specEnabled,
        sponsorCpmUsd: sponsorCpm,
        sponsoredViewShare: sponsorSharePct / 100,
        paidMembersCount: paidMembers,
        memberNetUsd,
        affiliateAndMerchUsd: affiliateMerchUsd,
      },
    };
  }, [
    channelLabel,
    month,
    year,
    niche,
    longFormValidation.value,
    shortsValidation.value,
    liveValidation.value,
    longRpmValidation.value,
    shortsRpmValidation.value,
    applyCountryAdjustment,
    audienceMix,
    knownRpmEnabled,
    knownLongRpmUsd,
    knownShortsRpmUsd,
    yppStatus,
    subs,
    watchHours365d,
    shortsViews90d,
    acceptedTerms,
    enableMonetizedOverride,
    monetizedSharePct,
    videoLengthMult,
    countryWidenKnown,
    countryWidenProxy,
    shortsSpreadPct,
    knownBandPct,
    specEnabled,
    sponsorCpm,
    sponsorSharePct,
    paidMembers,
    memberNetUsd,
    affiliateMerchUsd,
  ]);

  const result = useMemo(() => estimateMonthlyRevenue(input), [input]);

  const msgClass = (s: ValidationSeverity) =>
    s === "error"
      ? "mt-1 text-[11px] font-medium text-red-600 dark:text-red-400"
      : s === "warning"
      ? "mt-1 text-[11px] font-medium text-amber-600 dark:text-amber-400"
      : "mt-1 text-[11px] text-slate-500 dark:text-slate-400";

  const applyPreset = (p: (typeof PRESETS)[number]) => {
    const data = p.apply();
    if (data.channelLabel !== undefined) setChannelLabel(data.channelLabel);
    if (data.month !== undefined) setMonth(data.month);
    if (data.year !== undefined) setYear(data.year);
    if (data.niche !== undefined) setNiche(data.niche);
    if (data.views) {
      setLongFormViewsInput(String(data.views.longForm));
      setShortsViewsInput(String(data.views.shorts));
      setLiveViewsInput(String(data.views.live));
    }
    if (data.applyCountryAdjustment !== undefined) {
      setApplyCountryAdjustment(data.applyCountryAdjustment);
    }
    if (data.audienceMix) setAudienceMix(data.audienceMix);
    if (data.knownRpm) {
      setKnownRpmEnabled(data.knownRpm.enabled);
      setKnownLongRpmUsd(data.knownRpm.longFormUsd?.toString() ?? "");
      setKnownShortsRpmUsd(data.knownRpm.shortsUsd?.toString() ?? "");
    }
    if (data.ypp) {
      setYppStatus(data.ypp.membershipStatus ?? "unknown");
      setSubs(data.ypp.subscribers?.toString() ?? "");
      setWatchHours365d(data.ypp.watchHours365d?.toString() ?? "");
      setShortsViews90d(data.ypp.shortsViews90d?.toString() ?? "");
      setAcceptedTerms(data.ypp.acceptedUpdatedTerms ?? true);
    } else {
      setYppStatus("unknown");
      setSubs("");
      setWatchHours365d("");
      setShortsViews90d("");
    }
  };

  const updateMixShare = (idx: number, pct: number) => {
    const next = [...audienceMix];
    next[idx] = { ...next[idx], share: Math.max(0, Math.min(100, pct)) / 100 };
    setAudienceMix(next);
  };

  const updateMixCountry = (idx: number, country: CountryCode) => {
    const next = [...audienceMix];
    next[idx] = { ...next[idx], country };
    setAudienceMix(next);
  };

  const addMixRow = () => {
    if (audienceMix.length >= 4) return;
    const used = new Set(audienceMix.map((m) => m.country));
    const nextCountry = COUNTRY_OPTIONS.find((c) => !used.has(c.code))?.code ?? "UK";
    setAudienceMix([...audienceMix, { country: nextCountry, share: 0.1 }]);
    setApplyCountryAdjustment(true);
  };

  const removeMixRow = (idx: number) => {
    if (audienceMix.length <= 1) return;
    setAudienceMix(audienceMix.filter((_, i) => i !== idx));
  };

  const addToCompare = () => {
    if (compared.length >= 3) return;
    setCompared([...compared, result]);
  };

  const totalMixPct = Math.round(audienceMix.reduce((acc, m) => acc + m.share * 100, 0));
  const unadjTotal = result.comparison.withoutCountryAdjustment.totalAdAndPremium;

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
      {/* Header */}
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
              YouTube Monthly Revenue Estimator
            </h1>
            <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
              Manual Mode · Stage 1
            </span>
          </div>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Independent estimate — other channels&apos; real YouTube earnings are private.
          </p>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2">
          {/* Currency switch (independent of audience country) */}
          <div className="flex items-center rounded-lg border border-slate-300 bg-white p-0.5 text-xs dark:border-slate-700 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setCurrency("INR")}
              className={`rounded-md px-3 py-1.5 font-semibold transition ${
                currency === "INR"
                  ? "bg-blue-600 text-white"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-300"
              }`}
            >
              INR (₹)
            </button>
            <button
              type="button"
              onClick={() => setCurrency("USD")}
              className={`rounded-md px-3 py-1.5 font-semibold transition ${
                currency === "USD"
                  ? "bg-blue-600 text-white"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-300"
              }`}
            >
              USD ($)
            </button>
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            1 USD = ₹{result.exchangeRate.usdToInr.toFixed(2)} ({result.exchangeRate.asOf.slice(0, 10)})
          </span>
          <button
            type="button"
            onClick={() => setDarkMode(!darkMode)}
            aria-label="Toggle dark mode"
            className="rounded-lg border border-slate-300 bg-white p-2 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {/* Quick Presets */}
      <div className="no-print mb-5 flex flex-wrap items-center gap-2 text-xs">
        <span className="font-medium text-slate-500 dark:text-slate-400">Try an example:</span>
        {PRESETS.map((p) => (
          <button
            key={p.label}
            type="button"
            onClick={() => applyPreset(p)}
            className="rounded-full border border-slate-300 bg-white px-3 py-1 text-slate-700 hover:border-blue-500 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-blue-400"
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* Main Grid: Simple Inputs Left, Headline Results Right */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* LEFT: Simple Inputs */}
        <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              Channel name (optional)
            </label>
            <input
              type="text"
              value={channelLabel}
              onChange={(e) => setChannelLabel(e.target.value)}
              placeholder="e.g., My Tech Channel"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                Month
              </label>
              <select
                value={month}
                onChange={(e) => setMonth(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                {MONTHS.map((m, i) => (
                  <option key={m} value={i + 1}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                Year (YPP rules are date-aware)
              </label>
              <select
                value={year}
                onChange={(e) => setYear(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                <option value={2026}>2026</option>
                <option value={2027}>2027</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              Channel niche
            </label>
            <select
              value={niche}
              onChange={(e) => setNiche(e.target.value as NicheId)}
              disabled={knownRpmEnabled && knownLongRpmUsd.trim() !== ""}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950"
            >
              {NICHE_OPTIONS.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.label}
                  {n.smallSample ? " (<10 channels — directional)" : ""}
                </option>
              ))}
            </select>
            {result.nicheSmallSampleWarning && (
              <p className="mt-1 text-xs text-amber-600 dark:text-amber-400">
                {result.nicheSmallSampleWarning}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                Monthly long-form views
              </label>
              <input
                id="input-longform-views"
                type="number"
                step={1000}
                placeholder="e.g. 80000"
                value={longFormViewsInput}
                onChange={(e) => setLongFormViewsInput(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
              {longFormValidation.message && (
                <p role="alert" className={msgClass(longFormValidation.severity)}>
                  {longFormValidation.message}
                </p>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                Monthly Shorts views
              </label>
              <input
                id="input-shorts-views"
                type="number"
                step={10000}
                placeholder="e.g. 0"
                value={shortsViewsInput}
                onChange={(e) => setShortsViewsInput(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
              {shortsValidation.message && (
                <p role="alert" className={msgClass(shortsValidation.severity)}>
                  {shortsValidation.message}
                </p>
              )}
            </div>
          </div>

          {/* Audience Country Mix (separate from display currency) */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-700 dark:text-slate-300">
                  Audience Country Mix
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Where viewers watch from (independent of INR/USD display).
                </p>
              </div>
              <label className="flex cursor-pointer items-center gap-1.5 text-xs font-medium">
                <input
                  type="checkbox"
                  checked={applyCountryAdjustment}
                  onChange={(e) => setApplyCountryAdjustment(e.target.checked)}
                  className="h-4 w-4 rounded accent-blue-600"
                />
                <span>Adjust</span>
              </label>
            </div>

            {applyCountryAdjustment && (
              <div className="mt-3 space-y-2.5">
                {audienceMix.map((item, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <select
                      value={item.country}
                      onChange={(e) => updateMixCountry(idx, e.target.value as CountryCode)}
                      className="w-36 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
                    >
                      {COUNTRY_OPTIONS.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={Math.round(item.share * 100)}
                      onChange={(e) => updateMixShare(idx, Number(e.target.value))}
                      className="flex-1 accent-blue-600"
                    />
                    <span className="w-10 text-right text-xs font-medium">
                      {Math.round(item.share * 100)}%
                    </span>
                    {audienceMix.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeMixRow(idx)}
                        aria-label="Remove country"
                        className="text-slate-400 hover:text-red-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))}
                <div className="flex items-center justify-between pt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  <span>
                    Total: {totalMixPct}%{" "}
                    {totalMixPct === 0
                      ? "(0% — using Global Average)"
                      : totalMixPct !== 100
                      ? "(auto-normalized)"
                      : ""}
                  </span>
                  {audienceMix.length < 4 && (
                    <button
                      type="button"
                      onClick={addMixRow}
                      className="inline-flex items-center gap-1 font-medium text-blue-600 hover:underline dark:text-blue-400"
                    >
                      <Plus className="h-3 w-3" /> Add country
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Prominent "I know my RPM" box */}
          <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3.5 dark:border-blue-900/60 dark:bg-blue-950/30">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                <div>
                  <h2 className="text-xs font-semibold text-blue-950 dark:text-blue-100">
                    I know my RPM (tighter estimate)
                  </h2>
                  <p className="text-[11px] text-blue-800/80 dark:text-blue-300/80">
                    Replaces niche &amp; country benchmarks with your own Studio RPM.
                  </p>
                </div>
              </div>
              <input
                type="checkbox"
                checked={knownRpmEnabled}
                onChange={(e) => setKnownRpmEnabled(e.target.checked)}
                className="h-4 w-4 cursor-pointer rounded accent-blue-600"
              />
            </div>

            {knownRpmEnabled && (
              <div className="mt-3 grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-blue-950 dark:text-blue-200">
                    Long-form RPM (USD / 1k)
                  </label>
                  <input
                    id="input-known-long-rpm"
                    type="number"
                    step={0.1}
                    placeholder="e.g. 3.80"
                    value={knownLongRpmUsd}
                    onChange={(e) => setKnownLongRpmUsd(e.target.value)}
                    className="mt-1 w-full rounded-md border border-blue-300 bg-white px-2.5 py-1.5 text-sm dark:border-blue-800 dark:bg-slate-950"
                  />
                  {longRpmValidation.message && (
                    <p role="alert" className={msgClass(longRpmValidation.severity)}>
                      {longRpmValidation.message}
                    </p>
                  )}
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-blue-950 dark:text-blue-200">
                    Shorts RPM (USD / 1k)
                  </label>
                  <input
                    id="input-known-shorts-rpm"
                    type="number"
                    step={0.01}
                    placeholder="e.g. 0.18"
                    value={knownShortsRpmUsd}
                    onChange={(e) => setKnownShortsRpmUsd(e.target.value)}
                    className="mt-1 w-full rounded-md border border-blue-300 bg-white px-2.5 py-1.5 text-sm dark:border-blue-800 dark:bg-slate-950"
                  />
                  {shortsRpmValidation.message && (
                    <p role="alert" className={msgClass(shortsRpmValidation.severity)}>
                      {shortsRpmValidation.message}
                    </p>
                  )}
                </div>
                {knownLongRpmUsd.trim() === "" && knownShortsRpmUsd.trim() === "" && (
                  <p className="col-span-2 text-[11px] text-blue-800/80 dark:text-blue-300/80">
                    Enter a Long-form and/or Shorts RPM in USD to replace the niche benchmarks.
                  </p>
                )}
              </div>
            )}
          </div>
        </section>

        {/* RIGHT: Headline Results + Chart + Collapsibles */}
        <section className="space-y-5 lg:col-span-7">
          {/* Validation & Status Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200">
            <div className="flex items-center gap-2 font-semibold">
              <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>{result.validationNotice}</span>
            </div>
            <span className="rounded-full bg-white/80 px-2.5 py-0.5 font-medium text-slate-700 dark:bg-slate-900 dark:text-slate-200">
              Confidence: {result.confidence.level.toUpperCase()} ({result.confidence.score}/100) ·{" "}
              {result.periodLabel}
            </span>
          </div>

          {/* Clear empty / zero-views state */}
          {totalParsedViews === 0 && (
            <div
              role="status"
              className="flex items-start gap-2 rounded-xl border border-slate-300 bg-slate-100 px-4 py-3 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
            >
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
              <span>
                <strong>No monthly views entered (0 total).</strong> Enter positive long-form,
                Shorts, or live views to estimate monthly earnings.
              </span>
            </div>
          )}

          {/* ONE Headline LOW / MID (highlighted) / HIGH */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Low
              </p>
              <p className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
                {formatMoney(
                  result.totalAdAndPremium.lowUsd,
                  result.totalAdAndPremium.lowInr,
                  currency
                )}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {currency === "INR"
                  ? `$${result.totalAdAndPremium.lowUsd.toLocaleString("en-US", { maximumFractionDigits: 2 })}`
                  : `₹${Math.round(result.totalAdAndPremium.lowInr).toLocaleString("en-IN")}`}
              </p>
            </div>

            <div className="rounded-2xl border-2 border-blue-600 bg-blue-50/50 p-5 shadow-md dark:border-blue-500 dark:bg-blue-950/30">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wide text-blue-700 dark:text-blue-300">
                  Mid (Typical)
                </p>
                <span className="rounded bg-blue-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                  MEDIAN
                </span>
              </div>
              <p className="mt-2 text-3xl font-extrabold tracking-tight text-blue-950 dark:text-white sm:text-4xl">
                {formatMoney(
                  result.totalAdAndPremium.midUsd,
                  result.totalAdAndPremium.midInr,
                  currency
                )}
              </p>
              <p className="mt-1 text-xs text-blue-800/80 dark:text-blue-200/80">
                {currency === "INR"
                  ? `$${result.totalAdAndPremium.midUsd.toLocaleString("en-US", { maximumFractionDigits: 2 })}`
                  : `₹${Math.round(result.totalAdAndPremium.midInr).toLocaleString("en-IN")}`}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                High
              </p>
              <p className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
                {formatMoney(
                  result.totalAdAndPremium.highUsd,
                  result.totalAdAndPremium.highInr,
                  currency
                )}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {currency === "INR"
                  ? `$${result.totalAdAndPremium.highUsd.toLocaleString("en-US", { maximumFractionDigits: 2 })}`
                  : `₹${Math.round(result.totalAdAndPremium.highInr).toLocaleString("en-IN")}`}
              </p>
            </div>
          </div>

          <p className="text-xs text-slate-600 dark:text-slate-400">
            <strong>Range meaning:</strong> {result.rangeDescription}. Ad &amp; YouTube Premium
            only (net of YouTube&apos;s share).
          </p>

          {/* Warnings (YPP / Shorts 10M rule / small sample) */}
          {result.warnings.length > 0 && (
            <div className="space-y-1.5 rounded-xl border border-amber-200 bg-amber-50/60 p-3.5 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/20 dark:text-amber-200">
              {result.warnings.map((w, i) => (
                <div key={i} className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}

          {/* Speculative Non-Ad Banner (only when explicitly enabled in Advanced) */}
          {result.speculative.enabled && (
            <div className="rounded-xl border border-purple-200 bg-purple-50/60 p-4 dark:border-purple-900/60 dark:bg-purple-950/20">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-purple-800 dark:text-purple-300">
                  Speculative Non-Ad Income (Separate)
                </span>
                <span className="text-lg font-bold text-purple-950 dark:text-purple-100">
                  {formatMoney(result.speculative.totalUsd, result.speculative.totalInr, currency)}
                </span>
              </div>
              <p className="mt-1 text-xs text-purple-800/80 dark:text-purple-300/80">
                {result.speculative.disclaimer}
              </p>
            </div>
          )}

          {/* Action Bar: Compare, CSV, PDF */}
          <div className="no-print flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={addToCompare}
              disabled={compared.length >= 3}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800"
            >
              <Plus className="h-3.5 w-3.5" /> Compare ({compared.length}/3)
            </button>
            <button
              type="button"
              onClick={() => exportEstimateToCsv(result, currency)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800"
            >
              <Printer className="h-3.5 w-3.5" /> Print / Save PDF
            </button>
          </div>

          {/* Revenue by Source Chart */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-3 flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <h2 className="text-sm font-semibold">Revenue by source ({currency})</h2>
            </div>
            <RevenueChart result={result} currency={currency} />
          </div>

          {/* 3-Channel Comparison Table (visible only when channels are added) */}
          {compared.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="mb-2 flex items-center justify-between">
                <h2 className="text-sm font-semibold">Channel Comparison ({compared.length}/3)</h2>
                <button
                  type="button"
                  onClick={() => setCompared([])}
                  className="text-xs text-slate-500 hover:text-red-500"
                >
                  Clear all
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                    <tr>
                      <th className="py-2 pr-3">Channel</th>
                      <th className="py-2 pr-3">Period</th>
                      <th className="py-2 pr-3">Low</th>
                      <th className="py-2 pr-3">Mid</th>
                      <th className="py-2">High</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {compared.map((c, idx) => (
                      <tr key={idx}>
                        <td className="py-2 pr-3 font-medium">{c.channelLabel}</td>
                        <td className="py-2 pr-3 text-slate-500">{c.periodLabel}</td>
                        <td className="py-2 pr-3">
                          {formatMoney(c.totalAdAndPremium.lowUsd, c.totalAdAndPremium.lowInr, currency)}
                        </td>
                        <td className="py-2 pr-3 font-semibold text-blue-600 dark:text-blue-400">
                          {formatMoney(c.totalAdAndPremium.midUsd, c.totalAdAndPremium.midInr, currency)}
                        </td>
                        <td className="py-2">
                          {formatMoney(c.totalAdAndPremium.highUsd, c.totalAdAndPremium.highInr, currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* COLLAPSIBLE 1: How we calculated this (includes unadjusted result!) */}
          <div className="rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setShowHowCalc(!showHowCalc)}
              className="flex w-full items-center justify-between px-5 py-3.5 text-left text-sm font-semibold"
            >
              <span className="flex items-center gap-2">
                <Info className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                How we calculated this (formula &amp; unadjusted baseline)
              </span>
              {showHowCalc ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>
            {showHowCalc && (
              <div className="space-y-4 border-t border-slate-200 px-5 py-4 text-xs dark:border-slate-800">
                <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950">
                  <p className="font-semibold text-slate-800 dark:text-slate-200">
                    Unadjusted benchmark result (Country Adjustment OFF):
                  </p>
                  <p className="mt-1 text-slate-600 dark:text-slate-400">
                    LOW{" "}
                    <strong>{formatMoney(unadjTotal.lowUsd, unadjTotal.lowInr, currency)}</strong> ·
                    MID{" "}
                    <strong>{formatMoney(unadjTotal.midUsd, unadjTotal.midInr, currency)}</strong> ·
                    HIGH{" "}
                    <strong>{formatMoney(unadjTotal.highUsd, unadjTotal.highInr, currency)}</strong>
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Shown so you can see the raw AIR Media-Tech middle half (P25–P75) × seasonality
                    before applying modeled country multipliers.
                  </p>
                </div>

                <div>
                  <p className="font-semibold">Core Formula</p>
                  <p className="mt-1 font-mono text-[11px] text-slate-600 dark:text-slate-400">
                    Ad &amp; Premium Revenue = Σ (Format Views / 1,000) × Effective Format RPM
                  </p>
                  <p className="mt-1 text-slate-500">
                    Total LOW = sum of format LOWs; Total HIGH = sum of format HIGHs (no quadrature).
                    RPM is already net of YouTube&apos;s share, so no revenue split is deducted again.
                  </p>
                </div>

                <div className="space-y-2">
                  <p className="font-semibold">Inputs, Multipliers &amp; Assumptions</p>
                  {result.trace.map((item, i) => (
                    <div
                      key={i}
                      className="flex flex-col justify-between gap-1 border-b border-slate-100 pb-2 last:border-0 dark:border-slate-800"
                    >
                      <span className="font-medium text-slate-700 dark:text-slate-300">
                        {item.label}
                        {item.isJudgmentCall && (
                          <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] text-amber-800 dark:bg-amber-900/50 dark:text-amber-200">
                            Assumption / Editable
                          </span>
                        )}
                      </span>
                      <span className="text-slate-600 dark:text-slate-400">{item.value}</span>
                    </div>
                  ))}
                </div>

                <div>
                  <p className="font-semibold">Confidence Reasons</p>
                  <ul className="mt-1 list-disc space-y-1 pl-4 text-slate-600 dark:text-slate-400">
                    {result.confidence.reasons.map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
          </div>

          {/* COLLAPSIBLE 2: Advanced settings, YPP check & editable assumptions */}
          <div className="no-print rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setShowAdvanced(!showAdvanced)}
              className="flex w-full items-center justify-between px-5 py-3.5 text-left text-sm font-semibold"
            >
              <span className="flex items-center gap-2">
                <Sliders className="h-4 w-4 text-slate-600 dark:text-slate-400" />
                Advanced settings, YPP check &amp; editable assumptions
              </span>
              {showAdvanced ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>
            {showAdvanced && (
              <div className="space-y-5 border-t border-slate-200 px-5 py-4 text-xs dark:border-slate-800">
                {/* Live views */}
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300">
                    Monthly live stream views (optional)
                  </label>
                  <input
                    id="input-live-views"
                    type="number"
                    step={1000}
                    value={liveViewsInput}
                    onChange={(e) => setLiveViewsInput(e.target.value)}
                    className="mt-1 w-48 rounded-lg border border-slate-300 bg-white px-3 py-1.5 dark:border-slate-700 dark:bg-slate-950"
                  />
                  {liveValidation.message && (
                    <p role="alert" className={msgClass(liveValidation.severity)}>
                      {liveValidation.message}
                    </p>
                  )}
                </div>

                {/* Date-aware YPP check */}
                <div className="space-y-2 rounded-xl bg-slate-50 p-3.5 dark:bg-slate-950">
                  <p className="font-semibold">Date-Aware YPP Eligibility Check ({result.ypp.tier})</p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div>
                      <label className="block text-[11px] text-slate-500">YPP status</label>
                      <select
                        value={yppStatus}
                        onChange={(e) => setYppStatus(e.target.value as YppMembershipStatus)}
                        className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1 dark:border-slate-700 dark:bg-slate-900"
                      >
                        <option value="unknown">Unknown / Assume Monetized</option>
                        <option value="existing_member">Existing YPP Member</option>
                        <option value="new_applicant">New Applicant</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500">Subscribers</label>
                      <input
                        type="number"
                        placeholder="e.g. 5000"
                        value={subs}
                        onChange={(e) => setSubs(e.target.value)}
                        className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1 dark:border-slate-700 dark:bg-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500">
                        Watch hours (last 365 days)
                      </label>
                      <input
                        type="number"
                        placeholder="e.g. 8000"
                        value={watchHours365d}
                        onChange={(e) => setWatchHours365d(e.target.value)}
                        className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1 dark:border-slate-700 dark:bg-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500">
                        Shorts views (last 90 days)
                      </label>
                      <input
                        type="number"
                        placeholder="Auto: 3 × monthly"
                        value={shortsViews90d}
                        onChange={(e) => setShortsViews90d(e.target.value)}
                        className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1 dark:border-slate-700 dark:bg-slate-900"
                      />
                    </div>
                  </div>
                  {yppStatus === "existing_member" && (
                    <label className="flex items-center gap-2 pt-1">
                      <input
                        type="checkbox"
                        checked={acceptedTerms}
                        onChange={(e) => setAcceptedTerms(e.target.checked)}
                        className="accent-blue-600"
                      />
                      <span>Accepted updated YPP terms by Jan 31, 2027</span>
                    </label>
                  )}
                </div>

                {/* Editable widening / uncertainty assumptions */}
                <div className="space-y-2.5">
                  <p className="font-semibold">Editable Range Assumptions (Judgment Calls)</p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="block">
                      <span className="text-slate-600 dark:text-slate-400">
                        Country widening (Dynamoi markets): ±{countryWidenKnown}%
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={50}
                        value={countryWidenKnown}
                        onChange={(e) => setCountryWidenKnown(Number(e.target.value))}
                        className="mt-1 w-full accent-blue-600"
                      />
                    </label>
                    <label className="block">
                      <span className="text-slate-600 dark:text-slate-400">
                        Country widening (India CPM proxy): ±{countryWidenProxy}%
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={60}
                        value={countryWidenProxy}
                        onChange={(e) => setCountryWidenProxy(Number(e.target.value))}
                        className="mt-1 w-full accent-blue-600"
                      />
                    </label>
                    <label className="block">
                      <span className="text-slate-600 dark:text-slate-400">
                        Shorts spread assumption: ±{shortsSpreadPct}%
                      </span>
                      <input
                        type="range"
                        min={5}
                        max={60}
                        value={shortsSpreadPct}
                        onChange={(e) => setShortsSpreadPct(Number(e.target.value))}
                        className="mt-1 w-full accent-blue-600"
                      />
                    </label>
                    <label className="block">
                      <span className="text-slate-600 dark:text-slate-400">
                        &quot;I know my RPM&quot; band: ±{knownBandPct}%
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={30}
                        value={knownBandPct}
                        onChange={(e) => setKnownBandPct(Number(e.target.value))}
                        className="mt-1 w-full accent-blue-600"
                      />
                    </label>
                  </div>
                </div>

                {/* Optional Monetized Share & Video Length Overrides (OFF by default) */}
                <div className="space-y-2 rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                  <label className="flex items-center gap-2 font-medium">
                    <input
                      type="checkbox"
                      checked={enableMonetizedOverride}
                      onChange={(e) => setEnableMonetizedOverride(e.target.checked)}
                      className="accent-blue-600"
                    />
                    <span>Override monetized playback share (off by default — already in AIR RPM)</span>
                  </label>
                  {enableMonetizedOverride && (
                    <div className="pt-1">
                      <span>
                        Monetized share: {monetizedSharePct}% (vs. 53% AIR median ={" "}
                        {(monetizedSharePct / 53).toFixed(2)}×)
                      </span>
                      <input
                        type="range"
                        min={15}
                        max={90}
                        value={monetizedSharePct}
                        onChange={(e) => setMonetizedSharePct(Number(e.target.value))}
                        className="mt-1 w-full accent-blue-600"
                      />
                    </div>
                  )}
                  <div className="pt-2">
                    <label className="block text-slate-600 dark:text-slate-400">
                      Optional video-length multiplier (1.00× default — AIR length baseline unknown):{" "}
                      <strong>{videoLengthMult.toFixed(2)}×</strong>
                    </label>
                    <input
                      type="range"
                      min={0.6}
                      max={1.4}
                      step={0.05}
                      value={videoLengthMult}
                      onChange={(e) => setVideoLengthMult(Number(e.target.value))}
                      className="mt-1 w-full accent-blue-600"
                    />
                  </div>
                </div>

                {/* Speculative non-ad streams (off by default) */}
                <div className="space-y-2 rounded-xl border border-purple-200 p-3 dark:border-purple-900/60">
                  <label className="flex items-center gap-2 font-semibold text-purple-900 dark:text-purple-200">
                    <input
                      type="checkbox"
                      checked={specEnabled}
                      onChange={(e) => setSpecEnabled(e.target.checked)}
                      className="accent-purple-600"
                    />
                    <span>Show speculative non-ad streams (sponsorships, memberships, merch)</span>
                  </label>
                  {specEnabled && (
                    <div className="grid grid-cols-2 gap-2 pt-2">
                      <div>
                        <label className="block text-[11px]">Sponsor CPM (USD)</label>
                        <input
                          type="number"
                          min={0}
                          value={sponsorCpm}
                          onChange={(e) => setSponsorCpm(Number(e.target.value))}
                          className="mt-1 w-full rounded border border-slate-300 px-2 py-1 dark:border-slate-700 dark:bg-slate-950"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px]">Sponsored long-form views (%)</label>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={sponsorSharePct}
                          onChange={(e) => setSponsorSharePct(Number(e.target.value))}
                          className="mt-1 w-full rounded border border-slate-300 px-2 py-1 dark:border-slate-700 dark:bg-slate-950"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px]">Paid members (count)</label>
                        <input
                          type="number"
                          min={0}
                          value={paidMembers}
                          onChange={(e) => setPaidMembers(Number(e.target.value))}
                          className="mt-1 w-full rounded border border-slate-300 px-2 py-1 dark:border-slate-700 dark:bg-slate-950"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px]">Affiliate + Merch (USD/mo)</label>
                        <input
                          type="number"
                          min={0}
                          value={affiliateMerchUsd}
                          onChange={(e) => setAffiliateMerchUsd(Number(e.target.value))}
                          className="mt-1 w-full rounded border border-slate-300 px-2 py-1 dark:border-slate-700 dark:bg-slate-950"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* COLLAPSIBLE 3: Sources & verified benchmarks */}
          <div className="rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setShowSources(!showSources)}
              className="flex w-full items-center justify-between px-5 py-3.5 text-left text-sm font-semibold"
            >
              <span>Sources &amp; verified benchmarks</span>
              {showSources ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>
            {showSources && (
              <div className="space-y-2.5 border-t border-slate-200 px-5 py-4 text-xs dark:border-slate-800">
                {Object.values(benchmarks.sources).map((s) => (
                  <div key={s.url} className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-medium text-slate-800 dark:text-slate-200">{s.name}</p>
                      <p className="text-[11px] text-slate-500">
                        Published: {s.publishedDate} · Retrieved: {s.retrievedDate}
                      </p>
                    </div>
                    <a
                      href={s.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex shrink-0 items-center gap-1 text-blue-600 hover:underline dark:text-blue-400"
                    >
                      Open <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                ))}
                <div className="flex items-start justify-between gap-3 border-t border-slate-100 pt-2 dark:border-slate-800">
                  <div>
                    <p className="font-medium text-slate-800 dark:text-slate-200">
                      {benchmarks.exchangeRate.sourceName}: 1 USD = ₹{benchmarks.exchangeRate.rate}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      As of {benchmarks.exchangeRate.asOf}
                    </p>
                  </div>
                  <a
                    href={benchmarks.exchangeRate.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex shrink-0 items-center gap-1 text-blue-600 hover:underline dark:text-blue-400"
                  >
                    Open <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
