import {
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

export const locationKindEnum = pgEnum("location_kind", [
  "PROVINCE",
  "COUNTY",
  "CITY",
  "NEIGHBORHOOD",
  "VILLAGE",
  "SUMMER_AREA",
]);

export const locations = pgTable(
  "locations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    parentId: uuid("parent_id"),
    slug: text("slug").notNull(),
    nameFa: text("name_fa").notNull(),
    kind: locationKindEnum("kind").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("uq_locations_slug").on(t.slug),
    index("idx_locations_parent").on(t.parentId, t.isActive),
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
