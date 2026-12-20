import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { assertSameOrigin, handleApiError } from "@/modules/auth/http";
import { getActiveMembership, requireAuth } from "@/modules/auth/rbac";
import { SESSION_COOKIE_NAME, resolveSessionByToken } from "@/modules/auth/session";
import { buildSignedFileUrl, uploadPrivateDocument } from "@/modules/storage/service";

const categorySchema = z.enum([
  "DEED",
  "ID_CARD",
  "AGENCY_LICENSE",
  "PROPERTY_PHOTO",
  "OTHER",
]);

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const db = getDb();
    const auth = requireAuth(
      await resolveSessionByToken(db, request.cookies.get(SESSION_COOKIE_NAME)?.value)
    );
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { ok: false, error: "FILE_REQUIRED", message: "فایلی ارسال نشده است." },
        { status: 400 }
      );
    }
    const category = categorySchema.parse(String(form.get("category") ?? "OTHER"));
    const scopeAgency = form.get("agencyId") ? String(form.get("agencyId")) : null;
    const agencyId =
      scopeAgency && getActiveMembership(auth, scopeAgency)?.role === "AGENCY_MANAGER"
        ? scopeAgency
        : null;

    const buffer = Buffer.from(await file.arrayBuffer());
    const created = await uploadPrivateDocument(db, {
      buffer,
      originalName: file.name || "upload",
      declaredMime: file.type || undefined,
      category,
      visibility: "PRIVATE_RESTRICTED",
      ownerUserId: auth.userId,
      agencyId,
      uploadedByUserId: auth.userId,
    });

    return NextResponse.json(
      {
        ok: true,
        document: created,
        signedUrl: buildSignedFileUrl({ fileId: created.id, userId: auth.userId }),
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
