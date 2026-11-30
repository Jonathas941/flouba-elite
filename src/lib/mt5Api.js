/**
 * Flouba Elite — local trading client.
 *
 * The external trading server (Replit) is not connected yet, so this client no
 * longer reaches any remote host: every call resolves as unavailable and the
 * screens show their "--" placeholders. When a backend exists, wire it here —
 * the exported shape is what every component already uses.
 */
const UNAVAILABLE = { ok: false, status: 503, data: null, error: "Trading backend not connected." };

const call = async () => UNAVAILABLE;

export const mt5Api = {
  connect: () => call(),
  account: () => call(),
  detect: () => call(),
  positions: () => call(),
  status: () => call(),
  robotStart: () => call(),
  forceStart: () => call(),
  reconcile: () => call(),
  robotStop: () => call(),
  robotStatus: () => call(),
  buy: () => call(),
  sell: () => call(),
  close: () => call(),
  closeAll: () => call(),
  history: () => call(),
  quotes: () => call(),
  scannerStatus: () => call(),
  tvFeed: () => call(),
  riskGet: () => call(),
  riskSet: () => call(),
  riskStatus: () => call(),
  riskKill: () => call(),
  riskResume: () => call(),
  telegramSet: () => call(),
  telegramTest: () => call(),
  reprovision: () => call(),
};

export default mt5Api;