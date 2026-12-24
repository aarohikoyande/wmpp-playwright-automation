import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import ExcelJS from "exceljs";

const directory = fs.mkdtempSync(path.join(os.tmpdir(), "wmpp-converter-test-"));
const script = path.resolve("scripts", "convert-wmpp-csv-to-xlsx.mjs");
const input = path.join(directory, "input.csv");
const output = path.join(directory, "output.xlsx");
fs.writeFileSync(input, "Test Name,Priority\nSample,High\n");

function convert(...args) {
  return spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });
}

test("requires explicit input and output paths", () => {
  assert.notEqual(convert().status, 0);
  assert.notEqual(convert(input, path.join(directory, "output.txt")).status, 0);
});

test("creates a workbook and requires explicit overwrite approval", async () => {
  assert.equal(convert(input, output).status, 0);
  const first = fs.readFileSync(output);
  assert.notEqual(convert(input, output).status, 0);
  assert.deepEqual(fs.readFileSync(output), first);
  assert.equal(convert(input, output, "--overwrite").status, 0);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(output);
  assert.ok(workbook.getWorksheet("Test Cases"));
});

test("never overwrites the input through a hard link, even when approved", () => {
  const alias = path.join(directory, "input-alias.xlsx");
  fs.linkSync(input, alias);
  assert.notEqual(convert(input, alias, "--overwrite").status, 0);
  assert.equal(fs.readFileSync(input, "utf8"), "Test Name,Priority\nSample,High\n");
});
