import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

export type StoredFileMeta = {
  storageKey: string;
  sizeBytes: number;
  sha256: string;
  mimeType: string;
};

export interface StorageProvider {
  put(params: {
    bucket: "private" | "public";
    buffer: Buffer;
    extension: string;
    mimeType: string;
  }): Promise<StoredFileMeta>;
  get(bucket: "private" | "public", storageKey: string): Promise<Buffer>;
  delete(bucket: "private" | "public", storageKey: string): Promise<void>;
}

const ALLOWED_SIGNATURES: Array<{
  mimeType: string;
  ext: string;
  maxBytes: number;
  matches: (buf: Buffer) => boolean;
}> = [
  {
    mimeType: "image/jpeg",
    ext: "jpg",
    maxBytes: 10 * 1024 * 1024,
    matches: (b) => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  },
  {
    mimeType: "image/png",
    ext: "png",
    maxBytes: 10 * 1024 * 1024,
    matches: (b) =>
      b.length >= 8 &&
      b[0] === 0x89 &&
      b[1] === 0x50 &&
      b[2] === 0x4e &&
      b[3] === 0x47,
  },
  {
    mimeType: "image/webp",
    ext: "webp",
    maxBytes: 10 * 1024 * 1024,
    matches: (b) =>
      b.length >= 12 &&
      b.subarray(0, 4).toString("ascii") === "RIFF" &&
      b.subarray(8, 12).toString("ascii") === "WEBP",
  },
  {
    mimeType: "application/pdf",
    ext: "pdf",
    maxBytes: 15 * 1024 * 1024,
    matches: (b) => b.length >= 4 && b.subarray(0, 4).toString("ascii") === "%PDF",
  },
];

export function detectAllowedFileType(
  buffer: Buffer,
  declaredMime?: string
): { mimeType: string; ext: string } {
  if (buffer.length === 0) {
    throw new Error("فایل خالی است.");
  }
  const detected = ALLOWED_SIGNATURES.find((sig) => sig.matches(buffer));
  if (!detected) {
    throw new Error("فرمت فایل مجاز نیست (فقط JPG، PNG، WEBP یا PDF پشتیبانی می‌شود).");
  }
  if (buffer.length > detected.maxBytes) {
    throw new Error("حجم فایل بیش از سقف مجاز است.");
  }
  if (declaredMime && declaredMime !== detected.mimeType && declaredMime !== "application/octet-stream") {
    throw new Error("نوع اعلام‌شده فایل با محتوای واقعی آن همخوانی ندارد.");
  }
  return { mimeType: detected.mimeType, ext: detected.ext };
}

/**
 * Local filesystem implementation kept outside `./public`.
 * Swappable with S3/R2/MinIO behind the same `StorageProvider` interface.
 */
export class LocalPrivateStorage implements StorageProvider {
  private readonly privateRoot: string;
  private readonly publicRoot: string;

  constructor(privateDir: string, publicDir: string) {
    this.privateRoot = path.resolve(privateDir);
    this.publicRoot = path.resolve(publicDir);
  }

  private resolveSafePath(bucket: "private" | "public", storageKey: string): string {
    const root = bucket === "private" ? this.privateRoot : this.publicRoot;
    const normalizedKey = path.basename(storageKey);
    if (normalizedKey !== storageKey || storageKey.includes("..")) {
      throw new Error("Invalid storage key.");
    }
    const target = path.resolve(root, normalizedKey);
    if (!target.startsWith(root + path.sep)) {
      throw new Error("Path traversal blocked.");
    }
    return target;
  }

  async put(params: {
    bucket: "private" | "public";
    buffer: Buffer;
    extension: string;
    mimeType: string;
  }): Promise<StoredFileMeta> {
    const root = params.bucket === "private" ? this.privateRoot : this.publicRoot;
    await fs.mkdir(root, { recursive: true, mode: 0o750 });
    const safeExt = params.extension.replace(/[^a-z0-9]/gi, "").toLowerCase() || "bin";
    const storageKey = `${crypto.randomUUID()}.${safeExt}`;
    const target = this.resolveSafePath(params.bucket, storageKey);
    await fs.writeFile(target, params.buffer, { mode: 0o640 });
    const sha256 = crypto.createHash("sha256").update(params.buffer).digest("hex");
    return {
      storageKey,
      sizeBytes: params.buffer.length,
      sha256,
      mimeType: params.mimeType,
    };
  }

  async get(bucket: "private" | "public", storageKey: string): Promise<Buffer> {
    const target = this.resolveSafePath(bucket, storageKey);
    return fs.readFile(target);
  }

  async delete(bucket: "private" | "public", storageKey: string): Promise<void> {
    const target = this.resolveSafePath(bucket, storageKey);
    await fs.rm(target, { force: true });
  }
}
