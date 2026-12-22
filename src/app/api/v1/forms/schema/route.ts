import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db";
import { handleApiError } from "@/modules/auth/http";
import { loadResolvedFormSchema } from "@/modules/forms/engine";

export async function GET(request: NextRequest) {
  try {
    const sp = request.nextUrl.searchParams;
    const rawKind = sp.get("kind");
    const recordKind = rawKind === "CLIENT_REQUEST" ? "CLIENT_REQUEST" : "PROPERTY_FILE";
    const dealTypeCode = (sp.get("dealType") ?? "*").toUpperCase();
    const propertyTypeCode = (sp.get("propertyType") ?? "*").toUpperCase();

    const fields = await loadResolvedFormSchema(getDb(), {
      recordKind,
      dealTypeCode,
      propertyTypeCode,
    });
    return NextResponse.json({ ok: true, fields });
  } catch (err) {
    return handleApiError(err);
  }
}
