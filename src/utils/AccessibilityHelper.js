"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AccessibilityHelper = exports.WCAG_TAGS = void 0;
const playwright_1 = __importDefault(require("@axe-core/playwright"));
const ScreenshotHelper_1 = require("../helpers/ScreenshotHelper");
exports.WCAG_TAGS = [
    "wcag2a",
    "wcag2aa",
    "wcag21a",
    "wcag21aa",
    "wcag22aa",
];
function normalizeTags(tags) {
    const normalizedTags = [...new Set(tags.map((tag) => tag.trim()).filter(Boolean))];
    if (normalizedTags.length === 0) {
        throw new Error("At least one non-empty axe accessibility tag must be configured.");
    }
    return normalizedTags;
}
function formatImpact(impact) {
    switch (impact) {
        case "critical":
            return "Critical";
        case "serious":
            return "Serious";
        case "moderate":
            return "Moderate";
        case "minor":
            return "Minor";
        default:
            return "Not assigned";
    }
}
function formatSelectors(target) {
    return target.map((selector) => typeof selector === "string" ? selector : selector.join(" >>> "));
}
function getWcagCriteria(tags) {
    return tags.flatMap((tag) => {
        const match = /^wcag(\d)(\d)(\d{1,2})$/.exec(tag);
        return match ? [`${match[1]}.${match[2]}.${match[3]}`] : [];
    });
}
class AccessibilityHelper {
    static getConfiguredTags() {
        const configuredTags = process.env.A11Y_TAGS;
        return normalizeTags(configuredTags
            ? configuredTags.split(",")
            : exports.WCAG_TAGS);
    }
    static async scan(page, options = {}) {
        const tags = normalizeTags(options.tags ?? this.getConfiguredTags());
        const section = options.section?.trim();
        if (options.section !== undefined && !section) {
            throw new Error("The accessibility scan section selector cannot be empty.");
        }
        const exclusions = options.exclusions ?? [];
        for (const exclusion of exclusions) {
            if (!exclusion.selector.trim()) {
                throw new Error("An accessibility exclusion must include a selector.");
            }
            if (!exclusion.reason.trim()) {
                throw new Error(`Accessibility exclusion "${exclusion.selector}" must include a justification.`);
            }
        }
        let builder = new playwright_1.default({ page }).withTags(tags);
        if (section) {
            builder = builder.include(section);
        }
        for (const exclusion of exclusions) {
            builder = builder.exclude(exclusion.selector);
        }
        const results = await builder.analyze();
        return {
            results,
            tags,
            section,
            exclusions: exclusions.map((exclusion) => ({ ...exclusion })),
        };
    }
    static async getViolations(page, options = {}) {
        const scan = await this.scan(page, options);
        return scan.results.violations;
    }
    static formatResults(scan) {
        const impactBreakdown = {
            critical: 0,
            serious: 0,
            moderate: 0,
            minor: 0,
        };
        for (const violation of scan.results.violations) {
            switch (violation.impact) {
                case "critical":
                    impactBreakdown.critical += 1;
                    break;
                case "serious":
                    impactBreakdown.serious += 1;
                    break;
                case "moderate":
                    impactBreakdown.moderate += 1;
                    break;
                case "minor":
                    impactBreakdown.minor += 1;
                    break;
            }
        }
        return {
            tags: [...scan.tags],
            section: scan.section,
            exclusions: scan.exclusions.map((exclusion) => ({ ...exclusion })),
            axeResults: scan.results,
            violationCount: scan.results.violations.length,
            affectedNodeCount: scan.results.violations.reduce((total, violation) => total + violation.nodes.length, 0),
            impactBreakdown,
            incompleteCount: scan.results.incomplete.length,
            violations: scan.results.violations.map((violation) => ({
                id: violation.id,
                impact: formatImpact(violation.impact),
                wcagTags: violation.tags.filter((tag) => tag.startsWith("wcag")),
                wcagCriteria: getWcagCriteria(violation.tags),
                description: violation.description,
                help: violation.help,
                helpUrl: violation.helpUrl,
                suggestedRemediation: violation.nodes
                    .map((node) => node.failureSummary)
                    .filter((summary) => Boolean(summary)),
                nodes: violation.nodes.map((node) => ({
                    html: node.html,
                    selectors: formatSelectors(node.target),
                    failureSummary: node.failureSummary ?? "No failure summary was provided by axe-core.",
                })),
            })),
        };
    }
    static async attachReport(page, testInfo, scan) {
        const report = this.formatResults(scan);
        await testInfo.attach("accessibility-results.json", {
            body: JSON.stringify(report, null, 2),
            contentType: "application/json",
        });
        if (report.violationCount > 0) {
            const screenshotPath = await ScreenshotHelper_1.ScreenshotHelper.capture(page, testInfo, {
                name: "accessibility-violations",
                fullPage: true,
            });
            await testInfo.attach("accessibility-violations.png", {
                path: screenshotPath,
                contentType: "image/png",
            });
        }
        return report;
    }
}
exports.AccessibilityHelper = AccessibilityHelper;
