import type { RequestHandler } from "express";
import type { ZodType } from "zod";
import { AppError } from "../domain/errors.js";

export function validateBody<T>(schema: ZodType<T>): RequestHandler {
  return (request, _response, next) => {
    const result = schema.safeParse(request.body);
    if (!result.success) {
      next(
        new AppError(
          400,
          "VALIDATION_FAILED",
          result.error.issues
            .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
            .join("; "),
        ),
      );
      return;
    }
    request.body = result.data;
    next();
  };
}
