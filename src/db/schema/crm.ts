import {
  boolean,
  foreignKey,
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
import { agencyMembers, users } from "./identity";
import { agencyCustomers, listings } from "./realestate";
import { agencyRequestCases } from "./workflow";

export const interactionTypeEnum = pgEnum("interaction_type", [
  "CALL",
  "SMS",
  "MESSAGE",
  "NEGOTIATION",
  "INTERNAL_NOTE",
  "STATUS_CHANGE",
]);

export const matches = pgTable(
  "matches",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    agencyId: uuid("agency_id").notNull(),
    listingId: uuid("listing_id").notNull(),
    customerId: uuid("customer_id").notNull(),
    score: integer("score").notNull(),
    breakdownJson: jsonb("breakdown_json").$type<Record<string, unknown>>().default({}),
    status: text("status").notNull().default("SUGGESTED"), // SUGGESTED | SENT | DISMISSED
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    foreignKey({
      columns: [t.agencyId, t.listingId],
      foreignColumns: [listings.agencyId, listings.id],
      name: "fk_matches_listing_same_agency",
    }).onDelete("restrict"),
    foreignKey({
      columns: [t.agencyId, t.customerId],
      foreignColumns: [agencyCustomers.agencyId, agencyCustomers.id],
      name: "fk_matches_customer_same_agency",
    }).onDelete("restrict"),
    uniqueIndex("uq_matches_pair").on(t.agencyId, t.listingId, t.customerId),
  ]
);

/**
 * Active agent assignment for a case (strictly manager-controlled, Article 24).
 */
export const assignments = pgTable(
  "assignments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    agencyId: uuid("agency_id").notNull(),
    caseId: uuid("case_id").notNull(),
    assignedToMemberId: uuid("assigned_to_member_id").notNull(),
    assignedToUserId: uuid("assigned_to_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    assignedByUserId: uuid("assigned_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    followUpDueAt: timestamp("follow_up_due_at", { withTimezone: true }),
    isActive: boolean("is_active").notNull().default(true),
    assignedAt: timestamp("assigned_at", { withTimezone: true }).defaultNow().notNull(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
  },
  (t) => [
    foreignKey({
      columns: [t.agencyId, t.caseId],
      foreignColumns: [agencyRequestCases.agencyId, agencyRequestCases.id],
      name: "fk_assignments_case_same_agency",
    }).onDelete("restrict"),
    foreignKey({
      columns: [t.agencyId, t.assignedToMemberId],
      foreignColumns: [agencyMembers.agencyId, agencyMembers.id],
      name: "fk_assignments_member_same_agency",
    }).onDelete("restrict"),
    index("idx_assignments_active_user").on(t.agencyId, t.assignedToUserId, t.isActive),
    index("idx_assignments_case").on(t.agencyId, t.caseId, t.isActive),
  ]
);

export const assignmentHistory = pgTable(
  "assignment_history",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    agencyId: uuid("agency_id").notNull(),
    caseId: uuid("case_id").notNull(),
    fromMemberId: uuid("from_member_id"),
    toMemberId: uuid("to_member_id"),
    actionByUserId: uuid("action_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    actionType: text("action_type").notNull(), // ASSIGN | REASSIGN | DEACTIVATION_HANDOVER | UNASSIGN
    reason: text("reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    foreignKey({
      columns: [t.agencyId, t.caseId],
      foreignColumns: [agencyRequestCases.agencyId, agencyRequestCases.id],
      name: "fk_assign_history_case_same_agency",
    }).onDelete("restrict"),
    index("idx_assign_history_case").on(t.agencyId, t.caseId, t.createdAt),
  ]
);

export const followUps = pgTable(
  "follow_ups",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    agencyId: uuid("agency_id").notNull(),
    caseId: uuid("case_id"),
    customerId: uuid("customer_id"),
    assignedMemberId: uuid("assigned_member_id").notNull(),
    title: text("title").notNull(),
    dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    outcome: text("outcome"),
    createdByUserId: uuid("created_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    foreignKey({
      columns: [t.agencyId, t.assignedMemberId],
      foreignColumns: [agencyMembers.agencyId, agencyMembers.id],
      name: "fk_follow_ups_member_same_agency",
    }).onDelete("restrict"),
    index("idx_follow_ups_due").on(t.agencyId, t.assignedMemberId, t.dueAt),
  ]
);

export const visits = pgTable(
  "visits",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    agencyId: uuid("agency_id").notNull(),
    caseId: uuid("case_id"),
    listingId: uuid("listing_id"),
    customerId: uuid("customer_id"),
    memberId: uuid("member_id").notNull(),
    scheduledAt: timestamp("scheduled_at", { withTimezone: true }).notNull(),
    status: text("status").notNull().default("SCHEDULED"), // SCHEDULED | COMPLETED | CANCELLED | NO_SHOW
    resultSummary: text("result_summary"),
    createdByUserId: uuid("created_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    foreignKey({
      columns: [t.agencyId, t.memberId],
      foreignColumns: [agencyMembers.agencyId, agencyMembers.id],
      name: "fk_visits_member_same_agency",
    }).onDelete("restrict"),
    index("idx_visits_schedule").on(t.agencyId, t.scheduledAt),
  ]
);

export const interactions = pgTable(
  "interactions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    agencyId: uuid("agency_id").notNull(),
    caseId: uuid("case_id"),
    customerId: uuid("customer_id"),
    listingId: uuid("listing_id"),
    type: interactionTypeEnum("type").notNull(),
    summary: text("summary").notNull(),
    outcome: text("outcome"),
    isVisibleToCustomer: boolean("is_visible_to_customer").notNull().default(false),
    requiresNextAction: boolean("requires_next_action").notNull().default(false),
    nextFollowUpAt: timestamp("next_follow_up_at", { withTimezone: true }),
    createdByUserId: uuid("created_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("idx_interactions_case").on(t.agencyId, t.caseId, t.createdAt)]
);
