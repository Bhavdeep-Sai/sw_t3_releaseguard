import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthApiError, authApi, type AuthUser } from "../auth/authApi";
import { LoginPage } from "./LoginPage";
import { RegisterPage } from "./RegisterPage";

vi.mock("../auth/authApi", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../auth/authApi")>();
  return {
    ...actual,
    authApi: {
      login: vi.fn(),
      register: vi.fn(),
    },
  };
});

const userFixture = {
  id: "user-1",
  name: "Alex Morgan",
  email: "alex@example.com",
  createdAt: "2026-12-23T12:00:00.000Z",
} satisfies AuthUser;

const mockedAuthApi = vi.mocked(authApi);

beforeEach(() => {
  vi.clearAllMocks();
});

describe("LoginPage", () => {
  it("renders accessible login fields and registration link", () => {
    render(<LoginPage />);

    expect(screen.getByRole("heading", { name: "Sign in to your account" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Email address" })).toBeInTheDocument();
    expect(screen.getByLabelText("Password")).toHaveAttribute("type", "password");
    expect(screen.getByRole("link", { name: "Create an account" })).toHaveAttribute(
      "href",
      "/register"
    );
  });

  it("validates missing fields and malformed email without calling the API", async () => {
    const ui = userEvent.setup();
    render(<LoginPage />);

    await ui.click(screen.getByRole("button", { name: "Sign in" }));
    expect(screen.getByText("Enter your email address.")).toBeInTheDocument();
    expect(screen.getByText("Enter your password.")).toBeInTheDocument();

    await ui.type(screen.getByRole("textbox", { name: "Email address" }), "bad-email");
    await ui.type(screen.getByLabelText("Password"), "password");
    await ui.click(screen.getByRole("button", { name: "Sign in" }));
    expect(screen.getByText("Enter a valid email address.")).toBeInTheDocument();
    expect(mockedAuthApi.login).not.toHaveBeenCalled();
  });

  it("shows invalid credential and network errors from the API", async () => {
    const ui = userEvent.setup();
    mockedAuthApi.login.mockRejectedValueOnce(
      new AuthApiError("Email or password is incorrect.", "INVALID_CREDENTIALS", 401)
    );
    render(<LoginPage />);

    await ui.type(screen.getByRole("textbox", { name: "Email address" }), "alex@example.com");
    await ui.type(screen.getByLabelText("Password"), "correct horse battery");
    await ui.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Email or password is incorrect."
    );

    mockedAuthApi.login.mockRejectedValueOnce(
      new AuthApiError("Connection unavailable.", "NETWORK_ERROR", 0)
    );
    await ui.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Connection unavailable.");
  });

  it("disables submission while the login request is pending and calls the success integration", async () => {
    const ui = userEvent.setup();
    let resolveLogin: ((value: AuthUser) => void) | undefined;
    mockedAuthApi.login.mockReturnValueOnce(
      new Promise<AuthUser>((resolve) => {
        resolveLogin = resolve;
      })
    );
    const onAuthenticated = vi.fn();
    render(<LoginPage onAuthenticated={onAuthenticated} />);

    await ui.type(screen.getByRole("textbox", { name: "Email address" }), "alex@example.com");
    await ui.type(screen.getByLabelText("Password"), "correct horse battery");
    await ui.click(screen.getByRole("button", { name: "Sign in" }));

    const submit = screen.getByRole("button", { name: "Signing in..." });
    expect(submit).toBeDisabled();
    resolveLogin?.(userFixture);
    await waitFor(() => expect(onAuthenticated).toHaveBeenCalledWith(userFixture));
    expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
  });

  it("toggles password visibility with an accessible control", async () => {
    const ui = userEvent.setup();
    render(<LoginPage />);

    const email = screen.getByRole("textbox", { name: "Email address" });
    email.focus();
    expect(email).toHaveFocus();
    await ui.tab();
    expect(screen.getByLabelText("Password")).toHaveFocus();
    await ui.tab();
    expect(screen.getByRole("button", { name: "Show password" })).toHaveFocus();

    const password = screen.getByLabelText("Password");
    await ui.click(screen.getByRole("button", { name: "Show password" }));
    expect(password).toHaveAttribute("type", "text");
    await ui.click(screen.getByRole("button", { name: "Hide password" }));
    expect(password).toHaveAttribute("type", "password");
  });
});

describe("RegisterPage", () => {
  it("renders registration fields and password guidance", () => {
    render(<RegisterPage />);

    expect(screen.getByRole("heading", { name: "Create your account" })).toBeInTheDocument();
    expect(screen.getByLabelText("Full name")).toBeInTheDocument();
    expect(screen.getByLabelText("Email address")).toBeInTheDocument();
    expect(screen.getByText(/at least 12 characters/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login");
  });

  it("validates required fields, invalid email, and password confirmation", async () => {
    const ui = userEvent.setup();
    render(<RegisterPage />);

    await ui.click(screen.getByRole("button", { name: "Create account" }));
    expect(screen.getByText("Enter your full name.")).toBeInTheDocument();
    expect(screen.getByText("Enter your email address.")).toBeInTheDocument();
    expect(screen.getByText("Create a password.")).toBeInTheDocument();
    expect(screen.getByText("Confirm your password.")).toBeInTheDocument();

    await ui.type(screen.getByLabelText("Full name"), "Alex Morgan");
    await ui.type(screen.getByLabelText("Email address"), "not-an-email");
    await ui.type(screen.getByLabelText("Password", { selector: "input" }), "correct horse battery");
    await ui.type(
      screen.getByLabelText("Confirm password", { selector: "input" }),
      "another correct password"
    );
    await ui.click(screen.getByRole("button", { name: "Create account" }));

    expect(screen.getByText("Enter a valid email address.")).toBeInTheDocument();
    expect(screen.getByText("Passwords do not match.")).toBeInTheDocument();
    expect(mockedAuthApi.register).not.toHaveBeenCalled();
  });

  it("shows duplicate email feedback and handles successful registration without creating a session", async () => {
    const ui = userEvent.setup();
    mockedAuthApi.register.mockRejectedValueOnce(
      new AuthApiError(
        "An account with this email already exists.",
        "EMAIL_ALREADY_REGISTERED",
        409
      )
    );
    render(<RegisterPage />);

    await fillValidRegistration(ui);
    await ui.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "An account with this email already exists. Sign in instead."
    );

    mockedAuthApi.register.mockResolvedValueOnce(userFixture);
    await ui.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByRole("heading", { name: "You're on your way." })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Continue to sign in" })).toHaveAttribute(
      "href",
      "/login"
    );
  });

  it("keeps the registration button disabled while the API request is pending", async () => {
    const ui = userEvent.setup();
    let resolveRegistration: ((value: AuthUser) => void) | undefined;
    mockedAuthApi.register.mockReturnValueOnce(
      new Promise<AuthUser>((resolve) => {
        resolveRegistration = resolve;
      })
    );
    render(<RegisterPage />);

    await fillValidRegistration(ui);
    await ui.click(screen.getByRole("button", { name: "Create account" }));
    expect(screen.getByRole("button", { name: "Creating account..." })).toBeDisabled();
    resolveRegistration?.(userFixture);
    expect(await screen.findByRole("heading", { name: "You're on your way." })).toBeInTheDocument();
  });

  it("toggles both registration password fields", async () => {
    const ui = userEvent.setup();
    render(<RegisterPage />);

    const password = screen.getByLabelText("Password", { selector: "input" });
    const confirmation = screen.getByLabelText("Confirm password", { selector: "input" });
    await ui.click(screen.getAllByRole("button", { name: "Show password" })[0]);
    await ui.click(screen.getByRole("button", { name: "Show confirm password" }));

    expect(password).toHaveAttribute("type", "text");
    expect(confirmation).toHaveAttribute("type", "text");
  });
});

async function fillValidRegistration(user: ReturnType<typeof userEvent.setup>) {
  await user.clear(screen.getByLabelText("Full name"));
  await user.clear(screen.getByLabelText("Email address"));
  await user.clear(screen.getByLabelText("Password", { selector: "input" }));
  await user.clear(
    screen.getByLabelText("Confirm password", { selector: "input" })
  );
  await user.type(screen.getByLabelText("Full name"), "Alex Morgan");
  await user.type(screen.getByLabelText("Email address"), "alex@example.com");
  await user.type(screen.getByLabelText("Password", { selector: "input" }), "correct horse battery");
  await user.type(
    screen.getByLabelText("Confirm password", { selector: "input" }),
    "correct horse battery"
  );
}
