import QRCode from "qrcode";
import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db";
import { getEnv } from "@/lib/env";
import { getPublishedAgencyBySlugOrRedirect } from "@/modules/agencies/service";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const resolved = await getPublishedAgencyBySlugOrRedirect(getDb(), slug);
  if (!resolved) {
    return NextResponse.json({ ok: false, message: "دفتر املاک یافت نشد." }, { status: 404 });
  }

  const url = new URL(request.url);
  const format = url.searchParams.get("format") === "png" ? "png" : "svg";
  const download = url.searchParams.get("download") === "1";
  const rawSize = Number(url.searchParams.get("size") ?? "512");
  const size = Number.isFinite(rawSize)
    ? Math.max(256, Math.min(2048, Math.round(rawSize)))
    : 512;

  // Always encode canonical current URL so printed QR codes remain stable
  const siteUrl = getEnv().SITE_URL.replace(/\/+$/, "");
  const targetUrl = `${siteUrl}/agency/${encodeURIComponent(resolved.agency.slug)}`;

  const headers: Record<string, string> = {
    "Cache-Control": "public, max-age=3600",
    "X-Content-Type-Options": "nosniff",
  };
  if (download) {
    headers["Content-Disposition"] =
      `attachment; filename="qr-${resolved.agency.slug}.${format}"`;
  }

  if (format === "png") {
    const pngBuf = await QRCode.toBuffer(targetUrl, {
      type: "png",
      errorCorrectionLevel: "H",
      margin: 2,
      width: size,
      color: { dark: "#0e5a4b", light: "#ffffff" },
    });
    return new NextResponse(new Uint8Array(pngBuf), {
      status: 200,
      headers: {
        ...headers,
        "Content-Type": "image/png",
      },
    });
  }

  const svg = await QRCode.toString(targetUrl, {
    type: "svg",
    errorCorrectionLevel: "H",
    margin: 2,
    width: size,
    color: { dark: "#0e5a4b", light: "#ffffff" },
  });
  return new NextResponse(svg, {
    status: 200,
    headers: {
      ...headers,
      "Content-Type": "image/svg+xml; charset=utf-8",
    },
  });
}
