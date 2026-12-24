export interface AuthUser {
  id: string;
  name: string;
  email: string;
  createdAt: string;
}

interface ApiErrorBody {
  error?: {
    code?: unknown;
    message?: unknown;
  };
}

export class AuthApiError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly status: number
  ) {
    super(message);
    this.name = "AuthApiError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      cache: "no-store",
      credentials: "same-origin",
      headers: {
        Accept: "application/json",
        ...(init?.body ? { "Content-Type": "application/json" } : {}),
        ...init?.headers,
      },
    });
  } catch {
    throw new AuthApiError(
      "We couldn't connect to ReleaseGuard. Check your connection and try again.",
      "NETWORK_ERROR",
      0
    );
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const body = payload as ApiErrorBody | null;
    const error = body && isRecord(body.error) ? body.error : null;
    const code =
      typeof error?.code === "string" ? error.code : "REQUEST_FAILED";
    const message =
      typeof error?.message === "string"
        ? error.message
        : "The request could not be completed. Please try again.";
    throw new AuthApiError(message, code, response.status);
  }

  if (!isRecord(payload) || !isRecord(payload.data)) {
    throw new AuthApiError(
      "ReleaseGuard returned an unexpected response. Please try again.",
      "INVALID_RESPONSE",
      response.status
    );
  }

  return payload.data as T;
}

export const authApi = {
  async register(input: {
    name: string;
    email: string;
    password: string;
  }): Promise<AuthUser> {
    const result = await request<{ user: AuthUser }>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify(input),
    });
    return result.user;
  },

  async login(input: { email: string; password: string }): Promise<AuthUser> {
    const result = await request<{ user: AuthUser }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(input),
    });
    return result.user;
  },

  async getCurrentUser(): Promise<AuthUser> {
    const result = await request<{ user: AuthUser }>("/api/auth/me");
    return result.user;
  },

  async logout(): Promise<{ loggedOut: boolean }> {
    return request<{ loggedOut: boolean }>("/api/auth/logout", {
      method: "POST",
      body: JSON.stringify({}),
    });
  },
};
