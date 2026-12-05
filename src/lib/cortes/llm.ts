// The writers Panfleto can ask, in order: free tiers first, each with its own timeout, the next one tried when one
// fails, times out or answers something unusable. No provider is required: with none configured (or all down) the
// cortes are written by the deterministic engine (headline.ts), which always works.
//
// Groq (GROQ_CLOUD) and Cloudflare Workers AI (CLOUDFLARE_WORKER_API_TOKEN + CLOUDFLARE_ACCOUNT_ID) both speak the
// OpenAI chat-completions dialect, so one function calls either.

export type Provider = { label: string; model: string; url: string; token: string; extra?: Record<string, unknown> }
export type Answer = { content: string; ms: number; provider: string }

export const providers = (env: Record<string, string | undefined> = process.env): Provider[] => {
  const list: Provider[] = []
  const groq = env.GROQ_CLOUD?.trim()
  const cfToken = env.CLOUDFLARE_WORKER_API_TOKEN?.trim()
  const cfAccount = env.CLOUDFLARE_ACCOUNT_ID?.trim()
  if (groq) {
    list.push({
      extra: { reasoning_effort: 'low' }, label: 'groq/gpt-oss-120b', model: 'openai/gpt-oss-120b', token: groq,
      url: 'https://api.groq.com/openai/v1/chat/completions',
    })
  }
  if (cfToken && cfAccount) {
    const url = `https://api.cloudflare.com/client/v4/accounts/${cfAccount}/ai/v1/chat/completions`
    list.push({ extra: { reasoning_effort: 'low' }, label: 'cloudflare/gpt-oss-120b', model: '@cf/openai/gpt-oss-120b', token: cfToken, url })
    list.push({ label: 'cloudflare/llama-3.3-70b', model: '@cf/meta/llama-3.3-70b-instruct-fp8-fast', token: cfToken, url })
  }
  if (groq) {
    list.push({ label: 'groq/qwen3.8-27b', model: 'qwen/qwen3.8-27b', token: groq, url: 'https://api.groq.com/openai/v1/chat/completions' })
  }
  return list
}

export const ask = async (
  provider: Provider,
  messages: Array<{ content: string; role: 'system' | 'user' }>,
  { maxTokens = 3000, timeoutMs = 25_000 } = {},
): Promise<Answer> => {
  const started = Date.now()
  const response = await fetch(provider.url, {
    body: JSON.stringify({ max_tokens: maxTokens, messages, model: provider.model, temperature: 0.3, ...provider.extra }),
    cache: 'no-store',
    headers: { Authorization: `Bearer ${provider.token}`, 'Content-Type': 'application/json' },
    method: 'POST',
    signal: AbortSignal.timeout(timeoutMs),
  })
  if (!response.ok) throw new Error(`${provider.label} ${response.status}`)
  const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> }
  const content = data.choices?.[0]?.message?.content || ''
  if (!content.trim()) throw new Error(`${provider.label} empty`)
  return { content, ms: Date.now() - started, provider: provider.label }
}

// The first provider whose answer `accept` takes. `accept` validates (and may transform) the content; a provider
// whose answer it refuses counts as failed, and the next is asked.
export const firstGood = async <T>(
  messages: Array<{ content: string; role: 'system' | 'user' }>,
  accept: (content: string) => null | T,
  { list = providers(), log = console.warn } = {},
): Promise<{ provider: string; value: T } | null> => {
  for (const provider of list) {
    try {
      const answer = await ask(provider, messages)
      const value = accept(answer.content)
      if (value !== null) return { provider: answer.provider, value }
      log('[cortes] unusable answer', { provider: provider.label })
    } catch (error) {
      log('[cortes] writer failed', { message: String(error), provider: provider.label })
    }
  }
  return null
}
