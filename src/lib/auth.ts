import "server-only";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import {
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_SECONDS,
  createSessionToken,
  verifySessionToken,
} from "@/lib/session-token";
import { prisma } from "@/lib/prisma";

export async function getCurrentSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const payload = await verifySessionToken(token);

  if (!payload) {
    return null;
  }

  const user = await prisma.user.findUnique({
    where: { id: payload.sub },
    select: {
      email: true,
      id: true,
      role: true,
      sessionVersion: true,
    },
  });

  if (!user || user.sessionVersion !== payload.ver) {
    return null;
  }

  return {
    ...payload,
    email: user.email,
    role: user.role,
    sub: user.id,
    ver: user.sessionVersion,
  };
}

export const requireUser = cache(async function requireUser() {
  const session = await getCurrentSession();

  if (!session) {
    redirect("/login");
  }

  return session;
});

export async function setSessionCookie(user: {
  email: string;
  id: string;
  role: string;
  sessionVersion: number;
}) {
  const cookieStore = await cookies();
  const token = await createSessionToken({
    email: user.email,
    role: user.role,
    sub: user.id,
    ver: user.sessionVersion,
  });

  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    maxAge: SESSION_MAX_AGE_SECONDS,
    path: "/",
    sameSite: "lax",
    secure: shouldUseSecureCookie(),
  });
}

export async function clearSessionCookie() {
  const cookieStore = await cookies();

  cookieStore.delete(SESSION_COOKIE_NAME);
}

function shouldUseSecureCookie() {
  const explicitValue = process.env.SESSION_COOKIE_SECURE?.toLowerCase();

  if (explicitValue === "true") {
    return true;
  }

  if (explicitValue === "false") {
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        "SESSION_COOKIE_SECURE cannot be false in production. Serve the site over HTTPS.",
      );
    }

    return false;
  }

  const siteUsesHttps =
    process.env.NEXT_PUBLIC_SITE_URL?.startsWith("https://") ?? false;

  if (process.env.NODE_ENV === "production" && !siteUsesHttps) {
    throw new Error(
      "Production authentication requires NEXT_PUBLIC_SITE_URL=https://... or SESSION_COOKIE_SECURE=true.",
    );
  }

  return siteUsesHttps;
}
