import { useCallback, useEffect, useState } from "react";
import App from "./App";
import { AuthApiError, authApi, type AuthUser } from "./auth/authApi";
import { LoginPage } from "./pages/LoginPage";
import { RegisterPage } from "./pages/RegisterPage";

type AuthStatus = "loading" | "authenticated" | "unauthenticated" | "error";

function navigate(path: string, replace = false): void {
  if (window.location.pathname === path) return;
  if (replace) {
    window.history.replaceState({}, "", path);
  } else {
    window.history.pushState({}, "", path);
  }
}

export default function RootApplication() {
  const [pathname, setPathname] = useState<string>(
    () => window.location.pathname
  );
  const [authStatus, setAuthStatus] = useState<AuthStatus>("loading");
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authNotice, setAuthNotice] = useState<string>("");
  const [authError, setAuthError] = useState<string>("");
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const syncRoute = useCallback((path: string, replace = false) => {
    navigate(path, replace);
    setPathname(path);
  }, []);

  const checkSession = useCallback(async () => {
    setAuthStatus("loading");
    setAuthError("");
    try {
      const currentUser = await authApi.getCurrentUser();
      setUser(currentUser);
      setAuthStatus("authenticated");
      setAuthNotice("");
    } catch (error) {
      if (error instanceof AuthApiError && error.status === 401) {
        setUser(null);
        setAuthStatus("unauthenticated");
        if (error.code === "SESSION_EXPIRED") {
          setAuthNotice("Your session expired. Please sign in again.");
        }
        return;
      }

      const message =
        error instanceof AuthApiError
          ? error.message
          : "Could not verify your session. Please try again.";
      setUser(null);
      setAuthError(message);
      setAuthStatus("error");
    }
  }, []);

  useEffect(() => {
    void checkSession();
  }, [checkSession]);

  useEffect(() => {
    const handlePopState = () => setPathname(window.location.pathname);
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  useEffect(() => {
    if (authStatus === "unauthenticated") {
      if (pathname !== "/login" && pathname !== "/register") {
        syncRoute("/login", true);
      }
    } else if (authStatus === "authenticated") {
      if (pathname === "/login" || pathname === "/register") {
        syncRoute("/", true);
      }
    }
  }, [authStatus, pathname, syncRoute]);

  const handleAuthenticated = useCallback(
    (authenticatedUser: AuthUser) => {
      setUser(authenticatedUser);
      setAuthStatus("authenticated");
      setAuthNotice("");
      setAuthError("");
      syncRoute("/", true);
    },
    [syncRoute]
  );

  const handleLogout = useCallback(async () => {
    setIsLoggingOut(true);
    setAuthError("");
    try {
      await authApi.logout();
      setUser(null);
      setAuthStatus("unauthenticated");
      setAuthNotice("");
      syncRoute("/login", true);
    } catch (error) {
      const message =
        error instanceof AuthApiError
          ? error.message
          : "Could not sign out. Please try again.";
      setAuthError(message);
    } finally {
      setIsLoggingOut(false);
    }
  }, [syncRoute]);

  const handleSessionExpired = useCallback(() => {
    setUser(null);
    setAuthStatus("unauthenticated");
    setAuthNotice("Your session expired. Please sign in again.");
    syncRoute("/login", true);
  }, [syncRoute]);

  if (authStatus === "loading") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-6 text-slate-700">
        <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-6 py-4 shadow-sm">
          <span
            aria-hidden="true"
            className="h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-indigo-600"
          />
          <span className="text-sm font-medium">Checking session...</span>
        </div>
      </div>
    );
  }

  if (authStatus === "error") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-6">
        <div
          role="alert"
          className="w-full max-w-md rounded-xl border border-rose-200 bg-white p-6 text-center shadow-sm"
        >
          <h1 className="text-lg font-semibold text-slate-900">
            Authentication unavailable
          </h1>
          <p className="mt-2 text-sm text-slate-600">{authError}</p>
          <button
            type="button"
            onClick={() => void checkSession()}
            className="mt-5 rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-slate-700"
          >
            Try again
          </button>
        </div>
      </div>
    );
  }

  if (authStatus === "unauthenticated") {
    if (pathname === "/register") return <RegisterPage />;
    return (
      <div>
        {authNotice && (
          <div
            role="status"
            className="border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-center text-sm text-amber-900"
          >
            {authNotice}
          </div>
        )}
        <LoginPage onAuthenticated={handleAuthenticated} />
      </div>
    );
  }

  return (
    <App
      user={user}
      onLogout={handleLogout}
      isLoggingOut={isLoggingOut}
      logoutError={authError}
      onSessionExpired={handleSessionExpired}
    />
  );
}
