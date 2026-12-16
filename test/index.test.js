import {readFileSync, readdirSync} from 'node:fs';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {runInNewContext} from 'node:vm';
import test from 'node:test';


// The project's directory
const projectDir = fileURLToPath(new URL('..', import.meta.url));


test('index.html', () => {
    const html = readFileSync(`${projectDir}static/index.html`, 'utf-8');

    // The page preloads every application module - all but the command line's, the web site's staging's, and the
    // web site's service worker's (the planning tools' are imported when a plan is run) - and the schema-markdown
    // modules they import
    const preloads = [...html.matchAll(/<link rel="modulepreload" href="([^"]+)">/g)].map((match) => match[1]);
    const notPage = new Set(['cli.js', 'offline.js', 'webSite.js']);
    const modules = readdirSync(`${projectDir}lib`).filter((name) => name.endsWith('.js') && !notPage.has(name)).
        map((name) => `lib/${name}`).sort();
    const packageModules = ['parser.js', 'schema.js', 'schemaUtil.js', 'typeModel.js'].map((name) => `schema-markdown/lib/${name}`);
    assert.deepEqual(preloads, [...modules, ...packageModules]);

    // The modules import the schema-markdown package by its path (the staging rewrites them) - a worker has no import
    // map, so the page hasn't one either
    assert.equal(html.includes('importmap'), false);

    // The application's element links the example plan, and its service worker - and the page links its manifest
    assert.ok(html.includes('<div id="sageroad" data-example="example/example.json" data-offline="sw.js"></div>'));
    assert.ok(html.includes('<link rel="manifest" href="manifest.webmanifest">'));
});


test('viewer/index.html', () => {
    // SageRoad's old address, "viewer/", is redirected to the site's root - a plan URL argument that's relative to the
    // old address is made relative to the root's, and the other arguments are as they were
    const html = readFileSync(`${projectDir}static/viewer/index.html`, 'utf-8');
    const [, script] = html.match(/<script>([^<]*)<\/script>/);
    const redirect = (search, hash) => {
        const replaced = [];
        runInNewContext(script, {'window': {'location': {search, hash, 'replace': (url) => replaced.push(url)}}});
        return replaced;
    };
    assert.deepEqual(redirect('', ''), ['../']);
    assert.deepEqual(redirect('?debug', '#url=../example/example.json'), ['../?debug#url=viewer/../example/example.json']);
    assert.deepEqual(redirect('', '#var.vOption=1&url=plan.json'), ['../#var.vOption=1&url=viewer/plan.json']);
    assert.deepEqual(redirect('', '#url=https://example.com/plan.json'), ['../#url=https://example.com/plan.json']);
    assert.deepEqual(redirect('', '#url=/plans/plan.json'), ['../#url=/plans/plan.json']);
    assert.deepEqual(redirect('', "#var.vFile='local%3Aplan.json'"), ["../#var.vFile='local%3Aplan.json'"]);
});
