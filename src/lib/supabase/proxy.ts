import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/** Paths reachable without a session. Everything else requires sign-in. */
const PUBLIC_PATHS = [
  "/",
  "/features",
  "/pricing",
  "/faq",
  "/legal",
  "/login",
  "/signup",
  "/forgot-password",
  "/auth",
  "/api/stripe/webhook",
  "/api/health",
];

/** Signed-in users visiting these are sent to the app instead. */
const GUEST_ONLY = ["/login", "/signup", "/forgot-password"];

function matches(pathname: string, list: string[]) {
  return list.some((p) => pathname === p || (p !== "/" && pathname.startsWith(`${p}/`)));
}

export function isPublicPath(pathname: string) {
  return matches(pathname, PUBLIC_PATHS);
}

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options);
          }
        },
      },
    },
  );

  // Do not put code between client creation and getClaims(): it refreshes the session.
  // This is coarse routing only; pages, actions and RLS enforce authorization.
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims;
  const { pathname, search } = request.nextUrl;

  if (!user && !isPublicPath(pathname)) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    url.searchParams.set("next", pathname + search);
    return NextResponse.redirect(url);
  }

  if (user && matches(pathname, GUEST_ONLY)) {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    url.search = "";
    return NextResponse.redirect(url);
  }

  return response;
}
