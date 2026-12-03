import { describe, expect, it } from "vitest";
import {
  DEVELOPER_PROCESSING_FEE_USD,
  DEVELOPER_TRIAL_DAYS,
  confirmedTrialSubscription,
  expiredDeveloperMessage,
  isDeveloperInternalRecord,
  type DeveloperOrder,
} from "@/lib/developer-company";
import { activeDevPlan, devPlan } from "@/lib/developer-plans";

const order: DeveloperOrder = {
  id: "11111111-1111-4111-8111-111111111111",
  user_id: "company-owner",
  status: "pending",
  method: "card",
  tier: "api_trial",
  duration_days: 7,
  amount: 2.34,
  currency: "USD",
};

describe("developer company trial", () => {
  it("charges a USD 2.34 processing fee", () => {
    expect(DEVELOPER_PROCESSING_FEE_USD).toBe(2.34);
  });

  it("gives exactly seven days of unlimited trial access after confirmed payment", () => {
    const start = Date.parse("2026-12-03T12:00:00.000Z");
    const trial = confirmedTrialSubscription(order, start);
    expect(DEVELOPER_TRIAL_DAYS).toBe(7);
    expect(trial.expires_at).toBe("2026-12-10T12:00:00.000Z");
    expect(devPlan("api_trial")).toMatchObject({ monthlyRequests: null, keys: 1 });
    expect(activeDevPlan([trial], Date.parse("2026-12-10T11:59:59.999Z"))?.plan.id).toBe("api_trial");
    expect(activeDevPlan([trial], Date.parse("2026-12-10T12:00:00.000Z"))).toBeNull();
  });

  it("tells expired callers to subscribe on the developer page", () => {
    expect(expiredDeveloperMessage("https://moviemax.example")).toBe("Developer trial or plan expired. Please subscribe at https://moviemax.example/developer");
  });

  it("keeps company, order, key, usage and team records out of paid access lists", () => {
    for (const id of ["developer-company:u", "developer-order:t", "developer-key:h", "developer-usage:h:202612", "developer-member:o:u", "developer-invite:o:h"]) {
      expect(isDeveloperInternalRecord(id)).toBe(true);
    }
    expect(isDeveloperInternalRecord("developer-subscription:t")).toBe(false);
  });
});
