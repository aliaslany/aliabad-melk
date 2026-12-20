export type SmsSendResult = {
  ok: boolean;
  providerRecId?: string;
  providerStatusCode: string;
  errorMessage?: string;
};

export type SmsDeliveryResult = {
  ok: boolean;
  delivered: boolean;
  failed: boolean;
  rawStatusCode: string;
};

export type SmsCreditResult = {
  ok: boolean;
  creditBalance?: number;
  rawResponse?: string;
  errorMessage?: string;
};

export interface SmsProvider {
  readonly name: string;
  sendPattern(params: {
    to: string;
    bodyId: string;
    variables: string[];
  }): Promise<SmsSendResult>;
  sendText(params: {
    to: string;
    text: string;
    from?: string;
    isFlash?: boolean;
  }): Promise<SmsSendResult>;
  getDelivery(recId: string): Promise<SmsDeliveryResult>;
  getCredit(): Promise<SmsCreditResult>;
}

const MELIPAYAMAK_ERROR_HINTS: Record<string, string> = {
  "0": "خطای احراز هویت در ملی‌پیامک (نام کاربری/رمز/کلید API نامعتبر)",
  "2": "اعتبار حساب پیامکی کافی نیست",
  "3": "محدودیت در ارسال روزانه",
  "4": "محدودیت در حجم ارسال",
  "5": "شماره فرستنده معتبر نیست",
  "6": "سامانه در حال به‌روزرسانی است",
  "7": "متن شامل کلمه فیلترشده است",
  "11": "ارسال نشده",
  "35": "شماره گیرنده در لیست سیاه تبلیغاتی مخابرات قرار دارد",
};

export function describeMelipayamakCode(code: string): string {
  return MELIPAYAMAK_ERROR_HINTS[code] ?? `پاسخ غیرموفق از ملی‌پیامک (کد ${code})`;
}

/**
 * Estimates SMS segment count (Persian/Unicode: 70 chars single, 67 chars per multipart segment).
 */
export function estimateSmsSegments(text: string): number {
  const isAsciiOnly = /^[\x00-\x7F]*$/.test(text);
  const len = text.length;
  if (len === 0) return 0;
  if (isAsciiOnly) {
    return len <= 160 ? 1 : Math.ceil(len / 153);
  }
  return len <= 70 ? 1 : Math.ceil(len / 67);
}

export class MelipayamakSmsProvider implements SmsProvider {
  readonly name = "melipayamak";
  private readonly baseUrl: string;
  private readonly username: string;
  private readonly credential: string;
  private readonly defaultFrom?: string;
  private readonly fetchImpl: typeof fetch;

  constructor(config: {
    baseUrl?: string;
    username: string;
    password?: string;
    apiKey?: string;
    defaultFrom?: string;
    fetchImpl?: typeof fetch;
  }) {
    this.baseUrl = (config.baseUrl ?? "https://rest.payamak-panel.com/api/SendSMS").replace(
      /\/+$/,
      ""
    );
    this.username = config.username;
    this.credential = config.apiKey || config.password || "";
    this.defaultFrom = config.defaultFrom;
    this.fetchImpl = config.fetchImpl ?? fetch;

    if (!this.username || !this.credential) {
      throw new Error("Melipayamak requires username and either apiKey or password.");
    }
  }

  private async postForm(endpoint: string, payload: Record<string, string>): Promise<Record<string, unknown>> {
    const body = new URLSearchParams({
      username: this.username,
      password: this.credential,
      ...payload,
    });
    const res = await this.fetchImpl(`${this.baseUrl}/${endpoint}`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    });
    if (!res.ok) {
      throw new Error(`Melipayamak HTTP ${res.status} on ${endpoint}`);
    }
    return (await res.json()) as Record<string, unknown>;
  }

  private parseSendResponse(json: Record<string, unknown>): SmsSendResult {
    const rawValue = String(json.Value ?? json.value ?? "").trim();
    const retStatus = String(json.RetStatus ?? json.retStatus ?? "");
    const numeric = Number(rawValue);
    // Melipayamak returns a large positive RecId (> 1000) on success; small/negative codes are errors.
    if (retStatus === "1" && rawValue.length >= 6 && Number.isFinite(numeric) && numeric > 1000) {
      return { ok: true, providerRecId: rawValue, providerStatusCode: rawValue };
    }
    const errCode = rawValue || retStatus || "unknown";
    return {
      ok: false,
      providerStatusCode: errCode,
      errorMessage: describeMelipayamakCode(errCode),
    };
  }

  async sendPattern(params: {
    to: string;
    bodyId: string;
    variables: string[];
  }): Promise<SmsSendResult> {
    const json = await this.postForm("BaseServiceNumber", {
      to: params.to,
      bodyId: params.bodyId,
      text: params.variables.join(";"),
    });
    return this.parseSendResponse(json);
  }

  async sendText(params: {
    to: string;
    text: string;
    from?: string;
    isFlash?: boolean;
  }): Promise<SmsSendResult> {
    const sender = params.from ?? this.defaultFrom;
    if (!sender) {
      return {
        ok: false,
        providerStatusCode: "5",
        errorMessage: "شماره فرستنده (MELIPAYAMAK_FROM_NUMBER) تنظیم نشده است",
      };
    }
    const json = await this.postForm("SendSMS", {
      to: params.to,
      from: sender,
      text: params.text,
      isFlash: params.isFlash ? "true" : "false",
    });
    return this.parseSendResponse(json);
  }

  async getDelivery(recId: string): Promise<SmsDeliveryResult> {
    const json = await this.postForm("GetDeliveries2", { recId });
    const raw = String(json.Value ?? json.value ?? "").trim();
    // Common Melipayamak status codes: 1 = delivered to handset, 2 = failed at operator, 0 = queued/sent
    return {
      ok: true,
      delivered: raw === "1",
      failed: raw === "2" || raw === "16" || raw === "35",
      rawStatusCode: raw,
    };
  }

  async getCredit(): Promise<SmsCreditResult> {
    const json = await this.postForm("GetCredit", {});
    const raw = String(json.Value ?? json.value ?? "").trim();
    const balance = Number(raw);
    if (!Number.isFinite(balance) || balance < 0) {
      return { ok: false, rawResponse: raw, errorMessage: describeMelipayamakCode(raw) };
    }
    return { ok: true, creditBalance: balance, rawResponse: raw };
  }
}

export class MockSmsProvider implements SmsProvider {
  readonly name = "mock";
  readonly sentLog: Array<Record<string, unknown>> = [];

  async sendPattern(params: {
    to: string;
    bodyId: string;
    variables: string[];
  }): Promise<SmsSendResult> {
    const recId = String(Date.now() * 1000 + Math.floor(Math.random() * 999));
    this.sentLog.push({ mode: "pattern", recId, ...params });
    return { ok: true, providerRecId: recId, providerStatusCode: recId };
  }

  async sendText(params: {
    to: string;
    text: string;
    from?: string;
    isFlash?: boolean;
  }): Promise<SmsSendResult> {
    const recId = String(Date.now() * 1000 + Math.floor(Math.random() * 999));
    this.sentLog.push({ mode: "text", recId, ...params });
    return { ok: true, providerRecId: recId, providerStatusCode: recId };
  }

  async getDelivery(_recId: string): Promise<SmsDeliveryResult> {
    return { ok: true, delivered: true, failed: false, rawStatusCode: "1" };
  }

  async getCredit(): Promise<SmsCreditResult> {
    return { ok: true, creditBalance: 99999, rawResponse: "99999" };
  }
}
