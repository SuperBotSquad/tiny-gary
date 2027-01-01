import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/auth";

const PUBLIC_PREFIXES = ["/api", "/uploads", "/login", "/_next", "/favicon.ico", "/brand"];

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PUBLIC_PREFIXES.some((p) => pathname === p || pathname.startsWith(p))) {
    return NextResponse.next();
  }

  if (process.env.NODE_ENV === "development") {
    return NextResponse.next();
  }

  const session = await auth();
  if (!session?.user?.email) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = `?callbackUrl=${encodeURIComponent(pathname)}`;
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  // /api and /uploads authenticate themselves (see server/http.ts and the uploads route) and were
  // already passed straight through above. They are excluded here so the middleware never sees
  // their request bodies: Next buffers a body for middleware and cuts it off at 10 MB, which made
  // every larger media upload fail with "Failed to parse body as FormData".
  matcher: ["/((?!api/|uploads/|_next/static|_next/image|favicon.ico).*)"],
};
