import { and, eq, gt, isNull, or } from "drizzle-orm";
import { withDbContext, type AppDatabase } from "@/db";
import { documents, fileAccessPermissions } from "@/db/schema";
import { signPrivateFileToken, verifyPrivateFileToken } from "@/lib/crypto";
import { getEnv } from "@/lib/env";
import { writeAccessLog } from "@/modules/audit/service";
import type { AuthContext } from "@/modules/auth/session";
import {
  LocalPrivateStorage,
  detectAllowedFileType,
  type StorageProvider,
} from "./local";

function getFileSigningSecret(): string {
  const env = getEnv();
  if (env.FILE_URL_SIGNING_SECRET) return env.FILE_URL_SIGNING_SECRET;
  if (env.NODE_ENV === "production") {
    throw new Error("FILE_URL_SIGNING_SECRET is required in production.");
  }
  return "dev-only-file-url-secret-replace-in-prod";
}

export function getStorageProvider(): StorageProvider {
  const env = getEnv();
  return new LocalPrivateStorage(env.PRIVATE_STORAGE_DIR, env.PUBLIC_MEDIA_DIR);
}

export async function uploadPrivateDocument(
  db: AppDatabase,
  params: {
    buffer: Buffer;
    originalName: string;
    declaredMime?: string;
    category: "DEED" | "ID_CARD" | "AGENCY_LICENSE" | "PROPERTY_PHOTO" | "OTHER";
    visibility?: "PRIVATE_RESTRICTED" | "AGENCY_INTERNAL" | "PUBLIC_SAFE";
    ownerUserId?: string | null;
    agencyId?: string | null;
    uploadedByUserId: string;
    storage?: StorageProvider;
  }
) {
  const { mimeType, ext } = detectAllowedFileType(params.buffer, params.declaredMime);
  const storage = params.storage ?? getStorageProvider();
  const visibility = params.visibility ?? "PRIVATE_RESTRICTED";
  const bucket = visibility === "PUBLIC_SAFE" ? "public" : "private";

  const stored = await storage.put({
    bucket,
    buffer: params.buffer,
    extension: ext,
    mimeType,
  });

  const safeName = params.originalName.replace(/[^\w.\-()\u0600-\u06FF ]+/g, "_").slice(0, 120);

  const created = await withDbContext(
    db,
    {
      userId: params.uploadedByUserId,
      agencyId: params.agencyId ?? null,
      agencyRole: params.agencyId ? "AGENCY_MANAGER" : null,
      isSystemJob: !params.agencyId,
    },
    async (tx) => {
      const [doc] = await tx
        .insert(documents)
        .values({
          agencyId: params.agencyId ?? null,
          ownerUserId: params.ownerUserId ?? params.uploadedByUserId,
          visibility,
          category: params.category,
          storageKey: stored.storageKey,
          originalName: safeName || `file.${ext}`,
          mimeType: stored.mimeType,
          sizeBytes: stored.sizeBytes,
          sha256: stored.sha256,
          uploadedByUserId: params.uploadedByUserId,
        })
        .returning({
          id: documents.id,
          category: documents.category,
          visibility: documents.visibility,
          originalName: documents.originalName,
          mimeType: documents.mimeType,
          sizeBytes: documents.sizeBytes,
          createdAt: documents.createdAt,
        });
      return doc!;
    }
  );

  return created;
}

export function buildSignedFileUrl(params: {
  fileId: string;
  userId: string;
  ttlSeconds?: number;
  nowEpochSec?: number;
}): string {
  const { exp, sig } = signPrivateFileToken({
    fileId: params.fileId,
    userId: params.userId,
    secret: getFileSigningSecret(),
    ttlSeconds: params.ttlSeconds ?? 300,
    nowEpochSec: params.nowEpochSec,
  });
  return `/api/files/${encodeURIComponent(params.fileId)}?exp=${exp}&sig=${sig}`;
}

export async function authorizeAndReadDocument(
  db: AppDatabase,
  params: {
    fileId: string;
    auth: AuthContext;
    exp: number;
    sig: string;
    ipAddress?: string | null;
    storage?: StorageProvider;
    now?: Date;
  }
): Promise<
  | { ok: true; buffer: Buffer; mimeType: string; originalName: string; isAttachment: boolean }
  | { ok: false; status: number; message: string }
> {
  const now = params.now ?? new Date();
  const nowEpochSec = Math.floor(now.getTime() / 1000);

  if (
    !verifyPrivateFileToken({
      fileId: params.fileId,
      userId: params.auth.userId,
      exp: params.exp,
      sig: params.sig,
      secret: getFileSigningSecret(),
      nowEpochSec,
    })
  ) {
    return { ok: false, status: 403, message: "لینک دانلود منقضی یا نامعتبر است." };
  }

  // Load document under system context to evaluate explicit permissions cleanly
  const docRow = await withDbContext(db, { isSystemJob: true }, async (tx) => {
    const [d] = await tx
      .select()
      .from(documents)
      .where(and(eq(documents.id, params.fileId), isNull(documents.archivedAt)))
      .limit(1);
    return d ?? null;
  });

  if (!docRow) {
    return { ok: false, status: 404, message: "فایل یافت نشد." };
  }

  let allowed = docRow.visibility === "PUBLIC_SAFE" || docRow.ownerUserId === params.auth.userId;

  if (!allowed && docRow.agencyId) {
    allowed = params.auth.memberships.some(
      (m) => m.agencyId === docRow.agencyId && m.role === "AGENCY_MANAGER"
    );
  }

  if (!allowed) {
    const memberAgencyIds = params.auth.memberships.map((m) => m.agencyId);
    const [perm] = await db
      .select({ id: fileAccessPermissions.id })
      .from(fileAccessPermissions)
      .where(
        and(
          eq(fileAccessPermissions.documentId, docRow.id),
          eq(fileAccessPermissions.canDownload, true),
          isNull(fileAccessPermissions.revokedAt),
          or(
            isNull(fileAccessPermissions.expiresAt),
            gt(fileAccessPermissions.expiresAt, now)
          ),
          or(
            eq(fileAccessPermissions.userId, params.auth.userId),
            ...(memberAgencyIds.length > 0
              ? memberAgencyIds.map((id) => eq(fileAccessPermissions.agencyId, id))
              : [])
          )
        )
      )
      .limit(1);
    allowed = Boolean(perm);
  }

  if (!allowed) {
    return { ok: false, status: 403, message: "اجازه دسترسی به این سند را ندارید." };
  }

  const storage = params.storage ?? getStorageProvider();
  const bucket = docRow.visibility === "PUBLIC_SAFE" ? "public" : "private";
  const buffer = await storage.get(bucket, docRow.storageKey);

  await writeAccessLog(db, {
    actorUserId: params.auth.userId,
    agencyId: docRow.agencyId,
    resourceType: docRow.category === "DEED" ? "DEED" : "DOCUMENT",
    resourceId: docRow.id,
    ipAddress: params.ipAddress ?? null,
  });

  return {
    ok: true,
    buffer,
    mimeType: docRow.mimeType,
    originalName: docRow.originalName,
    isAttachment: docRow.category === "DEED" || docRow.category === "ID_CARD" || docRow.mimeType === "application/pdf",
  };
}
