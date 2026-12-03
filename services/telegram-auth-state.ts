export type TelegramAuthorizationState =
  | "authorizationStateWaitPhoneNumber"
  | "authorizationStateWaitCode"
  | "authorizationStateWaitPassword"
  | "authorizationStateReady"
  | "authorizationStateClosed"
  | "authorizationStateWaitRegistration"
  | "authorizationStateWaitEmailAddress"
  | "authorizationStateWaitEmailCode"
  | "authorizationStateWaitOtherDeviceConfirmation"
  | string;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** TDLib may return either an authorization_state wrapper or the state object itself. */
export function parseTelegramAuthorizationState(raw: unknown): TelegramAuthorizationState | undefined {
  if (typeof raw !== "string") return undefined;

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return undefined;

    const nested = parsed.authorization_state;
    const candidate = isRecord(nested) ? nested["@type"] : parsed["@type"];
    return typeof candidate === "string" && candidate.startsWith("authorizationState")
      ? candidate
      : undefined;
  } catch {
    return undefined;
  }
}
