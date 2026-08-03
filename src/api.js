// Auth token en mémoire (jamais en localStorage — vulnérable au XSS)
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

export async function api(path, options = {}) {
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

  if (res.status === 401) {
    clearAdminToken();
    const key = window.prompt("Clé admin requise (votre ADMIN_API_KEY Railway)");
    if (!key) throw new Error("Authentification annulée.");
    await login(key);
    return api(path, options);
  }

  if (!res.ok || !json.ok) throw new Error(json.message || "Erreur inconnue");
  return json.data ?? json;
}
