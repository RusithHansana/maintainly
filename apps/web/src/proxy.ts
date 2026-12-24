import { NextResponse, type NextRequest } from 'next/server';

export function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  if (pathname === '/login' || pathname.startsWith('/api/')) {
    return NextResponse.next();
  }

  if (req.cookies.has('maintainly_access')) {
    return NextResponse.next();
  }

  if (req.cookies.has('maintainly_refresh')) {
    const url = new URL('/api/auth/continue', req.url);
    url.searchParams.set('next', pathname + search);
    return NextResponse.redirect(url);
  }

  return NextResponse.redirect(new URL('/login', req.url));
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
