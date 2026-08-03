/**
 * Tests de validation Zod — chemins critiques
 * Couvre : agentSchema, chatSchema, billingWebhook (checkoutSchema)
 */

import { describe, it, expect } from "vitest";
import { z } from "zod";

// ─── Schemas copiés depuis server/index.js (source of truth = le serveur) ─────
// On les ré-importe directement pour tester la validation sans lancer le serveur.

const agentSchema = z.object({
  name: z.string().trim().min(2, "Nom de boutique requis"),
  sector: z.string().trim().optional().default(""),
  shopifyUrl: z.string().trim().optional().default(""),
  shopifyToken: z.string().trim().optional().default(""),
  plan: z.enum(["Essentiel", "Croissance"]).default("Essentiel"),
  agentName: z.string().trim().min(2, "Nom de l'agent requis"),
  agentTone: z.enum(["Simple", "Pro", "Chaleureux", "Luxe"]).default("Chaleureux"),
  language: z.enum(["Francais", "Anglais", "Espagnol"]).default("Francais"),
  domain: z.string().trim().optional().default(""),
  agentType: z
    .enum(["faq_economique", "conseiller_premium", "gros_volume", "faq", "sales", "premium", "volume"])
    .default("conseiller_premium"),
  aiModel: z.string().trim().optional().default(""),
  monthlyConversations: z.coerce.number().int().min(1).max(1000000).default(1000),
  messagesPerConversation: z.coerce.number().int().min(1).max(100).default(8),
  monthlyPriceUsd: z.coerce.number().min(0).max(100000).optional(),
  billingPlan: z.enum(["starter", "pro", "business", "agency"]).default("starter"),
  channels: z.array(z.enum(["whatsapp", "web_widget"])).default(["web_widget"]),
  widgetConfig: z
    .object({
      color: z.string().trim().optional().default("#2563eb"),
      logoUrl: z.string().trim().optional().default(""),
      position: z.enum(["bottom-right", "bottom-left"]).default("bottom-right"),
      title: z.string().trim().optional().default("Besoin d'aide ?")
    })
    .default({}),
  knowledgeSources: z
    .array(
      z.object({
        type: z.enum(["shopify", "csv", "manual", "google_sheet"]),
        name: z.string().trim().optional().default("Source"),
        config: z.record(z.any()).optional().default({}),
        items: z
          .array(
            z.object({
              nom: z.string().trim().min(1),
              description: z.string().trim().optional().default(""),
              prix: z.union([z.string(), z.number()]).optional().default(""),
              disponibilite: z.string().trim().optional().default("unknown"),
              categorie: z.string().trim().optional().default("general")
            })
          )
          .default([])
      })
    )
    .default([]),
  faq: z
    .array(
      z.object({
        question: z.string().trim().min(2),
        answer: z.string().trim().min(2)
      })
    )
    .default([])
});

const chatSchema = z.object({
  clientId: z.string().trim().min(1),
  sessionId: z.string().trim().min(1).default("preview"),
  message: z.string().trim().min(1).max(2000)
});

const prospectSchema = z.object({
  companyName: z.string().trim().min(2),
  contactName: z.string().trim().optional().default(""),
  email: z.string().email().optional().or(z.literal("")).default(""),
  phone: z.string().trim().optional().default(""),
  sector: z.string().trim().optional().default(""),
  expectedVolume: z.coerce.number().int().min(0).max(1000000).optional().default(0),
  message: z.string().trim().optional().default("")
});

// ─── agentSchema ──────────────────────────────────────────────────────────────

describe("agentSchema", () => {
  const validAgent = {
    name: "Boutique Test",
    agentName: "Mia",
    plan: "Essentiel",
    agentType: "faq_economique",
    billingPlan: "starter",
    channels: ["web_widget"],
    faq: [],
    knowledgeSources: []
  };

  it("accepte un payload minimal valide", () => {
    const result = agentSchema.safeParse(validAgent);
    expect(result.success).toBe(true);
  });

  it("rejette un nom de boutique trop court", () => {
    const result = agentSchema.safeParse({ ...validAgent, name: "A" });
    expect(result.success).toBe(false);
    expect(result.error.errors[0].message).toMatch(/requis|too_small/i);
  });

  it("rejette un nom d'agent trop court", () => {
    const result = agentSchema.safeParse({ ...validAgent, agentName: "X" });
    expect(result.success).toBe(false);
  });

  it("rejette un agentType invalide", () => {
    const result = agentSchema.safeParse({ ...validAgent, agentType: "super_agent_inexistant" });
    expect(result.success).toBe(false);
  });

  it("rejette monthlyConversations = 0", () => {
    const result = agentSchema.safeParse({ ...validAgent, monthlyConversations: 0 });
    expect(result.success).toBe(false);
  });

  it("rejette monthlyConversations > 1 000 000", () => {
    const result = agentSchema.safeParse({ ...validAgent, monthlyConversations: 1_000_001 });
    expect(result.success).toBe(false);
  });

  it("rejette un canal invalide", () => {
    const result = agentSchema.safeParse({ ...validAgent, channels: ["telegram"] });
    expect(result.success).toBe(false);
  });

  it("accepte tous les canaux valides", () => {
    const result = agentSchema.safeParse({ ...validAgent, channels: ["web_widget", "whatsapp"] });
    expect(result.success).toBe(true);
  });

  it("applique les valeurs par défaut", () => {
    const result = agentSchema.safeParse(validAgent);
    expect(result.success).toBe(true);
    expect(result.data.language).toBe("Francais");
    expect(result.data.agentTone).toBe("Chaleureux");
    expect(result.data.monthlyConversations).toBe(1000);
  });
});

// ─── chatSchema ───────────────────────────────────────────────────────────────

describe("chatSchema", () => {
  it("accepte un message valide", () => {
    const result = chatSchema.safeParse({
      clientId: "abc-123",
      sessionId: "session-1",
      message: "Bonjour !"
    });
    expect(result.success).toBe(true);
  });

  it("rejette un message vide", () => {
    const result = chatSchema.safeParse({ clientId: "abc", sessionId: "s1", message: "" });
    expect(result.success).toBe(false);
  });

  it("rejette un message dépassant 2000 caractères", () => {
    const result = chatSchema.safeParse({
      clientId: "abc",
      sessionId: "s1",
      message: "x".repeat(2001)
    });
    expect(result.success).toBe(false);
  });

  it("rejette un clientId vide", () => {
    const result = chatSchema.safeParse({ clientId: "", sessionId: "s1", message: "Bonjour" });
    expect(result.success).toBe(false);
  });

  it("accepte 2000 caractères exactement", () => {
    const result = chatSchema.safeParse({
      clientId: "abc",
      sessionId: "s1",
      message: "x".repeat(2000)
    });
    expect(result.success).toBe(true);
  });
});

// ─── checkoutSchema ───────────────────────────────────────────────────────────

const checkoutSchema = z.object({
  clientId: z.string().trim().min(1),
  planId: z.enum(["starter", "pro", "business", "agency"]),
  email: z.string().email().optional().default("")
});

describe("checkoutSchema", () => {
  it("accepte un payload valide", () => {
    const result = checkoutSchema.safeParse({
      clientId: "client-uuid",
      planId: "pro",
      email: "test@example.com"
    });
    expect(result.success).toBe(true);
  });

  it("rejette un planId inexistant", () => {
    const result = checkoutSchema.safeParse({ clientId: "x", planId: "ultra" });
    expect(result.success).toBe(false);
  });

  it("rejette un email malformé", () => {
    const result = checkoutSchema.safeParse({
      clientId: "x",
      planId: "starter",
      email: "pas-un-email"
    });
    expect(result.success).toBe(false);
  });

  it("rejette une chaîne email vide (le default \"\" n'est pas un email valide)", () => {
    const result = checkoutSchema.safeParse({ clientId: "x", planId: "agency", email: "" });
    expect(result.success).toBe(false);
  });
});

// ─── prospectSchema ───────────────────────────────────────────────────────────

describe("prospectSchema", () => {
  it("accepte un prospect minimal valide", () => {
    const result = prospectSchema.safeParse({ companyName: "Acme Corp" });
    expect(result.success).toBe(true);
    expect(result.data.email).toBe("");
  });

  it("rejette un nom d'entreprise trop court", () => {
    const result = prospectSchema.safeParse({ companyName: "A" });
    expect(result.success).toBe(false);
  });

  it("accepte un email vide ou valide", () => {
    expect(prospectSchema.safeParse({ companyName: "Test Co", email: "" }).success).toBe(true);
    expect(prospectSchema.safeParse({ companyName: "Test Co", email: "a@b.co" }).success).toBe(true);
  });

  it("rejette un email malformé", () => {
    const result = prospectSchema.safeParse({ companyName: "Test Co", email: "bad" });
    expect(result.success).toBe(false);
  });
});
