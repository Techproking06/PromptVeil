/**
 * Synthetic markers used by every test fixture and by the harness server's
 * ground-truth detector. These are FAKE values manufactured for this spike.
 * They are never valid credentials and must never be replaced with real ones.
 */
export const MARKERS = {
  openai: 'sk-proj-SYNTHETIC00FAKEKEYDONOTUSE0123456789abcdef',
  aws: 'AKIAFAKE0000SYNTH000',
  github: 'ghp_FAKE0000SYNTHETICTOKEN00000000000000',
  privateKey: '-----BEGIN RSA PRIVATE KEY-----',
  dbUrl: 'postgres://spike_user:SuperSecretPass123@db.internal.example:5432/app',
  jwt: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJTWU5USEVUSUMifQ.FAKEsignature0000',
  // Positive control: proves a clean payload genuinely reached the server.
  clean: 'CLEAN-MARKER-OK'
};

export const SECRET_MARKERS = Object.entries(MARKERS)
  .filter(([id]) => id !== 'clean')
  .map(([id, value]) => ({ id, value }));

/** Literal substring search: independent of the extension's own regexes. */
export function detectMarkers(text) {
  if (!text) return [];
  return SECRET_MARKERS.filter((m) => text.includes(m.value)).map((m) => m.id);
}
