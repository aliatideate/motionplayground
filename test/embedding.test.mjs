import {test} from 'node:test';
import assert from 'node:assert/strict';
import {embeddingHeaders} from '../embedding.mjs';
test('embedding is denied by default and restricted to exact configured origins',()=>{
 assert.equal(embeddingHeaders()['X-Frame-Options'],'DENY');
 const headers=embeddingHeaders('https://example.com,https://preview.framer.website');
 assert.equal(headers['X-Frame-Options'],undefined);
 assert.equal(headers['Content-Security-Policy'],"frame-ancestors 'self' https://example.com https://preview.framer.website");
 for(const value of ['https://*.framer.com','http://example.com','https://example.com/path',"https://example.com; frame-ancestors *"])
  assert.throws(()=>embeddingHeaders(value));
});
