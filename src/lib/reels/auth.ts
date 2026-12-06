import { timingSafeEqual } from 'node:crypto'

// The VM's reel job calls /cortes/reels/* with `Authorization: Bearer $REELS_JOB_SECRET` (the same value is in its
// env file on the VM, 0600). A missing, wrong or unset secret is a plain 404, as for tally's connector.
export const reelJobAuthorized = (request: Request): boolean => {
  const secret = process.env.REELS_JOB_SECRET?.trim()
  const header = request.headers.get('authorization')
  if (!secret || secret.length < 32 || !header?.startsWith('Bearer ')) return false
  const given = Buffer.from(header.slice('Bearer '.length).trim())
  const expected = Buffer.from(secret)
  return given.length === expected.length && timingSafeEqual(given, expected)
}
