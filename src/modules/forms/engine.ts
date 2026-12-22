import { and, asc, eq } from "drizzle-orm";
import type { AppDatabase } from "@/db";
import { formFieldDefinitions, formSchemaRules } from "@/db/schema";

export type FormFieldOption = { value: string; labelFa: string };
export type FormFieldValidation = {
  min?: number;
  max?: number;
  step?: number;
  maxLength?: number;
};
export type FormRuleCondition = {
  field: string;
  equals: string | number | boolean;
} | null;

export type ResolvedFormField = {
  code: string;
  labelFa: string;
  placeholderFa: string | null;
  unitFa: string | null;
  inputType:
    | "TEXT"
    | "TEXTAREA"
    | "NUMBER"
    | "MONEY_TOMAN"
    | "BOOLEAN"
    | "SELECT"
    | "MULTI_SELECT";
  options: FormFieldOption[];
  sectionKey: string;
  validation: FormFieldValidation;
  storageTarget: string;
  isRequired: boolean;
  condition: FormRuleCondition;
  sortOrder: number;
};

export type SchemaRuleRow = {
  recordKind: string;
  dealTypeCode: string;
  propertyTypeCode: string;
  fieldCode: string;
  isRequired: boolean;
  conditionJson: FormRuleCondition;
  sortOrder: number;
  isActive: boolean;
};

export type FieldDefRow = {
  code: string;
  labelFa: string;
  placeholderFa: string | null;
  unitFa: string | null;
  inputType: ResolvedFormField["inputType"];
  optionsJson: FormFieldOption[] | null;
  sectionKey: string;
  validationJson: FormFieldValidation | null;
  storageTarget: string;
  isActive: boolean;
  sortOrder: number;
};

/**
 * Computes rule specificity so an exact `(kind, dealType, propertyType)` rule overrides wildcards.
 */
function ruleSpecificity(rule: SchemaRuleRow): number {
  let score = 0;
  if (rule.recordKind !== "BOTH") score += 1;
  if (rule.dealTypeCode !== "*") score += 2;
  if (rule.propertyTypeCode !== "*") score += 4;
  return score;
}

export function resolveFormFields(params: {
  recordKind: "PROPERTY_FILE" | "CLIENT_REQUEST";
  dealTypeCode: string;
  propertyTypeCode: string;
  rules: SchemaRuleRow[];
  definitions: FieldDefRow[];
}): ResolvedFormField[] {
  const defByCode = new Map(
    params.definitions.filter((d) => d.isActive).map((d) => [d.code, d])
  );

  const matching = params.rules.filter(
    (r) =>
      r.isActive &&
      (r.recordKind === "BOTH" || r.recordKind === params.recordKind) &&
      (r.dealTypeCode === "*" || r.dealTypeCode === params.dealTypeCode) &&
      (r.propertyTypeCode === "*" || r.propertyTypeCode === params.propertyTypeCode) &&
      defByCode.has(r.fieldCode)
  );

  // Deduplicate per fieldCode picking highest specificity rule
  const winnerByField = new Map<string, SchemaRuleRow>();
  for (const rule of matching) {
    const prev = winnerByField.get(rule.fieldCode);
    if (!prev || ruleSpecificity(rule) >= ruleSpecificity(prev)) {
      winnerByField.set(rule.fieldCode, rule);
    }
  }

  return Array.from(winnerByField.values())
    .map((rule) => {
      const def = defByCode.get(rule.fieldCode)!;
      return {
        code: def.code,
        labelFa: def.labelFa,
        placeholderFa: def.placeholderFa ?? null,
        unitFa: def.unitFa ?? null,
        inputType: def.inputType,
        options: def.optionsJson ?? [],
        sectionKey: def.sectionKey,
        validation: def.validationJson ?? {},
        storageTarget: def.storageTarget,
        isRequired: rule.isRequired,
        condition: rule.conditionJson ?? null,
        sortOrder: rule.sortOrder || def.sortOrder,
      };
    })
    .sort((a, b) => a.sortOrder - b.sortOrder || a.code.localeCompare(b.code));
}

export function isFieldVisible(
  field: ResolvedFormField,
  values: Record<string, unknown>
): boolean {
  if (!field.condition) return true;
  const actual = values[field.condition.field];
  return actual === field.condition.equals;
}

export type DynamicValidationResult =
  | { ok: true; sanitized: Record<string, unknown> }
  | { ok: false; errors: Record<string, string> };

/**
 * Validates values against resolved 3-factor form fields.
 * - Skips requiredness checks when `isDraft === true`.
 * - Enforces numeric bounds & ignores hidden conditional fields cleanly.
 */
export function validateDynamicPayload(
  fields: ResolvedFormField[],
  values: Record<string, unknown>,
  options?: { isDraft?: boolean }
): DynamicValidationResult {
  const isDraft = Boolean(options?.isDraft);
  const errors: Record<string, string> = {};
  const sanitized: Record<string, unknown> = {};

  for (const field of fields) {
    if (!isFieldVisible(field, values)) {
      continue;
    }

    const raw = values[field.code];
    const isEmpty =
      raw === undefined ||
      raw === null ||
      (typeof raw === "string" && raw.trim() === "") ||
      (Array.isArray(raw) && raw.length === 0);

    if (isEmpty) {
      if (!isDraft && field.isRequired) {
        errors[field.code] = `فیلد «${field.labelFa}» الزامی است.`;
      }
      continue;
    }

    if (field.inputType === "NUMBER" || field.inputType === "MONEY_TOMAN") {
      const num = typeof raw === "number" ? raw : Number(raw);
      if (!Number.isFinite(num)) {
        errors[field.code] = `مقدار «${field.labelFa}» باید عددی باشد.`;
        continue;
      }
      if (field.validation.min !== undefined && num < field.validation.min) {
        errors[field.code] = `مقدار «${field.labelFa}» نباید کمتر از ${field.validation.min} باشد.`;
        continue;
      }
      if (field.validation.max !== undefined && num > field.validation.max) {
        errors[field.code] = `مقدار «${field.labelFa}» نباید بیشتر از ${field.validation.max} باشد.`;
        continue;
      }
      sanitized[field.code] = num;
    } else if (field.inputType === "BOOLEAN") {
      sanitized[field.code] = Boolean(raw);
    } else if (field.inputType === "MULTI_SELECT") {
      sanitized[field.code] = Array.isArray(raw) ? raw.map(String) : [String(raw)];
    } else {
      const str = String(raw).trim();
      if (field.validation.maxLength !== undefined && str.length > field.validation.maxLength) {
        errors[field.code] = `طول «${field.labelFa}» بیش از حد مجاز است.`;
        continue;
      }
      sanitized[field.code] = str;
    }
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }
  return { ok: true, sanitized };
}

export async function loadResolvedFormSchema(
  db: AppDatabase,
  params: {
    recordKind: "PROPERTY_FILE" | "CLIENT_REQUEST";
    dealTypeCode: string;
    propertyTypeCode: string;
  }
): Promise<ResolvedFormField[]> {
  const [defs, rules] = await Promise.all([
    db
      .select()
      .from(formFieldDefinitions)
      .where(eq(formFieldDefinitions.isActive, true))
      .orderBy(asc(formFieldDefinitions.sortOrder)),
    db
      .select()
      .from(formSchemaRules)
      .where(and(eq(formSchemaRules.isActive, true)))
      .orderBy(asc(formSchemaRules.sortOrder)),
  ]);

  return resolveFormFields({
    recordKind: params.recordKind,
    dealTypeCode: params.dealTypeCode,
    propertyTypeCode: params.propertyTypeCode,
    rules: rules.map((r) => ({
      recordKind: r.recordKind,
      dealTypeCode: r.dealTypeCode,
      propertyTypeCode: r.propertyTypeCode,
      fieldCode: r.fieldCode,
      isRequired: r.isRequired,
      conditionJson: (r.conditionJson as FormRuleCondition) ?? null,
      sortOrder: r.sortOrder,
      isActive: r.isActive,
    })),
    definitions: defs.map((d) => ({
      code: d.code,
      labelFa: d.labelFa,
      placeholderFa: d.placeholderFa,
      unitFa: d.unitFa,
      inputType: d.inputType,
      optionsJson: (d.optionsJson as FormFieldOption[]) ?? [],
      sectionKey: d.sectionKey,
      validationJson: (d.validationJson as FormFieldValidation) ?? {},
      storageTarget: d.storageTarget,
      isActive: d.isActive,
      sortOrder: d.sortOrder,
    })),
  });
}
