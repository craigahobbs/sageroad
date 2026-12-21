import {fakeBrowser, fire, flush, startApp} from './appHelpers.js';
import assert from 'node:assert/strict';
import test from 'node:test';


// A fake service worker - its state, its messages, and its event listeners
function fakeWorker(state = 'installed') {
    const worker = {
        state,
        'messages': [],
        'listeners': new Map(),
        'postMessage': (message) => worker.messages.push(message),
        'addEventListener': (type, listener) => worker.listeners.set(type, listener)
    };
    return worker;
}


// Give a fake browser a fake service worker container - its controller (null on the site's first visit), its
// registration's waiting version, and its registration's error (or null). The container records its registrations'
// URLs, and its and its registration's event listeners.
function fakeContainer(browser, {controller = null, waiting = null, error = null} = {}) {
    const registration = {
        waiting,
        'installing': null,
        'listeners': new Map(),
        'addEventListener': (type, listener) => registration.listeners.set(type, listener)
    };
    const container = {
        controller,
        registration,
        'urls': [],
        'listeners': new Map(),
        'register': (url) => {
            container.urls.push(url);
            return error !== null ? Promise.reject(error) : Promise.resolve(registration);
        },
        'addEventListener': (type, listener) => container.listeners.set(type, listener)
    };
    Object.defineProperty(browser.window.navigator, 'serviceWorker', {'value': container, 'configurable': true});
    return container;
}


// Start the application on the web site - its page element's "data-offline" attribute is its service worker's URL
async function startSite(context, options = {}) {
    const browser = fakeBrowser(context);
    browser.main.dataset.offline = 'sw.js';
    const container = fakeContainer(browser, options);
    const app = await startApp(browser);
    return {browser, container, app};
}


// The update notice's text - null if it isn't shown
function noticeText(browser) {
    return browser.document.getElementById('sageroad-update')?.textContent ?? null;
}


// A new version is installed - it's waiting, once its state is "installed"
function installVersion(container, worker) {
    const {registration} = container;
    registration.installing = worker;
    registration.listeners.get('updatefound')();
    worker.state = 'installed';
    registration.waiting = worker;
    worker.listeners.get('statechange')();
}


test('the application offline, its first version', async (context) => {
    // The site's service worker is registered - its first version isn't an update
    const {browser, container} = await startSite(context);
    assert.deepEqual(container.urls, ['sw.js']);
    assert.equal(noticeText(browser), null);
    installVersion(container, fakeWorker('installing'));
    assert.equal(noticeText(browser), null);
    assert.equal(browser.main.querySelector('h1').textContent, 'SageRoad');
});


test('the application offline, an update', async (context) => {
    // A new version is waiting when the page loads - the update notice is shown
    const worker = fakeWorker();
    const {browser, container} = await startSite(context, {'controller': fakeWorker('activated'), 'waiting': worker});
    assert.equal(noticeText(browser), 'A new version of SageRoad is ready. Update');
    assert.equal(browser.document.getElementById('sageroad-update').getAttribute('role'), 'status');

    // Another version is installed - the notice isn't shown twice
    const later = fakeWorker('installing');
    installVersion(container, later);
    assert.equal(browser.document.querySelectorAll('#sageroad-update').length, 1);

    // Update - the version that's waiting is told to update (the later one - it replaced the first), and when it's the
    // page's, the page reloads
    fire(browser, browser.document.querySelector('#sageroad-update button'), 'click');
    assert.deepEqual([worker.messages, later.messages], [[], ['update']]);
    assert.deepEqual(browser.errors, []);

    // No version is waiting any more (another tab updated) - there's none to tell
    container.registration.waiting = null;
    fire(browser, browser.document.querySelector('#sageroad-update button'), 'click');
    assert.deepEqual([worker.messages, later.messages, browser.errors], [[], ['update'], []]);
    container.listeners.get('controllerchange')();
    assert.deepEqual(browser.errors, ['Not implemented: navigation to another Document']);
});


test('the application offline, an update found while the page is open', async (context) => {
    // A new version is found - it's the notice's once it's installed (not while it's installing)
    const {browser, container} = await startSite(context, {'controller': fakeWorker('activated')});
    assert.equal(noticeText(browser), null);
    const worker = fakeWorker('installing');
    container.registration.installing = worker;
    container.registration.listeners.get('updatefound')();
    worker.listeners.get('statechange')();
    assert.equal(noticeText(browser), null);
    worker.state = 'installed';
    container.registration.waiting = worker;
    worker.listeners.get('statechange')();
    assert.equal(noticeText(browser), 'A new version of SageRoad is ready. Update');
});


test('the application offline, without a service worker', async (context) => {
    // A service worker that can't be registered - the application works online
    const {browser, container} = await startSite(context, {'error': new Error('The operation is insecure.')});
    await flush();
    assert.deepEqual(container.urls, ['sw.js']);
    assert.deepEqual([noticeText(browser), container.listeners.size], [null, 0]);
    assert.equal(browser.main.querySelector('h1').textContent, 'SageRoad');

    // A page whose element has no "data-offline" attribute isn't offline - and a browser without service workers isn't
    const notOffline = fakeBrowser(context);
    const notOfflineContainer = fakeContainer(notOffline);
    await startApp(notOffline);
    assert.deepEqual(notOfflineContainer.urls, []);
    const noWorkers = fakeBrowser(context);
    noWorkers.main.dataset.offline = 'sw.js';
    assert.equal(noWorkers.window.navigator.serviceWorker, undefined);
    await startApp(noWorkers);
    assert.equal(noticeText(noWorkers), null);
});
