// Run with: node tests/demo-keys.test.js  (no browser, no network, no real key)
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const code = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const noop = () => {};
const el = () => ({ addEventListener: noop, classList: { add: noop, remove: noop, toggle: noop }, style: {} });
const context = {
    console: { log: noop, warn: noop, error: noop },
    window: { location: { href: 'https://localhost' }, addEventListener: noop },
    document: {
        readyState: 'loading', addEventListener: noop, getElementById: () => null,
        querySelector: () => null, querySelectorAll: () => [], createElement: el, body: el()
    },
    setTimeout, clearTimeout, alert: noop,
    fetch: async () => { throw new Error('network must not be called'); }
};
vm.createContext(context);
vm.runInContext(code + '\n;globalThis.__ASIL = ASILCalculator;', context);
const ASILCalculator = context.__ASIL;

function makeApp(key, provider = 'openai') {
    const app = Object.create(ASILCalculator.prototype);
    app.settings = { provider, apiKey: '' };
    app.isKeyValid = false;
    app.isDemoMode = false;
    app.apiKeyInput = { value: key };
    app.status = [];
    app.showKeyStatus = (msg, type) => app.status.push([msg, type]);
    app.updateSaveButtonState = noop;
    return app;
}

(async () => {
    // Demo keys are recognised but never reported as valid.
    for (const key of ['demo-openai-key', 'demo-anthropic-key', 'demo-openrouter-key']) {
        assert.strictEqual(ASILCalculator.isDemoKey(key), true);
        const app = makeApp(key);
        assert.strictEqual(await app.validateApiKey(key, 'openai'), false);
        await app.testApiKey();
        assert.strictEqual(app.isKeyValid, false, `${key} must not be valid`);
        assert.strictEqual(app.isDemoMode, true);
        assert.ok(!app.status.some(([m]) => m.includes('is valid')), 'no "valid" message for a demo key');
    }

    // A real-looking key is checked; a stale answer is ignored after the key changes.
    const app = makeApp('sk-real');
    let release;
    app.validateApiKey = () => new Promise((r) => { release = r; });
    const pending = app.testApiKey();
    app.apiKeyInput.value = 'sk-other';
    release(true);
    await pending;
    assert.strictEqual(app.isKeyValid, false, 'result for an old key must not apply to the new key');

    // And applies when nothing changed.
    const app2 = makeApp('sk-real');
    app2.validateApiKey = async () => true;
    await app2.testApiKey();
    assert.strictEqual(app2.isKeyValid, true);
    assert.strictEqual(app2.isDemoMode, false);

    console.log('demo-keys.test.js: all checks passed');
})().catch((e) => { console.error(e); process.exitCode = 1; });
