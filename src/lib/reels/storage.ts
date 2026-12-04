import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'

// Reels live in the site's media bucket (the same S3 settings as Payload's media), under reels/. The bucket is
// private; /cortes/<id>/reel.mp4 reads it for whoever may see the corte.
let client: null | S3Client = null

const bucket = () => process.env.S3_BUCKET?.trim() || ''
export const reelStorageReady = () => Boolean(bucket() && process.env.S3_ACCESS_KEY_ID && process.env.S3_SECRET_ACCESS_KEY)

const s3 = () =>
  (client ??= new S3Client({
    credentials: {
      accessKeyId: process.env.S3_ACCESS_KEY_ID || '',
      secretAccessKey: process.env.S3_SECRET_ACCESS_KEY || '',
    },
    endpoint: process.env.S3_ENDPOINT,
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE !== 'false',
    region: process.env.S3_REGION || 'auto',
  }))

export const reelKey = (corteId: string, hash: string) => `reels/${corteId}-${hash}.mp4`

export const putReel = async (key: string, body: Buffer) => {
  await s3().send(
    new PutObjectCommand({ Body: body, Bucket: bucket(), CacheControl: 'public, max-age=31536000, immutable', ContentType: 'video/mp4', Key: key }),
  )
}

export const getReel = async (key: string): Promise<Uint8Array | null> => {
  try {
    const object = await s3().send(new GetObjectCommand({ Bucket: bucket(), Key: key }))
    return object.Body ? await object.Body.transformToByteArray() : null
  } catch (error) {
    if ((error as { name?: string }).name === 'NoSuchKey') return null
    throw error
  }
}
