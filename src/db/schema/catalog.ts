import {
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
import { users } from "./identity";

export const locationKindEnum = pgEnum("location_kind", [
  "PROVINCE",
  "COUNTY",
  "CITY",
  "NEIGHBORHOOD",
  "VILLAGE",
  "SUMMER_AREA",
]);

export const locationRequestStatusEnum = pgEnum("location_request_status", [
  "PENDING",
  "APPROVED",
  "REJECTED",
]);

export const locations = pgTable(
  "locations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    parentId: uuid("parent_id"),
    slug: text("slug").notNull(),
    nameFa: text("name_fa").notNull(),
    aliasesJson: jsonb("aliases_json").$type<string[]>().default([]),
    kind: locationKindEnum("kind").notNull(),
    latitude: doublePrecision("latitude"),
    longitude: doublePrecision("longitude"),
    isActive: boolean("is_active").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("uq_locations_slug").on(t.slug),
    index("idx_locations_parent").on(t.parentId, t.isActive),
  ]
);

/**
 * Manual location requests submitted by customers when a place is missing from the official list.
 * Never publicly selectable until Central Admin sets status = APPROVED.
 */
export const locationRequests = pgTable(
  "location_requests",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    requestedNameFa: text("requested_name_fa").notNull(),
    suggestedKind: locationKindEnum("suggested_kind").notNull().default("NEIGHBORHOOD"),
    parentId: uuid("parent_id").references(() => locations.id, { onDelete: "set null" }),
    latitude: doublePrecision("latitude"),
    longitude: doublePrecision("longitude"),
    addressNote: text("address_note"),
    requestedByUserId: uuid("requested_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    status: locationRequestStatusEnum("status").notNull().default("PENDING"),
    approvedLocationId: uuid("approved_location_id").references(() => locations.id, {
      onDelete: "set null",
    }),
    reviewedByUserId: uuid("reviewed_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    reviewNote: text("review_note"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("idx_location_requests_status").on(t.status, t.createdAt),
    index("idx_location_requests_user").on(t.requestedByUserId, t.createdAt),
  ]
);

export const dealTypes = pgTable(
  "deal_types",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    code: text("code").notNull(), // SALE, BUY, MORTGAGE, RENT, PARTNERSHIP, PRESALE, PREBUY, BARTER, EXCHANGE, INVESTMENT, OTHER
    nameFa: text("name_fa").notNull(),
    direction: text("direction").notNull(), // OFFER | REQUEST | BOTH
    isActive: boolean("is_active").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (t) => [uniqueIndex("uq_deal_types_code").on(t.code)]
);

export const propertyTypes = pgTable(
  "property_types",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    code: text("code").notNull(),
    nameFa: text("name_fa").notNull(),
    category: text("category").notNull(), // RESIDENTIAL | LAND | COMMERCIAL | INDUSTRIAL | AGRICULTURAL | OTHER
    dynamicFieldsSchemaJson: jsonb("dynamic_fields_schema_json")
      .$type<Record<string, unknown>>()
      .default({}),
    isActive: boolean("is_active").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (t) => [uniqueIndex("uq_property_types_code").on(t.code)]
);

export const featureDefinitions = pgTable(
  "feature_definitions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    code: text("code").notNull(),
    nameFa: text("name_fa").notNull(),
    valueType: text("value_type").notNull().default("BOOLEAN"), // BOOLEAN | NUMBER | SELECT | TEXT
    optionsJson: jsonb("options_json").$type<string[]>(),
    appliesToCategoriesJson: jsonb("applies_to_categories_json").$type<string[]>().default([]),
    isActive: boolean("is_active").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (t) => [uniqueIndex("uq_feature_definitions_code").on(t.code)]
);

export const formFieldInputTypeEnum = pgEnum("form_field_input_type", [
  "TEXT",
  "TEXTAREA",
  "NUMBER",
  "MONEY_TOMAN",
  "BOOLEAN",
  "SELECT",
  "MULTI_SELECT",
]);

export const formFieldDefinitions = pgTable(
  "form_field_definitions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    code: text("code").notNull(),
    labelFa: text("label_fa").notNull(),
    placeholderFa: text("placeholder_fa"),
    unitFa: text("unit_fa"),
    inputType: formFieldInputTypeEnum("input_type").notNull(),
    optionsJson: jsonb("options_json").$type<Array<{ value: string; labelFa: string }>>().default([]),
    sectionKey: text("section_key").notNull().default("PROPERTY"), // PROPERTY | DEAL | PRIVATE
    validationJson: jsonb("validation_json")
      .$type<{ min?: number; max?: number; step?: number; maxLength?: number }>()
      .default({}),
    storageTarget: text("storage_target").notNull().default("PAYLOAD"), // COLUMN | PAYLOAD | CRITERIA | ENCRYPTED
    isActive: boolean("is_active").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [unique("uq_form_field_defs_code").on(t.code)]
);

/**
 * 3-factor config-driven dynamic form rules: recordKind x dealTypeCode x propertyTypeCode -> fieldCode.
 * Use "*" as wildcard in dealTypeCode or propertyTypeCode.
 */
export const formSchemaRules = pgTable(
  "form_schema_rules",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    recordKind: text("record_kind").notNull().default("BOTH"), // PROPERTY_FILE | CLIENT_REQUEST | BOTH
    dealTypeCode: text("deal_type_code").notNull().default("*"),
    propertyTypeCode: text("property_type_code").notNull().default("*"),
    fieldCode: text("field_code")
      .notNull()
      .references(() => formFieldDefinitions.code, { onDelete: "restrict" }),
    isRequired: boolean("is_required").notNull().default(false),
    conditionJson: jsonb("condition_json").$type<{ field: string; equals: string | number | boolean } | null>(),
    sortOrder: integer("sort_order").notNull().default(0),
    isActive: boolean("is_active").notNull().default(true),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("uq_form_schema_rule_tuple").on(
      t.recordKind,
      t.dealTypeCode,
      t.propertyTypeCode,
      t.fieldCode
    ),
    index("idx_form_schema_rules_lookup").on(t.recordKind, t.dealTypeCode, t.propertyTypeCode, t.isActive),
  ]
);
