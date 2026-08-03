import React from "react";
import {
  Bot,
  CheckCircle2,
  Copy,
  CreditCard,
  PiggyBank,
  Send,
  Sparkles,
  Wallet
} from "lucide-react";
import { sourceTypeLabels } from "../constants.js";
import { money } from "../utils/format.js";
import { Stat } from "./Stat.jsx";

export function PreviewPanel({
  dashboard,
  agents,
  activeAgent,
  onSelectAgent,
  previewMessage,
  onPreviewMessageChange,
  previewReply,
  widgetSnippet,
  status,
  onTestAgent,
  onCopySnippet,
  onStartCheckout
}) {
  return (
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
        <select value={activeAgent?.id || ""} onChange={(e) => onSelectAgent(e.target.value)}>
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
          <button type="button" className="checkout-button" onClick={() => onStartCheckout(activeAgent.billingPlan)}>
            <CreditCard size={16} />
            Activer abonnement
          </button>
        </div>
      )}

      <form className="tester" onSubmit={onTestAgent}>
        <textarea value={previewMessage} onChange={(e) => onPreviewMessageChange(e.target.value)} />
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
        <button type="button" onClick={onCopySnippet} disabled={!widgetSnippet}>
          <Copy size={16} />
          Copier
        </button>
      </div>

      {status && <p className="status">{status}</p>}
    </aside>
  );
}
