import type { DbContext } from "@/db";
import type { AgencyMembershipSummary, AuthContext } from "./session";

export class AuthError extends Error {
  readonly status: 401 | 403;
  readonly code: string;

  constructor(status: 401 | 403, code: string, messageFa: string) {
    super(messageFa);
    this.status = status;
    this.code = code;
  }
}

export function requireAuth(auth: AuthContext | null): AuthContext {
  if (!auth) {
    throw new AuthError(401, "UNAUTHENTICATED", "برای ادامه وارد حساب کاربری شوید.");
  }
  return auth;
}

export function requireCentralAdmin(auth: AuthContext | null): AuthContext {
  const ctx = requireAuth(auth);
  if (!ctx.isCentralAdmin) {
    throw new AuthError(
      403,
      "FORBIDDEN_CENTRAL_ADMIN",
      "دسترسی صرفاً برای مدیریت مرکزی مجاز است."
    );
  }
  return ctx;
}

export function getActiveMembership(
  auth: AuthContext,
  requestedAgencyId?: string | null
): AgencyMembershipSummary | null {
  const targetId = requestedAgencyId ?? auth.activeAgencyId;
  if (!targetId) return null;
  return auth.memberships.find((m) => m.agencyId === targetId) ?? null;
}

export function requireAgencyMember(
  auth: AuthContext | null,
  requestedAgencyId?: string | null
): { auth: AuthContext; membership: AgencyMembershipSummary } {
  const ctx = requireAuth(auth);
  const membership = getActiveMembership(ctx, requestedAgencyId);
  if (!membership) {
    throw new AuthError(
      403,
      "FORBIDDEN_AGENCY_MEMBER",
      "شما عضو مجاز این دفتر املاک نیستید."
    );
  }
  return { auth: ctx, membership };
}

export function requireAgencyManager(
  auth: AuthContext | null,
  requestedAgencyId?: string | null
): { auth: AuthContext; membership: AgencyMembershipSummary } {
  const { auth: ctx, membership } = requireAgencyMember(auth, requestedAgencyId);
  if (membership.role !== "AGENCY_MANAGER") {
    throw new AuthError(
      403,
      "FORBIDDEN_AGENCY_MANAGER",
      "این عملیات فقط برای مدیر دفتر مجاز است."
    );
  }
  return { auth: ctx, membership };
}

/**
 * Converts a verified AuthContext into the strict PostgreSQL RLS transaction context.
 */
export function toDbContext(
  auth: AuthContext,
  options?: { agencyId?: string | null; isBreakGlass?: boolean }
): DbContext {
  const membership = getActiveMembership(auth, options?.agencyId);
  return {
    userId: auth.userId,
    agencyId: membership?.agencyId ?? null,
    agencyRole: membership?.role ?? null,
    isCentralAdmin: auth.isCentralAdmin,
    isBreakGlass: Boolean(options?.isBreakGlass && auth.isCentralAdmin),
  };
}
