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

const memory = {
  clients: [],
  conversations: [],
  messages: [],
  knowledge: [],
  leads: [],
  usage: []
};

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

const agentProfiles = {
  faq: {
    label: "FAQ economique",
    recommendedModel: "gemini-2.5-flash-lite",
    avgInputTokens: 700,
    avgOutputTokens: 180,
    qualityNeed: 68
  },
  sales: {
    label: "Vente e-commerce",
    recommendedModel: "openai-gpt-4.1-mini",
    avgInputTokens: 950,
    avgOutputTokens: 260,
    qualityNeed: 82
  },
  premium: {
    label: "Conseiller premium",
    recommendedModel: "anthropic-claude-sonnet",
    avgInputTokens: 1300,
    avgOutputTokens: 380,
    qualityNeed: 92
  },
  volume: {
    label: "Gros volume low-cost",
    recommendedModel: "openai-gpt-4.1-nano",
    avgInputTokens: 620,
    avgOutputTokens: 160,
    qualityNeed: 70
  }
};

const agentSchema = z.object({
  name: z.string().trim().min(2, "Nom de boutique requis"),
  shopifyUrl: z.string().trim().url("URL Shopify invalide"),
  shopifyToken: z.string().trim().optional().default(""),
  plan: z.enum(["Essentiel", "Croissance"]).default("Essentiel"),
  agentName: z.string().trim().min(2, "Nom de l'agent requis"),
  agentTone: z.enum(["Simple", "Pro", "Chaleureux", "Luxe"]).default("Chaleureux"),
  language: z.enum(["Francais", "Anglais", "Espagnol"]).default("Francais"),
  domain: z.string().trim().optional().default(""),
  agentType: z.enum(["faq", "sales", "premium", "volume"]).default("sales"),
  aiModel: z.string().trim().optional().default(""),
  monthlyConversations: z.coerce.number().int().min(1).max(1000000).default(1000),
  messagesPerConversation: z.coerce.number().int().min(1).max(100).default(8),
  monthlyPriceUsd: z.coerce.number().min(0).max(100000).optional(),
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
  agentType: z.enum(["faq", "sales", "premium", "volume"]).default("sales"),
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

function normalizeClient(row) {
  return {
    id: row.id,
    name: row.name,
    shopifyUrl: row.shopify_url,
    plan: row.plan,
    agentName: row.agent_name,
    agentTone: row.agent_tone,
    language: row.language,
    domain: row.domain || "",
    isActive: row.is_active,
    mrrUsd: Number(row.mrr_usd || 0),
    agentType: row.agent_type || "sales",
    aiProvider: row.ai_provider || "",
    aiModel: row.ai_model || "",
    estimatedMonthlyCostUsd: Number(row.estimated_monthly_cost_usd || 0),
    estimatedConversationsMonth: Number(row.estimated_conversations_month || 0),
    estimatedMessagesConversation: Number(row.estimated_messages_conversation || 0),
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
  const profile = agentProfiles[payload.agentType] || agentProfiles.sales;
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

function requireAdmin(req, res, next) {
  if (!process.env.ADMIN_API_KEY || req.path === "/config" || req.path === "/chat") {
    next();
    return;
  }

  const token = req.header("x-admin-key");
  if (token !== process.env.ADMIN_API_KEY) {
    res.status(401).json({ ok: false, message: "Cle admin invalide." });
    return;
  }

  next();
}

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
  const estimate = estimateCost(payload);
  const monthlyPrice = estimate.assumptions.monthlyPriceUsd;
  const row = {
    name: payload.name,
    shopify_url: payload.shopifyUrl,
    shopify_token: payload.shopifyToken || null,
    plan: payload.plan,
    agent_name: payload.agentName,
    agent_tone: payload.agentTone,
    language: payload.language,
    domain: payload.domain || null,
    is_active: true,
    mrr_usd: monthlyPrice,
    agent_type: payload.agentType,
    ai_provider: estimate.selected.apiProvider,
    ai_model: estimate.selected.key,
    estimated_monthly_cost_usd: estimate.selected.apiCostUsd,
    estimated_conversations_month: payload.monthlyConversations,
    estimated_messages_conversation: payload.messagesPerConversation
  };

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

  return normalizeClient(data);
}

async function dashboard() {
  const clients = await listClients();
  const estimatedMonthlyApiCostUsd = clients.reduce(
    (sum, client) => sum + client.estimatedMonthlyCostUsd,
    0
  );
  const mrrUsd = clients.reduce((sum, client) => sum + client.mrrUsd, 0);

  if (!supabase) {
    return {
      clients: clients.length,
      activeAgents: clients.filter((client) => client.isActive).length,
      conversations: memory.conversations.length,
      leads: memory.leads.length,
      mrrUsd,
      apiCostUsd: memory.usage.reduce((sum, item) => sum + item.costUsd, 0),
      estimatedMonthlyApiCostUsd,
      projectedGrossProfitUsd: mrrUsd - estimatedMonthlyApiCostUsd,
      projectedMarginPercent: mrrUsd > 0 ? ((mrrUsd - estimatedMonthlyApiCostUsd) / mrrUsd) * 100 : 0,
      providerBreakdown: providerBreakdown(clients)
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
    mrrUsd,
    apiCostUsd: usage.data.reduce((sum, item) => sum + Number(item.cost_usd || 0), 0),
    estimatedMonthlyApiCostUsd,
    projectedGrossProfitUsd: mrrUsd - estimatedMonthlyApiCostUsd,
    projectedMarginPercent: mrrUsd > 0 ? ((mrrUsd - estimatedMonthlyApiCostUsd) / mrrUsd) * 100 : 0,
    providerBreakdown: providerBreakdown(clients)
  };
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

async function loadKnowledge(clientId) {
  if (!supabase) {
    return memory.knowledge
      .filter((item) => item.client_id === clientId)
      .map((item) => ({ question: item.question, answer: item.answer }));
  }

  const { data, error } = await supabase
    .from("knowledge_base")
    .select("question, answer")
    .eq("client_id", clientId)
    .limit(25);

  if (error) throw error;
  return data;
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
    `Langue: ${client.language}. Ton: ${client.agentTone}.`,
    "Objectif: aider le client a choisir, repondre clairement, capturer un email seulement si c'est naturel.",
    "Ne mens jamais sur les prix, stocks, livraisons ou politiques si l'information n'est pas fournie.",
    knowledgeText ? `Base de connaissance:\n${knowledgeText}` : "Aucune FAQ fournie pour le moment."
  ].join("\n");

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

app.use("/api", requireAdmin);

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
  res.json({ ok: true, data: { models: modelCatalog, profiles: agentProfiles } });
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
    res.json({ ok: true, data: await listClients() });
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
        widgetSnippet: `<script src="${process.env.DOMAIN || ""}/widget.js" data-agent-id="${agent.id}" async></script>`
      }
    });
  } catch (error) {
    next(error);
  }
});

app.post("/api/chat", async (req, res, next) => {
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
