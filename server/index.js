import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import Anthropic from "@anthropic-ai/sdk";
import { createClient } from "@supabase/supabase-js";
import Stripe from "stripe";
import {
  chatIpLimiter,
  chatAgentLimiter,
  publicLimiter,
  globalApiLimiter
} from "./ratelimit.js";
import {
  loginLimiter,
  signAdminToken,
  apiAuthMiddleware
} from "./auth.js";
import { encrypt, encryptSourceConfig, decryptSourceConfig } from "./crypto.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const isProduction = process.env.NODE_ENV === "production";
const isDesktop = process.env.ELECTRON_DESKTOP === "true";
const port = Number(process.env.PORT || 3000);

const requiredProductionEnv = ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "ANTHROPIC_API_KEY"];
const hasAnyModelKey = Boolean(
  process.env.ANTHROPIC_API_KEY || process.env.OPENAI_API_KEY || process.env.GEMINI_API_KEY
);
const missingEnv = requiredProductionEnv
  .filter((key) => key !== "ANTHROPIC_API_KEY")
  .filter((key) => !process.env[key]);
if (!hasAnyModelKey) missingEnv.push("ANTHROPIC_API_KEY ou OPENAI_API_KEY ou GEMINI_API_KEY");

if (isProduction && !isDesktop && missingEnv.length > 0) {
  console.error(`Configuration production incomplete: ${missingEnv.join(", ")}`);
  process.exit(1);
}

export const app = express();
app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false }));
app.use(cors({ origin: true }));
app.post("/api/billing/webhook", express.raw({ type: "application/json" }), handleStripeWebhook);
app.use(express.json({ limit: "1mb" }));

const supabase =
  process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY
    ? createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
        auth: { persistSession: false }
      })
    : null;

const anthropic = process.env.ANTHROPIC_API_KEY
  ? new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })
  : null;
const stripe = process.env.STRIPE_SECRET_KEY
  ? new Stripe(process.env.STRIPE_SECRET_KEY, { apiVersion: "2025-06-30.basil" })
  : null;

const memory = {
  clients: [],
  conversations: [],
  messages: [],
  knowledge: [],
  knowledgeSources: [],
  channels: [],
  products: [],
  agentProfiles: [],
  subscriptions: [],
  payments: [],
  prospects: [],
  leads: [],
  usage: []
};

const commercialPlans = [
  {
    id: "starter",
    name: "Starter",
    priceUsd: 99,
    setupFeeUsd: 149,
    includedConversations: 1000,
    maxAgents: 1,
    channels: ["web_widget"],
    features: ["Widget web", "Source manuelle/CSV", "Dashboard simple"]
  },
  {
    id: "pro",
    name: "Pro",
    priceUsd: 249,
    setupFeeUsd: 299,
    includedConversations: 5000,
    maxAgents: 3,
    channels: ["web_widget", "whatsapp"],
    features: ["WhatsApp + Widget", "Sources multi-catalogues", "Suivi couts IA", "Support prioritaire"]
  },
  {
    id: "business",
    name: "Business",
    priceUsd: 499,
    setupFeeUsd: 599,
    includedConversations: 15000,
    maxAgents: 10,
    channels: ["web_widget", "whatsapp"],
    features: ["Multi-agents", "SLA", "Onboarding accompagne", "Optimisation marge"]
  },
  {
    id: "agency",
    name: "Agency",
    priceUsd: 999,
    setupFeeUsd: 1200,
    includedConversations: 50000,
    maxAgents: 50,
    channels: ["web_widget", "whatsapp"],
    features: ["Marque blanche", "Multi-clients", "Reporting avance", "Accompagnement croissance"]
  }
];

const localDataFile = process.env.AGENCIA_DATA_FILE || "";

function loadLocalData() {
  if (!localDataFile || supabase || !fs.existsSync(localDataFile)) return;

  try {
    const data = JSON.parse(fs.readFileSync(localDataFile, "utf8"));
    for (const key of Object.keys(memory)) {
      if (Array.isArray(data[key])) memory[key] = data[key];
    }
  } catch (error) {
    console.warn(`Impossible de charger les donnees locales: ${error.message}`);
  }
}

function saveLocalData() {
  if (!localDataFile || supabase) return;

  try {
    fs.mkdirSync(path.dirname(localDataFile), { recursive: true });
    fs.writeFileSync(localDataFile, JSON.stringify(memory, null, 2), "utf8");
  } catch (error) {
    console.warn(`Impossible de sauvegarder les donnees locales: ${error.message}`);
  }
}

loadLocalData();

const modelCatalog = [
  {
    key: "gemini-2.5-flash-lite",
    provider: "Google Gemini",
    apiProvider: "gemini",
    apiModel: "gemini-2.5-flash-lite",
    label: "Gemini 2.5 Flash-Lite",
    inputPerMillion: 0.1,
    outputPerMillion: 0.4,
    bestFor: "Support simple, gros volume, marge maximale",
    quality: 74,
    speed: 96
  },
  {
    key: "openai-gpt-4.1-nano",
    provider: "OpenAI",
    apiProvider: "openai",
    apiModel: "gpt-4.1-nano",
    label: "GPT-4.1 nano",
    inputPerMillion: 0.1,
    outputPerMillion: 0.4,
    bestFor: "FAQ, qualification lead, reponses courtes",
    quality: 76,
    speed: 94
  },
  {
    key: "openai-gpt-4.1-mini",
    provider: "OpenAI",
    apiProvider: "openai",
    apiModel: "gpt-4.1-mini",
    label: "GPT-4.1 mini",
    inputPerMillion: 0.4,
    outputPerMillion: 1.6,
    bestFor: "Agent e-commerce generaliste, bon equilibre",
    quality: 86,
    speed: 88
  },
  {
    key: "gemini-2.5-flash",
    provider: "Google Gemini",
    apiProvider: "gemini",
    apiModel: "gemini-2.5-flash",
    label: "Gemini 2.5 Flash",
    inputPerMillion: 0.3,
    outputPerMillion: 2.5,
    bestFor: "Support rapide avec plus de raisonnement",
    quality: 84,
    speed: 90
  },
  {
    key: "anthropic-claude-haiku",
    provider: "Anthropic",
    apiProvider: "anthropic",
    apiModel: "claude-3-5-haiku-latest",
    label: "Claude Haiku",
    inputPerMillion: 0.8,
    outputPerMillion: 4,
    bestFor: "Agent fiable, ton naturel, service client",
    quality: 87,
    speed: 86
  },
  {
    key: "anthropic-claude-sonnet",
    provider: "Anthropic",
    apiProvider: "anthropic",
    apiModel: process.env.ANTHROPIC_MODEL || "claude-3-5-sonnet-latest",
    label: "Claude Sonnet",
    inputPerMillion: 2,
    outputPerMillion: 10,
    bestFor: "Agent premium, raisonnement, cas complexes",
    quality: 94,
    speed: 78
  }
];

const defaultAgentProfiles = {
  faq_economique: {
    label: "FAQ economique",
    recommendedModel: "gemini-2.5-flash-lite",
    avgInputTokens: 700,
    avgOutputTokens: 180,
    qualityNeed: 68,
    systemPrompt:
      "Tu es un agent SAV concis. Reponds court, clairement, uniquement avec les informations disponibles. Si tu ne sais pas, demande une precision ou propose un contact humain.",
    config: { maxResponseTokens: 220, style: "court", qualification: false }
  },
  conseiller_premium: {
    label: "Conseiller premium",
    recommendedModel: "openai-gpt-4.1-mini",
    avgInputTokens: 950,
    avgOutputTokens: 260,
    qualityNeed: 86,
    systemPrompt:
      "Tu es un conseiller client premium. Pose des questions de qualification utiles, recommande le produit ou service le plus adapte, explique les compromis et reste honnete sur les limites de la base de connaissance.",
    config: { maxResponseTokens: 520, style: "conseil", qualification: true }
  },
  gros_volume: {
    label: "Gros volume",
    recommendedModel: "openai-gpt-4.1-nano",
    avgInputTokens: 620,
    avgOutputTokens: 160,
    qualityNeed: 70,
    systemPrompt:
      "Tu es un agent SAV rapide pour fort volume. Priorise la vitesse, detecte les questions frequentes, evite les longues reponses et propose une synthese actionnable.",
    config: { maxResponseTokens: 260, style: "rapide", dedupe: true }
  },
  premium: {
    label: "Conseiller premium legacy",
    recommendedModel: "anthropic-claude-sonnet",
    avgInputTokens: 1300,
    avgOutputTokens: 380,
    qualityNeed: 92,
    systemPrompt:
      "Tu es un conseiller client premium. Pose des questions de qualification et recommande l'option la plus adaptee.",
    config: { maxResponseTokens: 520, style: "conseil", qualification: true }
  },
  faq: null,
  sales: null,
  volume: null
};

defaultAgentProfiles.faq = defaultAgentProfiles.faq_economique;
defaultAgentProfiles.sales = defaultAgentProfiles.conseiller_premium;
defaultAgentProfiles.volume = defaultAgentProfiles.gros_volume;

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

const estimateSchema = z.object({
  agentType: z
    .enum(["faq_economique", "conseiller_premium", "gros_volume", "faq", "sales", "premium", "volume"])
    .default("conseiller_premium"),
  plan: z.enum(["Essentiel", "Croissance"]).default("Essentiel"),
  aiModel: z.string().trim().optional().default(""),
  monthlyConversations: z.coerce.number().int().min(1).max(1000000).default(1000),
  messagesPerConversation: z.coerce.number().int().min(1).max(100).default(8),
  monthlyPriceUsd: z.coerce.number().min(0).max(100000).optional()
});

const chatSchema = z.object({
  clientId: z.string().trim().min(1),
  sessionId: z.string().trim().min(1).default("preview"),
  message: z.string().trim().min(1).max(2000)
});

const checkoutSchema = z.object({
  clientId: z.string().trim().min(1),
  planId: z.enum(["starter", "pro", "business", "agency"]),
  email: z.string().email().optional().default("")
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

function normalizeClient(row) {
  return {
    id: row.id,
    name: row.name,
    shopifyUrl: row.shopify_url,
    sector: row.sector || "",
    plan: row.plan,
    agentName: row.agent_name,
    agentTone: row.agent_tone,
    language: row.language,
    domain: row.domain || "",
    isActive: row.is_active,
    mrrUsd: Number(row.mrr_usd || 0),
    agentType: row.agent_type || "conseiller_premium",
    aiProvider: row.ai_provider || "",
    aiModel: row.ai_model || "",
    estimatedMonthlyCostUsd: Number(row.estimated_monthly_cost_usd || 0),
    estimatedConversationsMonth: Number(row.estimated_conversations_month || 0),
    estimatedMessagesConversation: Number(row.estimated_messages_conversation || 0),
    billingPlan: row.billing_plan || "starter",
    subscriptionStatus: row.subscription_status || "trialing",
    trialEndsAt: row.trial_ends_at || null,
    stripeCustomerId: row.stripe_customer_id || "",
    stripeSubscriptionId: row.stripe_subscription_id || "",
    createdAt: row.created_at
  };
}

function getModel(key) {
  return modelCatalog.find((model) => model.key === key) || modelCatalog[0];
}

function calculateUsageCost(model, inputTokens, outputTokens) {
  return (
    (inputTokens / 1_000_000) * model.inputPerMillion +
    (outputTokens / 1_000_000) * model.outputPerMillion
  );
}

function estimateCost(payload) {
  const profile = defaultAgentProfiles[payload.agentType] || defaultAgentProfiles.conseiller_premium;
  const selectedKey = payload.aiModel || profile.recommendedModel;
  const selectedModel = getModel(selectedKey);
  const monthlyPrice = payload.monthlyPriceUsd ?? (payload.plan === "Croissance" ? 299 : 99);
  const monthlyMessages = payload.monthlyConversations * payload.messagesPerConversation;
  const inputTokens = monthlyMessages * profile.avgInputTokens;
  const outputTokens = monthlyMessages * profile.avgOutputTokens;

  const allOptions = modelCatalog
    .map((model) => {
      const apiCostUsd = calculateUsageCost(model, inputTokens, outputTokens);
      const grossProfitUsd = monthlyPrice - apiCostUsd;
      const marginPercent = monthlyPrice > 0 ? (grossProfitUsd / monthlyPrice) * 100 : 0;
      const score =
        Math.min(model.quality, profile.qualityNeed + 12) * 0.42 +
        model.speed * 0.18 +
        Math.max(0, 100 - apiCostUsd) * 0.4;

      return {
        ...model,
        apiCostUsd,
        grossProfitUsd,
        marginPercent,
        score
      };
    })
    .sort((a, b) => b.score - a.score);

  const recommended = allOptions.find((item) => item.key === profile.recommendedModel) || allOptions[0];
  const selected = allOptions.find((item) => item.key === selectedModel.key) || recommended;

  return {
    profile,
    selected,
    recommended,
    options: allOptions,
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

// requireAdmin remplacé par apiAuthMiddleware dans server/auth.js

async function listClients() {
  if (!supabase) {
    return memory.clients.map(normalizeClient);
  }

  const { data, error } = await supabase
    .from("clients")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) throw error;
  return data.map(normalizeClient);
}

async function getClient(id) {
  if (!supabase) {
    const row = memory.clients.find((client) => client.id === id);
    return row ? normalizeClient(row) : null;
  }

  const { data, error } = await supabase.from("clients").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  return data ? normalizeClient(data) : null;
}

async function createAgent(payload) {
  const agentType = normalizeAgentType(payload.agentType);
  const estimate = estimateCost({ ...payload, agentType });
  const monthlyPrice = estimate.assumptions.monthlyPriceUsd;
  const row = {
    name: payload.name,
    shopify_url: payload.shopifyUrl || null,
    shopify_token: payload.shopifyToken || null,
    sector: payload.sector || null,
    plan: payload.plan,
    agent_name: payload.agentName,
    agent_tone: payload.agentTone,
    language: payload.language,
    domain: payload.domain || null,
    is_active: true,
    mrr_usd: monthlyPrice,
    agent_type: agentType,
    ai_provider: estimate.selected.apiProvider,
    ai_model: estimate.selected.key,
    estimated_monthly_cost_usd: estimate.selected.apiCostUsd,
    estimated_conversations_month: payload.monthlyConversations,
    estimated_messages_conversation: payload.messagesPerConversation,
    billing_plan: payload.billingPlan,
    subscription_status: "trialing",
    trial_ends_at: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString()
  };

  const requestedSources = [...payload.knowledgeSources];
  if (payload.shopifyUrl || payload.shopifyToken) {
    requestedSources.push({
      type: "shopify",
      name: "Shopify",
      config: { shopifyUrl: payload.shopifyUrl, shopifyToken: payload.shopifyToken },
      items: []
    });
  }

  if (!supabase) {
    const client = {
      ...row,
      id: crypto.randomUUID(),
      created_at: new Date().toISOString()
    };
    memory.clients.unshift(client);
    for (const item of payload.faq) {
      memory.knowledge.push({
        id: crypto.randomUUID(),
        client_id: client.id,
        question: item.question,
        answer: item.answer
      });
    }
    for (const source of requestedSources) {
      await createKnowledgeSource(client.id, source);
    }
    for (const channel of payload.channels) {
      await createChannel(client.id, channel, channel === "web_widget" ? payload.widgetConfig : {});
    }
    await createTrialSubscription(client.id, payload.billingPlan);
    saveLocalData();
    return normalizeClient(client);
  }

  const { data, error } = await supabase.from("clients").insert(row).select("*").single();
  if (error) throw error;

  if (payload.faq.length > 0) {
    const faqRows = payload.faq.map((item) => ({
      client_id: data.id,
      category: "faq",
      question: item.question,
      answer: item.answer
    }));
    const { error: faqError } = await supabase.from("knowledge_base").insert(faqRows);
    if (faqError) throw faqError;
  }

  for (const source of requestedSources) {
    await createKnowledgeSource(data.id, source);
  }

  for (const channel of payload.channels) {
    await createChannel(data.id, channel, channel === "web_widget" ? payload.widgetConfig : {});
  }

  await createTrialSubscription(data.id, payload.billingPlan);

  return normalizeClient(data);
}

async function dashboard() {
  const clients = await listClients();
  const allSources = (await Promise.all(clients.map((client) => listSources(client.id)))).flat();
  const allChannels = (await Promise.all(clients.map((client) => listChannels(client.id)))).flat();
  const estimatedMonthlyApiCostUsd = clients.reduce(
    (sum, client) => sum + client.estimatedMonthlyCostUsd,
    0
  );
  const legacyMrrUsd = clients.reduce((sum, client) => sum + client.mrrUsd, 0);
  const commercialMrrUsd = clients.reduce((sum, client) => sum + planFinancials(client).revenueUsd, 0);
  const setupFeesPotentialUsd = clients.reduce((sum, client) => sum + planFinancials(client).setupFeeUsd, 0);
  const payments = await listPayments();
  const collectedRevenueUsd = payments
    .filter((payment) => payment.status === "paid")
    .reduce((sum, payment) => sum + Number(payment.amount_usd || payment.amountUsd || 0), 0);
  const business = {
    commercialMrrUsd,
    legacyMrrUsd,
    arrUsd: commercialMrrUsd * 12,
    setupFeesPotentialUsd,
    collectedRevenueUsd,
    estimatedMonthlyApiCostUsd,
    estimatedGrossProfitUsd: commercialMrrUsd - estimatedMonthlyApiCostUsd,
    estimatedMarginPercent:
      commercialMrrUsd > 0 ? ((commercialMrrUsd - estimatedMonthlyApiCostUsd) / commercialMrrUsd) * 100 : 0,
    trialingAgents: clients.filter((client) => client.subscriptionStatus === "trialing").length,
    activeSubscriptions: clients.filter((client) => client.subscriptionStatus === "active").length,
    checkoutPending: clients.filter((client) => client.subscriptionStatus === "checkout_pending").length
  };

  if (!supabase) {
    return {
      clients: clients.length,
      activeAgents: clients.filter((client) => client.isActive).length,
      conversations: memory.conversations.length,
      leads: memory.leads.length,
      mrrUsd: commercialMrrUsd,
      legacyMrrUsd,
      apiCostUsd: memory.usage.reduce((sum, item) => sum + item.costUsd, 0),
      estimatedMonthlyApiCostUsd,
      projectedGrossProfitUsd: commercialMrrUsd - estimatedMonthlyApiCostUsd,
      projectedMarginPercent: business.estimatedMarginPercent,
      business,
      providerBreakdown: providerBreakdown(clients),
      sourceBreakdown: countByType(allSources),
      channelBreakdown: countByType(allChannels)
    };
  }

  const [conversations, leads, usage] = await Promise.all([
    supabase.from("conversations").select("id", { count: "exact", head: true }),
    supabase.from("leads").select("id", { count: "exact", head: true }),
    supabase.from("api_usage").select("cost_usd")
  ]);

  if (conversations.error) throw conversations.error;
  if (leads.error) throw leads.error;
  if (usage.error) throw usage.error;

  return {
    clients: clients.length,
    activeAgents: clients.filter((client) => client.isActive).length,
    conversations: conversations.count || 0,
    leads: leads.count || 0,
    mrrUsd: commercialMrrUsd,
    legacyMrrUsd,
    apiCostUsd: usage.data.reduce((sum, item) => sum + Number(item.cost_usd || 0), 0),
    estimatedMonthlyApiCostUsd,
    projectedGrossProfitUsd: commercialMrrUsd - estimatedMonthlyApiCostUsd,
    projectedMarginPercent: business.estimatedMarginPercent,
    business,
    providerBreakdown: providerBreakdown(clients),
    sourceBreakdown: countByType(allSources),
    channelBreakdown: countByType(allChannels)
  };
}

function countByType(items) {
  return Object.values(
    items.reduce((acc, item) => {
      const key = item.type || "unknown";
      acc[key] ||= { type: key, active: 0, total: 0 };
      acc[key].total += 1;
      if (item.status === "active") acc[key].active += 1;
      return acc;
    }, {})
  );
}

function isMissingRelationError(error) {
  return error?.code === "42P01" || /relation .* does not exist/i.test(error?.message || "");
}

function providerBreakdown(clients) {
  return Object.values(
    clients.reduce((acc, client) => {
      const key = client.aiProvider || "non-configure";
      acc[key] ||= { provider: key, agents: 0, estimatedMonthlyCostUsd: 0, mrrUsd: 0 };
      acc[key].agents += 1;
      acc[key].estimatedMonthlyCostUsd += client.estimatedMonthlyCostUsd;
      acc[key].mrrUsd += client.mrrUsd;
      return acc;
    }, {})
  );
}

function normalizeAgentType(agentType) {
  const aliases = {
    faq: "faq_economique",
    sales: "conseiller_premium",
    premium: "conseiller_premium",
    volume: "gros_volume"
  };
  return aliases[agentType] || agentType || "conseiller_premium";
}

function normalizeProduct(item, fallbackCategory = "general") {
  return {
    nom: String(item.nom || item.name || "").trim(),
    description: String(item.description || "").trim(),
    prix: item.prix ?? item.price ?? "",
    disponibilite: String(item.disponibilite || item.availability || "unknown").trim(),
    categorie: String(item.categorie || item.category || fallbackCategory).trim()
  };
}

function parseCsvProducts(csvText = "") {
  const lines = String(csvText)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length === 0) return [];

  const headers = lines[0].split(",").map((header) => header.trim().toLowerCase());
  return lines.slice(1).map((line) => {
    const cells = line.split(",").map((cell) => cell.trim());
    const row = Object.fromEntries(headers.map((header, index) => [header, cells[index] || ""]));
    return normalizeProduct({
      nom: row.nom || row.name || row.produit || row.product,
      description: row.description,
      prix: row.prix || row.price,
      disponibilite: row.disponibilite || row.availability || row.stock,
      categorie: row.categorie || row.category
    });
  }).filter((item) => item.nom);
}

async function fetchShopifyProducts(source) {
  // Déchiffrer les tokens sensibles avant utilisation
  const safeConfig = decryptSourceConfig(source.config || {});
  const shopifyUrl = safeConfig?.shopifyUrl || safeConfig?.shopify_url;
  const token = safeConfig?.shopifyToken || safeConfig?.shopify_token;

  if (!shopifyUrl || !token) return [];

  const baseUrl = String(shopifyUrl).replace(/\/$/, "");
  const response = await fetch(`${baseUrl}/admin/api/2024-10/products.json?limit=50`, {
    headers: { "X-Shopify-Access-Token": token }
  });

  if (!response.ok) {
    throw new Error(`ShopifySource error ${response.status}`);
  }

  const json = await response.json();
  return (json.products || []).map((product) =>
    normalizeProduct({
      nom: product.title,
      description: product.body_html?.replace(/<[^>]+>/g, " ") || "",
      prix: product.variants?.[0]?.price || "",
      disponibilite: product.variants?.some((variant) => Number(variant.inventory_quantity || 0) > 0)
        ? "available"
        : "unknown",
      categorie: product.product_type || "shopify"
    })
  );
}

async function resolveKnowledgeSourceProducts(source) {
  if (source.type === "manual") {
    return (source.items || source.config?.items || []).map((item) => normalizeProduct(item));
  }

  if (source.type === "csv") {
    if (source.items?.length) return source.items.map((item) => normalizeProduct(item));
    return parseCsvProducts(source.config?.csvText || source.config?.csv_text || "");
  }

  if (source.type === "google_sheet") {
    return (source.items || source.config?.items || []).map((item) => normalizeProduct(item, "google_sheet"));
  }

  if (source.type === "shopify") {
    return fetchShopifyProducts(source);
  }

  return [];
}

async function createKnowledgeSource(clientId, source) {
  const sourceName = source.name || `${source.type} source`;
  const products = await resolveKnowledgeSourceProducts(source);
  // Chiffrer les tokens sensibles avant persistance (Shopify token, etc.)
  const config = encryptSourceConfig({
    ...source.config,
    items: source.type === "manual" || source.type === "google_sheet" ? products : source.config?.items,
    csvText: source.type === "csv" ? source.config?.csvText : undefined
  });

  if (!supabase) {
    const row = {
      id: crypto.randomUUID(),
      client_id: clientId,
      type: source.type,
      name: sourceName,
      status: "active",
      config,
      created_at: new Date().toISOString(),
      last_synced_at: new Date().toISOString()
    };
    memory.knowledgeSources.push(row);
    for (const product of products) {
      memory.products.push({
        id: crypto.randomUUID(),
        client_id: clientId,
        source_id: row.id,
        shopify_id: `${source.type}-${crypto.randomUUID()}`,
        name: product.nom,
        description: product.description,
        price: Number(product.prix || 0) || 0,
        availability: product.disponibilite,
        category: product.categorie,
        created_at: new Date().toISOString()
      });
    }
    return row;
  }

  const { data, error } = await supabase
    .from("knowledge_sources")
    .insert({
      client_id: clientId,
      type: source.type,
      name: sourceName,
      status: "active",
      config,
      last_synced_at: new Date().toISOString()
    })
    .select("*")
    .single();

  if (error) throw error;

  if (products.length > 0) {
    const productRows = products.map((product) => ({
      client_id: clientId,
      source_id: data.id,
      shopify_id: `${source.type}-${crypto.randomUUID()}`,
      name: product.nom,
      description: product.description,
      price: Number(product.prix || 0) || 0,
      availability: product.disponibilite,
      category: product.categorie
    }));
    const { error: productError } = await supabase.from("products").insert(productRows);
    if (productError) throw productError;
  }

  return data;
}

async function createChannel(clientId, type, config = {}) {
  if (!supabase) {
    const row = {
      id: crypto.randomUUID(),
      client_id: clientId,
      type,
      status: "active",
      config,
      created_at: new Date().toISOString()
    };
    memory.channels.push(row);
    return row;
  }

  const { data, error } = await supabase
    .from("channels")
    .upsert({ client_id: clientId, type, status: "active", config }, { onConflict: "client_id,type" })
    .select("*")
    .single();

  if (error) {
    if (isMissingRelationError(error)) return [];
    throw error;
  }
  return data;
}

async function listSources(clientId) {
  if (!supabase) {
    return memory.knowledgeSources.filter((source) => source.client_id === clientId);
  }

  const { data, error } = await supabase
    .from("knowledge_sources")
    .select("*")
    .eq("client_id", clientId)
    .order("created_at", { ascending: false });

  if (error) {
    if (isMissingRelationError(error)) return [];
    throw error;
  }
  return data;
}

async function listChannels(clientId) {
  if (!supabase) {
    return memory.channels.filter((channel) => channel.client_id === clientId);
  }

  const { data, error } = await supabase
    .from("channels")
    .select("*")
    .eq("client_id", clientId)
    .order("created_at", { ascending: false });

  if (error) {
    if (isMissingRelationError(error)) return [];
    throw error;
  }
  return data;
}

function getCommercialPlan(planId) {
  return commercialPlans.find((plan) => plan.id === planId) || commercialPlans[0];
}

function planFinancials(client) {
  const plan = getCommercialPlan(client.billingPlan);
  const estimatedCost = client.estimatedMonthlyCostUsd || 0;
  const grossProfitUsd = plan.priceUsd - estimatedCost;
  return {
    plan,
    revenueUsd: plan.priceUsd,
    setupFeeUsd: plan.setupFeeUsd,
    estimatedCostUsd: estimatedCost,
    grossProfitUsd,
    marginPercent: plan.priceUsd > 0 ? (grossProfitUsd / plan.priceUsd) * 100 : 0
  };
}

async function updateClientBilling(clientId, patch) {
  if (!supabase) {
    const client = memory.clients.find((item) => item.id === clientId);
    if (client) {
      Object.assign(client, patch);
      saveLocalData();
    }
    return;
  }

  const { error } = await supabase.from("clients").update(patch).eq("id", clientId);
  if (error) throw error;
}

async function createTrialSubscription(clientId, planId) {
  const plan = getCommercialPlan(planId);
  const row = {
    id: crypto.randomUUID(),
    client_id: clientId,
    plan_id: plan.id,
    status: "trialing",
    current_period_start: new Date().toISOString(),
    current_period_end: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString(),
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };

  if (!supabase) {
    memory.subscriptions.push(row);
    saveLocalData();
    return row;
  }

  const { data, error } = await supabase
    .from("subscriptions")
    .insert({
      client_id: clientId,
      plan_id: plan.id,
      status: "trialing",
      current_period_start: row.current_period_start,
      current_period_end: row.current_period_end
    })
    .select("*")
    .single();

  if (error) {
    if (isMissingRelationError(error)) return row;
    throw error;
  }
  return data;
}

async function listSubscriptions() {
  if (!supabase) return memory.subscriptions;
  const { data, error } = await supabase.from("subscriptions").select("*");
  if (error) {
    if (isMissingRelationError(error)) return [];
    throw error;
  }
  return data;
}

async function listPayments() {
  if (!supabase) return memory.payments;
  const { data, error } = await supabase.from("payments").select("*");
  if (error) {
    if (isMissingRelationError(error)) return [];
    throw error;
  }
  return data;
}

async function recordPayment({ clientId, amountUsd, status, providerPaymentId, subscriptionId = null }) {
  const row = {
    id: crypto.randomUUID(),
    client_id: clientId,
    subscription_id: subscriptionId,
    amount_usd: amountUsd,
    status,
    provider: "stripe",
    provider_payment_id: providerPaymentId || "",
    paid_at: status === "paid" ? new Date().toISOString() : null,
    created_at: new Date().toISOString()
  };

  if (!supabase) {
    memory.payments.push(row);
    saveLocalData();
    return row;
  }

  const { data, error } = await supabase.from("payments").insert(row).select("*").single();
  if (error) {
    if (isMissingRelationError(error)) return row;
    throw error;
  }
  return data;
}

async function createProspect(payload) {
  const row = {
    id: crypto.randomUUID(),
    company_name: payload.companyName,
    contact_name: payload.contactName,
    email: payload.email,
    phone: payload.phone,
    sector: payload.sector,
    expected_volume: payload.expectedVolume,
    message: payload.message,
    status: "new",
    created_at: new Date().toISOString()
  };

  if (!supabase) {
    memory.prospects.unshift(row);
    saveLocalData();
    return row;
  }

  const { data, error } = await supabase.from("prospects").insert(row).select("*").single();
  if (error) {
    if (isMissingRelationError(error)) return row;
    throw error;
  }
  return data;
}

async function createCheckoutSession({ clientId, planId, email }) {
  const client = await getClient(clientId);
  if (!client) throw new Error("Client introuvable.");
  const plan = getCommercialPlan(planId);
  const baseUrl = process.env.DOMAIN || process.env.APP_URL || `http://localhost:${port}`;

  if (!stripe) {
    await updateClientBilling(clientId, {
      billing_plan: plan.id,
      subscription_status: "checkout_pending"
    });
    return {
      url: `${baseUrl}/?checkout=simulated&client=${clientId}&plan=${plan.id}`,
      simulated: true,
      message: "STRIPE_SECRET_KEY manquante: checkout simule pour tester le flow."
    };
  }

  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    customer_email: email || undefined,
    line_items: [
      {
        price_data: {
          currency: "usd",
          product_data: { name: `AgencIA ${plan.name}` },
          unit_amount: Math.round(plan.priceUsd * 100),
          recurring: { interval: "month" }
        },
        quantity: 1
      }
    ],
    subscription_data: {
      trial_period_days: 14,
      metadata: { clientId, planId: plan.id }
    },
    metadata: { clientId, planId: plan.id },
    success_url: `${baseUrl}/?checkout=success&client=${clientId}`,
    cancel_url: `${baseUrl}/?checkout=cancel&client=${clientId}`
  });

  await updateClientBilling(clientId, {
    billing_plan: plan.id,
    subscription_status: "checkout_pending"
  });

  return { url: session.url, sessionId: session.id, simulated: false };
}

async function handleCheckoutCompleted(session) {
  const clientId = session.metadata?.clientId;
  const planId = session.metadata?.planId || "starter";
  if (!clientId) return;

  await updateClientBilling(clientId, {
    billing_plan: planId,
    subscription_status: "active",
    stripe_customer_id: String(session.customer || ""),
    stripe_subscription_id: String(session.subscription || "")
  });

  await recordPayment({
    clientId,
    amountUsd: Number(session.amount_total || 0) / 100,
    status: session.payment_status === "paid" ? "paid" : "pending",
    providerPaymentId: session.payment_intent || session.id
  });
}

async function handleStripeWebhook(req, res) {
  if (!stripe || !process.env.STRIPE_WEBHOOK_SECRET) {
    res.status(200).json({ received: true, skipped: true });
    return;
  }

  let event;
  try {
    event = stripe.webhooks.constructEvent(
      req.body,
      req.headers["stripe-signature"],
      process.env.STRIPE_WEBHOOK_SECRET
    );
  } catch (error) {
    res.status(400).send(`Webhook Error: ${error.message}`);
    return;
  }

  if (event.type === "checkout.session.completed") {
    await handleCheckoutCompleted(event.data.object);
  }

  res.json({ received: true });
}

async function loadKnowledge(clientId) {
  if (!supabase) {
    const qa = memory.knowledge
      .filter((item) => item.client_id === clientId)
      .map((item) => ({ question: item.question, answer: item.answer }));
    const products = memory.products
      .filter((item) => item.client_id === clientId)
      .map((item) => ({
        question: `Produit/service: ${item.name}`,
        answer: [
          item.description,
          item.price ? `Prix: ${item.price}` : "",
          item.availability ? `Disponibilite: ${item.availability}` : "",
          item.category ? `Categorie: ${item.category}` : ""
        ]
          .filter(Boolean)
          .join(" | ")
      }));
    return [...qa, ...products];
  }

  const [{ data: qa, error: qaError }, { data: products, error: productsError }] = await Promise.all([
    supabase
    .from("knowledge_base")
    .select("question, answer")
    .eq("client_id", clientId)
      .limit(25),
    supabase
      .from("products")
      .select("name, description, price, availability, category")
      .eq("client_id", clientId)
      .limit(50)
  ]);

  if (qaError) throw qaError;
  if (productsError) throw productsError;

  return [
    ...qa,
    ...products.map((item) => ({
      question: `Produit/service: ${item.name}`,
      answer: [
        item.description,
        item.price ? `Prix: ${item.price}` : "",
        item.availability ? `Disponibilite: ${item.availability}` : "",
        item.category ? `Categorie: ${item.category}` : ""
      ]
        .filter(Boolean)
        .join(" | ")
    }))
  ];
}

async function getAgentProfile(agentType) {
  const normalized = normalizeAgentType(agentType);
  if (!supabase) return defaultAgentProfiles[normalized] || defaultAgentProfiles.conseiller_premium;

  const { data, error } = await supabase
    .from("agent_profiles")
    .select("*")
    .eq("id", normalized)
    .maybeSingle();

  if (error) throw error;
  if (!data) return defaultAgentProfiles[normalized] || defaultAgentProfiles.conseiller_premium;

  const fallback = defaultAgentProfiles[normalized] || defaultAgentProfiles.conseiller_premium;
  return {
    ...fallback,
    label: data.label,
    systemPrompt: data.system_prompt,
    config: data.config || fallback.config
  };
}

async function saveConversationMessage(clientId, sessionId, role, content, tokensUsed = 0) {
  if (!supabase) {
    let conversation = memory.conversations.find(
      (item) => item.client_id === clientId && item.session_id === sessionId
    );
    if (!conversation) {
      conversation = {
        id: crypto.randomUUID(),
        client_id: clientId,
        session_id: sessionId,
        started_at: new Date().toISOString()
      };
      memory.conversations.push(conversation);
    }
    memory.messages.push({
      id: crypto.randomUUID(),
      conversation_id: conversation.id,
      role,
      content,
      tokens_used: tokensUsed,
      timestamp: new Date().toISOString()
    });
    saveLocalData();
    return;
  }

  const { data: conversation, error: upsertError } = await supabase
    .from("conversations")
    .upsert({ client_id: clientId, session_id: sessionId }, { onConflict: "client_id,session_id" })
    .select("id")
    .single();

  if (upsertError) throw upsertError;

  const { error } = await supabase.from("messages").insert({
    conversation_id: conversation.id,
    role,
    content,
    tokens_used: tokensUsed
  });

  if (error) throw error;
}

function fallbackReply(client, message, model) {
  return `Bonjour, je suis ${client.agentName}. J'ai bien recu votre question: "${message}". La cle ${model.provider} n'est pas configuree, donc ceci est une reponse de test.`;
}

async function answerWithAgent({ client, sessionId, message }) {
  const knowledge = await loadKnowledge(client.id);
  const profile = await getAgentProfile(client.agentType);
  await saveConversationMessage(client.id, sessionId, "user", message);

  const model = getModel(client.aiModel || process.env.DEFAULT_AI_MODEL || "anthropic-claude-sonnet");

  if (!hasModelKey(model.apiProvider)) {
    const reply = fallbackReply(client, message, model);
    await saveConversationMessage(client.id, sessionId, "assistant", reply);
    return { reply, tokens: { input: 0, output: 0 } };
  }

  const knowledgeText = knowledge
    .map((item) => `Q: ${item.question}\nR: ${item.answer}`)
    .join("\n\n");

  const system = [
    `Tu es ${client.agentName}, agent IA e-commerce pour ${client.name}.`,
    client.sector ? `Secteur: ${client.sector}.` : "",
    `Langue: ${client.language}. Ton: ${client.agentTone}.`,
    profile.systemPrompt,
    "Objectif: aider le client a choisir, repondre clairement, capturer un email seulement si c'est naturel.",
    "Ne mens jamais sur les prix, stocks, livraisons ou politiques si l'information n'est pas fournie.",
    knowledgeText ? `Base de connaissance:\n${knowledgeText}` : "Aucune FAQ fournie pour le moment."
  ]
    .filter(Boolean)
    .join("\n");

  const aiResponse = await callModel(model, system, message);
  const reply = aiResponse.reply;
  const inputTokens = aiResponse.inputTokens;
  const outputTokens = aiResponse.outputTokens;
  await saveConversationMessage(client.id, sessionId, "assistant", reply, outputTokens);

  if (supabase) {
    await supabase.from("api_usage").insert({
      client_id: client.id,
      tokens_input: inputTokens,
      tokens_output: outputTokens,
      model: model.key
    });
  } else {
    memory.usage.push({
      clientId: client.id,
      costUsd: calculateUsageCost(model, inputTokens, outputTokens)
    });
    saveLocalData();
  }

  return { reply, tokens: { input: inputTokens, output: outputTokens } };
}

function hasModelKey(provider) {
  if (provider === "anthropic") return Boolean(process.env.ANTHROPIC_API_KEY);
  if (provider === "openai") return Boolean(process.env.OPENAI_API_KEY);
  if (provider === "gemini") return Boolean(process.env.GEMINI_API_KEY);
  return false;
}

async function callModel(model, system, message) {
  if (model.apiProvider === "anthropic") {
    const response = await anthropic.messages.create({
      model: model.apiModel,
      max_tokens: 500,
      system,
      messages: [{ role: "user", content: message }]
    });
    return {
      reply: response.content
        .filter((block) => block.type === "text")
        .map((block) => block.text)
        .join("\n")
        .trim(),
      inputTokens: response.usage?.input_tokens || 0,
      outputTokens: response.usage?.output_tokens || 0
    };
  }

  if (model.apiProvider === "openai") {
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`
      },
      body: JSON.stringify({
        model: model.apiModel,
        input: [
          { role: "system", content: system },
          { role: "user", content: message }
        ],
        max_output_tokens: 500
      })
    });
    const json = await response.json();
    if (!response.ok) throw new Error(json.error?.message || "Erreur OpenAI.");
    return {
      reply: json.output_text || json.output?.flatMap((item) => item.content || []).map((item) => item.text || "").join("\n") || "",
      inputTokens: json.usage?.input_tokens || 0,
      outputTokens: json.usage?.output_tokens || 0
    };
  }

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model.apiModel}:generateContent?key=${process.env.GEMINI_API_KEY}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: message }] }],
        generationConfig: { maxOutputTokens: 500 }
      })
    }
  );
  const json = await response.json();
  if (!response.ok) throw new Error(json.error?.message || "Erreur Gemini.");
  return {
    reply: json.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("\n").trim() || "",
    inputTokens: json.usageMetadata?.promptTokenCount || 0,
    outputTokens: json.usageMetadata?.candidatesTokenCount || 0
  };
}

app.get("/health", (req, res) => {
  res.json({
    ok: true,
    service: "agencia-agent-platform",
    mode: process.env.NODE_ENV || "development",
    supabase: Boolean(supabase),
    anthropic: Boolean(process.env.ANTHROPIC_API_KEY),
    openai: Boolean(process.env.OPENAI_API_KEY),
    gemini: Boolean(process.env.GEMINI_API_KEY)
  });
});

// ─── Authentification admin ───────────────────────────────────────────────────
// Filet de sécurité global sur toutes les routes /api
app.use("/api", globalApiLimiter);
// Auth JWT : routes publiques listées dans auth.js, tout le reste est protégé
app.use("/api", apiAuthMiddleware);

// Endpoint de login admin (public, mais anti brute-force)
app.post("/api/admin/login", loginLimiter, (req, res) => {
  const { key } = req.body || {};
  const adminKey = process.env.ADMIN_API_KEY || "";

  if (!adminKey) {
    // Pas de clé configurée → on retourne un token de dev sans vérification
    return res.json({ ok: true, data: { token: signAdminToken(), dev: true } });
  }

  if (!key || key !== adminKey) {
    return res.status(401).json({ ok: false, message: "Clé admin incorrecte." });
  }

  res.json({ ok: true, data: { token: signAdminToken() } });
});

app.get("/api/config", (req, res) => {
  res.json({
    ok: true,
    productionReady: missingEnv.length === 0,
    missingEnv,
    domain: process.env.DOMAIN || "",
    supabaseConfigured: Boolean(supabase),
    anthropicConfigured: Boolean(process.env.ANTHROPIC_API_KEY),
    openaiConfigured: Boolean(process.env.OPENAI_API_KEY),
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    stripeConfigured: Boolean(process.env.STRIPE_SECRET_KEY),
    whatsappConfigured: Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID)
  });
});

app.get("/api/dashboard", async (req, res, next) => {
  try {
    res.json({ ok: true, data: await dashboard() });
  } catch (error) {
    next(error);
  }
});

app.get("/api/models", (req, res) => {
  res.json({ ok: true, data: { models: modelCatalog, profiles: defaultAgentProfiles } });
});

app.get("/api/commercial-plans", (req, res) => {
  res.json({ ok: true, data: commercialPlans });
});

app.post("/api/billing/checkout", async (req, res, next) => {
  try {
    const payload = checkoutSchema.parse(req.body);
    res.json({ ok: true, data: await createCheckoutSession(payload) });
  } catch (error) {
    next(error);
  }
});

app.post("/api/prospects", publicLimiter, async (req, res, next) => {
  try {
    const payload = prospectSchema.parse(req.body);
    res.status(201).json({ ok: true, data: await createProspect(payload) });
  } catch (error) {
    next(error);
  }
});

app.post("/api/estimate", (req, res, next) => {
  try {
    res.json({ ok: true, data: estimateCost(estimateSchema.parse(req.body)) });
  } catch (error) {
    next(error);
  }
});

app.get("/api/agents", async (req, res, next) => {
  try {
    const clients = await listClients();
    const enriched = await Promise.all(
      clients.map(async (client) => ({
        ...client,
        sources: await listSources(client.id),
        channels: await listChannels(client.id)
      }))
    );
    res.json({ ok: true, data: enriched });
  } catch (error) {
    next(error);
  }
});

app.get("/api/agents/:id/sources", async (req, res, next) => {
  try {
    res.json({ ok: true, data: await listSources(req.params.id) });
  } catch (error) {
    next(error);
  }
});

app.get("/api/agents/:id/channels", async (req, res, next) => {
  try {
    res.json({ ok: true, data: await listChannels(req.params.id) });
  } catch (error) {
    next(error);
  }
});

app.post("/api/agents", async (req, res, next) => {
  try {
    const payload = agentSchema.parse(req.body);
    const agent = await createAgent(payload);
    res.status(201).json({
      ok: true,
      data: {
        ...agent,
        financials: planFinancials(agent),
        widgetSnippet: `<script src="${process.env.DOMAIN || ""}/widget/${agent.id}.js" async></script>`
      }
    });
  } catch (error) {
    next(error);
  }
});

app.post("/api/chat", chatIpLimiter, chatAgentLimiter, async (req, res, next) => {
  try {
    const payload = chatSchema.parse(req.body);
    const client = await getClient(payload.clientId);

    if (!client || !client.isActive) {
      res.status(404).json({ ok: false, message: "Agent introuvable ou inactif." });
      return;
    }

    const data = await answerWithAgent({
      client,
      sessionId: payload.sessionId,
      message: payload.message
    });

    res.json({ ok: true, data });
  } catch (error) {
    next(error);
  }
});

function renderWidgetScript(agentId, serverConfig = {}) {
  const safeAgentId = JSON.stringify(agentId);
  const safeConfig = JSON.stringify(serverConfig || {});
  return `
(function () {
  var script = document.currentScript;
  var config = Object.assign(${safeConfig}, window.AgencIAWidgetConfig || {});
  var agentId = config.agentId || (script && script.getAttribute("data-agent-id")) || ${safeAgentId};
  var apiBase = config.apiBase || (script ? new URL(script.src).origin : window.location.origin);
  var sessionId = "web-" + Math.random().toString(36).slice(2);
  var color = config.color || "#2563eb";
  var position = config.position === "bottom-left" ? "left:18px;" : "right:18px;";
  var title = config.title || "Besoin d'aide ?";
  if (!agentId || document.getElementById("agencia-widget")) return;
  var root = document.createElement("div");
  root.id = "agencia-widget";
  root.innerHTML =
    '<button class="agencia-bubble" aria-label="Ouvrir le chat">' +
    (config.logoUrl ? '<img alt="" src="' + config.logoUrl + '" />' : 'Chat') +
    '</button>' +
    '<section class="agencia-panel" hidden>' +
    '<header>' + title + '</header>' +
    '<div class="agencia-messages"></div>' +
    '<form><input placeholder="Ecrivez votre question..." autocomplete="off" /><button>Envoyer</button></form>' +
    "</section>";
  var style = document.createElement("style");
  style.textContent =
    "#agencia-widget{position:fixed;" + position + "bottom:18px;z-index:2147483647;font-family:Inter,Arial,sans-serif}" +
    ".agencia-bubble{border:0;border-radius:999px;min-width:58px;height:58px;padding:0 16px;background:" + color + ";color:white;box-shadow:0 12px 30px #0003;cursor:pointer;font-weight:800}" +
    ".agencia-bubble img{width:32px;height:32px;border-radius:999px;object-fit:cover}" +
    ".agencia-panel{width:min(380px,calc(100vw - 36px));height:min(520px,calc(100vh - 36px));background:white;border:1px solid #e5e7eb;border-radius:14px;box-shadow:0 20px 60px #0004;overflow:hidden}" +
    ".agencia-panel header{padding:14px 16px;font-weight:700;background:" + color + ";color:white}" +
    ".agencia-messages{height:calc(100% - 112px);overflow:auto;padding:14px;display:flex;flex-direction:column;gap:10px}" +
    ".agencia-msg{padding:10px 12px;border-radius:12px;max-width:88%;line-height:1.35;font-size:14px;white-space:pre-wrap}" +
    ".agencia-user{align-self:flex-end;background:" + color + ";color:white}" +
    ".agencia-bot{align-self:flex-start;background:#f3f4f6;color:#111827}" +
    ".agencia-panel form{display:flex;gap:8px;padding:10px;border-top:1px solid #e5e7eb}" +
    ".agencia-panel input{flex:1;border:1px solid #d1d5db;border-radius:10px;padding:10px;min-width:0}" +
    ".agencia-panel form button{border:0;border-radius:10px;background:" + color + ";color:white;padding:0 12px;cursor:pointer}";
  document.head.appendChild(style);
  document.body.appendChild(root);
  var bubble = root.querySelector(".agencia-bubble");
  var panel = root.querySelector(".agencia-panel");
  var messages = root.querySelector(".agencia-messages");
  var form = root.querySelector("form");
  var input = root.querySelector("input");
  function addMessage(text, cls) {
    var item = document.createElement("div");
    item.className = "agencia-msg " + cls;
    item.textContent = text;
    messages.appendChild(item);
    messages.scrollTop = messages.scrollHeight;
  }
  bubble.addEventListener("click", function () {
    panel.hidden = !panel.hidden;
    bubble.hidden = !panel.hidden;
    if (!panel.hidden && !messages.children.length) addMessage("Bonjour, comment puis-je vous aider ?", "agencia-bot");
  });
  form.addEventListener("submit", function (event) {
    event.preventDefault();
    var text = input.value.trim();
    if (!text) return;
    input.value = "";
    addMessage(text, "agencia-user");
    fetch(apiBase + "/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clientId: agentId, sessionId: sessionId, message: text })
    })
      .then(function (response) { return response.json(); })
      .then(function (json) { addMessage(json.ok ? json.data.reply : "Je n'arrive pas a repondre pour le moment.", "agencia-bot"); })
      .catch(function () { addMessage("Connexion impossible. Reessayez dans un instant.", "agencia-bot"); });
  });
})();
`;
}

app.get("/widget/:agentId.js", publicLimiter, async (req, res, next) => {
  try {
    const channels = await listChannels(req.params.agentId);
    const widget = channels.find((channel) => channel.type === "web_widget");
    res.setHeader("Content-Type", "text/javascript; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=300");
    res.send(renderWidgetScript(req.params.agentId, widget?.config || {}));
  } catch (error) {
    next(error);
  }
});

app.get("/widget.js", (req, res) => {
  res.setHeader("Content-Type", "text/javascript; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=300");
  res.sendFile(path.join(rootDir, "public", "widget.js"));
});

app.use(express.static(path.join(rootDir, "dist")));
app.get("*", (req, res) => {
  res.sendFile(path.join(rootDir, "dist", "index.html"));
});

app.use((error, req, res, next) => {
  if (error instanceof z.ZodError) {
    res.status(400).json({
      ok: false,
      message: "Informations incompletes.",
      details: error.errors.map((item) => item.message)
    });
    return;
  }

  console.error(error);
  res.status(500).json({ ok: false, message: error.message || "Erreur serveur." });
});

export function startServer(options = {}) {
  const listenPort = Object.hasOwn(options, "port") ? Number(options.port) : port;
  const server = app.listen(listenPort, () => {
    const actualPort = server.address().port;
    app.set("port", actualPort);
    const address = `http://localhost:${actualPort}`;
    console.log(`AgencIA pret sur ${address}`);
  });
  return server;
}

const isDirectRun = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);

if (isDirectRun) {
  startServer();
}
