import { randomBytes } from "node:crypto";
import express, {
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from "express";
import { rateLimit } from "express-rate-limit";
import { hashPassword, verifyPassword } from "../auth/password.js";
import type { AuthStore } from "../auth/store.js";
import { toPublicUser } from "../auth/store.js";
import {
  createAuthenticationMiddleware,
  hashSessionToken,
  sendAuthError,
  SESSION_COOKIE_NAME,
} from "../middleware/authenticate.js";

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MIN_PASSWORD_LENGTH = 12;
const MAX_PASSWORD_BYTES = 128;
const DUMMY_PASSWORD_HASH = hashPassword(randomBytes(32).toString("base64url"));

type AsyncHandler = (
  req: Request,
  res: Response,
  next: NextFunction
) => Promise<void>;

function handleAsync(handler: AsyncHandler): RequestHandler {
  return (req, res, next) => {
    void handler(req, res, next).catch(next);
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getCredentials(
  body: unknown
): { email: string; password: string } | null {
  if (!isRecord(body)) return null;
  const email = body.email;
  const password = body.password;
  if (typeof email !== "string" || typeof password !== "string") return null;

  const normalizedEmail = email.trim().toLowerCase();
  if (
    normalizedEmail.length === 0 ||
    normalizedEmail.length > 320 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) ||
    password.length < MIN_PASSWORD_LENGTH ||
    Buffer.byteLength(password, "utf8") > MAX_PASSWORD_BYTES
  ) {
    return null;
  }
  return { email: normalizedEmail, password };
}

function getRegistration(body: unknown): {
  name: string;
  email: string;
  password: string;
} | null {
  if (!isRecord(body) || typeof body.name !== "string") return null;
  const name = body.name.trim();
  const credentials = getCredentials(body);
  if (!credentials || name.length === 0 || name.length > 100) return null;
  return { name, ...credentials };
}

function requireSameOrigin(req: Request, res: Response, next: NextFunction): void {
  const origin = req.get("origin");
  if (!origin) {
    sendAuthError(
      res,
      403,
      "CSRF_ORIGIN_REQUIRED",
      "A same-origin request is required."
    );
    return;
  }

  try {
    const expectedOrigin = new URL(`${req.protocol}://${req.get("host")}`).origin;
    if (new URL(origin).origin !== expectedOrigin) {
      sendAuthError(
        res,
        403,
        "CSRF_ORIGIN_INVALID",
        "A same-origin request is required."
      );
      return;
    }
  } catch {
    sendAuthError(
      res,
      403,
      "CSRF_ORIGIN_INVALID",
      "A same-origin request is required."
    );
    return;
  }
  next();
}

function setSessionCookie(res: Response, token: string, secure: boolean): void {
  const secureAttribute = secure ? "; Secure" : "";
  res.setHeader(
    "Set-Cookie",
    `${SESSION_COOKIE_NAME}=${token}; Path=/api/auth; HttpOnly; SameSite=Lax; Max-Age=${SESSION_TTL_MS / 1000}${secureAttribute}`
  );
}

function clearSessionCookie(res: Response, secure: boolean): void {
  const secureAttribute = secure ? "; Secure" : "";
  res.setHeader(
    "Set-Cookie",
    `${SESSION_COOKIE_NAME}=; Path=/api/auth; HttpOnly; SameSite=Lax; Max-Age=0${secureAttribute}`
  );
}

function isUniqueConstraintError(error: unknown): boolean {
  return isRecord(error) && error.code === "P2002";
}

function sendUnavailable(res: Response): void {
  sendAuthError(
    res,
    503,
    "AUTH_UNAVAILABLE",
    "Authentication is temporarily unavailable."
  );
}

export function createAuthRouter(store: AuthStore | null) {
  const router = express.Router();
  const loginRateLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) =>
      sendAuthError(
        res,
        429,
        "RATE_LIMITED",
        "Too many login attempts. Try again later."
      ),
  });

  router.post(
    "/register",
    requireSameOrigin,
    handleAsync(async (req, res) => {
      if (!store) return sendUnavailable(res);
      const registration = getRegistration(req.body);
      if (!registration) {
        sendAuthError(
          res,
          400,
          "VALIDATION_ERROR",
          "Provide a valid name, email, and password of at least 12 characters."
        );
        return;
      }

      const passwordHash = await hashPassword(registration.password);
      try {
        const user = await store.user.create({
          data: {
            name: registration.name,
            email: registration.email,
            passwordHash,
          },
        });
        res.status(201).json({ data: { user: toPublicUser(user) } });
      } catch (error) {
        if (isUniqueConstraintError(error)) {
          sendAuthError(
            res,
            409,
            "EMAIL_ALREADY_REGISTERED",
            "An account with this email already exists."
          );
          return;
        }
        throw error;
      }
    })
  );

  router.post(
    "/login",
    requireSameOrigin,
    loginRateLimit,
    handleAsync(async (req, res) => {
      if (!store) return sendUnavailable(res);
      const credentials = getCredentials(req.body);
      if (!credentials) {
        sendAuthError(
          res,
          400,
          "VALIDATION_ERROR",
          "Provide a valid email and password."
        );
        return;
      }

      const user = await store.user.findUnique({
        where: { email: credentials.email },
      });
      const passwordHash = user?.passwordHash ?? (await DUMMY_PASSWORD_HASH);
      if (!(await verifyPassword(credentials.password, passwordHash)) || !user) {
        sendAuthError(
          res,
          401,
          "INVALID_CREDENTIALS",
          "Email or password is incorrect."
        );
        return;
      }

      const token = randomBytes(32).toString("base64url");
      const tokenHash = hashSessionToken(token);
      const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
      await store.session.create({
        data: { tokenHash, userId: user.id, expiresAt },
      });
      setSessionCookie(res, token, req.secure);
      res.status(200).json({ data: { user: toPublicUser(user) } });
    })
  );

  if (store) {
    router.get(
      "/me",
      createAuthenticationMiddleware(store),
      (_req, res) => {
        res.status(200).json({ data: { user: res.locals.authUser } });
      }
    );
  } else {
    router.get("/me", (_req, res) => sendUnavailable(res));
  }

  router.post(
    "/logout",
    requireSameOrigin,
    handleAsync(async (req, res) => {
      if (!store) return sendUnavailable(res);
      const cookieHeader = req.headers.cookie;
      const cookie = cookieHeader
        ?.split(";")
        .map((part) => part.trim())
        .find((part) => part.startsWith(`${SESSION_COOKIE_NAME}=`));
      const token = cookie?.slice(SESSION_COOKIE_NAME.length + 1);
      if (token && /^[A-Za-z0-9_-]{43}$/.test(token)) {
        await store.session.deleteMany({
          where: { tokenHash: hashSessionToken(token) },
        });
      }
      clearSessionCookie(res, req.secure);
      res.status(200).json({ data: { loggedOut: true } });
    })
  );

  return router;
}
