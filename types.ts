export type CurrencyCode = "INR" | "USD";

export type NicheId =
  | "education_science"
  | "transport"
  | "lifestyle"
  | "news_politics"
  | "entertainment"
  | "crafting_handmade"
  | "gadgets_tech"
  | "music"
  | "food_cooking"
  | "gaming"
  | "business_finance"
  | "health_sport"
  | "kids_teens";

export type CountryCode =
  | "US"
  | "AU"
  | "CA"
  | "UK"
  | "DE"
  | "CH"
  | "KR"
  | "ID"
  | "IN"
  | "GLOBAL_AVG";

export type ViewMethod = "manual" | "snapshot_30d" | "fallback_recent" | "owner_analytics";

export type YppMembershipStatus = "unknown" | "existing_member" | "new_applicant";

export interface AudienceMixItem {
  country: CountryCode;
  /** Fraction between 0 and 1; weights are normalized to sum to 1. */
  share: number;
}

export interface RangeAdjustmentOverrides {
  countryWideningKnownMarket?: number;
  countryWideningCpmProxy?: number;
  shortsSpreadPct?: number;
  knownRpmBandPct?: number;
  viewsWideningPct?: number;
}

export interface KnownRpmInput {
  enabled: boolean;
  /** Creator's known long-form RPM in USD (replaces niche + country adjustment + seasonality). */
  longFormUsd?: number | null;
  /** Creator's known Shorts RPM in USD (replaces country Shorts RPM). */
  shortsUsd?: number | null;
  /** Creator's known Live RPM in USD (replaces live niche + country adjustment + seasonality). */
  liveUsd?: number | null;
}

export interface SpeculativeInputs {
  enabled: boolean;
  sponsorCpmUsd?: number;
  sponsoredViewShare?: number;
  paidMembersCount?: number;
  memberNetUsd?: number;
  affiliateAndMerchUsd?: number;
}

export interface EstimatorInput {
  channelLabel?: string;
  /** Target month (1 = January .. 12 = December). */
  month: number;
  /** Target year (e.g., 2026 or 2027) used for date-aware YPP & Shorts rules. */
  year: number;
  niche: NicheId;
  viewMethod: ViewMethod;
  /** Monthly views by format (always calculated separately). */
  views: {
    longForm: number;
    shorts: number;
    live: number;
  };
  /**
   * Visible toggle: apply audience country adjustment to long-form & live RPM.
   * Because AIR's audience mix is unknown, this is an explicit assumption that widens the range.
   * Both unadjusted and country-adjusted totals are always returned for comparison.
   */
  applyCountryAdjustment: boolean;
  /** Audience geography mix (independent of display currency). */
  audienceMix: AudienceMixItem[];
  /** "I know my RPM" mode: replaces niche benchmark & country adjustment with a tighter range. */
  knownRpm?: KnownRpmInput;
  /** Optional YPP inputs for date-aware eligibility & Shorts pool gating. */
  ypp?: {
    subscribers?: number | null;
    watchHours365d?: number | null;
    shortsViews90d?: number | null;
    uploads90d?: number | null;
    membershipStatus?: YppMembershipStatus;
    acceptedUpdatedTerms?: boolean;
  };
  /**
   * Optional user overrides.
   * Monetized share and video-length multipliers remain 1.00 (dropped) by default.
   */
  overrides?: {
    enableMonetizedShareAdjustment?: boolean;
    monetizedShare?: number;
    videoLengthMultiplier?: number;
    usdToInrRate?: number;
    rangeAdjustments?: RangeAdjustmentOverrides;
  };
  speculative?: SpeculativeInputs;
}

export interface MoneyRange {
  lowUsd: number;
  midUsd: number;
  highUsd: number;
  lowInr: number;
  midInr: number;
  highInr: number;
}

export interface FormatBreakdown {
  format: "longForm" | "shorts" | "live";
  views: number;
  usedKnownRpm: boolean;
  baseLowRpmUsd: number;
  baseMidRpmUsd: number;
  baseHighRpmUsd: number;
  geoMultiplier: number;
  seasonMultiplier: number;
  videoLengthMultiplier: number;
  monetizedShareMultiplier: number;
  wideningFactor: number;
  effectiveLowRpmUsd: number;
  effectiveMidRpmUsd: number;
  effectiveHighRpmUsd: number;
  revenue: MoneyRange;
  notes: string[];
}

export interface YppEvaluation {
  evaluationDateIso: string;
  ruleRegime: "pre_feb_2027" | "post_feb_2027";
  tier: "likely_full_ypp" | "likely_fan_funding_only" | "likely_ineligible" | "unknown";
  shortsPoolEligible: boolean | "unknown";
  reasons: string[];
  warnings: string[];
}

export interface ConfidenceAssessment {
  level: "high" | "medium" | "low";
  score: number;
  reasons: string[];
}

export interface TraceItem {
  label: string;
  value: string;
  sourceUrl?: string;
  isJudgmentCall?: boolean;
}

export interface SpeculativeResult {
  enabled: boolean;
  sponsorshipUsd: number;
  membershipsUsd: number;
  affiliateAndMerchUsd: number;
  totalUsd: number;
  totalInr: number;
  disclaimer: string;
}

export interface ScenarioTotals {
  formats: {
    longForm: FormatBreakdown;
    shorts: FormatBreakdown;
    live: FormatBreakdown;
  };
  totalAdAndPremium: MoneyRange;
}

export interface EstimatorResult {
  channelLabel: string;
  periodLabel: string;
  viewMethod: ViewMethod;
  rangeDescription: string;
  validationNotice: string;
  nicheSmallSampleWarning: string | null;
  countryAdjustmentApplied: boolean;
  exchangeRate: {
    usdToInr: number;
    asOf: string;
    sourceUrl: string;
  };
  ypp: YppEvaluation;
  confidence: ConfidenceAssessment;
  /** Active scenario matching input.applyCountryAdjustment */
  formats: {
    longForm: FormatBreakdown;
    shorts: FormatBreakdown;
    live: FormatBreakdown;
  };
  totalAdAndPremium: MoneyRange;
  /** Always-computed side-by-side comparison: without vs. with country adjustment */
  comparison: {
    withoutCountryAdjustment: ScenarioTotals;
    withCountryAdjustment: ScenarioTotals;
  };
  speculative: SpeculativeResult;
  trace: TraceItem[];
  warnings: string[];
}
