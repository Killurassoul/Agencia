/**
 * Tests du rate limiting
 * Vérifie que les dépassements retournent 429 avec un corps JSON explicite.
 *
 * On teste les limiteurs unitairement (sans lancer le vrai serveur) en
 * créant une mini-app Express locale avec exactement le même limiteur.
 */

import { describe, it, expect } from "vitest";
import express from "express";
import request from "supertest";
import { chatIpLimiter, chatAgentLimiter, publicLimiter } from "../server/ratelimit.js";

// ─── Helpers ──────────────────────────────────────────────────────────────────

function makeApp(limiter, handler = (req, res) => res.json({ ok: true })) {
  const app = express();
  app.use(express.json());
  // Nécessaire pour que express-rate-limit lise req.ip correctement en test
  app.set("trust proxy", false);
  app.post("/test", limiter, handler);
  return app;
}

async function hitN(app, n, body = {}) {
  const responses = [];
  for (let i = 0; i < n; i++) {
    const res = await request(app).post("/test").send(body);
    responses.push(res.status);
  }
  return responses;
}

// ─── chatIpLimiter : 20 req / 60s ─────────────────────────────────────────────

describe("chatIpLimiter (20 req/min par IP)", () => {
  it("accepte les 20 premières requêtes", async () => {
    const app = makeApp(chatIpLimiter);
    const statuses = await hitN(app, 20);
    expect(statuses.every((s) => s === 200)).toBe(true);
  });

  it("retourne 429 à la 21ème requête", async () => {
    const app = makeApp(chatIpLimiter);
    await hitN(app, 20);
    const res = await request(app).post("/test").send({});
    expect(res.status).toBe(429);
  });

  it("la réponse 429 est JSON avec ok:false et un message lisible", async () => {
    const app = makeApp(chatIpLimiter);
    await hitN(app, 20);
    const res = await request(app).post("/test").send({});
    expect(res.status).toBe(429);
    expect(res.body.ok).toBe(false);
    expect(typeof res.body.message).toBe("string");
    expect(res.body.message.length).toBeGreaterThan(10);
  });

  it("inclut un header RateLimit (draft-7) dans les réponses", async () => {
    const app = makeApp(chatIpLimiter);
    const res = await request(app).post("/test").send({});
    const hasRateLimitHeader = Object.keys(res.headers).some((key) =>
      key.toLowerCase().startsWith("ratelimit")
    );
    expect(hasRateLimitHeader).toBe(true);
  });
});

// ─── chatAgentLimiter : 100 req / 1h par agentId ─────────────────────────────

describe("chatAgentLimiter (100 req/h par agentId)", () => {
  it("retourne 429 après 100 requêtes avec le même agentId", async () => {
    const app = makeApp(chatAgentLimiter);
    const body = { clientId: "agent-spam-test-unique-id-rl" };
    await hitN(app, 100, body);
    const res = await request(app).post("/test").send(body);
    expect(res.status).toBe(429);
    expect(res.body.ok).toBe(false);
  });

  it("deux agentId différents ont des compteurs indépendants", async () => {
    const app = makeApp(chatAgentLimiter);
    // Épuiser le quota du premier agent
    await hitN(app, 100, { clientId: "agent-A-unique-rl-test" });
    // Le second agent ne devrait pas être bloqué
    const res = await request(app).post("/test").send({ clientId: "agent-B-unique-rl-test" });
    expect(res.status).toBe(200);
  });
});

// ─── publicLimiter : 60 req / min ─────────────────────────────────────────────

describe("publicLimiter (60 req/min par IP)", () => {
  it("accepte 60 requêtes et bloque la 61ème", async () => {
    const app = makeApp(publicLimiter);
    const statuses = await hitN(app, 60);
    expect(statuses.every((s) => s === 200)).toBe(true);

    const over = await request(app).post("/test").send({});
    expect(over.status).toBe(429);
    expect(over.body.ok).toBe(false);
  });
});
