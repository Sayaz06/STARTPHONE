// sw.js — forphone (AMT-AK)
// Simpan fail app dan audio SuperSayaz.mp3 supaya app boleh dipasang dan dibuka tanpa internet.
// Bila mana-mana fail app diubah, naikkan nombor VERSI supaya telefon ambil fail baharu.
// Semua app sayaz06.github.io berkongsi storan cache yang sama, jadi skrip ini hanya sentuh cache 'forphone-' sendiri.
var VERSI = 2;
var AWALAN = 'forphone-';
var CACHE = AWALAN + 'v' + VERSI;
var SKOP = new URL('./', self.location).pathname;
var AUDIO = new URL('SuperSayaz.mp3', self.location).href;
var FAIL_WAJIB = ['./', 'index.html'];
var FAIL_LAIN = ['manifest.json', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png', AUDIO];
var sedangSimpanAudio = false;

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return c.addAll(FAIL_WAJIB).then(function () {
      // Fail lain (termasuk audio yang belum dimuat naik) tidak menghalang app dipasang
      return Promise.all(FAIL_LAIN.map(function (f) { return c.add(f)['catch'](function () {}); }));
    });
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (nama) {
    return Promise.all(nama.filter(function (n) {
      return n.indexOf(AWALAN) === 0 && n !== CACHE;
    }).map(function (n) { return caches['delete'](n); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.indexOf(SKOP) !== 0) return;
  if (url.href.split('?')[0] === AUDIO) { e.respondWith(balasAudio(req)); return; }
  if (req.mode === 'navigate') {
    // Laman: ambil dari internet dahulu supaya kemas kini terus nampak, guna simpanan bila tiada internet
    e.respondWith(fetch(req).then(function (res) {
      if (res && res.ok) {
        var salinan = res.clone();
        caches.open(CACHE).then(function (c) { c.put('index.html', salinan); });
      }
      return res;
    })['catch'](function () {
      return caches.open(CACHE).then(function (c) {
        return c.match('index.html').then(function (r) { return r || c.match('./'); });
      });
    }));
    return;
  }
  // Fail lain (logo, manifest): guna simpanan dahulu
  e.respondWith(caches.open(CACHE).then(function (c) {
    return c.match(req).then(function (r) {
      return r || fetch(req).then(function (res) {
        if (res && res.ok && res.status === 200) c.put(req, res.clone());
        return res;
      });
    });
  }));
});

// Audio: main dari simpanan (dengan sokongan julat bait untuk pemain audio), atau terus dari internet
function balasAudio(req) {
  return caches.open(CACHE).then(function (c) {
    return c.match(AUDIO).then(function (res) {
      if (!res) {
        if (!sedangSimpanAudio) {
          sedangSimpanAudio = true;
          c.add(AUDIO).then(function () { sedangSimpanAudio = false; }, function () { sedangSimpanAudio = false; });
        }
        return fetch(req);
      }
      var julat = req.headers.get('range');
      return julat ? potongJulat(res, julat) : res;
    });
  });
}

function potongJulat(res, julat) {
  return res.arrayBuffer().then(function (buf) {
    var saiz = buf.byteLength;
    var m = /bytes=(\d*)-(\d*)/.exec(julat);
    var mula = 0, akhir = saiz - 1;
    if (m) {
      if (m[1] === '' && m[2] !== '') { mula = Math.max(0, saiz - parseInt(m[2], 10)); }
      else {
        mula = parseInt(m[1] || '0', 10);
        if (m[2] !== '') akhir = Math.min(parseInt(m[2], 10), saiz - 1);
      }
    }
    if (mula >= saiz || mula > akhir) {
      return new Response(null, { status: 416, statusText: 'Range Not Satisfiable', headers: { 'Content-Range': 'bytes */' + saiz } });
    }
    return new Response(buf.slice(mula, akhir + 1), {
      status: 206,
      statusText: 'Partial Content',
      headers: {
        'Content-Type': res.headers.get('Content-Type') || 'audio/mpeg',
        'Content-Range': 'bytes ' + mula + '-' + akhir + '/' + saiz,
        'Content-Length': String(akhir - mula + 1),
        'Accept-Ranges': 'bytes'
      }
    });
  });
}
