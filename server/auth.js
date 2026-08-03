/**
 * Authentification admin — AgencIA
 *
 * Stratégie :
 *   - Un seul compte admin, clé stockée dans ADMIN_API_KEY (variable d'env).
 *   - Le client poste cette clé sur POST /api/admin/login.
 *   - Le serveur retourne un JWT signé (ADMIN_JWT_SECRET, expire 1 h).
 *   - Le frontend stocke le token EN MÉMOIRE (variable React), jamais en localStorage.
 *   - Toutes les routes protégées exigent Authorization: Bearer <token>.
 *   - Structure extensible : le payload JWT contient { sub, role } pour pouvoir
 *     ajouter des rôles (editor, viewer…) sans refactorer la vérification.
 *
 * Variables d'environnement requises :
 *   ADMIN_API_KEY      — clé secrète que l'opérateur saisit dans l'UI
 *   ADMIN_JWT_SECRET   — secret de signature JWT (générer avec openssl rand -hex 32)
 */

import jwt from "jsonwebtoken";
import rateLimit from "express-rate-limit";

const JWT_SECRET = process.env.ADMIN_JWT_SECRET || "dev-insecure-secret-change-me";
const JWT_EXPIRY = "1h";
const ADMIN_KEY = process.env.ADMIN_API_KEY || "";

// 5 tentatives de login / 15 min / IP — anti brute-force
export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  handler: (req, res) => {
    res.status(429).json({
      ok: false,
      message: "Trop de tentatives de connexion. Réessayez dans 15 minutes."
    });
  }
});

/**
 * Génère un token JWT admin.
 * @param {string} role — "admin" par défaut, extensible
 */
export function signAdminToken(role = "admin") {
  return jwt.sign({ sub: "admin", role }, JWT_SECRET, { expiresIn: JWT_EXPIRY });
}

/**
 * Vérifie un token JWT et retourne le payload, ou null si invalide.
 */
export function verifyAdminToken(token) {
  try {
    return jwt.verify(token, JWT_SECRET);
  } catch {
    return null;
  }
}

/**
 * Middleware Express : vérifie Authorization: Bearer <token>.
 * Passe si :
 *   - ADMIN_API_KEY n'est pas configurée (mode dev sans auth)
 *   - Le token JWT est valide et son role est "admin"
 */
export function requireAdminJwt(req, res, next) {
  // Pas de clé admin configurée → mode dev, on laisse passer
  if (!ADMIN_KEY) {
    next();
    return;
  }

  const authHeader = req.headers["authorization"] || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null;

  if (!token) {
    res.status(401).json({ ok: false, message: "Token manquant. Connectez-vous d'abord." });
    return;
  }

  const payload = verifyAdminToken(token);
  if (!payload || payload.role !== "admin") {
    res.status(401).json({ ok: false, message: "Token invalide ou expiré. Reconnectez-vous." });
    return;
  }

  // Expose le payload pour les routes qui en auraient besoin
  req.adminPayload = payload;
  next();
}

/**
 * Liste des routes publiques (accessibles sans token).
 * Tout le reste sous /api/* nécessite requireAdminJwt.
 */
export const PUBLIC_API_ROUTES = new Set([
  "/api/admin/login",
  "/api/config",
  "/api/chat",
  "/api/commercial-plans",
  "/api/prospects",
  "/api/estimate",
  "/api/models"
]);

/**
 * Middleware global sur /api : applique requireAdminJwt sauf pour les routes publiques.
 */
export function apiAuthMiddleware(req, res, next) {
  // Les routes widget ne passent pas par /api, donc non concernées ici
  if (PUBLIC_API_ROUTES.has(req.path)) {
    next();
    return;
  }
  requireAdminJwt(req, res, next);
}
