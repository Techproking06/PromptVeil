/*
 * PromptVeil vault — minimal reversible tokenisation.
 *
 * Lifecycle (deliberate, and documented in docs/SECURITY-LIMITS.md):
 *   - A 256-bit AES-GCM key is generated on first use and stored in the same
 *     area as the ciphertext.
 *   - In the browser that area is `chrome.storage.session`, which is not exposed
 *     to content scripts and is cleared when the browser closes. The vault is
 *     therefore session-scoped: ciphertext and key die together, so a restart
 *     cannot leave undecryptable orphans behind.
 *   - In Node (Agent Guard) there is no chrome.storage.session, so the fallback
 *     is an in-memory area. The vault lives for the process only.
 *
 * This is at-rest obfuscation inside a local trust boundary. It is not key
 * management, not an HSM, and not protection against a local attacker who can
 * read extension session storage while the browser is running.
 *
 * Tokens are opaque handles. Nothing in the audit log or the UI ever contains a
 * value; only `get(token)` returns plaintext, and callers must not feed that
 * plaintext into tool arguments, shell commands or file writes.
 */
(function (root) {
  'use strict';

  const PV = root.PromptVeil || (root.PromptVeil = {});

  const TOKEN_PATTERN = /^PVT-[0-9a-f]{12,32}$/;
  const ITEM_VERSION = 1;

  const state = {
    storage: null,
    namespace: 'pv:vault',
    maxEntries: 200,
    keyPromise: null,
    lock: Promise.resolve(),
    memory: null
  };

  function memoryArea() {
    const data = new Map();
    return {
      async get(key) {
        if (typeof key === 'string') {
          return data.has(key) ? { [key]: data.get(key) } : {};
        }
        const out = {};
        for (const [k, v] of data) out[k] = v;
        return out;
      },
      async set(patch) {
        for (const [k, v] of Object.entries(patch || {})) data.set(k, v);
      },
      async remove(key) {
        data.delete(key);
      }
    };
  }

  function resolveStorage() {
    if (state.storage) return state.storage;
    try {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.session) {
        return chrome.storage.session;
      }
    } catch (_) {
      /* not an extension context */
    }
    if (!state.memory) state.memory = memoryArea();
    return state.memory;
  }

  function subtle() {
    const c = root.crypto;
    if (!c || !c.subtle) throw new Error('vault: WebCrypto subtle is unavailable');
    return c.subtle;
  }

  function randomBytes(length) {
    const bytes = new Uint8Array(length);
    root.crypto.getRandomValues(bytes);
    return bytes;
  }

  function toBase64(bytes) {
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }

  function fromBase64(value) {
    const binary = atob(String(value || ''));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }

  function toHex(bytes) {
    let out = '';
    for (const byte of bytes) out += byte.toString(16).padStart(2, '0');
    return out;
  }

  function encoder() {
    return new TextEncoder();
  }

  function withLock(fn) {
    const run = state.lock.then(fn, fn);
    state.lock = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  function keyFor(storage) {
    if (state.keyPromise) return state.keyPromise;
    state.keyPromise = (async () => {
      const keyName = state.namespace + ':key';
      const data = await storage.get(keyName);
      let stored = data && data[keyName];
      if (!stored) {
        stored = toBase64(randomBytes(32));
        await storage.set({ [keyName]: stored });
      }
      const raw = fromBase64(stored);
      if (raw.length !== 32) throw new Error('vault: stored key has an unexpected length');
      return subtle().importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
    })().catch((err) => {
      state.keyPromise = null;
      throw err;
    });
    return state.keyPromise;
  }

  async function readItems(storage) {
    const name = state.namespace + ':items';
    const data = await storage.get(name);
    const value = data && data[name];
    return value && typeof value === 'object' ? value : {};
  }

  async function writeItems(storage, items) {
    await storage.set({ [state.namespace + ':items']: items });
  }

  function isAvailable() {
    try {
      return !!(root.crypto && root.crypto.subtle && root.crypto.getRandomValues);
    } catch (_) {
      return false;
    }
  }

  /** Encrypt `value` and return an opaque token. The value never leaves here. */
  async function put(value, tag) {
    if (value == null) throw new Error('vault.put: value is required');
    const plaintext = typeof value === 'string' ? value : String(value);
    const storage = resolveStorage();
    const key = await keyFor(storage);

    return withLock(async () => {
      const items = await readItems(storage);
      if (Object.keys(items).length >= state.maxEntries) {
        // Drop the oldest entry so an unbounded prompt stream cannot grow the
        // vault without limit.
        let oldest = null;
        for (const [token, item] of Object.entries(items)) {
          if (!oldest || (item.createdAt || 0) < (items[oldest].createdAt || 0)) oldest = token;
        }
        if (oldest) delete items[oldest];
      }

      let token = 'PVT-' + toHex(randomBytes(6));
      while (items[token]) token = 'PVT-' + toHex(randomBytes(6));

      const iv = randomBytes(12);
      const ciphertext = await subtle().encrypt(
        { name: 'AES-GCM', iv, additionalData: encoder().encode(token) },
        key,
        encoder().encode(plaintext)
      );

      items[token] = {
        v: ITEM_VERSION,
        tag: typeof tag === 'string' ? tag.slice(0, 64) : 'value',
        createdAt: Date.now(),
        iv: toBase64(iv),
        ct: toBase64(new Uint8Array(ciphertext))
      };
      await writeItems(storage, items);
      return token;
    });
  }

  /** Decrypt a token. Returns null for unknown or malformed tokens. */
  async function get(token) {
    if (typeof token !== 'string' || !TOKEN_PATTERN.test(token)) return null;
    const storage = resolveStorage();
    const items = await readItems(storage);
    const item = items[token];
    if (!item || item.v !== ITEM_VERSION) return null;
    const key = await keyFor(storage);
    try {
      const plaintext = await subtle().decrypt(
        {
          name: 'AES-GCM',
          iv: fromBase64(item.iv),
          additionalData: encoder().encode(token)
        },
        key,
        fromBase64(item.ct)
      );
      return new TextDecoder().decode(plaintext);
    } catch (_) {
      // Wrong key (session rotated) or tampered ciphertext: fail closed.
      return null;
    }
  }

  async function list() {
    const storage = resolveStorage();
    const items = await readItems(storage);
    return Object.entries(items)
      .map(([token, item]) => ({
        token,
        tag: item && item.tag ? item.tag : 'value',
        createdAt: item && item.createdAt ? item.createdAt : 0
      }))
      .sort((a, b) => b.createdAt - a.createdAt);
  }

  async function count() {
    return (await list()).length;
  }

  async function clear() {
    return withLock(async () => {
      const storage = resolveStorage();
      const names = [state.namespace + ':items', state.namespace + ':key'];
      if (typeof storage.remove === 'function') {
        // Remove one key at a time: chrome.storage accepts arrays, minimal
        // in-memory adapters may not, and a silent no-op here would keep secrets.
        for (const name of names) await storage.remove(name);
      } else {
        await storage.set({ [names[0]]: {}, [names[1]]: '' });
      }
      state.keyPromise = null;
    });
  }

  /** Test/embedding hook: inject a storage area and namespace. */
  function configure(options) {
    const opts = options || {};
    if (opts.storage !== undefined) state.storage = opts.storage;
    if (typeof opts.namespace === 'string' && opts.namespace) state.namespace = opts.namespace;
    if (Number.isFinite(opts.maxEntries) && opts.maxEntries > 0) {
      state.maxEntries = Math.trunc(opts.maxEntries);
    }
    if (opts.resetKey) state.keyPromise = null;
  }

  PV.vault = {
    TOKEN_PATTERN,
    isAvailable,
    configure,
    put,
    get,
    list,
    count,
    clear
  };
})(typeof self !== 'undefined' ? self : globalThis);
