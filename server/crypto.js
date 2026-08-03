/**
 * Chiffrement symétrique AES-256-GCM — AgencIA
 *
 * Variable d'environnement requise :
 *   ENCRYPTION_KEY — 64 caractères hex (256 bits)
 *   Générer avec : openssl rand -hex 32
 *
 * Format du texte chiffré stocké en base :
 *   enc:<iv_hex>:<authTag_hex>:<ciphertext_hex>
 *
 * Si ENCRYPTION_KEY est absente (dev local), encrypt/decrypt sont des no-ops
 * transparents : la valeur est stockée en clair avec le préfixe "plain:".
 * Un warning est loggué au démarrage.
 */

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const ENC_PREFIX = "enc:";
const PLAIN_PREFIX = "plain:";

let encryptionKey = null; // Buffer 32 octets

function getKey() {
  if (encryptionKey) return encryptionKey;

  const raw = process.env.ENCRYPTION_KEY || "";
  if (!raw) {
    console.warn(
      "[AgencIA] ENCRYPTION_KEY manquante — tokens sensibles stockés en clair. " +
      "Générez une clé avec : openssl rand -hex 32"
    );
    return null;
  }
  if (raw.length !== 64 || !/^[0-9a-fA-F]+$/.test(raw)) {
    throw new Error(
      "ENCRYPTION_KEY doit être une chaîne hexadécimale de 64 caractères (256 bits). " +
      "Générez-en une avec : openssl rand -hex 32"
    );
  }
  encryptionKey = Buffer.from(raw, "hex");
  return encryptionKey;
}

/**
 * Chiffre une valeur string.
 * Retourne la valeur chiffrée au format "enc:<iv>:<tag>:<cipher>"
 * ou "plain:<valeur>" si ENCRYPTION_KEY est absente.
 *
 * @param {string} plaintext
 * @returns {string}
 */
export function encrypt(plaintext) {
  if (plaintext === null || plaintext === undefined || plaintext === "") return plaintext;
  // Déjà chiffré → ne pas re-chiffrer
  if (typeof plaintext === "string" && plaintext.startsWith(ENC_PREFIX)) return plaintext;

  const key = getKey();
  if (!key) return `${PLAIN_PREFIX}${plaintext}`;

  const iv = randomBytes(12); // 96 bits recommandé pour GCM
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([
    cipher.update(String(plaintext), "utf8"),
    cipher.final()
  ]);
  const authTag = cipher.getAuthTag();

  return `${ENC_PREFIX}${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted.toString("hex")}`;
}

/**
 * Déchiffre une valeur chiffrée par encrypt().
 * Retourne la valeur en clair.
 * Supporte les valeurs "plain:" (dev sans clé) et les valeurs brutes
 * non préfixées (données existantes avant migration).
 *
 * @param {string} ciphertext
 * @returns {string}
 */
export function decrypt(ciphertext) {
  if (ciphertext === null || ciphertext === undefined || ciphertext === "") return ciphertext;
  if (typeof ciphertext !== "string") return ciphertext;

  // Valeur en clair stockée sans clé
  if (ciphertext.startsWith(PLAIN_PREFIX)) return ciphertext.slice(PLAIN_PREFIX.length);

  // Valeur non chiffrée (données existantes avant migration) → retourner telle quelle
  if (!ciphertext.startsWith(ENC_PREFIX)) return ciphertext;

  const key = getKey();
  if (!key) {
    // Clé absente mais données chiffrées → on ne peut pas déchiffrer, log + retour vide
    console.error("[AgencIA] ENCRYPTION_KEY requise pour déchiffrer une valeur stockée.");
    return "";
  }

  const rest = ciphertext.slice(ENC_PREFIX.length);
  const parts = rest.split(":");
  if (parts.length !== 3) throw new Error("Format de chiffrement invalide.");

  const [ivHex, tagHex, dataHex] = parts;
  const iv = Buffer.from(ivHex, "hex");
  const authTag = Buffer.from(tagHex, "hex");
  const data = Buffer.from(dataHex, "hex");

  const decipher = createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);

  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}

/**
 * Chiffre toutes les valeurs sensibles d'un objet config de source de connaissance.
 * Champs sensibles : shopifyToken, shopify_token, apiKey, api_key, accessToken, access_token
 */
export function encryptSourceConfig(config) {
  if (!config || typeof config !== "object") return config;
  const SENSITIVE = ["shopifyToken", "shopify_token", "apiKey", "api_key", "accessToken", "access_token"];
  const result = { ...config };
  for (const key of SENSITIVE) {
    if (result[key]) result[key] = encrypt(result[key]);
  }
  return result;
}

/**
 * Déchiffre les valeurs sensibles d'un objet config.
 */
export function decryptSourceConfig(config) {
  if (!config || typeof config !== "object") return config;
  const SENSITIVE = ["shopifyToken", "shopify_token", "apiKey", "api_key", "accessToken", "access_token"];
  const result = { ...config };
  for (const key of SENSITIVE) {
    if (result[key]) result[key] = decrypt(result[key]);
  }
  return result;
}
