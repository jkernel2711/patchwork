// The only thing Patchwork talks to: Ollama on this machine.
const BASE = 'http://127.0.0.1:11434';
const fail = m => { throw Object.assign(new Error(m), { user: true }); };

export async function models() {
  try {
    const r = await fetch(BASE + '/api/tags', { signal: AbortSignal.timeout(3000) });
    return (await r.json()).models.map(m => ({ name: m.name, size: m.size, embed: /embed/i.test(m.name) }));
  } catch { return null; }
}

/** Streams one reply. onDelta gets { text } or { thinking } pieces as they arrive. */
export async function chat({ model, messages, tools, think = false, options, signal, onDelta }) {
  let r;
  try { r = await fetch(BASE + '/api/chat', { method: 'POST', signal, body: JSON.stringify({ model, messages, tools, think, stream: true, keep_alive: '10m', options }) }); }
  catch (e) { if (signal?.aborted) throw e; fail('Ollama is not running. Open it, then try again.'); }
  if (!r.ok) {
    const error = (await r.json().catch(() => ({}))).error || r.statusText;
    if (think && /think/i.test(error)) return chat({ model, messages, tools, options, signal, onDelta });
    fail('Ollama said: ' + error);
  }
  const out = { text: '', thinking: '', calls: [], tokens: 0, prompt: 0, cut: false };
  let buf = ''; const dec = new TextDecoder();
  for await (const part of r.body) {
    buf += dec.decode(part, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!line) continue;
      const m = JSON.parse(line); if (m.error) fail('Ollama said: ' + m.error);
      if (m.message?.thinking) { out.thinking += m.message.thinking; onDelta?.({ thinking: m.message.thinking }); }
      if (m.message?.content) { out.text += m.message.content; onDelta?.({ text: m.message.content }); }
      if (m.message?.tool_calls) out.calls.push(...m.message.tool_calls);
      if (m.done) { out.tokens = m.eval_count || 0; out.prompt = m.prompt_eval_count || 0; out.cut = m.done_reason === 'length'; }
    }
  }
  return out;
}

export async function embed(model, input, signal) {
  const r = await fetch(BASE + '/api/embed', { method: 'POST', signal, body: JSON.stringify({ model, input, truncate: true, keep_alive: '10m' }) });
  if (!r.ok) throw new Error('embedding failed');
  return (await r.json()).embeddings;
}
