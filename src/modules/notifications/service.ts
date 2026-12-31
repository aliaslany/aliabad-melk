import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { withDbContext, type AppDatabase } from "@/db";
import { notifications } from "@/db/schema";

export async function createNotification(
  db: AppDatabase,
  params: {
    userId: string;
    agencyId?: string | null;
    kind: string;
    titleFa: string;
    bodyFa: string;
    metaJson?: Record<string, unknown>;
  }
) {
  return withDbContext(db, { isSystemJob: true }, async (tx) => {
    const [row] = await tx
      .insert(notifications)
      .values({
        userId: params.userId,
        agencyId: params.agencyId ?? null,
        kind: params.kind,
        titleFa: params.titleFa,
        bodyFa: params.bodyFa,
        metaJson: params.metaJson ?? {},
      })
      .returning();
    return row!;
  });
}

export async function listUserNotifications(
  db: AppDatabase,
  userId: string,
  limit = 30
) {
  return withDbContext(db, { userId }, async (tx) => {
    const items = await tx
      .select({
        id: notifications.id,
        agencyId: notifications.agencyId,
        kind: notifications.kind,
        titleFa: notifications.titleFa,
        bodyFa: notifications.bodyFa,
        metaJson: notifications.metaJson,
        readAt: notifications.readAt,
        createdAt: notifications.createdAt,
      })
      .from(notifications)
      .where(eq(notifications.userId, userId))
      .orderBy(desc(notifications.createdAt))
      .limit(Math.max(1, Math.min(100, limit)));

    const [unreadRow] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(notifications)
      .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));

    return {
      unreadCount: unreadRow?.count ?? 0,
      items,
    };
  });
}

export async function markNotificationRead(
  db: AppDatabase,
  params: { userId: string; notificationId: string; now?: Date }
) {
  const now = params.now ?? new Date();
  return withDbContext(db, { userId: params.userId }, async (tx) => {
    const [updated] = await tx
      .update(notifications)
      .set({ readAt: now })
      .where(
        and(
          eq(notifications.id, params.notificationId),
          eq(notifications.userId, params.userId),
          isNull(notifications.readAt)
        )
      )
      .returning({ id: notifications.id, readAt: notifications.readAt });
    return updated ?? null;
  });
}

export async function markAllNotificationsRead(
  db: AppDatabase,
  userId: string,
  now = new Date()
) {
  return withDbContext(db, { userId }, async (tx) => {
    const updated = await tx
      .update(notifications)
      .set({ readAt: now })
      .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)))
      .returning({ id: notifications.id });
    return updated.length;
  });
}
