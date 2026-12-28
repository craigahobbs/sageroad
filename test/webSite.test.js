import {checkSite, serviceWorkerScript, siteFiles, siteVersion, usgsServices, webSiteMain} from '../lib/webSite.js';
import {existsSync, readFileSync} from 'node:fs';
import {runNode, testDirectory} from './scriptHelpers.js';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {runInNewContext} from 'node:vm';
import test from 'node:test';


// offline.js's source
const offlineSource = readFileSync(new URL('../lib/offline.js', import.meta.url), 'utf-8');


// A staged site's files - its example plan, and its service worker script (they aren't the application's), and its
// application: the page, its stylesheet, icons, and manifest, its old address's redirect page, its modules, the
// schema-markdown package's, and the plan's worker
function siteFixture() {
    return {
        'index.html': [
            '<link rel="icon" href="icon.svg"><link rel="apple-touch-icon" href="apple-touch-icon.png">',
            '<link rel="manifest" href="manifest.webmanifest">',
            '<link rel="stylesheet" href="app.css"><link rel="modulepreload" href="lib/app.js">',
            '<script type="module">',
            "import {SageRoadApp} from './lib/app.js';",
            '</script>'
        ].join('\n'),
        'app.css': '/* https://github.com/craigahobbs/bare-script */',
        'icon.svg': '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
        'apple-touch-icon.png': 'PNG',
        'icon-192.png': 'PNG',
        'manifest.webmanifest': '{"name": "SageRoad", "icons": [{"src": "icon.svg"}, {"src": "icon-192.png"}]}',
        'viewer/index.html': '<!DOCTYPE html>',
        'example/example.json': '{}',
        'sw.js': '// the last version',
        'lib/app.js': [
            "import {model} from './model.js';",
            "const tools = () => import('./plan/browser/io.js');"
        ].join('\n'),
        'lib/model.js': [
            "import {parse} from '../schema-markdown/lib/parser.js';",
            '// https://craigahobbs.github.io/schema-markdown-js/'
        ].join('\n'),
        'schema-markdown/lib/parser.js': 'export const parse = 1;',
        'lib/plan/browser/io.js': [
            "import {Buffer} from './buffer.js';",
            "import {usgs} from '../usgs.js';",
            "const worker = new URL('worker.js', import.meta.url);"
        ].join('\n'),
        'lib/plan/browser/buffer.js': 'export const Buffer = 1;',
        'lib/plan/browser/worker.js': "import {workerMessage} from './io.js';",
        'lib/plan/usgs.js': [
            "import {model} from '../model.js';",
            ...usgsServices.map((service) => `const url = '${service}api';`)
        ].join('\n')
    };
}


// Read a fake site's file's text
function reader(files) {
    return (path) => {
        assert.ok(path in files, path);
        return files[path];
    };
}


// Run the site's staging on a fake site's files, at "build/site" - returns its exit code, its messages, and the files it
// wrote
function runStaging(files, argv = ['build/site']) {
    const site = 'build/site/';
    const written = {};
    const messages = [];
    const code = webSiteMain(argv, {
        'listFiles': (dir) => {
            assert.equal(dir, 'build/site');
            return Object.keys(files);
        },
        'readFile': (path) => reader(files)(path.slice(site.length)),
        'readBytes': (path) => new TextEncoder().encode(reader(files)(path.slice(site.length))),
        'writeFile': (path, text) => {
            written[path] = text;
        },
        'write': (text) => messages.push(text)
    }, offlineSource);
    return {code, messages, written};
}


test('siteFiles', () => {
    // The application's files - all but the example plan's, and the service worker script - in order
    assert.deepEqual(siteFiles(Object.keys(siteFixture())), [
        'app.css', 'apple-touch-icon.png', 'icon-192.png', 'icon.svg', 'index.html', 'lib/app.js', 'lib/model.js',
        'lib/plan/browser/buffer.js', 'lib/plan/browser/io.js', 'lib/plan/browser/worker.js', 'lib/plan/usgs.js',
        'manifest.webmanifest', 'schema-markdown/lib/parser.js', 'viewer/index.html'
    ]);
});


test('checkSite', () => {
    // The fixture site is the application's
    const files = siteFixture();
    assert.deepEqual(checkSite(reader(files), siteFiles(Object.keys(files))), []);

    // A link that isn't the site's, a manifest ID (it's the site origin's), a manifest icon that isn't the site's, a bare
    // import (a worker has no import map), an import that isn't the site's, a module that isn't imported, and a web
    // address that isn't the USGS's
    const bad = siteFixture();
    bad['index.html'] = bad['index.html'].replace('app.css', 'other.css');
    bad['manifest.webmanifest'] = '{"id": "./", "icons": [{"src": "icon.svg"}, {"src": "icon-512.png"}]}';
    bad['lib/model.js'] = "import {parse} from 'schema-markdown/lib/parser.js';";
    bad['lib/plan/browser/worker.js'] = "import {workerMessage} from './other.js';";
    bad['lib/plan/unused.js'] = 'export const unused = 1;';
    bad['app.css'] = '@import url(https://fonts.example.com/font.css);';
    assert.deepEqual(checkSite(reader(bad), siteFiles(Object.keys(bad))), [
        'manifest.webmanifest: the "id" is resolved against the site\'s origin - the application\'s ID is its start URL',
        'manifest.webmanifest: the icon "icon-512.png" isn\'t the site\'s',
        'index.html: the link "other.css" isn\'t the site\'s',
        'lib/plan/browser/worker.js: the import "./other.js" isn\'t the site\'s',
        'lib/model.js: the import "schema-markdown/lib/parser.js" isn\'t a path - a worker has no import map',
        'lib/plan/unused.js: it isn\'t imported by the page or the plan\'s worker',
        'schema-markdown/lib/parser.js: it isn\'t imported by the page or the plan\'s worker',
        'app.css: the web address "https://fonts.example.com/font.css" isn\'t the USGS\'s'
    ]);

    // A manifest without icons
    const noIcons = siteFixture();
    noIcons['manifest.webmanifest'] = '{"name": "SageRoad"}';
    assert.deepEqual(checkSite(reader(noIcons), siteFiles(Object.keys(noIcons))), []);

    // A site without the planning tools doesn't ask the USGS
    const noTools = Object.fromEntries(Object.entries(siteFixture()).filter(([path]) => !path.startsWith('lib/plan/')));
    noTools['lib/app.js'] = "import {model} from './model.js';";
    assert.deepEqual(checkSite(reader(noTools), siteFiles(Object.keys(noTools))), usgsServices.map(
        (service) => `The application doesn't ask the USGS's service "${service}" - is the site's staging complete?`
    ));
});


test('siteVersion', () => {
    // The version is a digest of the files' paths and contents, and the service worker's source
    const files = siteFixture();
    const paths = siteFiles(Object.keys(files));
    const readBytes = (path) => new TextEncoder().encode(files[path]);
    const version = siteVersion(readBytes, paths, offlineSource);
    assert.match(version, /^[0-9a-f]{16}$/);
    assert.equal(siteVersion(readBytes, paths, offlineSource), version);
    files['lib/app.js'] += '\n';
    assert.notEqual(siteVersion(readBytes, paths, offlineSource), version);
    files['lib/app.js'] = files['lib/app.js'].slice(0, -1);
    assert.notEqual(siteVersion(readBytes, paths.slice(1), offlineSource), version);
    assert.notEqual(siteVersion(readBytes, paths, `${offlineSource}\n`), version);
});


test('serviceWorkerScript', () => {
    // The service worker script is offline.js as a classic script, which starts it with the site's version and files
    const script = serviceWorkerScript(offlineSource, 'v1', ['index.html', 'lib/plan/auto.js']);
    assert.ok(script.startsWith('// sw.js - the SageRoad web site\'s service worker (lib/offline.js)'));
    assert.ok(script.includes('\nfunction offlineWorker(scope, version, files) {\n'));
    assert.ok(!/^(?:import|export) /m.test(script));
    assert.ok(script.endsWith('offlineWorker(self, "v1", [\n    "index.html",\n    "lib/plan/auto.js"\n]);\n'));

    // The script runs as a classic script - its service worker starts
    const listeners = [];
    runInNewContext(script, {URL, 'self': {
        'location': {'href': 'https://example.github.io/sageroad/sw.js'},
        'addEventListener': (type) => listeners.push(type)
    }});
    assert.deepEqual(listeners, ['install', 'activate', 'fetch', 'message']);

    // offline.js must be a classic script's, but for its one export
    const message = 'offline.js must have no imports, and one export - its "offlineWorker" function';
    assert.throws(() => serviceWorkerScript(`import {x} from './x.js';\n${offlineSource}`, 'v1', []), {message});
    assert.throws(() => serviceWorkerScript(`${offlineSource}\nexport const other = 1;\n`, 'v1', []), {message});
    assert.throws(() => serviceWorkerScript(offlineSource.replace('offlineWorker(', 'worker('), 'v1', []), {message});
});


test('webSiteMain', () => {
    // The site is checked, and its service worker script is written
    const files = siteFixture();
    const {code, messages, written} = runStaging(files);
    const paths = siteFiles(Object.keys(files));
    const version = siteVersion((path) => new TextEncoder().encode(files[path]), paths, offlineSource);
    assert.equal(code, 0);
    assert.deepEqual(messages, [`Wrote build/site/sw.js - version ${version}, 14 files\n`]);
    assert.deepEqual(Object.keys(written), ['build/site/sw.js']);
    assert.equal(written['build/site/sw.js'], serviceWorkerScript(offlineSource, version, paths));

    // A site that fails its checks - its service worker script isn't written
    files['lib/model.js'] = "import {parse} from 'schema-markdown/lib/parser.js';";
    const failed = runStaging(files);
    assert.deepEqual([failed.code, failed.written], [1, {}]);
    assert.deepEqual(failed.messages, [
        'error: lib/model.js: the import "schema-markdown/lib/parser.js" isn\'t a path - a worker has no import map\n' +
            'error: schema-markdown/lib/parser.js: it isn\'t imported by the page or the plan\'s worker\n'
    ]);

    // Its usage
    for (const argv of [[], ['a', 'b']]) {
        assert.deepEqual(runStaging(files, argv), {
            'code': 1, 'messages': ['usage: node tools/webSite.js <site directory>\n'], 'written': {}
        });
    }
});


test('webSite.js', async (context) => {
    // The staged site's files are its directory's, and its service worker script is written there
    const files = siteFixture();
    const directory = testDirectory(context, files);
    const scriptPath = join(directory, 'sw.js');
    const {written} = runStaging(files);
    const script = written['build/site/sw.js'];
    const [, version] = script.match(/offlineWorker\(self, "([0-9a-f]+)"/);
    assert.deepEqual(await runNode(['tools/webSite.js', directory]), {
        'code': 0, 'stdout': '', 'stderr': `Wrote ${scriptPath} - version ${version}, 14 files\n`
    });
    assert.equal(readFileSync(scriptPath, 'utf-8'), script);

    // A site that fails its checks
    delete files['sw.js'];
    files['index.html'] = files['index.html'].replace('app.css', 'other.css');
    const failed = testDirectory(context, files);
    assert.deepEqual(await runNode(['tools/webSite.js', failed]), {
        'code': 1, 'stdout': '', 'stderr': 'error: index.html: the link "other.css" isn\'t the site\'s\n'
    });
    assert.ok(!existsSync(join(failed, 'sw.js')));
});
