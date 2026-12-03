export const escapeXml = (value: string) =>
  value.replace(/[<>&"']/g, (c) => ({ '"': '&quot;', '&': '&amp;', "'": '&apos;', '<': '&lt;', '>': '&gt;' })[c] || c)

export const xmlResponse = (body: string, type: string) =>
  new Response(`<?xml version="1.0" encoding="UTF-8"?>\n${body}`, {
    headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600', 'Content-Type': `${type}; charset=utf-8` },
  })
