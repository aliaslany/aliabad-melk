import { getEnv } from "@/lib/env";
import {
  MelipayamakSmsProvider,
  MockSmsProvider,
  type SmsProvider,
} from "./provider";

let cachedProvider: SmsProvider | null = null;
const mockSingleton = new MockSmsProvider();

export function getSmsProvider(): SmsProvider {
  const env = getEnv();
  if (env.SMS_PROVIDER === "mock") {
    return mockSingleton;
  }
  if (!cachedProvider || cachedProvider.name !== "melipayamak") {
    cachedProvider = new MelipayamakSmsProvider({
      baseUrl: env.MELIPAYAMAK_BASE_URL,
      username: env.MELIPAYAMAK_USERNAME ?? "",
      password: env.MELIPAYAMAK_PASSWORD,
      apiKey: env.MELIPAYAMAK_API_KEY,
      defaultFrom: env.MELIPAYAMAK_FROM_NUMBER,
    });
  }
  return cachedProvider;
}

export function getMockSmsLog(): ReadonlyArray<Record<string, unknown>> {
  return mockSingleton.sentLog;
}

export function resetMockSmsLog(): void {
  mockSingleton.sentLog.length = 0;
}
