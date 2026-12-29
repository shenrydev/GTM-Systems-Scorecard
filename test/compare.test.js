// Tests for retake and compare: the reader for a pasted link in share.js,
// the comparison in score.js, and the "Since last time" text and CSV columns
// in report.js.
const test = require("node:test");
const assert = require("node:assert/strict");

const Share = require("../share.js");
const S = require("../score.js");
const Report = require("../report.js");
const Csv = require("../csv.js");
const { AREAS, TOOLS, QUESTIONS, EXAMPLE } = require("../questions.js");

const COUNT = QUESTIONS.length;
const PAGE = "https://shenrydev.github.io/GTM-Systems-Scorecard/";
// The earlier run the README uses for its example: the made-up company, one retake ago.
const EARLIER = "a=0110n110021123211n0x201130n00-";
const NOW = Share.encode(EXAMPLE.answers);
const all = (value) => QUESTIONS.map(() => value);
const result = (answers) => S.score(AREAS, QUESTIONS, answers);
const compare = (before, now) => S.compare(result(before), result(now));
const withOne = (base, id, value) => {
  const answers = all(base);
  answers[QUESTIONS.findIndex((question) => question.id === id)] = value;
  return answers;
};
const example = compare(Share.decodePasted(EARLIER, COUNT), EXAMPLE.answers);
const context = (comparison, company) => ({ company, tools: TOOLS, levels: S.LEVELS, answerText: S.answerText, comparison });
const ids = (entries) => entries.map((entry) => entry.question.id);

// The reader for pasted text.

test("a whole pasted link gives the same answers as the part after the #", () => {
  assert.deepEqual(Share.decodePasted(PAGE + "#" + NOW, COUNT), EXAMPLE.answers);
  assert.deepEqual(Share.decodePasted("#" + NOW, COUNT), EXAMPLE.answers);
  assert.deepEqual(Share.decodePasted(NOW, COUNT), EXAMPLE.answers);
});

test("a link from a copy on another host, on http, or opened from a file is read the same way", () => {
  [
    "http://localhost:8080/index.html",
    "https://example.com/scorecard/?x=1&y=2",
    "file:///C:/Users/someone/GTM-Systems-Scorecard/index.html",
    "HTTPS://Example.COM/",
  ].forEach((address) => assert.deepEqual(Share.decodePasted(address + "#" + NOW, COUNT), EXAMPLE.answers, address));
});

test("spaces and line breaks around a pasted link are dropped", () => {
  assert.deepEqual(Share.decodePasted("  \t" + PAGE + "#" + NOW + " \r\n", COUNT), EXAMPLE.answers);
  assert.deepEqual(Share.decodePasted("\n" + NOW + "\n", COUNT), EXAMPLE.answers);
});

test("a link copied before this feature existed still reads", () => {
  // This is the exact link the first release's tests pin for the example.
  assert.deepEqual(Share.decodePasted(PAGE + "#a=12101310022123112n1x301120n102", COUNT), EXAMPLE.answers);
  assert.deepEqual(Share.decode("#a=12101310022123112n1x301120n102", COUNT), EXAMPLE.answers);
});

for (const [name, text] of [
  ["nothing", ""],
  ["only spaces", "   "],
  ["a link with no answers part", PAGE],
  ["a link with an ordinary anchor", PAGE + "#results"],
  ["a script tag", "<script>alert(1)</script>"],
  ["a script tag where the answers go", PAGE + "#a=<script>alert(document.domain)</script>"],
  ["an image with a handler, padded to 30 characters", "#a=<img src=x onerror=alert(1)>12"],
  ["a javascript address", "javascript:alert(1)"],
  ["a javascript address in front of real answers", "javascript:alert(1)#" + NOW],
  ["a data address in front of real answers", "data:text/html,<script>alert(1)</script>#" + NOW],
  ["markup in front of real answers", '"><img src=x onerror=alert(1)>#' + NOW],
  ["an address with a space in it", "https://example.com/a b#" + NOW],
  ["an address with no scheme", "example.com/#" + NOW],
  ["two # marks", PAGE + "#x#" + NOW],
  ["a second # after the answers", PAGE + "#" + NOW + "#x"],
  ["answers followed by more text", NOW + "&x=1"],
  ["answers with a space inside", NOW.slice(0, 10) + " " + NOW.slice(10)],
  ["answers with a line break inside", NOW.slice(0, 10) + "\n" + NOW.slice(11)],
  ["31 answers", "a=" + "1".repeat(31)],
  ["29 answers", "a=" + "1".repeat(29)],
  ["a level that does not exist", "a=" + "4".repeat(30)],
  ["full width digits", "a=" + "\uff11".repeat(30)],
  ["a null character", "a=" + "1".repeat(29) + "\u0000"],
  ["percent escapes", "a=" + "%31".repeat(10)],
  ["an upper case key", "A=" + "1".repeat(30)],
  ["a prototype key", "__proto__[x]=1&constructor[prototype][y]=2"],
  ["a megabyte of text", "a=" + "1".repeat(1000000)],
  ["a megabyte of address in front of real answers", "https://example.com/" + "a".repeat(1000000) + "#" + NOW],
]) {
  test(`pasted text that is ${name} is refused whole`, () => {
    assert.equal(Share.decodePasted(text, COUNT), null);
  });
}

test("pasted values that are not text are refused", () => {
  [null, undefined, 12, {}, [], ["#" + NOW], { toString: () => NOW }, true].forEach((value) => {
    assert.equal(Share.decodePasted(value, COUNT), null);
  });
});

test("the longest pasted text that is looked at is 2048 characters", () => {
  assert.equal(Share.MAX_PASTED, 2048);
  const room = 2048 - ("https://example.com/".length + 1 + NOW.length);
  assert.deepEqual(Share.decodePasted("https://example.com/" + "a".repeat(room) + "#" + NOW, COUNT), EXAMPLE.answers);
  assert.equal(Share.decodePasted("https://example.com/" + "a".repeat(room + 1) + "#" + NOW, COUNT), null);
});

test("what the pasted reader returns is only ever the seven fixed values", () => {
  Share.decodePasted(PAGE + "#a=0123nx-0123nx-0123nx-0123nx-01", COUNT).forEach((answer) => {
    assert.ok([0, 1, 2, 3, "n", "x", null].includes(answer));
  });
});

// The comparison.

test("the same answers both times show no change anywhere", () => {
  const same = compare(EXAMPLE.answers, EXAMPLE.answers);
  assert.equal(same.overall.change, 0);
  same.areas.forEach((area) => assert.equal(area.change, 0));
  assert.deepEqual([same.up.length, same.down.length, same.closed.length, same.opened.length], [0, 0, 0, 0]);
  assert.equal(same.same, 29);
  assert.equal(same.notCompared, 1);
});

test("the example's comparison gives the figures the README states", () => {
  assert.deepEqual([example.overall.before.percent, example.overall.now.percent, example.overall.change], [29, 39, 10]);
  assert.equal(example.overall.before.level.name, "Ad hoc");
  assert.equal(example.overall.before.answered, 29);
  assert.deepEqual(example.areas.map((area) => [area.before.percent, area.now.percent, area.change]), [
    [13, 33, 20],
    [27, 40, 13],
    [60, 60, 0],
    [17, 33, 16],
    [47, 47, 0],
    [0, 20, 20],
  ]);
  assert.deepEqual([example.up.length, example.down.length, example.closed.length, example.opened.length], [9, 2, 4, 1]);
  assert.equal(example.same, 17);
  assert.equal(example.notCompared, 2);
});

test("every question lands in exactly one of up, down, same or not compared", () => {
  assert.equal(example.up.length + example.down.length + example.same + example.notCompared, COUNT);
  assert.equal(example.items.length, COUNT);
  const counts = { up: 0, down: 0, same: 0, none: 0 };
  example.items.forEach((item) => counts[item.direction]++);
  assert.deepEqual(counts, { up: 9, down: 2, same: 17, none: 2 });
});

test("the example's moved and closed questions are the ones that changed, in question order", () => {
  assert.deepEqual(ids(example.up), [
    "crm-duplicates",
    "crm-required-fields",
    "crm-stale-records",
    "routing-assignment",
    "pipeline-stage-criteria",
    "reporting-lead-source",
    "reporting-funnel",
    "tools-inventory",
    "ai-data-readiness",
  ]);
  assert.deepEqual(ids(example.down), ["pipeline-handoff", "tools-access"]);
  assert.deepEqual(ids(example.closed), ["crm-required-fields", "routing-assignment", "pipeline-stage-criteria", "reporting-lead-source"]);
  assert.deepEqual(ids(example.opened), ["pipeline-handoff"]);
});

test("an area's change is the difference of the two whole percents", () => {
  example.areas.forEach((area) => assert.equal(area.change, area.now.percent - area.before.percent));
  assert.equal(example.overall.change, example.overall.now.percent - example.overall.before.percent);
});

for (const [before, now, direction, gap] of [
  [0, 1, "up", ""],
  [0, 2, "up", "closed"],
  [1, 3, "up", "closed"],
  [2, 3, "up", ""],
  ["n", 1, "up", ""],
  ["n", 2, "up", "closed"],
  ["n", 0, "same", ""],
  [0, "n", "same", ""],
  [1, "n", "down", ""],
  [3, "n", "down", "opened"],
  [3, 2, "down", ""],
  [2, 1, "down", "opened"],
  [3, 0, "down", "opened"],
  [2, 2, "same", ""],
  [1, 1, "same", ""],
  [null, 3, "none", ""],
  [0, null, "none", ""],
  ["x", 3, "none", ""],
  [0, "x", "none", ""],
  ["x", "x", "none", ""],
  [null, null, "none", ""],
]) {
  test(`an answer that goes from ${before} to ${now} is "${direction}"${gap ? " and the gap is " + gap : ""}`, () => {
    const one = compare(withOne(2, "crm-duplicates", before), withOne(2, "crm-duplicates", now));
    assert.equal(one.items[0].direction, direction);
    assert.equal(one.items[0].gap, gap);
    assert.equal(one.up.length, direction === "up" ? 1 : 0);
    assert.equal(one.down.length, direction === "down" ? 1 : 0);
    assert.equal(one.closed.length, gap === "closed" ? 1 : 0);
    assert.equal(one.opened.length, gap === "opened" ? 1 : 0);
    assert.equal(one.notCompared, direction === "none" ? 1 : 0);
  });
}

test("a gap that is blank or marked Does not apply now is not counted as closed", () => {
  assert.equal(compare(all(0), all(null)).closed.length, 0);
  assert.equal(compare(all(0), all("x")).closed.length, 0);
  assert.equal(compare(all(0), all(3)).closed.length, COUNT);
});

test("with no score on one side the change is nothing, not a number", () => {
  const fromBlank = compare(all(null), all(2));
  assert.equal(fromBlank.overall.change, null);
  assert.equal(fromBlank.overall.before.percent, null);
  fromBlank.areas.forEach((area) => assert.equal(area.change, null));
  assert.equal(fromBlank.notCompared, COUNT);
  assert.equal(compare(all(2), all("x")).overall.change, null);
});

test("a score can fall, and the change is then below zero", () => {
  const worse = compare(all(3), all(1));
  assert.equal(worse.overall.change, -67);
  assert.equal(worse.down.length, COUNT);
  assert.equal(worse.opened.length, COUNT);
});

test("comparing does not change either result", () => {
  const before = result(Share.decodePasted(EARLIER, COUNT));
  const now = result(EXAMPLE.answers);
  const copy = JSON.stringify([before, now]);
  S.compare(before, now);
  assert.equal(JSON.stringify([before, now]), copy);
});

test("results that do not line up are not compared", () => {
  const now = result(EXAMPLE.answers);
  const short = S.score(AREAS, QUESTIONS.slice(0, 29), EXAMPLE.answers);
  [null, undefined, {}, "a=1", { items: "x" }, short].forEach((other) => {
    assert.equal(S.compare(other, now), null);
    assert.equal(S.compare(now, other), null);
  });
});

// The words.

test("a change is written as Up, Down or No change, never with a sign a spreadsheet could run", () => {
  assert.equal(Report.changeText(10), "Up 10");
  assert.equal(Report.changeText(-3), "Down 3");
  assert.equal(Report.changeText(0), "No change");
  [null, undefined, NaN, Infinity, "5", "=1+1"].forEach((value) => assert.equal(Report.changeText(value), "No score both times"));
});

test("a change with a score missing says which side has none", () => {
  assert.equal(Report.changeText(null, null, 40), "No score last time");
  assert.equal(Report.changeText(null, 40, null), "No score now");
  assert.equal(Report.changeText(null, null, null), "No score both times");
  assert.equal(Report.changeText(null, "=1+1", "40"), "No score both times");
  // One answer now, in the first area, against a full earlier run.
  const first = AREAS[0];
  const one = all(null);
  one[QUESTIONS.findIndex((question) => question.area === first.id)] = 3;
  const fewer = compare(all(2), one);
  const more = compare(one, all(2));
  const none = compare(one, one);
  const row = (comparison, index) => {
    const area = comparison.areas[index];
    return Report.changeText(area.change, area.before.percent, area.now.percent);
  };
  assert.equal(row(fewer, 0), "Up 33");
  assert.equal(row(fewer, 1), "No score now");
  assert.equal(row(more, 1), "No score last time");
  assert.equal(row(none, 1), "No score both times");
  const table = (comparison) => Report.buildSummary(result(one), context(comparison, "")).split("\n").filter((line) => line.startsWith("| " + comparison.areas[1].name + " |"));
  assert.deepEqual(table(fewer).slice(-1), ["| " + AREAS[1].name + " | 67% | No score yet | No score now |"]);
});

test("the overall line gives both scores, both levels and the change", () => {
  assert.equal(Report.overallChangeText(example), "29%, Ad hoc last time. 39%, Ad hoc now. Up 10 percentage points.");
  assert.equal(Report.overallChangeText(compare(all(3), all(1))), "100%, Engineered last time. 33%, Ad hoc now. Down 67 percentage points.");
  assert.equal(Report.overallChangeText(compare(all(2), all(2))), "67%, Measured last time. 67%, Measured now. No change.");
  assert.equal(Report.overallChangeText(compare(all(null), all(2))), "No score yet last time. 67%, Measured now.");
});

const summary = Report.buildSummary(result(EXAMPLE.answers), context(example, EXAMPLE.company));
const plain = Report.buildSummary(result(EXAMPLE.answers), context(null, EXAMPLE.company));
const since = summary.slice(summary.indexOf("### Since last time"), summary.indexOf("### Top three to fix first"));

test("without an earlier run the summary is exactly what it was before this feature", () => {
  assert.ok(!plain.includes("Since last time"));
  assert.equal(plain, Report.buildSummary(result(EXAMPLE.answers), { company: EXAMPLE.company, tools: TOOLS, levels: S.LEVELS, answerText: S.answerText }));
});

test("with an earlier run the summary gains one section and loses nothing", () => {
  assert.equal(summary.match(/^### Since last time$/gm).length, 1);
  assert.equal(summary.replace("\n" + since, "\n"), plain);
  assert.ok(summary.indexOf("### Scores by area") < summary.indexOf("### Since last time"));
});

test("the Since last time section states the overall change and the four counts", () => {
  assert.ok(since.includes("- **Overall score:** 29%, Ad hoc last time. 39%, Ad hoc now. Up 10 percentage points."));
  assert.ok(since.includes("- **Questions that moved up:** 9"));
  assert.ok(since.includes("- **Questions that moved down:** 2"));
  assert.ok(since.includes("- **Gaps closed:** 4"));
  assert.ok(since.includes("- **New gaps:** 1"));
  assert.ok(since.includes("- **Not compared:** 2. A question that was blank or marked Does not apply either time is left out."));
});

test("the Since last time section has a table of the six areas, then and now", () => {
  const rows = since.split("\n").filter((line) => line.startsWith("| "));
  assert.equal(rows.length, 8);
  assert.equal(rows[0], "| Area | Last time | Now | Change |");
  assert.equal(rows[2], "| CRM data quality | 13% | 33% | Up 20 |");
  assert.equal(rows[4], "| Pipeline and forecasting | 60% | 60% | No change |");
  assert.equal(rows[7], "| AI and agent readiness | 0% | 20% | Up 20 |");
  rows.forEach((row) => assert.equal(row.split("|").length, 6));
  assert.ok(since.includes("Changes are in percentage points."));
});

test("each moved question is listed with both answers in words", () => {
  assert.ok(
    since.includes(
      "- **How are duplicate accounts, contacts and leads handled?** (CRM data quality)\n" +
        "   - Last time: Nobody checks for duplicates.\n" +
        "   - Now: Duplicates are cleaned up by hand when someone complains."
    )
  );
  assert.ok(since.includes("   - Last time: Not sure\n   - Now: They are cleared out in a one-off cleanup every few years."));
  ["**Moved up**", "**Moved down**", "**Gaps closed**", "**New gaps**"].forEach((heading) => assert.ok(since.includes("\n" + heading + "\n"), heading));
  assert.equal(since.match(/^- \*\*.+\?\*\* \(/gm).length, 9 + 2 + 4 + 1);
});

test("a list with nothing in it is left out, and the count still says 0", () => {
  const text = Report.buildSummary(result(all(2)), context(compare(all(2), all(2))));
  assert.ok(text.includes("- **Questions that moved up:** 0"));
  assert.ok(!text.includes("**Moved up**"));
  assert.ok(!text.includes("**Gaps closed**"));
  assert.ok(!text.includes("Not compared"));
});

test("the Since last time section has no stray values, no blank runs and no long line of raw input", () => {
  assert.doesNotMatch(since, /undefined|null|NaN|\[object/);
  assert.doesNotMatch(since, /\n\n\n/);
  assert.doesNotMatch(since, /https?:|a=/);
});

test("a hostile company name is still escaped when a comparison is on, and reaches nothing in the section", () => {
  const text = Report.buildSummary(result(EXAMPLE.answers), context(example, "<img src=x onerror=alert(1)> [x](http://bad.example)"));
  assert.equal(text.split("\n")[0], "## GTM Systems Scorecard: &lt;img src=x onerror=alert(1)&gt; \\[x\\](http\\://bad.example)");
  assert.equal(text.slice(text.indexOf("### Since last time"), text.indexOf("### Top three to fix first")), since);
});

test("the 90 day plan is the same with or without an earlier run", () => {
  const scored = result(EXAMPLE.answers);
  assert.equal(
    Report.buildPlan(scored, S.plan(scored.gaps), context(example, EXAMPLE.company)),
    Report.buildPlan(scored, S.plan(scored.gaps), context(null, EXAMPLE.company))
  );
});

// The CSV.

const rows = Report.buildCsvRows(result(EXAMPLE.answers), context(example, EXAMPLE.company));
const plainRows = Report.buildCsvRows(result(EXAMPLE.answers), context(null, EXAMPLE.company));
const row = (id) => rows[QUESTIONS.findIndex((question) => question.id === id) + 1];

test("without an earlier run the CSV has its 13 columns, as before", () => {
  plainRows.forEach((cells) => assert.equal(cells.length, 13));
  assert.deepEqual(plainRows[0], Report.CSV_HEADERS);
});

test("with an earlier run the CSV gains five columns on the right and the first 13 stay the same", () => {
  assert.deepEqual(Report.CSV_SINCE_HEADERS, [
    "Area score % last time",
    "Answer last time",
    "Points last time",
    "Change since last time",
    "Gap since last time",
  ]);
  assert.equal(rows.length, 31);
  rows.forEach((cells, index) => {
    assert.equal(cells.length, 18);
    assert.deepEqual(cells.slice(0, 13), plainRows[index]);
  });
  assert.deepEqual(rows[0].slice(13), Report.CSV_SINCE_HEADERS);
});

test("a CSV row holds the earlier area score, the earlier answer in words, its points and the change", () => {
  assert.deepEqual(row("crm-duplicates").slice(13), [13, "Nobody checks for duplicates.", 0, "Up", ""]);
  assert.deepEqual(row("crm-required-fields").slice(13), [13, "A few fields are required, and people type filler to get past them.", 1, "Up", "Closed"]);
  assert.deepEqual(row("pipeline-handoff").slice(13), [60, "A handoff record with standard fields is filled in for every won deal.", 2, "Down", "New"]);
  assert.deepEqual(row("crm-ownership").slice(13, 18).slice(2), [1, "Same", ""]);
  assert.deepEqual(row("crm-stale-records").slice(13), [13, "Not sure", 0, "Up", ""]);
  assert.deepEqual(row("reporting-partner-payouts").slice(13), [17, "Does not apply", "", "Not compared", ""]);
  assert.deepEqual(row("ai-written-jobs").slice(13), [0, "Not answered", "", "Not compared", ""]);
});

test("the CSV's change column adds up to the same counts as the page", () => {
  const count = (column, word) => rows.slice(1).filter((cells) => cells[column] === word).length;
  assert.deepEqual([count(16, "Up"), count(16, "Down"), count(16, "Same"), count(16, "Not compared")], [9, 2, 17, 2]);
  assert.deepEqual([count(17, "Closed"), count(17, "New"), count(17, "")], [4, 1, 25]);
});

test("an earlier area with no score leaves its cell empty, not 0", () => {
  const blank = Report.buildCsvRows(result(all(2)), context(compare(all(null), all(2))));
  blank.slice(1).forEach((cells) => assert.deepEqual(cells.slice(13), ["", "Not answered", "", "Not compared", ""]));
});

test("no cell of the compared example file starts a formula once written, and it parses back to 31 lines of 18 cells", () => {
  const text = Csv.serialize(rows);
  const lines = text.split("\r\n");
  assert.equal(lines.length, 31);
  rows.forEach((cells) => cells.forEach((cell) => assert.doesNotMatch(Csv.safeCell(cell), /^[=+\-@\t\r]/)));
  lines.forEach((line) => {
    // Count the cells by walking the line, since a quoted cell may hold commas.
    let cells = 1;
    let quoted = false;
    for (const char of line) {
      if (char === '"') quoted = !quoted;
      else if (char === "," && !quoted) cells++;
    }
    assert.equal(cells, 18);
  });
});

test("the modules that compare have no DOM and no network in them", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  ["score.js", "share.js", "report.js"].forEach((name) => {
    const source = fs.readFileSync(path.join(__dirname, "..", name), "utf8");
    assert.doesNotMatch(source, /\bdocument\b|\bwindow\b|\bnavigator\b|\blocation\b|fetch\s*\(|XMLHttpRequest|localStorage|sessionStorage/, name);
  });
});
