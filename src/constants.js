export const starterFaq = [
  { question: "Quels sont vos delais de livraison ?", answer: "Indiquez ici vos delais moyens." },
  { question: "Puis-je retourner un produit ?", answer: "Indiquez ici votre politique de retour." }
];

export const agentTypeLabels = {
  faq_economique: "FAQ economique",
  conseiller_premium: "Conseiller premium",
  gros_volume: "Gros volume"
};

export const sourceTypeLabels = {
  manual: "Saisie manuelle",
  csv: "CSV produits/services",
  shopify: "Shopify",
  google_sheet: "Google Sheet"
};

export const defaultForm = {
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
};
