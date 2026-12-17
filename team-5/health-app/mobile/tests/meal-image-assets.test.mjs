import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
const folder = new URL('../assets/forme/', import.meta.url);
const provenance = JSON.parse(fs.readFileSync(new URL('meal-image-provenance.json', folder), 'utf8'));
function jpegDimensions(bytes) {
  assert.equal(bytes.readUInt16BE(0), 0xffd8);
  for (let offset = 2; offset < bytes.length;) {
    assert.equal(bytes[offset++], 0xff); while (bytes[offset] === 0xff) offset++;
    const marker = bytes[offset++], length = bytes.readUInt16BE(offset);
    if ([0xc0, 0xc1, 0xc2].includes(marker)) return {width: bytes.readUInt16BE(offset + 5), height: bytes.readUInt16BE(offset + 3)};
    offset += length;
  }
  throw new Error('No JPEG frame found');
}
test('all four reviewed generated meals are portable, hashed, efficient 512px bundled assets', () => {
  assert.equal(provenance.source, 'OpenAI built-in image generation tool'); assert.equal(provenance.images.length, 4);
  assert.deepEqual(provenance.images.map(image => image.id).sort(), ['chicken-rice-bowl', 'eggs-toast', 'overnight-oats', 'tofu-rice-bowl']);
  for (const image of provenance.images) {
    const bytes = fs.readFileSync(new URL(image.file, folder));
    assert.equal(bytes.length, image.bytes); assert.ok(bytes.length < 128 * 1024);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), image.sha256);
    assert.deepEqual(jpegDimensions(bytes), {width: 512, height: 512});
    assert.equal(image.reviewed, true); assert.match(image.originalSha256, /^[a-f\d]{64}$/); assert.ok(image.originalBytes > bytes.length);
  }
});
