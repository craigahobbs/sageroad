import {checkSite, serviceWorkerScript, siteFiles, siteVersion, usgsServices, webSiteMain} from '../lib/webSite.js';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import test from 'node:test';


// offline.js's source
const offlineSource = readFileSync(new URL('../lib/offline.js', import.meta.url), 'utf-8');


// A staged site's files - its README and example (not the application's), and its application: the page, its
// stylesheet, icon, and manifest, its modules, and the plan's worker
function siteFixture() {
    return {
        'index.html': '<!DOCTYPE html>',
        'README.md': '# SageRoad',
        'example/example.json': '{}',
        'viewer/README.md': '# The viewer',
        'viewer/index.html': [
            '<link rel="icon" href="sageroad.svg"><link rel="manifest" href="manifest.webmanifest">',
            '<link rel="stylesheet" href="app.css"><link rel="modulepreload" href="lib/app.js">',
            '<script type="module">',
            "import {SageRoadApp} from './lib/app.js';",
            '</script>'
        ].join('\n'),
        'viewer/app.css': '/* https://github.com/craigahobbs/bare-script */',
        'viewer/sageroad.svg': '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
        'viewer/manifest.webmanifest': '{"name": "SageRoad"}',
        'viewer/lib/app.js': [
            "import {model} from './model.js';",
            "const tools = () => import('../../plan/lib/browser/io.js');"
        ].join('\n'),
        'viewer/lib/model.js': [
            "import {parse} from '../schema-markdown/lib/parser.js';",
            '// https://craigahobbs.github.io/schema-markdown-js/'
        ].join('\n'),
        'viewer/schema-markdown/lib/parser.js': 'export const parse = 1;',
        'plan/lib/browser/io.js': [
            "import {Buffer} from './buffer.js';",
            "import {usgs} from '../usgs.js';",
            "const worker = new URL('worker.js', import.meta.url);"
        ].join('\n'),
        'plan/lib/browser/buffer.js': 'export const Buffer = 1;',
        'plan/lib/browser/worker.js': "import {workerMessage} from './io.js';",
        'plan/lib/usgs.js': [
            "import {model} from '../../viewer/lib/model.js';",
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
    // The application's files - the viewer's and the planning tools', but for their documentation - in order
    assert.deepEqual(siteFiles(Object.keys(siteFixture())), [
        'plan/lib/browser/buffer.js', 'plan/lib/browser/io.js', 'plan/lib/browser/worker.js', 'plan/lib/usgs.js',
        'viewer/app.css', 'viewer/index.html', 'viewer/lib/app.js', 'viewer/lib/model.js', 'viewer/manifest.webmanifest',
        'viewer/sageroad.svg', 'viewer/schema-markdown/lib/parser.js'
    ]);
});


test('checkSite', () => {
    // The fixture site is the application's
    const files = siteFixture();
    assert.deepEqual(checkSite(reader(files), siteFiles(Object.keys(files))), []);

    // A link that isn't the site's, a bare import (a worker has no import map), an import that isn't the site's, a
    // module that isn't imported, and a web address that isn't the USGS's
    const bad = siteFixture();
    bad['viewer/index.html'] = bad['viewer/index.html'].replace('app.css', 'other.css');
    bad['viewer/lib/model.js'] = "import {parse} from 'schema-markdown/lib/parser.js';";
    bad['plan/lib/browser/worker.js'] = "import {workerMessage} from './other.js';";
    bad['plan/lib/unused.js'] = 'export const unused = 1;';
    bad['viewer/app.css'] = '@import url(https://fonts.example.com/font.css);';
    assert.deepEqual(checkSite(reader(bad), siteFiles(Object.keys(bad))), [
        'viewer/index.html: the link "other.css" isn\'t the site\'s',
        'plan/lib/browser/worker.js: the import "./other.js" isn\'t the site\'s',
        'viewer/lib/model.js: the import "schema-markdown/lib/parser.js" isn\'t a path - a worker has no import map',
        'plan/lib/unused.js: it isn\'t imported by the page or the plan\'s worker',
        'viewer/schema-markdown/lib/parser.js: it isn\'t imported by the page or the plan\'s worker',
        'viewer/app.css: the web address "https://fonts.example.com/font.css" isn\'t the USGS\'s'
    ]);

    // A site without the planning tools doesn't ask the USGS
    const viewer = Object.fromEntries(Object.entries(siteFixture()).filter(([path]) => !path.startsWith('plan/')));
    viewer['viewer/lib/app.js'] = "import {model} from './model.js';";
    assert.deepEqual(checkSite(reader(viewer), siteFiles(Object.keys(viewer))), usgsServices.map(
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
    files['viewer/lib/app.js'] += '\n';
    assert.notEqual(siteVersion(readBytes, paths, offlineSource), version);
    files['viewer/lib/app.js'] = files['viewer/lib/app.js'].slice(0, -1);
    assert.notEqual(siteVersion(readBytes, paths.slice(1), offlineSource), version);
    assert.notEqual(siteVersion(readBytes, paths, `${offlineSource}\n`), version);
});


test('serviceWorkerScript', () => {
    // The service worker script is offline.js as a classic script, which starts it with the site's version and files
    const script = serviceWorkerScript(offlineSource, 'v1', ['viewer/index.html', 'plan/lib/auto.js']);
    assert.ok(script.startsWith('// sw.js - the SageRoad web site\'s service worker (viewer/lib/offline.js)'));
    assert.ok(script.includes('\nfunction offlineWorker(scope, version, files) {\n'));
    assert.ok(!/^(?:import|export) /m.test(script));
    assert.ok(script.endsWith('offlineWorker(self, "v1", [\n    "viewer/index.html",\n    "plan/lib/auto.js"\n]);\n'));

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
    assert.deepEqual(messages, [`Wrote build/site/sw.js - version ${version}, 11 files\n`]);
    assert.deepEqual(Object.keys(written), ['build/site/sw.js']);
    assert.equal(written['build/site/sw.js'], serviceWorkerScript(offlineSource, version, paths));

    // A site that fails its checks - its service worker script isn't written
    files['viewer/lib/model.js'] = "import {parse} from 'schema-markdown/lib/parser.js';";
    const failed = runStaging(files);
    assert.deepEqual([failed.code, failed.written], [1, {}]);
    assert.deepEqual(failed.messages, [
        'error: viewer/lib/model.js: the import "schema-markdown/lib/parser.js" isn\'t a path - a worker has no import map\n' +
            'error: viewer/schema-markdown/lib/parser.js: it isn\'t imported by the page or the plan\'s worker\n'
    ]);

    // Its usage
    for (const argv of [[], ['a', 'b']]) {
        assert.deepEqual(runStaging(files, argv), {
            'code': 1, 'messages': ['usage: node tools/webSite.js <site directory>\n'], 'written': {}
        });
    }
});
