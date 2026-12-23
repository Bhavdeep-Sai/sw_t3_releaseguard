import { createHash } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import type { AuthStore, PublicUser } from "../auth/store.js";
import { toPublicUser } from "../auth/store.js";

export const SESSION_COOKIE_NAME = "releaseguard_session";

declare module "express-serve-static-core" {
  interface Locals {
    authUser: PublicUser;
  }
}

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function sendAuthError(
  res: Response,
  status: number,
  code: string,
  message: string
): void {
  res.status(status).json({
    error: { code, message },
    timestamp: new Date().toISOString(),
  });
}

function readSessionToken(req: Request): string | null {
  const cookieHeader = req.headers.cookie;
  if (!cookieHeader) return null;

  const cookie = cookieHeader
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${SESSION_COOKIE_NAME}=`));
  const token = cookie?.slice(SESSION_COOKIE_NAME.length + 1);
  return token && /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
}

export function createAuthenticationMiddleware(store: AuthStore) {
  return async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    const token = readSessionToken(req);
    if (!token) {
      sendAuthError(res, 401, "UNAUTHENTICATED", "Authentication is required.");
      return;
    }

    try {
      const tokenHash = hashSessionToken(token);
      const session = await store.session.findUnique({
        where: { tokenHash },
        include: { user: true },
      });

      if (!session) {
        sendAuthError(
          res,
          401,
          "UNAUTHENTICATED",
          "Authentication is required."
        );
        return;
      }

      if (session.expiresAt.getTime() <= Date.now()) {
        await store.session.deleteMany({ where: { tokenHash } });
        sendAuthError(
          res,
          401,
          "SESSION_EXPIRED",
          "The authentication session has expired."
        );
        return;
      }

      res.locals.authUser = toPublicUser(session.user);
      next();
    } catch (error) {
      next(error);
    }
  };
}
