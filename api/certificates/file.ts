// GET /api/certificates/file?id=<n>  (Authorization: Bearer <Neon Auth token>)  ->  the PDF
// Only returned when the certificate belongs to the signed-in email.
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getPool, rateLimited } from '../_lib/teamFormation.js';
import { requireNeonUser } from '../_lib/neonAuth.js';
import { getFile } from '../_lib/certificateStorage.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ success: false, error: 'Method not allowed.' });
  }
  if (rateLimited(req, 'certificate-file', 60, 60_000)) {
    return res.status(429).json({ success: false, error: 'Too many requests. Please slow down.' });
  }
  const user = await requireNeonUser(req, res);
  if (!user) return;

  // Read from the URL so it works under both Vercel and the local dev API middleware.
  const id = Number.parseInt(new URL(req.url ?? '', 'http://localhost').searchParams.get('id') ?? '', 10);
  if (!Number.isInteger(id)) return res.status(404).json({ success: false, error: 'Certificate not found.' });

  try {
    // The email condition keeps one person from fetching another's file; the bucket key always
    // comes from this row, never from the request.
    const { rows } = await getPool().query<{ certificate_path: string }>(
      'SELECT certificate_path FROM certificate WHERE id = $1 AND LOWER(email) = $2',
      [id, user.email],
    );
    if (!rows.length) return res.status(404).json({ success: false, error: 'Certificate not found.' });

    const file = await getFile(rows[0].certificate_path);
    if (!file) return res.status(404).json({ success: false, error: 'Certificate file not found.' });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Cache-Control', 'private, no-store');
    if (file.length) res.setHeader('Content-Length', String(file.length));
    file.stream.on('error', err => {
      console.error('[certificates] stream failed:', err.message);
      res.destroy(err);
    });
    file.stream.pipe(res);
  } catch (err) {
    console.error('[certificates] file failed:', (err as Error).message);
    return res.status(500).json({ success: false, error: 'Could not load that certificate.' });
  }
}
