var inflate = require('../');
var zlib = require('zlib');
var fs = require('fs');
var assert = require('assert');
var uncompressed = fs.readFileSync(__dirname + '/lorem.txt');

describe('tiny-inflate', function() {
  var compressed, noCompression, fixed;
  
  function deflate(buf, options, fn) {    
    var chunks = [];
    zlib.createDeflateRaw(options)
      .on('data', function(chunk) {
        chunks.push(chunk);
      })
      .on('error', fn)
      .on('end', function() {
        fn(null, Buffer.concat(chunks));
      })
      .end(buf);
  }
  
  before(function(done) {
    zlib.deflateRaw(uncompressed, function(err, data) {
      compressed = data;
      done();
    });
  });
  
  before(function(done) {
    deflate(uncompressed, { level: zlib.Z_NO_COMPRESSION }, function(err, data) {
      noCompression = data;
      done();
    });
  });
  
  before(function(done) {
    deflate(uncompressed, { strategy: zlib.Z_FIXED }, function(err, data) {
      fixed = data;
      done();
    });
  });
  
  it('should inflate some data', function() {
    var out = Buffer.alloc(uncompressed.length);
    inflate(compressed, out);
    assert.deepEqual(out, uncompressed);
  });
  
  it('should slice output buffer', function() {
    var out = Buffer.alloc(uncompressed.length + 1024);
    var res = inflate(compressed, out);
    assert.deepEqual(res, uncompressed);
    assert.equal(res.length, uncompressed.length);
  });
  
  it('should handle uncompressed blocks', function() {
    var out = Buffer.alloc(uncompressed.length);
    inflate(noCompression, out);
    assert.deepEqual(out, uncompressed);
  });
  
  it('should handle fixed huffman blocks', function() {
    var out = Buffer.alloc(uncompressed.length);
    inflate(fixed, out);
    assert.deepEqual(out, uncompressed);
  });
  
  it('should handle typed arrays', function() {
    var input = new Uint8Array(compressed);
    var out = new Uint8Array(uncompressed.length);
    inflate(input, out);
    assert.deepEqual(out, new Uint8Array(uncompressed));
  });

  it('should handle uncompressed blocks that start on a byte boundary', function() {
    // A sync flush ends the compressed data with an empty stored block. Depending on
    // the prefix length, that block's header ends exactly on a byte boundary, which
    // used to make the decoder skip the first byte of the stored length.
    for (var n = 1; n <= 64; n++) {
      var a = uncompressed.slice(0, n * 7);
      var b = uncompressed.slice(n * 7, n * 7 + 300);
      var part1 = zlib.deflateRawSync(a, { finishFlush: zlib.constants.Z_SYNC_FLUSH });
      var part2 = zlib.deflateRawSync(b, { level: 0 });
      var input = Buffer.concat([part1, part2]);
      var expected = Buffer.concat([a, b]);
      var out = Buffer.alloc(expected.length);
      assert.deepEqual(inflate(input, out), expected, 'prefix length ' + a.length);
    }
  });

  it('should throw on truncated input instead of returning garbage or hanging', function() {
    var input = uncompressed.slice(0, 3000);
    var full = zlib.deflateRawSync(input);
    for (var n = 0; n < full.length; n++) {
      var out = Buffer.alloc(input.length);
      assert.throws(function() {
        inflate(full.slice(0, n), out);
      }, /Data error/, 'truncated to ' + n + ' bytes');
    }
  });

  it('should throw on a distance before the start of the output', function() {
    // fixed Huffman block: match of length 3 at distance 1 with no output yet
    assert.throws(function() {
      inflate(Buffer.from('030200', 'hex'), Buffer.alloc(16));
    }, /Data error/);
  });

  it('should throw on invalid distance and length symbols', function() {
    // 'a' followed by distance symbol 30, and 'a' followed by length symbol 286
    ['4b043e00', '4b1c0300'].forEach(function(hex) {
      assert.throws(function() {
        inflate(Buffer.from(hex, 'hex'), Buffer.alloc(16));
      }, /Data error/, hex);
    });
  });
});

