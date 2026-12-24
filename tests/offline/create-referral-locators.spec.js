"use strict";

const fs = require("node:fs/promises");
const path = require("node:path");
const { test: base, expect } = require("@playwright/test");
const { resolveApprovedSyntheticReferralDocumentPath } = require("../../src/helpers/WmppReferralDocument");
const { CreateReferralPage } = require("../../src/pages/CreateReferralPage");
const { captureStructuralEvidence } = require("../../src/helpers/StructuralEvidenceCapture");

const fixtureOrigin = "https://wpb-t379.invalid";
const fixturePages = {
    "/listing": "listing.provisional.html",
    "/placement": "create-referral.provisional.html",
    "/child": "child.provisional.html",
    "/support": "support.provisional.html",
    "/information": "information.provisional.html",
    "/upload": "upload.provisional.html",
    "/documents": "documents.provisional.html",
    "/categories": "categories.provisional.html",
    "/providers": "providers.provisional.html",
    "/reference": "reference.provisional.html",
};

// Only allowlisted local fixtures are fulfilled; these locators never verify the WMPP DOM.
const test = base.extend({
    page: async ({ page }, use) => {
        const attemptedRequests = [];
        await page.route("**/*", async (route) => {
            const request = route.request();
            const url = new URL(request.url());
            if (
                request.method() !== "GET" ||
                url.origin !== fixtureOrigin ||
                url.search ||
                !Object.prototype.hasOwnProperty.call(fixturePages, url.pathname)
            ) {
                attemptedRequests.push(request.url());
                await route.abort();
                return;
            }
            const body = await fs.readFile(
                path.join(__dirname, "fixtures", fixturePages[url.pathname]),
                "utf8",
            );
            await route.fulfill({ status: 200, contentType: "text/html", body });
        });
        await use(page);
        expect(attemptedRequests, "Offline fixture must not request unapproved resources").toEqual([]);
    },
});

test.use({
    offline: true,
    serviceWorkers: "block",
    screenshot: "off",
    trace: "off",
    video: "off",
});

async function openFixture(page, name) {
    await page.goto(`${fixtureOrigin}/${name}`);
}

function configuredDate(feature, field) {
    const expression = new RegExp(
        `^\\s*When I enter the ${field} "(\\d{2})/(\\d{2})/(\\d{4})"\\s*$`,
        "gm",
    );
    const matches = [...feature.matchAll(expression)];
    expect(matches, `Expected one configured ${field}`).toHaveLength(1);
    return { Day: matches[0][1], Month: matches[0][2], Year: matches[0][3] };
}

test("navigates through provisional placement, child, support, information and upload pages", async ({ page }) => {
    await openFixture(page, "listing");
    await expect(page.getByRole("heading", { name: "Referrals", exact: true })).toBeVisible();
    await page.getByRole("link", { name: "Create a referral", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Placement Details", exact: true })).toBeVisible();

    for (const heading of [
        "Child's Details",
        "Internal reporting: child's support needs",
        "Important referral information (optional)",
        "Upload referral documents",
    ]) {
        await page.getByRole("link", { name: "Continue", exact: true }).click();
        await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
    }
});

test("navigates from provisional categories to provider exclusions", async ({ page }) => {
    await openFixture(page, "categories");
    await page.getByRole("link", { name: "Continue", exact: true }).click();
    await expect(page.getByRole("heading", {
        name: "Exclude providers (optional)",
        exact: true,
    })).toBeVisible();
});

test("scopes placement and repeated Yes/No options to their questions", async ({ page }) => {
    await openFixture(page, "placement");
    const placement = page.getByRole("group", { name: "Placement type", exact: true });
    const supported = placement.getByRole("radio", { name: "Supported Accommodation", exact: true });
    await expect(supported).toHaveCount(1);
    await supported.check();
    await expect(supported).toBeChecked();
    await expect(placement.getByRole("radio", { name: "Fostering", exact: true })).not.toBeChecked();

    const unscopedNo = page.getByRole("radio", { name: "No", exact: true });
    await expect(unscopedNo).toHaveCount(4);
    await expect(unscopedNo.check()).rejects.toThrow(/strict mode violation/);

    const questions = [
        "Is this a sibling placement?",
        "Is this a parent and child placement?",
        "Is there a preferred location for the placement?",
        "Are there any locations the placement cannot be?",
    ];
    for (const question of questions) {
        const group = page.getByRole("group", { name: question, exact: true });
        const no = group.getByRole("radio", { name: "No", exact: true });
        await expect(group).toHaveCount(1);
        await expect(no).toHaveCount(1);
        await no.check();
        await expect(no).toBeChecked();
        await expect(group.getByRole("radio", { name: "Yes", exact: true })).not.toBeChecked();
    }
    for (const question of questions) {
        await expect(page.getByRole("group", { name: question, exact: true })
            .getByRole("radio", { name: "No", exact: true })).toBeChecked();
    }
});

test("keeps the two dates separate despite repeated component labels", async ({ page }) => {
    await openFixture(page, "placement");
    const day = page.getByLabel("Day", { exact: true });
    await expect(day).toHaveCount(2);
    await expect(day.fill("12")).rejects.toThrow(/strict mode violation/);

    const start = page.getByRole("group", { name: "Required start date", exact: true });
    const response = page.getByRole("group", { name: "Responses required by", exact: true });
    const feature = await fs.readFile(
        path.join(__dirname, "..", "features", "wmpp-la-referral-creation.feature"),
        "utf8",
    );
    const startValues = configuredDate(feature, "required start date");
    const responseValues = configuredDate(feature, "response required by date");
    const differentValues = { Day: "13", Month: "11", Year: "2028" };

    async function fillDate(group, values) {
        await expect(group).toHaveCount(1);
        for (const [label, value] of Object.entries(values)) {
            const input = group.getByLabel(label, { exact: true });
            await expect(input).toHaveCount(1);
            await input.fill(value);
        }
    }

    async function expectDate(group, values) {
        for (const [label, value] of Object.entries(values)) {
            const input = group.getByLabel(label, { exact: true });
            await expect(input).toHaveValue(value);
        }
    }

    await fillDate(start, startValues);
    await fillDate(response, responseValues);
    await expectDate(start, startValues);
    await expectDate(response, responseValues);
    await fillDate(response, differentValues);
    await expectDate(start, startValues);
    await expectDate(response, differentValues);
    await fillDate(response, responseValues);
    await fillDate(start, differentValues);
    await expectDate(response, responseValues);
    await expectDate(start, differentValues);
});

test("locates child fields, selections, and placement restrictions", async ({ page }) => {
    await openFixture(page, "child");
    const child = page.getByRole("region", { name: "Child's Details", exact: true });
    await expect(child).toHaveCount(1);
    for (const [label, value] of [
        ["Initials", "AAK"],
        ["ID or reference number", "0001"],
        ["Age", "6"],
    ]) {
        const input = child.getByLabel(label, { exact: true });
        await expect(input).toHaveCount(1);
        await input.fill(value);
        await expect(input).toHaveValue(value);
    }
    const gender = child.getByRole("group", { name: "Gender", exact: true })
        .getByRole("radio", { name: "Male", exact: true });
    await expect(gender).toHaveCount(1);
    await gender.check();
    await expect(gender).toBeChecked();

    for (const [label, value] of [
        ["Ethnicity", "White - British"],
        ["Preferred language", "English"],
        ["Religion", "Hindu"],
    ]) {
        const control = child.getByLabel(label, { exact: true });
        await expect(control).toHaveCount(1);
        await control.selectOption({ label: value });
        await expect(control).toHaveValue(value);
    }
    const restrictions = child.getByRole("group", {
        name: "Are there any restrictions on who they can be placed with?",
        exact: true,
    }).getByRole("radio", { name: "No", exact: true });
    await expect(restrictions).toHaveCount(1);
    await restrictions.check();
    await expect(restrictions).toBeChecked();
});

test("checks both internal reporting support needs independently", async ({ page }) => {
    await openFixture(page, "support");
    const names = ["County lines", "Anti-social behaviour"];
    for (const name of names) {
        const checkbox = page.getByRole("checkbox", { name, exact: true });
        await expect(checkbox).toHaveCount(1);
        await checkbox.check();
        await expect(checkbox).toBeChecked();
    }
    for (const name of names) {
        await expect(page.getByRole("checkbox", { name, exact: true })).toBeChecked();
    }
});

test("locates and fills the provisionally named referral information textarea", async ({ page }) => {
    await openFixture(page, "information");
    const information = page.getByRole("textbox", {
        name: "Important referral information (optional)",
        exact: true,
    });
    await expect(information).toHaveCount(1);
    await information.fill("ABC");
    await expect(information).toHaveValue("ABC");
});

test("simulates PDF selection, success, document listing and category navigation", async ({ page }) => {
    await openFixture(page, "upload");
    const rootDirectory = path.resolve(__dirname, "..", "..");
    const documentPath = await resolveApprovedSyntheticReferralDocumentPath({
        rootDirectory,
        testDataPath: path.join(rootDirectory, "test-data", "wmpp.json"),
    });
    const upload = page.getByRole("region", { name: "Upload referral documents", exact: true });
    const input = upload.getByLabel("Upload referral documents", { exact: true });
    await expect(upload).toHaveCount(1);
    await expect(input).toHaveCount(1);
    const status = page.getByRole("status");
    await expect(status).toBeHidden();
    await input.setInputFiles(documentPath);
    expect(await input.evaluate((element) =>
        Array.from(element.files, (file) => file.name),
    )).toEqual([path.basename(documentPath)]);
    await expect(status).toHaveText("1 file uploaded");
    await expect(status).toBeVisible();

    await page.getByRole("link", { name: "Continue", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Uploaded documents", exact: true })).toBeVisible();
    const documents = page.getByRole("list", { name: "Uploaded documents", exact: true });
    await expect(documents).toBeVisible();
    await expect(documents.getByRole("listitem")).toHaveCount(1);
    await expect(documents.getByRole("listitem")).toHaveText(path.basename(documentPath));
    await page.getByRole("link", { name: "Continue", exact: true }).click();
    await expect(page.getByRole("heading", {
        name: "Select Supported Accommodation Flexible Framework 2022 categories",
        exact: true,
    })).toBeVisible();
});

test("selects each of the four approved categories", async ({ page }) => {
    await openFixture(page, "categories");
    const names = [
        "Category 1: Single accommodation with support",
        "Category 2: Shared accommodation with support",
        "Category 3: Outreach support only",
        "Category 4: Shared accommodation with sleep-in staff overnight",
    ];
    for (const name of names) {
        const checkbox = page.getByRole("checkbox", { name, exact: true });
        await expect(checkbox).toHaveCount(1);
        await checkbox.check();
    }
    for (const name of names) {
        await expect(page.getByRole("checkbox", { name, exact: true })).toBeChecked();
    }
    await expect(page.getByRole("checkbox", {
        name: "Category 5: Shared accommodation with staff on site 24/7",
        exact: true,
    })).not.toBeChecked();
});

test("distinguishes an empty provisional exclusion list from a nonempty one", async ({ page }) => {
    await openFixture(page, "providers");
    await expect(page.getByRole("heading", { name: "Exclude providers (optional)", exact: true })).toBeVisible();
    const list = page.getByRole("list", {
        name: "Select any providers who should not receive the referral.",
        exact: true,
    });
    await expect(list).toHaveCount(1);
    await expect(list.getByRole("listitem")).toHaveCount(0);
    await list.evaluate((element) => {
        const item = document.createElement("li");
        item.textContent = "Synthetic provider";
        element.appendChild(item);
    });
    await expect(list.getByRole("listitem")).toHaveCount(1);
});

test("reads a changing nonempty synthetic referral reference", async ({ page }) => {
    await openFixture(page, "reference");
    const reference = page.getByLabel("Referral reference", { exact: true });
    await expect(reference).toHaveCount(1);
    await expect(reference).toBeHidden();
    await page.evaluate(() => {
        sessionStorage.setItem("provisionalReference", "TEST-001");
    });
    await page.reload();
    await expect(reference).toBeVisible();
    await expect(reference).toHaveText("TEST-001");
    await page.evaluate(() => {
        sessionStorage.setItem("provisionalReference", "TEST-002");
    });
    await page.reload();
    await expect(reference).toBeVisible();
    await expect(reference).toHaveText("TEST-002");
});

test("keeps the real page object's submission method blocked", () => {
    const referralPage = new CreateReferralPage({});
    expect(() => referralPage.submitReferral()).toThrow(
        /WPB-T379 blocked:.*explicit authorization and verified submit control/,
    );
});

test("captures privacy-first structural metadata without page strings", async ({ page }) => {
    await page.goto("https://SYNTH_USER:SYNTH_PASSWORD@wpb-t379.invalid/child");
    const secret = "PRIVATE_SYNTHETIC_9f48";
    await page.evaluate((value) => {
        const initials = document.querySelector("input[name='initials']");
        initials.value = value;
        document.querySelector("h1").textContent = value;
        document.title = value;
        initials.closest("label").firstChild.textContent = value;
        initials.placeholder = "Enter initials";
        initials.setAttribute("aria-required", "true");
        const reference = document.querySelector("input[name='child-reference']");
        reference.value = value;
        reference.id = value;
        reference.placeholder = value;
        reference.setAttribute("aria-label", value);
        reference.setAttribute("aria-describedby", value);
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = "Continue";
        document.querySelector("main").append(button);
        const hidden = document.createElement("input");
        hidden.type = "hidden";
        hidden.name = value;
        hidden.value = value;
        document.querySelector("main").append(hidden);
        const password = document.createElement("input");
        password.type = "password";
        password.value = value;
        document.querySelector("main").append(password);
        const submit = document.createElement("input");
        submit.type = "submit";
        submit.value = "Continue";
        document.querySelector("main").append(submit);
        const status = document.createElement("div");
        status.setAttribute("role", "status");
        status.setAttribute("aria-label", value);
        status.textContent = value;
        document.querySelector("main").append(status);
        const custom = document.createElement("private-synthetic-element");
        custom.setAttribute("role", "PRIVATE_ROLE alert");
        custom.textContent = "Synthetic alert";
        document.querySelector("main").append(custom);
        const subheading = document.createElement("h3");
        subheading.textContent = value;
        const roleHeading = document.createElement("div");
        roleHeading.setAttribute("role", "heading");
        roleHeading.setAttribute("aria-level", "2");
        roleHeading.textContent = value;
        document.querySelector("main").append(subheading, roleHeading);
        document.querySelector("a").setAttribute("href", `/support?token=${value}`);
        history.replaceState(null, "", `/PRIVATE_PATH?token=${value}#PRIVATE_FRAGMENT`);
    }, secret);

    const requests = [];
    page.on("request", (request) => requests.push(request.url()));
    const currentUrl = new URL(page.url());
    expect(currentUrl.username).toBe("SYNTH_USER");
    expect(currentUrl.password).toBe("SYNTH_PASSWORD");
    expect(currentUrl.pathname).toBe("/PRIVATE_PATH");
    expect(currentUrl.search).toBe(`?token=${secret}`);
    expect(currentUrl.hash).toBe("#PRIVATE_FRAGMENT");
    const stateBefore = await page.evaluate(() => ({
        markup: document.documentElement.outerHTML,
        values: [...document.querySelectorAll("input, select, textarea")].map((element) => element.value),
        url: location.href,
    }));
    const evidence = await captureStructuralEvidence(page, {
        approvedUrls: [
            "https://SYNTH_USER:SYNTH_PASSWORD@wpb-t379.invalid/PRIVATE_PATH?token=PRIVATE_QUERY#PRIVATE_FRAGMENT",
        ],
        approvedStrings: [
            secret, "Initials", "initials", "Enter initials", "Ethnicity", "ethnicity",
            "Gender", "gender", "Male", "Continue",
        ],
    });

    expect(evidence.url).toBe("[redacted]");
    expect(evidence.title).toBe("[redacted]");
    expect(evidence.headings).toEqual(expect.arrayContaining([
        expect.objectContaining({ tag: "h1", level: 1, inferredRole: "heading" }),
        expect.objectContaining({ tag: "h3", level: 3, inferredRole: "heading" }),
        expect.objectContaining({ tag: "div", level: 2, declaredRole: "heading" }),
    ]));
    expect(evidence.controls).toEqual(expect.arrayContaining([
        expect.objectContaining({
            tag: "input", type: "text", inferredRole: "textbox", aria: { "aria-required": true },
        }),
        expect.objectContaining({ tag: "input", type: "number", inferredRole: "spinbutton" }),
        expect.objectContaining({ tag: "select", type: "select-one", inferredRole: "combobox" }),
    ]));
    const initials = evidence.controls.find((control) => control.aria["aria-required"] === true);
    expect(initials.ref).toMatch(/^node-\d+$/);
    expect(initials.labelRefs).toHaveLength(1);
    expect(evidence.labels).toContainEqual({ ref: initials.labelRefs[0], controlRef: initials.ref });
    const groupedRadios = evidence.controls.filter((control) => control.type === "radio" && control.groupRef);
    expect(groupedRadios.length).toBeGreaterThan(1);
    const sharedGroup = groupedRadios.find((control) =>
        groupedRadios.filter((other) => other.groupRef === control.groupRef).length > 1,
    );
    expect(sharedGroup).toBeDefined();
    expect(evidence.groups).toEqual(expect.arrayContaining([
        expect.objectContaining({ ref: sharedGroup.groupRef, tag: "fieldset", inferredRole: "group" }),
    ]));
    expect(evidence.accessibleElements).toEqual([]);
    expect(evidence.buttons).toEqual(expect.arrayContaining([
        expect.objectContaining({ tag: "button", type: "button", inferredRole: "button" }),
        expect.objectContaining({ tag: "input", type: "submit", inferredRole: "button" }),
    ]));
    expect(evidence.links).toEqual(expect.arrayContaining([
        expect.objectContaining({ tag: "a", inferredRole: "link" }),
    ]));
    expect(evidence.controls.some((control) => control.type === "hidden")).toBe(false);
    expect(evidence.explicitRoles).toContainEqual(expect.objectContaining({
        tag: "div", declaredRole: "status", aria: {},
    }));
    expect(evidence.explicitRoles).toContainEqual(expect.objectContaining({
        tag: "[redacted]", declaredRole: "alert",
    }));
    const serialized = JSON.stringify(evidence);
    for (const value of [
        secret, "Initials", "initials", "Enter initials", "Ethnicity", "ethnicity",
        "Gender", "gender", "Male", "Continue", "SYNTH_USER", "SYNTH_PASSWORD",
        "PRIVATE_PATH", "PRIVATE_QUERY", "PRIVATE_FRAGMENT", "PRIVATE_ROLE",
        fixtureOrigin, "private-synthetic-element",
    ]) {
        expect(serialized).not.toContain(value);
    }
    for (const key of ["id", "name", "placeholder", "text", "href", "action", "value"]) {
        expect(serialized).not.toContain(`"${key}":`);
    }
    const defaultEvidence = await captureStructuralEvidence(page);
    expect(defaultEvidence).toEqual(evidence);
    expect(await page.evaluate(() => ({
        markup: document.documentElement.outerHTML,
        values: [...document.querySelectorAll("input, select, textarea")].map((element) => element.value),
        url: location.href,
    }))).toEqual(stateBefore);
    expect(requests).toEqual([]);
    await expect(page.locator("input[name='initials']")).toHaveValue(secret);
});

test("redacts value-derived content and hidden inputs from privacy-first structural metadata", async ({ page }) => {
    await openFixture(page, "child");
    const values = {
        dynamic: "Synthetic dynamic name",
        textarea: "Synthetic textarea value",
        selected: "Synthetic selected option",
        sensitive: "PRIVATE_SYNTHETIC_ef27",
    };
    await page.evaluate((data) => {
        const main = document.querySelector("main");
        const dynamicLabel = document.createElement("span");
        dynamicLabel.id = "dynamic-name";
        dynamicLabel.textContent = data.dynamic;
        const dynamicButton = document.createElement("button");
        dynamicButton.setAttribute("aria-labelledby", dynamicLabel.id);
        dynamicButton.setAttribute("aria-label", data.dynamic);
        main.append(dynamicLabel, dynamicButton);

        const textareaLabel = document.createElement("label");
        textareaLabel.id = "textarea-label";
        const textarea = document.createElement("textarea");
        textarea.textContent = data.textarea;
        textarea.value = data.textarea;
        textareaLabel.append(textarea);
        const textareaButton = document.createElement("button");
        textareaButton.setAttribute("aria-labelledby", textareaLabel.id);
        main.append(textareaLabel, textareaButton);

        const selectLabel = document.createElement("label");
        selectLabel.id = "select-label";
        const select = document.createElement("select");
        const option = document.createElement("option");
        option.value = data.selected;
        option.textContent = data.selected;
        select.append(option);
        select.value = data.selected;
        selectLabel.append(select);
        const selectButton = document.createElement("button");
        selectButton.setAttribute("aria-labelledby", selectLabel.id);
        main.append(selectLabel, selectButton);

        const sensitiveLabel = document.createElement("label");
        sensitiveLabel.textContent = data.sensitive;
        const sensitiveControl = document.createElement("input");
        sensitiveControl.id = data.sensitive;
        sensitiveControl.setAttribute("aria-label", data.sensitive);
        sensitiveControl.setAttribute("aria-describedby", data.sensitive);
        sensitiveLabel.append(sensitiveControl);
        main.append(sensitiveLabel);

        for (const role of ["button", "link", "heading", "group", "radiogroup", "status"]) {
            const hidden = document.createElement("input");
            hidden.type = "hidden";
            hidden.setAttribute("role", role);
            hidden.id = `hidden-${role}`;
            hidden.name = `hidden-${role}`;
            hidden.value = data.sensitive;
            main.append(hidden);
        }
    }, values);

    await expect(page.getByRole("button", { name: values.dynamic, exact: true })).toHaveCount(1);
    await expect(page.getByRole("button", { name: values.textarea, exact: true })).toHaveCount(1);
    await expect(page.getByRole("button", { name: values.selected, exact: true })).toHaveCount(1);
    const requests = [];
    page.on("request", (request) => requests.push(request.url()));
    const evidence = await captureStructuralEvidence(page, {
        approvedStrings: [
            values.dynamic, values.textarea, values.selected,
            "hidden-button", "hidden-link", "hidden-heading", "hidden-group", "hidden-radiogroup", "hidden-status",
        ],
    });
    const serialized = JSON.stringify(evidence);
    for (const value of Object.values(values)) {
        expect(serialized).not.toContain(value);
    }
    expect(serialized).not.toContain("hidden-");
    expect(evidence.accessibleElements).toEqual([]);
    const textarea = evidence.controls.find((control) => control.tag === "textarea");
    const textareaLabel = evidence.labels.find((label) => label.controlRef === textarea.ref);
    expect(textarea.labelRefs).toContain(textareaLabel.ref);
    const selectWithLabel = evidence.controls.find((control) =>
        control.tag === "select" && evidence.labels.some((label) => label.controlRef === control.ref),
    );
    expect(selectWithLabel).toBeDefined();
    expect(evidence.buttons).toEqual(expect.arrayContaining([
        expect.objectContaining({ tag: "button", aria: {} }),
    ]));
    for (const collection of [
        evidence.controls, evidence.buttons, evidence.links, evidence.groups, evidence.explicitRoles,
    ]) {
        expect(collection.some((element) => element.type === "hidden")).toBe(false);
        for (const element of collection) {
            expect(element).not.toHaveProperty("id");
            expect(element).not.toHaveProperty("name");
            expect(element).not.toHaveProperty("placeholder");
        }
    }
    expect(evidence.headings.some((element) => element.tag === "input")).toBe(false);
    expect(requests).toEqual([]);
});

test("privacy-first structural metadata excludes hidden elements and relationships", async ({ page }) => {
    await openFixture(page, "child");
    await page.evaluate(() => {
        const main = document.querySelector("main");
        const group = document.createElement("fieldset");
        const label = document.createElement("label");
        const input = document.createElement("input");
        input.type = "email";
        input.id = "visible-structural-control";
        label.htmlFor = input.id;
        label.textContent = "Visible control";
        group.append(label, input);
        main.append(group);

        const closed = document.createElement("details");
        closed.id = "closed-structural-details";
        const summary = document.createElement("summary");
        const summaryButton = document.createElement("button");
        summaryButton.type = "reset";
        summaryButton.setAttribute("aria-disabled", "true");
        summary.append(summaryButton);
        closed.append(summary);
        main.append(closed);

        const open = document.createElement("details");
        open.open = true;
        const openControl = document.createElement("input");
        openControl.type = "url";
        openControl.setAttribute("aria-required", "true");
        open.append(openControl);
        main.append(open);
    });

    const requests = [];
    page.on("request", (request) => requests.push(request.url()));
    const baseline = await captureStructuralEvidence(page);
    const visibleControl = baseline.controls.find((control) => control.type === "email");
    expect(visibleControl).toBeDefined();
    expect(visibleControl.labelRefs).toHaveLength(1);
    expect(baseline.labels).toContainEqual({ ref: visibleControl.labelRefs[0], controlRef: visibleControl.ref });
    expect(baseline.groups).toEqual(expect.arrayContaining([
        expect.objectContaining({ ref: visibleControl.groupRef, tag: "fieldset" }),
    ]));
    expect(baseline.buttons).toEqual(expect.arrayContaining([
        expect.objectContaining({ type: "reset", aria: { "aria-disabled": true } }),
    ]));
    expect(baseline.controls).toEqual(expect.arrayContaining([
        expect.objectContaining({ type: "url", aria: { "aria-required": true } }),
    ]));

    const variants = [
        "hidden-input", "hidden-attribute", "aria-hidden", "display-none",
        "visibility-hidden", "visibility-collapse", "hidden-ancestor", "opacity-zero",
        "content-visibility", "closed-details", "hidden-label", "visible-label-hidden-control",
        "direct-aria-hidden", "direct-display-none", "direct-visibility-hidden", "direct-visibility-collapse",
    ];
    for (const variant of variants) {
        await page.evaluate((kind) => {
            const main = document.querySelector("main");
            if (kind === "hidden-input") {
                for (const role of ["button", "link", "heading", "group", "status"]) {
                    const input = document.createElement("input");
                    input.type = "hidden";
                    input.setAttribute("role", role);
                    main.append(input);
                }
                return;
            }
            if (kind === "hidden-label") {
                const label = document.createElement("label");
                label.htmlFor = "visible-structural-control";
                label.hidden = true;
                main.append(label);
                return;
            }
            if (kind === "visible-label-hidden-control") {
                const input = document.createElement("input");
                input.id = "hidden-structural-control";
                input.hidden = true;
                const label = document.createElement("label");
                label.htmlFor = input.id;
                main.append(label, input);
                return;
            }
            if (kind.startsWith("direct-")) {
                const input = document.createElement("input");
                input.type = "tel";
                input.setAttribute("role", "button");
                if (kind === "direct-aria-hidden") input.setAttribute("aria-hidden", "true");
                if (kind === "direct-display-none") input.style.display = "none";
                if (kind === "direct-visibility-hidden") input.style.visibility = "hidden";
                if (kind === "direct-visibility-collapse") input.style.visibility = "collapse";
                main.append(input);
                return;
            }

            const group = document.createElement("fieldset");
            group.setAttribute("role", "group");
            const heading = document.createElement("h2");
            heading.textContent = "Hidden heading";
            const label = document.createElement("label");
            const input = document.createElement("input");
            input.type = "tel";
            label.append(input);
            const button = document.createElement("button");
            button.type = "button";
            button.textContent = "Hidden button";
            const link = document.createElement("a");
            link.href = "#synthetic";
            link.textContent = "Hidden link";
            const role = document.createElement("div");
            role.setAttribute("role", "status");
            role.textContent = "Hidden status";
            group.append(heading, label, button, link, role);

            if (kind === "hidden-attribute") group.hidden = true;
            if (kind === "aria-hidden") {
                group.setAttribute("aria-hidden", "true");
                input.setAttribute("aria-hidden", "false");
            }
            if (kind === "display-none") group.style.display = "none";
            if (kind === "visibility-hidden") {
                group.style.visibility = "hidden";
                input.style.visibility = "visible";
            }
            if (kind === "visibility-collapse") group.style.visibility = "collapse";
            if (kind === "opacity-zero") group.style.opacity = "0";
            if (kind === "content-visibility") group.style.contentVisibility = "hidden";
            if (kind === "hidden-ancestor") {
                const ancestor = document.createElement("div");
                ancestor.hidden = true;
                ancestor.append(group);
                main.append(ancestor);
            } else if (kind === "closed-details") {
                const closed = document.querySelector("#closed-structural-details");
                const secondSummary = document.createElement("summary");
                const secondButton = document.createElement("button");
                secondSummary.append(secondButton);
                closed.append(group, secondSummary);
            } else {
                main.append(group);
            }
        }, variant);

        const before = await page.evaluate(() => ({
            markup: document.documentElement.outerHTML,
            values: [...document.querySelectorAll("input, select, textarea")].map((element) => element.value),
        }));
        const evidence = await captureStructuralEvidence(page);
        expect(evidence, `Hidden variant ${variant} must not alter evidence or relationships`).toEqual(baseline);
        expect(await page.evaluate(() => ({
            markup: document.documentElement.outerHTML,
            values: [...document.querySelectorAll("input, select, textarea")].map((element) => element.value),
        }))).toEqual(before);
    }
    expect(requests).toEqual([]);
});

test("privacy-first structural metadata excludes transformed and clipped elements from all collections", async ({ page }) => {
    const requests = [];
    page.on("request", (request) => requests.push(request.url()));
    await page.setContent(`
        <main>
            <fieldset>
                <legend>Visible group</legend>
                <label for="visible-number">Visible control</label>
                <input id="visible-number" type="number">
            </fieldset>
        </main>
    `);
    const baseline = await captureStructuralEvidence(page);
    expect(baseline.controls).toEqual(expect.arrayContaining([
        expect.objectContaining({ type: "number", labelRefs: expect.any(Array), groupRef: expect.any(String) }),
    ]));

    for (const variant of [
        "scale-zero", "overflow-zero", "overflow-outside", "contain-paint",
        "clip-path", "legacy-clip", "rounded-overflow", "rotated-overflow",
    ]) {
        await page.evaluate((kind) => {
            const wrapper = document.createElement("div");
            const group = document.createElement("fieldset");
            group.setAttribute("role", "group");
            group.innerHTML = `
                <h2>Hidden heading</h2>
                <label>Hidden label <input type="email" role="button"></label>
                <button>Hidden button</button>
                <a href="#synthetic">Hidden link</a>
                <div role="status">Hidden status</div>
            `;
            if (kind === "scale-zero") wrapper.style.transform = "scale(0)";
            if (kind === "overflow-zero") wrapper.style.cssText = "width: 0; height: 0; overflow: hidden";
            if (kind === "overflow-outside") {
                wrapper.style.cssText = "position: relative; width: 24px; height: 24px; overflow: hidden";
                group.style.cssText = "position: absolute; left: 100px; top: 100px; width: 200px";
            }
            if (kind === "contain-paint") {
                wrapper.style.cssText = "position: relative; width: 24px; height: 24px; contain: paint";
                group.style.cssText = "position: absolute; left: 100px; top: 100px; width: 200px";
            }
            if (kind === "clip-path") wrapper.style.clipPath = "inset(100%)";
            if (kind === "legacy-clip") {
                wrapper.style.cssText = "position: absolute; clip: rect(0px, 0px, 0px, 0px)";
            }
            if (kind === "rounded-overflow") {
                wrapper.style.cssText = "width: 24px; height: 24px; overflow: hidden; border-radius: 50%";
            }
            if (kind === "rotated-overflow") {
                wrapper.style.cssText = "width: 24px; height: 24px; overflow: hidden; transform: rotate(45deg)";
            }
            wrapper.append(group);
            document.querySelector("main").append(wrapper);
        }, variant);
        const before = await page.evaluate(() => document.documentElement.outerHTML);
        const evidence = await captureStructuralEvidence(page);
        expect(evidence, `${variant} must not contribute evidence or references`).toEqual(baseline);
        expect(await page.evaluate(() => document.documentElement.outerHTML)).toBe(before);
    }
    expect(requests).toEqual([]);
});

test("privacy-first structural metadata retains visible contents and partially clipped controls", async ({ page }) => {
    const requests = [];
    page.on("request", (request) => requests.push(request.url()));
    await page.setContent(`
        <main>
            <div role="group" style="display: contents; content-visibility: auto">
                <label for="visible-email">Visible email</label>
                <input id="visible-email" type="email" value="SYNTHETIC_PRIVATE_VALUE">
            </div>
            <div style="position: relative; width: 100px; height: 40px; overflow: hidden; transform: scale(0.5)">
                <input type="number" style="position: absolute; left: 0; width: 40px">
                <input type="url" style="position: absolute; left: 80px; width: 40px">
                <input type="tel" style="position: absolute; left: 200px; width: 40px">
            </div>
        </main>
    `);
    await expect(page.locator('input[type="email"]')).toBeVisible();
    const before = await page.evaluate(() => ({
        markup: document.documentElement.outerHTML,
        values: [...document.querySelectorAll("input")].map((element) => element.value),
    }));
    const evidence = await captureStructuralEvidence(page, {
        approvedStrings: ["SYNTHETIC_PRIVATE_VALUE", "Visible email"],
    });
    const email = evidence.controls.find((control) => control.type === "email");
    expect(email).toBeDefined();
    expect(email.labelRefs).toHaveLength(1);
    expect(evidence.labels).toContainEqual({ ref: email.labelRefs[0], controlRef: email.ref });
    expect(evidence.groups).toEqual(expect.arrayContaining([
        expect.objectContaining({ ref: email.groupRef, declaredRole: "group" }),
    ]));
    expect(evidence.controls.some((control) => control.type === "number")).toBe(true);
    expect(evidence.controls.some((control) => control.type === "url")).toBe(true);
    expect(evidence.controls.some((control) => control.type === "tel")).toBe(false);
    expect(JSON.stringify(evidence)).not.toContain("SYNTHETIC_PRIVATE_VALUE");
    expect(JSON.stringify(evidence)).not.toContain("Visible email");
    expect(evidence.accessibleElements).toEqual([]);
    expect(await page.evaluate(() => ({
        markup: document.documentElement.outerHTML,
        values: [...document.querySelectorAll("input")].map((element) => element.value),
    }))).toEqual(before);
    expect(requests).toEqual([]);
});
