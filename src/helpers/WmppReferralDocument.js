"use strict";

const fs = require("node:fs/promises");
const { constants } = require("node:fs");
const path = require("node:path");
const { TestDataReader } = require("./TestDataReader");

const WMPP_TEST_DATA_PATH = path.join("test-data", "wmpp.json");

async function resolveApprovedSyntheticReferralDocumentPath({
    rootDirectory = process.cwd(),
    testDataPath = WMPP_TEST_DATA_PATH,
} = {}) {
    const wmppData = await TestDataReader.read(testDataPath);
    const configuredPath = wmppData?.referralCreation?.approvedSyntheticDocument;
    if (typeof configuredPath !== "string" || configuredPath.trim() === "") {
        throw new Error(
            'WMPP test data is missing "referralCreation.approvedSyntheticDocument".',
        );
    }

    const resolvedPath = path.resolve(rootDirectory, configuredPath);
    let fileStats;
    try {
        fileStats = await fs.stat(resolvedPath);
        await fs.access(resolvedPath, constants.R_OK);
    } catch (error) {
        if (error && typeof error === "object" && "code" in error) {
            if (error.code === "ENOENT") {
                throw new Error(
                    `Approved synthetic referral document was not found: "${resolvedPath}".`,
                );
            }
            if (error.code === "EACCES" || error.code === "EPERM") {
                throw new Error(
                    `Approved synthetic referral document is not readable: "${resolvedPath}".`,
                );
            }
        }
        throw error;
    }

    if (!fileStats.isFile()) {
        throw new Error(
            `Approved synthetic referral document is not a file: "${resolvedPath}".`,
        );
    }

    return resolvedPath;
}

module.exports = { resolveApprovedSyntheticReferralDocumentPath };
