const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { cleanArticleHtml } = require('../src/utils/sanitize');

describe('cleanArticleHtml font and color styling', () => {
  it('preserves safe font-family, font-size, and color styles while stripping unsafe styles', () => {
    const input =
      '<p><span style="font-family:\'Noto Sans Kannada\', sans-serif;font-size:20px;color:#b3122b;position:fixed">ನಮಸ್ಕಾರ</span></p>';
    const cleaned = cleanArticleHtml(input);
    assert.match(cleaned, /font-family:/);
    assert.match(cleaned, /font-size:20px/);
    assert.match(cleaned, /color:#b3122b/);
    assert.ok(!cleaned.includes('position:fixed'));
  });
});
