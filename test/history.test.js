// Tests for the history of runs: three or more saved links set in a row by
// trend() in score.js, and the table and summary built from them in report.js.
const test = require("node:test");
const assert = require("node:assert/strict");

const Share = require("../share.js");
const Report = require("../report.js");
const S = require("../score.js");
const { AREAS, TOOLS, QUESTIONS, EXAMPLE } = require("../questions.js");

const COUNT = QUESTIONS.length;
const TEXT = EXAMPLE.runs.map((run) => run[0] + " " + run[1]).join("\n");
const readRuns = (text) => Share.decodeLines(text, COUNT, S.MIN_RUNS, S.MAX_RUNS);
const example = S.trend(AREAS, QUESTIONS, readRuns(TEXT).runs);
const context = (company) => ({ company, tools: TOOLS, levels: S.LEVELS, answerText: S.answerText });
const all = (value) => QUESTIONS.map(() => value);

test("the four made-up runs are named, well formed, and the last is the example", () => {
  assert.equal(EXAMPLE.runs.length, 4);
  EXAMPLE.runs.forEach((run) => {
    assert.match(run[0], /^Q[1-4]$/);
    assert.match(run[1], /^a=[0-3nx-]{30}$/);
  });
  assert.equal(EXAMPLE.runs[3][1], Share.encode(EXAMPLE.answers));
  // The second is the earlier run the comparison example uses.
  assert.equal(EXAMPLE.runs[1][1], "a=0110n110021123211n0x201130n00-");
});

test("a history takes three to twelve runs and nothing else", () => {
  assert.deepEqual([S.MIN_RUNS, S.MAX_RUNS], [3, 12]);
  const run = { label: "", answers: EXAMPLE.answers };
  [undefined, null, "runs", {}, [], [run], [run, run], Array(13).fill(run)].forEach((runs) => assert.equal(S.trend(AREAS, QUESTIONS, runs), null));
  assert.equal(S.trend(AREAS, QUESTIONS, [run, run, run]).runs.length, 3);
  assert.equal(S.trend(AREAS, QUESTIONS, Array(12).fill(run)).runs.length, 12);
  assert.equal(readRuns(EXAMPLE.runs.slice(0, 2).map((item) => item[1]).join("\n")).error, "few");
  assert.equal(readRuns(Array(13).fill(EXAMPLE.runs[0][1]).join("\n")).error, "many");
});

test("the made-up runs give the overall score and each area score in every run, in the order pasted", () => {
  assert.deepEqual(example.runs.map((run) => run.label), ["Q1", "Q2", "Q3", "Q4"]);
  assert.deepEqual(example.overall.percents, [19, 29, 34, 39]);
  assert.deepEqual(example.runs.map((run) => run.overall.percent), [19, 29, 34, 39]);
  assert.deepEqual(example.runs.map((run) => run.overall.answered), [29, 29, 30, 30]);
  assert.deepEqual(example.runs.map((run) => run.gaps), [24, 22, 21, 19]);
  assert.deepEqual(example.areas.map((area) => [area.id, area.percents]), [
    ["crm", [7, 13, 27, 33]],
    ["routing", [13, 27, 33, 40]],
    ["pipeline", [47, 60, 67, 60]],
    ["reporting", [8, 17, 25, 33]],
    ["tools", [33, 47, 47, 47]],
    ["ai", [0, 0, 7, 20]],
  ]);
  assert.deepEqual([example.overall.name, example.overall.short], ["Overall", "Overall"]);
  example.areas.forEach((area, index) => assert.deepEqual([area.name, area.short], [AREAS[index].name, AREAS[index].short]));
});

test("every figure in a history is the one scoring a run on its own gives", () => {
  EXAMPLE.runs.forEach((run, position) => {
    const alone = S.score(AREAS, QUESTIONS, Share.decode(run[1], COUNT));
    assert.equal(example.overall.percents[position], alone.overall.percent);
    alone.areas.forEach((area, index) => assert.equal(example.areas[index].percents[position], area.percent));
    assert.equal(example.runs[position].gaps, alone.gaps.length);
  });
});

test("a change is the last run minus the first, in percentage points", () => {
  assert.equal(example.overall.change, 20);
  assert.deepEqual(example.areas.map((area) => area.change), [26, 27, 13, 25, 14, 20]);
  const down = S.trend(AREAS, QUESTIONS, [all(3), all(2), all(1)].map((answers) => ({ label: "", answers })));
  assert.deepEqual(down.overall.percents, [100, 67, 33]);
  assert.equal(down.overall.change, -67);
});

test("the gaps closed and opened are between the first run and the last, whatever happened in between", () => {
  assert.deepEqual(example.ends.closed.map((entry) => entry.question.id), [
    "crm-required-fields",
    "routing-assignment",
    "routing-existing-accounts",
    "pipeline-stage-criteria",
    "pipeline-forecast-method",
    "reporting-lead-source",
  ]);
  assert.deepEqual(example.ends.opened.map((entry) => entry.question.id), ["pipeline-handoff"]);
  assert.equal(example.ends.notCompared, 2);
  // The same as comparing those two runs directly.
  const first = S.score(AREAS, QUESTIONS, Share.decode(EXAMPLE.runs[0][1], COUNT));
  const last = S.score(AREAS, QUESTIONS, Share.decode(EXAMPLE.runs[3][1], COUNT));
  assert.deepEqual(example.ends, S.compare(first, last));
  // A gap that closed in the middle and opened again is neither.
  const there = S.trend(AREAS, QUESTIONS, [all(0), all(3), all(0)].map((answers) => ({ label: "", answers })));
  assert.deepEqual([there.ends.closed.length, there.ends.opened.length, there.overall.change], [0, 0, 0]);
});

test("a run with no score in an area breaks that line and leaves the change out", () => {
  const partial = QUESTIONS.map((question) => (question.area === "crm" ? null : 2));
  const set = S.trend(AREAS, QUESTIONS, [partial, all(1), all(2)].map((answers) => ({ label: "", answers })));
  assert.deepEqual(set.areas[0].percents, [null, 33, 67]);
  assert.equal(set.areas[0].change, null);
  assert.equal(set.areas[1].change, 0);
  const ends = S.trend(AREAS, QUESTIONS, [all(1), all("x"), all(2)].map((answers) => ({ label: "", answers })));
  assert.deepEqual(ends.overall.percents, [33, null, 67]);
  assert.equal(ends.overall.change, 34);
});

test("a run with no name is called by its place, and odd answers count as blank", () => {
  const set = S.trend(AREAS, QUESTIONS, [{ answers: all(1) }, { label: 7, answers: "junk" }, null]);
  assert.deepEqual(set.runs.map((run) => run.label), ["Run 1", "Run 2", "Run 3"]);
  assert.deepEqual(set.overall.percents, [33, null, null]);
});

test("the names of the runs are kept in a plain list, never used as a key", () => {
  const set = S.trend(AREAS, QUESTIONS, ["__proto__", "constructor", "toString"].map((label) => ({ label, answers: all(1) })));
  assert.deepEqual(set.runs.map((run) => run.label), ["__proto__", "constructor", "toString"]);
  assert.equal(({}).polluted, undefined);
});

test("links with efforts and owners, whole links and old links all work as runs", () => {
  const url = "https://shenrydev.github.io/GTM-Systems-Scorecard/#";
  const withNotes = EXAMPLE.runs[3][1] + "&e=---l----s------s-s---m---lm-s-";
  const read = readRuns("2026-03 " + url + EXAMPLE.runs[0][1] + "\r\n" + EXAMPLE.runs[1][1] + "\r\n\r\nlatest " + withNotes);
  assert.deepEqual(read.runs.map((run) => run.label), ["2026-03", "", "latest"]);
  const set = S.trend(AREAS, QUESTIONS, read.runs);
  assert.deepEqual(set.overall.percents, [19, 29, 39]);
  assert.deepEqual(set.runs.map((run) => run.label), ["2026-03", "Run 2", "latest"]);
});

test("the first line gives the first and last overall score and the change", () => {
  assert.equal(Report.trendOverallText(example), "4 runs. Overall score: 19%, Ad hoc in the first run. 39%, Ad hoc in the last. Up 20 percentage points.");
  const flat = S.trend(AREAS, QUESTIONS, [all(2), all(1), all(2)].map((answers) => ({ label: "", answers })));
  assert.equal(Report.trendOverallText(flat), "3 runs. Overall score: 67%, Measured in the first run. 67%, Measured in the last. No change.");
  const none = S.trend(AREAS, QUESTIONS, [all("x"), all(1), all(2)].map((answers) => ({ label: "", answers })));
  assert.equal(Report.trendOverallText(none), "3 runs. Overall score: No score yet in the first run. 67%, Measured in the last.");
});

test("the table has a header, a row for each run and a last row of changes", () => {
  assert.deepEqual(Report.trendRows(example), [
    ["Run", "Overall", "CRM data", "Routing", "Pipeline", "Reporting", "Tools", "AI readiness"],
    ["Q1", "19%", "7%", "13%", "47%", "8%", "33%", "0%"],
    ["Q2", "29%", "13%", "27%", "60%", "17%", "47%", "0%"],
    ["Q3", "34%", "27%", "33%", "67%", "25%", "47%", "7%"],
    ["Q4", "39%", "33%", "40%", "60%", "33%", "47%", "20%"],
    ["Change, first to last", "Up 20", "Up 26", "Up 27", "Up 13", "Up 25", "Up 14", "Up 20"],
  ]);
  const partial = QUESTIONS.map((question) => (question.area === "crm" ? null : 2));
  const rows = Report.trendRows(S.trend(AREAS, QUESTIONS, [partial, all(2), all(1)].map((answers) => ({ label: "", answers }))));
  assert.deepEqual(rows[1].slice(0, 3), ["Run 1", "67%", "No score yet"]);
  assert.deepEqual(rows[4].slice(0, 4), ["Change, first to last", "Down 34", "No score last time", "Down 34"]);
});

const summary = Report.buildTrendSummary(example, context(EXAMPLE.company));

test("the summary of the made-up runs has the table, the changes and both lists of gaps", () => {
  const lines = summary.split("\n");
  assert.equal(lines[0], "## GTM Systems Scorecard, history of runs: Larkspur Freight (made-up example)");
  assert.ok(summary.includes("\n" + Report.DISCLAIMER + "\n"));
  assert.ok(summary.includes("- **Runs:** 4\n- **Overall score:** 19%, Ad hoc in the first run. 39%, Ad hoc in the last. Up 20 percentage points.\n"));
  assert.ok(summary.includes("- **Gaps closed between the first run and the last:** 6\n- **Gaps opened between the first run and the last:** 1\n"));
  assert.ok(
    summary.includes(
      "| Run | Overall | CRM data | Routing | Pipeline | Reporting | Tools | AI readiness |\n| --- | --- | --- | --- | --- | --- | --- | --- |\n| Q1 | 19% | 7% | 13% | 47% | 8% | 33% | 0% |\n"
    )
  );
  assert.ok(summary.includes("| Change, first to last | Up 20 | Up 26 | Up 27 | Up 13 | Up 25 | Up 14 | Up 20 |\n\n" + Report.TREND_NOTE + "\n"));
  assert.ok(summary.includes("### Gaps closed between the first run and the last\n\n- **"));
  assert.ok(
    summary.includes(
      "### Gaps opened between the first run and the last\n\n- **What happens between a deal being won and the customer being looked after?** (Pipeline and forecasting)\n   - First run: "
    )
  );
  assert.equal(summary.match(/ {3}- First run: /g).length, 7);
  assert.equal(summary.match(/ {3}- Last run: /g).length, 7);
  assert.ok(summary.endsWith("2 questions were not compared. A question that was blank or marked Does not apply either time is left out.\n"));
  assert.doesNotMatch(summary, /undefined|null|NaN|\[object|\n\n\n|a=/);
  // Every table row has the same number of cells.
  lines.filter((line) => line.startsWith("|")).forEach((line) => assert.equal(line.split(" | ").length, 8, line));
});

test("a history where no gap closed or opened says None under each heading", () => {
  const flat = S.trend(AREAS, QUESTIONS, [all(2), all(3), all(2)].map((answers) => ({ label: "", answers })));
  const text = Report.buildTrendSummary(flat, context(""));
  assert.equal(text.split("\n")[0], "## GTM Systems Scorecard, history of runs");
  assert.equal(text.match(/\nNone\.\n/g).length, 2);
  assert.doesNotMatch(text, /not compared/);
});

test("a hostile run name is escaped in the summary and cannot break the table", () => {
  const names = ['=HYPERLINK("http://bad.example")', "<img src=x onerror=alert(1)>", "a | b | c", "[x](javascript:alert(1))", "bob@evil.example"];
  const set = S.trend(AREAS, QUESTIONS, names.map((label, index) => ({ label, answers: all(index % 4) })));
  const text = Report.buildTrendSummary(set, context("<b>Co</b>"));
  assert.equal(text.split("\n")[0], "## GTM Systems Scorecard, history of runs: &lt;b&gt;Co&lt;/b&gt;");
  assert.ok(text.includes('| =HYPERLINK("http\\://bad.example") | 0% |'));
  assert.ok(text.includes("| &lt;img src=x onerror=alert(1)&gt; | 33% |"));
  assert.ok(text.includes("| a \\| b \\| c | 67% |"));
  assert.ok(text.includes("| \\[x\\](javascript:alert(1)) | 100% |"));
  assert.ok(text.includes("| bob@<!-- -->evil.example | 0% |"));
  assert.doesNotMatch(text, /<img|<b>|[^\\]\[x\]|[A-Za-z0-9]@[A-Za-z0-9]/);
  text.split("\n").filter((line) => line.startsWith("|")).forEach((line) => assert.equal(line.replace(/\\\|/g, "").split("|").length, 10, line));
});

test("trend has no DOM and no network in it", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  ["score.js", "report.js"].forEach((name) => {
    const source = fs.readFileSync(path.join(__dirname, "..", name), "utf8");
    assert.doesNotMatch(source, /\bdocument\b|\bwindow\b|\bnavigator\b|\blocation\b|fetch\s*\(|XMLHttpRequest|localStorage|sessionStorage/, name);
  });
});
