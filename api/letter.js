// Snapletter: stores a sealed letter (card image + note) and hands it back by id.
// Needs a Vercel Blob store connected to the project (it sets BLOB_READ_WRITE_TOKEN).
import { put, get } from '@vercel/blob';
import { randomBytes } from 'node:crypto';

const ID = /^[A-Za-z0-9_-]{10,32}$/;
const IMG = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/;
const MAX_IMG = 2_500_000;          // ~1.8 MB of JPEG
const ACCESS = ['private']; // this project's Blob store is private: letters open only through their link

const clip = (v, n) => String(v ?? '').slice(0, n);

async function save(path, body) {
  let last;
  for (const access of ACCESS) {
    try {
      return await put(path, body, { access, contentType: 'application/json', addRandomSuffix: false });
    } catch (e) { last = e; }
  }
  throw last;
}

async function load(path) {
  for (const access of ACCESS) {
    try {
      const r = await get(path, { access });
      if (r && r.stream) return await new Response(r.stream).text();
    } catch (e) { /* try the other access mode */ }
  }
  return null;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method === 'POST') {
      const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
      const img = String(b.img || '');
      if (img.length > MAX_IMG || !IMG.test(img)) return res.status(400).json({ error: 'bad image' });
      const msg = clip(b.msg, 600);
      if (!msg.trim()) return res.status(400).json({ error: 'empty letter' });
      const letter = { v: 1, img, msg, to: clip(b.to, 40), from: clip(b.from, 40), date: clip(b.date, 20), created: Date.now() };
      const id = randomBytes(9).toString('base64url'); // 12 chars, unguessable
      await save(`letters/${id}.json`, JSON.stringify(letter));
      return res.status(200).json({ id });
    }
    if (req.method === 'GET') {
      const id = String(req.query.id || '');
      if (!ID.test(id)) return res.status(400).json({ error: 'bad id' });
      const text = await load(`letters/${id}.json`);
      if (!text) return res.status(404).json({ error: 'not found' });
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'private, max-age=600');
      return res.status(200).send(text);
    }
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'method not allowed' });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: 'server error' });
  }
}
