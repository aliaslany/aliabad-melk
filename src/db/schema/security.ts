import {
  boolean,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { agencies, users } from "./identity";
import { documents } from "./realestate";

export const consentRecords = pgTable(
  "consent_records",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    agencyId: uuid("agency_id").references(() => agencies.id, { onDelete: "restrict" }),
    phone: text("phone"),
    consentType: text("consent_type").notNull(), // DATA_PROCESSING | SMS_PROMOTIONAL | CASE_TRANSFER | PRIVACY_POLICY
    granted: boolean("granted").notNull(),
    policyVersion: text("policy_version").notNull().default("v1"),
    metaJson: jsonb("meta_json").$type<Record<string, unknown>>().default({}),
    ipAddress: text("ip_address"),
    recordedAt: timestamp("recorded_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("idx_consent_phone_type").on(t.phone, t.consentType, t.recordedAt)]
);

/**
 * Append-only audit log (UPDATE & DELETE revoked from runtime DB role).
 */
export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    actorUserId: uuid("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    agencyId: uuid("agency_id").references(() => agencies.id, { onDelete: "restrict" }),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id"),
    reason: text("reason"),
    diffJson: jsonb("diff_json").$type<Record<string, unknown>>().default({}),
    ipAddress: text("ip_address"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("idx_audit_logs_agency_time").on(t.agencyId, t.createdAt),
    index("idx_audit_logs_actor_time").on(t.actorUserId, t.createdAt),
  ]
);

/**
 * Append-only sensitive-data & private-document access log.
 */
export const accessLogs = pgTable(
  "access_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    actorUserId: uuid("actor_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    agencyId: uuid("agency_id").references(() => agencies.id, { onDelete: "restrict" }),
    resourceType: text("resource_type").notNull(), // DOCUMENT | OWNER_PHONE | DEED | BREAK_GLASS_CASE
    resourceId: text("resource_id").notNull(),
    isBreakGlass: boolean("is_break_glass").notNull().default(false),
    justification: text("justification"),
    ipAddress: text("ip_address"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("idx_access_logs_resource").on(t.resourceType, t.resourceId, t.createdAt)]
);

export const fileAccessPermissions = pgTable(
  "file_access_permissions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    documentId: uuid("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "restrict" }),
    agencyId: uuid("agency_id").references(() => agencies.id, { onDelete: "restrict" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "restrict" }),
    canDownload: boolean("can_download").notNull().default(true),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    grantedByUserId: uuid("granted_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("idx_file_perms_doc_user").on(t.documentId, t.userId, t.revokedAt)]
);

/**
 * Central Admin configurable flags, including:
 * - transfer_selective_fields_enabled (true by default)
 * - rejection_reason_mode ("optional" | "required" | "disabled")
 * - referral_commission_enabled (false until finalized)
 * - referral_commission_rate_bps (null until finalized: 0.3% = 30, 3% = 300)
 */
export const systemSettings = pgTable("system_settings", {
  key: text("key").primaryKey(),
  valueJson: jsonb("value_json").notNull(),
  description: text("description"),
  updatedByUserId: uuid("updated_by_user_id").references(() => users.id, {
    onDelete: "set null",
  }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});
