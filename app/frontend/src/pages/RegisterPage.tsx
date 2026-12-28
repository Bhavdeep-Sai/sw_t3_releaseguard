import { useState, type FormEvent } from "react";
import { AuthApiError, authApi } from "../auth/authApi";
import { AuthPageLayout } from "../components/auth/AuthPageLayout";
import { PasswordField } from "../components/auth/PasswordField";

interface RegistrationErrors {
  name?: string;
  email?: string;
  password?: string;
  confirmPassword?: string;
}

export function RegisterPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [errors, setErrors] = useState<RegistrationErrors>({});
  const [formError, setFormError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [registeredEmail, setRegisteredEmail] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError("");
    const normalizedEmail = email.trim();
    const nextErrors: RegistrationErrors = {};
    const normalizedName = name.trim();

    if (!normalizedName) nextErrors.name = "Enter your full name.";
    else if (normalizedName.length > 100)
      nextErrors.name = "Your name must be 100 characters or fewer.";
    if (!normalizedEmail) nextErrors.email = "Enter your email address.";
    else if (!isValidEmail(normalizedEmail))
      nextErrors.email = "Enter a valid email address.";
    if (!password) nextErrors.password = "Create a password.";
    else if (password.length < 12)
      nextErrors.password = "Use at least 12 characters.";
    else if (new TextEncoder().encode(password).length > 128)
      nextErrors.password = "Your password must be 128 bytes or fewer.";
    if (!confirmPassword) nextErrors.confirmPassword = "Confirm your password.";
    else if (password !== confirmPassword)
      nextErrors.confirmPassword = "Passwords do not match.";

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setIsSubmitting(true);
    try {
      await authApi.register({
        name: normalizedName,
        email: normalizedEmail,
        password,
      });
      setRegisteredEmail(normalizedEmail);
    } catch (error) {
      setFormError(getRegistrationErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  }

  if (registeredEmail) {
    return (
      <AuthPageLayout>
        <div className="mb-8">
          <div className="mb-6 grid h-12 w-12 place-items-center rounded-2xl bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100">
            <CheckIcon />
          </div>
          <p className="mb-3 text-sm font-semibold text-emerald-700">
            Account created
          </p>
          <h2 className="text-3xl font-semibold tracking-[-0.035em] text-slate-950">
            You&apos;re on your way.
          </h2>
          <p className="mt-3 text-sm leading-6 text-slate-500">
            Your account for{" "}
            <span className="font-medium text-slate-700">{registeredEmail}</span>{" "}
            is ready. Sign in to continue.
          </p>
        </div>
        <a
          href="/login"
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-600/15 transition hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-indigo-200"
        >
          Continue to sign in
          <ArrowIcon />
        </a>
      </AuthPageLayout>
    );
  }

  return (
    <AuthPageLayout>
      <div className="mb-4">
        <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-indigo-600">
          Start with clarity
        </p>
        <h2 className="text-2xl font-semibold tracking-[-0.035em] text-slate-950">
          Create your account
        </h2>
        <p className="mt-1 text-sm leading-5 text-slate-500">
          A better view of every release starts here.
        </p>
      </div>

      <form onSubmit={(event) => void handleSubmit(event)} noValidate>
        {formError && <FormAlert message={formError} />}
        <div className="space-y-2.5">
          <TextField
            id="register-name"
            label="Full name"
            value={name}
            onChange={setName}
            autoComplete="name"
            placeholder="Alex Morgan"
            maxLength={100}
            error={errors.name}
          />
          <TextField
            id="register-email"
            label="Email address"
            value={email}
            onChange={setEmail}
            autoComplete="email"
            placeholder="you@company.com"
            maxLength={320}
            type="email"
            error={errors.email}
          />
          <PasswordField
            id="register-password"
            label="Password"
            value={password}
            onChange={setPassword}
            autoComplete="new-password"
            describedBy="password-guidance"
            error={errors.password}
          />
          <p id="password-guidance" className="-mt-1 text-xs leading-4 text-slate-500">
            Use at least 12 characters. Avoid reusing a password from another
            account.
          </p>
          <PasswordField
            id="register-confirm-password"
            label="Confirm password"
            value={confirmPassword}
            onChange={setConfirmPassword}
            autoComplete="new-password"
            error={errors.confirmPassword}
          />
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-600/15 transition hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-indigo-200 disabled:cursor-not-allowed disabled:opacity-65"
        >
          {isSubmitting && <Spinner />}
          {isSubmitting ? "Creating account..." : "Create account"}
          {!isSubmitting && <ArrowIcon />}
        </button>
      </form>

      <p className="mt-4 text-center text-sm text-slate-500">
        Already have an account?{" "}
        <a
          href="/login"
          className="font-semibold text-indigo-600 underline-offset-4 hover:text-indigo-700 hover:underline focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
        >
          Sign in
        </a>
      </p>
      <p className="mt-3 text-center text-xs leading-4 text-slate-400">
        Creating an account does not sign you in automatically. You&apos;ll sign
        in securely after registration.
      </p>
    </AuthPageLayout>
  );
}

function TextField({
  id,
  label,
  value,
  onChange,
  autoComplete,
  placeholder,
  maxLength,
  type = "text",
  error,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  placeholder: string;
  maxLength: number;
  type?: "text" | "email";
  error?: string;
}) {
  const errorId = `${id}-error`;
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-slate-700">
        {label}
      </label>
      <input
        id={id}
        name={id}
        type={type}
        inputMode={type === "email" ? "email" : undefined}
        autoComplete={autoComplete}
        autoCapitalize={type === "email" ? "none" : undefined}
        spellCheck={type === "email" ? false : undefined}
        maxLength={maxLength}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? errorId : undefined}
        placeholder={placeholder}
        className={`auth-input w-full rounded-xl border bg-white px-4 py-2 text-sm text-slate-900 shadow-sm shadow-slate-900/[0.02] outline-none transition placeholder:text-slate-400 ${
          error
            ? "border-rose-300 focus:border-rose-400 focus:ring-4 focus:ring-rose-100"
            : "border-slate-200 hover:border-slate-300 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100"
        }`}
      />
      {error && (
        <p id={errorId} className="mt-1.5 text-xs text-rose-700">
          {error}
        </p>
      )}
    </div>
  );
}

function isValidEmail(email: string): boolean {
  return email.length <= 320 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function getRegistrationErrorMessage(error: unknown): string {
  if (!(error instanceof AuthApiError)) {
    return "Your account couldn't be created. Please try again.";
  }
  if (error.code === "EMAIL_ALREADY_REGISTERED")
    return "An account with this email already exists. Sign in instead.";
  if (error.code === "AUTH_UNAVAILABLE")
    return "Registration is temporarily unavailable. Please try again shortly.";
  if (error.code === "NETWORK_ERROR") return error.message;
  return error.message;
}

function FormAlert({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className="mb-4 flex gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm leading-5 text-rose-800"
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

function AlertIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" className="h-4 w-4" fill="none">
      <circle cx="10" cy="10" r="7.5" stroke="currentColor" strokeWidth="1.5" />
      <path d="M10 6v4.5m0 3h.01" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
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

function CheckIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-6 w-6" fill="none">
      <path
        d="m5 12.5 4.2 4.2L19 7"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
