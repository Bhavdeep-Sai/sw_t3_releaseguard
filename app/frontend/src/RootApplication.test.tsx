import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import RootApplication from "./RootApplication";
import { AuthApiError, authApi, type AuthUser } from "./auth/authApi";

const TEST_USER: AuthUser = {
  id: "user-1",
  name: "Test Operator",
  email: "operator@example.com",
  createdAt: "2026-12-24T00:00:00.000Z",
};

beforeEach(() => {
  vi.restoreAllMocks();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "/api/health") {
        return new Response(
          JSON.stringify({ status: "healthy", service: "releaseguard-api" }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url === "/api/ready") {
        return new Response(
          JSON.stringify({
            status: "ready",
            service: "releaseguard-api",
            database: "connected",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response("{}", { status: 404 });
    })
  );
});

afterEach(() => {
  window.history.replaceState({}, "", "/");
  vi.unstubAllGlobals();
});

describe("RootApplication authentication & protected routes", () => {
  it("shows a loading state while checking session", () => {
    vi.spyOn(authApi, "getCurrentUser").mockReturnValue(new Promise(() => {}));
    render(<RootApplication />);

    expect(screen.getByText("Checking session...")).toBeInTheDocument();
  });

  it("redirects unauthenticated users from / to /login", async () => {
    window.history.replaceState({}, "", "/");
    vi.spyOn(authApi, "getCurrentUser").mockRejectedValue(
      new AuthApiError("Authentication is required.", "UNAUTHENTICATED", 401)
    );

    render(<RootApplication />);

    expect(
      await screen.findByRole("heading", { name: "Sign in to your account" })
    ).toBeInTheDocument();
    await waitFor(() => expect(window.location.pathname).toBe("/login"));
  });

  it("renders the registration page at /register when unauthenticated", async () => {
    window.history.replaceState({}, "", "/register");
    vi.spyOn(authApi, "getCurrentUser").mockRejectedValue(
      new AuthApiError("Authentication is required.", "UNAUTHENTICATED", 401)
    );

    render(<RootApplication />);

    expect(
      await screen.findByRole("heading", { name: "Create your account" })
    ).toBeInTheDocument();
    expect(window.location.pathname).toBe("/register");
  });

  it("shows an expired session notice when backend returns SESSION_EXPIRED", async () => {
    window.history.replaceState({}, "", "/");
    vi.spyOn(authApi, "getCurrentUser").mockRejectedValue(
      new AuthApiError(
        "The authentication session has expired.",
        "SESSION_EXPIRED",
        401
      )
    );

    render(<RootApplication />);

    expect(
      await screen.findByText("Your session expired. Please sign in again.")
    ).toBeInTheDocument();
    await waitFor(() => expect(window.location.pathname).toBe("/login"));
  });

  it("restores authenticated session and redirects /login to /", async () => {
    window.history.replaceState({}, "", "/login");
    vi.spyOn(authApi, "getCurrentUser").mockResolvedValue(TEST_USER);

    render(<RootApplication />);

    expect(
      await screen.findByRole("heading", { name: "ReleaseGuard" })
    ).toBeInTheDocument();
    expect(screen.getByText("Test Operator")).toBeInTheDocument();
    expect(window.location.pathname).toBe("/");
  });

  it("logs out and returns the user to /login", async () => {
    const user = userEvent.setup();
    window.history.replaceState({}, "", "/");
    vi.spyOn(authApi, "getCurrentUser").mockResolvedValue(TEST_USER);
    const logoutSpy = vi
      .spyOn(authApi, "logout")
      .mockResolvedValue({ loggedOut: true });

    render(<RootApplication />);

    const signOutButton = await screen.findByRole("button", {
      name: "Sign out",
    });
    await user.click(signOutButton);

    await waitFor(() => expect(logoutSpy).toHaveBeenCalledTimes(1));
    expect(
      await screen.findByRole("heading", { name: "Sign in to your account" })
    ).toBeInTheDocument();
    expect(window.location.pathname).toBe("/login");
  });

  it("shows a retryable error state when auth backend is unavailable", async () => {
    vi.spyOn(authApi, "getCurrentUser").mockRejectedValueOnce(
      new AuthApiError(
        "Authentication is temporarily unavailable.",
        "AUTH_UNAVAILABLE",
        503
      )
    );

    render(<RootApplication />);

    expect(
      await screen.findByRole("heading", { name: "Authentication unavailable" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Try again" })
    ).toBeInTheDocument();
  });
});
