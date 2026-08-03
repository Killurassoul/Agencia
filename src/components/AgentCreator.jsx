import React from "react";
import { DollarSign, Rocket, Sparkles } from "lucide-react";
import { agentTypeLabels, sourceTypeLabels } from "../constants.js";
import { money, percent } from "../utils/format.js";

export function AgentCreator({
  form,
  models,
  estimate,
  onSubmit,
  onEstimate,
  updateForm,
  toggleChannel,
  updateWidgetConfig,
  updateManualItem,
  addManualItem,
  updateFaq
}) {
  const selectedOption = estimate?.selected;
  const recommendedOption = estimate?.recommended;

  return (
    <form className="creator" onSubmit={onSubmit}>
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

      <button className="estimate-button" type="button" onClick={() => onEstimate(true)}>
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
  );
}
