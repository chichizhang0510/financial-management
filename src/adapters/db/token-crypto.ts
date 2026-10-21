import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { ConfigError } from "@/application/errors";

const PREFIX = "v1";

function encryptionKey(): Buffer {
  const hex = process.env.TOKEN_ENCRYPTION_KEY ?? "";
  if (!/^[0-9a-fA-F]{64}$/.test(hex)) {
    throw new ConfigError(
      "encryption_key_missing",
      "TOKEN_ENCRYPTION_KEY must be 32 bytes as 64 hex characters.",
    );
  }
  return Buffer.from(hex, "hex");
}

export function encryptToken(plaintext: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}:${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
}

export function decryptToken(payload: string): string {
  const [prefix, ivHex, tagHex, dataHex] = payload.split(":");
  if (prefix !== PREFIX || !ivHex || !tagHex || !dataHex) {
    throw new ConfigError("token_corrupt", "Stored access token could not be decrypted.");
  }
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(ivHex, "hex"));
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));
  return Buffer.concat([decipher.update(Buffer.from(dataHex, "hex")), decipher.final()]).toString("utf8");
}
