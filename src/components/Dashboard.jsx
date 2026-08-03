import React from "react";
import { Gauge, LineChart, ShieldCheck } from "lucide-react";
import { sourceTypeLabels } from "../constants.js";
import { money, percent } from "../utils/format.js";
import { Bar } from "./Bar.jsx";

export function Dashboard({ config, dashboard }) {
  return (
    <>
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
    </>
  );
}
