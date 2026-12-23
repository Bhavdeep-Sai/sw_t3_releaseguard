import { useState, type FormEvent } from "react";
import {
  AuthApiError,
  authApi,
  type AuthUser,
} from "../auth/authApi";
import { AuthPageLayout } from "../components/auth/AuthPageLayout";
import { PasswordField } from "../components/auth/PasswordField";

interface LoginPageProps {
  onAuthenticated?: (user: AuthUser) => void;
}

interface LoginErrors {
  email?: string;
  password?: string;
}

export function LoginPage({ onAuthenticated }: LoginPageProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<LoginErrors>({});
  const [formError, setFormError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError("");
    const nextErrors: LoginErrors = {};
    const normalizedEmail = email.trim();
    if (!normalizedEmail) nextErrors.email = "Enter your email address.";
    else if (!isValidEmail(normalizedEmail))
      nextErrors.email = "Enter a valid email address.";
    if (!password) nextErrors.password = "Enter your password.";

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setIsSubmitting(true);
    try {
      const user = await authApi.login({ email: normalizedEmail, password });
      if (onAuthenticated) onAuthenticated(user);
      else window.location.assign("/");
    } catch (error) {
      setFormError(getLoginErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <AuthPageLayout>
      <div className="mb-8">
        <p className="mb-3 text-sm font-semibold text-indigo-600">Welcome back</p>
        <h2 className="text-3xl font-semibold tracking-[-0.035em] text-slate-950">
          Sign in to your account
        </h2>
        <p className="mt-2 text-sm leading-6 text-slate-500">
          Pick up where your team left off.
        </p>
      </div>

      <form onSubmit={(event) => void handleSubmit(event)} noValidate>
        {formError && <FormAlert message={formError} />}
        <div className="space-y-5">
          <div>
            <label
              htmlFor="login-email"
              className="mb-2 block text-sm font-medium text-slate-700"
            >
              Email address
            </label>
            <input
              id="login-email"
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={320}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              aria-invalid={Boolean(errors.email)}
              aria-describedby={errors.email ? "login-email-error" : undefined}
              placeholder="you@company.com"
              className={`auth-input w-full rounded-xl border bg-white px-4 py-3 text-sm text-slate-900 shadow-sm shadow-slate-900/[0.02] outline-none transition placeholder:text-slate-400 ${
                errors.email
                  ? "border-rose-300 focus:border-rose-400 focus:ring-4 focus:ring-rose-100"
                  : "border-slate-200 hover:border-slate-300 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100"
              }`}
            />
            {errors.email && (
              <p id="login-email-error" className="mt-1.5 text-xs text-rose-700">
                {errors.email}
              </p>
            )}
          </div>

          <PasswordField
            id="login-password"
            label="Password"
            value={password}
            onChange={setPassword}
            autoComplete="current-password"
            error={errors.password}
          />
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="mt-7 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-600/15 transition hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-indigo-200 disabled:cursor-not-allowed disabled:opacity-65"
        >
          {isSubmitting && <Spinner />}
          {isSubmitting ? "Signing in..." : "Sign in"}
          {!isSubmitting && <ArrowIcon />}
        </button>
      </form>

      <p className="mt-7 text-center text-sm text-slate-500">
        New to ReleaseGuard?{" "}
        <a
          href="/register"
          className="font-semibold text-indigo-600 underline-offset-4 hover:text-indigo-700 hover:underline focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
        >
          Create an account
        </a>
      </p>
      <p className="mt-9 flex items-center justify-center gap-2 text-xs text-slate-400">
        <LockIcon />
        Your account is protected with secure, cookie-based sessions.
      </p>
    </AuthPageLayout>
  );
}

function isValidEmail(email: string): boolean {
  return email.length <= 320 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function getLoginErrorMessage(error: unknown): string {
  if (!(error instanceof AuthApiError)) {
    return "Sign in couldn't be completed. Please try again.";
  }
  if (error.code === "INVALID_CREDENTIALS")
    return "Email or password is incorrect.";
  if (error.code === "RATE_LIMITED")
    return "Too many attempts. Please wait a few minutes and try again.";
  if (error.code === "AUTH_UNAVAILABLE")
    return "Sign in is temporarily unavailable. Please try again shortly.";
  if (error.code === "NETWORK_ERROR") return error.message;
  return error.message;
}

function FormAlert({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className="mb-5 flex gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm leading-5 text-rose-800"
    >
      <span className="mt-0.5 shrink-0">
        <AlertIcon />
      </span>
      <span>{message}</span>
    </div>
  );
}

function Spinner() {
  return (
    <span
      aria-hidden="true"
      className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white"
    />
  );
}

function ArrowIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" className="h-4 w-4" fill="none">
      <path
        d="M4 10h12m-5-5 5 5-5 5"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function AlertIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" className="h-4 w-4" fill="none">
      <circle cx="10" cy="10" r="7.5" stroke="currentColor" strokeWidth="1.5" />
      <path d="M10 6v4.5m0 3h.01" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none">
      <rect x="3" y="7" width="10" height="7" rx="1.5" stroke="currentColor" />
      <path d="M5.5 7V4.8a2.5 2.5 0 0 1 5 0V7" stroke="currentColor" />
    </svg>
  );
}
