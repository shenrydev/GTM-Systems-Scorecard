// Tests for the CSV writer in csv.js and the rows built for the download.
const test = require("node:test");
const assert = require("node:assert/strict");

const Csv = require("../csv.js");
const Report = require("../report.js");
const S = require("../score.js");
const { AREAS, TOOLS, QUESTIONS, EXAMPLE } = require("../questions.js");

const context = (company) => ({ company, tools: TOOLS, levels: S.LEVELS, answerText: S.answerText });
const rowsFor = (answers, company) => Report.buildCsvRows(S.score(AREAS, QUESTIONS, answers), context(company));

for (const start of ["=", "+", "-", "@", "\t", "\r"]) {
  test(`a text cell that starts with ${JSON.stringify(start)} gets a leading apostrophe`, () => {
    assert.equal(Csv.safeCell(start + "SUM(A1:A9)"), "'" + start + "SUM(A1:A9)");
  });
}

test("well known formula attacks are written as text", () => {
  ['=HYPERLINK("http://bad.example","Click")', "=cmd|' /C calc'!A0", "+1+1", "-2+3", "@SUM(1,1)"].forEach((attack) => {
    assert.equal(Csv.safeCell(attack).charAt(0), "'");
  });
});

test("ordinary text is left alone", () => {
  ["Larkspur Freight", "A-1", "3 = 3", "a+b", "", "100%"].forEach((text) => assert.equal(Csv.safeCell(text), text));
});

test("a real number is written as a number, a negative one included", () => {
  assert.equal(Csv.safeCell(3), "3");
  assert.equal(Csv.safeCell(0), "0");
  assert.equal(Csv.safeCell(-2), "-2");
});

test("a number typed as text is still made safe", () => {
  assert.equal(Csv.safeCell("-2"), "'-2");
  assert.equal(Csv.safeCell("+15550100"), "'+15550100");
});

test("nothing, and numbers that are not finite, become plain text", () => {
  assert.equal(Csv.safeCell(null), "");
  assert.equal(Csv.safeCell(undefined), "");
  assert.equal(Csv.safeCell(NaN), "NaN");
  assert.equal(Csv.safeCell(-Infinity), "'-Infinity");
});

test("cells with commas, quotes or line breaks are quoted, and quotes are doubled", () => {
  assert.equal(Csv.serialize([["a,b", 'say "hi"', "two\nlines", "plain"]]), '"a,b","say ""hi""","two\nlines",plain');
});

test("a formula cell with a comma is made safe first and quoted second", () => {
  assert.equal(Csv.serialize([["=SUM(1,2)"]]), '"\'=SUM(1,2)"');
});

test("rows are joined with CRLF, which every spreadsheet reads", () => {
  assert.equal(Csv.serialize([["a", "b"], [1, 2]]), "a,b\r\n1,2");
});

test("the download has a header row and one row for each question", () => {
  const rows = rowsFor(EXAMPLE.answers, EXAMPLE.company);
  assert.equal(rows.length, 31);
  assert.deepEqual(rows[0], Report.CSV_HEADERS);
  rows.forEach((row) => assert.equal(row.length, 14));
});

test("the download's columns are fixed", () => {
  assert.deepEqual(Report.CSV_HEADERS, [
    "Company",
    "Area",
    "Area score %",
    "Area level",
    "Question",
    "Answer",
    "Points",
    "Out of",
    "Impact weight",
    "Gap rank",
    "What good looks like",
    "First step",
    "Free tool",
    "Why it ranks here",
  ]);
});

test("a row holds the area score, the answer in words, the points and the gap rank", () => {
  const rows = rowsFor(EXAMPLE.answers, EXAMPLE.company);
  const row = rows[1 + QUESTIONS.findIndex((question) => question.id === "tools-sync-failures")];
  assert.deepEqual(row.slice(0, 10), [
    "Larkspur Freight (made-up example)",
    "Tools and automation",
    47,
    "Managed",
    "How do you find out that a sync between two systems has broken?",
    "A rep complains that something is missing.",
    0,
    3,
    3,
    4,
  ]);
});

test("a Not sure row scores 0 out of 3 and has a gap rank", () => {
  const row = rowsFor(EXAMPLE.answers, "")[1 + QUESTIONS.findIndex((question) => question.id === "ai-undo")];
  assert.deepEqual(row.slice(5, 10), ["Not sure", 0, 3, 3, 2]);
});

test("a Does not apply row has no points and no gap rank", () => {
  const row = rowsFor(EXAMPLE.answers, "")[1 + QUESTIONS.findIndex((question) => question.id === "reporting-partner-payouts")];
  assert.deepEqual(row.slice(5, 10), ["Does not apply", "", "", 2, ""]);
});

test("an unanswered row says so and has no points", () => {
  const row = rowsFor([], "")[1];
  assert.deepEqual(row.slice(2, 8), ["", "", QUESTIONS[0].text, "Not answered", "", ""]);
});

test("a strong answer has points and no gap rank", () => {
  const row = rowsFor(EXAMPLE.answers, "")[1 + QUESTIONS.findIndex((question) => question.id === "tools-inventory")];
  assert.deepEqual(row.slice(6, 10), [3, 3, 1, ""]);
});

test("the free tool column holds the tool's address or nothing", () => {
  const rows = rowsFor(EXAMPLE.answers, "");
  QUESTIONS.forEach((question, index) => {
    assert.equal(rows[index + 1][12], question.tool ? TOOLS[question.tool].url : "");
  });
});

test("a gap's row ends with the reason for its rank, and a row that is not a gap has none", () => {
  const rows = rowsFor(EXAMPLE.answers, "");
  const at = (id) => rows[1 + QUESTIONS.findIndex((question) => question.id === id)];
  assert.equal(Report.CSV_HEADERS.indexOf("Why it ranks here"), 13);
  assert.equal(at("ai-written-rules")[13], "Answered at the lowest level, 0 of 3 points. Impact weight 3 of 3. Its area scores 20%.");
  assert.equal(at("ai-undo")[13], "Answered Not sure, which counts as 0 of 3 points. Impact weight 3 of 3. Its area scores 20%.");
  assert.equal(at("crm-stale-records")[13], "Answered at the second lowest level, 1 of 3 points. Impact weight 1 of 3. Its area scores 33%.");
  assert.equal(at("tools-inventory")[13], "");
  assert.equal(at("reporting-partner-payouts")[13], "");
  rowsFor([], "").slice(1).forEach((row) => assert.equal(row[13], ""));
  // A reason is there exactly when a rank is.
  rows.slice(1).forEach((row) => assert.equal(row[13] === "", row[9] === ""));
});

test("the gap ranks in the download are 1 to 19 for the example, each used once", () => {
  const ranks = rowsFor(EXAMPLE.answers, "").slice(1).map((row) => row[9]).filter((rank) => rank !== "");
  assert.deepEqual(ranks.slice().sort((a, b) => a - b), Array.from({ length: 19 }, (unused, index) => index + 1));
});

test("a company name that is a formula is neutralized in every row of the file", () => {
  const text = Csv.serialize(rowsFor(EXAMPLE.answers, '=HYPERLINK("http://bad.example","Acme")'));
  const lines = text.split("\r\n");
  assert.equal(lines.length, 31);
  lines.slice(1).forEach((line) => assert.ok(line.startsWith('"\'=HYPERLINK(""http://bad.example"",""Acme"")",'), line.slice(0, 60)));
});

for (const name of ["+15550100", "-Acme", "@acme", "=1+1"]) {
  test(`a company named ${name} cannot start a formula in the file`, () => {
    const lines = Csv.serialize(rowsFor(EXAMPLE.answers, name)).split("\r\n");
    lines.slice(1).forEach((line) => assert.ok(line.startsWith("'" + name + ","), line.slice(0, 40)));
  });
}

test("a company name with a tab or a line break in front loses it, so it cannot hide a formula from the check", () => {
  const rows = rowsFor(EXAMPLE.answers, "\t=1+1\r\n=2+2");
  assert.equal(rows[1][0], "=1+1 =2+2");
  assert.ok(Csv.serialize(rows).split("\r\n")[1].startsWith("'=1+1 =2+2,"));
});

test("no cell of the example file starts a formula once written", () => {
  const rows = rowsFor(EXAMPLE.answers, EXAMPLE.company);
  rows.forEach((row) => row.forEach((cell) => assert.doesNotMatch(Csv.safeCell(cell), /^[=+\-@\t\r]/)));
});

test("the written example file parses back to 31 lines of 14 cells", () => {
  const text = Csv.serialize(rowsFor(EXAMPLE.answers, EXAMPLE.company));
  const lines = text.split("\r\n");
  assert.equal(lines.length, 31);
  lines.forEach((line) => {
    // Count cells by walking the line and skipping quoted commas.
    let cells = 1;
    let quoted = false;
    for (const char of line) {
      if (char === '"') quoted = !quoted;
      else if (char === "," && !quoted) cells++;
    }
    assert.equal(cells, 14);
  });
});
