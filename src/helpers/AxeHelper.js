"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.wcagTags = void 0;
exports.analyzeAccessibility = analyzeAccessibility;
const AccessibilityHelper_1 = require("../utils/AccessibilityHelper");
exports.wcagTags = AccessibilityHelper_1.WCAG_TAGS;
async function analyzeAccessibility(page) {
    const scan = await AccessibilityHelper_1.AccessibilityHelper.scan(page);
    return scan.results;
}
