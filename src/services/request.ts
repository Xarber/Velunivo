import {diagnostic} from '../core/diagnosticEvents';
/** React Native's AbortSignal has no static timeout method. Keep cancellation portable. */
export async function requestJson(url: string, options: RequestInit = {}, timeoutMs = 25000) {
  const started = Date.now();
  let endpoint = 'unknown';
  try {
    const u = new URL(url);
    endpoint = u.hostname + u.pathname;
  } catch {}
  diagnostic('network', 'request', {endpoint});
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (options.signal?.aborted) cancel();
  else options.signal?.addEventListener('abort', cancel, {once: true});
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {...options, signal: controller.signal});
    const body = await response.json().catch(() => {
      // A busy provider or an offline gateway can serve an HTML page. Preserve
      // the HTTP status, but never render or log the document or parser output.
      if (!response.ok) return {};
      throw new Error('Public routing service unavailable');
    });
    diagnostic('network', 'response', {endpoint, status: response.status, elapsedMs: Date.now() - started});
    return {response, body};
  } catch (error) {
    diagnostic('network', 'error', {
      endpoint,
      elapsedMs: Date.now() - started,
      kind: controller.signal.aborted ? 'cancelled' : error instanceof Error ? error.name : 'Request failed',
    });
    throw error;
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', cancel);
  }
}
