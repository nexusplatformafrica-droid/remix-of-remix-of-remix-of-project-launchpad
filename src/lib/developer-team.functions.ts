import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const auth = z.object({ idToken: z.string().min(20).max(12000) });
const role = z.enum(["developer", "billing", "viewer"]);

export const getCompanyTeam = createServerFn({ method: "POST" }).inputValidator(auth).handler(async ({ data }) => {
  const { listCompanyTeam } = await import("./developer-team.server");
  return listCompanyTeam(data.idToken);
});

export const inviteTeamMember = createServerFn({ method: "POST" })
  .inputValidator(auth.extend({ email: z.string().trim().email().max(254), role }))
  .handler(async ({ data }) => {
    const { inviteCompanyMember } = await import("./developer-team.server");
    return inviteCompanyMember(data.idToken, data.email, data.role);
  });

export const changeTeamRole = createServerFn({ method: "POST" })
  .inputValidator(auth.extend({ memberId: z.string().min(1).max(200), role }))
  .handler(async ({ data }) => {
    const { changeCompanyMemberRole } = await import("./developer-team.server");
    return changeCompanyMemberRole(data.idToken, data.memberId, data.role);
  });

export const removeTeamMember = createServerFn({ method: "POST" })
  .inputValidator(auth.extend({ memberId: z.string().min(1).max(240), invitation: z.boolean().default(false) }))
  .handler(async ({ data }) => {
    const { removeCompanyMember } = await import("./developer-team.server");
    return removeCompanyMember(data.idToken, data.memberId, data.invitation);
  });
