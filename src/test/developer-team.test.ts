import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ user: vi.fn(), read: vi.fn(), list: vi.fn(), write: vi.fn() }));
vi.mock("@/lib/developer-store.server", () => ({
  developerUser: mocks.user,
  readDeveloperRow: mocks.read,
  listDeveloperRows: mocks.list,
  writeDeveloperRow: mocks.write,
}));

import { changeCompanyMemberRole, inviteCompanyMember } from "@/lib/developer-team.server";

const company = { company_name: "Acme", representative: "Ada", country: "UG", contact: "ada@acme.test", about: "A streaming software company", status: "active" };

describe("company team roles", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.list.mockResolvedValue([]);
    mocks.write.mockResolvedValue(undefined);
  });

  it("lets the company owner invite a developer", async () => {
    mocks.user.mockResolvedValue({ uid: "owner", email: "owner@acme.test", admin: false });
    mocks.read.mockImplementation(async (id: string) => id === "developer-company:owner" ? company : null);
    await inviteCompanyMember("token", "dev@acme.test", "developer");
    expect(mocks.write).toHaveBeenCalledWith(expect.stringMatching(/^developer-invite:owner:/), "owner", expect.objectContaining({ email: "dev@acme.test", role: "developer", status: "pending" }));
  });

  it("does not let a billing member change another teammate's role", async () => {
    mocks.user.mockResolvedValue({ uid: "billing-user", email: "billing@acme.test", admin: false });
    mocks.read.mockImplementation(async (id: string) => id === "developer-company:owner" ? company : null);
    mocks.list.mockImplementation(async (prefix: string) => prefix === "developer-member:" ? [{ id: "developer-member:owner:billing-user", user_id: "billing-user", data: { company_id: "owner", role: "billing", status: "active" } }] : []);
    await expect(changeCompanyMemberRole("token", "developer-user", "viewer")).rejects.toThrow("Only the company owner");
    expect(mocks.write).not.toHaveBeenCalled();
  });
});
