# Who writes the cortes

**Short version:** a deterministic engine chooses the stories and cleans their headlines. A free-tier model, if one
answers, only rewrites those headlines in Spanish, and each rewrite is checked against its original. With no model,
the published headlines go out as they are, in Spanish or English. Nothing depends on a paid service.

## The pipeline

1. **Choose** (`plan.ts` `pickHeadlines`, `pickAlcance`, `pickSection`), deterministic: most outlets first, then a
   plain statement ahead of a question or a quote, then the edition's score. One per outlet. Never what
   `headline.ts` says isn't news (roundups, recipes, sponsored posts), never a banned word.
2. **Clean** (`headline.ts`), deterministic: take off the site's name, "LIVE:", episode numbers and stray
   typography, and shorten at a clause boundary. It never translates and never adds anything.
3. **Write** (`write.ts` + `llm.ts`), optional: the chosen headlines go to the first provider that answers:
   Groq gpt-oss-120b → Groq qwen3.8-27b → Cloudflare gpt-oss-120b → Cloudflare llama-3.3-70b, each with its own
   timeout. Each rewrite must keep the original's numbers, keep at least one of its names, stay calm (no question
   or exclamation marks, none of the banned words), fit the length, and end up in Spanish. A rewrite that fails keeps
   its published headline, and the review message says which one and why.
4. **Compose** (`plan.ts` `socialText`, `instagramText`), deterministic templates for X, Threads and Instagram.
   Outlets and links always come from our data.

Keys: `GROQ_CLOUD`, `CLOUDFLARE_WORKER_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. Any of them can be missing.

## Why the models don't choose (evaluation, 4 Dec 2026)

Same day's house edition (34 stories), four jobs (matutina 3, sobremesa 5, section 3, Alcance 1), four models,
two modes: *choose and write*, and *write only*, with the engine choosing.

| Finding | Choose and write | Write only |
|---|---|---|
| Story choice | Inconsistent: each model picked a different set. Two of four put a hot-chocolate recipe in La sobremesa; one dropped the three-outlet story (Bolton) from La matutina | Same as the engine's, every time |
| Outlets | One headline came back with no outlet (a board the rules exclude) | Always ours |
| Faithfulness | No invented numbers detected | gpt-oss-120b and Qwen were faithful. Llama turned "six" into "6" (caught) and over-shortened ("Humbe sobre gira y resiliencia") |
| Value | Translation | Translation: "John Bolton sentenciado a seis meses de prisión por manejo indebido de información clasificada" reads better for a Mexican reader than the English original |
| Speed | Groq 0.7–2.5 s, Cloudflare 1.5–7 s | Groq 0.3–1.2 s, Cloudflare 0.5–10 s |

**Conclusion:** what a model adds is translation and some tightening; what it costs, when it chooses, is
consistency and the house rules. So it writes and doesn't choose. Prose (the lines around the headlines) stays
in templates: the evaluation found nothing a model added there that was worth a risk to the facts.

The evaluation script and its output are not in the repo; to repeat it, run `pickHeadlines` and `writeHeadlines`
over a day's edition with each provider alone (`writeHeadlines(items, { list: [provider] })`).
