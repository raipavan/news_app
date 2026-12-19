const fs = require('fs');
const path = require('path');
const { query } = require('../db');
const { asyncHandler } = require('../utils/errors');
const {
  getPublicArticleBySlug,
  getPublicCategories,
  getPublicDistricts,
  listCards,
} = require('../services/articleService');
const { activeAds } = require('../services/adService');
const { renderArticlePage, renderNotFound, baseUrl } = require('../services/ssr');
const { loadShareSettings } = require('../services/shareSettingsService');

const DIST_INDEX = path.join(__dirname, '..', '..', '..', 'frontend', 'dist', 'index.html');

const LANGS = ['kn', 'en'];

const ARTICLE_AD_PLACEMENTS = [
  'article_top',
  'home_top',
  'category',
  'article_mid',
  'article_inline_second',
  'article_before_comments',
  'article_bottom',
  'article_sidebar',
  'home_mid',
  'article_sidebar_bottom',
  'global_top',
  'global_bottom',
  'footer',
];

function placementAds(ads, placements, excludeIds = new Set()) {
  for (const placement of placements) {
    const matches = ads.filter((ad) => ad.placement === placement && !excludeIds.has(ad.id));
    if (matches.length) return matches;
  }
  return [];
}

const articlePage = asyncHandler(async (req, res) => {
  const lang = LANGS.includes(req.params.lang) ? req.params.lang : 'en';
  const base = baseUrl(req);
  const [article, categories] = await Promise.all([
    getPublicArticleBySlug(lang, req.params.slug),
    getPublicCategories(lang),
  ]);

  if (!article) {
    res
      .status(404)
      .type('html')
      .send(renderNotFound({ lang, base, categories }));
    return;
  }

  const scope = {
    categorySlug: article.category_slug,
    districtSlug: article.district_slug,
    path: req.path,
  };
  const [latest, trending, breakingArticles, allAds, shareSettings] = await Promise.all([
    listCards({ lang, limit: 6 }),
    listCards({ lang, limit: 6, sort: 'trending' }),
    listCards({ lang, limit: 8, breaking: true }),
    activeAds(ARTICLE_AD_PLACEMENTS, scope),
    loadShareSettings(),
  ]);

  const topAdList = placementAds(allAds, ['article_top', 'home_top', 'category']);
  const usedIds = new Set(topAdList.map((ad) => ad.id));
  const sideAdList = placementAds(allAds, ['article_sidebar', 'home_mid'], usedIds);
  sideAdList.forEach((ad) => usedIds.add(ad.id));
  const midAdList = placementAds(allAds, ['article_mid'], usedIds);
  midAdList.forEach((ad) => usedIds.add(ad.id));
  const inlineSecondAdList = placementAds(allAds, ['article_inline_second'], usedIds);
  inlineSecondAdList.forEach((ad) => usedIds.add(ad.id));
  const beforeCommentsAdList = placementAds(allAds, ['article_before_comments'], usedIds);
  beforeCommentsAdList.forEach((ad) => usedIds.add(ad.id));
  const bottomAdList = placementAds(allAds, ['article_bottom'], usedIds);
  bottomAdList.forEach((ad) => usedIds.add(ad.id));
  const sideBottomAdList = placementAds(allAds, ['article_sidebar_bottom'], usedIds);
  sideBottomAdList.forEach((ad) => usedIds.add(ad.id));
  const footerAdList = placementAds(allAds, ['footer'], usedIds);
  const globalTopAdList = placementAds(allAds, ['global_top']);
  const globalBottomAdList = placementAds(allAds, ['global_bottom']);

  res
    .set('Cache-Control', 'public, max-age=60, s-maxage=600')
    .type('html')
    .send(
      renderArticlePage(article, {
        lang,
        base,
        categories,
        trending,
        latest: breakingArticles.length ? breakingArticles : latest,
        adsTop: topAdList,
        adsMid: midAdList,
        adsInlineSecond: inlineSecondAdList,
        adsBeforeComments: beforeCommentsAdList,
        adsBottom: bottomAdList,
        adsSide: sideAdList,
        adsSideBottom: sideBottomAdList,
        adsGlobalTop: globalTopAdList,
        adsGlobalBottom: globalBottomAdList,
        adsFooter: footerAdList,
        shareSettings,
      })
    );
});

function xmlEscape(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

const sitemap = asyncHandler(async (req, res) => {
  const base = baseUrl(req);
  const { rows } = await query(
    `SELECT a.id, a.updated_at, t.language, t.slug, t.published_at
       FROM articles a
       JOIN article_translations t ON t.article_id = a.id AND t.status = 'published'
      WHERE a.status <> 'archived'
      ORDER BY a.updated_at DESC`
  );
  const stories = new Map();
  for (const row of rows) {
    if (!stories.has(row.id)) {
      stories.set(row.id, { updated_at: row.updated_at, translations: [] });
    }
    stories.get(row.id).translations.push(row);
  }
  const entries = [
    `  <url>\n    <loc>${xmlEscape(`${base}/`)}</loc>\n    <changefreq>hourly</changefreq>\n    <priority>1.0</priority>\n  </url>`,
    `  <url>\n    <loc>${xmlEscape(`${base}/latest`)}</loc>\n    <changefreq>hourly</changefreq>\n    <priority>0.9</priority>\n  </url>`,
  ];
  for (const story of stories.values()) {
    for (const t of story.translations) {
      const loc = `${base}/${t.language}/news/${encodeURIComponent(t.slug)}`;
      const alternates =
        story.translations.length > 1
          ? story.translations
              .map(
                (x) =>
                  `    <xhtml:link rel="alternate" hreflang="${x.language}" href="${xmlEscape(
                    `${base}/${x.language}/news/${encodeURIComponent(x.slug)}`
                  )}" />`
              )
              .join('\n')
          : '';
      const altBlock = alternates ? `\n${alternates}` : '';
      entries.push(
        `  <url>
    <loc>${xmlEscape(loc)}</loc>
    <lastmod>${new Date(story.updated_at).toISOString()}</lastmod>
    <changefreq>daily</changefreq>
    <priority>0.8</priority>${altBlock}
  </url>`
      );
    }
  }
  const [categories, districts] = await Promise.all([
    query('SELECT slug FROM categories WHERE is_active'),
    query('SELECT slug FROM districts ORDER BY name_en'),
  ]);
  for (const cat of categories.rows) {
    entries.push(
      `  <url>\n    <loc>${xmlEscape(`${base}/category/${cat.slug}`)}</loc>\n    <changefreq>daily</changefreq>\n    <priority>0.7</priority>\n  </url>`
    );
  }
  for (const dist of districts.rows) {
    entries.push(
      `  <url>\n    <loc>${xmlEscape(`${base}/district/${dist.slug}`)}</loc>\n    <changefreq>daily</changefreq>\n    <priority>0.6</priority>\n  </url>`
    );
  }
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:xhtml="http://www.w3.org/1999/xhtml">
${entries.join('\n')}
</urlset>`;
  res.type('application/xml').send(xml);
});

const newsSitemap = asyncHandler(async (req, res) => {
  const base = baseUrl(req);
  const { rows } = await query(
    `SELECT t.language, t.slug, t.headline,
            COALESCE(t.published_at, a.published_at, a.updated_at) AS pub_date
       FROM articles a
       JOIN article_translations t ON t.article_id = a.id AND t.status = 'published'
      WHERE a.status <> 'archived'
        AND COALESCE(t.published_at, a.published_at, a.updated_at) >= NOW() - INTERVAL '48 hours'
      ORDER BY COALESCE(t.published_at, a.published_at, a.updated_at) DESC
      LIMIT 1000`
  );
  const entries = rows.map((row) => {
    const loc = `${base}/${row.language}/news/${encodeURIComponent(row.slug)}`;
    const pubDate = new Date(row.pub_date).toISOString();
    return `  <url>
    <loc>${xmlEscape(loc)}</loc>
    <news:news>
      <news:publication>
        <news:name>Taja News Suddi</news:name>
        <news:language>${row.language === 'kn' ? 'kn' : 'en'}</news:language>
      </news:publication>
      <news:publication_date>${xmlEscape(pubDate)}</news:publication_date>
      <news:title>${xmlEscape(row.headline)}</news:title>
    </news:news>
  </url>`;
  });
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">
${entries.join('\n')}
</urlset>`;
  res.type('application/xml').send(xml);
});

const robots = asyncHandler(async (req, res) => {
  const base = baseUrl(req);
  res
    .type('text/plain')
    .send(`User-agent: *
Allow: /
Allow: /api/v1/public/
Allow: /api/v1/images/
Disallow: /api/
Disallow: /dashboard
Disallow: /admin/
Disallow: /login
Disallow: /register

Sitemap: ${base}/sitemap.xml
Sitemap: ${base}/news-sitemap.xml
`);
});

function htmlEscape(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildHomeFallbackHtml({ knStories = [], enStories = [], categories = [], districts = [] } = {}) {
  const allStories = [...knStories, ...enStories];
  const categoryLinks = categories
    .map((c) => `<a href="/category/${encodeURIComponent(c.slug)}">${htmlEscape(c.name)}</a>`)
    .join(' · ');
  const districtLinks = districts
    .map((d) => `<a href="/district/${encodeURIComponent(d.slug)}">${htmlEscape(d.name)}</a>`)
    .join(' · ');
  const storyArticles = allStories
    .map(
      (item) => `<article>
        <h2><a href="${htmlEscape(item.url)}">${htmlEscape(item.headline)}</a></h2>
        ${item.summary ? `<p>${htmlEscape(item.summary)}</p>` : ''}
      </article>`
    )
    .join('\n');

  return `<div class="page"><div class="container">
    <header>
      <h1>Taja News Suddi — ತಾಜಾ ನ್ಯೂಸ್ ಸುದ್ದಿ (Thaja Suddi)</h1>
      <p>Independent Kannada &amp; English news from Bengaluru, Dakshina Kannada, and across Karnataka.</p>
      <nav aria-label="Primary navigation">
        <a href="/latest">Latest News / ಇತ್ತೀಚಿನ ಸುದ್ದಿ</a>
        ${categoryLinks ? ` · ${categoryLinks}` : ''}
      </nav>
    </header>
    <main>
      ${storyArticles || '<p>Verified Karnataka news in Kannada and English.</p>'}
      ${districtLinks ? `<section aria-label="Districts"><h3>Districts</h3><p>${districtLinks}</p></section>` : ''}
    </main>
    <footer>
      <a href="/about">About</a> ·
      <a href="/editorial-policy">Editorial Policy</a> ·
      <a href="/privacy-policy">Privacy Policy</a> ·
      <a href="/terms">Terms</a> ·
      <a href="/corrections">Corrections</a>
    </footer>
  </div></div>`;
}

const POLICY_META = {
  about: {
    title: 'About Taja News Suddi — ತಾಜಾ ನ್ಯೂಸ್ ಸುದ್ದಿ',
    description:
      'Taja News Suddi is an independent digital newsroom publishing verified reporting from Bengaluru and every district of Karnataka in Kannada and English.',
  },
  'editorial-policy': {
    title: 'Editorial Policy · Taja News Suddi',
    description:
      'Editorial standards, verification rules, translation policies, and transparency commitments for Taja News Suddi.',
  },
  'privacy-policy': {
    title: 'Privacy Policy · Taja News Suddi',
    description:
      'How Taja News Suddi collects, uses, and protects reader and contributor data.',
  },
  terms: {
    title: 'Terms of Use · Taja News Suddi',
    description:
      'Terms and conditions governing use of Taja News Suddi and community news submissions.',
  },
  corrections: {
    title: 'Corrections Policy · Taja News Suddi',
    description:
      'How to report errors and how Taja News Suddi reviews and publishes corrections.',
  },
};

function injectSpaSeo(template, { title, description, canonical, bodyHtml }) {
  let html = template;
  if (title) {
    const escapedTitle = htmlEscape(title);
    html = html
      .replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapedTitle}</title>`)
      .replace(
        /<meta property="og:title" content="[^"]*"\s*\/>/i,
        `<meta property="og:title" content="${escapedTitle}" />`
      );
  }
  if (description) {
    const escapedDesc = htmlEscape(description);
    html = html
      .replace(
        /<meta name="description" content="[^"]*"\s*\/>/i,
        `<meta name="description" content="${escapedDesc}" />`
      )
      .replace(
        /<meta property="og:description" content="[^"]*"\s*\/>/i,
        `<meta property="og:description" content="${escapedDesc}" />`
      );
  }
  if (canonical) {
    const escapedCanonical = htmlEscape(canonical);
    html = html
      .replace(
        /<link rel="canonical" href="[^"]*"\s*\/>/i,
        `<link rel="canonical" href="${escapedCanonical}" />`
      )
      .replace(
        /<meta property="og:url" content="[^"]*"\s*\/>/i,
        `<meta property="og:url" content="${escapedCanonical}" />`
      );
  }
  if (bodyHtml) {
    html = html.replace('<div id="root"></div>', `<div id="root">${bodyHtml}</div>`);
  }
  return html;
}

function buildListingFallbackHtml({ heading, intro, stories = [] }) {
  const articles = stories
    .map(
      (item) => `<article>
        <h2><a href="${htmlEscape(item.url)}">${htmlEscape(item.headline)}</a></h2>
        ${item.summary ? `<p>${htmlEscape(item.summary)}</p>` : ''}
      </article>`
    )
    .join('\n');
  return `<div class="page"><div class="container">
    <header>
      <h1>${htmlEscape(heading)}</h1>
      <p>${htmlEscape(intro)}</p>
      <nav aria-label="Primary navigation">
        <a href="/">Home</a> · <a href="/latest">Latest News</a>
      </nav>
    </header>
    <main>
      ${articles || '<p>No stories published yet.</p>'}
    </main>
  </div></div>`;
}

function sendMissingBuild(res) {
  return res
    .status(503)
    .type('text/plain')
    .send('Frontend build not found. Run "npm run build" and restart the server.');
}

const homePage = asyncHandler(async (req, res) => {
  if (!fs.existsSync(DIST_INDEX)) return sendMissingBuild(res);

  const [template, knStories, enStories, categories, districts] = await Promise.all([
    fs.promises.readFile(DIST_INDEX, 'utf8'),
    listCards({ lang: 'kn', limit: 12 }).catch(() => []),
    listCards({ lang: 'en', limit: 6 }).catch(() => []),
    getPublicCategories('kn').catch(() => []),
    getPublicDistricts('kn').catch(() => []),
  ]);

  const fallbackHtml = buildHomeFallbackHtml({ knStories, enStories, categories, districts });
  const html = template.replace('<div id="root"></div>', `<div id="root">${fallbackHtml}</div>`);

  res.set('Cache-Control', 'no-cache');
  res.set('CDN-Cache-Control', 'public, max-age=120, stale-while-revalidate=300, stale-if-error=86400');
  return res.type('html').send(html);
});

const latestPage = asyncHandler(async (req, res) => {
  if (!fs.existsSync(DIST_INDEX)) return sendMissingBuild(res);
  const base = baseUrl(req);
  const [template, knStories, enStories] = await Promise.all([
    fs.promises.readFile(DIST_INDEX, 'utf8'),
    listCards({ lang: 'kn', limit: 12 }).catch(() => []),
    listCards({ lang: 'en', limit: 6 }).catch(() => []),
  ]);
  const title = 'Latest News (ಇತ್ತೀಚಿನ ಸುದ್ದಿ) · Taja News Suddi';
  const description =
    'Read the latest verified Kannada and English news stories from Bengaluru, Dakshina Kannada, and across Karnataka.';
  const canonical = `${base}/latest`;
  const bodyHtml = buildListingFallbackHtml({
    heading: 'Latest News — ಇತ್ತೀಚಿನ ಸುದ್ದಿ',
    intro: description,
    stories: [...knStories, ...enStories],
  });
  res.set('Cache-Control', 'no-cache');
  res.set('CDN-Cache-Control', 'public, max-age=120, stale-while-revalidate=300, stale-if-error=86400');
  return res.type('html').send(injectSpaSeo(template, { title, description, canonical, bodyHtml }));
});

const categoryPage = asyncHandler(async (req, res) => {
  if (!fs.existsSync(DIST_INDEX)) return sendMissingBuild(res);
  const base = baseUrl(req);
  const slug = String(req.params.slug || '');
  const catRes = await query('SELECT slug, name_en, name_kn FROM categories WHERE slug = $1 AND is_active', [slug]).catch(
    () => ({ rows: [] })
  );
  const category = catRes.rows[0];
  if (!category) {
    const categories = await getPublicCategories('en').catch(() => []);
    return res.status(404).type('html').send(renderNotFound({ lang: 'en', base, categories }));
  }
  const [template, knStories, enStories] = await Promise.all([
    fs.promises.readFile(DIST_INDEX, 'utf8'),
    listCards({ lang: 'kn', categorySlug: slug, limit: 12 }).catch(() => []),
    listCards({ lang: 'en', categorySlug: slug, limit: 6 }).catch(() => []),
  ]);
  const title = `${category.name_en} (${category.name_kn}) News · Taja News Suddi`;
  const description = `Latest ${category.name_en} (${category.name_kn}) news and updates from Karnataka on Taja News Suddi.`;
  const canonical = `${base}/category/${encodeURIComponent(category.slug)}`;
  const bodyHtml = buildListingFallbackHtml({
    heading: `${category.name_en} — ${category.name_kn}`,
    intro: description,
    stories: [...knStories, ...enStories],
  });
  res.set('Cache-Control', 'no-cache');
  res.set('CDN-Cache-Control', 'public, max-age=180, stale-while-revalidate=300, stale-if-error=86400');
  return res.type('html').send(injectSpaSeo(template, { title, description, canonical, bodyHtml }));
});

const districtPage = asyncHandler(async (req, res) => {
  if (!fs.existsSync(DIST_INDEX)) return sendMissingBuild(res);
  const base = baseUrl(req);
  const slug = String(req.params.slug || '');
  const distRes = await query('SELECT slug, name_en, name_kn FROM districts WHERE slug = $1', [slug]).catch(() => ({
    rows: [],
  }));
  const district = distRes.rows[0];
  if (!district) {
    const categories = await getPublicCategories('en').catch(() => []);
    return res.status(404).type('html').send(renderNotFound({ lang: 'en', base, categories }));
  }
  const [template, knStories, enStories] = await Promise.all([
    fs.promises.readFile(DIST_INDEX, 'utf8'),
    listCards({ lang: 'kn', districtSlug: slug, limit: 12 }).catch(() => []),
    listCards({ lang: 'en', districtSlug: slug, limit: 6 }).catch(() => []),
  ]);
  const title = `${district.name_en} (${district.name_kn}) News · Taja News Suddi`;
  const description = `Latest local news and updates from ${district.name_en} (${district.name_kn}) district on Taja News Suddi.`;
  const canonical = `${base}/district/${encodeURIComponent(district.slug)}`;
  const bodyHtml = buildListingFallbackHtml({
    heading: `${district.name_en} — ${district.name_kn}`,
    intro: description,
    stories: [...knStories, ...enStories],
  });
  res.set('Cache-Control', 'no-cache');
  res.set('CDN-Cache-Control', 'public, max-age=180, stale-while-revalidate=300, stale-if-error=86400');
  return res.type('html').send(injectSpaSeo(template, { title, description, canonical, bodyHtml }));
});

const policyPage = asyncHandler(async (req, res) => {
  if (!fs.existsSync(DIST_INDEX)) return sendMissingBuild(res);
  const base = baseUrl(req);
  const policy = String(req.params.policy || '');
  const meta = POLICY_META[policy];
  if (!meta) {
    const categories = await getPublicCategories('en').catch(() => []);
    return res.status(404).type('html').send(renderNotFound({ lang: 'en', base, categories }));
  }
  const template = await fs.promises.readFile(DIST_INDEX, 'utf8');
  const canonical = `${base}/${policy}`;
  const bodyHtml = `<div class="page"><div class="container">
    <header>
      <h1>${htmlEscape(meta.title)}</h1>
      <p>${htmlEscape(meta.description)}</p>
      <nav aria-label="Primary navigation">
        <a href="/">Home</a> · <a href="/latest">Latest News</a>
      </nav>
    </header>
  </div></div>`;
  res.set('Cache-Control', 'no-cache');
  res.set('CDN-Cache-Control', 'public, max-age=3600, stale-if-error=86400');
  return res.type('html').send(injectSpaSeo(template, { ...meta, canonical, bodyHtml }));
});

const notFoundPage = asyncHandler(async (req, res) => {
  const base = baseUrl(req);
  const categories = await getPublicCategories('en').catch(() => []);
  res.set('Cache-Control', 'no-cache');
  res.set('CDN-Cache-Control', 'no-store');
  return res.status(404).type('html').send(renderNotFound({ lang: 'en', base, categories }));
});

module.exports = {
  articlePage,
  sitemap,
  newsSitemap,
  robots,
  homePage,
  latestPage,
  categoryPage,
  districtPage,
  policyPage,
  notFoundPage,
  buildHomeFallbackHtml,
  injectSpaSeo,
};
