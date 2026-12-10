"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ScreenshotHelper = void 0;
const promises_1 = require("node:fs/promises");
const node_path_1 = require("node:path");
let screenshotSequence = 0;
function safeFileName(value) {
    return value
        .replace(/[<>:"/\\|?*\x00-\x1f]/g, "-")
        .replace(/\s+/g, "-")
        .replace(/-+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 120);
}
class ScreenshotHelper {
    static async capture(page, testInfo, options = {}) {
        const requestedName = options.name ?? testInfo.titlePath.join("-");
        const safeName = safeFileName((0, node_path_1.basename)(requestedName, (0, node_path_1.extname)(requestedName)));
        if (!safeName) {
            throw new Error("Screenshot name must contain at least one valid filename character.");
        }
        screenshotSequence += 1;
        const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
        const fileName = `${safeName}-${timestamp}-${screenshotSequence}.png`;
        const filePath = testInfo.outputPath((0, node_path_1.join)("screenshots", fileName));
        try {
            await (0, promises_1.mkdir)((0, node_path_1.dirname)(filePath), { recursive: true });
            await page.screenshot({
                path: filePath,
                fullPage: options.fullPage ?? true,
            });
        }
        catch (error) {
            throw new Error(`Failed to capture screenshot "${filePath}": ${error instanceof Error ? error.message : String(error)}`);
        }
        return filePath;
    }
}
exports.ScreenshotHelper = ScreenshotHelper;
