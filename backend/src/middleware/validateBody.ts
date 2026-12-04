import type { Request, RequestHandler } from "express";
import type { ZodType } from "zod";
import { AppError } from "../domain/errors.js";

type BodySchema<T> = ZodType<T> | ((request: Request) => ZodType<T>);

export function validateBody<T>(schema: BodySchema<T>): RequestHandler {
  return (request, _response, next) => {
    const requestSchema =
      typeof schema === "function" ? schema(request) : schema;
    const result = requestSchema.safeParse(request.body);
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
