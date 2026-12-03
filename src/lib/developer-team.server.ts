import { sha256Hex } from "./api-token";
import { developerRecordIds, type DeveloperCompany } from "./developer-company";
import { developerUser, listDeveloperRows, readDeveloperRow, writeDeveloperRow } from "./developer-store.server";

export type CompanyRole = "owner" | "developer" | "billing" | "viewer";

export async function resolveDeveloperActor(idToken: string) {
  const who = await developerUser(idToken);
  const own = await readDeveloperRow<DeveloperCompany>(developerRecordIds.company(who.uid), who.uid);
  if (own) return { ...who, ownerUid: who.uid, role: "owner" as CompanyRole, company: own };

  const memberships = await listDeveloperRows("developer-member:", who.uid);
  let membership = memberships.find((row) => row.data["status"] === "active");
  if (!membership && who.email) {
    const email = who.email.toLowerCase();
    const invitations = await listDeveloperRows("developer-invite:");
    const invitation = invitations.find((row) => String(row.data["email"]).toLowerCase() === email && row.data["status"] === "pending");
    if (invitation) {
      const ownerUid = String(invitation.data["company_id"]);
      const role = String(invitation.data["role"]) as CompanyRole;
      const id = `developer-member:${ownerUid}:${who.uid}`;
      await writeDeveloperRow(id, who.uid, { company_id: ownerUid, member_id: who.uid, email, role, status: "active", accepted_at: new Date().toISOString() });
      await writeDeveloperRow(invitation.id, invitation.user_id, { ...invitation.data, status: "accepted", accepted_at: new Date().toISOString() });
      membership = { id, user_id: who.uid, data: { company_id: ownerUid, role, status: "active" } };
    }
  }
  if (membership) {
    const ownerUid = String(membership.data["company_id"]);
    const company = await readDeveloperRow<DeveloperCompany>(developerRecordIds.company(ownerUid), ownerUid);
    if (company) return { ...who, ownerUid, role: String(membership.data["role"]) as CompanyRole, company };
  }
  // Existing paid developers keep working without a company profile.
  return { ...who, ownerUid: who.uid, role: "owner" as CompanyRole, company: null };
}

export async function listCompanyTeam(idToken: string) {
  const actor = await resolveDeveloperActor(idToken);
  if (!actor.company) throw new Error("Register a company first.");
  const ownerUid = actor.ownerUid;
  const members = await listDeveloperRows(`developer-member:${ownerUid}:`);
  const invitations = await listDeveloperRows(`developer-invite:${ownerUid}:`);
  return {
    role: actor.role,
    owner: { id: ownerUid, email: actor.role === "owner" ? actor.email ?? null : null, role: "owner" as CompanyRole },
    members: members.filter((row) => row.data["status"] === "active").map((row) => ({
      id: row.user_id,
      email: String(row.data["email"] ?? ""),
      role: String(row.data["role"]) as CompanyRole,
      accepted_at: String(row.data["accepted_at"] ?? ""),
    })),
    invitations: invitations.filter((row) => row.data["status"] === "pending").map((row) => ({
      id: row.id,
      email: String(row.data["email"]),
      role: String(row.data["role"]) as CompanyRole,
      invited_at: String(row.data["invited_at"] ?? ""),
    })),
  };
}

export async function inviteCompanyMember(idToken: string, emailInput: string, role: Exclude<CompanyRole, "owner">) {
  const actor = await resolveDeveloperActor(idToken);
  if (actor.role !== "owner" || !actor.company) throw new Error("Only the company owner can invite teammates.");
  const email = emailInput.trim().toLowerCase();
  if (actor.email?.toLowerCase() === email) throw new Error("The company owner already has full access.");
  const hash = await sha256Hex(email);
  const id = `developer-invite:${actor.ownerUid}:${hash}`;
  const existing = await readDeveloperRow<Record<string, unknown>>(id, actor.ownerUid);
  if (existing && existing["status"] === "accepted") throw new Error("That teammate already accepted an invitation.");
  await writeDeveloperRow(id, actor.ownerUid, {
    company_id: actor.ownerUid, email, role, status: "pending", invited_at: new Date().toISOString(), invited_by: actor.uid,
  });
  return { ok: true as const };
}

export async function changeCompanyMemberRole(idToken: string, memberId: string, role: Exclude<CompanyRole, "owner">) {
  const actor = await resolveDeveloperActor(idToken);
  if (actor.role !== "owner") throw new Error("Only the company owner can change roles.");
  const id = `developer-member:${actor.ownerUid}:${memberId}`;
  const row = await readDeveloperRow<Record<string, unknown>>(id, memberId);
  if (!row || row["status"] !== "active") throw new Error("Team member not found.");
  await writeDeveloperRow(id, memberId, { ...row, role, updated_at: new Date().toISOString() });
  return { ok: true as const };
}

export async function removeCompanyMember(idToken: string, memberId: string, invitation = false) {
  const actor = await resolveDeveloperActor(idToken);
  if (actor.role !== "owner") throw new Error("Only the company owner can remove teammates.");
  const id = invitation ? memberId : `developer-member:${actor.ownerUid}:${memberId}`;
  const ownerId = invitation ? actor.ownerUid : memberId;
  const row = await readDeveloperRow<Record<string, unknown>>(id, ownerId);
  if (!row) throw new Error("Team member not found.");
  await writeDeveloperRow(id, ownerId, { ...row, status: invitation ? "cancelled" : "revoked", revoked_at: new Date().toISOString() });
  return { ok: true as const };
}
