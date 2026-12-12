// Run: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { sniffImage } from "./image-sniff.ts";

test("recognises JPEG, PNG, GIF and WebP by their bytes", () => {
  assert.equal(sniffImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))?.ext, "jpg");
  assert.equal(sniffImage(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))?.ext, "png");
  assert.equal(sniffImage(new TextEncoder().encode("GIF89a"))?.ext, "gif");
  assert.equal(sniffImage(new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 "))?.ext, "webp");
});

test("refuses SVG and HTML even when named like an image", () => {
  assert.equal(sniffImage(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>x</script></svg>')), null);
  assert.equal(sniffImage(new TextEncoder().encode("<html>")), null);
  assert.equal(sniffImage(new Uint8Array([])), null);
});
