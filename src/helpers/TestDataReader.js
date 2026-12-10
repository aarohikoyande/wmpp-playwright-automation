"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TestDataReader = void 0;
const promises_1 = require("node:fs/promises");
const node_path_1 = require("node:path");
function getErrorCode(error) {
    if (typeof error === "object" && error !== null && "code" in error) {
        return String(error.code);
    }
    return undefined;
}
class TestDataReader {
    static async read(filePath) {
        if (!filePath.toLowerCase().endsWith(".json")) {
            throw new Error(`Test data file must have a .json extension: "${filePath}".`);
        }
        const resolvedPath = (0, node_path_1.isAbsolute)(filePath)
            ? filePath
            : (0, node_path_1.resolve)(process.cwd(), filePath);
        let content;
        try {
            content = await (0, promises_1.readFile)(resolvedPath, "utf8");
        }
        catch (error) {
            if (getErrorCode(error) === "ENOENT") {
                throw new Error(`Test data file was not found: "${resolvedPath}".`);
            }
            throw new Error(`Unable to read test data file "${resolvedPath}": ${error instanceof Error ? error.message : String(error)}`);
        }
        try {
            return JSON.parse(content);
        }
        catch (error) {
            if (error instanceof SyntaxError) {
                throw new Error(`Test data file contains invalid JSON "${resolvedPath}": ${error.message}`);
            }
            throw error;
        }
    }
}
exports.TestDataReader = TestDataReader;
