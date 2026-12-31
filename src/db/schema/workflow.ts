import {
  bigint,
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { agencies, users } from "./identity";
import { dealTypes, locationRequests, locations, propertyTypes } from "./catalog";
import { documents } from "./realestate";

export const requestKindEnum = pgEnum("request_kind", ["PROPERTY_FILE", "CLIENT_REQUEST"]);

export const handlingDurationEnum = pgEnum("handling_duration_code", [
  "3D",
  "7D",
  "15D",
  "1M",
  "2M",
  "3M",
  "6M",
]);

export const officeResponseStatusEnum = pgEnum("office_response_status", [
  "PENDING",
  "ACCEPTED",
  "REJECTED",
  "NEEDS_REVISION",
  "NO_RESPONSE",
]);

export const caseStatusEnum = pgEnum("case_status", [
  "DRAFT",
  "PENDING_OFFICE_RESPONSE",
  "NEEDS_REVISION",
  "APPROVED",
  "ACTIVE_HANDLING",
  "REJECTED_BY_OFFICE",
  "NO_RESPONSE",
  "EXPIRED",
  "DEAL_CLOSED",
  "CLOSED_BY_CUSTOMER",
  "TRANSFERRED",
  "ARCHIVED",
]);

export const recordVersionStatusEnum = pgEnum("record_version_status", [
  "DRAFT",
  "PENDING_REVIEW",
  "APPROVED",
  "REJECTED",
]);

export const recordLocationRelationEnum = pgEnum("record_location_relation", [
  "PRIMARY_PROPERTY",
  "DESIRED_AREA",
]);

export const publicRequests = pgTable(
  "public_requests",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    customerUserId: uuid("customer_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    submissionGroupId: uuid("submission_group_id"),
    trackingCode: text("tracking_code").notNull(),
    kind: requestKindEnum("kind").notNull(),
    dealTypeId: uuid("deal_type_id")
      .notNull()
      .references(() => dealTypes.id, { onDelete: "restrict" }),
    customerRoleCode: text("customer_role_code"),
    propertyTypeId: uuid("property_type_id")
      .notNull()
      .references(() => propertyTypes.id, { onDelete: "restrict" }),
    locationId: uuid("location_id").references(() => locations.id, { onDelete: "restrict" }),
    pendingLocationRequestId: uuid("pending_location_request_id").references(
      () => locationRequests.id,
      { onDelete: "set null" }
    ),
    manualLocationName: text("manual_location_name"),
    latitude: doublePrecision("latitude"),
    longitude: doublePrecision("longitude"),
    addressNote: text("address_note"),
    title: text("title").notNull(),
    description: text("description"),
    areaSqm: integer("area_sqm"),
    priceTotalToman: bigint("price_total_toman", { mode: "number" }),
    depositToman: bigint("deposit_toman", { mode: "number" }),
    monthlyRentToman: bigint("monthly_rent_toman", { mode: "number" }),
    deedStatus: text("deed_status"),
    exactAddressEncrypted: text("exact_address_encrypted"),
    ownerContactEncrypted: text("owner_contact_encrypted"),
    payloadJson: jsonb("payload_json").$type<Record<string, unknown>>().default({}),
    originAgencySlug: text("origin_agency_slug"),
    isDraft: boolean("is_draft").notNull().default(false),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    currentVersionId: uuid("current_version_id"),
    selectedDuration: handlingDurationEnum("selected_duration"),
    consentAcceptedAt: timestamp("consent_accepted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("uq_public_requests_tracking").on(t.trackingCode),
    index("idx_public_requests_customer").on(t.customerUserId, t.createdAt),
    index("idx_public_requests_group").on(t.submissionGroupId),
  ]
);

export const publicRequestCriteria = pgTable(
  "public_request_criteria",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    requestId: uuid("request_id")
      .notNull()
      .references(() => publicRequests.id, { onDelete: "restrict" }),
    locationIdsJson: jsonb("location_ids_json").$type<string[]>().default([]),
    minBudgetToman: bigint("min_budget_toman", { mode: "number" }),
    maxBudgetToman: bigint("max_budget_toman", { mode: "number" }),
    minRentToman: bigint("min_rent_toman", { mode: "number" }),
    maxRentToman: bigint("max_rent_toman", { mode: "number" }),
    minAreaSqm: integer("min_area_sqm"),
    maxAreaSqm: integer("max_area_sqm"),
    minRooms: integer("min_rooms"),
    featuresJson: jsonb("features_json").$type<Record<string, unknown>>().default({}),
  },
  (t) => [uniqueIndex("uq_request_criteria_request").on(t.requestId)]
);

/**
 * Separates physical property location (1 PRIMARY_PROPERTY) from desired customer areas (N DESIRED_AREA).
 */
export const recordLocations = pgTable(
  "record_locations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    requestId: uuid("request_id")
      .notNull()
      .references(() => publicRequests.id, { onDelete: "restrict" }),
    locationId: uuid("location_id").references(() => locations.id, { onDelete: "restrict" }),
    pendingLocationRequestId: uuid("pending_location_request_id").references(
      () => locationRequests.id,
      { onDelete: "set null" }
    ),
    manualLocationName: text("manual_location_name"),
    relationType: recordLocationRelationEnum("relation_type").notNull(),
    latitude: doublePrecision("latitude"),
    longitude: doublePrecision("longitude"),
    addressNote: text("address_note"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("idx_record_locations_req_rel").on(t.requestId, t.relationType)]
);

export const publicRequestDocuments = pgTable(
  "public_request_documents",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    requestId: uuid("request_id")
      .notNull()
      .references(() => publicRequests.id, { onDelete: "restrict" }),
    documentId: uuid("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "restrict" }),
    versionId: uuid("version_id"),
    replacedByDocumentId: uuid("replaced_by_document_id"),
    sectionKey: text("section_key").notNull().default("ATTACHMENTS"), // PHOTOS | DEED | OTHER
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("idx_request_docs_request").on(t.requestId)]
);

/**
 * Each routing of a public request to a specific agency creates an isolated case.
 * Contains ALL mandatory independent timer fields plus v2 revision/follow-up/archive fields.
 */
export const agencyRequestCases = pgTable(
  "agency_request_cases",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    requestId: uuid("request_id")
      .notNull()
      .references(() => publicRequests.id, { onDelete: "restrict" }),
    agencyId: uuid("agency_id")
      .notNull()
      .references(() => agencies.id, { onDelete: "restrict" }),
    customerUserId: uuid("customer_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    status: caseStatusEnum("status").notNull().default("PENDING_OFFICE_RESPONSE"),

    // Timer A — Independent 24/7 calendar-hour Office Response SLA (NULL while DRAFT; paused on NEEDS_REVISION)
    requestReceivedAt: timestamp("request_received_at", { withTimezone: true }),
    responseDeadlineAt: timestamp("response_deadline_at", { withTimezone: true }),
    slaPausedAt: timestamp("sla_paused_at", { withTimezone: true }),
    officeRespondedAt: timestamp("office_responded_at", { withTimezone: true }),
    officeResponseStatus: officeResponseStatusEnum("office_response_status")
      .notNull()
      .default("PENDING"),
    officeResponseByUserId: uuid("office_response_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    rejectionReason: text("rejection_reason"),
    revisionNote: text("revision_note"),
    preSlaWarningSentAt: timestamp("pre_sla_warning_sent_at", { withTimezone: true }),
    approvalReminderSentAt: timestamp("approval_reminder_sent_at", { withTimezone: true }),
    revisionReminderSentAt: timestamp("revision_reminder_sent_at", { withTimezone: true }),

    // Timer B — Independent Jalali/Asia-Tehran Handling Duration (customer selects post-ACCEPT in Option A)
    selectedDuration: handlingDurationEnum("selected_duration"),
    handlingStartedAt: timestamp("handling_started_at", { withTimezone: true }),
    handlingExpiresAt: timestamp("handling_expires_at", { withTimezone: true }),
    reminderSentAt: timestamp("reminder_sent_at", { withTimezone: true }),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    transferredAt: timestamp("transferred_at", { withTimezone: true }),
    archivedAt: timestamp("archived_at", { withTimezone: true }),

    // Follow-up loop signal (`نیاز به اقدام بعدی؟`)
    requiresNextAction: boolean("requires_next_action").notNull().default(false),
    nextActionDueAt: timestamp("next_action_due_at", { withTimezone: true }),

    // Operational access flag: revoked on EXPIRED / TRANSFERRED / CLOSED / ARCHIVED, history preserved
    operationalAccessRevokedAt: timestamp("operational_access_revoked_at", {
      withTimezone: true,
    }),

    // Selective transfer scope granted by customer for this case (null = full default)
    allowedSectionsJson: jsonb("allowed_sections_json").$type<string[]>(),
    allowedDocumentIdsJson: jsonb("allowed_document_ids_json").$type<string[]>(),

    previousCaseId: uuid("previous_case_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    unique("uq_cases_agency_id").on(t.agencyId, t.id),
    index("idx_cases_agency_status").on(t.agencyId, t.status),
    index("idx_cases_sla_due").on(t.status, t.responseDeadlineAt),
    index("idx_cases_handling_due").on(t.status, t.handlingExpiresAt),
    index("idx_cases_customer").on(t.customerUserId, t.createdAt),
  ]
);

/**
 * Immutable version history for approved/submitted records.
 * Customer edits NEVER overwrite the active approved snapshot directly.
 */
export const recordVersions = pgTable(
  "record_versions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    requestId: uuid("request_id")
      .notNull()
      .references(() => publicRequests.id, { onDelete: "restrict" }),
    caseId: uuid("case_id").references(() => agencyRequestCases.id, { onDelete: "restrict" }),
    agencyId: uuid("agency_id").references(() => agencies.id, { onDelete: "restrict" }),
    customerUserId: uuid("customer_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    versionNumber: integer("version_number").notNull(),
    status: recordVersionStatusEnum("status").notNull().default("PENDING_REVIEW"),
    isCurrent: boolean("is_current").notNull().default(false),
    snapshotJson: jsonb("snapshot_json").$type<Record<string, unknown>>().notNull(),
    documentIdsJson: jsonb("document_ids_json").$type<string[]>().default([]),
    changeSummary: text("change_summary"),
    createdByUserId: uuid("created_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    reviewedByUserId: uuid("reviewed_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    reviewNote: text("review_note"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("uq_record_versions_req_num").on(t.requestId, t.versionNumber),
    index("idx_record_versions_case_status").on(t.caseId, t.status),
    index("idx_record_versions_agency_status").on(t.agencyId, t.status),
  ]
);

/**
 * Append-only ledger of all formal review decisions, revisions, version reviews, and lifecycle transitions.
 */
export const reviewActions = pgTable(
  "review_actions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    agencyId: uuid("agency_id").references(() => agencies.id, { onDelete: "restrict" }),
    requestId: uuid("request_id")
      .notNull()
      .references(() => publicRequests.id, { onDelete: "restrict" }),
    caseId: uuid("case_id").references(() => agencyRequestCases.id, { onDelete: "restrict" }),
    versionId: uuid("version_id").references(() => recordVersions.id, { onDelete: "set null" }),
    actionType: text("action_type").notNull(),
    fromStatus: text("from_status"),
    toStatus: text("to_status"),
    reason: text("reason"),
    actorUserId: uuid("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    actorRole: text("actor_role"),
    metaJson: jsonb("meta_json").$type<Record<string, unknown>>().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("idx_review_actions_case").on(t.caseId, t.createdAt),
    index("idx_review_actions_request").on(t.requestId, t.createdAt),
  ]
);

export const caseTransferHistory = pgTable(
  "case_transfer_history",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    requestId: uuid("request_id")
      .notNull()
      .references(() => publicRequests.id, { onDelete: "restrict" }),
    fromCaseId: uuid("from_case_id")
      .notNull()
      .references(() => agencyRequestCases.id, { onDelete: "restrict" }),
    toCaseId: uuid("to_case_id")
      .notNull()
      .references(() => agencyRequestCases.id, { onDelete: "restrict" }),
    fromAgencyId: uuid("from_agency_id")
      .notNull()
      .references(() => agencies.id, { onDelete: "restrict" }),
    toAgencyId: uuid("to_agency_id")
      .notNull()
      .references(() => agencies.id, { onDelete: "restrict" }),
    initiatedByUserId: uuid("initiated_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    reason: text("reason"),
    selectiveTransferEnabledAtTime: boolean("selective_transfer_enabled_at_time").notNull(),
    transferredSectionsJson: jsonb("transferred_sections_json").$type<string[]>().notNull(),
    transferredDocumentIdsJson: jsonb("transferred_document_ids_json").$type<string[]>().notNull(),
    consentConfirmedAt: timestamp("consent_confirmed_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("idx_transfer_history_request").on(t.requestId, t.createdAt)]
);
