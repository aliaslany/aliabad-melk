import { describe, expect, it } from "vitest";
import {
  isFieldVisible,
  resolveFormFields,
  validateDynamicPayload,
  type FieldDefRow,
  type SchemaRuleRow,
} from "@/modules/forms/engine";

const sampleDefs: FieldDefRow[] = [
  {
    code: "title",
    labelFa: "عنوان",
    placeholderFa: null,
    unitFa: null,
    inputType: "TEXT",
    optionsJson: [],
    sectionKey: "PROPERTY",
    validationJson: {},
    storageTarget: "COLUMN",
    isActive: true,
    sortOrder: 1,
  },
  {
    code: "hasBuilding",
    labelFa: "دارای بنا؟",
    placeholderFa: null,
    unitFa: null,
    inputType: "BOOLEAN",
    optionsJson: [],
    sectionKey: "PROPERTY",
    validationJson: {},
    storageTarget: "PAYLOAD",
    isActive: true,
    sortOrder: 10,
  },
  {
    code: "rooms",
    labelFa: "تعداد اتاق",
    placeholderFa: null,
    unitFa: null,
    inputType: "NUMBER",
    optionsJson: [],
    sectionKey: "PROPERTY",
    validationJson: { min: 0 },
    storageTarget: "PAYLOAD",
    isActive: true,
    sortOrder: 11,
  },
  {
    code: "buildingAreaSqm",
    labelFa: "زیربنا",
    placeholderFa: null,
    unitFa: "متر مربع",
    inputType: "NUMBER",
    optionsJson: [],
    sectionKey: "PROPERTY",
    validationJson: { min: 1 },
    storageTarget: "PAYLOAD",
    isActive: true,
    sortOrder: 12,
  },
];

const sampleRules: SchemaRuleRow[] = [
  {
    recordKind: "BOTH",
    dealTypeCode: "*",
    propertyTypeCode: "*",
    fieldCode: "title",
    isRequired: false,
    conditionJson: null,
    sortOrder: 1,
    isActive: true,
  },
  {
    recordKind: "PROPERTY_FILE",
    dealTypeCode: "SALE",
    propertyTypeCode: "AGRICULTURAL_LAND",
    fieldCode: "title",
    isRequired: true,
    conditionJson: null,
    sortOrder: 1,
    isActive: true,
  },
  {
    recordKind: "PROPERTY_FILE",
    dealTypeCode: "*",
    propertyTypeCode: "AGRICULTURAL_LAND",
    fieldCode: "hasBuilding",
    isRequired: false,
    conditionJson: null,
    sortOrder: 10,
    isActive: true,
  },
  {
    recordKind: "PROPERTY_FILE",
    dealTypeCode: "*",
    propertyTypeCode: "AGRICULTURAL_LAND",
    fieldCode: "rooms",
    isRequired: true,
    conditionJson: { field: "hasBuilding", equals: true },
    sortOrder: 11,
    isActive: true,
  },
  {
    recordKind: "PROPERTY_FILE",
    dealTypeCode: "*",
    propertyTypeCode: "AGRICULTURAL_LAND",
    fieldCode: "buildingAreaSqm",
    isRequired: true,
    conditionJson: { field: "hasBuilding", equals: true },
    sortOrder: 12,
    isActive: true,
  },
];

describe("3-Factor Dynamic Form Engine", () => {
  it("resolves higher-specificity rule overriding wildcard requiredness", () => {
    const resolved = resolveFormFields({
      recordKind: "PROPERTY_FILE",
      dealTypeCode: "SALE",
      propertyTypeCode: "AGRICULTURAL_LAND",
      rules: sampleRules,
      definitions: sampleDefs,
    });
    const titleField = resolved.find((f) => f.code === "title");
    expect(titleField?.isRequired).toBe(true);
  });

  it("hides and skips validation for conditional building fields when hasBuilding is false", () => {
    const resolved = resolveFormFields({
      recordKind: "PROPERTY_FILE",
      dealTypeCode: "SALE",
      propertyTypeCode: "AGRICULTURAL_LAND",
      rules: sampleRules,
      definitions: sampleDefs,
    });
    const rooms = resolved.find((f) => f.code === "rooms")!;
    expect(isFieldVisible(rooms, { hasBuilding: false })).toBe(false);
    expect(isFieldVisible(rooms, { hasBuilding: true })).toBe(true);

    const validNoBuilding = validateDynamicPayload(resolved, {
      title: "زمین کشاورزی ۲ هکتار",
      hasBuilding: false,
    });
    expect(validNoBuilding.ok).toBe(true);

    const missingBuildingFields = validateDynamicPayload(resolved, {
      title: "زمین کشاورزی با ویلا",
      hasBuilding: true,
    });
    expect(missingBuildingFields.ok).toBe(false);
    if (!missingBuildingFields.ok) {
      expect(missingBuildingFields.errors.rooms).toBeDefined();
      expect(missingBuildingFields.errors.buildingAreaSqm).toBeDefined();
    }
  });

  it("skips requiredness during DRAFT autosave", () => {
    const resolved = resolveFormFields({
      recordKind: "PROPERTY_FILE",
      dealTypeCode: "SALE",
      propertyTypeCode: "AGRICULTURAL_LAND",
      rules: sampleRules,
      definitions: sampleDefs,
    });
    const draftRes = validateDynamicPayload(resolved, {}, { isDraft: true });
    expect(draftRes.ok).toBe(true);
  });
});
