/**
 * Tests de l'estimateur de coûts IA
 * Vérifie les calculs de coût/marge avec des valeurs connues.
 */

import { describe, it, expect } from "vitest";

// ─── Logique extraite de server/index.js (pure, sans dépendances) ─────────────

const modelCatalog = [
  { key: "gemini-2.5-flash-lite",  provider: "Google Gemini", apiProvider: "gemini",    inputPerMillion: 0.1,  outputPerMillion: 0.4,  quality: 74, speed: 96 },
  { key: "openai-gpt-4.1-nano",    provider: "OpenAI",        apiProvider: "openai",    inputPerMillion: 0.1,  outputPerMillion: 0.4,  quality: 76, speed: 94 },
  { key: "openai-gpt-4.1-mini",    provider: "OpenAI",        apiProvider: "openai",    inputPerMillion: 0.4,  outputPerMillion: 1.6,  quality: 86, speed: 88 },
  { key: "gemini-2.5-flash",       provider: "Google Gemini", apiProvider: "gemini",    inputPerMillion: 0.3,  outputPerMillion: 2.5,  quality: 84, speed: 90 },
  { key: "anthropic-claude-haiku", provider: "Anthropic",     apiProvider: "anthropic", inputPerMillion: 0.8,  outputPerMillion: 4,    quality: 87, speed: 86 },
  { key: "anthropic-claude-sonnet",provider: "Anthropic",     apiProvider: "anthropic", inputPerMillion: 2,    outputPerMillion: 10,   quality: 94, speed: 78 }
];

const defaultAgentProfiles = {
  faq_economique:    { recommendedModel: "gemini-2.5-flash-lite", avgInputTokens: 700,  avgOutputTokens: 180, qualityNeed: 68 },
  conseiller_premium:{ recommendedModel: "openai-gpt-4.1-mini",  avgInputTokens: 950,  avgOutputTokens: 260, qualityNeed: 86 },
  gros_volume:       { recommendedModel: "openai-gpt-4.1-nano",  avgInputTokens: 620,  avgOutputTokens: 160, qualityNeed: 70 }
};

function getModel(key) {
  return modelCatalog.find((m) => m.key === key) || modelCatalog[0];
}

function calculateUsageCost(model, inputTokens, outputTokens) {
  return (inputTokens / 1_000_000) * model.inputPerMillion
       + (outputTokens / 1_000_000) * model.outputPerMillion;
}

function estimateCost(payload) {
  const profile = defaultAgentProfiles[payload.agentType] || defaultAgentProfiles.conseiller_premium;
  const selectedKey = payload.aiModel || profile.recommendedModel;
  const selectedModel = getModel(selectedKey);
  const monthlyPrice = payload.monthlyPriceUsd ?? (payload.plan === "Croissance" ? 299 : 99);
  const monthlyMessages = payload.monthlyConversations * payload.messagesPerConversation;
  const inputTokens = monthlyMessages * profile.avgInputTokens;
  const outputTokens = monthlyMessages * profile.avgOutputTokens;

  const allOptions = modelCatalog.map((model) => {
    const apiCostUsd = calculateUsageCost(model, inputTokens, outputTokens);
    const grossProfitUsd = monthlyPrice - apiCostUsd;
    const marginPercent = monthlyPrice > 0 ? (grossProfitUsd / monthlyPrice) * 100 : 0;
    const score =
      Math.min(model.quality, profile.qualityNeed + 12) * 0.42 +
      model.speed * 0.18 +
      Math.max(0, 100 - apiCostUsd) * 0.4;
    return { ...model, apiCostUsd, grossProfitUsd, marginPercent, score };
  }).sort((a, b) => b.score - a.score);

  const recommended = allOptions.find((i) => i.key === profile.recommendedModel) || allOptions[0];
  const selected = allOptions.find((i) => i.key === selectedModel.key) || recommended;

  return {
    profile, selected, recommended, options: allOptions,
    assumptions: {
      monthlyConversations: payload.monthlyConversations,
      messagesPerConversation: payload.messagesPerConversation,
      monthlyMessages,
      avgInputTokens: profile.avgInputTokens,
      avgOutputTokens: profile.avgOutputTokens,
      monthlyPriceUsd: monthlyPrice
    }
  };
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("calculateUsageCost", () => {
  it("calcule le coût correct pour Gemini Flash-Lite (0.1 + 0.4 /M)", () => {
    const model = getModel("gemini-2.5-flash-lite");
    // 1 000 000 tokens input + 1 000 000 tokens output → 0.1 + 0.4 = 0.5 USD
    expect(calculateUsageCost(model, 1_000_000, 1_000_000)).toBeCloseTo(0.5, 6);
  });

  it("calcule le coût correct pour Claude Sonnet (2 + 10 /M)", () => {
    const model = getModel("anthropic-claude-sonnet");
    // 500 000 input + 500 000 output → 1 + 5 = 6 USD
    expect(calculateUsageCost(model, 500_000, 500_000)).toBeCloseTo(6.0, 6);
  });

  it("retourne 0 pour 0 tokens", () => {
    const model = getModel("openai-gpt-4.1-mini");
    expect(calculateUsageCost(model, 0, 0)).toBe(0);
  });
});

describe("estimateCost — cas connus", () => {
  /**
   * Cas 1 : FAQ économique, 1000 conv × 8 messages, Gemini Flash-Lite
   * monthlyMessages = 8000
   * inputTokens = 8000 × 700 = 5 600 000
   * outputTokens = 8000 × 180 = 1 440 000
   * coût = (5.6 × 0.1) + (1.44 × 0.4) = 0.56 + 0.576 = 1.136 USD
   */
  it("Cas 1 : FAQ économique 1000 conv/8 msg — coût ≈ 1.136 USD avec Gemini Flash-Lite", () => {
    const result = estimateCost({
      agentType: "faq_economique",
      aiModel: "gemini-2.5-flash-lite",
      monthlyConversations: 1000,
      messagesPerConversation: 8,
      monthlyPriceUsd: 99
    });
    expect(result.selected.apiCostUsd).toBeCloseTo(1.136, 3);
  });

  /**
   * Cas 2 : Conseiller premium, 5000 conv × 10 messages, GPT-4.1-mini
   * monthlyMessages = 50 000
   * inputTokens = 50 000 × 950 = 47 500 000
   * outputTokens = 50 000 × 260 = 13 000 000
   * coût = (47.5 × 0.4) + (13 × 1.6) = 19 + 20.8 = 39.8 USD
   */
  it("Cas 2 : Conseiller premium 5000 conv/10 msg — coût ≈ 39.8 USD avec GPT-4.1-mini", () => {
    const result = estimateCost({
      agentType: "conseiller_premium",
      aiModel: "openai-gpt-4.1-mini",
      monthlyConversations: 5000,
      messagesPerConversation: 10,
      monthlyPriceUsd: 249
    });
    expect(result.selected.apiCostUsd).toBeCloseTo(39.8, 2);
  });

  /**
   * Cas 3 : Marge calculée correctement
   * Prix vendu = 249, coût = 39.8 → marge ≈ (249 - 39.8) / 249 × 100 ≈ 84.02%
   */
  it("Cas 3 : marge correcte quand prix = 249 et coût ≈ 39.8", () => {
    const result = estimateCost({
      agentType: "conseiller_premium",
      aiModel: "openai-gpt-4.1-mini",
      monthlyConversations: 5000,
      messagesPerConversation: 10,
      monthlyPriceUsd: 249
    });
    const expectedMargin = ((249 - result.selected.apiCostUsd) / 249) * 100;
    expect(result.selected.marginPercent).toBeCloseTo(expectedMargin, 2);
  });

  /**
   * Cas 4 : Claude Sonnet — coût élevé, marge basse
   * 1000 conv × 8 msg, profil faq_economique (avgInput 700, avgOutput 180)
   * monthlyMessages = 8000
   * inputTokens = 8000 × 700 = 5 600 000 → 5.6M × 2 = 11.2 USD
   * outputTokens = 8000 × 180 = 1 440 000 → 1.44M × 10 = 14.4 USD
   * total = 25.6 USD
   */
  it("Cas 4 : Claude Sonnet coûte ≈ 25.6 USD pour 1000 conv/8 msg FAQ", () => {
    const result = estimateCost({
      agentType: "faq_economique",
      aiModel: "anthropic-claude-sonnet",
      monthlyConversations: 1000,
      messagesPerConversation: 8,
      monthlyPriceUsd: 99
    });
    expect(result.selected.apiCostUsd).toBeCloseTo(25.6, 2);
  });

  it("le modèle recommandé pour faq_economique est gemini-2.5-flash-lite", () => {
    const result = estimateCost({
      agentType: "faq_economique",
      monthlyConversations: 1000,
      messagesPerConversation: 8,
      monthlyPriceUsd: 99
    });
    expect(result.recommended.key).toBe("gemini-2.5-flash-lite");
  });

  it("le modèle recommandé pour conseiller_premium est openai-gpt-4.1-mini", () => {
    const result = estimateCost({
      agentType: "conseiller_premium",
      monthlyConversations: 1000,
      messagesPerConversation: 8,
      monthlyPriceUsd: 249
    });
    expect(result.recommended.key).toBe("openai-gpt-4.1-mini");
  });

  it("retourne toujours 6 options dans options[]", () => {
    const result = estimateCost({
      agentType: "gros_volume",
      monthlyConversations: 500,
      messagesPerConversation: 5,
      monthlyPriceUsd: 99
    });
    expect(result.options).toHaveLength(6);
  });

  it("grossProfitUsd = monthlyPriceUsd - apiCostUsd", () => {
    const result = estimateCost({
      agentType: "conseiller_premium",
      aiModel: "openai-gpt-4.1-mini",
      monthlyConversations: 2000,
      messagesPerConversation: 6,
      monthlyPriceUsd: 99
    });
    expect(result.selected.grossProfitUsd).toBeCloseTo(
      99 - result.selected.apiCostUsd, 6
    );
  });
});
