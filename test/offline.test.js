import assert from 'node:assert/strict';
import {offlineWorker} from '../lib/offline.js';
import test from 'node:test';


// A fake service worker global scope, at the site's root - its event listeners, its caches (each a map of a URL to its
// response), its requests, and what it records ("added" - the requests its caches added, "fetches", and "skips")
function fakeScope(caches = new Map()) {
    const scope = {
        'location': {'href': 'https://example.github.io/sageroad/sw.js'},
        'listeners': new Map(),
        'added': [],
        'fetches': [],
        'skips': 0,
        'Request': class {
            constructor(url, options) {
                this.url = url;
                this.options = options;
            }
        },
        'caches': {
            'open': (name) => {
                if (!caches.has(name)) {
                    caches.set(name, new Map());
                }
                const cache = caches.get(name);
                return Promise.resolve({
                    'addAll': (requests) => {
                        scope.added.push(...requests);
                        for (const request of requests) {
                            cache.set(request.url, `cached ${request.url}`);
                        }
                        return Promise.resolve();
                    },
                    'match': (url) => Promise.resolve(cache.get(url))
                });
            },
            'keys': () => Promise.resolve([...caches.keys()]),
            'delete': (name) => Promise.resolve(caches.delete(name))
        },
        'fetch': (request) => {
            scope.fetches.push(request.url);
            return Promise.resolve(`network ${request.url}`);
        },
        'skipWaiting': () => {
            scope.skips += 1;
        },
        'addEventListener': (type, listener) => {
            scope.listeners.set(type, listener);
        }
    };
    return scope;
}


// Fire an event at the fake scope - returns the promise it waited for, or responded with (undefined if it didn't)
function fire(scope, type, event = {}) {
    let promise;
    scope.listeners.get(type)({
        ...event,
        'waitUntil': (value) => {
            promise = value;
        },
        'respondWith': (value) => {
            promise = value;
        }
    });
    return promise;
}


// Fetch a URL from the fake scope - returns its response, or undefined if the service worker didn't respond
function fetchURL(scope, url, method = 'GET') {
    return fire(scope, 'fetch', {'request': {url, method}});
}


test('offlineWorker', async () => {
    // The service worker caches the site's files when it's installed - each from the network, not the HTTP cache
    const caches = new Map([['sageroad-offline-old', new Map()], ['other-cache', new Map()]]);
    const scope = fakeScope(caches);
    offlineWorker(scope, 'v2', ['index.html', 'lib/app.js', 'lib/plan/auto.js']);
    assert.deepEqual([...scope.listeners.keys()], ['install', 'activate', 'fetch', 'message']);
    await fire(scope, 'install');
    const base = 'https://example.github.io/sageroad/';
    assert.deepEqual(scope.added.map(({url, options}) => [url, options]), [
        [`${base}index.html`, {'cache': 'reload'}],
        [`${base}lib/app.js`, {'cache': 'reload'}],
        [`${base}lib/plan/auto.js`, {'cache': 'reload'}]
    ]);
    assert.deepEqual([...caches.get('sageroad-offline-v2').keys()], scope.added.map(({url}) => url));

    // When it's activated, the old versions' caches are removed - but not another application's
    await fire(scope, 'activate');
    assert.deepEqual([...caches.keys()], ['other-cache', 'sageroad-offline-v2']);

    // A file of the site is the cache's - a directory's is its "index.html", and its query is ignored
    assert.equal(await fetchURL(scope, `${base}lib/app.js`), `cached ${base}lib/app.js`);
    assert.equal(await fetchURL(scope, base), `cached ${base}index.html`);
    assert.equal(await fetchURL(scope, `${base}?debug`), `cached ${base}index.html`);
    assert.equal(await fetchURL(scope, `${base}lib/plan/auto.js`), `cached ${base}lib/plan/auto.js`);
    assert.deepEqual(scope.fetches, []);

    // Other requests aren't the service worker's - the USGS's, another of the site's files, and a file's request that
    // isn't a GET
    assert.equal(fetchURL(scope, 'https://tnmaccess.nationalmap.gov/api/v1/products?bbox=1,2,3,4'), undefined);
    assert.equal(fetchURL(scope, `${base}example/example.json`), undefined);
    assert.equal(fetchURL(scope, `${base}viewer/`), undefined);
    assert.equal(fetchURL(scope, `${base}lib/app.js`, 'HEAD'), undefined);

    // A file the cache doesn't have is the network's
    caches.get('sageroad-offline-v2').delete(`${base}lib/plan/auto.js`);
    assert.equal(await fetchURL(scope, `${base}lib/plan/auto.js`), `network ${base}lib/plan/auto.js`);
    assert.deepEqual(scope.fetches, [`${base}lib/plan/auto.js`]);

    // A page tells the waiting version to update - other messages do nothing
    fire(scope, 'message', {'data': 'other'});
    assert.equal(scope.skips, 0);
    fire(scope, 'message', {'data': 'update'});
    assert.equal(scope.skips, 1);
});
