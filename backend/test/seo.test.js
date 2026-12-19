const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');

const app = require('../src/app');
const { renderArticlePage } = require('../src/services/ssr');
const { buildHomeFallbackHtml, injectSpaSeo } = require('../src/controllers/ssrController');

describe('Technical SEO & Crawlability', () => {
  it('handles HEAD / without returning 404', async () => {
    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    try {
      const res = await fetch(`http://127.0.0.1:${port}/`, { method: 'HEAD' });
      assert.notEqual(res.status, 404);
      assert.ok([200, 503].includes(res.status), `expected 200 or 503, got ${res.status}`);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('renders valid policy links and Taja News Suddi publisher schema in SSR articles', () => {
    const html = renderArticlePage(
      {
        id: 'art-seo',
        slug: 'karnataka-seo-test',
        headline: 'Karnataka News Headline',
        summary: 'Summary of story',
        content: '<p>Full story body</p>',
        author_name: 'Desk',
        category_slug: 'karnataka',
        category_name_en: 'Karnataka',
        category_name_kn: 'ಕರ್ನಾಟಕ',
        alternates: [],
        related: [],
        tags: [],
      },
      { lang: 'en', base: 'https://tajanewssuddi.in', categories: [], trending: [], latest: [] }
    );

    assert.ok(!html.includes('/policies/'), 'SSR must not emit broken /policies/* links');
    assert.ok(html.includes('/editorial-policy'));
    assert.ok(html.includes('/privacy-policy'));
    assert.ok(html.includes('/corrections'));
    assert.ok(html.includes('"Taja News Suddi"'));
    assert.ok(html.includes('https://tajanewssuddi.in/static/logo.png'), 'publisher logo must use raster PNG');
    assert.ok(!html.includes('"logo":{"@type":"ImageObject","url":"https://tajanewssuddi.in/static/logo.svg"}'));
  });

  it('replaces generic Super Admin author with Taja News Suddi Desk organization in JSON-LD', () => {
    const html = renderArticlePage(
      {
        id: 'art-author',
        slug: 'karnataka-author-test',
        headline: 'Author Schema Test',
        summary: 'Summary',
        content: '<p>Body</p>',
        author_name: 'Super Admin',
        category_slug: 'karnataka',
        category_name_en: 'Karnataka',
        category_name_kn: 'ಕರ್ನಾಟಕ',
        alternates: [],
        related: [],
        tags: [],
      },
      { lang: 'en', base: 'https://tajanewssuddi.in', categories: [], trending: [], latest: [] }
    );
    const ldMatch = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    assert.ok(ldMatch);
    const parsed = JSON.parse(ldMatch[1]);
    assert.equal(parsed.author['@type'], 'Organization');
    assert.equal(parsed.author.name, 'Taja News Suddi Desk');
  });

  it('ships valid raster PNG logo at backend/public/logo.png', () => {
    const logoPath = path.join(__dirname, '../public/logo.png');
    assert.ok(fs.existsSync(logoPath), 'backend/public/logo.png must exist');
    const buf = fs.readFileSync(logoPath);
    assert.equal(buf[0], 0x89);
    assert.equal(buf[1], 0x50);
    assert.equal(buf[2], 0x4e);
    assert.equal(buf[3], 0x47);
  });

  it('injects per-route title, description, canonical, og:url, and fallback HTML', () => {
    const template = fs.readFileSync(path.join(__dirname, '../../frontend/index.html'), 'utf8');
    const out = injectSpaSeo(template, {
      title: 'Latest News · Taja News Suddi',
      description: 'Latest stories description',
      canonical: 'https://tajanewssuddi.in/latest',
      bodyHtml: '<h1>Latest News</h1>',
    });
    assert.ok(out.includes('<title>Latest News · Taja News Suddi</title>'));
    assert.ok(out.includes('<meta name="description" content="Latest stories description" />'));
    assert.ok(out.includes('<link rel="canonical" href="https://tajanewssuddi.in/latest" />'));
    assert.ok(out.includes('<meta property="og:url" content="https://tajanewssuddi.in/latest" />'));
    assert.ok(out.includes('<div id="root"><h1>Latest News</h1></div>'));
  });

  it('returns HTTP 404 with noindex for unknown routes instead of Soft 404', async () => {
    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    try {
      const res = await fetch(`http://127.0.0.1:${port}/nonexistent-seo-route-check`);
      assert.equal(res.status, 404);
      const body = await res.text();
      assert.ok(body.includes('noindex, follow'));
      assert.equal((body.match(/name="robots"/g) || []).length, 1);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('contains canonical tag and WebSite + NewsMediaOrganization JSON-LD in frontend/index.html', () => {
    const html = fs.readFileSync(path.join(__dirname, '../../frontend/index.html'), 'utf8');
    assert.ok(html.includes('<link rel="canonical" href="https://tajanewssuddi.in/" />'));
    const ldMatch = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    assert.ok(ldMatch, 'JSON-LD script block must exist in index.html');
    const parsed = JSON.parse(ldMatch[1]);
    assert.equal(parsed['@graph'][0]['@type'], 'WebSite');
    assert.equal(parsed['@graph'][0].name, 'Taja News Suddi');
    assert.equal(parsed['@graph'][1]['@type'], 'NewsMediaOrganization');
  });

  it('renders semantic SSR homepage fallback markup with headlines, categories, and districts', () => {
    const html = buildHomeFallbackHtml({
      knStories: [
        { url: '/kn/news/puttur-news', headline: 'ಪುತ್ತೂರು ಸುದ್ದಿ <test>', summary: 'ವಿವರ ಸಾರಾಂಶ' },
      ],
      enStories: [
        { url: '/en/news/bengaluru-news', headline: 'Bengaluru Update', summary: 'Summary line' },
      ],
      categories: [{ slug: 'karnataka', name: 'ಕರ್ನಾಟಕ' }],
      districts: [{ slug: 'dakshina-kannada', name: 'ದಕ್ಷಿಣ ಕನ್ನಡ' }],
    });

    assert.ok(html.includes('<h1>Taja News Suddi'));
    assert.ok(html.includes('href="/kn/news/puttur-news"'));
    assert.ok(html.includes('ಪುತ್ತೂರು ಸುದ್ದಿ &lt;test&gt;'));
    assert.ok(html.includes('href="/en/news/bengaluru-news"'));
    assert.ok(html.includes('href="/category/karnataka"'));
    assert.ok(html.includes('href="/district/dakshina-kannada"'));
    assert.ok(html.includes('href="/latest"'));
  });

  it('allows Googlebot access to /api/v1/public/ and /api/v1/images/ in robots.txt', async () => {
    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    try {
      const res = await fetch(`http://127.0.0.1:${port}/robots.txt`);
      assert.equal(res.status, 200);
      assert.ok((res.headers.get('content-type') || '').includes('text/plain'));
      const body = await res.text();
      assert.ok(body.includes('Allow: /api/v1/public/'));
      assert.ok(body.includes('Allow: /api/v1/images/'));
      assert.ok(body.includes('Disallow: /api/'));
      assert.ok(body.includes('/sitemap.xml'));
      assert.ok(body.includes('/news-sitemap.xml'));
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
