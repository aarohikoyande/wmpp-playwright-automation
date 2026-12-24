"use strict";

const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const { readFileSync } = require("node:fs");
const { createRequire } = require("node:module");
const { dirname } = require("node:path");
const { before, after, test } = require("node:test");
const vm = require("node:vm");
const { chromium } = require("@playwright/test");
const { debug } = require("playwright-core/lib/utilsBundle");
const {
    captureIsolatedStructuralEvidence: captureSharedPage,
    captureOfflineStructuralEvidence,
} = require("../../src/helpers/IsolatedStructuralEvidenceCapture");

// Exercise the private core on synthetic pages without exposing a shared-page production API.
const helperPath = require.resolve("../../src/helpers/IsolatedStructuralEvidenceCapture");
const source = readFileSync(helperPath, "utf8");
const internalModule = { exports: {} };
const loadInternals = vm.runInThisContext(
    `(function (require, module, __filename, __dirname) { ${source}
        module.exports.__test = { capturePageInWorker, buildEvidence };
    })`,
    { filename: helperPath },
);
loadInternals(createRequire(helperPath), internalModule, helperPath, dirname(helperPath));
const { capturePageInWorker, buildEvidence } = internalModule.exports.__test;

async function captureIsolatedStructuralEvidence(page) {
    const { records } = await capturePageInWorker(page);
    return buildEvidence(records);
}

let browser;

before(async () => {
    browser = await chromium.launch({ headless: true });
});

after(async () => {
    await browser.close();
});

async function offlinePage(run) {
    const context = await browser.newContext({ offline: true, serviceWorkers: "block" });
    await context.route("**/*", (route) => route.abort());
    const page = await context.newPage();
    const requests = [];
    page.on("request", (request) => requests.push(request.url()));
    try {
        await run(page);
        assert.deepEqual(requests, []);
    } finally {
        await context.close();
    }
}

function assertCode(code) {
    return (error) => error?.name === "IsolatedEvidenceError" && error.code === code;
}

function interceptFirstEvaluation(page, hook) {
    return {
        context: () => ({
            newCDPSession: async () => {
                const session = await page.context().newCDPSession(page);
                const send = session.send.bind(session);
                let evaluations = 0;
                session.send = async (method, params) => {
                    const result = await send(method, params);
                    if (method === "Runtime.evaluate" && ++evaluations === 1) await hook();
                    return result;
                };
                return session;
            },
        }),
    };
}

function fakePage(records) {
    const methods = [];
    let evaluations = 0;
    const session = {
        on() {},
        async send(method, params) {
            methods.push({ method, params });
            if (method === "Page.getFrameTree") {
                return { frameTree: { frame: { id: "frame", loaderId: "loader" } } };
            }
            if (method === "Page.createIsolatedWorld") return { executionContextId: 7 };
            if (method === "Runtime.evaluate") {
                if (++evaluations === 1) return { result: { type: "object", value: { status: 0, records } } };
                return { result: { type: "number", value: 0 } };
            }
            return {};
        },
        async detach() {},
    };
    return { page: { context: () => ({ newCDPSession: async () => session }) }, methods, session };
}

test("isolated capture rejects page-prototype tampering and redacts synthetic values", async () => {
    await offlinePage(async (page) => {
        await page.setContent(`
            <main>
                <h1>SYNTHETIC_HEADING_SECRET</h1>
                <fieldset><legend>SYNTHETIC_GROUP_SECRET</legend>
                    <label for="SYNTHETIC_ID_SECRET">SYNTHETIC_LABEL_SECRET</label>
                    <input id="SYNTHETIC_ID_SECRET" name="SYNTHETIC_NAME_SECRET" type="password"
                        value="SYNTHETIC_PASSWORD_SECRET" placeholder="SYNTHETIC_PLACEHOLDER_SECRET"
                        role="SYNTHETIC_ROLE_SECRET" aria-label="SYNTHETIC_ARIA_SECRET"
                        aria-describedby="SYNTHETIC_REFERENCE_SECRET">
                </fieldset>
                <a href="https://synthetic.invalid/SYNTHETIC_DESTINATION_SECRET">Synthetic link</a>
            </main>
        `);
        await page.evaluate(() => {
            const original = window.getComputedStyle;
            window.getComputedStyle = function (...args) {
                document.body.setAttribute("data-synthetic-side-effect", "changed");
                return original.apply(this, args);
            };
            Set.prototype.has = function () { return true; };
            WeakMap.prototype.has = function () { return true; };
            WeakMap.prototype.get = function () { return document.querySelector("input").value; };
            Element.prototype.getAttribute = function () { return "SYNTHETIC_API_SECRET"; };
        });
        const beforeMarkup = await page.evaluate(() => document.documentElement.outerHTML);
        const evidence = await captureIsolatedStructuralEvidence(page);
        assert.equal(await page.evaluate(() => document.documentElement.outerHTML), beforeMarkup);
        assert.equal(await page.evaluate(() => document.body.hasAttribute("data-synthetic-side-effect")), false);
        const serialized = JSON.stringify(evidence);
        for (const secret of [
            "SYNTHETIC_HEADING_SECRET", "SYNTHETIC_GROUP_SECRET", "SYNTHETIC_ID_SECRET",
            "SYNTHETIC_NAME_SECRET", "SYNTHETIC_LABEL_SECRET", "SYNTHETIC_PASSWORD_SECRET",
            "SYNTHETIC_PLACEHOLDER_SECRET", "SYNTHETIC_ARIA_SECRET", "SYNTHETIC_REFERENCE_SECRET",
            "SYNTHETIC_ROLE_SECRET", "SYNTHETIC_DESTINATION_SECRET", "synthetic.invalid", "SYNTHETIC_API_SECRET",
        ]) assert.equal(serialized.includes(secret), false);
        const password = evidence.controls.find((item) => item.type === "password");
        assert.ok(password);
        assert.match(password.ref, /^node-\d+$/);
        assert.equal(password.labelRefs.length, 1);
        assert.ok(evidence.labels.some((label) =>
            label.ref === password.labelRefs[0] && label.controlRef === password.ref));
        assert.ok(evidence.groups.some((group) => group.ref === password.groupRef));
        assert.equal(evidence.headings[0].level, 1);
        assert.equal(evidence.links.length, 1);
    });
});

test("excludes hidden and zero-scale controls while preserving contents and closed summaries", async () => {
    await offlinePage(async (page) => {
        await page.setContent(`
            <main>
                <div hidden><input type="password" role="button"></div>
                <div aria-hidden="true"><input type="tel" aria-hidden="false"></div>
                <div style="display:none"><input type="url"></div>
                <div style="visibility:hidden"><input type="search" style="visibility:visible"></div>
                <div style="opacity:0"><input type="color"></div>
                <div style="transform:scale(0)"><input type="month"></div>
                <div style="transform:rotate(45deg) scaleX(0)"><input type="week"></div>
                <input type="hidden" role="link">
                <details><summary><button type="reset">Summary</button></summary>
                    <input type="number"><summary><button type="submit">Other</button></summary>
                </details>
                <div role="group" style="display:contents;content-visibility:auto">
                    <span hidden>Synthetic hidden</span>
                    <label for="visible">Visible label</label><input id="visible" type="email">
                </div>
                <input type="date">
            </main>
        `);
        const evidence = await captureIsolatedStructuralEvidence(page);
        assert.deepEqual(evidence.controls.map((item) => item.type).sort(), ["date", "email", "reset"]);
        assert.equal(evidence.buttons.length, 1);
        assert.equal(evidence.links.length, 0);
        const email = evidence.controls.find((item) => item.type === "email");
        assert.ok(evidence.groups.some((group) => group.ref === email.groupRef));
        assert.equal(email.labelRefs.length, 1);
        assert.ok(evidence.labels.some((label) => label.ref === email.labelRefs[0] && label.controlRef === email.ref));
    });
});

test("unsupported clipping, filters and complex transforms abort without evidence", async () => {
    await offlinePage(async (page) => {
        for (const style of [
            "width:0;height:0;overflow:hidden",
            "filter:opacity(0)",
            "clip-path:inset(100%)",
            "transform:rotate(45deg)",
            "opacity:0.5",
            "content-visibility:auto",
        ]) {
            await page.setContent(`<input type="date"><div style="${style}"><input type="email"></div>`);
            await assert.rejects(captureIsolatedStructuralEvidence(page), assertCode("UNSUPPORTED_DOCUMENT"));
        }
    });
});

test("rejects oversized documents and embedded frames", async () => {
    await offlinePage(async (page) => {
        await page.setContent(`<main>${"<span></span>".repeat(2050)}</main>`);
        await assert.rejects(captureIsolatedStructuralEvidence(page), assertCode("LIMIT_EXCEEDED"));
        await page.setContent('<main><iframe srcdoc="<p>synthetic</p>"></iframe></main>');
        await assert.rejects(captureIsolatedStructuralEvidence(page), assertCode("UNSUPPORTED_FRAME"));
    });
});

test("aborts if the synthetic DOM changes after extraction", async () => {
    await offlinePage(async (page) => {
        await page.setContent('<input type="text">');
        const intercepted = interceptFirstEvaluation(page, async () => {
            await page.evaluate(() => document.body.setAttribute("data-synthetic-change", "changed"));
        });
        await assert.rejects(captureIsolatedStructuralEvidence(intercepted), assertCode("DOCUMENT_CHANGED"));
    });
});

test("aborts if a value-driven CSS change alters structural evidence", async () => {
    await offlinePage(async (page) => {
        await page.setContent(`
            <style>input:placeholder-shown { display: none; }</style>
            <input type="text" placeholder="Synthetic" value="Synthetic">
        `);
        const intercepted = interceptFirstEvaluation(page, async () => {
            await page.evaluate(() => { document.querySelector("input").value = ""; });
        });
        await assert.rejects(captureIsolatedStructuralEvidence(intercepted), assertCode("DOCUMENT_CHANGED"));
    });
});

test("aborts if the synthetic page navigates during capture", async () => {
    await offlinePage(async (page) => {
        await page.setContent('<input type="text">');
        const intercepted = interceptFirstEvaluation(page, async () => {
            await page.goto("about:blank");
        });
        await assert.rejects(captureIsolatedStructuralEvidence(intercepted), assertCode("DOCUMENT_CHANGED"));
    });
});

test("rejects invalid or excessive protocol records without returning partial evidence", async () => {
    const cases = [
        [[1, 1, 0, 0, 0, 0, 0, 0, 3, -1]],
        [[5, 0, 0, 0, 0, 0, 0, 0, -1, 4]],
        [[6, 0, 4, 0, 0, 0, 0, 0, 1, -1], [6, 0, 4, 0, 0, 0, 0, 0, 0, -1]],
        [[1, 1, "SYNTHETIC_SECRET", 0, 0, 0, 0, 0, -1, -1]],
        [[1, 1, 0, 0, 0, 2, 0, 0, -1, -1]],
        [[7, 0, 0, 0, 0, 0, 2, 0, -1, -1]],
        [new Array(10)],
        Array.from({ length: 513 }, () => [1, 1, 0, 0, 0, 0, 0, 0, -1, -1]),
    ];
    for (const records of cases) {
        const fake = fakePage(records);
        await assert.rejects(captureIsolatedStructuralEvidence(fake.page), assertCode("INVALID_EVIDENCE"));
        const evaluations = fake.methods.filter((entry) => entry.method === "Runtime.evaluate");
        assert.ok(evaluations.every((entry) => entry.params.contextId === 7));
        assert.equal(fake.methods.some((entry) => entry.method.startsWith("DOMSnapshot.")), false);
        assert.equal(fake.methods.some((entry) => entry.method.startsWith("Accessibility.")), false);
        const world = fake.methods.find((entry) => entry.method === "Page.createIsolatedWorld");
        assert.equal(world.params.grantUniveralAccess, undefined);
    }
});

test("refuses debug configurations before creating a protocol session", async () => {
    const previous = process.env.DEBUG;
    let called = false;
    process.env.DEBUG = "pw:protocol";
    try {
        const page = { context: () => ({ newCDPSession: async () => { called = true; } }) };
        await assert.rejects(captureIsolatedStructuralEvidence(page), assertCode("UNSAFE_DEBUG_CONFIGURATION"));
        assert.equal(called, false);
    } finally {
        if (previous === undefined) delete process.env.DEBUG;
        else process.env.DEBUG = previous;
    }
});

test("refuses previously enabled protocol logging after DEBUG is cleared", async () => {
    await offlinePage(async (page) => {
        const secret = "SYNTHETIC_URL_FRAGMENT_SECRET";
        await page.goto(`about:blank#${secret}`);
        await page.setContent('<input type="text">');
        const previousEnv = process.env.DEBUG;
        const previousNamespaces = debug.disable();
        const previousLog = debug.log;
        const logs = [];
        try {
            debug.log = (...args) => logs.push(args.join(" "));
            debug.enable("pw:protocol");
            delete process.env.DEBUG;
            assert.equal(debug.enabled("pw:protocol"), true);
            await assert.rejects(captureIsolatedStructuralEvidence(page), assertCode("UNSAFE_DEBUG_CONFIGURATION"));
            assert.equal(logs.join("\n").includes(secret), false);
        } finally {
            debug.disable();
            if (previousNamespaces) debug.enable(previousNamespaces);
            if (previousEnv === undefined) delete process.env.DEBUG;
            else process.env.DEBUG = previousEnv;
            debug.log = previousLog;
        }
    });
});

test("aborts before querying the frame tree if protocol logging is enabled during setup", async () => {
    const previousEnv = process.env.DEBUG;
    const previousNamespaces = debug.disable();
    const fake = fakePage([]);
    const send = fake.session.send.bind(fake.session);
    let detached = false;
    fake.session.detach = async () => { detached = true; };
    fake.session.send = async (method, params) => {
        const result = await send(method, params);
        if (method === "Page.enable") {
            debug.enable("pw:protocol");
            delete process.env.DEBUG;
        }
        return result;
    };
    try {
        await assert.rejects(captureIsolatedStructuralEvidence(fake.page), assertCode("UNSAFE_DEBUG_CONFIGURATION"));
        assert.equal(fake.methods.some((entry) => entry.method === "Page.getFrameTree"), false);
        assert.equal(detached, true);
    } finally {
        debug.disable();
        if (previousNamespaces) debug.enable(previousNamespaces);
        if (previousEnv === undefined) delete process.env.DEBUG;
        else process.env.DEBUG = previousEnv;
    }
});

test("refuses capture if the audited logger interface or version is unavailable", async () => {
    const bundlePath = require.resolve("playwright-core/lib/utilsBundle");
    const versionPath = require.resolve("playwright-core/package.json");
    require("playwright-core/package.json");
    const bundleModule = require.cache[bundlePath];
    const versionModule = require.cache[versionPath];
    const originalBundle = bundleModule.exports;
    const originalVersion = versionModule.exports;
    let called = false;
    const page = { context: () => ({ newCDPSession: async () => { called = true; } }) };
    try {
        bundleModule.exports = {};
        await assert.rejects(captureIsolatedStructuralEvidence(page), assertCode("UNSAFE_DEBUG_CONFIGURATION"));
        bundleModule.exports = originalBundle;
        versionModule.exports = { ...originalVersion, version: "0.0.0" };
        await assert.rejects(captureIsolatedStructuralEvidence(page), assertCode("UNSAFE_DEBUG_CONFIGURATION"));
        assert.equal(called, false);
    } finally {
        bundleModule.exports = originalBundle;
        versionModule.exports = originalVersion;
    }
});

test("redacts protocol failures and emits no sensitive console output", async () => {
    const secret = "SYNTHETIC_PROTOCOL_SECRET";
    const logs = [];
    const originals = { log: console.log, warn: console.warn, error: console.error };
    console.log = console.warn = console.error = (...args) => logs.push(args);
    try {
        const page = { context: () => ({ newCDPSession: async () => { throw new Error(secret); } }) };
        await assert.rejects(captureIsolatedStructuralEvidence(page), (error) => {
            assert.ok(assertCode("PROTOCOL_FAILURE")(error));
            assert.equal(String(error.stack).includes(secret), false);
            return true;
        });
        const fake = fakePage([]);
        const send = fake.session.send.bind(fake.session);
        fake.session.send = async (method, params) => {
            if (method === "Page.getFrameTree") throw new Error(secret);
            return send(method, params);
        };
        await assert.rejects(captureIsolatedStructuralEvidence(fake.page), (error) => {
            assert.ok(assertCode("PROTOCOL_FAILURE")(error));
            assert.equal(String(error.stack).includes(secret), false);
            return true;
        });
        assert.deepEqual(logs, []);
    } finally {
        Object.assign(console, originals);
    }
});

test("the public shared-page API fails before accessing the supplied page", async () => {
    let accessed = false;
    const page = { context() { accessed = true; throw new Error("SYNTHETIC_SECRET"); } };
    await assert.rejects(captureSharedPage(page), assertCode("WORKER_REQUIRED"));
    assert.equal(accessed, false);
});

test("owned worker captures only structural metadata despite concurrent parent protocol logging", async () => {
    const secret = "SYNTHETIC_WORKER_SECRET";
    const previousEnv = process.env.DEBUG;
    const previousNamespaces = debug.disable();
    const previousLog = debug.log;
    const logs = [];
    debug.log = (...args) => logs.push(args.join(" "));
    debug.enable("pw:protocol");
    const toggler = setInterval(() => debug.enable("pw:protocol"), 1);
    try {
        const evidence = await captureOfflineStructuralEvidence(`
            <script>document.write('<button type="submit">Injected</button>')</script>
            <fieldset><label for="x">${secret}</label>
            <input id="x" type="password" value="${secret}" aria-label="${secret}"></fieldset>
        `);
        assert.equal(evidence.controls.length, 1);
        assert.equal(evidence.buttons.length, 0);
        assert.equal(evidence.controls[0].type, "password");
        assert.equal(evidence.controls[0].labelRefs.length, 1);
        assert.ok(evidence.groups.some((group) => group.ref === evidence.controls[0].groupRef));
        assert.equal(JSON.stringify(evidence).includes(secret), false);
        assert.equal(logs.join("\n").includes(secret), false);
    } finally {
        clearInterval(toggler);
        debug.disable();
        if (previousNamespaces) debug.enable(previousNamespaces);
        if (previousEnv === undefined) delete process.env.DEBUG;
        else process.env.DEBUG = previousEnv;
        debug.log = previousLog;
    }
});

test("worker protocol logger policy stays locked and rejects an untrustworthy logger", () => {
    const script = `
        const fs = require("node:fs");
        const vm = require("node:vm");
        const { createRequire } = require("node:module");
        const { dirname } = require("node:path");
        const path = process.argv[1];
        const source = fs.readFileSync(path, "utf8");
        const loaded = { exports: {} };
        const factory = vm.runInThisContext("(function(require,module,__filename,__dirname){" +
            source + "\\nmodule.exports.__install = installWorkerLoggingPolicy;\\n})");
        factory(createRequire(path), loaded, path, dirname(path));
        const { debug } = require("playwright-core/lib/utilsBundle");
        const bad = process.argv[2] === "bad";
        if (bad) Object.defineProperty(debug, "enabled", { value: () => true, configurable: false });
        try {
            loaded.exports.__install();
            if (bad) process.exitCode = 1;
            debug.enable("pw:protocol");
            const descriptor = Object.getOwnPropertyDescriptor(debug, "enabled");
            if (debug.enabled("pw:protocol") || descriptor.writable || descriptor.configurable) process.exitCode = 2;
        } catch (error) {
            if (!bad || error.code !== "UNSAFE_DEBUG_CONFIGURATION") process.exitCode = 3;
        }
    `;
    const env = {};
    for (const name of ["SystemRoot", "WINDIR", "PATH", "TEMP", "TMP", "LOCALAPPDATA", "USERPROFILE", "HOME"]) {
        if (process.env[name] !== undefined) env[name] = process.env[name];
    }
    for (const mode of ["normal", "bad"]) {
        const result = spawnSync(process.execPath, ["-e", script, helperPath, mode], {
            env, encoding: "utf8", timeout: 5000, windowsHide: true,
        });
        assert.equal(result.error, undefined);
        assert.equal(result.status, 0, `${mode}: ${result.stderr}`);
        assert.equal(result.stdout, "");
        assert.equal(result.stderr, "");
    }
});

test("locked worker logging prevents an in-flight CDP response from reaching the logger", () => {
    const script = `
        const fs = require("node:fs");
        const vm = require("node:vm");
        const { createRequire } = require("node:module");
        const { dirname } = require("node:path");
        const path = process.argv[1];
        const source = fs.readFileSync(path, "utf8");
        const loaded = { exports: {} };
        const factory = vm.runInThisContext("(function(require,module,__filename,__dirname){" +
            source + "\\nmodule.exports.__install = installWorkerLoggingPolicy;\\n})");
        factory(createRequire(path), loaded, path, dirname(path));
        loaded.exports.__install();
        const { debug } = require("playwright-core/lib/utilsBundle");
        const { chromium } = require("@playwright/test");
        const logs = [];
        debug.log = (...args) => logs.push(args.join(" "));
        (async () => {
            const browser = await chromium.launch();
            try {
                const context = await browser.newContext({ offline: true, serviceWorkers: "block" });
                let requests = 0;
                context.on("request", () => { requests++; });
                await context.route("**/*", route => route.abort());
                const page = await context.newPage();
                await page.goto("about:blank#SYNTHETIC_PROTOCOL_FRAGMENT_SECRET");
                const session = await context.newCDPSession(page);
                const pending = session.send("Page.getFrameTree");
                debug.enable("pw:protocol");
                await pending;
                await session.detach();
                await context.close();
                if (requests || logs.length || debug.enabled("pw:protocol")) process.exitCode = 1;
            } finally {
                await browser.close();
            }
        })().catch(() => { process.exitCode = 2; });
    `;
    const env = {};
    for (const name of ["SystemRoot", "WINDIR", "PATH", "TEMP", "TMP", "LOCALAPPDATA", "USERPROFILE", "HOME"]) {
        if (process.env[name] !== undefined) env[name] = process.env[name];
    }
    const result = spawnSync(process.execPath, ["-e", script, helperPath], {
        env, encoding: "utf8", timeout: 20000, windowsHide: true,
    });
    assert.equal(result.error, undefined);
    assert.equal(result.status, 0);
    assert.equal(result.stdout.length, 0);
    assert.equal(result.stderr.length, 0);
});

test("worker rejects intercepted network attempts and bounds its overall deadline", async () => {
    await assert.rejects(
        captureOfflineStructuralEvidence('<img src="http://127.0.0.1:9/synthetic">'),
        assertCode("NETWORK_ATTEMPT"),
    );
    await assert.rejects(
        captureOfflineStructuralEvidence("<input>", { timeoutMs: 1 }),
        assertCode("WORKER_TIMEOUT"),
    );
    await assert.rejects(captureOfflineStructuralEvidence("x".repeat(262145)), assertCode("INVALID_INPUT"));
});

test("the final expanded output has an independent byte limit", async () => {
    const control = '<input type="submit" role="button" aria-required="true" aria-disabled="false">';
    await assert.rejects(
        captureOfflineStructuralEvidence(control.repeat(512)),
        assertCode("LIMIT_EXCEEDED"),
    );
});

test("oversized nodes, records, text and role or ARIA attributes fail closed", async () => {
    await offlinePage(async (page) => {
        for (const html of [
            `<main>${"<span></span>".repeat(2050)}</main>`,
            "<input>".repeat(513),
            `<p>${"x".repeat(16385)}</p>`,
            `<input role="${"unknown ".repeat(10000)}button">`,
            `<input aria-required="${"x".repeat(1025)}">`,
            `<div aria-hidden="${"x".repeat(1025)}"><input></div>`,
            `<input id="${"x".repeat(1025)}">`,
            `<label for="${"x".repeat(1025)}">Synthetic</label>`,
        ]) {
            await page.setContent(html);
            await assert.rejects(captureIsolatedStructuralEvidence(page), assertCode("LIMIT_EXCEEDED"));
        }
        await page.setContent("<main></main>");
        await page.evaluate(() => {
            const root = document.querySelector("main");
            for (let i = 0; i < 2050; i++) root.appendChild(document.createTextNode("x"));
        });
        await assert.rejects(captureIsolatedStructuralEvidence(page), assertCode("LIMIT_EXCEEDED"));
    });
});

test("structural presence includes offscreen and occluded controls without claiming interactability", async () => {
    await offlinePage(async (page) => {
        await page.setContent(`
            <button id="offscreen" type="reset" style="position:absolute;left:-5000px">Offscreen</button>
            <button id="covered" type="submit" style="position:absolute;left:0;top:0">Covered</button>
            <div id="overlay" style="position:absolute;left:0;top:0;width:500px;height:500px;z-index:10;background:black"></div>
        `);
        const visibility = await page.evaluate(() => {
            const offscreen = document.querySelector("#offscreen").getBoundingClientRect();
            const covered = document.querySelector("#covered").getBoundingClientRect();
            const overlay = document.querySelector("#overlay").getBoundingClientRect();
            return {
                offscreen: offscreen.right < 0,
                fullyCovered: covered.left >= overlay.left && covered.right <= overlay.right &&
                    covered.top >= overlay.top && covered.bottom <= overlay.bottom &&
                    document.elementFromPoint(covered.left + 1, covered.top + 1).id === "overlay",
            };
        });
        assert.deepEqual(visibility, { offscreen: true, fullyCovered: true });
        const evidence = await captureIsolatedStructuralEvidence(page);
        assert.deepEqual(evidence.controls.map((control) => control.type).sort(), ["reset", "submit"]);
        assert.equal(evidence.buttons.length, 2);
    });
});

test("form-property and nonstructural CSSOM changes are not claimed as detectable", async () => {
    await offlinePage(async (page) => {
        await page.setContent('<style></style><input type="text" value="SYNTHETIC_BEFORE">');
        const intercepted = interceptFirstEvaluation(page, async () => {
            await page.evaluate(() => {
                document.querySelector("input").value = "SYNTHETIC_AFTER";
                document.styleSheets[0].insertRule("body { color: red }");
            });
        });
        const evidence = await captureIsolatedStructuralEvidence(intercepted);
        assert.equal(evidence.controls.length, 1);
        assert.equal(evidence.controls[0].type, "text");
        assert.doesNotMatch(JSON.stringify(evidence), /SYNTHETIC_(BEFORE|AFTER)/);
    });
});

test("CSSOM changes that alter captured visibility invalidate the snapshot", async () => {
    await offlinePage(async (page) => {
        await page.setContent('<style></style><input type="text">');
        const intercepted = interceptFirstEvaluation(page, async () => {
            await page.evaluate(() => document.styleSheets[0].insertRule("input { display: none }"));
        });
        await assert.rejects(captureIsolatedStructuralEvidence(intercepted), assertCode("DOCUMENT_CHANGED"));
    });
});

test("never-settling session creation is bounded and late sessions are detached", async () => {
    let resolveSession;
    let detached = false;
    const page = {
        context: () => ({
            newCDPSession: () => new Promise((resolve) => { resolveSession = resolve; }),
        }),
    };
    await assert.rejects(
        capturePageInWorker(page, { operation: 20, cleanup: 20 }),
        assertCode("OPERATION_TIMEOUT"),
    );
    resolveSession({ detach: async () => { detached = true; } });
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(detached, true);
});

test("every never-settling CDP stage times out and detaches the owned session", async () => {
    const stages = [
        ["Page.enable", 1], ["Runtime.enable", 1], ["Page.getFrameTree", 1],
        ["Page.createIsolatedWorld", 1], ["Runtime.evaluate", 1],
        ["Page.getFrameTree", 2], ["Runtime.evaluate", 2],
    ];
    for (const [target, occurrence] of stages) {
        const fake = fakePage([]);
        const send = fake.session.send.bind(fake.session);
        let matches = 0;
        let detached = false;
        fake.session.send = (method, params) => {
            const result = send(method, params);
            if (method === target && ++matches === occurrence) return new Promise(() => {});
            return result;
        };
        fake.session.detach = async () => { detached = true; };
        await assert.rejects(
            capturePageInWorker(fake.page, { operation: 20, cleanup: 20 }),
            assertCode("OPERATION_TIMEOUT"),
            `${target} occurrence ${occurrence}`,
        );
        assert.equal(detached, true, `${target} occurrence ${occurrence}`);
    }
});

test("never-settling cleanup and detach fail within their deadlines", async () => {
    const fakeCleanup = fakePage([[1, 1, 0, 0, 0, 0, 0, 0, 99, -1]]);
    const send = fakeCleanup.session.send.bind(fakeCleanup.session);
    let evaluations = 0;
    let detached = false;
    fakeCleanup.session.send = (method, params) => {
        if (method === "Runtime.evaluate" && ++evaluations === 2) return new Promise(() => {});
        return send(method, params);
    };
    fakeCleanup.session.detach = async () => { detached = true; };
    await assert.rejects(
        capturePageInWorker(fakeCleanup.page, { operation: 20, cleanup: 20 }),
        assertCode("CLEANUP_FAILED"),
    );
    assert.equal(detached, true);
    const fakeDetach = fakePage([]);
    fakeDetach.session.detach = () => new Promise(() => {});
    await assert.rejects(
        capturePageInWorker(fakeDetach.page, { operation: 20, cleanup: 20 }),
        assertCode("SESSION_DETACH_FAILED"),
    );
});
