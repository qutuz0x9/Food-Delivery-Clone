import { randomUUID } from "node:crypto";
import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { requestLogger } from "../request-logger.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const setup = () => {
  const app = express();
  app.use(requestLogger);
  app.get("/id", (req, res) => {
    res.json({ id: req.id });
  });
  return { app };
};

describe("requestLogger", () => {
  it("ignores the client's X-Request-Id and gives the request a server UUID", async () => {
    const { app } = setup();

    const res = await request(app).get("/id").set("X-Request-Id", "scheduled-migration");

    expect(res.body.id).toMatch(UUID);
    expect(res.body.id).not.toBe("scheduled-migration");
  });

  it("does not reuse a UUID the client copied from another request", async () => {
    const { app } = setup();
    const copied = randomUUID();

    const res = await request(app).get("/id").set("X-Request-Id", copied);

    expect(res.body.id).toMatch(UUID);
    expect(res.body.id).not.toBe(copied);
  });

  it("gives a server UUID when the request has no X-Request-Id", async () => {
    const { app } = setup();

    const res = await request(app).get("/id");

    expect(res.body.id).toMatch(UUID);
  });

  it("returns the server's id in the X-Request-Id response header", async () => {
    const { app } = setup();

    const res = await request(app).get("/id").set("X-Request-Id", "x");

    expect(res.headers["x-request-id"]).toBe(res.body.id);
  });

  it("gives each request its own id", async () => {
    const { app } = setup();

    const first = await request(app).get("/id");
    const second = await request(app).get("/id");

    expect(first.body.id).not.toBe(second.body.id);
  });
});
