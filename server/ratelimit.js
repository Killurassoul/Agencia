/**
 * Rate limiters pour AgencIA
 *
 * Stratégie :
 *  - chatIpLimiter     : /api/chat — 20 req/min par IP (risque financier direct)
 *  - chatAgentLimiter  : /api/chat — 100 req/h par agentId (anti-spam d'un agent précis)
 *  - publicLimiter     : endpoints publics légers — 60 req/min par IP
 *  - globalLimiter     : toutes les routes API — 300 req/min par IP (filet de sécurité)
 */

import rateLimit from "express-rate-limit";

function json429(message) {
  return (req, res) => {
    res.status(429).json({
      ok: false,
      message,
      retryAfter: res.getHeader("Retry-After") ?? null
    });
  };
}

/** 20 req / minute / IP sur /api/chat */
export const chatIpLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  keyGenerator: (req) => req.ip,
  handler: json429(
    "Trop de messages envoyés. Vous pouvez envoyer 20 messages par minute. Réessayez dans un instant."
  )
});

/**
 * 100 req / heure / agentId sur /api/chat
 * Clé = agentId extrait du body (parsé en amont par express.json)
 * Si pas d'agentId, on tombe en fallback sur l'IP.
 */
export const chatAgentLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 100,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  keyGenerator: (req) => {
    const agentId = req.body?.clientId;
    return agentId ? `agent:${agentId}` : req.ip;
  },
  handler: json429(
    "Cet agent a dépassé la limite de 100 conversations par heure. Réessayez plus tard."
  )
});

/** 60 req / minute / IP — endpoints publics (prospects, widget) */
export const publicLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  keyGenerator: (req) => req.ip,
  handler: json429(
    "Trop de requêtes. Limite : 60 par minute. Réessayez dans un instant."
  )
});

/** 300 req / minute / IP — filet global sur toutes les routes /api */
export const globalApiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 300,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  keyGenerator: (req) => req.ip,
  handler: json429(
    "Trop de requêtes vers l'API. Ralentissez et réessayez dans un instant."
  )
});
