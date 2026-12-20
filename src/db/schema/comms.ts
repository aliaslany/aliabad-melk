import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { agencies, users } from "./identity";

export const smsMessageStatusEnum = pgEnum("sms_message_status", [
  "QUEUED",
  "SENT",
  "DELIVERED",
  "FAILED",
  "SKIPPED_OPT_OUT",
  "SKIPPED_DUP",
]);

export const smsTemplates = pgTable(
  "sms_templates",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    eventCode: text("event_code").notNull(), // OTP_LOGIN + 11 Article 32 events
    nameFa: text("name_fa").notNull(),
    melipayamakBodyId: text("melipayamak_body_id"),
    bodyPreviewFa: text("body_preview_fa").notNull(),
    paramOrderJson: jsonb("param_order_json").$type<string[]>().default([]),
    isSystem: boolean("is_system").notNull().default(true),
    isEnabled: boolean("is_enabled").notNull().default(true),
    updatedByUserId: uuid("updated_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex("uq_sms_templates_event_code").on(t.eventCode)]
);

export const smsBatches = pgTable(
  "sms_batches",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    agencyId: uuid("agency_id")
      .notNull()
      .references(() => agencies.id, { onDelete: "restrict" }),
    createdByUserId: uuid("created_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    senderNumber: text("sender_number"),
    messageText: text("message_text").notNull(),
    selectedListingIdsJson: jsonb("selected_listing_ids_json").$type<string[]>().default([]),
    recipientCount: integer("recipient_count").notNull().default(0),
    estimatedSegments: integer("estimated_segments").notNull().default(0),
    estimatedCostRial: bigint("estimated_cost_rial", { mode: "number" }).notNull().default(0),
    status: text("status").notNull().default("QUEUED"), // QUEUED | PROCESSING | COMPLETED | PARTIAL_FAILURE
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("idx_sms_batches_agency").on(t.agencyId, t.createdAt)]
);

/**
 * Per-app & per-agency SMS ledger (also solves shared Melipayamak balance tracking).
 */
export const smsMessages = pgTable(
  "sms_messages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    agencyId: uuid("agency_id").references(() => agencies.id, { onDelete: "restrict" }),
    batchId: uuid("batch_id").references(() => smsBatches.id, { onDelete: "restrict" }),
    recipientUserId: uuid("recipient_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    recipientPhone: text("recipient_phone").notNull(),
    senderNumber: text("sender_number"),
    eventCode: text("event_code").notNull(),
    provider: text("provider").notNull().default("melipayamak"),
    providerRecId: text("provider_rec_id"),
    providerStatusCode: text("provider_status_code"),
    bodyText: text("body_text"),
    segments: integer("segments").notNull().default(1),
    costRial: bigint("cost_rial", { mode: "number" }).notNull().default(0),
    dedupKey: text("dedup_key"),
    status: smsMessageStatusEnum("status").notNull().default("QUEUED"),
    attempts: integer("attempts").notNull().default(0),
    lastError: text("last_error"),
    nextRetryAt: timestamp("next_retry_at", { withTimezone: true }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("uq_sms_messages_dedup").on(t.dedupKey),
    index("idx_sms_messages_queue").on(t.status, t.nextRetryAt),
    index("idx_sms_messages_agency").on(t.agencyId, t.createdAt),
    index("idx_sms_messages_rec_id").on(t.providerRecId),
  ]
);

export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    agencyId: uuid("agency_id").references(() => agencies.id, { onDelete: "restrict" }),
    kind: text("kind").notNull(),
    titleFa: text("title_fa").notNull(),
    bodyFa: text("body_fa").notNull(),
    metaJson: jsonb("meta_json").$type<Record<string, unknown>>().default({}),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("idx_notifications_user_read").on(t.userId, t.readAt, t.createdAt)]
);
