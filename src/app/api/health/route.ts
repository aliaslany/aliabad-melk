import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({
    ok: true,
    service: "aliabad-melk",
    timezone: "Asia/Tehran",
    timestamp: new Date().toISOString(),
  });
}
