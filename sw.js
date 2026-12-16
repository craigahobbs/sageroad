// sw.js - the SageRoad web site's service worker (viewer/lib/offline.js), with the site's version and its files - made by the site's staging

// offline.js - the SageRoad web site's service worker, so its application works offline. The site's staging (the
// top-level makefile's "site" - webSite.js) makes its service worker script (sw.js, at the site's root) of this module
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

offlineWorker(self, "bcc557a50d73a077", [
    "plan/lib/auto.js",
    "plan/lib/browser/buffer.js",
    "plan/lib/browser/io.js",
    "plan/lib/browser/worker.js",
    "plan/lib/design.js",
    "plan/lib/draft.js",
    "plan/lib/draws.js",
    "plan/lib/elevationImage.js",
    "plan/lib/engineer.js",
    "plan/lib/features.js",
    "plan/lib/numeric.js",
    "plan/lib/planFile.js",
    "plan/lib/profile.js",
    "plan/lib/roads.js",
    "plan/lib/route.js",
    "plan/lib/siteCommand.js",
    "plan/lib/structures.js",
    "plan/lib/terrain.js",
    "plan/lib/usgs.js",
    "viewer/app.css",
    "viewer/index.html",
    "viewer/lib/app.js",
    "viewer/lib/args.js",
    "viewer/lib/canvas.js",
    "viewer/lib/doc.js",
    "viewer/lib/draw.js",
    "viewer/lib/explore.js",
    "viewer/lib/form.js",
    "viewer/lib/format.js",
    "viewer/lib/geo.js",
    "viewer/lib/homePage.js",
    "viewer/lib/mapPage.js",
    "viewer/lib/markdown.js",
    "viewer/lib/model.js",
    "viewer/lib/planData.js",
    "viewer/lib/planView.js",
    "viewer/lib/report.js",
    "viewer/lib/schemaDoc.js",
    "viewer/lib/smoothing.js",
    "viewer/lib/tables.js",
    "viewer/lib/view3d.js",
    "viewer/lib/viewPages.js",
    "viewer/manifest.webmanifest",
    "viewer/sageroad.svg",
    "viewer/schema-markdown/lib/parser.js",
    "viewer/schema-markdown/lib/schema.js",
    "viewer/schema-markdown/lib/schemaUtil.js",
    "viewer/schema-markdown/lib/typeModel.js"
]);
