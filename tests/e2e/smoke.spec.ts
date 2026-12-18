import { expect, test } from "@playwright/test";

test.describe("public pages", () => {
  test("landing page renders with navigation and demo disclosure", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveTitle(/MemberFlow/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Memberships");
    await expect(page.getByText("Portfolio demo · fictional data")).toBeVisible();
    await expect(page.getByRole("contentinfo")).toContainText("portfolio demonstration");
  });

  for (const [path, heading] of [
    ["/features", "Features"],
    ["/pricing", "Pricing"],
    ["/faq", "Frequently asked questions"],
    ["/legal/terms", "Terms of use (demo)"],
    ["/legal/privacy", "Privacy notice (demo)"],
  ] as const) {
    test(`${path} renders`, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
    });
  }

  test("legal pages are clearly labelled as demo documents", async ({ page }) => {
    await page.goto("/legal/terms");
    await expect(page.getByRole("note")).toContainText("Demo document");
  });

  test("FAQ items expand with the keyboard", async ({ page }) => {
    await page.goto("/faq");
    const summary = page.getByText("Is this a real product?");
    await summary.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByText(/portfolio project that demonstrates/)).toBeVisible();
  });

  test("mobile navigation opens a menu", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto("/");
    await page.getByRole("button", { name: "Open menu" }).click();
    await expect(page.getByRole("navigation", { name: "Mobile" }).getByRole("link", { name: "Pricing" })).toBeVisible();
  });

  test("theme can be switched to dark", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Change theme" }).click();
    await page.getByRole("menuitemradio", { name: "Dark" }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
  });
});

test.describe("authentication pages", () => {
  test("sign-in validates input before contacting the server", async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByText("Enter a valid email address")).toBeVisible();
    await expect(page.getByText("Enter your password")).toBeVisible();
  });

  test("sign-up enforces password rules", async ({ page }) => {
    await page.goto("/signup");
    await page.getByLabel("Your name").fill("Test Person");
    await page.getByLabel("Email").fill("person@example.test");
    await page.getByLabel("Password").fill("short");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByText("Use at least 10 characters")).toBeVisible();
  });

  test("forgot-password validates email", async ({ page }) => {
    await page.goto("/forgot-password");
    await page.getByLabel("Email").fill("not-an-email");
    await page.getByRole("button", { name: "Send reset link" }).click();
    await expect(page.getByText("Enter a valid email address").first()).toBeVisible();
  });

  test("invalid auth links show a recovery page", async ({ page }) => {
    await page.goto("/auth/confirm?token_hash=bogus");
    await expect(page).toHaveURL(/\/auth\/error/);
    await expect(page.getByRole("heading", { name: /didn.t work/ })).toBeVisible();
  });
});

test.describe("access control", () => {
  for (const path of ["/dashboard", "/members", "/plans", "/portal", "/portal/billing", "/settings", "/audit", "/account", "/onboarding"]) {
    test(`${path} redirects anonymous visitors to sign in`, async ({ page }) => {
      await page.goto(path);
      await expect(page).toHaveURL(new RegExp(`/login\\?next=${encodeURIComponent(path).replace(/%/g, "%")}`));
    });
  }

  test("invitation links keep their token through the sign-in redirect", async ({ page }) => {
    await page.goto("/invite?token=abc");
    const url = new URL(page.url());
    expect(url.pathname).toBe("/login");
    expect(url.searchParams.get("next")).toBe("/invite?token=abc");
  });

  test("protected APIs return 401 without a session", async ({ request }) => {
    const res = await request.get("/api/members/export");
    expect(res.status()).toBe(401);
  });

  test("the Stripe webhook refuses to run with placeholder credentials", async ({ request }) => {
    const res = await request.post("/api/stripe/webhook", { data: "{}", headers: { "stripe-signature": "t=1,v1=x" } });
    expect(res.status()).toBe(503);
  });

  test("health check reports configuration without leaking values", async ({ request }) => {
    const body = await (await request.get("/api/health")).json();
    expect(body).toEqual({ ok: true, stripeConfigured: false, serverKeyConfigured: false });
  });

  test("security headers are set", async ({ request }) => {
    const res = await request.get("/");
    expect(res.headers()["x-frame-options"]).toBe("DENY");
    expect(res.headers()["x-content-type-options"]).toBe("nosniff");
  });
});
