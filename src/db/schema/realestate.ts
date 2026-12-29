import {
  bigint,
  boolean,
  doublePrecision,
  foreignKey,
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
import { agencies, agencyMembers, users } from "./identity";
import { dealTypes, featureDefinitions, locations, propertyTypes } from "./catalog";

export const listingStatusEnum = pgEnum("listing_status", [
  "ACTIVE",
  "NEGOTIATING",
  "VISITED",
  "SOLD",
  "RENTED",
  "EXPIRED",
  "ARCHIVED",
  "CANCELLED",
]);

export const customerSourceEnum = pgEnum("customer_source", [
  "WALK_IN",
  "PHONE",
  "DIVAR",
  "INSTAGRAM",
  "ALIABAD_MELK_SITE",
  "REFERRAL",
  "MESSENGER",
  "OTHER",
]);

export const documentVisibilityEnum = pgEnum("document_visibility", [
  "PRIVATE_RESTRICTED",
  "AGENCY_INTERNAL",
  "PUBLIC_SAFE",
]);

/**
 * Property = immutable/base physical asset data (separated from Listing per Article 48).
 */
export const properties = pgTable(
  "properties",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    agencyId: uuid("agency_id")
      .notNull()
      .references(() => agencies.id, { onDelete: "restrict" }),
    propertyTypeId: uuid("property_type_id")
      .notNull()
      .references(() => propertyTypes.id, { onDelete: "restrict" }),
    locationId: uuid("location_id")
      .notNull()
      .references(() => locations.id, { onDelete: "restrict" }),
    title: text("title").notNull(),
    areaSqm: integer("area_sqm"),
    landAreaSqm: integer("land_area_sqm"),
    frontageMeters: doublePrecision("frontage_meters"),
    rooms: integer("rooms"),
    floorNumber: integer("floor_number"),
    totalFloors: integer("total_floors"),
    buildYearJalali: integer("build_year_jalali"),
    zoningStatus: text("zoning_status"),
    deedStatus: text("deed_status"),
    deedNumberEncrypted: text("deed_number_encrypted"),
    exactAddressEncrypted: text("exact_address_encrypted"),
    latitude: doublePrecision("latitude"),
    longitude: doublePrecision("longitude"),
    extraSpecsJson: jsonb("extra_specs_json").$type<Record<string, unknown>>().default({}),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    unique("uq_properties_agency_id").on(t.agencyId, t.id),
    index("idx_properties_agency_loc_type").on(t.agencyId, t.locationId, t.propertyTypeId),
  ]
);

export const propertyOwners = pgTable(
  "property_owners",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    agencyId: uuid("agency_id").notNull(),
    propertyId: uuid("property_id").notNull(),
    fullName: text("full_name").notNull(),
    phoneEncrypted: text("phone_encrypted").notNull(),
    nationalIdEncrypted: text("national_id_encrypted"),
    ownershipSharePct: doublePrecision("ownership_share_pct"),
    notesInternal: text("notes_internal"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    foreignKey({
      columns: [t.agencyId, t.propertyId],
      foreignColumns: [properties.agencyId, properties.id],
      name: "fk_property_owners_property_same_agency",
    }).onDelete("restrict"),
    index("idx_property_owners_prop").on(t.agencyId, t.propertyId),
  ]
);

export const propertyFeatures = pgTable(
  "property_features",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    agencyId: uuid("agency_id").notNull(),
    propertyId: uuid("property_id").notNull(),
    featureId: uuid("feature_id")
      .notNull()
      .references(() => featureDefinitions.id, { onDelete: "restrict" }),
    valueText: text("value_text"),
    valueBool: boolean("value_bool"),
    valueNumber: doublePrecision("value_number"),
  },
  (t) => [
    foreignKey({
      columns: [t.agencyId, t.propertyId],
      foreignColumns: [properties.agencyId, properties.id],
      name: "fk_property_features_property_same_agency",
    }).onDelete("restrict"),
    uniqueIndex("uq_property_feature").on(t.propertyId, t.featureId),
  ]
);

export const documents = pgTable(
  "documents",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    agencyId: uuid("agency_id").references(() => agencies.id, { onDelete: "restrict" }),
    ownerUserId: uuid("owner_user_id").references(() => users.id, { onDelete: "set null" }),
    visibility: documentVisibilityEnum("visibility").notNull().default("PRIVATE_RESTRICTED"),
    category: text("category").notNull(), // DEED | ID_CARD | AGENCY_LICENSE | PROPERTY_PHOTO | OTHER
    storageKey: text("storage_key").notNull(),
    originalName: text("original_name").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
    sha256: text("sha256").notNull(),
    uploadedByUserId: uuid("uploaded_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("uq_documents_storage_key").on(t.storageKey),
    index("idx_documents_agency").on(t.agencyId, t.visibility),
  ]
);

export const propertyImages = pgTable(
  "property_images",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    agencyId: uuid("agency_id").notNull(),
    propertyId: uuid("property_id").notNull(),
    documentId: uuid("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "restrict" }),
    sortOrder: integer("sort_order").notNull().default(0),
    isCover: boolean("is_cover").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    foreignKey({
      columns: [t.agencyId, t.propertyId],
      foreignColumns: [properties.agencyId, properties.id],
      name: "fk_property_images_property_same_agency",
    }).onDelete("restrict"),
    index("idx_property_images_prop").on(t.agencyId, t.propertyId),
  ]
);

export const listingSources = pgTable(
  "listing_sources",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    code: text("code").notNull(), // OWNER_DIRECT | PUBLIC_REQUEST | AGENCY_BANK | DIVAR | SHEYPOOR | REFERRAL | OTHER
    nameFa: text("name_fa").notNull(),
  },
  (t) => [uniqueIndex("uq_listing_sources_code").on(t.code)]
);

/**
 * Listing = transactional offer/file referencing a base Property (Article 48).
 */
export const listings = pgTable(
  "listings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    agencyId: uuid("agency_id").notNull(),
    propertyId: uuid("property_id").notNull(),
    fileCode: text("file_code").notNull(),
    dealTypeId: uuid("deal_type_id")
      .notNull()
      .references(() => dealTypes.id, { onDelete: "restrict" }),
    sourceId: uuid("source_id").references(() => listingSources.id, { onDelete: "set null" }),
    externalRef: text("external_ref"),
    status: listingStatusEnum("status").notNull().default("ACTIVE"),
    priceTotalToman: bigint("price_total_toman", { mode: "number" }),
    pricePerSqmToman: bigint("price_per_sqm_toman", { mode: "number" }),
    depositToman: bigint("deposit_toman", { mode: "number" }),
    monthlyRentToman: bigint("monthly_rent_toman", { mode: "number" }),
    paymentTerms: text("payment_terms"),
    description: text("description"),
    internalNotes: text("internal_notes"),
    responsibleMemberId: uuid("responsible_member_id"),
    isPubliclyListed: boolean("is_publicly_listed").notNull().default(false),
    publicApprovalStatus: text("public_approval_status").notNull().default("NONE"), // NONE | PENDING_ADMIN | APPROVED | REJECTED
    publicApprovedAt: timestamp("public_approved_at", { withTimezone: true }),
    publicApprovedByUserId: uuid("public_approved_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    publicRejectionReason: text("public_rejection_reason"),
    isActive: boolean("is_active").notNull().default(true),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    unique("uq_listings_agency_id").on(t.agencyId, t.id),
    uniqueIndex("uq_listings_agency_file_code").on(t.agencyId, t.fileCode),
    foreignKey({
      columns: [t.agencyId, t.propertyId],
      foreignColumns: [properties.agencyId, properties.id],
      name: "fk_listings_property_same_agency",
    }).onDelete("restrict"),
    foreignKey({
      columns: [t.agencyId, t.responsibleMemberId],
      foreignColumns: [agencyMembers.agencyId, agencyMembers.id],
      name: "fk_listings_member_same_agency",
    }).onDelete("restrict"),
    index("idx_listings_agency_status_deal").on(t.agencyId, t.status, t.dealTypeId),
  ]
);

export const agencyCustomers = pgTable(
  "agency_customers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    agencyId: uuid("agency_id")
      .notNull()
      .references(() => agencies.id, { onDelete: "restrict" }),
    linkedUserId: uuid("linked_user_id").references(() => users.id, { onDelete: "set null" }),
    fullName: text("full_name").notNull(),
    phone: text("phone").notNull(),
    source: customerSourceEnum("source").notNull().default("WALK_IN"),
    desiredDealTypeId: uuid("desired_deal_type_id").references(() => dealTypes.id, {
      onDelete: "set null",
    }),
    desiredPropertyTypeId: uuid("desired_property_type_id").references(() => propertyTypes.id, {
      onDelete: "set null",
    }),
    desiredLocationIdsJson: jsonb("desired_location_ids_json").$type<string[]>().default([]),
    minBudgetToman: bigint("min_budget_toman", { mode: "number" }),
    maxBudgetToman: bigint("max_budget_toman", { mode: "number" }),
    minRentToman: bigint("min_rent_toman", { mode: "number" }),
    maxRentToman: bigint("max_rent_toman", { mode: "number" }),
    minAreaSqm: integer("min_area_sqm"),
    maxAreaSqm: integer("max_area_sqm"),
    requiredFeaturesJson: jsonb("required_features_json")
      .$type<Record<string, unknown>>()
      .default({}),
    followUpStatus: text("follow_up_status").notNull().default("NEW"),
    responsibleMemberId: uuid("responsible_member_id"),
    internalNotes: text("internal_notes"),
    smsOptOut: boolean("sms_opt_out").notNull().default(false),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    unique("uq_agency_customers_agency_id").on(t.agencyId, t.id),
    foreignKey({
      columns: [t.agencyId, t.responsibleMemberId],
      foreignColumns: [agencyMembers.agencyId, agencyMembers.id],
      name: "fk_agency_customers_member_same_agency",
    }).onDelete("restrict"),
    index("idx_agency_customers_agency_phone").on(t.agencyId, t.phone),
  ]
);
