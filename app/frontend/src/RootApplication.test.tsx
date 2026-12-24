import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import RootApplication from "./RootApplication";

afterEach(() => {
  window.history.replaceState({}, "", "/");
});

describe("application routes", () => {
  it("renders the login page at /login", () => {
    window.history.replaceState({}, "", "/login");
    render(<RootApplication />);

    expect(
      screen.getByRole("heading", { name: "Sign in to your account" })
    ).toBeInTheDocument();
  });

  it("renders the registration page at /register", () => {
    window.history.replaceState({}, "", "/register");
    render(<RootApplication />);

    expect(
      screen.getByRole("heading", { name: "Create your account" })
    ).toBeInTheDocument();
  });

  it("preserves the Phase 1 status screen at the root path", () => {
    window.history.replaceState({}, "", "/");
    render(<RootApplication />);

    expect(
      screen.getByRole("heading", { name: "ReleaseGuard" })
    ).toBeInTheDocument();
    expect(screen.getByText("Phase 1 Foundation Status:")).toBeInTheDocument();
  });
});
