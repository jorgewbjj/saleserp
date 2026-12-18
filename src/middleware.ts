import { NextResponse, type NextRequest } from "next/server";

// Barreira rápida: sem cookie de sessão, vai para o login.
// A checagem completa (assinatura, usuário ativo, permissão) acontece em cada página via exigir().
export function middleware(req: NextRequest) {
  if (!req.cookies.get("hanier_sessao")) {
    return NextResponse.redirect(new URL("/login", req.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!login|_next|favicon.ico|icon.svg|marca/|manifest.webmanifest|icone|apple-icon|apple-touch-icon|sw.js).*)"],
};
