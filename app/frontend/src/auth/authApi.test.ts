import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthApiError, authApi } from "./authApi";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("authApi", () => {
  it("uses same-origin relative URLs and does not persist the session in local storage", async () => {
    const user = {
      id: "user-1",
      name: "Alex Morgan",
      email: "alex@example.com",
      createdAt: "2026-12-23T12:00:00.000Z",
    };
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ data: { user } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      authApi.login({ email: user.email, password: "correct horse battery" })
    ).resolves.toEqual(user);

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/auth/login",
      expect.objectContaining({
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
      })
    );
    expect(fetchMock.mock.calls[0][1]).not.toHaveProperty("headers.Authorization");
    expect(localStorage.length).toBe(0);
  });

  it("preserves API error codes for duplicate account responses", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            error: {
              code: "EMAIL_ALREADY_REGISTERED",
              message: "An account with this email already exists.",
            },
          }),
          { status: 409, headers: { "Content-Type": "application/json" } }
        )
      )
    );

    await expect(
      authApi.register({
        name: "Alex Morgan",
        email: "alex@example.com",
        password: "correct horse battery",
      })
    ).rejects.toMatchObject({
      code: "EMAIL_ALREADY_REGISTERED",
      status: 409,
    } satisfies Partial<AuthApiError>);
  });

  it("reports network failures as typed errors", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));

    await expect(authApi.getCurrentUser()).rejects.toMatchObject({
      code: "NETWORK_ERROR",
      status: 0,
    });
  });
});
