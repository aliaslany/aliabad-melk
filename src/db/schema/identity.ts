import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const agencyStatusEnum = pgEnum("agency_status", [
  "PENDING_VERIFICATION",
  "APPROVED",
  "SUSPENDED",
  "REJECTED",
]);

export const agencyMemberRoleEnum = pgEnum("agency_member_role", [
  "AGENCY_MANAGER",
  "AGENT",
]);

export const users = pgTable(
  "users",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    phone: text("phone").notNull(),
    firstName: text("first_name"),
    lastName: text("last_name"),
    fullName: text("full_name"),
    email: text("email"),
    isActive: boolean("is_active").notNull().default(true),
    isBanned: boolean("is_banned").notNull().default(false),
    profileCompletedAt: timestamp("profile_completed_at", { withTimezone: true }),
    phoneVerifiedAt: timestamp("phone_verified_at", { withTimezone: true }),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex("uq_users_phone").on(t.phone)]
);

export const roles = pgTable(
  "roles",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    code: text("code").notNull(), // CENTRAL_ADMIN, SUPPORT, CUSTOMER, AGENCY_MANAGER, AGENT
    nameFa: text("name_fa").notNull(),
    description: text("description"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex("uq_roles_code").on(t.code)]
);

export const userRoles = pgTable(
  "user_roles",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    roleId: uuid("role_id")
      .notNull()
      .references(() => roles.id, { onDelete: "restrict" }),
    grantedByUserId: uuid("granted_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    grantedAt: timestamp("granted_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.roleId] })]
);

export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    tokenHash: text("token_hash").notNull(),
    activeAgencyId: uuid("active_agency_id"),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("uq_sessions_token_hash").on(t.tokenHash),
    index("idx_sessions_user").on(t.userId, t.revokedAt),
  ]
);

export const otpCodes = pgTable(
  "otp_codes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    phone: text("phone").notNull(),
    codeHash: text("code_hash").notNull(),
    attempts: integer("attempts").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(5),
    ipAddress: text("ip_address"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    consumedAt: timestamp("consumed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("idx_otp_phone_created").on(t.phone, t.createdAt)]
);

export const rateLimits = pgTable(
  "rate_limits",
  {
    key: text("key").primaryKey(),
    count: integer("count").notNull().default(0),
    windowResetAt: timestamp("window_reset_at", { withTimezone: true }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  }
);

export const agencies = pgTable(
  "agencies",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    slug: text("slug").notNull(),
    nameFa: text("name_fa").notNull(),
    managerName: text("manager_name"),
    status: agencyStatusEnum("status").notNull().default("PENDING_VERIFICATION"),
    isCentralDefault: boolean("is_central_default").notNull().default(false),
    isPublishedPublicly: boolean("is_published_publicly").notNull().default(false),
    publicPhone: text("public_phone"),
    publicAddress: text("public_address"),
    publicBio: text("public_bio"),
    publicLogoUrl: text("public_logo_url"),
    publicBannerUrl: text("public_banner_url"),
    workingHoursFa: text("working_hours_fa"),
    latitude: doublePrecision("latitude"),
    longitude: doublePrecision("longitude"),
    showConsultantsPublicly: boolean("show_consultants_publicly").notNull().default(false),
    logoStorageKey: text("logo_storage_key"),
    licenseNumberEncrypted: text("license_number_encrypted"),
    verificationDocsJson: jsonb("verification_docs_json").$type<Record<string, unknown>>(),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    verifiedByUserId: uuid("verified_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("uq_agencies_slug").on(t.slug),
    index("idx_agencies_public").on(t.status, t.isPublishedPublicly),
  ]
);

export const agencyMembers = pgTable(
  "agency_members",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    agencyId: uuid("agency_id")
      .notNull()
      .references(() => agencies.id, { onDelete: "restrict" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    role: agencyMemberRoleEnum("role").notNull().default("AGENT"),
    titleFa: text("title_fa"),
    isActive: boolean("is_active").notNull().default(true),
    permissionsJson: jsonb("permissions_json").$type<Record<string, boolean>>().default({}),
    deactivatedAt: timestamp("deactivated_at", { withTimezone: true }),
    deactivatedByUserId: uuid("deactivated_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("uq_agency_members_agency_user").on(t.agencyId, t.userId),
    unique("uq_agency_members_agency_id").on(t.agencyId, t.id),
    index("idx_agency_members_user").on(t.userId, t.isActive),
  ]
);

export const agencySlugHistory = pgTable(
  "agency_slug_history",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    agencyId: uuid("agency_id")
      .notNull()
      .references(() => agencies.id, { onDelete: "restrict" }),
    oldSlug: text("old_slug").notNull(),
    changedByUserId: uuid("changed_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    unique("uq_agency_slug_history_old_slug").on(t.oldSlug),
    index("idx_agency_slug_history_agency").on(t.agencyId),
  ]
);

export const agencySettings = pgTable("agency_settings", {
  agencyId: uuid("agency_id")
    .primaryKey()
    .references(() => agencies.id, { onDelete: "restrict" }),
  customSmsSender: text("custom_sms_sender"),
  smsSignature: text("sms_signature"),
  defaultResponseNotifyPhone: text("default_response_notify_phone"),
  preSlaWarningHours: integer("pre_sla_warning_hours").notNull().default(4),
  defaultFollowUpHours: integer("default_follow_up_hours").notNull().default(24),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});
