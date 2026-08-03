import React, { useEffect, useMemo, useState } from "react";
import { api } from "./api.js";
import { defaultForm } from "./constants.js";
import { AgentCreator } from "./components/AgentCreator.jsx";
import { BillingPanel } from "./components/BillingPanel.jsx";
import { Dashboard } from "./components/Dashboard.jsx";
import { PreviewPanel } from "./components/PreviewPanel.jsx";

export function App() {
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
  const [form, setForm] = useState(defaultForm);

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

  function handleSelectAgent(agentId) {
    setActiveAgent(agents.find((agent) => agent.id === agentId) || null);
  }

  return (
    <main>
      <Dashboard config={config} dashboard={dashboard} />

      <BillingPanel
        commercialPlans={commercialPlans}
        billingPlan={form.billingPlan}
        onSelectPlan={(planId, priceUsd) => updateForm({ billingPlan: planId, monthlyPriceUsd: priceUsd })}
      />

      <section className="layout">
        <AgentCreator
          form={form}
          models={models}
          estimate={estimate}
          onSubmit={createAgent}
          onEstimate={estimateCosts}
          updateForm={updateForm}
          toggleChannel={toggleChannel}
          updateWidgetConfig={updateWidgetConfig}
          updateManualItem={updateManualItem}
          addManualItem={addManualItem}
          updateFaq={updateFaq}
        />

        <PreviewPanel
          dashboard={dashboard}
          agents={agents}
          activeAgent={activeAgent}
          onSelectAgent={handleSelectAgent}
          previewMessage={previewMessage}
          onPreviewMessageChange={setPreviewMessage}
          previewReply={previewReply}
          widgetSnippet={widgetSnippet}
          status={status}
          onTestAgent={testAgent}
          onCopySnippet={copySnippet}
          onStartCheckout={startCheckout}
        />
      </section>
    </main>
  );
}
