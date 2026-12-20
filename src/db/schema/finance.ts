import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { agencies, users } from "./identity";
import { listings } from "./realestate";
import { agencyRequestCases } from "./workflow";

export const transactions = pgTable(
  "transactions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    agencyId: uuid("agency_id")
      .notNull()
      .references(() => agencies.id, { onDelete: "restrict" }),
    caseId: uuid("case_id").references(() => agencyRequestCases.id, { onDelete: "set null" }),
    listingId: uuid("listing_id").references(() => listings.id, { onDelete: "set null" }),
    dealAmountToman: bigint("deal_amount_toman", { mode: "number" }).notNull(),
    contractDate: timestamp("contract_date", { withTimezone: true }).notNull(),
    status: text("status").notNull().default("COMPLETED"), // COMPLETED | CANCELLED | DISPUTED
    notes: text("notes"),
    createdByUserId: uuid("created_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("idx_transactions_agency").on(t.agencyId, t.contractDate)]
);

/**
 * Separates agency commission tracking from optional Aliabad Melk referral fees (Article 43).
 */
export const commissionRecords = pgTable(
  "commission_records",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    agencyId: uuid("agency_id")
      .notNull()
      .references(() => agencies.id, { onDelete: "restrict" }),
    transactionId: uuid("transaction_id")
      .notNull()
      .references(() => transactions.id, { onDelete: "restrict" }),
    kind: text("kind").notNull(), // AGENCY_COMMISSION | AGENT_SHARE | CENTRAL_REFERRAL_FEE
    rateBps: integer("rate_bps"), // basis points (e.g. 30 = 0.30%, 300 = 3.00%); nullable until agreed
    amountToman: bigint("amount_toman", { mode: "number" }).notNull(),
    status: text("status").notNull().default("PENDING"), // PENDING | AGREED | PAID | WAIVED
    agreementRef: text("agreement_ref"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("idx_commissions_agency_tx").on(t.agencyId, t.transactionId)]
);

export const agencyExpenses = pgTable(
  "agency_expenses",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    agencyId: uuid("agency_id")
      .notNull()
      .references(() => agencies.id, { onDelete: "restrict" }),
    category: text("category").notNull(),
    amountToman: bigint("amount_toman", { mode: "number" }).notNull(),
    spentAt: timestamp("spent_at", { withTimezone: true }).notNull(),
    description: text("description"),
    createdByUserId: uuid("created_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("idx_expenses_agency_date").on(t.agencyId, t.spentAt)]
);

export const plans = pgTable(
  "plans",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    code: text("code").notNull(), // FREE_PILOT | BASIC | PRO | ADVANCED
    nameFa: text("name_fa").notNull(),
    priceMonthlyToman: bigint("price_monthly_toman", { mode: "number" }).notNull().default(0),
    limitsJson: jsonb("limits_json").$type<Record<string, number>>().default({}),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex("uq_plans_code").on(t.code)]
);

export const subscriptions = pgTable(
  "subscriptions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    agencyId: uuid("agency_id")
      .notNull()
      .references(() => agencies.id, { onDelete: "restrict" }),
    planId: uuid("plan_id")
      .notNull()
      .references(() => plans.id, { onDelete: "restrict" }),
    status: text("status").notNull().default("ACTIVE"), // ACTIVE | EXPIRED | CANCELLED
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("idx_subscriptions_agency").on(t.agencyId, t.status)]
);

export const payments = pgTable(
  "payments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    agencyId: uuid("agency_id")
      .notNull()
      .references(() => agencies.id, { onDelete: "restrict" }),
    subscriptionId: uuid("subscription_id").references(() => subscriptions.id, {
      onDelete: "set null",
    }),
    amountToman: bigint("amount_toman", { mode: "number" }).notNull(),
    gateway: text("gateway"),
    referenceCode: text("reference_code"),
    status: text("status").notNull().default("PENDING"), // PENDING | PAID | FAILED | REFUNDED
    paidAt: timestamp("paid_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("idx_payments_agency").on(t.agencyId, t.status)]
);
