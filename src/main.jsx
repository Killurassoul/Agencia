import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Bot,
  CheckCircle2,
  Copy,
  CreditCard,
  DollarSign,
  Gauge,
  LineChart,
  PiggyBank,
  Rocket,
  Send,
  ShieldCheck,
  Sparkles,
  Wallet
} from "lucide-react";
import "./styles.css";

const starterFaq = [
  { question: "Quels sont vos delais de livraison ?", answer: "Indiquez ici vos delais moyens." },
  { question: "Puis-je retourner un produit ?", answer: "Indiquez ici votre politique de retour." }
];

const agentTypeLabels = {
  faq_economique: "FAQ economique",
  conseiller_premium: "Conseiller premium",
  gros_volume: "Gros volume"
};

const sourceTypeLabels = {
  manual: "Saisie manuelle",
  csv: "CSV produits/services",
  shopify: "Shopify",
  google_sheet: "Google Sheet"
};

function money(value) {
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency: "USD" }).format(value || 0);
}

function percent(value) {
  return `${Math.round(value || 0)}%`;
}

// ─── Auth token en mémoire (jamais en localStorage — vulnérable au XSS) ───────
// Le token est perdu au rechargement de page → l'utilisateur resaisit sa clé.
// Durée de vie côté serveur : 1 heure.
let _adminToken = null;

function getAdminToken() { return _adminToken; }
function setAdminToken(t) { _adminToken = t; }
function clearAdminToken() { _adminToken = null; }

async function login(key) {
  const res = await fetch("/api/admin/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ key })
  });
  const json = await res.json();
  if (!res.ok || !json.ok) throw new Error(json.message || "Clé incorrecte.");
  setAdminToken(json.data.token);
  return json.data.token;
}

async function api(path, options = {}) {
  const token = getAdminToken();
  const res = await fetch(path, {
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {})
    },
    ...options
  });
  const json = await res.json();

  // Token expiré ou absent → demander la clé, obtenir un nouveau token, rejouer
  if (res.status === 401) {
    clearAdminToken();
    const key = window.prompt("Clé admin requise (votre ADMIN_API_KEY Railway)");
    if (!key) throw new Error("Authentification annulée.");
    await login(key);
    return api(path, options); // rejouer la requête avec le nouveau token
  }

  if (!res.ok || !json.ok) throw new Error(json.message || "Erreur inconnue");
  return json.data ?? json;
}

function App() {
  const [config, setConfig] = useState(null);
  const [dashboard, setDashboard] = useState(null);
  const [models, setModels] = useState([]);
  const [commercialPlans, setCommercialPlans] = useState([]);
  const [agents, setAgents] = useState([]);
  const [activeAgent, setActiveAgent] = useState(null);
  const [estimate, setEstimate] = useState(null);
  const [status, setStatus] = useState("");
  const [previewMessage, setPreviewMessage] = useState("Bonjour, pouvez-vous m'aider a choisir ?");
  const [previewReply, setPreviewReply] = useState("");
  const [form, setForm] = useState({
    name: "",
    sector: "",
    shopifyUrl: "",
    shopifyToken: "",
    plan: "Essentiel",
    billingPlan: "starter",
    agentType: "conseiller_premium",
    agentName: "Mia",
    agentTone: "Chaleureux",
    language: "Francais",
    monthlyPriceUsd: 299,
    monthlyConversations: 1000,
    messagesPerConversation: 8,
    aiModel: "",
    domain: "",
    channels: ["web_widget"],
    widgetConfig: {
      color: "#2563eb",
      logoUrl: "",
      position: "bottom-right",
      title: "Besoin d'aide ?"
    },
    sourceType: "manual",
    csvText: "nom,description,prix,disponibilite,categorie\nProduit exemple,Description courte,29,available,general",
    manualItems: [
      { nom: "Produit exemple", description: "Description courte", prix: "29", disponibilite: "available", categorie: "general" }
    ],
    googleSheetUrl: "",
    faq: starterFaq
  });

  const widgetSnippet = useMemo(() => {
    if (!activeAgent) return "";
    const base = config?.domain || window.location.origin;
    return `<script src="${base}/widget/${activeAgent.id}.js" async></script>`;
  }, [activeAgent, config]);

  async function refresh() {
    const [configData, dashboardData, agentData, modelData, planData] = await Promise.all([
      api("/api/config"),
      api("/api/dashboard"),
      api("/api/agents"),
      api("/api/models"),
      api("/api/commercial-plans")
    ]);
    setConfig(configData);
    setDashboard(dashboardData);
    setAgents(agentData);
    setModels(modelData.models);
    setCommercialPlans(planData);
    setActiveAgent((current) => current || agentData[0] || null);
  }

  useEffect(() => {
    refresh().catch((error) => setStatus(error.message));
  }, []);

  useEffect(() => {
    estimateCosts(false).catch(() => {});
  }, [form.agentType, form.plan, form.monthlyPriceUsd, form.monthlyConversations, form.messagesPerConversation, form.aiModel]);

  function updateForm(patch) {
    setForm((current) => ({ ...current, ...patch }));
  }

  function toggleChannel(channel) {
    setForm((current) => ({
      ...current,
      channels: current.channels.includes(channel)
        ? current.channels.filter((item) => item !== channel)
        : [...current.channels, channel]
    }));
  }

  function updateWidgetConfig(patch) {
    setForm((current) => ({ ...current, widgetConfig: { ...current.widgetConfig, ...patch } }));
  }

  function updateManualItem(index, key, value) {
    setForm((current) => ({
      ...current,
      manualItems: current.manualItems.map((item, itemIndex) =>
        itemIndex === index ? { ...item, [key]: value } : item
      )
    }));
  }

  function addManualItem() {
    setForm((current) => ({
      ...current,
      manualItems: [
        ...current.manualItems,
        { nom: "", description: "", prix: "", disponibilite: "available", categorie: "general" }
      ]
    }));
  }

  function buildKnowledgeSources(currentForm) {
    if (currentForm.sourceType === "manual") {
      return [
        {
          type: "manual",
          name: "Catalogue manuel",
          items: currentForm.manualItems.filter((item) => item.nom.trim())
        }
      ];
    }

    if (currentForm.sourceType === "csv") {
      return [{ type: "csv", name: "Import CSV", config: { csvText: currentForm.csvText } }];
    }

    if (currentForm.sourceType === "google_sheet") {
      return [
        {
          type: "google_sheet",
          name: "Google Sheet",
          config: { url: currentForm.googleSheetUrl },
          items: currentForm.manualItems.filter((item) => item.nom.trim())
        }
      ];
    }

    return [
      {
        type: "shopify",
        name: "Shopify",
        config: { shopifyUrl: currentForm.shopifyUrl, shopifyToken: currentForm.shopifyToken }
      }
    ];
  }

  function updateFaq(index, key, value) {
    setForm((current) => ({
      ...current,
      faq: current.faq.map((item, itemIndex) =>
        itemIndex === index ? { ...item, [key]: value } : item
      )
    }));
  }

  async function estimateCosts(showStatus = true) {
    const result = await api("/api/estimate", {
      method: "POST",
      body: JSON.stringify(form)
    });
    setEstimate(result);
    if (!form.aiModel && result.recommended?.key) {
      setForm((current) => ({ ...current, aiModel: result.recommended.key }));
    }
    if (showStatus) setStatus("Estimation mise a jour avec la meilleure option recommandee.");
    return result;
  }

  async function createAgent(event) {
    event.preventDefault();
    setStatus("Creation de l'agent...");
    setPreviewReply("");

    try {
      const latestEstimate = estimate || (await estimateCosts(false));
      const agent = await api("/api/agents", {
        method: "POST",
        body: JSON.stringify({
          ...form,
          knowledgeSources: buildKnowledgeSources(form),
          channels: form.channels.length ? form.channels : ["web_widget"],
          aiModel: form.aiModel || latestEstimate.recommended.key,
          faq: form.faq.filter((item) => item.question.trim() && item.answer.trim())
        })
      });
      setActiveAgent(agent);
      setStatus("Agent cree avec son modele IA et son budget mensuel.");
      await refresh();
    } catch (error) {
      setStatus(error.message);
    }
  }

  async function testAgent(event) {
    event.preventDefault();
    if (!activeAgent) return;
    setPreviewReply("L'agent reflechit...");

    try {
      const result = await api("/api/chat", {
        method: "POST",
        body: JSON.stringify({
          clientId: activeAgent.id,
          sessionId: "preview",
          message: previewMessage
        })
      });
      setPreviewReply(result.reply);
      await refresh();
    } catch (error) {
      setPreviewReply(error.message);
    }
  }

  async function copySnippet() {
    await navigator.clipboard.writeText(widgetSnippet);
    setStatus("Code widget copie.");
  }

  async function startCheckout(planId = activeAgent?.billingPlan || form.billingPlan) {
    if (!activeAgent) {
      setStatus("Creez d'abord un agent avant d'ouvrir le paiement.");
      return;
    }

    try {
      const result = await api("/api/billing/checkout", {
        method: "POST",
        body: JSON.stringify({ clientId: activeAgent.id, planId })
      });
      setStatus(result.simulated ? result.message : "Redirection vers Stripe Checkout...");
      if (result.url) window.open(result.url, "_blank", "noopener,noreferrer");
      await refresh();
    } catch (error) {
      setStatus(error.message);
    }
  }

  const selectedOption = estimate?.selected;
  const recommendedOption = estimate?.recommended;

  return (
    <main>
      <section className="topbar">
        <div>
          <p className="eyebrow">AgencIA cockpit</p>
          <h1>Dashboard financier et deploiement d'agents IA</h1>
        </div>
        <div className="deploy-pill">
          <ShieldCheck size={18} />
          {config?.productionReady ? "Pret production" : "Configuration a completer"}
        </div>
      </section>

      <section className="metrics finance">
        <article>
          <span>Argent qui rentre</span>
          <strong>{money(dashboard?.business?.commercialMrrUsd ?? dashboard?.mrrUsd)}</strong>
          <small>MRR vendu</small>
        </article>
        <article>
          <span>ARR potentiel</span>
          <strong>{money(dashboard?.business?.arrUsd)}</strong>
          <small>MRR x 12</small>
        </article>
        <article>
          <span>Cout IA prevu</span>
          <strong>{money(dashboard?.estimatedMonthlyApiCostUsd)}</strong>
          <small>Argent qui sort</small>
        </article>
        <article>
          <span>Marge prevue</span>
          <strong>{percent(dashboard?.projectedMarginPercent)}</strong>
          <small>{money(dashboard?.projectedGrossProfitUsd)} / mois</small>
        </article>
      </section>

      <section className="pricing-grid">
        {commercialPlans.map((plan) => (
          <button
            type="button"
            className={form.billingPlan === plan.id ? "pricing-card active" : "pricing-card"}
            key={plan.id}
            onClick={() => updateForm({ billingPlan: plan.id, monthlyPriceUsd: plan.priceUsd })}
          >
            <span>{plan.name}</span>
            <strong>{money(plan.priceUsd)} / mois</strong>
            <small>{plan.includedConversations.toLocaleString("fr-FR")} conversations incluses · Setup {money(plan.setupFeeUsd)}</small>
          </button>
        ))}
      </section>

      <section className="insight-grid">
        <div className="insight-card">
          <div className="section-title">
            <LineChart size={20} />
            <h2>Vue agence</h2>
          </div>
          <div className="bars">
            <Bar label="Revenus" value={dashboard?.mrrUsd || 0} max={Math.max(dashboard?.mrrUsd || 1, dashboard?.estimatedMonthlyApiCostUsd || 1)} />
            <Bar label="Depenses IA prevues" value={dashboard?.estimatedMonthlyApiCostUsd || 0} max={Math.max(dashboard?.mrrUsd || 1, dashboard?.estimatedMonthlyApiCostUsd || 1)} />
            <Bar label="Profit brut prevu" value={dashboard?.projectedGrossProfitUsd || 0} max={Math.max(dashboard?.mrrUsd || 1, dashboard?.projectedGrossProfitUsd || 1)} />
          </div>
        </div>

        <div className="insight-card">
          <div className="section-title">
            <Gauge size={20} />
            <h2>Sources et canaux</h2>
          </div>
          <div className="provider-list">
            {(dashboard?.sourceBreakdown || []).map((item) => (
              <div key={`source-${item.type}`}>
                <span>{sourceTypeLabels[item.type] || item.type}</span>
                <strong>{item.active} active(s)</strong>
                <small>Source de donnees</small>
              </div>
            ))}
            {(dashboard?.channelBreakdown || []).map((item) => (
              <div key={`channel-${item.type}`}>
                <span>{item.type === "web_widget" ? "Widget web" : "WhatsApp"}</span>
                <strong>{item.active} actif(s)</strong>
                <small>Canal client</small>
              </div>
            ))}
            {!(dashboard?.sourceBreakdown || []).length && !(dashboard?.channelBreakdown || []).length && (
              <p className="helper">Aucune source ou canal actif pour le moment.</p>
            )}
          </div>
        </div>
      </section>

      {config && !config.productionReady && (
        <section className="warning">
          <strong>Avant le deploiement:</strong> ajoutez {config.missingEnv.join(", ")} dans Railway.
        </section>
      )}

      <section className="layout">
        <form className="creator" onSubmit={createAgent}>
          <div className="section-title">
            <Sparkles size={20} />
            <h2>Assistant de creation</h2>
          </div>
          <p className="helper">Choisissez le type d'agent, estimez le budget, puis deployez.</p>

          <div className="grid-two">
            <label>
              Type d'agent
              <select value={form.agentType} onChange={(e) => updateForm({ agentType: e.target.value, aiModel: "" })}>
                {Object.entries(agentTypeLabels).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
              </select>
            </label>
            <label>
              Prix vendu / mois
              <input type="number" min="0" value={form.monthlyPriceUsd} onChange={(e) => updateForm({ monthlyPriceUsd: Number(e.target.value) })} />
            </label>
          </div>

          <div className="grid-two">
            <label>
              Conversations / mois
              <input type="number" min="1" value={form.monthlyConversations} onChange={(e) => updateForm({ monthlyConversations: Number(e.target.value) })} />
            </label>
            <label>
              Messages / conversation
              <input type="number" min="1" value={form.messagesPerConversation} onChange={(e) => updateForm({ messagesPerConversation: Number(e.target.value) })} />
            </label>
          </div>

          <button className="estimate-button" type="button" onClick={() => estimateCosts(true)}>
            <DollarSign size={18} />
            Estimer les couts et choisir la meilleure IA
          </button>

          {estimate && (
            <div className="estimator">
              <div>
                <span>Meilleure option</span>
                <strong>{recommendedOption.label}</strong>
                <small>{recommendedOption.provider} - {recommendedOption.bestFor}</small>
              </div>
              <div>
                <span>Cout prevu</span>
                <strong>{money(selectedOption.apiCostUsd)}</strong>
                <small>{estimate.assumptions.monthlyMessages.toLocaleString("fr-FR")} messages / mois</small>
              </div>
              <div>
                <span>Marge prevue</span>
                <strong>{percent(selectedOption.marginPercent)}</strong>
                <small>{money(selectedOption.grossProfitUsd)} de profit brut</small>
              </div>
            </div>
          )}

          <label>
            Operateur et modele IA
            <select value={form.aiModel} onChange={(e) => updateForm({ aiModel: e.target.value })}>
              <option value="">Choix automatique</option>
              {models.map((model) => (
                <option value={model.key} key={model.key}>{model.provider} - {model.label}</option>
              ))}
            </select>
          </label>

          {estimate && (
            <div className="model-table">
              {estimate.options.slice(0, 4).map((option) => (
                <button
                  type="button"
                  className={option.key === (form.aiModel || recommendedOption.key) ? "model-option active" : "model-option"}
                  key={option.key}
                  onClick={() => updateForm({ aiModel: option.key })}
                >
                  <span>{option.label}</span>
                  <strong>{money(option.apiCostUsd)}</strong>
                  <small>{percent(option.marginPercent)} marge</small>
                </button>
              ))}
            </div>
          )}

          <label>
            Nom de l'entreprise
            <input value={form.name} onChange={(e) => updateForm({ name: e.target.value })} placeholder="Ex: Maison Luma, Cabinet Diop, Restaurant Soleil" required />
          </label>

          <label>
            Secteur
            <input value={form.sector} onChange={(e) => updateForm({ sector: e.target.value })} placeholder="Ex: mode, cosmetique, immobilier, restauration, formation" />
          </label>

          <label>
            Source de donnees produits/services
            <select value={form.sourceType} onChange={(e) => updateForm({ sourceType: e.target.value })}>
              {Object.entries(sourceTypeLabels).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
            </select>
          </label>

          {form.sourceType === "manual" && (
            <div className="faq-block">
              <h3>Produits ou services</h3>
              {form.manualItems.map((item, index) => (
                <div className="source-row" key={index}>
                  <input value={item.nom} onChange={(e) => updateManualItem(index, "nom", e.target.value)} placeholder="Nom" />
                  <input value={item.description} onChange={(e) => updateManualItem(index, "description", e.target.value)} placeholder="Description" />
                  <input value={item.prix} onChange={(e) => updateManualItem(index, "prix", e.target.value)} placeholder="Prix" />
                  <input value={item.disponibilite} onChange={(e) => updateManualItem(index, "disponibilite", e.target.value)} placeholder="Disponibilite" />
                </div>
              ))}
              <button type="button" onClick={addManualItem}>Ajouter un produit/service</button>
            </div>
          )}

          {form.sourceType === "csv" && (
            <label>
              CSV produits/services
              <textarea value={form.csvText} onChange={(e) => updateForm({ csvText: e.target.value })} />
            </label>
          )}

          {form.sourceType === "shopify" && (
            <div className="grid-two">
              <label>
                URL Shopify
                <input value={form.shopifyUrl} onChange={(e) => updateForm({ shopifyUrl: e.target.value })} placeholder="https://boutique.myshopify.com" />
              </label>
              <label>
                Token Shopify Admin
                <input value={form.shopifyToken} onChange={(e) => updateForm({ shopifyToken: e.target.value })} placeholder="shpat_..." />
              </label>
            </div>
          )}

          {form.sourceType === "google_sheet" && (
            <label>
              URL Google Sheet
              <input value={form.googleSheetUrl} onChange={(e) => updateForm({ googleSheetUrl: e.target.value })} placeholder="https://docs.google.com/spreadsheets/..." />
            </label>
          )}

          <div className="faq-block">
            <h3>Canaux de deploiement</h3>
            <div className="channel-options">
              <button type="button" className={form.channels.includes("web_widget") ? "model-option active" : "model-option"} onClick={() => toggleChannel("web_widget")}>
                <span>Widget web</span>
                <small>Script JS pour tout site</small>
              </button>
              <button type="button" className={form.channels.includes("whatsapp") ? "model-option active" : "model-option"} onClick={() => toggleChannel("whatsapp")}>
                <span>WhatsApp</span>
                <small>Business API existante</small>
              </button>
            </div>
          </div>

          {form.channels.includes("web_widget") && (
            <div className="grid-two">
              <label>
                Couleur widget
                <input type="color" value={form.widgetConfig.color} onChange={(e) => updateWidgetConfig({ color: e.target.value })} />
              </label>
              <label>
                Position
                <select value={form.widgetConfig.position} onChange={(e) => updateWidgetConfig({ position: e.target.value })}>
                  <option value="bottom-right">Bas droite</option>
                  <option value="bottom-left">Bas gauche</option>
                </select>
              </label>
              <label>
                Titre widget
                <input value={form.widgetConfig.title} onChange={(e) => updateWidgetConfig({ title: e.target.value })} />
              </label>
              <label>
                Logo URL optionnel
                <input value={form.widgetConfig.logoUrl} onChange={(e) => updateWidgetConfig({ logoUrl: e.target.value })} placeholder="https://..." />
              </label>
            </div>
          )}

          <div className="grid-two">
            <label>
              Nom de l'agent
              <input value={form.agentName} onChange={(e) => updateForm({ agentName: e.target.value })} required />
            </label>
            <label>
              Plan interne
              <select value={form.plan} onChange={(e) => updateForm({ plan: e.target.value, monthlyPriceUsd: e.target.value === "Croissance" ? 299 : 99 })}>
                <option>Essentiel</option>
                <option>Croissance</option>
              </select>
            </label>
          </div>

          <div className="grid-two">
            <label>
              Ton
              <select value={form.agentTone} onChange={(e) => updateForm({ agentTone: e.target.value })}>
                <option>Chaleureux</option>
                <option>Simple</option>
                <option>Pro</option>
                <option>Luxe</option>
              </select>
            </label>
            <label>
              Langue
              <select value={form.language} onChange={(e) => updateForm({ language: e.target.value })}>
                <option>Francais</option>
                <option>Anglais</option>
                <option>Espagnol</option>
              </select>
            </label>
          </div>

          <label>
            Domaine public, optionnel
            <input value={form.domain} onChange={(e) => updateForm({ domain: e.target.value })} placeholder="https://votre-boutique.com" />
          </label>

          <div className="faq-block">
            <h3>Questions que l'agent doit deja connaitre</h3>
            {form.faq.map((item, index) => (
              <div className="faq-row" key={index}>
                <input value={item.question} onChange={(e) => updateFaq(index, "question", e.target.value)} placeholder="Question" />
                <input value={item.answer} onChange={(e) => updateFaq(index, "answer", e.target.value)} placeholder="Reponse" />
              </div>
            ))}
          </div>

          <button className="primary" type="submit">
            <Rocket size={18} />
            Creer l'agent avec ce budget
          </button>
        </form>

        <aside className="preview">
          <div className="section-title">
            <Bot size={20} />
            <h2>Tester et deployer</h2>
          </div>

          <div className="mini-stats">
            <Stat icon={<Wallet size={18} />} label="Agents" value={dashboard?.activeAgents ?? 0} />
            <Stat icon={<PiggyBank size={18} />} label="Profit prevu" value={money(dashboard?.projectedGrossProfitUsd)} />
            <Stat icon={<CreditCard size={18} />} label="Actifs" value={dashboard?.business?.activeSubscriptions ?? 0} />
            <Stat icon={<Sparkles size={18} />} label="Essais" value={dashboard?.business?.trialingAgents ?? 0} />
          </div>

          <label>
            Agent actif
            <select value={activeAgent?.id || ""} onChange={(e) => setActiveAgent(agents.find((agent) => agent.id === e.target.value) || null)}>
              <option value="">Aucun agent</option>
              {agents.map((agent) => (
                <option value={agent.id} key={agent.id}>{agent.name} - {agent.agentName}</option>
              ))}
            </select>
          </label>

          {activeAgent && (
            <div className="agent-budget">
              <span>{activeAgent.aiProvider || "IA"} - {activeAgent.aiModel || "modele non defini"}</span>
              <strong>{money(activeAgent.estimatedMonthlyCostUsd)} / mois estime</strong>
              <small>
                Plan {activeAgent.billingPlan} · statut {activeAgent.subscriptionStatus} · {(activeAgent.sources || []).map((source) => sourceTypeLabels[source.type] || source.type).join(", ") || "aucune source"} · {(activeAgent.channels || []).map((channel) => channel.type === "web_widget" ? "Widget" : "WhatsApp").join(", ") || "aucun canal"}
              </small>
              <button type="button" className="checkout-button" onClick={() => startCheckout(activeAgent.billingPlan)}>
                <CreditCard size={16} />
                Activer abonnement
              </button>
            </div>
          )}

          <form className="tester" onSubmit={testAgent}>
            <textarea value={previewMessage} onChange={(e) => setPreviewMessage(e.target.value)} />
            <button type="submit" disabled={!activeAgent}>
              <Send size={16} />
              Tester
            </button>
          </form>

          {previewReply && <div className="reply">{previewReply}</div>}

          <div className="snippet-box">
            <div className="snippet-title">
              <CheckCircle2 size={18} />
              Code a coller dans Shopify
            </div>
            <code>{widgetSnippet || "Creez un agent pour obtenir le widget."}</code>
            <button type="button" onClick={copySnippet} disabled={!widgetSnippet}>
              <Copy size={16} />
              Copier
            </button>
          </div>

          {status && <p className="status">{status}</p>}
        </aside>
      </section>
    </main>
  );
}

function Bar({ label, value, max }) {
  const width = Math.max(4, Math.min(100, (value / max) * 100));
  return (
    <div className="bar-row">
      <div>
        <span>{label}</span>
        <strong>{money(value)}</strong>
      </div>
      <div className="bar-track"><div style={{ width: `${width}%` }} /></div>
    </div>
  );
}

function Stat({ icon, label, value }) {
  return (
    <div className="stat">
      {icon}
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

createRoot(document.getElementById("root")).render(<App />);
