"use strict";

const { randomUUID } = require("node:crypto");
const { fork } = require("node:child_process");

const TAGS = [
    "other", "input", "select", "textarea", "button", "label", "fieldset",
    "h1", "h2", "h3", "h4", "h5", "h6", "a", "area", "div", "span", "section",
];
const TYPES = [
    "none", "text", "password", "email", "tel", "url", "search", "number", "date",
    "datetime-local", "month", "week", "time", "checkbox", "radio", "range", "color",
    "file", "button", "submit", "reset", "image", "select-one", "select-multiple", "textarea",
];
const ROLES = [
    "none", "button", "link", "heading", "group", "radiogroup", "checkbox", "radio",
    "combobox", "listbox", "textbox", "searchbox", "spinbutton", "slider", "status",
];
const MAX_NODES = 2048;
const MAX_RECORDS = 512;
const MAX_ATTRIBUTE_LENGTH = 1024;
const MAX_TEXT_LENGTH = 16384;
const MAX_HTML_BYTES = 262144;
const MAX_OUTPUT_BYTES = 131072;
const OPERATION_TIMEOUT_MS = 5000;
const CLEANUP_TIMEOUT_MS = 1000;
const WORKER_TIMEOUT_MS = 30000;

class IsolatedEvidenceError extends Error {
    constructor(code) {
        super(`Isolated structural evidence capture failed: ${code}`);
        this.name = "IsolatedEvidenceError";
        this.code = code;
    }
}

function assertProtocolLoggingDisabled() {
    try {
        const version = require("playwright-core/package.json").version;
        const { debug } = require("playwright-core/lib/utilsBundle");
        if (process.env.DEBUG || version !== "1.65.1" ||
            typeof debug?.enabled !== "function" || debug.enabled("pw:protocol") !== false) {
            throw new IsolatedEvidenceError("UNSAFE_DEBUG_CONFIGURATION");
        }
    } catch (error) {
        if (error instanceof IsolatedEvidenceError) throw error;
        throw new IsolatedEvidenceError("UNSAFE_DEBUG_CONFIGURATION");
    }
}

function installWorkerLoggingPolicy() {
    try {
        assertProtocolLoggingDisabled();
        const { debug } = require("playwright-core/lib/utilsBundle");
        const originalEnabled = debug.enabled;
        const descriptor = Object.getOwnPropertyDescriptor(debug, "enabled");
        if (!descriptor || !descriptor.configurable) throw new Error();
        Object.defineProperty(debug, "enabled", {
            value: (namespace) => namespace === "pw:protocol" ? false : originalEnabled(namespace),
            writable: false,
            configurable: false,
        });
        if (debug.enabled("pw:protocol") !== false) throw new Error();
    } catch {
        throw new IsolatedEvidenceError("UNSAFE_DEBUG_CONFIGURATION");
    }
}

function withDeadline(operation, timeout, code) {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new IsolatedEvidenceError(code)), timeout);
        Promise.resolve().then(operation).then(
            (value) => { clearTimeout(timer); resolve(value); },
            (error) => { clearTimeout(timer); reject(error); },
        );
    });
}

async function createOwned(operation, dispose, timeout) {
    let timedOut = false;
    const pending = Promise.resolve().then(operation);
    pending.then((value) => {
        if (timedOut) {
            // A timed-out creation is never used; dispose it if it later completes.
            void withDeadline(() => dispose(value), CLEANUP_TIMEOUT_MS, "CLEANUP_FAILED").catch(() => {});
        }
    }, () => {});
    try {
        return await withDeadline(() => pending, timeout, "OPERATION_TIMEOUT");
    } catch (error) {
        if (error instanceof IsolatedEvidenceError && error.code === "OPERATION_TIMEOUT") timedOut = true;
        throw error;
    }
}

function isolatedCapture(config) {
    const fail = (code) => { throw code; };
    let observer;
    try {
        if (document.readyState !== "complete" || !document.documentElement) fail(1);
        const state = { observer: null, root: document.documentElement, changed: false };
        observer = new MutationObserver(() => { state.changed = true; });
        state.observer = observer;
        observer.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
        const all = [];
        const walker = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_ALL);
        let current = walker.currentNode;
        let nodeCount = 0;
        while (current) {
            if (++nodeCount > config.maxNodes) fail(2);
            if (current.nodeType === Node.ELEMENT_NODE) all.push(current);
            if (current.nodeType === Node.TEXT_NODE && current.length > config.maxTextLength) fail(2);
            current = walker.nextNode();
        }
        if (all.some((element) => element.shadowRoot || element.localName === "iframe" ||
            element.localName === "frame" || element.localName === "object" || element.localName === "embed")) fail(1);
        if (typeof document.getAnimations !== "function" || document.getAnimations().length !== 0) fail(1);

        const tags = config.tags;
        const types = config.types;
        const roles = config.roles;
        const boundedAttribute = (element, name) => {
            const value = element.getAttribute(name);
            if (value !== null && value.length > config.maxAttributeLength) fail(2);
            return value;
        };
        const roleOf = (element) => {
            const value = boundedAttribute(element, "role");
            if (!value) return 0;
            for (const token of value.trim().toLowerCase().split(/\s+/)) {
                const index = roles.indexOf(token);
                if (index > 0) return index;
            }
            return 0;
        };
        const typeOf = (element) => {
            let value = "none";
            if (element instanceof HTMLInputElement || element instanceof HTMLSelectElement ||
                element instanceof HTMLButtonElement) {
                boundedAttribute(element, "type");
                value = element.type;
            }
            else if (element instanceof HTMLTextAreaElement) value = "textarea";
            const index = types.indexOf(value);
            if (index < 0) fail(1);
            return index;
        };
        const styleState = (element, isTarget) => {
            const style = getComputedStyle(element);
            if (element.hasAttribute("hidden") ||
                boundedAttribute(element, "aria-hidden")?.trim().toLowerCase() === "true" ||
                (element instanceof HTMLInputElement && element.type === "hidden") ||
                style.display === "none" || style.visibility === "hidden" ||
                style.visibility === "collapse" || Number(style.opacity) === 0 ||
                style.contentVisibility === "hidden") return false;
            if (!element.isConnected || !style.display || style.visibility !== "visible" ||
                Number(style.opacity) !== 1 || style.clipPath !== "none" || style.clip !== "auto" ||
                style.maskImage !== "none" || style.filter !== "none" ||
                (style.backdropFilter && style.backdropFilter !== "none") ||
                (style.perspective && style.perspective !== "none") ||
                (style.rotate && style.rotate !== "none") ||
                (style.translate && style.translate !== "none") ||
                (style.zoom && style.zoom !== "1" && style.zoom !== "normal") ||
                (style.contentVisibility === "auto" && style.display !== "contents")) fail(1);
            if (style.scale && style.scale !== "none") {
                if (style.scale.length > config.maxAttributeLength) fail(2);
                const scale = style.scale.split(/\s+/).map(Number);
                if (scale.some((value) => value === 0)) return false;
                fail(1);
            }
            if (style.transform && style.transform !== "none") {
                if (style.transform.length > config.maxAttributeLength) fail(2);
                if (typeof DOMMatrixReadOnly !== "function") fail(1);
                const matrix = new DOMMatrixReadOnly(style.transform);
                if (!matrix.is2D) fail(1);
                if (matrix.a * matrix.d - matrix.b * matrix.c === 0) return false;
                fail(1);
            }
            if (!isTarget && style.display !== "contents" && style.display !== "inline" &&
                (style.overflowX !== "visible" || style.overflowY !== "visible" ||
                    /(?:^|\s)(?:paint|strict|content)(?:\s|$)/.test(style.contain))) fail(1);
            return true;
        };
        const ancestryVisible = (element) => {
            let current = element;
            let depth = 0;
            while (current) {
                if (++depth > 128) fail(2);
                if (!styleState(current, current === element)) return false;
                const parent = current.parentElement;
                if (parent instanceof HTMLDetailsElement && !parent.open) {
                    const summary = [...parent.children].find((child) => child.localName === "summary");
                    if (current !== summary) return false;
                }
                current = parent;
            }
            return true;
        };
        const hasBox = (rect) =>
            [rect.left, rect.top, rect.right, rect.bottom].every(Number.isFinite) &&
            rect.right > rect.left && rect.bottom > rect.top;
        const hasVisibleRect = (rects) => {
            if (rects.length > config.maxNodes) fail(2);
            return Array.prototype.some.call(rects, hasBox);
        };
        const visible = (element) => {
            if (!(element instanceof HTMLElement)) fail(1);
            if (!ancestryVisible(element)) return false;
            if (getComputedStyle(element).display !== "contents") {
                return hasVisibleRect(element.getClientRects());
            }
            for (const child of element.childNodes) {
                if (child.nodeType === Node.ELEMENT_NODE) {
                    if (visible(child)) return true;
                    continue;
                }
                if (child.nodeType !== Node.TEXT_NODE) continue;
                const range = document.createRange();
                range.selectNodeContents(child);
                if (hasVisibleRect(range.getClientRects())) return true;
            }
            return false;
        };
        const selector = "input, select, textarea, button, label, fieldset, h1, h2, h3, h4, h5, h6, a, area, [role]";
        const collect = () => {
            const candidates = [];
            for (const element of all) {
                boundedAttribute(element, "id");
                if (element instanceof HTMLLabelElement) boundedAttribute(element, "for");
                if (element.matches(selector) && visible(element)) {
                    if (candidates.length >= config.maxRecords) fail(2);
                    candidates.push(element);
                }
            }
            const controls = new Set(candidates.filter((element) =>
                element instanceof HTMLInputElement || element instanceof HTMLSelectElement ||
                element instanceof HTMLTextAreaElement || element instanceof HTMLButtonElement));
            const elements = candidates.filter((element) =>
                !(element instanceof HTMLLabelElement) || !element.control || controls.has(element.control));
            const indexes = new Map(elements.map((element, index) => [element, index]));
            return elements.map((element) => {
                const tagIndex = tags.indexOf(element.localName);
                const tag = tagIndex < 0 ? 0 : tagIndex;
                const type = typeOf(element);
                const role = roleOf(element);
                let group = -1;
                for (let parent = element.parentElement; parent; parent = parent.parentElement) {
                    if (indexes.has(parent) && (parent instanceof HTMLFieldSetElement ||
                        ["group", "radiogroup"].includes(roles[roleOf(parent)]))) {
                        group = indexes.get(parent);
                        break;
                    }
                }
                const control = element instanceof HTMLLabelElement && element.control
                    ? indexes.get(element.control) : -1;
                const attributes = ["aria-required", "aria-disabled", "aria-hidden"].map((name) => {
                    const value = boundedAttribute(element, name);
                    return value === "true" ? 2 : value === "false" ? 1 : 0;
                });
                let level = 0;
                if (/^h[1-6]$/.test(element.localName)) level = Number(element.localName[1]);
                else if (roles[role] === "heading") {
                    const ariaLevel = boundedAttribute(element, "aria-level");
                    if (/^[1-6]$/.test(ariaLevel)) level = Number(ariaLevel);
                }
                return [
                    tag, type, role, attributes[0], attributes[1], attributes[2], level,
                    (element instanceof HTMLAnchorElement || element instanceof HTMLAreaElement) &&
                        element.hasAttribute("href") ? 1 : 0,
                    group, control,
                ];
            });
        };
        const records = collect();
        state.collect = collect;
        state.snapshot = JSON.stringify(records);
        if (state.changed || observer.takeRecords().length || document.documentElement !== state.root) fail(3);
        globalThis[config.stateKey] = state;
        return { status: 0, records };
    } catch (error) {
        if (observer) observer.disconnect();
        return { status: [1, 2, 3].includes(error) ? error : 4 };
    }
}

function finishIsolatedCapture(stateKey) {
    const state = globalThis[stateKey];
    if (!state) return 1;
    let changed = true;
    try {
        changed = state.changed || state.observer.takeRecords().length !== 0 ||
            document.documentElement !== state.root || document.getAnimations().length !== 0;
        if (!changed) changed = JSON.stringify(state.collect()) !== state.snapshot;
        if (state.changed || state.observer.takeRecords().length !== 0) changed = true;
    } catch {
        changed = true;
    } finally {
        state.observer.disconnect();
        delete globalThis[stateKey];
    }
    return changed ? 1 : 0;
}

function validateRecords(value) {
    const invalid = () => { throw new IsolatedEvidenceError("INVALID_EVIDENCE"); };
    if (!value || typeof value !== "object" || Array.isArray(value) ||
        Object.keys(value).sort().join(",") !== "records,status" || value.status !== 0 ||
        !Array.isArray(value.records) || value.records.length > MAX_RECORDS) invalid();
    const records = value.records;
    for (const record of records) {
        if (!Array.isArray(record) || record.length !== 10 ||
            Object.keys(record).length !== 10 || !Array.from(record).every(Number.isSafeInteger)) invalid();
        const [tag, type, role, required, disabled, hidden, level, href, group, control] = record;
        if (tag < 0 || tag >= TAGS.length || type < 0 || type >= TYPES.length ||
            role < 0 || role >= ROLES.length || [required, disabled, hidden].some((item) => item < 0 || item > 2) ||
            level < 0 || level > 6 || (href !== 0 && href !== 1) ||
            group < -1 || group >= records.length || control < -1 || control >= records.length) invalid();
        const name = TAGS[tag];
        if (hidden === 2) invalid();
        if (href && !["a", "area"].includes(name)) invalid();
        if (level && !/^h[1-6]$/.test(name) && ROLES[role] !== "heading") invalid();
        if (/^h[1-6]$/.test(name) && level !== Number(name[1])) invalid();
        if (control !== -1 && name !== "label") invalid();
        if (name === "input" && (type === 0 || type >= TYPES.indexOf("select-one"))) invalid();
        if (name === "select" && !["select-one", "select-multiple"].includes(TYPES[type])) invalid();
        if (name === "textarea" && TYPES[type] !== "textarea") invalid();
        if (name === "button" && !["button", "submit", "reset"].includes(TYPES[type])) invalid();
        if (!["input", "select", "textarea", "button"].includes(name) && type !== 0) invalid();
    }
    for (let index = 0; index < records.length; index++) {
        const [, , , , , , , , group, control] = records[index];
        if (group !== -1) {
            const groupRecord = records[group];
            if (group >= index || !(TAGS[groupRecord[0]] === "fieldset" ||
                ["group", "radiogroup"].includes(ROLES[groupRecord[2]]))) invalid();
        }
        if (control !== -1 && !["input", "select", "textarea", "button"].includes(TAGS[records[control][0]])) {
            invalid();
        }
        const seen = new Set([index]);
        let parent = group;
        while (parent !== -1) {
            if (seen.has(parent)) invalid();
            seen.add(parent);
            parent = records[parent][8];
        }
    }
    return records;
}

function buildEvidence(records) {
    const refs = records.map((_, index) => `node-${index + 1}`);
    const labelsByControl = new Map();
    records.forEach((record, index) => {
        if (record[9] !== -1) {
            const labels = labelsByControl.get(record[9]) || [];
            labels.push(refs[index]);
            labelsByControl.set(record[9], labels);
        }
    });
    const result = {
        headings: [], labels: [], controls: [], buttons: [], links: [], groups: [], explicitRoles: [],
    };
    records.forEach((record, index) => {
        const [tagIndex, typeIndex, roleIndex, required, disabled, hidden, level, href, group, control] = record;
        const tag = TAGS[tagIndex];
        const type = typeIndex ? TYPES[typeIndex] : null;
        const role = roleIndex ? ROLES[roleIndex] : null;
        const aria = {};
        for (const [name, value] of [
            ["aria-required", required], ["aria-disabled", disabled], ["aria-hidden", hidden],
        ]) {
            if (value) aria[name] = value === 2;
        }
        const item = { ref: refs[index], tag, type, role, aria, groupRef: group === -1 ? null : refs[group] };
        if (/^h[1-6]$/.test(tag) || role === "heading") result.headings.push({ ...item, level: level || null });
        if (tag === "label") result.labels.push({ ref: item.ref, controlRef: control === -1 ? null : refs[control] });
        if (["input", "select", "textarea", "button"].includes(tag)) {
            result.controls.push({ ...item, labelRefs: labelsByControl.get(index) || [] });
        }
        if (tag === "button" || (tag === "input" && ["button", "submit", "reset", "image"].includes(type)) ||
            role === "button") result.buttons.push(item);
        if ((["a", "area"].includes(tag) && href) || role === "link") result.links.push(item);
        if (tag === "fieldset" || ["group", "radiogroup"].includes(role)) result.groups.push(item);
        if (role) result.explicitRoles.push(item);
    });
    return result;
}

async function capturePageInWorker(page, timeouts = {}) {
    assertProtocolLoggingDisabled();
    const operationTimeout = timeouts.operation || OPERATION_TIMEOUT_MS;
    const cleanupTimeout = timeouts.cleanup || CLEANUP_TIMEOUT_MS;
    let session;
    let contextId;
    let stateKey;
    let changed = false;
    const listeners = [];
    try {
        session = await createOwned(
            () => page.context().newCDPSession(page),
            (lateSession) => lateSession.detach(),
            operationTimeout,
        );
        const send = (method, params) => {
            assertProtocolLoggingDisabled();
            return withDeadline(() => session.send(method, params), operationTimeout, "OPERATION_TIMEOUT");
        };
        const listen = (event, handler) => {
            session.on(event, handler);
            listeners.push([event, handler]);
        };
        for (const event of [
            "Page.frameNavigated", "Page.frameDetached", "Page.navigatedWithinDocument",
            "Runtime.executionContextsCleared",
        ]) listen(event, () => { changed = true; });
        listen("Runtime.executionContextDestroyed", (event) => {
            if (event.executionContextId === contextId) changed = true;
        });
        await send("Page.enable");
        await send("Runtime.enable");
        const initial = await send("Page.getFrameTree");
        const frame = initial.frameTree;
        if (!frame || !frame.frame || frame.childFrames?.length ||
            typeof frame.frame.id !== "string" || typeof frame.frame.loaderId !== "string") {
            throw new IsolatedEvidenceError("UNSUPPORTED_FRAME");
        }
        stateKey = `structuralEvidence_${randomUUID().replace(/-/g, "")}`;
        const world = await send("Page.createIsolatedWorld", {
            frameId: frame.frame.id, worldName: stateKey,
        });
        contextId = world.executionContextId;
        if (!Number.isSafeInteger(contextId) || contextId <= 0 || changed) {
            throw new IsolatedEvidenceError("DOCUMENT_CHANGED");
        }
        const config = {
            tags: TAGS, types: TYPES, roles: ROLES, maxNodes: MAX_NODES, maxRecords: MAX_RECORDS,
            maxAttributeLength: MAX_ATTRIBUTE_LENGTH, maxTextLength: MAX_TEXT_LENGTH, stateKey,
        };
        const capture = await send("Runtime.evaluate", {
            contextId, returnByValue: true, timeout: 5000,
            expression: `(${isolatedCapture.toString()})(${JSON.stringify(config)})`,
        });
        if (capture.exceptionDetails || !capture.result || capture.result.type !== "object") {
            throw new IsolatedEvidenceError("PROTOCOL_FAILURE");
        }
        const value = capture.result.value;
        if (value && value.status === 1) throw new IsolatedEvidenceError("UNSUPPORTED_DOCUMENT");
        if (value && value.status === 2) throw new IsolatedEvidenceError("LIMIT_EXCEEDED");
        if (value && value.status === 3) throw new IsolatedEvidenceError("DOCUMENT_CHANGED");
        const records = validateRecords(value);
        const finalFrame = await send("Page.getFrameTree");
        if (changed || !finalFrame.frameTree || finalFrame.frameTree.childFrames?.length ||
            finalFrame.frameTree.frame?.id !== frame.frame.id ||
            finalFrame.frameTree.frame?.loaderId !== frame.frame.loaderId) {
            throw new IsolatedEvidenceError("DOCUMENT_CHANGED");
        }
        const finished = await send("Runtime.evaluate", {
            contextId, returnByValue: true, timeout: 5000,
            expression: `(${finishIsolatedCapture.toString()})(${JSON.stringify(stateKey)})`,
        });
        if (changed || finished.exceptionDetails || finished.result?.type !== "number" ||
            finished.result.value !== 0) throw new IsolatedEvidenceError("DOCUMENT_CHANGED");
        stateKey = null;
        const result = { status: 0, records };
        if (Buffer.byteLength(JSON.stringify(result), "utf8") > MAX_OUTPUT_BYTES) {
            throw new IsolatedEvidenceError("LIMIT_EXCEEDED");
        }
        return result;
    } catch (error) {
        if (error instanceof IsolatedEvidenceError) throw error;
        throw new IsolatedEvidenceError("PROTOCOL_FAILURE");
    } finally {
        if (session) {
            let cleanupFailed = false;
            if (stateKey && contextId) {
                try {
                    assertProtocolLoggingDisabled();
                    const cleanup = await withDeadline(() => session.send("Runtime.evaluate", {
                        contextId, returnByValue: true, timeout: 5000,
                        expression: `(${finishIsolatedCapture.toString()})(${JSON.stringify(stateKey)})`,
                    }), cleanupTimeout, "CLEANUP_FAILED");
                    if (!changed && (cleanup.exceptionDetails || cleanup.result?.type !== "number")) {
                        cleanupFailed = true;
                    }
                } catch {
                    if (!changed) cleanupFailed = true;
                }
            }
            if (typeof session.off === "function") {
                try {
                    for (const [event, handler] of listeners) session.off(event, handler);
                } catch {
                    cleanupFailed = true;
                }
            }
            try {
                await withDeadline(() => session.detach(), cleanupTimeout, "SESSION_DETACH_FAILED");
            } catch {
                throw new IsolatedEvidenceError("SESSION_DETACH_FAILED");
            }
            if (cleanupFailed) throw new IsolatedEvidenceError("CLEANUP_FAILED");
        }
    }
}

const ERROR_CODES = new Set([
    "UNSAFE_DEBUG_CONFIGURATION", "OPERATION_TIMEOUT", "WORKER_TIMEOUT", "WORKER_FAILURE",
    "WORKER_REQUIRED", "INVALID_INPUT", "NETWORK_ATTEMPT", "PROTOCOL_FAILURE", "UNSUPPORTED_FRAME",
    "UNSUPPORTED_DOCUMENT", "LIMIT_EXCEEDED", "DOCUMENT_CHANGED", "INVALID_EVIDENCE",
    "SESSION_DETACH_FAILED", "CLEANUP_FAILED",
]);

async function captureIsolatedStructuralEvidence() {
    throw new IsolatedEvidenceError("WORKER_REQUIRED");
}

function workerEnvironment() {
    const env = { JIRA_DRY_RUN: "true", ZEPHYR_DRY_RUN: "true" };
    for (const name of ["SystemRoot", "WINDIR", "PATH", "TEMP", "TMP", "LOCALAPPDATA", "USERPROFILE", "HOME"]) {
        if (process.env[name] !== undefined) env[name] = process.env[name];
    }
    return env;
}

/**
 * Offline synthetic HTML only. This records structural presence, not viewport visibility
 * or interactability. Form-property and CSSOM changes that do not alter the two structural
 * snapshots are not detected. It is not approved for live application use.
 */
async function captureOfflineStructuralEvidence(html, options = {}) {
    if (typeof html !== "string" || Buffer.byteLength(html, "utf8") > MAX_HTML_BYTES ||
        !options || typeof options !== "object" || Array.isArray(options) ||
        Object.keys(options).some((key) => key !== "timeoutMs") ||
        (options.timeoutMs !== undefined && (!Number.isSafeInteger(options.timeoutMs) ||
            options.timeoutMs < 1 || options.timeoutMs > WORKER_TIMEOUT_MS))) {
        throw new IsolatedEvidenceError("INVALID_INPUT");
    }
    const timeout = options.timeoutMs || WORKER_TIMEOUT_MS;
    const message = await new Promise((resolve, reject) => {
        let worker;
        let result;
        let settled = false;
        const finish = (error, value) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            if (error && worker) {
                worker.kill();
                worker.unref();
            }
            if (error) reject(error);
            else resolve(value);
        };
        const timer = setTimeout(() => {
            finish(new IsolatedEvidenceError("WORKER_TIMEOUT"));
        }, timeout);
        try {
            worker = fork(__filename, ["--offline-evidence-worker"], {
                env: workerEnvironment(), execArgv: [], windowsHide: true,
                stdio: ["ignore", "ignore", "ignore", "ipc"],
            });
            worker.on("error", () => finish(new IsolatedEvidenceError("WORKER_FAILURE")));
            worker.on("message", (value) => {
                if (result !== undefined) {
                    worker.kill();
                    finish(new IsolatedEvidenceError("WORKER_FAILURE"));
                } else {
                    result = value;
                }
            });
            worker.on("exit", (code) => {
                if (code !== 0 || result === undefined) finish(new IsolatedEvidenceError("WORKER_FAILURE"));
                else finish(null, result);
            });
            worker.send({ html }, (error) => {
                if (error) finish(new IsolatedEvidenceError("WORKER_FAILURE"));
            });
        } catch {
            if (worker) worker.kill();
            finish(new IsolatedEvidenceError("WORKER_FAILURE"));
        }
    });
    if (!message || typeof message !== "object" || Array.isArray(message)) {
        throw new IsolatedEvidenceError("INVALID_EVIDENCE");
    }
    if (Object.keys(message).join(",") === "error" && ERROR_CODES.has(message.error)) {
        throw new IsolatedEvidenceError(message.error);
    }
    const records = validateRecords(message);
    if (Buffer.byteLength(JSON.stringify(message), "utf8") > MAX_OUTPUT_BYTES) {
        throw new IsolatedEvidenceError("LIMIT_EXCEEDED");
    }
    const evidence = buildEvidence(records);
    if (Buffer.byteLength(JSON.stringify(evidence), "utf8") > MAX_OUTPUT_BYTES) {
        throw new IsolatedEvidenceError("LIMIT_EXCEEDED");
    }
    return evidence;
}

async function runOfflineWorker(request) {
    let browser;
    let context;
    let networkAttempted = false;
    let result;
    try {
        if (!request || Object.keys(request).join(",") !== "html" || typeof request.html !== "string" ||
            Buffer.byteLength(request.html, "utf8") > MAX_HTML_BYTES) {
            throw new IsolatedEvidenceError("INVALID_INPUT");
        }
        installWorkerLoggingPolicy();
        const { chromium } = require("@playwright/test");
        browser = await createOwned(
            () => chromium.launch({
                headless: true,
                args: ["--disable-background-networking", "--host-resolver-rules=MAP * ~NOTFOUND"],
            }),
            (lateBrowser) => lateBrowser.close(),
            OPERATION_TIMEOUT_MS,
        );
        context = await createOwned(
            () => browser.newContext({ offline: true, javaScriptEnabled: false, serviceWorkers: "block" }),
            (lateContext) => lateContext.close(),
            OPERATION_TIMEOUT_MS,
        );
        context.on("request", () => { networkAttempted = true; });
        await withDeadline(
            () => context.route("**/*", (route) => route.abort()),
            OPERATION_TIMEOUT_MS, "OPERATION_TIMEOUT",
        );
        const page = await withDeadline(() => context.newPage(), OPERATION_TIMEOUT_MS, "OPERATION_TIMEOUT");
        page.on("websocket", () => { networkAttempted = true; });
        await withDeadline(() => page.setContent(request.html), OPERATION_TIMEOUT_MS, "OPERATION_TIMEOUT");
        if (networkAttempted) throw new IsolatedEvidenceError("NETWORK_ATTEMPT");
        result = await capturePageInWorker(page);
        if (networkAttempted) throw new IsolatedEvidenceError("NETWORK_ATTEMPT");
    } catch (error) {
        result = { error: error instanceof IsolatedEvidenceError && ERROR_CODES.has(error.code)
            ? error.code : "WORKER_FAILURE" };
    } finally {
        if (context) {
            try {
                await withDeadline(() => context.close(), CLEANUP_TIMEOUT_MS, "CLEANUP_FAILED");
            } catch {
                result = { error: "CLEANUP_FAILED" };
            }
        }
        if (browser) {
            try {
                await withDeadline(() => browser.close(), CLEANUP_TIMEOUT_MS, "CLEANUP_FAILED");
            } catch {
                result = { error: "CLEANUP_FAILED" };
            }
        }
        if (networkAttempted) result = { error: "NETWORK_ATTEMPT" };
    }
    return result;
}

if (require.main === module && process.argv[2] === "--offline-evidence-worker") {
    process.once("message", async (request) => {
        const result = await runOfflineWorker(request);
        if (process.connected) {
            process.send(result, () => process.disconnect());
        }
    });
}

module.exports = {
    captureIsolatedStructuralEvidence,
    captureOfflineStructuralEvidence,
    IsolatedEvidenceError,
};
