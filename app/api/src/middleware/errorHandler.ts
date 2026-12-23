import type { NextFunction, Request, Response } from "express";

export function requestLogger(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const start = Date.now();
  res.on("finish", () => {
    const durationMs = Date.now() - start;
    const entry = {
      level: "info",
      service: "releaseguard-api",
      method: req.method,
      path: req.path,
      statusCode: res.statusCode,
      durationMs,
      timestamp: new Date().toISOString(),
    };
    console.log(JSON.stringify(entry));
  });
  next();
}

export function notFoundHandler(req: Request, res: Response): void {
  res.status(404).json({
    error: {
      code: "NOT_FOUND",
      message: `Route ${req.method} ${req.path} not found`,
    },
    timestamp: new Date().toISOString(),
  });
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  const isInvalidJson =
    err instanceof SyntaxError && "status" in err && err.status === 400;
  console.error(
    JSON.stringify({
      level: "error",
      service: "releaseguard-api",
      event: "unhandled_error",
      errorName: err instanceof Error ? err.name : "UnknownError",
      timestamp: new Date().toISOString(),
    })
  );

  res.status(isInvalidJson ? 400 : 500).json({
    error: {
      code: isInvalidJson ? "INVALID_JSON" : "INTERNAL_SERVER_ERROR",
      message: isInvalidJson
        ? "Request body must contain valid JSON."
        : "An unexpected internal error occurred.",
    },
    timestamp: new Date().toISOString(),
  });
}
