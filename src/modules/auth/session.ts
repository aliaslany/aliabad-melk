import { and, eq, gt, isNull } from "drizzle-orm";
import { cookies } from "next/headers";
import { getDb, type AppDatabase } from "@/db";
import {
  agencies,
  agencyMembers,
  roles,
  sessions,
  userRoles,
  users,
} from "@/db/schema";
import { generateSessionToken, hashSessionToken } from "@/lib/crypto";
import { getEnv } from "@/lib/env";

export const SESSION_COOKIE_NAME = "am_session";
export const SESSION_TTL_DAYS = 14;

export type AgencyMembershipSummary = {
  memberId: string;
  agencyId: string;
  agencySlug: string;
  agencyNameFa: string;
  agencyStatus: string;
  isCentralDefault: boolean;
  role: "AGENCY_MANAGER" | "AGENT";
};

export type AuthContext = {
  sessionId: string;
  userId: string;
  phone: string;
  firstName: string | null;
  lastName: string | null;
  fullName: string | null;
  profileCompleted: boolean;
  roleCodes: string[];
  isCentralAdmin: boolean;
  activeAgencyId: string | null;
  memberships: AgencyMembershipSummary[];
};

export async function createSession(
  db: AppDatabase,
  params: {
    userId: string;
    activeAgencyId?: string | null;
    ipAddress?: string | null;
    userAgent?: string | null;
    now?: Date;
  }
): Promise<{ token: string; sessionId: string; expiresAt: Date }> {
  const now = params.now ?? new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_DAYS * 86_400_000);
  const { token, tokenHash } = generateSessionToken();

  const [created] = await db
    .insert(sessions)
    .values({
      userId: params.userId,
      tokenHash,
      activeAgencyId: params.activeAgencyId ?? null,
      ipAddress: params.ipAddress ?? null,
      userAgent: params.userAgent ? params.userAgent.slice(0, 400) : null,
      expiresAt,
    })
    .returning({ id: sessions.id });

  return { token, sessionId: created!.id, expiresAt };
}

export async function resolveSessionByToken(
  db: AppDatabase,
  rawToken: string | undefined | null,
  now: Date = new Date()
): Promise<AuthContext | null> {
  if (!rawToken || rawToken.length < 20) return null;
  const tokenHash = hashSessionToken(rawToken);

  const [row] = await db
    .select({
      sessionId: sessions.id,
      activeAgencyId: sessions.activeAgencyId,
      userId: users.id,
      phone: users.phone,
      firstName: users.firstName,
      lastName: users.lastName,
      fullName: users.fullName,
      profileCompletedAt: users.profileCompletedAt,
      isActive: users.isActive,
      isBanned: users.isBanned,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(
      and(
        eq(sessions.tokenHash, tokenHash),
        isNull(sessions.revokedAt),
        gt(sessions.expiresAt, now)
      )
    )
    .limit(1);

  if (!row || !row.isActive || row.isBanned) return null;

  const userRoleRows = await db
    .select({ code: roles.code })
    .from(userRoles)
    .innerJoin(roles, eq(userRoles.roleId, roles.id))
    .where(eq(userRoles.userId, row.userId));

  const roleCodes = userRoleRows.map((r) => r.code);

  const membershipRows = await db
    .select({
      memberId: agencyMembers.id,
      agencyId: agencies.id,
      agencySlug: agencies.slug,
      agencyNameFa: agencies.nameFa,
      agencyStatus: agencies.status,
      isCentralDefault: agencies.isCentralDefault,
      role: agencyMembers.role,
    })
    .from(agencyMembers)
    .innerJoin(agencies, eq(agencyMembers.agencyId, agencies.id))
    .where(
      and(eq(agencyMembers.userId, row.userId), eq(agencyMembers.isActive, true))
    );

  const activeAgencyId =
    row.activeAgencyId &&
    membershipRows.some((m) => m.agencyId === row.activeAgencyId)
      ? row.activeAgencyId
      : membershipRows[0]?.agencyId ?? null;

  return {
    sessionId: row.sessionId,
    userId: row.userId,
    phone: row.phone,
    firstName: row.firstName,
    lastName: row.lastName,
    fullName: row.fullName,
    profileCompleted: Boolean(
      row.profileCompletedAt || (row.firstName?.trim() && row.lastName?.trim())
    ),
    roleCodes,
    isCentralAdmin: roleCodes.includes("CENTRAL_ADMIN"),
    activeAgencyId,
    memberships: membershipRows,
  };
}

export async function revokeSessionByToken(
  db: AppDatabase,
  rawToken: string | undefined | null,
  now: Date = new Date()
): Promise<boolean> {
  if (!rawToken) return false;
  const tokenHash = hashSessionToken(rawToken);
  const updated = await db
    .update(sessions)
    .set({ revokedAt: now })
    .where(and(eq(sessions.tokenHash, tokenHash), isNull(sessions.revokedAt)))
    .returning({ id: sessions.id });
  return updated.length > 0;
}

export async function revokeAllUserSessions(
  db: AppDatabase,
  userId: string,
  now: Date = new Date()
): Promise<void> {
  await db
    .update(sessions)
    .set({ revokedAt: now })
    .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)));
}

export function buildSessionCookieOptions(expiresAt: Date) {
  const env = getEnv();
  const isHttpsProd =
    env.NODE_ENV === "production" && env.SITE_URL.startsWith("https://");
  return {
    name: SESSION_COOKIE_NAME,
    httpOnly: true,
    sameSite: "lax" as const,
    secure: isHttpsProd,
    path: "/",
    expires: expiresAt,
  };
}

export function buildClearSessionCookieOptions() {
  const env = getEnv();
  const isHttpsProd =
    env.NODE_ENV === "production" && env.SITE_URL.startsWith("https://");
  return {
    name: SESSION_COOKIE_NAME,
    httpOnly: true,
    sameSite: "lax" as const,
    secure: isHttpsProd,
    path: "/",
    maxAge: 0,
  };
}

export async function getCurrentSession(): Promise<AuthContext | null> {
  if (!process.env.DATABASE_URL) return null;
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  return resolveSessionByToken(getDb(), token);
}

export function resolveHomeRouteForAuth(auth: AuthContext): string {
  if (auth.isCentralAdmin) return "/admin";
  const activeMembership =
    auth.memberships.find((m) => m.agencyId === auth.activeAgencyId) ??
    auth.memberships[0];
  if (activeMembership?.role === "AGENCY_MANAGER") return "/agency";
  if (activeMembership?.role === "AGENT") return "/agent";
  return "/customer";
}
