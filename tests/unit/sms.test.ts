import { describe, expect, it, vi } from "vitest";
import {
  MelipayamakSmsProvider,
  MockSmsProvider,
  estimateSmsSegments,
} from "@/modules/sms/provider";

describe("Melipayamak SMS provider adapter", () => {
  it("estimates Persian and ASCII SMS segments correctly", () => {
    expect(estimateSmsSegments("سلام")).toBe(1);
    expect(estimateSmsSegments("س".repeat(71))).toBe(2);
    expect(estimateSmsSegments("a".repeat(160))).toBe(1);
    expect(estimateSmsSegments("a".repeat(161))).toBe(2);
  });

  it("sends pattern SMS via BaseServiceNumber and parses RecId", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ Value: "1234567890123", RetStatus: 1 }),
    });
    const provider = new MelipayamakSmsProvider({
      username: "u",
      apiKey: "k",
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    const res = await provider.sendPattern({
      to: "09110000000",
      bodyId: "48222",
      variables: ["654321", "علی‌آباد ملک"],
    });
    expect(res.ok).toBe(true);
    expect(res.providerRecId).toBe("1234567890123");
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://rest.payamak-panel.com/api/SendSMS/BaseServiceNumber");
    expect((init as RequestInit).body).toContain("bodyId=48222");
  });

  it("maps Melipayamak error codes (e.g., 35 telecom blacklist, 2 insufficient credit)", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ Value: "35", RetStatus: 1 }),
    });
    const provider = new MelipayamakSmsProvider({
      username: "u",
      password: "p",
      defaultFrom: "5000000000",
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    const res = await provider.sendText({ to: "09110000000", text: "تست" });
    expect(res.ok).toBe(false);
    expect(res.providerStatusCode).toBe("35");
    expect(res.errorMessage).toContain("لیست سیاه");
  });

  it("supports GetDeliveries2 and GetCredit", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ Value: "1" }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ Value: "540" }) });
    const provider = new MelipayamakSmsProvider({
      username: "u",
      apiKey: "k",
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    const del = await provider.getDelivery("1234567890123");
    expect(del.delivered).toBe(true);
    const credit = await provider.getCredit();
    expect(credit.ok).toBe(true);
    expect(credit.creditBalance).toBe(540);
  });

  it("records sends in MockSmsProvider during dev/CI", async () => {
    const mock = new MockSmsProvider();
    const res = await mock.sendPattern({
      to: "09110000000",
      bodyId: "1",
      variables: ["123456"],
    });
    expect(res.ok).toBe(true);
    expect(mock.sentLog).toHaveLength(1);
  });
});
