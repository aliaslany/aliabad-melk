import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { assertSameOrigin, getClientIp, handleApiError } from "@/modules/auth/http";
import { requireCentralAdmin } from "@/modules/auth/rbac";
import { SESSION_COOKIE_NAME, resolveSessionByToken } from "@/modules/auth/session";
import {
  createLocation,
  createLocationSchema,
  createPropertyType,
  createPropertyTypeSchema,
  getCatalogSnapshot,
  togglePropertyTypeActive,
  updateLocation,
  updateLocationSchema,
} from "@/modules/catalog/service";

const postSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("property_type"), data: createPropertyTypeSchema }),
  z.object({ kind: z.literal("location"), data: createLocationSchema }),
]);

const patchSchema = z.union([
  z.object({ kind: z.literal("location"), data: updateLocationSchema }),
  z.object({ id: z.string().uuid(), isActive: z.boolean() }),
]);

export async function GET(request: NextRequest) {
  try {
    const db = getDb();
    requireCentralAdmin(
      await resolveSessionByToken(db, request.cookies.get(SESSION_COOKIE_NAME)?.value)
    );
    const snapshot = await getCatalogSnapshot(db);
    return NextResponse.json({ ok: true, ...snapshot });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const db = getDb();
    const auth = requireCentralAdmin(
      await resolveSessionByToken(db, request.cookies.get(SESSION_COOKIE_NAME)?.value)
    );
    const body = postSchema.parse(await request.json());
    const created =
      body.kind === "property_type"
        ? await createPropertyType(db, {
            input: body.data,
            actorUserId: auth.userId,
            ipAddress: getClientIp(request),
          })
        : await createLocation(db, {
            input: body.data,
            actorUserId: auth.userId,
            ipAddress: getClientIp(request),
          });
    return NextResponse.json({ ok: true, item: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const db = getDb();
    const auth = requireCentralAdmin(
      await resolveSessionByToken(db, request.cookies.get(SESSION_COOKIE_NAME)?.value)
    );
    const body = patchSchema.parse(await request.json());
    if ("kind" in body) {
      const updated = await updateLocation(db, {
        input: body.data,
        actorUserId: auth.userId,
        ipAddress: getClientIp(request),
      });
      return NextResponse.json({ ok: true, item: updated });
    }
    const updated = await togglePropertyTypeActive(db, {
      id: body.id,
      isActive: body.isActive,
      actorUserId: auth.userId,
      ipAddress: getClientIp(request),
    });
    return NextResponse.json({ ok: true, item: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
