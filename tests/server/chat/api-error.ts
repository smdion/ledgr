import Anthropic from "@anthropic-ai/sdk";

/** An Anthropic API error as the SDK builds one from a failed response. */
export function apiError(
  status: number | undefined,
  type: string | null,
  { code, message = "refused" }: { code?: string; message?: string } = {},
) {
  return Anthropic.APIError.generate(
    status,
    type === null
      ? undefined
      : {
          type: "error",
          error: {
            type,
            message,
            ...(code && { details: { error_code: code } }),
          },
        },
    message,
    new Headers({ "request-id": "req_invented" }),
  );
}
