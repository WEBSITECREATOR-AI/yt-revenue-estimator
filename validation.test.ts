import { describe, expect, it } from "vitest";
import { MAX_SAFE_MONTHLY_VIEWS, parseRpmInput, parseViewInput } from "@/lib/validation";

describe("Input validation (blank, zero, negative, very large)", () => {
  it("flags blank view inputs clearly and treats them as 0", () => {
    const res = parseViewInput("", "Long-form views");
    expect(res.value).toBe(0);
    expect(res.severity).toBe("info");
    expect(res.message).toContain("blank");
  });

  it("accepts explicit zero without an error", () => {
    const res = parseViewInput("0", "Shorts views");
    expect(res.value).toBe(0);
    expect(res.severity).toBe("ok");
    expect(res.message).toBeNull();
  });

  it("rejects negative view inputs with an error and clamps to 0", () => {
    const res = parseViewInput("-50000", "Long-form views");
    expect(res.value).toBe(0);
    expect(res.severity).toBe("error");
    expect(res.message).toContain("negative");
  });

  it("warns on >1B views and caps >10B views cleanly", () => {
    const high = parseViewInput("2500000000", "Shorts views");
    expect(high.value).toBe(2_500_000_000);
    expect(high.severity).toBe("warning");
    expect(high.message).toContain("1B");

    const huge = parseViewInput("99000000000", "Shorts views");
    expect(huge.value).toBe(MAX_SAFE_MONTHLY_VIEWS);
    expect(huge.severity).toBe("error");
    expect(huge.message).toContain("capped");
  });

  it("flags negative and unusually high RPM inputs", () => {
    const neg = parseRpmInput("-1.5", "longForm");
    expect(neg.value).toBe(0);
    expect(neg.severity).toBe("error");

    const highShorts = parseRpmInput("12", "shorts");
    expect(highShorts.value).toBe(12);
    expect(highShorts.severity).toBe("warning");

    const hugeLong = parseRpmInput("5000", "longForm");
    expect(hugeLong.value).toBe(1000);
    expect(hugeLong.severity).toBe("error");
  });
});
