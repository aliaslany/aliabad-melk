import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import type { AppDatabase } from "@/db";
import { systemSettings } from "@/db/schema";
import { writeAuditLog } from "@/modules/audit/service";

export const updateSettingSchema = z.discriminatedUnion("key", [
  z.object({
    key: z.literal("transfer_selective_fields_enabled"),
    value: z.boolean(),
  }),
  z.object({
    key: z.literal("rejection_reason_mode"),
    value: z.enum(["optional", "required", "disabled"]),
  }),
  z.object({
    key: z.literal("default_response_sla_hours"),
    value: z.number().int().min(1).max(168),
  }),
  z.object({
    key: z.literal("pre_sla_warning_hours_default"),
    value: z.number().int().min(1).max(23),
  }),
  z.object({
    key: z.literal("pre_handling_expiry_reminder_hours"),
    value: z.number().int().min(1).max(168),
  }),
  z.object({
    key: z.literal("sms_retry_max_attempts"),
    value: z.number().int().min(1).max(10),
  }),
  z.object({
    key: z.literal("handling_duration_anchor"),
    value: z.enum(["OFFICE_ACCEPTED_AT", "DURATION_SELECTED_AT"]),
  }),
  z.object({
    key: z.literal("approved_duration_reminder_hours"),
    value: z.number().int().min(1).max(168),
  }),
  z.object({
    key: z.literal("approved_duration_expiry_hours"),
    value: z.number().int().min(2).max(720),
  }),
  z.object({
    key: z.literal("needs_revision_reminder_hours"),
    value: z.number().int().min(1).max(336),
  }),
  z.object({
    key: z.literal("needs_revision_expiry_hours"),
    value: z.number().int().min(2).max(1440),
  }),
  z.object({
    key: z.literal("agency_verification_required_docs"),
    value: z.array(z.string().trim().min(2).max(120)).min(1).max(20),
  }),
  z.object({
    key: z.literal("referral_commission_enabled"),
    value: z.boolean(),
  }),
  z.object({
    key: z.literal("referral_commission_rate_bps"),
    value: z.object({
      status: z.enum(["UNDECIDED", "CONFIRMED"]),
      rateBps: z.number().int().min(0).max(5000).nullable(),
    }),
  }),
]);

export type SettingUpdateInput = z.infer<typeof updateSettingSchema>;

export async function listSystemSettings(db: AppDatabase) {
  return db.select().from(systemSettings).orderBy(asc(systemSettings.key));
}

export async function getSystemSettingBoolean(
  db: AppDatabase,
  key: string,
  fallback: boolean
): Promise<boolean> {
  const [row] = await db
    .select({ valueJson: systemSettings.valueJson })
    .from(systemSettings)
    .where(eq(systemSettings.key, key))
    .limit(1);
  return typeof row?.valueJson === "boolean" ? row.valueJson : fallback;
}

export async function updateSystemSetting(
  db: AppDatabase,
  params: {
    input: SettingUpdateInput;
    actorUserId: string;
    ipAddress?: string | null;
  }
) {
  const [existing] = await db
    .select()
    .from(systemSettings)
    .where(eq(systemSettings.key, params.input.key))
    .limit(1);

  // Guard: never enable referral commission without a confirmed rateBps
  if (
    params.input.key === "referral_commission_enabled" &&
    params.input.value === true
  ) {
    const [rateRow] = await db
      .select()
      .from(systemSettings)
      .where(eq(systemSettings.key, "referral_commission_rate_bps"))
      .limit(1);
    const rateObj = rateRow?.valueJson as
      | { status?: string; rateBps?: number | null }
      | undefined;
    if (rateObj?.status !== "CONFIRMED" || rateObj.rateBps === null || rateObj.rateBps === undefined) {
      const err = new Error(
        "پیش از فعال‌سازی حق‌الزحمه معرفی، باید نرخ قطعی (status=CONFIRMED و rateBps) ثبت شود."
      ) as Error & { status?: number };
      err.status = 400;
      throw err;
    }
  }

  // Guard: reminder thresholds must be strictly less than their corresponding expiry thresholds
  const pairChecks: Record<string, { pairKey: string; isReminder: boolean; label: string }> = {
    approved_duration_reminder_hours: {
      pairKey: "approved_duration_expiry_hours",
      isReminder: true,
      label: "پرونده تأییدشده",
    },
    approved_duration_expiry_hours: {
      pairKey: "approved_duration_reminder_hours",
      isReminder: false,
      label: "پرونده تأییدشده",
    },
    needs_revision_reminder_hours: {
      pairKey: "needs_revision_expiry_hours",
      isReminder: true,
      label: "پرونده نیازمند اصلاح",
    },
    needs_revision_expiry_hours: {
      pairKey: "needs_revision_reminder_hours",
      isReminder: false,
      label: "پرونده نیازمند اصلاح",
    },
  };
  const pairCfg = pairChecks[params.input.key];
  if (pairCfg && typeof params.input.value === "number") {
    const [pairRow] = await db
      .select({ valueJson: systemSettings.valueJson })
      .from(systemSettings)
      .where(eq(systemSettings.key, pairCfg.pairKey))
      .limit(1);
    const defaultPairVal =
      pairCfg.pairKey === "approved_duration_expiry_hours"
        ? 72
        : pairCfg.pairKey === "needs_revision_expiry_hours"
        ? 168
        : 24;
    const otherVal =
      typeof pairRow?.valueJson === "number" ? pairRow.valueJson : defaultPairVal;
    const invalid = pairCfg.isReminder
      ? params.input.value >= otherVal
      : params.input.value <= otherVal;
    if (invalid) {
      const err = new Error(
        `زمان یادآوری «${pairCfg.label}» باید کمتر از زمان بایگانی خودکار آن باشد.`
      ) as Error & { status?: number };
      err.status = 400;
      throw err;
    }
  }

  const [updated] = await db
    .insert(systemSettings)
    .values({
      key: params.input.key,
      valueJson: params.input.value,
      updatedByUserId: params.actorUserId,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: systemSettings.key,
      set: {
        valueJson: params.input.value,
        updatedByUserId: params.actorUserId,
        updatedAt: new Date(),
      },
    })
    .returning();

  await writeAuditLog(db, {
    actorUserId: params.actorUserId,
    action: "SYSTEM_SETTING_UPDATED",
    entityType: "system_setting",
    entityId: params.input.key,
    diff: {
      before: existing?.valueJson ?? null,
      after: params.input.value,
    },
    ipAddress: params.ipAddress ?? null,
  });

  return updated!;
}
