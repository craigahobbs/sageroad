// webSite.js - the SageRoad web site's staging (the makefile's "app" runs tools/webSite.js): its checks, and its
// offline service worker script. The site is the application - its files, but for the example plan, are the files the
// service worker caches (offline.js), with the site's version, a digest of them.
//
// The checks: every file the page and its manifest link, and every module the page and the plan's worker import, is the
// site's, and every module is imported. The manifest has no "id" - an app's ID is resolved against its site's origin, so
// an ID of "./" is every app's of the origin (a browser installs one of them, and the others replace it) - so the
// application's ID is its start URL. - a worker has no import map, so the modules import by their paths. The application loads
// nothing from the internet but the USGS's services - its other web addresses are text (an XML namespace, and the
// documentation's links).

import {createHash} from 'node:crypto';
import {posix} from 'node:path';


// The USGS's services - the only web addresses the application loads
export const usgsServices = [
    'https://tnmaccess.nationalmap.gov/', 'https://hydro.nationalmap.gov/', 'https://carto.nationalmap.gov/',
    'https://basemap.nationalmap.gov/'
];


// The application's other web addresses - text
const textURLs = ['http://www.w3.org/2000/svg', 'https://github.com/craigahobbs/', 'https://craigahobbs.github.io/'];


// The application's page
const pagePath = 'index.html';


// The service worker script's path, at the site's root
const scriptPath = 'sw.js';


// Get the application's files of a site's files (their paths, from the site's root) - all but the example plan's, and
// the service worker script
export function siteFiles(paths) {
    return paths.filter((path) => !path.startsWith('example/') && path !== scriptPath).sort();
}


// Check the application's files ("files" - siteFiles') - "readFile" reads a file's text (its path, from the site's root).
// Returns the errors' messages.
export function checkSite(readFile, files) {
    const errors = [];
    const isFile = new Set(files);
    const resolve = (base, path) => posix.normalize(posix.join(posix.dirname(base), path));

    // The page's links - its stylesheet, icons, manifest, and module preloads - and its manifest's icons
    const page = readFile(pagePath);
    for (const [, link] of page.matchAll(/(?:href|src)="([^"]+)"/g)) {
        const path = resolve(pagePath, link);
        if (!isFile.has(path)) {
            errors.push(`${pagePath}: the link "${link}" isn't the site's`);
        } else if (path.endsWith('.webmanifest')) {
            const manifest = JSON.parse(readFile(path));
            if ('id' in manifest) {
                errors.push(`${path}: the "id" is resolved against the site's origin - the application's ID is its start URL`);
            }
            for (const {src} of manifest.icons ?? []) {
                if (!isFile.has(resolve(path, src))) {
                    errors.push(`${path}: the icon "${src}" isn't the site's`);
                }
            }
        }
    }

    // The modules the page and the plan's worker import
    const modules = new Set();
    const pending = [...page.matchAll(/from '([^']+)'/g)].map(([, specifier]) => [pagePath, specifier]);
    while (pending.length > 0) {
        const [base, specifier] = pending.pop();
        const path = resolve(base, specifier);
        if (!specifier.startsWith('./') && !specifier.startsWith('../')) {
            errors.push(`${base}: the import "${specifier}" isn't a path - a worker has no import map`);
        } else if (!isFile.has(path)) {
            errors.push(`${base}: the import "${specifier}" isn't the site's`);
        } else if (!modules.has(path)) {
            modules.add(path);
            const text = readFile(path);
            for (const [, imported, worker] of text.matchAll(/(?:from |import\()'([^']+)'|new URL\('([^']+)', import\.meta\.url\)/g)) {
                // A worker's URL is a URL, not an import specifier - it's relative to the module's URL
                pending.push([path, imported ?? `./${worker}`]);
            }
        }
    }
    for (const path of files.filter((file) => file.endsWith('.js') && !modules.has(file))) {
        errors.push(`${path}: it isn't imported by the page or the plan's worker`);
    }

    // The application's web addresses - the USGS's services, and text
    const found = new Set();
    for (const path of files.filter((file) => /\.(?:css|html|js|webmanifest)$/.test(file))) {
        for (const [url] of readFile(path).matchAll(/https?:\/\/[^\s'"`)<>]*/g)) {
            const service = usgsServices.find((serviceURL) => url.startsWith(serviceURL)) ?? null;
            if (service !== null) {
                found.add(service);
            } else if (!textURLs.some((textURL) => url.startsWith(textURL))) {
                errors.push(`${path}: the web address "${url}" isn't the USGS's`);
            }
        }
    }
    for (const service of usgsServices.filter((serviceURL) => !found.has(serviceURL))) {
        errors.push(`The application doesn't ask the USGS's service "${service}" - is the site's staging complete?`);
    }
    return errors;
}


// Compute the site's version - a digest of the application's files ("readBytes" reads a file's bytes) and the service
// worker's source
export function siteVersion(readBytes, files, offlineSource) {
    const hash = createHash('sha256');
    for (const path of files) {
        hash.update(`${path}\0`);
        hash.update(readBytes(path));
        hash.update('\0');
    }
    hash.update(offlineSource);
    return hash.digest('hex').slice(0, 16);
}


// Create the service worker script - offline.js's source ("offlineSource"), a classic script, that starts the service
// worker with the site's version and files
export function serviceWorkerScript(offlineSource, version, files) {
    const modulePattern = /^(?:import|export) /gm;
    if ([...offlineSource.matchAll(modulePattern)].length !== 1 || !/^export function offlineWorker\(/m.test(offlineSource)) {
        throw new Error('offline.js must have no imports, and one export - its "offlineWorker" function');
    }
    return [
        '// sw.js - the SageRoad web site\'s service worker (lib/offline.js), with the site\'s version and its files - ' +
            'made by the site\'s staging',
        '',
        offlineSource.replace(modulePattern, ''),
        `offlineWorker(self, ${JSON.stringify(version)}, ${JSON.stringify(files, null, 4)});`,
        ''
    ].join('\n');
}


// The site's staging's main entry point - "argv" is its arguments (the site's directory), "io" is its input and output
// functions ("listFiles" - a directory's files' paths, recursively, from the directory - "readFile", "readBytes",
// "writeFile", and "write", of a message), and "offlineSource" is offline.js's source. Returns the exit code.
export function webSiteMain(argv, io, offlineSource) {
    if (argv.length !== 1) {
        io.write('usage: node tools/webSite.js <site directory>\n');
        return 1;
    }
    const [siteDir] = argv;
    const sitePath = (path) => posix.join(siteDir, path);
    const files = siteFiles(io.listFiles(siteDir));
    const errors = checkSite((path) => io.readFile(sitePath(path)), files);
    if (errors.length > 0) {
        io.write(errors.map((error) => `error: ${error}\n`).join(''));
        return 1;
    }
    const version = siteVersion((path) => io.readBytes(sitePath(path)), files, offlineSource);
    io.writeFile(sitePath(scriptPath), serviceWorkerScript(offlineSource, version, files));
    io.write(`Wrote ${sitePath(scriptPath)} - version ${version}, ${files.length} files\n`);
    return 0;
}
