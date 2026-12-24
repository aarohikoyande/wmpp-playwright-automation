"use strict";

const roles = [
    "alert", "alertdialog", "application", "article", "banner", "blockquote", "button",
    "caption", "cell", "checkbox", "code", "columnheader", "combobox", "complementary",
    "contentinfo", "definition", "deletion", "dialog", "directory", "document", "emphasis",
    "feed", "figure", "form", "generic", "grid", "gridcell", "group", "heading", "img",
    "insertion", "link", "list", "listbox", "listitem", "log", "main", "marquee", "math",
    "meter", "menu", "menubar", "menuitem", "menuitemcheckbox", "menuitemradio", "navigation",
    "none", "note", "option", "paragraph", "presentation", "progressbar", "radio",
    "radiogroup", "region", "row", "rowgroup", "rowheader", "scrollbar", "search",
    "searchbox", "separator", "slider", "spinbutton", "status", "strong", "subscript",
    "superscript", "switch", "tab", "table", "tablist", "tabpanel", "term", "textbox",
    "time", "timer", "toolbar", "tooltip", "tree", "treegrid", "treeitem",
];

function validateAllowlist(values, name) {
    if (!Array.isArray(values) || values.some((value) => typeof value !== "string")) {
        throw new TypeError(`${name} must be an array of strings.`);
    }
}

/**
 * Capture structure only. Legacy allowlists are accepted but never used to
 * disclose page-provided strings; node references are local to each capture.
 */
async function captureStructuralEvidence(page, { approvedStrings = [], approvedUrls = [] } = {}) {
    validateAllowlist(approvedStrings, "approvedStrings");
    validateAllowlist(approvedUrls, "approvedUrls");

    return page.evaluate((standardRoles) => {
        const roleSet = new Set(standardRoles);
        const tags = new Set([
            "a", "area", "article", "aside", "button", "dd", "details", "dialog", "div",
            "dl", "dt", "fieldset", "footer", "form", "h1", "h2", "h3", "h4", "h5", "h6",
            "header", "img", "input", "label", "li", "main", "nav", "ol", "output",
            "progress", "section", "select", "span", "summary", "table", "tbody", "td",
            "textarea", "th", "tr", "ul",
        ]);
        const inputTypes = new Set([
            "button", "checkbox", "color", "date", "datetime-local", "email", "file",
            "image", "month", "number", "password", "radio", "range", "reset", "search",
            "submit", "tel", "text", "time", "url", "week",
        ]);
        const refs = new WeakMap();
        let nextRef = 0;
        const ref = (element) => {
            if (!refs.has(element)) refs.set(element, `node-${++nextRef}`);
            return refs.get(element);
        };
        const tag = (element) => {
            const name = element.tagName.toLowerCase();
            return tags.has(name) ? name : "[redacted]";
        };
        const ancestryVisibility = new WeakMap();
        const hasVisibleAncestry = (element) => {
            const visited = [];
            let current = element;
            let visible = true;
            while (current) {
                if (ancestryVisibility.has(current)) {
                    visible = ancestryVisibility.get(current);
                    break;
                }
                visited.push(current);
                const style = window.getComputedStyle(current);
                const opacity = Number(style.opacity);
                // Complex CSS clips and masks are excluded rather than approximated.
                if (!current.isConnected || current.hasAttribute("hidden") ||
                    current.getAttribute("aria-hidden")?.trim().toLowerCase() === "true" ||
                    (current instanceof HTMLInputElement &&
                        (current.type === "hidden" || current.matches("input[type='hidden' i]"))) ||
                    !style.display || style.display === "none" || style.visibility !== "visible" ||
                    !Number.isFinite(opacity) || opacity === 0 || style.contentVisibility === "hidden" ||
                    style.clipPath !== "none" || style.clip !== "auto" || style.maskImage !== "none" ||
                    (style.contentVisibility === "auto" && style.display !== "contents" &&
                        (typeof current.checkVisibility !== "function" ||
                            !current.checkVisibility({ contentVisibilityAuto: true })))) {
                    visible = false;
                    break;
                }
                const parent = current.parentElement;
                if (parent instanceof HTMLDetailsElement && !parent.open) {
                    const summary = [...parent.children].find((child) => child.tagName.toLowerCase() === "summary");
                    if (current !== summary) {
                        visible = false;
                        break;
                    }
                }
                current = parent;
            }
            for (const visitedElement of visited) ancestryVisibility.set(visitedElement, visible);
            return visible;
        };
        const hasAxisAlignedTransforms = (element) => {
            for (let current = element; current; current = current.parentElement) {
                const style = window.getComputedStyle(current);
                if ((style.rotate && style.rotate !== "none") ||
                    (style.perspective && style.perspective !== "none")) return false;
                if (style.scale && style.scale !== "none") {
                    const scales = style.scale.split(/\s+/).map(Number);
                    if (scales.length > 2 || scales.some((value) => !Number.isFinite(value) || value <= 0)) {
                        return false;
                    }
                }
                if (style.transform && style.transform !== "none") {
                    if (typeof DOMMatrixReadOnly !== "function") return false;
                    const matrix = new DOMMatrixReadOnly(style.transform);
                    if (!matrix.is2D || matrix.a <= 0 || matrix.d <= 0 || matrix.b !== 0 || matrix.c !== 0) {
                        return false;
                    }
                }
            }
            return true;
        };
        const isUnclipped = (rect, element) => {
            let { left, top, right, bottom } = rect;
            if (![left, top, right, bottom].every(Number.isFinite) || right <= left || bottom <= top) {
                return false;
            }
            let axisAligned;
            for (let parent = element.parentElement; parent; parent = parent.parentElement) {
                const style = window.getComputedStyle(parent);
                if (style.display === "contents" || style.display === "inline") continue;
                const paintClip = /(?:^|\s)(?:paint|strict|content)(?:\s|$)/.test(style.contain) ||
                    style.contentVisibility === "auto";
                const clipX = paintClip || ["hidden", "clip", "scroll", "auto"].includes(style.overflowX);
                const clipY = paintClip || ["hidden", "clip", "scroll", "auto"].includes(style.overflowY);
                if (!clipX && !clipY) continue;
                if (axisAligned === undefined) axisAligned = hasAxisAlignedTransforms(element);
                const radii = [
                    style.borderTopLeftRadius, style.borderTopRightRadius,
                    style.borderBottomLeftRadius, style.borderBottomRightRadius,
                ];
                if (!axisAligned || radii.some((radius) =>
                    radius.split(/\s+/).some((value) => Number.parseFloat(value) !== 0))) return false;
                const bounds = parent.getBoundingClientRect();
                if (!parent.offsetWidth || !parent.offsetHeight) return false;
                const scaleX = bounds.width / parent.offsetWidth;
                const scaleY = bounds.height / parent.offsetHeight;
                if (clipX) {
                    const clipLeft = bounds.left + parent.clientLeft * scaleX;
                    left = Math.max(left, clipLeft);
                    right = Math.min(right, clipLeft + parent.clientWidth * scaleX);
                }
                if (clipY) {
                    const clipTop = bounds.top + parent.clientTop * scaleY;
                    top = Math.max(top, clipTop);
                    bottom = Math.min(bottom, clipTop + parent.clientHeight * scaleY);
                }
                if (right <= left || bottom <= top) return false;
            }
            return true;
        };
        const visibility = new WeakMap();
        const isVisible = (element) => {
            if (visibility.has(element)) return visibility.get(element);
            let visible = false;
            if (hasVisibleAncestry(element)) {
                if (window.getComputedStyle(element).display === "contents") {
                    visible = [...element.childNodes].some((child) => {
                        if (child.nodeType === Node.ELEMENT_NODE) return isVisible(child);
                        if (child.nodeType !== Node.TEXT_NODE) return false;
                        const range = document.createRange();
                        range.selectNodeContents(child);
                        return [...range.getClientRects()].some((rect) => isUnclipped(rect, element));
                    });
                } else {
                    visible = [...element.getClientRects()].some((rect) => isUnclipped(rect, element));
                }
            }
            visibility.set(element, visible);
            return visible;
        };
        const type = (element) => {
            if (element instanceof HTMLInputElement) return inputTypes.has(element.type) ? element.type : null;
            if (element instanceof HTMLSelectElement) {
                return ["select-one", "select-multiple"].includes(element.type) ? element.type : null;
            }
            if (element instanceof HTMLTextAreaElement) return "textarea";
            if (element instanceof HTMLButtonElement) {
                return ["button", "reset", "submit"].includes(element.type) ? element.type : null;
            }
            return null;
        };
        const declaredRole = (element) => {
            const value = element.getAttribute("role");
            if (!value) return null;
            return value.trim().toLowerCase().split(/\s+/).find((role) => roleSet.has(role)) || null;
        };
        const inferredRole = (element) => {
            const name = element.tagName.toLowerCase();
            if (/^h[1-6]$/.test(name)) return "heading";
            if ((name === "a" || name === "area") && element.hasAttribute("href")) return "link";
            if (name === "fieldset") return "group";
            if (element instanceof HTMLButtonElement) return "button";
            if (element instanceof HTMLTextAreaElement) return "textbox";
            if (element instanceof HTMLSelectElement) {
                return element.multiple || element.size > 1 ? "listbox" : "combobox";
            }
            if (element instanceof HTMLInputElement) {
                const inputType = type(element);
                if (["button", "submit", "reset", "image"].includes(inputType)) return "button";
                if (inputType === "checkbox" || inputType === "radio") return inputType;
                if (inputType === "number") return "spinbutton";
                if (inputType === "range") return "slider";
                if (element.hasAttribute("list")) return null;
                if (inputType === "search") return "searchbox";
                if (["email", "tel", "text", "url"].includes(inputType)) return "textbox";
            }
            return null;
        };
        const aria = (element) => {
            const result = {};
            for (const name of ["aria-required", "aria-disabled", "aria-hidden", "aria-multiline", "aria-readonly"]) {
                const value = element.getAttribute(name);
                if (value === "true" || value === "false") result[name] = value === "true";
            }
            return result;
        };

        const controls = [...document.querySelectorAll("input, select, textarea, button")]
            .filter(isVisible);
        const controlSet = new Set(controls);
        const labels = [...document.querySelectorAll("label")]
            .filter((element) => isVisible(element) && (!element.control || isVisible(element.control)));
        const labelSet = new Set(labels);
        const roleElements = [...document.querySelectorAll("[role]")]
            .filter((element) => isVisible(element) && declaredRole(element));
        const groups = [...document.querySelectorAll("fieldset, [role]")]
            .filter((element) => isVisible(element) &&
                (element.tagName.toLowerCase() === "fieldset" ||
                    ["group", "radiogroup"].includes(declaredRole(element))));
        const groupSet = new Set(groups);
        const headings = [...document.querySelectorAll("h1, h2, h3, h4, h5, h6, [role]")]
            .filter((element) => isVisible(element) &&
                (/^h[1-6]$/i.test(element.tagName) || declaredRole(element) === "heading"));
        const buttons = [...document.querySelectorAll("button, input, [role]")]
            .filter((element) => isVisible(element) &&
                (inferredRole(element) === "button" || declaredRole(element) === "button"));
        const links = [...document.querySelectorAll("a, area, [role]")]
            .filter((element) => isVisible(element) &&
                (inferredRole(element) === "link" || declaredRole(element) === "link"));

        for (const element of [...controls, ...labels, ...groups, ...headings, ...buttons, ...links, ...roleElements]) {
            ref(element);
        }
        const groupRef = (element) => {
            for (let parent = element.parentElement; parent; parent = parent.parentElement) {
                if (groupSet.has(parent)) return ref(parent);
            }
            return null;
        };
        const describe = (element) => ({
            ref: ref(element),
            tag: tag(element),
            type: type(element),
            declaredRole: declaredRole(element),
            inferredRole: inferredRole(element),
            aria: aria(element),
            groupRef: groupRef(element),
        });

        return {
            url: "[redacted]",
            title: "[redacted]",
            headings: headings.map((element) => {
                const name = element.tagName.toLowerCase();
                const level = /^h[1-6]$/.test(name) ? Number(name.slice(1))
                    : /^[1-6]$/.test(element.getAttribute("aria-level"))
                        ? Number(element.getAttribute("aria-level")) : null;
                return { ...describe(element), level };
            }),
            labels: labels.map((element) => ({
                ref: ref(element),
                controlRef: element.control && controlSet.has(element.control) ? ref(element.control) : null,
            })),
            controls: controls.map((element) => ({
                ...describe(element),
                labelRefs: element.labels
                    ? [...element.labels].filter((label) => labelSet.has(label)).map(ref) : [],
            })),
            buttons: buttons.map(describe),
            links: links.map(describe),
            groups: groups.map(describe),
            explicitRoles: roleElements.map(describe),
            accessibleElements: [],
        };
    }, roles);
}

module.exports = { captureStructuralEvidence };
