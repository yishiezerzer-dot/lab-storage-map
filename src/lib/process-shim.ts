// Ketcher (and a few of its dependencies) read `process.env` like Node code.
// Provide a minimal stand-in in the browser/webview before Ketcher loads.
const g = globalThis as unknown as { process?: { env: Record<string, string> } }
g.process ??= { env: { NODE_ENV: import.meta.env.MODE } }
export {}
