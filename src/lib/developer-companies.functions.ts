import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const auth = z.object({ idToken: z.string().min(20).max(12000) });
const company = z.object({
  company_name: z.string().trim().min(2).max(120),
  representative: z.string().trim().min(2).max(120),
  country: z.string().trim().regex(/^[A-Z]{2}$/),
  contact: z.string().trim().min(5).max(160),
  about: z.string().trim().min(20).max(1200),
});

export const registerCompany = createServerFn({ method: "POST" })
  .inputValidator(auth.extend({ company }))
  .handler(async ({ data }) => {
    const { registerDeveloperCompany } = await import("./developer-companies.server");
    return registerDeveloperCompany(data.idToken, data.company);
  });

export const getMyCompany = createServerFn({ method: "POST" })
  .inputValidator(auth)
  .handler(async ({ data }) => {
    const { getDeveloperCompany } = await import("./developer-companies.server");
    return getDeveloperCompany(data.idToken);
  });

export const listDevelopers = createServerFn({ method: "POST" })
  .inputValidator(auth)
  .handler(async ({ data }) => {
    const { listAdminDevelopers } = await import("./developer-companies.server");
    return listAdminDevelopers(data.idToken);
  });

export const manageDeveloper = createServerFn({ method: "POST" })
  .inputValidator(auth.extend({ userId: z.string().min(1).max(200), action: z.enum(["activate", "deactivate"]), planId: z.string().max(50).optional(), days: z.union([z.literal(7), z.literal(30), z.literal(365)]).optional() }))
  .handler(async ({ data }) => {
    const { manageDeveloperCompany } = await import("./developer-companies.server");
    return manageDeveloperCompany(data.idToken, { userId: data.userId, action: data.action, ...(data.planId ? { planId: data.planId } : {}), ...(data.days ? { days: data.days } : {}) });
  });

const orderShape = z.object({
  id: z.string().uuid(), user_id: z.string().min(1).max(200), method: z.enum(["mobile_money", "link", "card", "google_pay", "apple_pay", "paypal"]),
  status: z.string().max(30), amount: z.number().positive().finite(), base_amount: z.number().positive().finite(), currency: z.string().regex(/^[A-Z]{3}$/),
  plan_id: z.string().max(100), plan_name: z.string().max(160), tier: z.literal("api_trial"), duration_days: z.literal(7), device_limit: z.number().int().positive().max(10),
  reference: z.string().max(200), created_at: z.string().datetime(),
}).passthrough();

export const saveRegistrationOrder = createServerFn({ method: "POST" })
  .inputValidator(auth.extend({ order: orderShape }))
  .handler(async ({ data }) => {
    const { saveDeveloperOrder } = await import("./developer-orders.server");
    return saveDeveloperOrder(data.idToken, data.order as never);
  });

export const readRegistrationOrder = createServerFn({ method: "POST" })
  .inputValidator(auth.extend({ txId: z.string().uuid() }))
  .handler(async ({ data }) => {
    const { readDeveloperOrder } = await import("./developer-orders.server");
    return readDeveloperOrder(data.idToken, data.txId);
  });

export const attachRegistrationOrder = createServerFn({ method: "POST" })
  .inputValidator(auth.extend({ txId: z.string().uuid(), method: z.enum(["mobile_money", "card", "google_pay", "apple_pay", "paypal"]), internalReference: z.string().max(240).optional(), msisdn: z.string().max(30).optional(), provider: z.string().max(80).optional() }))
  .handler(async ({ data }) => {
    const { attachDeveloperOrder } = await import("./developer-orders.server");
    return attachDeveloperOrder(data.idToken, data.txId, { method: data.method, ...(data.internalReference ? { internalReference: data.internalReference } : {}), ...(data.msisdn ? { msisdn: data.msisdn } : {}), ...(data.provider ? { provider: data.provider } : {}) });
  });

export const syncRegistrationOrder = createServerFn({ method: "POST" })
  .inputValidator(auth.extend({ txId: z.string().uuid() }))
  .handler(async ({ data }) => {
    const { syncDeveloperOrder } = await import("./developer-orders.server");
    return syncDeveloperOrder(data.idToken, data.txId);
  });
