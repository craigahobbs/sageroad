// sw.js - the SageRoad web site's service worker (lib/offline.js), with the site's version and its files - made by the site's staging

// offline.js - the SageRoad web site's service worker, so its application works offline. The site's staging (the
// makefile's "app" - webSite.js) makes its service worker script (sw.js, at the site's root) of this module
// - it's a classic script, so this module has no imports, and one export - with the site's version and its files.
//
// The site's files are cached when the service worker is installed - all of them, or none - and each version has its
// own cache. A file of the site is the cache's, so the application loads at once, online or not, and its pages and
// the plan's worker are the same version. Other requests - the USGS's services, say - aren't the service worker's.
// A new version is installed in the background, and it waits until the application's pages are closed - or until a
// page tells it to update ("update" - its pages reload, then). Its cache replaces the old version's.


// The service worker's caches' name prefix
const cachePrefix = 'sageroad-offline-';


// Start the service worker - "scope" is its global scope, "version" is the site's version (its files' digest), and
// "files" are the site's files to cache (their paths, from the service worker script's directory)
function offlineWorker(scope, version, files) {
    const cacheName = `${cachePrefix}${version}`;
    const urls = files.map((file) => new URL(file, scope.location.href).href);
    const isFile = new Set(urls);

    // Cache the site's files - each from the network, not the browser's HTTP cache, so the files are the version's
    scope.addEventListener('install', (event) => {
        event.waitUntil(scope.caches.open(cacheName).then((cache) => (
            cache.addAll(urls.map((url) => new scope.Request(url, {'cache': 'reload'})))
        )));
    });

    // Remove the old versions' caches
    scope.addEventListener('activate', (event) => {
        event.waitUntil(scope.caches.keys().then((keys) => Promise.all(
            keys.filter((key) => key.startsWith(cachePrefix) && key !== cacheName).map((key) => scope.caches.delete(key))
        )));
    });

    // A request for a file of the site is the cache's (a directory's is its "index.html", and its query is ignored) -
    // or the network's, if the cache doesn't have it
    scope.addEventListener('fetch', (event) => {
        const {request} = event;
        const url = new URL(request.url);
        const fileURL = `${url.origin}${url.pathname}${url.pathname.endsWith('/') ? 'index.html' : ''}`;
        if (request.method === 'GET' && isFile.has(fileURL)) {
            event.respondWith(scope.caches.open(cacheName).then((cache) => cache.match(fileURL)).then(
                (response) => response ?? scope.fetch(request)
            ));
        }
    });

    // A page tells the waiting version to update
    scope.addEventListener('message', (event) => {
        if (event.data === 'update') {
            scope.skipWaiting();
        }
    });
}

offlineWorker(self, "9236206cd8aefa08", [
    "app.css",
    "apple-touch-icon.png",
    "favicon-32.png",
    "icon-192.png",
    "icon-512.png",
    "icon-maskable-512.png",
    "icon.svg",
    "index.html",
    "lib/app.js",
    "lib/args.js",
    "lib/canvas.js",
    "lib/doc.js",
    "lib/draw.js",
    "lib/explore.js",
    "lib/form.js",
    "lib/format.js",
    "lib/geo.js",
    "lib/homePage.js",
    "lib/mapPage.js",
    "lib/markdown.js",
    "lib/model.js",
    "lib/plan/auto.js",
    "lib/plan/browser/buffer.js",
    "lib/plan/browser/io.js",
    "lib/plan/browser/worker.js",
    "lib/plan/design.js",
    "lib/plan/draft.js",
    "lib/plan/draws.js",
    "lib/plan/elevationImage.js",
    "lib/plan/engineer.js",
    "lib/plan/features.js",
    "lib/plan/numeric.js",
    "lib/plan/planFile.js",
    "lib/plan/profile.js",
    "lib/plan/roads.js",
    "lib/plan/route.js",
    "lib/plan/siteCommand.js",
    "lib/plan/structures.js",
    "lib/plan/terrain.js",
    "lib/plan/usgs.js",
    "lib/planData.js",
    "lib/planView.js",
    "lib/report.js",
    "lib/schemaDoc.js",
    "lib/smoothing.js",
    "lib/tables.js",
    "lib/view3d.js",
    "lib/viewPages.js",
    "manifest.webmanifest",
    "schema-markdown/lib/parser.js",
    "schema-markdown/lib/schema.js",
    "schema-markdown/lib/schemaUtil.js",
    "schema-markdown/lib/typeModel.js",
    "viewer/index.html"
]);
