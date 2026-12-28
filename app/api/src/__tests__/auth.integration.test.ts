import { PrismaClient } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { hashSessionToken } from "../middleware/authenticate.js";

const databaseUrl = process.env.AUTH_TEST_DATABASE_URL;
let prisma: PrismaClient;
let app: ReturnType<typeof createApp>;

function isDisposableDatabase(url: string | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return (
      parsed.pathname === "/releaseguard_auth_test" &&
      ["127.0.0.1", "localhost"].includes(parsed.hostname)
    );
  } catch {
    return false;
  }
}

function withOrigin<T extends request.Test>(testRequest: T): T {
  return testRequest
    .set("Host", "127.0.0.1")
    .set("Origin", "http://127.0.0.1");
}

function sessionCookie(response: request.Response): string {
  const cookies = response.headers["set-cookie"] as string[] | undefined;
  expect(cookies).toBeDefined();
  return cookies![0].split(";")[0];
}

const describeWithDisposableDatabase = isDisposableDatabase(databaseUrl)
  ? describe
  : describe.skip;

describeWithDisposableDatabase("Authentication API with disposable PostgreSQL", () => {
  beforeAll(async () => {
    prisma = new PrismaClient({
      datasources: { db: { url: databaseUrl } },
    });
    await prisma.$connect();
  });

  beforeEach(async () => {
    await prisma.session.deleteMany();
    await prisma.user.deleteMany();
    app = createApp({
      pingDatabase: () => prisma.$queryRaw`SELECT 1`.then(() => undefined),
      readyTimeoutMs: 500,
      authStore: prisma,
      enableRequestLogging: false,
    });
  });

  afterAll(async () => {
    if (prisma) await prisma.$disconnect();
  });

  it("registers users with a password hash and returns no credential fields", async () => {
    const password = "correct horse battery";
    const response = await withOrigin(request(app).post("/api/auth/register"))
      .send({ name: "Eswar", email: "Eswar@example.com", password });

    expect(response.status).toBe(201);
    expect(response.body.data.user).toMatchObject({
      name: "Eswar",
      email: "eswar@example.com",
    });
    expect(response.body.data.user).not.toHaveProperty("password");
    expect(response.body.data.user).not.toHaveProperty("passwordHash");
    expect(JSON.stringify(response.body)).not.toContain(password);

    const storedUser = await prisma.user.findUnique({
      where: { email: "eswar@example.com" },
    });
    expect(storedUser?.passwordHash).toMatch(/^scrypt\$/);
    expect(storedUser?.passwordHash).not.toBe(password);
  });

  it("rejects invalid registration input", async () => {
    const response = await withOrigin(request(app).post("/api/auth/register"))
      .send({ name: " ", email: "not-an-email", password: "short" });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
    expect(await prisma.user.count()).toBe(0);
  });

  it("rejects duplicate email addresses regardless of case", async () => {
    const body = {
      name: "Eswar",
      email: "eswar@example.com",
      password: "correct horse battery",
    };
    const first = await withOrigin(request(app).post("/api/auth/register")).send(body);
    const duplicate = await withOrigin(request(app).post("/api/auth/register"))
      .send({ ...body, email: "ESWAR@example.com" });

    expect(first.status).toBe(201);
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe("EMAIL_ALREADY_REGISTERED");
    expect(await prisma.user.count()).toBe(1);
  });

  it("logs in with valid credentials and creates an HttpOnly same-site cookie", async () => {
    const credentials = {
      name: "Eswar",
      email: "eswar@example.com",
      password: "correct horse battery",
    };
    await withOrigin(request(app).post("/api/auth/register")).send(credentials);
    const response = await withOrigin(request(app).post("/api/auth/login"))
      .send({ email: credentials.email, password: credentials.password });

    expect(response.status).toBe(200);
    expect(response.body.data.user.email).toBe(credentials.email);
    expect(JSON.stringify(response.body)).not.toContain("passwordHash");
    expect(JSON.stringify(response.body)).not.toContain("password");
    const cookie = sessionCookie(response);
    expect(cookie).toMatch(/^releaseguard_session=[A-Za-z0-9_-]{43}$/);
    expect(response.headers["set-cookie"][0]).toContain("HttpOnly");
    expect(response.headers["set-cookie"][0]).toContain("SameSite=Lax");
    expect(response.headers["set-cookie"][0]).toContain("Path=/api;");
    const rawToken = cookie.slice(cookie.indexOf("=") + 1);
    const storedSession = await prisma.session.findFirst();
    expect(await prisma.session.count()).toBe(1);
    expect(storedSession?.tokenHash).toMatch(/^[a-f0-9]{64}$/);
    expect(storedSession?.tokenHash).not.toBe(rawToken);
    expect(JSON.stringify(response.body)).not.toContain(rawToken);
  });

  it("sets Secure on the session cookie when the request uses HTTPS", async () => {
    const credentials = {
      name: "Eswar",
      email: "eswar@example.com",
      password: "correct horse battery",
    };
    await withOrigin(request(app).post("/api/auth/register")).send(credentials);
    const response = await request(app)
      .post("/api/auth/login")
      .set("Host", "127.0.0.1")
      .set("Origin", "https://127.0.0.1")
      .set("X-Forwarded-Proto", "https")
      .send({ email: credentials.email, password: credentials.password });

    expect(response.status).toBe(200);
    expect(response.headers["set-cookie"][0]).toContain("Secure");
  });

  it("rejects incorrect credentials with a generic response", async () => {
    const credentials = {
      name: "Eswar",
      email: "eswar@example.com",
      password: "correct horse battery",
    };
    await withOrigin(request(app).post("/api/auth/register")).send(credentials);
    const response = await withOrigin(request(app).post("/api/auth/login"))
      .send({ email: credentials.email, password: "incorrect password" });

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("INVALID_CREDENTIALS");
    expect(response.body.error.message).toBe("Email or password is incorrect.");
    expect(await prisma.session.count()).toBe(0);
  });

  it("returns the current user only for a valid server-side session", async () => {
    const credentials = {
      name: "Eswar",
      email: "eswar@example.com",
      password: "correct horse battery",
    };
    await withOrigin(request(app).post("/api/auth/register")).send(credentials);
    const login = await withOrigin(request(app).post("/api/auth/login"))
      .send({ email: credentials.email, password: credentials.password });
    const response = await request(app)
      .get("/api/auth/me")
      .set("Cookie", sessionCookie(login));

    expect(response.status).toBe(200);
    expect(response.body.data.user).toMatchObject({
      name: credentials.name,
      email: credentials.email,
    });
    expect(response.body.data.user).not.toHaveProperty("passwordHash");
  });

  it("rejects unauthenticated current-user requests", async () => {
    const response = await request(app).get("/api/auth/me");

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("expires and removes sessions that have passed their expiry time", async () => {
    const credentials = {
      name: "Eswar",
      email: "eswar@example.com",
      password: "correct horse battery",
    };
    await withOrigin(request(app).post("/api/auth/register")).send(credentials);
    const login = await withOrigin(request(app).post("/api/auth/login"))
      .send({ email: credentials.email, password: credentials.password });
    const cookie = sessionCookie(login);
    const token = cookie.slice(cookie.indexOf("=") + 1);
    await prisma.session.update({
      where: { tokenHash: hashSessionToken(token) },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    const response = await request(app)
      .get("/api/auth/me")
      .set("Cookie", cookie);

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("SESSION_EXPIRED");
    expect(await prisma.session.count()).toBe(0);
  });

  it("invalidates the server-side session on logout", async () => {
    const credentials = {
      name: "Eswar",
      email: "eswar@example.com",
      password: "correct horse battery",
    };
    await withOrigin(request(app).post("/api/auth/register")).send(credentials);
    const login = await withOrigin(request(app).post("/api/auth/login"))
      .send({ email: credentials.email, password: credentials.password });
    const cookie = sessionCookie(login);
    const logout = await withOrigin(request(app).post("/api/auth/logout"))
      .set("Cookie", cookie);
    const currentUser = await request(app)
      .get("/api/auth/me")
      .set("Cookie", cookie);

    expect(logout.status).toBe(200);
    expect(logout.body.data.loggedOut).toBe(true);
    expect(logout.headers["set-cookie"][0]).toContain("Path=/api;");
    expect(logout.headers["set-cookie"][0]).toContain("Max-Age=0");
    expect(await prisma.session.count()).toBe(0);
    expect(currentUser.status).toBe(401);
  });

  it("rejects cross-origin authentication mutations", async () => {
    const response = await request(app)
      .post("/api/auth/register")
      .set("Origin", "https://attacker.example")
      .send({
        name: "Eswar",
        email: "eswar@example.com",
        password: "correct horse battery",
      });

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("CSRF_ORIGIN_INVALID");
    expect(await prisma.user.count()).toBe(0);
  });

  it("accepts same-origin requests when the public origin includes a port", async () => {
    const response = await request(app)
      .post("/api/auth/register")
      .set("Host", "127.0.0.1:8080")
      .set("Origin", "http://127.0.0.1:8080")
      .send({
        name: "Eswar",
        email: "eswar@example.com",
        password: "correct horse battery",
      });

    expect(response.status).toBe(201);
  });

  it("rate-limits repeated login attempts", async () => {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const response = await withOrigin(request(app).post("/api/auth/login"))
        .send({});
      expect(response.status).toBe(400);
    }

    const limited = await withOrigin(request(app).post("/api/auth/login"))
      .send({});
    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe("RATE_LIMITED");
  });
});
