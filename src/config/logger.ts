import "dotenv/config";
import { pino, type Logger } from "pino";
import { z } from "zod";

// Reads its own settings, not env.ts, so tests and scripts can import it without the app's secrets.
const loggerEnv = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).optional(),
  })
  .parse(process.env);

const isDevelopment = loggerEnv.NODE_ENV === "development";

export const logger: Logger = pino({
  level: loggerEnv.LOG_LEVEL ?? (loggerEnv.NODE_ENV === "test" ? "silent" : "info"),
  redact: {
    paths: [
      "req.headers.authorization",
      "req.headers.cookie",
      'req.headers["x-request-id"]',
      'res.headers["set-cookie"]',
      "*.password",
      "*.currentPassword",
      "*.newPassword",
      "*.confirmPassword",
      "*.passwordHash",
      "*.token",
      "*.accessToken",
      "*.refreshToken",
    ],
    censor: "[redacted]",
  },
  ...(isDevelopment && {
    transport: {
      target: "pino-pretty",
      options: {
        colorize: true,
        translateTime: "HH:MM:ss",
        ignore: "pid,hostname,req,res,responseTime",
        singleLine: true,
      },
    },
  }),
});
