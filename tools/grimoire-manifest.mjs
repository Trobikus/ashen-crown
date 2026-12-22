#!/usr/bin/env node
/**
 * Erzeugt und signiert `<asset>.manifest.json` fuer Release-Dateien (Grimoire-Launcher, Manifest-Version 1).
 *
 *   node tools/grimoire-manifest.mjs --dir <ordner> --repo <owner/name> --tag <vX.Y.Z> [--default-platform windows]
 *
 * Der private Schluessel kommt NUR aus der Umgebungsvariable GRIMOIRE_PKG_SIGNING_KEY
 * (Inhalt der Datei grimoire-pkg.key: Base64 des 32-Byte-Seeds; 64 Hex-Zeichen gehen auch).
 * Er wird nie geloggt und nie auf die Platte geschrieben. Format siehe
 * Grimoire-Launcher: docs/TRUST_KEY_MANAGEMENT.md und src-tauri/src/trust/manifest.rs.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const KEY_ID = process.env.GRIMOIRE_PKG_KEY_ID || "grimoire-2027-a";
const PUBLISHER_ID = "grimoire-interactive";
// Oeffentlicher Schluessel aus trust_config.json des Launchers. Schuetzt vor einem falschen Secret.
const EXPECTED_PUBLIC_KEY = process.env.GRIMOIRE_PKG_PUBLIC_KEY || "RiZl6E5YiBo+5t8PkCPoCzrreAaJ+wLZj2+o0pMECDU=";

function fail(msg) {
  console.error(`Fehler: ${msg}`);
  process.exit(1);
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 2) {
    if (!argv[i].startsWith("--") || argv[i + 1] === undefined) fail(`Ungueltige Argumente bei "${argv[i]}".`);
    out[argv[i].slice(2)] = argv[i + 1];
  }
  return out;
}

/** Wie PackageManifest::format_of im Launcher; null = nicht installierbar (.sig, .msi, .deb, ...). */
export function formatOf(name) {
  const n = name.toLowerCase();
  if (n.endsWith(".zip")) return "zip";
  if (n.endsWith(".tar.gz") || n.endsWith(".tgz")) return "tar.gz";
  if (n.endsWith(".tar")) return "tar";
  if (n.endsWith("-setup.exe") || n.endsWith("_setup.exe")) return "nsis";
  if (n.endsWith(".exe") || n.endsWith(".appimage")) return "exe";
  return null;
}

export function platformOf(name, fallback) {
  const n = name.toLowerCase();
  if (n.endsWith(".appimage") || n.includes("linux")) return "linux";
  if (n.includes(".app.tar") || n.includes("macos") || n.includes("darwin") || n.includes("osx")) return "macos";
  return fallback;
}

export function loadSeed(raw) {
  const s = (raw || "").trim();
  if (!s) fail("GRIMOIRE_PKG_SIGNING_KEY ist leer (Secret nicht gesetzt).");
  const seed = /^[0-9a-fA-F]{64}$/.test(s) ? Buffer.from(s, "hex") : Buffer.from(s, "base64");
  if (seed.length !== 32) fail("GRIMOIRE_PKG_SIGNING_KEY muss ein 32-Byte-Seed sein (Base64 oder 64 Hex-Zeichen).");
  return seed;
}

export function buildPayload({ file, repo, tag, platform }) {
  const data = fs.readFileSync(file);
  const assetName = path.basename(file);
  const format = formatOf(assetName);
  return JSON.stringify({
    archiveFormat: format,
    assetName,
    downloadUrl: null,
    gameId: repo,
    manifestVersion: 1,
    packageId: `${repo.split("/")[1]}-${tag}`,
    platform,
    publisherId: PUBLISHER_ID,
    sha256: crypto.createHash("sha256").update(data).digest("hex"),
    size: data.length,
    version: tag,
  });
}

export function signEnvelope(payload, privateKey) {
  const signature = crypto.sign(null, Buffer.from(payload, "utf8"), privateKey).toString("base64");
  return { payload, signature: { algorithm: "ed25519", keyId: KEY_ID, signature } };
}

export function privateKeyFromSeed(seed) {
  return crypto.createPrivateKey({
    key: Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), seed]),
    format: "der",
    type: "pkcs8",
  });
}

function main() {
  const a = parseArgs(process.argv.slice(2));
  if (!a.dir || !a.repo || !a.tag) fail("Aufruf: --dir <ordner> --repo <owner/name> --tag <tag> [--default-platform windows]");
  if (!/^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/.test(a.repo)) fail("--repo muss owner/name sein.");
  if (!/^[A-Za-z0-9._+-]+$/.test(a.tag)) fail("--tag enthaelt unzulaessige Zeichen.");
  const fallback = a["default-platform"] || "windows";

  const privateKey = privateKeyFromSeed(loadSeed(process.env.GRIMOIRE_PKG_SIGNING_KEY));
  const publicKey = crypto.createPublicKey(privateKey).export({ format: "der", type: "spki" }).subarray(-32).toString("base64");
  if (publicKey !== EXPECTED_PUBLIC_KEY) {
    fail(`Das Secret gehoert nicht zum Schluessel ${KEY_ID} (oeffentlicher Schluessel passt nicht zu trust_config.json).`);
  }

  const files = fs.readdirSync(a.dir).filter((f) => formatOf(f) && !f.toLowerCase().endsWith(".manifest.json")).sort();
  if (files.length === 0) fail(`Keine signierbaren Release-Dateien in ${a.dir}.`);
  for (const f of files) {
    const platform = platformOf(f, fallback);
    const env = signEnvelope(buildPayload({ file: path.join(a.dir, f), repo: a.repo, tag: a.tag, platform }), privateKey);
    fs.writeFileSync(path.join(a.dir, `${f}.manifest.json`), JSON.stringify(env, null, 2) + "\n");
    console.log(`signiert: ${f} -> ${f}.manifest.json (${platform}, ${formatOf(f)})`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) main();
