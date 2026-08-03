import React from "react";
import { money } from "../utils/format.js";

export function BillingPanel({ commercialPlans, billingPlan, onSelectPlan }) {
  return (
    <section className="pricing-grid">
      {commercialPlans.map((plan) => (
        <button
          type="button"
          className={billingPlan === plan.id ? "pricing-card active" : "pricing-card"}
          key={plan.id}
          onClick={() => onSelectPlan(plan.id, plan.priceUsd)}
        >
          <span>{plan.name}</span>
          <strong>{money(plan.priceUsd)} / mois</strong>
          <small>{plan.includedConversations.toLocaleString("fr-FR")} conversations incluses · Setup {money(plan.setupFeeUsd)}</small>
        </button>
      ))}
    </section>
  );
}
