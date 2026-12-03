// Adds certificates: uploads the PDF to the private bucket and saves a row in the Neon
// `certificate` table (event_name, email, certificate_path).
//
//   One person:  node --env-file=.env scripts/addCertificate.mjs name@vitstudent.ac.in ./cert.pdf [EventName]
//   A folder:    node --env-file=.env scripts/addCertificate.mjs --dir ./certs [EventName]
//                (every file must be named <email>.pdf)
//   Already uploaded to the bucket yourself? Only save the row:
//                node --env-file=.env scripts/addCertificate.mjs --link name@vitstudent.ac.in "exact/key.pdf" [EventName]
//
// Files land at  <event-name>/<email>.pdf  and that key is what is stored in certificate_path.
// Running it again for the same email + event replaces the file and the row.
// Needs DATABASE_URL and the AWS_* / S3_BUCKET variables from .env.
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DEFAULT_EVENT = 'AEROVATE';
const slug = v => v.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'event';

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL_POOLED || process.env.DATABASE_URL, max: 1 });
let s3;
const getS3 = () => (s3 ??= new S3Client({
  region: process.env.AWS_REGION || 'us-east-2',
  endpoint: process.env.AWS_ENDPOINT_URL_S3 || undefined,
  forcePathStyle: Boolean(process.env.AWS_ENDPOINT_URL_S3),
  credentials: { accessKeyId: process.env.AWS_ACCESS_KEY_ID, secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY },
  requestChecksumCalculation: 'WHEN_REQUIRED',
  responseChecksumValidation: 'WHEN_REQUIRED',
}));

const cleanEmail = email => {
  const e = email.trim().toLowerCase();
  if (!EMAIL_RE.test(e)) throw new Error(`"${email}" is not a valid email`);
  return e;
};

const saveRow = (email, eventName, key) => pool.query(
  `INSERT INTO certificate (event_name, email, certificate_path) VALUES ($1, $2, $3)
   ON CONFLICT (LOWER(email), event_name)
   DO UPDATE SET certificate_path = EXCLUDED.certificate_path, issued_at = NOW()`,
  [eventName, email, key.trim()],
);

async function upload(email, filePath, eventName) {
  const e = cleanEmail(email);
  const pdf = fs.readFileSync(filePath);
  if (pdf.subarray(0, 4).toString() !== '%PDF') throw new Error(`${filePath} is not a PDF`);
  const key = `${slug(eventName)}/${e}.pdf`;
  await getS3().send(new PutObjectCommand({ Bucket: process.env.S3_BUCKET, Key: key, Body: pdf, ContentType: 'application/pdf' }));
  await saveRow(e, eventName, key);
  console.log(`  saved  ${e}  ->  ${key}`);
}

const args = process.argv.slice(2);
try {
  if (args[0] === '--dir') {
    const [, dir, eventName = DEFAULT_EVENT] = args;
    if (!dir) throw new Error('Usage: addCertificate.mjs --dir <folder> [EventName]');
    const files = fs.readdirSync(dir).filter(f => f.toLowerCase().endsWith('.pdf'));
    let ok = 0;
    for (const f of files) {
      try { await upload(f.slice(0, -4), path.join(dir, f), eventName); ok += 1; }
      catch (err) { console.error(`  skipped ${f}: ${err.message}`); }
    }
    console.log(`Done: ${ok}/${files.length} certificates saved.`);
  } else if (args[0] === '--link') {
    const [, email, key, eventName = DEFAULT_EVENT] = args;
    if (!email || !key) throw new Error('Usage: addCertificate.mjs --link <email> <bucket-key> [EventName]');
    const e = cleanEmail(email);
    await saveRow(e, eventName, key);
    console.log(`  linked ${e}  ->  ${key}`);
  } else {
    const [email, file, eventName = DEFAULT_EVENT] = args;
    if (!email || !file) throw new Error('Usage: addCertificate.mjs <email> <pdf> [EventName]');
    await upload(email, file, eventName);
  }
} catch (err) {
  console.error('Error:', err.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
