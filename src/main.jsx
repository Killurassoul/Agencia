import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Bot,
  CheckCircle2,
  Copy,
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
  faq: "FAQ economique",
  sales: "Vente e-commerce",
  premium: "Conseiller premium",
  volume: "Gros volume low-cost"
};

function money(value) {
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency: "USD" }).format(value || 0);
}

function percent(value) {
  return `${Math.round(value || 0)}%`;
}

async function api(path, options = {}) {
  const adminKey = localStorage.getItem("agencia_admin_key");
  const response = await fetch(path, {
    headers: {
      "Content-Type": "application/json",
      ...(adminKey ? { "x-admin-key": adminKey } : {}),
      ...(options.headers || {})
    },
    ...options
  });
  const json = await response.json();
  if (response.status === 401) {
    const key = window.prompt("Cle admin Railway requise");
    if (key) {
      localStorage.setItem("agencia_admin_key", key);
      return api(path, options);
    }
  }
  if (!response.ok || !json.ok) throw new Error(json.message || "Erreur inconnue");
  return json.data ?? json;
}

function App() {
  const [config, setConfig] = useState(null);
  const [dashboard, setDashboard] = useState(null);
  const [models, setModels] = useState([]);
  const [agents, setAgents] = useState([]);
  const [activeAgent, setActiveAgent] = useState(null);
  const [estimate, setEstimate] = useState(null);
  const [status, setStatus] = useState("");
  const [previewMessage, setPreviewMessage] = useState("Bonjour, pouvez-vous m'aider a choisir ?");
  const [previewReply, setPreviewReply] = useState("");
  const [form, setForm] = useState({
    name: "",
    shopifyUrl: "",
    shopifyToken: "",
    plan: "Essentiel",
    agentType: "sales",
    agentName: "Mia",
    agentTone: "Chaleureux",
    language: "Francais",
    monthlyPriceUsd: 299,
    monthlyConversations: 1000,
    messagesPerConversation: 8,
    aiModel: "",
    domain: "",
    faq: starterFaq
  });

  const widgetSnippet = useMemo(() => {
    if (!activeAgent) return "";
    const base = config?.domain || window.location.origin;
    return `<script src="${base}/widget.js" data-agent-id="${activeAgent.id}" async></script>`;
  }, [activeAgent, config]);

  async function refresh() {
    const [configData, dashboardData, agentData, modelData] = await Promise.all([
      api("/api/config"),
      api("/api/dashboard"),
      api("/api/agents"),
      api("/api/models")
    ]);
    setConfig(configData);
    setDashboard(dashboardData);
    setAgents(agentData);
    setModels(modelData.models);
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
          <strong>{money(dashboard?.mrrUsd)}</strong>
          <small>MRR clients</small>
        </article>
        <article>
          <span>Cout IA prevu</span>
          <strong>{money(dashboard?.estimatedMonthlyApiCostUsd)}</strong>
          <small>Budget mensuel estime</small>
        </article>
        <article>
          <span>Cout IA reel</span>
          <strong>{money(dashboard?.apiCostUsd)}</strong>
          <small>Consomme en base</small>
        </article>
        <article>
          <span>Marge prevue</span>
          <strong>{percent(dashboard?.projectedMarginPercent)}</strong>
          <small>{money(dashboard?.projectedGrossProfitUsd)} / mois</small>
        </article>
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
            <h2>Operateurs IA</h2>
          </div>
          <div className="provider-list">
            {(dashboard?.providerBreakdown || []).map((item) => (
              <div key={item.provider}>
                <span>{item.provider}</span>
                <strong>{item.agents} agent(s)</strong>
                <small>{money(item.estimatedMonthlyCostUsd)} prevu</small>
              </div>
            ))}
            {!(dashboard?.providerBreakdown || []).length && <p className="helper">Aucun agent cree pour le moment.</p>}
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
            Nom de la boutique
            <input value={form.name} onChange={(e) => updateForm({ name: e.target.value })} placeholder="Ex: Maison Luma" required />
          </label>

          <label>
            URL Shopify
            <input value={form.shopifyUrl} onChange={(e) => updateForm({ shopifyUrl: e.target.value })} placeholder="https://boutique.myshopify.com" required />
          </label>

          <label>
            Token Shopify Admin, optionnel au debut
            <input value={form.shopifyToken} onChange={(e) => updateForm({ shopifyToken: e.target.value })} placeholder="shpat_..." />
          </label>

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
              <small>{money(activeAgent.mrrUsd)} facture au client</small>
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
