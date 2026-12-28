import benchmarks from "@/config/benchmarks.json";
import { EstimatorInput, YppEvaluation } from "./types";

/**
 * Date-aware YouTube Partner Program (YPP) & Shorts Creator Pool evaluator.
 * Verified against YouTube Help:
 * - https://support.google.com/youtube/answer/12843009?hl=en
 * - https://support.google.com/youtube/answer/12504220?hl=en
 */
export function evaluateYppEligibility(input: EstimatorInput): YppEvaluation {
  const monthStr = String(input.month).padStart(2, "0");
  const evaluationDateIso = `${input.year}-${monthStr}-01`;
  const isPostFeb2027 = evaluationDateIso >= benchmarks.yppRules.policyChangeDate;
  const ruleRegime = isPostFeb2027 ? "post_feb_2027" : "pre_feb_2027";

  const ypp = input.ypp ?? {};
  const status = ypp.membershipStatus ?? "unknown";
  const subs = ypp.subscribers ?? null;
  const watchHours = ypp.watchHours365d ?? null;
  const explicitShorts90d =
    ypp.shortsViews90d !== undefined && ypp.shortsViews90d !== null
      ? ypp.shortsViews90d
      : null;
  const effectiveShorts90d =
    explicitShorts90d !== null
      ? explicitShorts90d
      : input.views.shorts > 0
      ? input.views.shorts * 3
      : null;
  const uploads90d = ypp.uploads90d ?? null;

  const reasons: string[] = [];
  const warnings: string[] = [];

  if (isPostFeb2027) {
    reasons.push(
      "Post-Feb 1, 2027 YPP rules apply: new applicants need 1,000 subscribers plus 8,000 qualified watch hours (365d) or 20M qualified Shorts views (90d)."
    );
  } else {
    reasons.push(
      "Pre-Feb 1, 2027 YPP rules apply: 1,000 subscribers plus 4,000 qualified watch hours (365d) or 10M qualified Shorts views (90d)."
    );
  }

  // Shorts Creator Pool ongoing 10M/90d rule effective Feb 1, 2027 for ALL creators
  let shortsPoolEligible: boolean | "unknown" = "unknown";
  if (input.views.shorts === 0) {
    shortsPoolEligible = true;
  } else if (isPostFeb2027) {
    if (effectiveShorts90d !== null) {
      shortsPoolEligible =
        effectiveShorts90d >= benchmarks.yppRules.shortsCreatorPoolOngoingPostChange.shortsViews90d;
      if (!shortsPoolEligible) {
        warnings.push(
          `From Feb 1, 2027, earning from the Shorts Creator Pool requires >=10M qualified Shorts views in the preceding 90 days (estimated/entered 90d Shorts views: ${effectiveShorts90d.toLocaleString()}). Long-form YPP earnings are unaffected.`
        );
      } else {
        reasons.push(
          "Meets the Feb 1, 2027 ongoing Shorts Creator Pool bar (>=10M Shorts views / 90d)."
        );
      }
    } else {
      warnings.push(
        "From Feb 1, 2027, Shorts ad & Premium earnings require >=10M qualified Shorts views in the preceding 90 days."
      );
    }
  } else {
    shortsPoolEligible = true;
  }

  // Existing YPP member handling (not impacted by 8,000h / 20M entry bar increase)
  if (status === "existing_member") {
    reasons.push(
      "Existing YPP member: not impacted by the Feb 1, 2027 entry threshold increase for long-form monetization."
    );
    if (isPostFeb2027 && ypp.acceptedUpdatedTerms === false) {
      warnings.push(
        "Existing YPP members must accept the updated monetization modules in YouTube Studio by Jan 31, 2027, or earnings pause from Feb 1, 2027 until accepted."
      );
    }
    return {
      evaluationDateIso,
      ruleRegime,
      tier: "likely_full_ypp",
      shortsPoolEligible,
      reasons,
      warnings,
    };
  }

  // If no explicit YPP eligibility metrics were provided, keep tier unknown (do not falsely mark ineligible)
  if (subs === null && watchHours === null && explicitShorts90d === null) {
    reasons.push(
      "Subscriber count and watch-hour metrics not provided; YPP status is assumed monetized for estimation unless you specify otherwise."
    );
    return {
      evaluationDateIso,
      ruleRegime,
      tier: "unknown",
      shortsPoolEligible,
      reasons,
      warnings,
    };
  }

  const fullRule = isPostFeb2027
    ? benchmarks.yppRules.fullMonetizationPostChangeNewApplicant
    : benchmarks.yppRules.fullMonetizationPreChange;
  const fanRule = benchmarks.yppRules.fanFundingTier;

  const meetsFullSubs = subs !== null && subs >= fullRule.subscribers;
  const meetsFullWatch = watchHours !== null && watchHours >= fullRule.watchHours365d;
  const meetsFullShorts = effectiveShorts90d !== null && effectiveShorts90d >= fullRule.shortsViews90d;

  if (meetsFullSubs && (meetsFullWatch || meetsFullShorts)) {
    reasons.push(
      `Meets ${isPostFeb2027 ? "new-applicant (Feb 2027+)" : "current"} full YPP ad-revenue thresholds.`
    );
    return {
      evaluationDateIso,
      ruleRegime,
      tier: "likely_full_ypp",
      shortsPoolEligible,
      reasons,
      warnings,
    };
  }

  const meetsFanSubs = subs !== null && subs >= fanRule.subscribers;
  const meetsFanWatch = watchHours !== null && watchHours >= fanRule.watchHours365d;
  const meetsFanShorts = effectiveShorts90d !== null && effectiveShorts90d >= fanRule.shortsViews90d;
  const meetsUploads = uploads90d === null || uploads90d >= fanRule.uploads90d;

  if (meetsFanSubs && meetsUploads && (meetsFanWatch || meetsFanShorts)) {
    reasons.push(
      "Meets Fan-Funding Early Access tier (500 subs + 3,000 watch hours or 3M Shorts views), which unlocks memberships/Supers but NOT ad revenue."
    );
    warnings.push(
      "Fan-Funding tier does not include Watch Page or Shorts Feed ad revenue share."
    );
    return {
      evaluationDateIso,
      ruleRegime,
      tier: "likely_fan_funding_only",
      shortsPoolEligible: false,
      reasons,
      warnings,
    };
  }

  if (subs !== null && subs < fanRule.subscribers) {
    reasons.push(`Below 500 subscribers (${subs.toLocaleString()}).`);
  }
  if (watchHours !== null && watchHours < fullRule.watchHours365d) {
    reasons.push(
      `Watch hours (${watchHours.toLocaleString()}) below full YPP threshold (${fullRule.watchHours365d.toLocaleString()}).`
    );
  }
  if (effectiveShorts90d !== null && effectiveShorts90d < fullRule.shortsViews90d) {
    reasons.push(
      `90-day Shorts views (${effectiveShorts90d.toLocaleString()}) below full YPP threshold (${fullRule.shortsViews90d.toLocaleString()}).`
    );
  }

  return {
    evaluationDateIso,
    ruleRegime,
    tier: "likely_ineligible",
    shortsPoolEligible: false,
    reasons,
    warnings,
  };
}
