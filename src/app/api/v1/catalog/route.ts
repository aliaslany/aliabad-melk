import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { handleApiError } from "@/modules/auth/http";
import { getCatalogSnapshot } from "@/modules/catalog/service";

export async function GET() {
  try {
    const catalog = await getCatalogSnapshot(getDb());
    return NextResponse.json({
      ok: true,
      locations: catalog.locations.filter((l) => l.isActive),
      dealTypes: catalog.dealTypes.filter((d) => d.isActive),
      propertyTypes: catalog.propertyTypes.filter((p) => p.isActive),
      features: catalog.features.filter((f) => f.isActive),
    });
  } catch (err) {
    return handleApiError(err);
  }
}
