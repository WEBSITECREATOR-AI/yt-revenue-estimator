import { describe, expect, it } from "vitest";
import { estimateMonthlyRevenue } from "../engine";
import { evaluateYppEligibility } from "../ypp";
import { EstimatorInput, NicheId } from "../types";

const ALL_NICHES: NicheId[] = [
  "education_science",
  "transport",
  "lifestyle",
  "news_politics",
  "entertainment",
  "crafting_handmade",
  "gadgets_tech",
  "music",
  "food_cooking",
  "gaming",
  "business_finance",
  "health_sport",
  "kids_teens",
];

describe("Core Invariants & Benchmarks", () => {
  it("guarantees 0 <= LOW <= MID <= HIGH across all 13 niches (Country OFF and ON)", () => {
    for (const niche of ALL_NICHES) {
      for (const applyCountryAdjustment of [false, true]) {
        const res = estimateMonthlyRevenue({
          month: 12,
          year: 2026,
          niche,
          viewMethod: "manual",
          applyCountryAdjustment,
          views: { longForm: 100_000, shorts: 500_000, live: 10_000 },
          audienceMix: [
            { country: "IN", share: 0.6 },
            { country: "US", share: 0.4 },
          ],
        });
        expect(res.totalAdAndPremium.lowUsd).toBeGreaterThanOrEqual(0);
        expect(res.totalAdAndPremium.lowUsd).toBeLessThanOrEqual(res.totalAdAndPremium.midUsd);
        expect(res.totalAdAndPremium.midUsd).toBeLessThanOrEqual(res.totalAdAndPremium.highUsd);
        expect(res.totalAdAndPremium.lowInr).toBeLessThanOrEqual(res.totalAdAndPremium.midInr);
        expect(res.totalAdAndPremium.midInr).toBeLessThanOrEqual(res.totalAdAndPremium.highInr);
      }
    }
  });

  it("handles zero views cleanly without NaN or negative values", () => {
    const res = estimateMonthlyRevenue({
      month: 6,
      year: 2026,
      niche: "gaming",
      viewMethod: "manual",
      applyCountryAdjustment: true,
      views: { longForm: 0, shorts: 0, live: 0 },
      audienceMix: [{ country: "US", share: 1 }],
    });
    expect(res.totalAdAndPremium.lowUsd).toBe(0);
    expect(res.totalAdAndPremium.midUsd).toBe(0);
    expect(res.totalAdAndPremium.highUsd).toBe(0);
  });

  it("drops monetized-share and video-length multipliers (1.00x) by default", () => {
    const res = estimateMonthlyRevenue({
      month: 8,
      year: 2026,
      niche: "gaming",
      viewMethod: "manual",
      applyCountryAdjustment: false,
      views: { longForm: 100_000, shorts: 0, live: 0 },
      audienceMix: [{ country: "GLOBAL_AVG", share: 1 }],
    });
    expect(res.formats.longForm.monetizedShareMultiplier).toBe(1.0);
    expect(res.formats.longForm.videoLengthMultiplier).toBe(1.0);
  });

  it("bases unadjusted long-form LOW/MID/HIGH directly on AIR P25, Median, and P75 and labels range accurately", () => {
    const res = estimateMonthlyRevenue({
      month: 8,
      year: 2026,
      niche: "gadgets_tech",
      viewMethod: "manual",
      applyCountryAdjustment: false,
      views: { longForm: 100_000, shorts: 0, live: 0 },
      audienceMix: [{ country: "IN", share: 1 }],
    });
    expect(res.formats.longForm.baseLowRpmUsd).toBe(0.7);
    expect(res.formats.longForm.baseMidRpmUsd).toBe(2.33);
    expect(res.formats.longForm.baseHighRpmUsd).toBe(3.71);
    expect(res.rangeDescription).toContain("Middle half of comparable channels");
    expect(res.validationNotice).toBe("Not validated against actual earnings");
  });

  it("flags all four niches with fewer than 10 channels in AIR's sample", () => {
    const smallNiches: NicheId[] = ["transport", "news_politics", "food_cooking", "business_finance"];
    for (const niche of smallNiches) {
      const res = estimateMonthlyRevenue({
        month: 12,
        year: 2026,
        niche,
        viewMethod: "manual",
        applyCountryAdjustment: false,
        views: { longForm: 100_000, shorts: 0, live: 0 },
        audienceMix: [{ country: "US", share: 1 }],
      });
      expect(res.nicheSmallSampleWarning).toContain("fewer than 10 channels");
    }
  });

  it("widens the relative range when country adjustment is ON and returns both scenarios", () => {
    const res = estimateMonthlyRevenue({
      month: 12,
      year: 2026,
      niche: "gadgets_tech",
      viewMethod: "manual",
      applyCountryAdjustment: true,
      views: { longForm: 100_000, shorts: 0, live: 0 },
      audienceMix: [
        { country: "IN", share: 0.9 },
        { country: "US", share: 0.1 },
      ],
    });
    const unadj = res.comparison.withoutCountryAdjustment.formats.longForm;
    const adj = res.comparison.withCountryAdjustment.formats.longForm;
    expect(unadj.wideningFactor).toBe(1.0);
    expect(adj.wideningFactor).toBeCloseTo(1.24, 2);
    expect(adj.effectiveHighRpmUsd / adj.effectiveLowRpmUsd).toBeGreaterThan(
      unadj.effectiveHighRpmUsd / unadj.effectiveLowRpmUsd
    );
  });

  it("sums format LOWs, MIDs, and HIGHs additively (no quadrature)", () => {
    const res = estimateMonthlyRevenue({
      month: 3,
      year: 2027,
      niche: "entertainment",
      viewMethod: "manual",
      applyCountryAdjustment: true,
      views: { longForm: 100_000, shorts: 12_000_000, live: 10_000 },
      audienceMix: [
        { country: "US", share: 0.5 },
        { country: "IN", share: 0.5 },
      ],
      ypp: {
        subscribers: 250_000,
        watchHours365d: 25_000,
        shortsViews90d: 36_000_000,
        membershipStatus: "existing_member",
      },
    });
    const f = res.formats;
    expect(res.totalAdAndPremium.lowUsd).toBeCloseTo(
      f.longForm.revenue.lowUsd + f.shorts.revenue.lowUsd + f.live.revenue.lowUsd,
      6
    );
    expect(res.totalAdAndPremium.midUsd).toBeCloseTo(
      f.longForm.revenue.midUsd + f.shorts.revenue.midUsd + f.live.revenue.midUsd,
      6
    );
    expect(res.totalAdAndPremium.highUsd).toBeCloseTo(
      f.longForm.revenue.highUsd + f.shorts.revenue.highUsd + f.live.revenue.highUsd,
      6
    );
  });

  it("supports 'I know my RPM' separately for long-form and Shorts with a tighter range", () => {
    const res = estimateMonthlyRevenue({
      month: 1,
      year: 2027,
      niche: "gadgets_tech",
      viewMethod: "manual",
      applyCountryAdjustment: true,
      views: { longForm: 500_000, shorts: 1_000_000, live: 0 },
      audienceMix: [{ country: "US", share: 1 }],
      knownRpm: { enabled: true, longFormUsd: 3.8, shortsUsd: 0.2 },
    });
    expect(res.formats.longForm.usedKnownRpm).toBe(true);
    expect(res.formats.shorts.usedKnownRpm).toBe(true);
    expect(res.formats.longForm.revenue.midUsd).toBeCloseTo(1900, 2);
    expect(res.formats.shorts.revenue.midUsd).toBeCloseTo(200, 2);
    expect(res.totalAdAndPremium.midUsd).toBeCloseTo(2100, 2);
    expect(res.formats.longForm.revenue.highUsd / res.formats.longForm.revenue.lowUsd).toBeCloseTo(
      1.21,
      2
    );
  });

  it("keeps speculative streams off by default and separate from Ad & Premium totals when enabled", () => {
    const offRes = estimateMonthlyRevenue({
      month: 12,
      year: 2026,
      niche: "gadgets_tech",
      viewMethod: "manual",
      applyCountryAdjustment: true,
      views: { longForm: 100_000, shorts: 0, live: 0 },
      audienceMix: [{ country: "US", share: 1 }],
    });
    expect(offRes.speculative.enabled).toBe(false);
    expect(offRes.speculative.totalUsd).toBe(0);

    const onRes = estimateMonthlyRevenue({
      month: 12,
      year: 2026,
      niche: "gadgets_tech",
      viewMethod: "manual",
      applyCountryAdjustment: true,
      views: { longForm: 100_000, shorts: 0, live: 0 },
      audienceMix: [{ country: "US", share: 1 }],
      speculative: {
        enabled: true,
        sponsorCpmUsd: 20,
        sponsoredViewShare: 0.5,
        paidMembersCount: 50,
        memberNetUsd: 3.5,
        affiliateAndMerchUsd: 250,
      },
    });
    expect(onRes.speculative.totalUsd).toBeCloseTo(1000 + 175 + 250, 2);
    // Ad + Premium total is unchanged when speculative is toggled on
    expect(onRes.totalAdAndPremium.midUsd).toBeCloseTo(offRes.totalAdAndPremium.midUsd, 6);
  });
});

describe("Date-Aware YPP & Shorts Rules (Before & After 1 Feb 2027)", () => {
  it("Jan 2027 (pre-change): approves new applicant at 1,000 subs + 4,000 watch hours or 10M Shorts/90d", () => {
    const byWatch = evaluateYppEligibility({
      month: 1,
      year: 2027,
      niche: "gadgets_tech",
      viewMethod: "manual",
      applyCountryAdjustment: true,
      views: { longForm: 50_000, shorts: 0, live: 0 },
      audienceMix: [{ country: "IN", share: 1 }],
      ypp: { subscribers: 1_000, watchHours365d: 4_000, membershipStatus: "new_applicant" },
    });
    expect(byWatch.ruleRegime).toBe("pre_feb_2027");
    expect(byWatch.tier).toBe("likely_full_ypp");

    const byShorts = evaluateYppEligibility({
      month: 1,
      year: 2027,
      niche: "entertainment",
      viewMethod: "manual",
      applyCountryAdjustment: true,
      views: { longForm: 0, shorts: 4_000_000, live: 0 },
      audienceMix: [{ country: "IN", share: 1 }],
      ypp: { subscribers: 1_000, shortsViews90d: 10_000_000, membershipStatus: "new_applicant" },
    });
    expect(byShorts.tier).toBe("likely_full_ypp");
    expect(byShorts.shortsPoolEligible).toBe(true);
  });

  it("Feb 2027 (post-change): new applicant with 5,000 watch hours or 15M Shorts/90d is Fan-Funding Only (not Full YPP)", () => {
    const byWatch = evaluateYppEligibility({
      month: 2,
      year: 2027,
      niche: "gadgets_tech",
      viewMethod: "manual",
      applyCountryAdjustment: true,
      views: { longForm: 50_000, shorts: 0, live: 0 },
      audienceMix: [{ country: "IN", share: 1 }],
      ypp: { subscribers: 1_500, watchHours365d: 5_000, membershipStatus: "new_applicant" },
    });
    expect(byWatch.ruleRegime).toBe("post_feb_2027");
    expect(byWatch.tier).toBe("likely_fan_funding_only");

    const byShorts = evaluateYppEligibility({
      month: 2,
      year: 2027,
      niche: "entertainment",
      viewMethod: "manual",
      applyCountryAdjustment: true,
      views: { longForm: 0, shorts: 5_000_000, live: 0 },
      audienceMix: [{ country: "US", share: 1 }],
      ypp: { subscribers: 2_000, shortsViews90d: 15_000_000, membershipStatus: "new_applicant" },
    });
    expect(byShorts.tier).toBe("likely_fan_funding_only");
  });

  it("Feb 2027 (post-change): new applicant meeting 8,000 watch hours or 20M Shorts/90d reaches Full YPP", () => {
    const byWatch = evaluateYppEligibility({
      month: 2,
      year: 2027,
      niche: "gadgets_tech",
      viewMethod: "manual",
      applyCountryAdjustment: true,
      views: { longForm: 100_000, shorts: 0, live: 0 },
      audienceMix: [{ country: "US", share: 1 }],
      ypp: { subscribers: 1_200, watchHours365d: 8_000, membershipStatus: "new_applicant" },
    });
    expect(byWatch.tier).toBe("likely_full_ypp");

    const byShorts = evaluateYppEligibility({
      month: 2,
      year: 2027,
      niche: "entertainment",
      viewMethod: "manual",
      applyCountryAdjustment: true,
      views: { longForm: 0, shorts: 7_000_000, live: 0 },
      audienceMix: [{ country: "US", share: 1 }],
      ypp: { subscribers: 5_000, shortsViews90d: 20_000_000, membershipStatus: "new_applicant" },
    });
    expect(byShorts.tier).toBe("likely_full_ypp");
    expect(byShorts.shortsPoolEligible).toBe(true);
  });

  it("Feb 2027 (post-change): existing YPP member keeps long-form status below 8,000 hrs, warns if updated terms unaccepted", () => {
    const res = evaluateYppEligibility({
      month: 3,
      year: 2027,
      niche: "gadgets_tech",
      viewMethod: "manual",
      applyCountryAdjustment: true,
      views: { longForm: 50_000, shorts: 0, live: 0 },
      audienceMix: [{ country: "IN", share: 1 }],
      ypp: {
        subscribers: 1_500,
        watchHours365d: 4_500,
        membershipStatus: "existing_member",
        acceptedUpdatedTerms: false,
      },
    });
    expect(res.tier).toBe("likely_full_ypp");
    expect(res.warnings.some((w) => w.includes("Jan 31, 2027"))).toBe(true);
  });

  it("Feb 2027 (post-change): ongoing Shorts Creator Pool gates Shorts to $0 below 10M/90d while keeping long-form intact", () => {
    const res = estimateMonthlyRevenue({
      month: 3,
      year: 2027,
      niche: "entertainment",
      viewMethod: "manual",
      applyCountryAdjustment: true,
      views: { longForm: 50_000, shorts: 2_000_000, live: 0 },
      audienceMix: [{ country: "US", share: 1 }],
      ypp: {
        subscribers: 50_000,
        watchHours365d: 10_000,
        shortsViews90d: 6_000_000,
        membershipStatus: "existing_member",
      },
    });
    expect(res.ypp.shortsPoolEligible).toBe(false);
    expect(res.formats.shorts.revenue.midUsd).toBe(0);
    expect(res.formats.longForm.revenue.midUsd).toBeGreaterThan(0);
  });
});

describe("Three Worked Examples (v2 Verification)", () => {
  it("Example 1: Small Indian Tech Channel (Dec 2026, Country ON vs OFF)", () => {
    const res = estimateMonthlyRevenue({
      channelLabel: "Small Indian Tech Channel",
      month: 12,
      year: 2026,
      niche: "gadgets_tech",
      viewMethod: "manual",
      applyCountryAdjustment: true,
      views: { longForm: 80_000, shorts: 0, live: 0 },
      audienceMix: [
        { country: "IN", share: 0.9 },
        { country: "US", share: 0.1 },
      ],
    });
    expect(res.totalAdAndPremium.lowUsd).toBeCloseTo(15.67, 1);
    expect(res.totalAdAndPremium.midUsd).toBeCloseTo(64.67, 1);
    expect(res.totalAdAndPremium.highUsd).toBeCloseTo(127.68, 1);
    expect(res.comparison.withoutCountryAdjustment.totalAdAndPremium.midUsd).toBeCloseTo(199.24, 1);
  });

  it("Example 2: Mid-Size US Tech Channel (Jan 2027, Country ON vs OFF)", () => {
    const res = estimateMonthlyRevenue({
      channelLabel: "Mid-Size US Tech Channel",
      month: 1,
      year: 2027,
      niche: "gadgets_tech",
      viewMethod: "manual",
      applyCountryAdjustment: true,
      views: { longForm: 500_000, shorts: 0, live: 0 },
      audienceMix: [
        { country: "US", share: 0.7 },
        { country: "UK", share: 0.15 },
        { country: "CA", share: 0.15 },
      ],
    });
    expect(res.totalAdAndPremium.lowUsd).toBeCloseTo(495.6, 0);
    expect(res.totalAdAndPremium.midUsd).toBeCloseTo(1897.09, 0);
    expect(res.totalAdAndPremium.highUsd).toBeCloseTo(3473.79, 0);
  });

  it("Example 3: Shorts-Heavy Entertainment Channel (Mar 2027, additive totals)", () => {
    const res = estimateMonthlyRevenue({
      channelLabel: "Shorts-Heavy Entertainment Channel",
      month: 3,
      year: 2027,
      niche: "entertainment",
      viewMethod: "manual",
      applyCountryAdjustment: true,
      views: { longForm: 100_000, shorts: 12_000_000, live: 0 },
      audienceMix: [
        { country: "US", share: 0.5 },
        { country: "IN", share: 0.5 },
      ],
      ypp: {
        subscribers: 250_000,
        watchHours365d: 25_000,
        shortsViews90d: 36_000_000,
        membershipStatus: "existing_member",
      },
    });
    expect(res.totalAdAndPremium.lowUsd).toBeCloseTo(1630.53, 0);
    expect(res.totalAdAndPremium.midUsd).toBeCloseTo(2280.31, 0);
    expect(res.totalAdAndPremium.highUsd).toBeCloseTo(3276.02, 0);
    // Unadjusted (mixed global Shorts: $0.15 LOW, $0.20 MID, $0.25 HIGH)
    const unadj = res.comparison.withoutCountryAdjustment;
    expect(unadj.formats.shorts.effectiveLowRpmUsd).toBeCloseTo(0.15, 4);
    expect(unadj.formats.shorts.effectiveMidRpmUsd).toBeCloseTo(0.20, 4);
    expect(unadj.formats.shorts.effectiveHighRpmUsd).toBeCloseTo(0.25, 4);
    expect(unadj.formats.shorts.revenue.lowUsd).toBeCloseTo(1800, 1);
    expect(unadj.formats.shorts.revenue.midUsd).toBeCloseTo(2400, 1);
    expect(unadj.formats.shorts.revenue.highUsd).toBeCloseTo(3000, 1);
    expect(unadj.totalAdAndPremium.lowUsd).toBeCloseTo(1881.64, 1);
    expect(unadj.totalAdAndPremium.midUsd).toBeCloseTo(2625.43, 1);
    expect(unadj.totalAdAndPremium.highUsd).toBeCloseTo(3465.71, 1);
  });
});
