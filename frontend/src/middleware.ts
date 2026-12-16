import { NextRequest, NextResponse } from "next/server";

import { DEFAULT_LOCALE, isSupportedLocale } from "./i18n/config";

export default function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const firstSegment = pathname.split("/")[1];

  if (!isSupportedLocale(firstSegment)) {
    const cookieLocale = request.cookies.get("NEXT_LOCALE")?.value;
    const targetLocale = isSupportedLocale(cookieLocale) ? cookieLocale : DEFAULT_LOCALE;
    const host =
      request.headers.get("x-forwarded-host") ||
      request.headers.get("host") ||
      request.nextUrl.host;
    const proto =
      request.headers.get("x-forwarded-proto") ||
      request.nextUrl.protocol.replace(":", "") ||
      "http";
    const targetPath = pathname === "/" ? `/${targetLocale}` : `/${targetLocale}${pathname}`;
    return NextResponse.redirect(new URL(`${targetPath}${search}`, `${proto}://${host}`));
  }

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("X-NEXT-INTL-LOCALE", firstSegment);

  const response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });
  return response;
}

export const config = {
  matcher: ["/((?!api|_next|_vercel|icons|manifest\\.json|sw\\.js|.*\\..*).*)"],
};
