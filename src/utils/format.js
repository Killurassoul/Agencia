export function money(value) {
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency: "USD" }).format(value || 0);
}

export function percent(value) {
  return `${Math.round(value || 0)}%`;
}
