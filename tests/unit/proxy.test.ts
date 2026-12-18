import { describe, expect, it } from "vitest";
import { isPublicPath } from "@/lib/supabase/proxy";

describe("isPublicPath", () => {
  it.each(["/", "/login", "/signup", "/auth/callback", "/api/stripe/webhook"])(
    "allows %s without a session",
    (path) => expect(isPublicPath(path)).toBe(true),
  );

  it.each(["/dashboard", "/members", "/settings/billing", "/loginx"])(
    "protects %s",
    (path) => expect(isPublicPath(path)).toBe(false),
  );
});
