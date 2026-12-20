import crypto from "node:crypto";
import { desc, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, type AppDatabase } from "@/db";
import { agencies, auditLogs, users } from "@/db/schema";
import {
  applyForAgency,
  getPublishedAgencyBySlug,
  listPublishedAgencies,
  reviewAgencyVerification,
} from "@/modules/agencies/service";
import {
  getSystemSettingBoolean,
  updateSystemSetting,
} from "@/modules/settings/service";
import { updateSmsTemplate } from "@/modules/sms/service";
import {
  createPropertyType,
  togglePropertyTypeActive,
} from "@/modules/catalog/service";

const APP_URL =
  process.env.DATABASE_URL ??
  "postgres://aliabadmelk_app:test_app_pw@localhost:5432/aliabadmelk_test";

describe("Phase 1 — Agencies Verification, Settings Toggles, SMS Templates & Catalogs", () => {
  let appClient: ReturnType<typeof createDb>["client"];
  let appDb: AppDatabase;
  let adminUserId = "";
  let applicantUserId = "";
  const suffix = Date.now().toString(36);
  const origEncKey = process.env.DATA_ENCRYPTION_KEY;

  beforeAll(async () => {
    process.env.DATA_ENCRYPTION_KEY = crypto.randomBytes(32).toString("hex");
    ({ client: appClient, db: appDb } = createDb(APP_URL, 2));

    const [admin] = await appDb
      .insert(users)
      .values({
        phone: `094${Date.now().toString().slice(-6)}01`,
        fullName: "مدیر مرکزی تست",
      })
      .returning();
    const [applicant] = await appDb
      .insert(users)
      .values({
        phone: `094${Date.now().toString().slice(-6)}02`,
        fullName: "متقاضی دفتر",
      })
      .returning();
    adminUserId = admin!.id;
    applicantUserId = applicant!.id;
  });

  afterAll(async () => {
    process.env.DATA_ENCRYPTION_KEY = origEncKey;
    await appClient.end({ timeout: 5 });
  });

  it("hides unapproved agencies from public directory, encrypts license, and publishes only after approval", async () => {
    const slug = `pilot-${suffix}`;
    const created = await applyForAgency(appDb, {
      applicantUserId,
      input: {
        nameFa: "دفتر املاک پایلوت",
        slug,
        managerName: "مدیر تست",
        publicPhone: "01730000000",
        licenseNumber: "LIC-998877",
      },
    });
    expect(created.status).toBe("PENDING_VERIFICATION");

    // License must be encrypted at rest (v1:...)
    const [rawAgency] = await appDb
      .select()
      .from(agencies)
      .where(eq(agencies.id, created.id))
      .limit(1);
    expect(rawAgency?.licenseNumberEncrypted?.startsWith("v1:")).toBe(true);
    expect(rawAgency?.licenseNumberEncrypted).not.toContain("LIC-998877");

    // Must NOT appear in public directory or slug lookup yet
    expect(await getPublishedAgencyBySlug(appDb, slug)).toBeNull();
    const beforeList = await listPublishedAgencies(appDb);
    expect(beforeList[0]?.isCentralDefault).toBe(true);
    expect(beforeList.some((a) => a.slug === slug)).toBe(false);

    // Approve + publish
    const approved = await reviewAgencyVerification(appDb, {
      agencyId: created.id,
      actorUserId: adminUserId,
      input: { status: "APPROVED", isPublishedPublicly: true, checklist: { license: true } },
    });
    expect(approved.status).toBe("APPROVED");
    expect(approved.isPublishedPublicly).toBe(true);

    const pub = await getPublishedAgencyBySlug(appDb, slug);
    expect(pub?.nameFa).toBe("دفتر املاک پایلوت");
    expect("licenseNumberEncrypted" in (pub ?? {})).toBe(false);

    // Default central agency must always remain first
    const afterList = await listPublishedAgencies(appDb);
    expect(afterList[0]?.slug).toBe("aliabad-melk");
    expect(afterList.some((a) => a.slug === slug)).toBe(true);

    // Central default cannot be suspended
    const [central] = await appDb
      .select()
      .from(agencies)
      .where(eq(agencies.isCentralDefault, true));
    await expect(
      reviewAgencyVerification(appDb, {
        agencyId: central!.id,
        actorUserId: adminUserId,
        input: { status: "SUSPENDED" },
      })
    ).rejects.toThrow();
  });

  it("toggles transfer_selective_fields_enabled and records before/after diff in audit_logs", async () => {
    expect(
      await getSystemSettingBoolean(appDb, "transfer_selective_fields_enabled", false)
    ).toBe(true);

    await updateSystemSetting(appDb, {
      input: { key: "transfer_selective_fields_enabled", value: false },
      actorUserId: adminUserId,
    });
    expect(
      await getSystemSettingBoolean(appDb, "transfer_selective_fields_enabled", true)
    ).toBe(false);

    const [audit] = await appDb
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.entityId, "transfer_selective_fields_enabled"))
      .orderBy(desc(auditLogs.createdAt))
      .limit(1);
    expect(audit?.action).toBe("SYSTEM_SETTING_UPDATED");
    expect(audit?.diffJson).toEqual({ before: true, after: false });

    // Restore default true
    await updateSystemSetting(appDb, {
      input: { key: "transfer_selective_fields_enabled", value: true },
      actorUserId: adminUserId,
    });

    // Referral commission cannot be enabled while rate is UNDECIDED
    await expect(
      updateSystemSetting(appDb, {
        input: { key: "referral_commission_enabled", value: true },
        actorUserId: adminUserId,
      })
    ).rejects.toThrow(/نرخ قطعی/);
  });

  it("updates Melipayamak bodyId template and creates/toggles property types", async () => {
    const updatedTpl = await updateSmsTemplate(appDb, {
      eventCode: "OTP_LOGIN",
      melipayamakBodyId: "554433",
      actorUserId: adminUserId,
    });
    expect(updatedTpl.melipayamakBodyId).toBe("554433");

    const code = `TEST_TYPE_${suffix.toUpperCase()}`.slice(0, 35);
    const createdPt = await createPropertyType(appDb, {
      input: { code, nameFa: "ملک تستی", category: "OTHER", sortOrder: 120 },
      actorUserId: adminUserId,
    });
    expect(createdPt.isActive).toBe(true);

    const toggled = await togglePropertyTypeActive(appDb, {
      id: createdPt.id,
      isActive: false,
      actorUserId: adminUserId,
    });
    expect(toggled.isActive).toBe(false);

    // Reset OTP_LOGIN bodyId back to null cleanly
    await updateSmsTemplate(appDb, {
      eventCode: "OTP_LOGIN",
      melipayamakBodyId: null,
      actorUserId: adminUserId,
    });
  });
});
