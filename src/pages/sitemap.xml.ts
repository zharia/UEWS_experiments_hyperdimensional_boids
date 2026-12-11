import { getCollection } from 'astro:content';

const site = 'https://zharia.github.io';

export async function GET() {
  const base = import.meta.env.BASE_URL;
  const entries = await getCollection('research');
  const paths = [
    base,
    base + 'about/',
    base + 'architecture/',
    base + 'research/',
    ...entries.filter(entry => entry.id !== 'README').map(entry => base + 'research/' + entry.id + '/'),
  ];
  const urls = paths.map(path => `  <url><loc>${new URL(path, site).href}</loc></url>`).join('\n');
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
  return new Response(xml, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
}
