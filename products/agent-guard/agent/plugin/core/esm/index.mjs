/*
 * ESM facade over the classic core scripts.
 *
 * The core is authored as classic scripts so the extension can load it with
 * <script>, importScripts and content_scripts without a bundler. Node imports
 * this facade, which pulls those files in for their side effects and hands back
 * the populated global.
 *
 * Browser code must NOT import this file: it exists for Node consumers
 * (tests, tools, the Agent Guard plugin).
 */
import '../src/config.js';
import '../src/detector.js';
import '../src/policy.js';
import '../src/audit.js';
import '../src/vault.js';

const pv = globalThis.PromptVeil;

if (!pv || !pv.config || !pv.detector || !pv.policy || !pv.audit || !pv.vault) {
  throw new Error('PromptVeil core failed to initialise: globalThis.PromptVeil is incomplete');
}

export const config = pv.config;
export const detector = pv.detector;
export const policy = pv.policy;
export const audit = pv.audit;
export const vault = pv.vault;

export default pv;
