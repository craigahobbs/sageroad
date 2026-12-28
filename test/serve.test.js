import {join, relative} from 'node:path';
import {runNode, testDirectory} from './scriptHelpers.js';
import {EventEmitter} from 'node:events';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {main} from '../tools/serve.js';
import process from 'node:process';
import test from 'node:test';


// Start the server with arguments (its port is any that's free) - it's stopped after the test. Returns its message, its
// origin, and the browser commands it ran.
async function serve(context, args, platform = 'darwin') {
    const commands = [];
    const messages = [];
    const origin = await new Promise((resolve) => {
        const code = main(args, {
            platform,
            'createServer': (listener) => {
                const server = createServer(listener);
                context.after(() => {
                    server.close();
                    server.closeAllConnections();
                });
                server.on('listening', () => resolve(`http://127.0.0.1:${server.address().port}`));
                return server;
            },
            'spawn': (command, commandArgs, options) => {
                const browser = Object.assign(new EventEmitter(), {'isUnref': false, 'unref': () => {
                    browser.isUnref = true;
                }});
                commands.push({command, 'args': commandArgs, options, browser});
                return browser;
            },
            'stdout': {'write': (text) => messages.push(text)}
        });
        assert.equal(code, 0);
    });
    return {commands, messages, origin};
}


// Get a response's status, content type, and text
async function get(url, options = {}) {
    const response = await fetch(url, options);
    return [response.status, response.headers.get('Content-Type'), await response.text()];
}


const notFound = [404, 'text/plain', 'Not found\n'];


test('serve.js files', async (context) => {
    const directory = testDirectory(context, {
        'site/index.html': '<p>Home</p>', 'site/lib/app.js': 'app();', 'site/a b.PNG': 'PNG', 'site/data.bin': 'data',
        'site/empty/x.md': '#', 'site2/secret.txt': 'secret', 'secret.txt': 'secret'
    });
    const site = join(directory, 'site');
    const {commands, messages, origin} = await serve(context, [site, '0']);
    assert.deepEqual(messages, [`Serving "${site}" at ${origin}/ (Ctrl-C to stop)\n`]);
    assert.deepEqual(commands, []);

    // A directory's page, and files - their content types are their extensions'
    assert.deepEqual(await get(`${origin}/`), [200, 'text/html; charset=utf-8', '<p>Home</p>']);
    assert.deepEqual(await get(`${origin}/lib/app.js?x=1`), [200, 'text/javascript; charset=utf-8', 'app();']);
    assert.deepEqual(await get(`${origin}/a%20b.PNG`), [200, 'image/png', 'PNG']);
    assert.deepEqual(await get(`${origin}/data.bin`), [200, 'application/octet-stream', 'data']);
    const response = await fetch(`${origin}/data.bin`, {'method': 'HEAD'});
    assert.deepEqual([response.status, response.headers.get('Cache-Control'), await response.text()], [200, 'no-cache', '']);

    // Not found - a file that isn't there, a directory without a page, a path that isn't valid, another method, a file
    // outside the directory (its parent's, and one whose name starts with the directory's), and a plan's
    for (const path of ['none.txt', 'empty/', '%', '..%2Fsecret.txt', '..%2Fsite2%2Fsecret.txt', 'plan/plan.json']) {
        assert.deepEqual(await get(`${origin}/${path}`), notFound, path);
    }
    assert.deepEqual(await get(`${origin}/`, {'method': 'POST'}), notFound);
});


test('serve.js directories', async (context) => {
    const directory = testDirectory(context, {'index.html': 'Home'});

    // A relative directory, and the root directory
    const {origin} = await serve(context, [relative(process.cwd(), directory), '0']);
    assert.deepEqual(await get(`${origin}/`), [200, 'text/html; charset=utf-8', 'Home']);
    const root = await serve(context, ['/', '0']);
    assert.deepEqual(await get(`${root.origin}${directory}/index.html`), [200, 'text/html; charset=utf-8', 'Home']);
});


test('serve.js plan', async (context) => {
    const directory = testDirectory(context, {
        'site/index.html': 'Home', "plans/Bob's road.json": '{}', 'plans/road.png': 'PNG', 'x.json': '{}'
    });
    const site = join(directory, 'site');
    const planPath = join(directory, "plans/Bob's road.json");

    // The plan's directory is the site's "plan/" - and the application's URL views the plan
    const {commands, messages, origin} = await serve(context, [site, '0', '--plan', planPath, '--open']);
    const url = `${origin}/#var.vFile='plan%2FBob%27s%20road.json'`;
    assert.deepEqual(messages, [`Serving "${site}" at ${url} (Ctrl-C to stop)\n`]);
    assert.deepEqual(await get(`${origin}/plan/Bob's%20road.json`), [200, 'application/json', '{}']);
    assert.deepEqual(await get(`${origin}/plan/road.png`), [200, 'image/png', 'PNG']);
    assert.deepEqual(await get(`${origin}/plan/..%2Fx.json`), notFound);
    assert.deepEqual(await get(`${origin}/`), [200, 'text/html; charset=utf-8', 'Home']);

    // The URL is opened in the web browser, which doesn't keep the server from stopping
    const [{command, args, options, browser}] = commands;
    assert.equal(commands.length, 1);
    assert.deepEqual([command, args, options], ['open', [url], {'stdio': 'ignore', 'detached': true}]);
    assert.equal(browser.isUnref, true);

    // The browser's command can't be run
    browser.emit('error', new Error('ENOENT'));
    assert.deepEqual(messages.slice(1), [`Could not run "open" - open ${url} in your web browser\n`]);
});


test('serve.js open, by platform', async (context) => {
    const directory = testDirectory(context);
    for (const [platform, command] of [['win32', 'explorer.exe'], ['linux', 'xdg-open']]) {
        const {commands, origin} = await serve(context, [directory, '0', '--open'], platform);
        assert.deepEqual(commands.map((item) => [item.command, item.args]), [[command, [`${origin}/`]]]);
    }
});


test('serve.js usage', async () => {
    const usage = {
        'code': 1, 'stdout': '', 'stderr': 'usage: node tools/serve.js <directory> [port] [--plan <plan.json>] [--open]\n'
    };
    assert.deepEqual(await runNode(['tools/serve.js']), usage);
    for (const args of [['a', '1', 'b'], ['--unknown'], ['a', 'port'], ['a', '--plan']]) {
        const messages = [];
        assert.equal(main(args, {'stderr': {'write': (text) => messages.push(text)}}), 1);
        assert.deepEqual(messages, [usage.stderr]);
    }
});
