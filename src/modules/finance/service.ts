import { desc } from "drizzle-orm";
import { z } from "zod";
import { withDbContext, type AppDatabase, type DbContext } from "@/db";
import { agencyExpenses, commissionRecords, transactions } from "@/db/schema";
import { writeAuditLog } from "@/modules/audit/service";
import { getSystemSettingBoolean } from "@/modules/settings/service";

export const createTransactionSchema = z.object({
  caseId: z.string().uuid().optional().nullable(),
  listingId: z.string().uuid().optional().nullable(),
  dealAmountToman: z.number().int().positive(),
  contractDate: z.string().datetime(),
  notes: z.string().trim().max(600).optional().nullable(),
});

export const createCommissionSchema = z.object({
  transactionId: z.string().uuid(),
  kind: z.enum(["AGENCY_COMMISSION", "AGENT_SHARE", "CENTRAL_REFERRAL_FEE"]),
  rateBps: z.number().int().min(0).max(5000).optional().nullable(),
  amountToman: z.number().int().min(0),
  agreementRef: z.string().trim().max(120).optional().nullable(),
});

export const createExpenseSchema = z.object({
  category: z.string().trim().min(2).max(80),
  amountToman: z.number().int().positive(),
  spentAt: z.string().datetime(),
  description: z.string().trim().max(400).optional().nullable(),
});

export async function recordTransaction(
  db: AppDatabase,
  params: {
    ctx: DbContext;
    agencyId: string;
    actorUserId: string;
    input: z.infer<typeof createTransactionSchema>;
  }
) {
  return withDbContext(db, params.ctx, async (tx) => {
    const [created] = await tx
      .insert(transactions)
      .values({
        agencyId: params.agencyId,
        caseId: params.input.caseId ?? null,
        listingId: params.input.listingId ?? null,
        dealAmountToman: params.input.dealAmountToman,
        contractDate: new Date(params.input.contractDate),
        notes: params.input.notes ?? null,
        createdByUserId: params.actorUserId,
      })
      .returning();

    await writeAuditLog(tx, {
      actorUserId: params.actorUserId,
      agencyId: params.agencyId,
      action: "TRANSACTION_RECORDED",
      entityType: "transaction",
      entityId: created!.id,
      diff: { dealAmountToman: created!.dealAmountToman },
    });

    return created!;
  });
}

export async function recordCommission(
  db: AppDatabase,
  params: {
    ctx: DbContext;
    agencyId: string;
    actorUserId: string;
    input: z.infer<typeof createCommissionSchema>;
  }
) {
  // Enforce Article 43: central referral fee cannot be billed until finalized in settings
  if (params.input.kind === "CENTRAL_REFERRAL_FEE") {
    const enabled = await getSystemSettingBoolean(db, "referral_commission_enabled", false);
    if (!enabled) {
      const err = new Error(
        "حق‌الزحمه معرفی مرکزی تا زمان تعیین تکلیف نهایی نرخ (۰.۳٪ یا ۳٪) غیرفعال است."
      ) as Error & { status?: number };
      err.status = 400;
      throw err;
    }
  }

  return withDbContext(db, params.ctx, async (tx) => {
    const [created] = await tx
      .insert(commissionRecords)
      .values({
        agencyId: params.agencyId,
        transactionId: params.input.transactionId,
        kind: params.input.kind,
        rateBps: params.input.rateBps ?? null,
        amountToman: params.input.amountToman,
        agreementRef: params.input.agreementRef ?? null,
      })
      .returning();
    return created!;
  });
}

export async function recordExpense(
  db: AppDatabase,
  params: {
    ctx: DbContext;
    agencyId: string;
    actorUserId: string;
    input: z.infer<typeof createExpenseSchema>;
  }
) {
  return withDbContext(db, params.ctx, async (tx) => {
    const [created] = await tx
      .insert(agencyExpenses)
      .values({
        agencyId: params.agencyId,
        category: params.input.category,
        amountToman: params.input.amountToman,
        spentAt: new Date(params.input.spentAt),
        description: params.input.description ?? null,
        createdByUserId: params.actorUserId,
      })
      .returning();
    return created!;
  });
}

export async function listAgencyFinance(db: AppDatabase, ctx: DbContext) {
  return withDbContext(db, ctx, async (tx) => {
    const [txRows, commRows, expRows] = await Promise.all([
      tx.select().from(transactions).orderBy(desc(transactions.contractDate)).limit(50),
      tx.select().from(commissionRecords).orderBy(desc(commissionRecords.createdAt)).limit(50),
      tx.select().from(agencyExpenses).orderBy(desc(agencyExpenses.spentAt)).limit(50),
    ]);
    return { transactions: txRows, commissions: commRows, expenses: expRows };
  });
}
