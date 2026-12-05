import { readFile } from 'node:fs/promises'
import path from 'node:path'

import { seasonFor } from '@/lib/season'

// The season's Panflo as a data URI, for what Satori draws (share cards, slides, reels); null out of season. Read from
// src/assets because public/ is not on a function's disk. A missing file only leaves the mark out.
export const seasonalMark = async (now?: number): Promise<null | string> => {
  const season = seasonFor(now)
  if (!season) return null
  try {
    const file = await readFile(path.join(process.cwd(), 'src/assets/seasonal', `${season}.png`))
    return `data:image/png;base64,${file.toString('base64')}`
  } catch (error) {
    console.error('[season] no mark', { message: String(error), season })
    return null
  }
}
