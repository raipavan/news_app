const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');

const app = require('../src/app');
const { renderArticlePage } = require('../src/services/ssr');
const { buildHomeFallbackHtml } = require('../src/controllers/ssrController');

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
