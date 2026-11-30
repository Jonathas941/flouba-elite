/**
 * Trading backend placeholder.
 *
 * The external trading server is not connected, so any screen that used to call
 * it through a backend function now gets a plain "not connected" answer and
 * keeps its existing empty state. Replace the body when a backend exists.
 */
export async function invokeTrading() {
  return { data: { ok: false, error: "Trading backend not connected." } };
}

export default invokeTrading;