// Private S3-compatible bucket (Neon Object Storage, R2, S3...) holding the certificate PDFs.
// The bucket stays private: files only reach the browser through api/certificates/file.ts,
// after it has checked the row belongs to the signed-in email.
//
// Env: AWS_ENDPOINT_URL_S3, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_REGION, S3_BUCKET.

import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import type { Readable } from 'node:stream';

let client: S3Client | undefined;

function getClient(): S3Client {
  if (client) return client;
  const endpoint = process.env.AWS_ENDPOINT_URL_S3;
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID;
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY;
  if (!process.env.S3_BUCKET || !accessKeyId || !secretAccessKey) {
    throw new Error('Certificate storage is not configured (S3_BUCKET / AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY).');
  }
  client = new S3Client({
    region: process.env.AWS_REGION || 'us-east-2',
    endpoint: endpoint || undefined,
    // Neon Object Storage is path-style (endpoint/bucket/key) only.
    forcePathStyle: Boolean(endpoint),
    credentials: { accessKeyId, secretAccessKey },
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  });
  return client;
}

/** { stream, length } for the object at `key`, or null when that key does not exist. */
export async function getFile(key: string): Promise<{ stream: Readable; length?: number } | null> {
  try {
    const out = await getClient().send(new GetObjectCommand({ Bucket: process.env.S3_BUCKET, Key: key }));
    return { stream: out.Body as Readable, length: out.ContentLength };
  } catch (err) {
    const e = err as { name?: string; $metadata?: { httpStatusCode?: number } };
    console.error(`[certificates] storage read failed: bucket="${process.env.S3_BUCKET}" key="${key}" code=${e.name} status=${e.$metadata?.httpStatusCode}`);
    // Only a missing key is "not found". A wrong bucket or bad credentials must surface as a 500.
    if (e.name === 'NoSuchKey') return null;
    throw err;
  }
}
