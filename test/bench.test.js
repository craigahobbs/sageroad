import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {fakeChrome} from './chromeHelpers.js';
import {main} from '../tools/bench.js';
import {runNode} from './scriptHelpers.js';
import {setImmediate} from 'node:timers';
import test from 'node:test';


// The page's URL and its condition - its "app" isn't there at first, so the condition is an error, and then it isn't drawn
const url = 'http://127.0.0.1:8931/';
const condition = 'app.drawn';


// Create the benchmark's input and output functions, with a fake Chrome (see fakeChrome) - with its "output" and "errors"
// text, and the milliseconds of its "sleeps"
function benchIo(options) {
    const io = fakeChrome(options);
    return Object.assign(io, {
        'output': [],
        'errors': [],
        'sleeps': [],
        'sleep': (milliseconds) => {
            io.sleeps.push(milliseconds);
            return new Promise((resolve) => {
                setImmediate(resolve);
            });
        },
        'stdout': {'write': (text) => io.output.push(text)},
        'stderr': {'write': (text) => io.errors.push(text)}
    });
}


// Get Chrome's argument's value
function chromeArg({args}, name) {
    return args.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
}


test('bench.js', async () => {
    // The median time to the condition - the first of the four runs isn't counted, it warms the cache
    const io = benchIo({'times': [500, 120.4, 90.2, 100.7]});
    await main([url, condition], io);
    assert.deepEqual(io.output, ['median 101 ms (runs: 90, 101, 120)\n']);
    assert.deepEqual(io.errors, []);

    // Chrome is headless, with the default window - its profile directory is removed when it has exited
    const [chrome] = io.commands;
    assert.equal(io.commands.length, 1);
    assert.equal(chrome.command, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome');
    assert.deepEqual(chrome.options, {'stdio': 'ignore'});
    assert.ok(chrome.args.includes('--headless=new'));
    assert.equal(chromeArg(chrome, 'window-size'), '1100,900');
    assert.match(chromeArg(chrome, 'user-data-dir'), /sageroad-bench-/);
    assert.ok(!existsSync(chromeArg(chrome, 'user-data-dir')));

    // The page is the DevTools target that's a page, at the port Chrome was given
    assert.deepEqual(io.urls, [`http://127.0.0.1:${chromeArg(chrome, 'remote-debugging-port')}/json/list`, 'ws://127.0.0.1/page']);

    // Each run is a new navigation, with the browser's cache
    assert.deepEqual(io.messages.filter(([method]) => method === 'Page.navigate').map(([, params]) => params.url), [
        'about:blank', url, 'about:blank', url, 'about:blank', url, 'about:blank', url
    ]);
    assert.deepEqual(io.messages.find(([method]) => method === 'Network.setCacheDisabled'), [
        'Network.setCacheDisabled', {'cacheDisabled': false}
    ]);
    assert.deepEqual(io.messages.slice(-2), [['close', 'ws://127.0.0.1/page'], ['kill']]);
    assert.deepEqual(io.sleeps, [200, 200, 200, 200]);
});


test('bench.js options', async () => {
    // The last run's console messages are printed (its page is the fourth that's loaded - each run loads a blank page first)
    const io = benchIo({'times': [500, 80]});
    await main([url, condition, '--runs', '1', '--chrome', '/opt/chrome', '--window', '800,600', '--console'], io);
    assert.deepEqual(io.output, ['median 80 ms (runs: 80)\n', `load 4 ${url}\n`]);
    const [chrome] = io.commands;
    assert.equal(chrome.command, '/opt/chrome');
    assert.equal(chromeArg(chrome, 'window-size'), '800,600');
});


test('bench.js key', async () => {
    // The time from the key press to the next frame - each run reads the clock at the condition, the key press, and the frame
    const io = benchIo({'times': [500, 510, 550, 400, 1000, 1016.6]});
    await main([url, condition, '--runs', '1', '--key', 'ArrowLeft'], io);
    assert.deepEqual(io.output, ['median 17 ms (runs: 17)\n']);
    const key = {'code': 'ArrowLeft', 'key': 'ArrowLeft', 'windowsVirtualKeyCode': 37};
    assert.deepEqual(io.messages.filter(([method]) => method === 'Input.dispatchKeyEvent').map(([, params]) => params), [
        {'type': 'rawKeyDown', ...key}, {'type': 'keyUp', ...key}, {'type': 'rawKeyDown', ...key}, {'type': 'keyUp', ...key}
    ]);
});


test('bench.js, tried again', async () => {
    // Chrome is starting (its targets, and then its page, can't be reached), and the page isn't there to evaluate yet
    const io = benchIo({'times': [500, 80], 'failures': {'fetch': 2, 'connect': 1, 'evaluate': 2}});
    await main([url, condition, '--runs', '1'], io);
    assert.deepEqual(io.output, ['median 80 ms (runs: 80)\n']);
    assert.deepEqual(io.sleeps, [100, 100, 100, 200, 50, 50, 200]);
});


test('bench.js, a condition that isn\'t an expression', async () => {
    // It's an error at once - it isn't tried again
    const io = benchIo();
    await assert.rejects(main([url, 'app.drawn)'], io), {
        'message': 'Invalid condition "app.drawn)" - SyntaxError: Unexpected token \')\''
    });
    assert.equal(io.messages.filter(([method]) => method === 'Runtime.evaluate').length, 1);
    assert.deepEqual(io.messages.at(-1), ['kill']);

    // A page that can't be evaluated
    const failing = benchIo({'failures': {'evaluate': 100}});
    await assert.rejects(main([url, condition], failing), {'message': 'Could not evaluate the condition "app.drawn"'});
    assert.equal(failing.messages.filter(([method]) => method === 'Runtime.evaluate').length, 100);
});


test('bench.js, no Chrome', async () => {
    // Chrome can't be reached - it's stopped, and its profile directory is removed
    const io = benchIo({'failures': {'fetch': 100}});
    await assert.rejects(main([url, condition], io), {'message': 'Could not connect to Chrome'});
    assert.equal(io.urls.length, 100);
    assert.deepEqual(io.messages, [['kill']]);
    assert.ok(!existsSync(chromeArg(io.commands[0], 'user-data-dir')));
});


test('bench.js, Chrome exits', async () => {
    // Chrome exits as it starts - it isn't waited for again
    const io = benchIo({'failures': {'fetch': 100}});
    const {spawn} = io;
    io.spawn = (...args) => {
        const child = spawn(...args);
        child.kill = () => false;
        setImmediate(() => child.emit('exit', 1, null));
        return child;
    };
    await assert.rejects(main([url, condition], io), {'message': 'Could not connect to Chrome'});
});


test('bench.js, timed out', async (context) => {
    // Chrome doesn't answer - it's stopped after three minutes, and the benchmark exits
    context.mock.timers.enable({'apis': ['setTimeout']});
    const io = benchIo();
    const exits = [];
    io.fetch = () => new Promise((resolve, reject) => {
        io.exit = (code) => {
            exits.push(code);
            io.fetch = () => Promise.reject(new Error('exited'));
            reject(new Error('exited'));
        };
    });
    const running = assert.rejects(main([url, condition], io), {'message': 'Could not connect to Chrome'});
    context.mock.timers.tick(179999);
    assert.deepEqual([io.errors, io.messages, exits], [[], [], []]);
    context.mock.timers.tick(1);
    assert.deepEqual([io.errors, io.messages, exits], [['error: timed out\n'], [['kill']], [1]]);
    await running;
});


test('bench.js command line', async () => {
    assert.deepEqual(
        await runNode(['--import', './test/chromePreload.js', 'tools/bench.js', url, condition, '--runs', '1']),
        {'code': 0, 'stdout': 'median 123 ms (runs: 123)\n', 'stderr': ''}
    );
});
