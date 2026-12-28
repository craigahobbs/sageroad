// chromeHelpers.js - a fake headless Chrome, for the page benchmark (tools/bench.js) - its process, its DevTools targets,
// and its page, whose expressions are evaluated as Chrome's are

import {createContext, runInContext} from 'node:vm';
import {EventEmitter} from 'node:events';
import {setImmediate} from 'node:timers';


// Create a fake Chrome - "times" is the page's clock's times, each time it's read, and "failures" is the number of its
// target requests, connections, and evaluations that fail first. Returns the benchmark's input and output functions
// ("spawn", "fetch", and "WebSocket"), and the "commands" that were run, the DevTools "messages" it was sent (each
// one's method and parameters), and the requested "urls".
export function fakeChrome({times = [], failures = {}} = {}) {
    const chrome = {'commands': [], 'messages': [], 'urls': [], 'page': null};
    const isFailure = (name) => {
        const count = failures[name] ?? 0;
        failures[name] = count - 1;
        return count > 0;
    };

    // Load a page - it's ready (its "app") after a few of its condition's checks, and a key draws its canvas's next frame
    let loads = 0;
    const load = () => {
        loads += 1;
        let checks = 0;
        const canvas = {'dataset': {'frame': '1'}};
        const page = createContext({
            setTimeout,
            'document': {'querySelector': () => canvas},
            'performance': {'now': () => times.shift()},
            'requestAnimationFrame': (callback) => setTimeout(callback, 0),
            canvas
        });
        page.window = page;
        Object.defineProperty(page, 'app', {'get': () => {
            checks += 1;
            return checks > 2 ? {'drawn': checks > 3} : undefined;
        }});
        chrome.page = page;
    };

    // The DevTools methods' results
    const methods = {
        'Page.navigate': ({url}, socket) => {
            load();
            setImmediate(() => {
                socket.event('Runtime.consoleAPICalled', {'args': [{'value': 'load'}, {'value': loads}, {'value': url}]});
                socket.event('Page.loadEventFired', {});
            });
            return {};
        },
        'Runtime.evaluate': async ({expression}) => {
            try {
                const value = await runInContext(expression, chrome.page);
                return {'result': {'type': typeof value, value}};
            } catch (error) {
                const exception = {'type': 'object', 'subtype': 'error', 'description': `${error}\n    at <anonymous>:1:1`};
                return {'result': exception, 'exceptionDetails': {'text': 'Uncaught', exception}};
            }
        },
        'Input.dispatchKeyEvent': ({type}) => {
            if (type === 'rawKeyDown') {
                setTimeout(() => {
                    chrome.page.canvas.dataset.frame = '2';
                }, 5);
            }
            return {};
        }
    };

    class FakeWebSocket {
        constructor(url) {
            this.url = url;
            chrome.urls.push(url);
            setImmediate(() => (isFailure('connect') ? this.onerror(new Error('refused')) : this.onopen()));
        }

        async send(text) {
            const {id, method, params} = JSON.parse(text);
            chrome.messages.push([method, params]);
            if (method === 'Runtime.evaluate' && isFailure('evaluate')) {
                this.onmessage({'data': JSON.stringify({id, 'error': {'message': 'Cannot find context'}})});
            } else {
                const result = await methods[method]?.(params, this) ?? {};
                this.onmessage({'data': JSON.stringify({id, result})});
            }
        }

        event(method, params) {
            this.onmessage({'data': JSON.stringify({method, params})});
        }

        close() {
            chrome.messages.push(['close', this.url]);
        }
    }

    return Object.assign(chrome, {
        'WebSocket': FakeWebSocket,
        'fetch': (url) => {
            chrome.urls.push(url);
            return isFailure('fetch') ? Promise.reject(new Error('refused')) : Promise.resolve(Response.json([
                {'type': 'service_worker', 'webSocketDebuggerUrl': 'ws://127.0.0.1/worker'},
                {'type': 'page', 'webSocketDebuggerUrl': 'ws://127.0.0.1/page'}
            ]));
        },
        'spawn': (command, args, options) => {
            const child = Object.assign(new EventEmitter(), {'kill': () => {
                chrome.messages.push(['kill']);
                setImmediate(() => child.emit('exit', null, 'SIGTERM'));
            }});
            chrome.commands.push({command, args, options, child});
            return child;
        }
    });
}
