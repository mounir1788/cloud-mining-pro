import { beforeEach, describe, expect, it } from "vitest";
import { db, resetDb, makeUser, key } from "../helpers/db";
import { updateSetting, getSettings } from "@/server/services/settings";
import { setUserStatus, setUserRole, listUsers } from "@/server/services/admin-users";
import { createTicket, replyTicket, getTicket, setTicketStatus } from "@/server/services/support";
import { saveFaq, listPublishedFaqs, saveContentBlock, getContent, saveAnnouncement, listActiveAnnouncements } from "@/server/services/cms";
import { createPlan } from "@/server/services/plans";
import { getAdminStats, getUserCharts } from "@/server/services/stats";
import { createSession, validateSessionToken } from "@/server/auth/sessions";
import { createDemoDeposit } from "@/server/services/deposits";
import { hitRateLimit } from "@/server/services/rate-limit";

describe("platform settings", () => {
  beforeEach(resetDb);

  it("validates values and keeps a before/after history in the audit log", async () => {
    const admin = await makeUser({ role: "ADMIN" });
    await updateSetting(db, "simulation.rewardMultiplier", "1.2500", admin.actor);
    await updateSetting(db, "simulation.rewardMultiplier", "0.8000", admin.actor);
    await expect(updateSetting(db, "simulation.rewardMultiplier", "50", admin.actor)).rejects.toThrow();
    await expect(updateSetting(db, "deposits.autoConfirm", "yes", admin.actor)).rejects.toThrow();
    expect((await getSettings(db))["simulation.rewardMultiplier"]).toBe("0.8000");
    const history = await db.auditLog.findMany({ where: { entityId: "simulation.rewardMultiplier" }, orderBy: { createdAt: "asc" } });
    expect(history.map((h) => (h.after as { value: string }).value)).toEqual(["1.2500", "0.8000"]);
    expect((history[1].before as { value: string }).value).toBe("1.2500");
  });
});

describe("user management", () => {
  beforeEach(resetDb);

  it("suspension revokes sessions; admins cannot suspend themselves", async () => {
    const admin = await makeUser({ role: "ADMIN" });
    const u = await makeUser();
    const { token } = await createSession(db, u.id);
    await setUserStatus(db, admin.actor, u.id, "SUSPENDED", "abuse");
    expect(await validateSessionToken(db, token)).toBeNull();
    await expect(setUserStatus(db, admin.actor, admin.id, "SUSPENDED")).rejects.toMatchObject({ code: "CANNOT_MODIFY_SELF" });
    await setUserStatus(db, admin.actor, u.id, "ACTIVE");
    expect((await db.user.findUniqueOrThrow({ where: { id: u.id } })).status).toBe("ACTIVE");
  });

  it("role changes force re-login and are audited", async () => {
    const admin = await makeUser({ role: "ADMIN" });
    const u = await makeUser();
    const { token } = await createSession(db, u.id);
    await setUserRole(db, admin.actor, u.id, "SUPPORT");
    expect(await validateSessionToken(db, token)).toBeNull();
    const row = await db.user.findUniqueOrThrow({ where: { id: u.id }, include: { role: true } });
    expect(row.role.name).toBe("SUPPORT");
    expect(await db.auditLog.count({ where: { action: "user.role_change" } })).toBe(1);
  });

  it("searches users by e-mail or name", async () => {
    await makeUser({ email: "findme@example.org" });
    await makeUser();
    const r = await listUsers(db, { q: "FINDME" });
    expect(r.total).toBe(1);
    expect(r.items[0].email).toBe("findme@example.org");
  });
});

describe("support tickets (ownership / IDOR)", () => {
  beforeEach(resetDb);

  it("users only see and reply to their own tickets", async () => {
    const alice = await makeUser();
    const bob = await makeUser();
    const staff = await makeUser({ role: "SUPPORT" });
    const t = await createTicket(db, alice.actor, { subject: "Question", message: "How do rewards work?" });
    expect(await getTicket(db, t.id, bob.id)).toBeNull();
    await expect(replyTicket(db, bob.actor, t.id, { message: "hijack" }, false)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(setTicketStatus(db, bob.actor, t.id, "CLOSED", false)).rejects.toMatchObject({ code: "NOT_FOUND" });

    await replyTicket(db, staff.actor, t.id, { message: "They are simulated daily." }, true);
    const full = await getTicket(db, t.id, alice.id);
    expect(full?.status).toBe("ANSWERED");
    expect(full?.messages).toHaveLength(2);
    expect(await db.notification.count({ where: { userId: alice.id, key: "notif.ticketReplied" } })).toBe(1);
    await expect(setTicketStatus(db, alice.actor, t.id, "OPEN", false)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("CMS", () => {
  beforeEach(resetDb);

  it("manages multilingual FAQ, content blocks and announcements", async () => {
    const admin = await makeUser({ role: "ADMIN" });
    await saveFaq(db, admin.actor, null, {
      questionEn: "Q en?", answerEn: "A en.", questionAr: "سؤال؟", answerAr: "جواب.", questionFr: "Q fr ?", answerFr: "R fr.", sortOrder: 1, isPublished: true,
    });
    expect((await listPublishedFaqs(db, "ar"))[0].question).toBe("سؤال؟");
    await saveContentBlock(db, admin.actor, "home.heroTitle", "fr", "Titre de démo");
    expect((await getContent(db, "fr"))["home.heroTitle"]).toBe("Titre de démo");
    await expect(saveContentBlock(db, admin.actor, "demo.notice", "en", "hidden")).rejects.toMatchObject({ code: "INVALID_REQUEST" });
    await saveAnnouncement(db, admin.actor, null, {
      titleEn: "Maintenance", titleAr: "صيانة", titleFr: "Maintenance", bodyEn: "Body", bodyAr: "نص", bodyFr: "Corps", level: "WARNING", isActive: true,
    });
    expect((await listActiveAnnouncements(db, "en"))[0].title).toBe("Maintenance");
  });

  it("rejects duplicate plan slugs", async () => {
    const admin = await makeUser({ role: "ADMIN" });
    await expect(
      createPlan(db, admin.actor, { slug: "starter", name: "Dup", hashrateTh: "1", durationDays: 1, priceUsdt: "1", dailyRewardPerTh: "0.01" }),
    ).rejects.toMatchObject({ code: "SLUG_TAKEN" });
  });
});

describe("statistics", () => {
  beforeEach(resetDb);

  it("aggregates demo figures for admin and user charts", async () => {
    const u = await makeUser();
    await createDemoDeposit(db, u.actor, { amount: "120", method: "DEMO_CARD", idempotencyKey: key() });
    const stats = await getAdminStats(db);
    expect(stats.users.total).toBe(1);
    expect(stats.deposits.confirmedSum).toBe("120.00");
    expect(stats.series).toHaveLength(30);
    const charts = await getUserCharts(db, u.id, 30);
    expect(charts.balanceHistory.at(-1)?.balance).toBe("120.00");
    expect(charts.transactions.at(-1)?.deposits).toBe("120.00");
  });
});

describe("rate limiting", () => {
  beforeEach(resetDb);

  it("counts atomically across concurrent hits", async () => {
    const results = await Promise.all(Array.from({ length: 20 }, () => hitRateLimit(db, "test:key", 5, 60)));
    expect(results.filter((r) => r.ok)).toHaveLength(5);
  });
});
