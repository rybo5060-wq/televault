import { describe, expect, it } from "vitest";
import { parseTelegramAuthorizationState } from "../services/telegram-auth-state";

describe("parseTelegramAuthorizationState", () => {
  it("reads a state from a TDLib update event", () => {
    expect(
      parseTelegramAuthorizationState(
        JSON.stringify({ authorization_state: { "@type": "authorizationStateWaitCode" } }),
      ),
    ).toBe("authorizationStateWaitCode");
  });

  it("reads a direct authorization-state object", () => {
    expect(
      parseTelegramAuthorizationState(JSON.stringify({ "@type": "authorizationStateReady" })),
    ).toBe("authorizationStateReady");
  });

  it("rejects malformed and unrelated payloads", () => {
    expect(parseTelegramAuthorizationState("not-json")).toBeUndefined();
    expect(parseTelegramAuthorizationState(JSON.stringify({ "@type": "updateNewMessage" }))).toBeUndefined();
    expect(parseTelegramAuthorizationState(null)).toBeUndefined();
  });
});
