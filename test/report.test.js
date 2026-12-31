// Tests for the Markdown summary and the 90 day plan in report.js.
const test = require("node:test");
const assert = require("node:assert/strict");

const Report = require("../report.js");
const S = require("../score.js");
const { AREAS, TOOLS, QUESTIONS, EXAMPLE } = require("../questions.js");

const context = (company) => ({ company, tools: TOOLS, levels: S.LEVELS, answerText: S.answerText });
const result = (answers) => S.score(AREAS, QUESTIONS, answers);
const summary = (answers, company) => Report.buildSummary(result(answers), context(company));
const plan = (answers, company) => {
  const scored = result(answers);
  return Report.buildPlan(scored, S.plan(scored.gaps), context(company));
};
const all = (value) => QUESTIONS.map(() => value);
const example = summary(EXAMPLE.answers, EXAMPLE.company);
const examplePlan = plan(EXAMPLE.answers, EXAMPLE.company);
const section = (text, heading) => {
  const start = text.indexOf("### " + heading);
  assert.ok(start >= 0, `no section called ${heading}`);
  const end = text.indexOf("\n### ", start + 1);
  return text.slice(start, end === -1 ? undefined : end);
};

test("the summary starts with the title and the company", () => {
  assert.equal(example.split("\n")[0], "## GTM Systems Scorecard: Larkspur Freight (made-up example)");
});

test("with no company the title stands alone", () => {
  assert.equal(summary(EXAMPLE.answers, "").split("\n")[0], "## GTM Systems Scorecard");
  assert.equal(summary(EXAMPLE.answers, "   ").split("\n")[0], "## GTM Systems Scorecard");
  assert.equal(summary(EXAMPLE.answers, undefined).split("\n")[0], "## GTM Systems Scorecard");
});

test("the summary says it is a self-assessment and not a benchmark", () => {
  assert.match(example, /This is a self-assessment built from the answers given\. It is not a benchmark against other companies\./);
});

test("the example summary gives the overall score and how many questions were answered", () => {
  assert.match(example, /- \*\*Overall score:\*\* 39%, Ad hoc\n/);
  assert.match(example, /- \*\*Questions answered:\*\* 30 of 30\n/);
});

test("the example summary counts the Not sure answers and says not knowing is a finding", () => {
  assert.match(example, /- \*\*Answered Not sure:\*\* 2\. Not knowing is itself a finding\./);
});

test("the example summary counts the Does not apply answers", () => {
  assert.match(example, /- \*\*Answered Does not apply:\*\* 1\. Left out of the score\./);
});

test("the Not sure and Does not apply lines are left out when there are none", () => {
  const text = summary(all(2), "");
  assert.doesNotMatch(text, /Answered Not sure|Answered Does not apply/);
});

test("the example summary has a table of the six area scores", () => {
  const lines = section(example, "Scores by area").split("\n").filter((line) => line.startsWith("|"));
  assert.deepEqual(lines, [
    "| Area | Score | Level | Answered |",
    "| --- | --- | --- | --- |",
    "| CRM data quality | 33% | Ad hoc | 5 of 5 |",
    "| Lead routing and speed to lead | 40% | Managed | 5 of 5 |",
    "| Pipeline and forecasting | 60% | Managed | 5 of 5 |",
    "| Reporting and attribution | 33% | Ad hoc | 5 of 5 |",
    "| Tools and automation | 47% | Managed | 5 of 5 |",
    "| AI and agent readiness | 20% | Ad hoc | 5 of 5 |",
  ]);
});

test("an area with no answers shows no score, not 0%", () => {
  const text = summary([1, 2], "");
  assert.match(text, /\| Lead routing and speed to lead \| No score yet \|  \| 0 of 5 \|/);
  assert.match(text, /\| CRM data quality \| 50% \| Managed \| 2 of 5 \|/);
});

test("the example's top three are written out in full, in rank order", () => {
  const top = section(example, "Top three to fix first");
  const heads = top.split("\n").filter((line) => /^\d+\. /.test(line));
  assert.deepEqual(heads, [
    "1. **Is there a written rule for what an AI agent or an automation may read and change?** (AI and agent readiness)",
    "2. **Can a change made by an agent or a bulk automation be undone?** (AI and agent readiness)",
    "3. **Does a person approve what an agent does before it reaches a customer or changes a deal?** (AI and agent readiness)",
  ]);
  assert.equal(top.match(/ {3}- Why it ranks here: /g).length, 3);
  assert.equal(top.match(/ {3}- Now: /g).length, 3);
  assert.equal(top.match(/ {3}- What good looks like: /g).length, 3);
  assert.equal(top.match(/ {3}- First step: /g).length, 3);
});

test("a top gap shows the answer that was picked", () => {
  const top = section(example, "Top three to fix first");
  assert.match(top, /- Now: There is no rule\./);
  assert.match(top, /- Now: Not sure\n/);
});

test("a gap with a free tool links it, and a gap without one has no link", () => {
  const top = section(example, "Top three to fix first");
  assert.equal(top.match(/- Free tool: \[Agent Guardrail Starter\]\(https:\/\/seankhenry\.com\/tools\/agent-guardrail-starter\)/g).length, 3);
  assert.equal(top.match(/Free tool/g).length, 3);
  const none = summary(QUESTIONS.map((question) => (question.id === "tools-sync-failures" ? 0 : null)), "");
  assert.match(none, /1\. \*\*How do you find out that a sync between two systems has broken\?\*\*/);
  assert.doesNotMatch(none, /Free tool/);
});

test("each of the top three says why it ranks where it does, from the answer, the weight and the area score", () => {
  const why = section(example, "Top three to fix first").split("\n").filter((line) => line.startsWith("   - Why it ranks here: "));
  assert.deepEqual(why, [
    "   - Why it ranks here: Answered at the lowest level, 0 of 3 points. Impact weight 3 of 3. Its area scores 20%.",
    "   - Why it ranks here: Answered Not sure, which counts as 0 of 3 points. Impact weight 3 of 3. Its area scores 20%.",
    "   - Why it ranks here: Answered at the lowest level, 0 of 3 points. Impact weight 3 of 3. Its area scores 20%.",
  ]);
});

test("the reason for a rank is built from the scoring's own numbers and claims nothing else", () => {
  const scored = result(EXAMPLE.answers);
  scored.gaps.forEach((gap) => {
    const reason = Report.rankReason(gap);
    assert.match(reason, /^Answered (at the lowest level, 0|Not sure, which counts as 0|at the second lowest level, 1) of 3 points\. Impact weight [123] of 3\. Its area scores \d{1,3}%\.$/);
    assert.ok(reason.includes("Impact weight " + gap.question.weight + " of 3."));
    assert.ok(reason.includes("Its area scores " + gap.area.percent + "%."));
    assert.equal(/Not sure/.test(reason), gap.notSure);
    // No size of effect, no money, no time and no comparison with anyone else.
    assert.doesNotMatch(reason, /revenue|faster|slower|save|cost|\$|hours|days|average|benchmark|typical|industry|x more|times/i);
  });
  // A gap handed over without its area still gets the first two parts.
  assert.equal(Report.rankReason({ notSure: false, points: 1, question: { weight: 2 } }), "Answered at the second lowest level, 1 of 3 points. Impact weight 2 of 3.");
});

test("every gap in the plan's three blocks says why it ranks where it does", () => {
  ["Days 1 to 30", "Days 31 to 60", "Days 61 to 90"].forEach((name) => {
    assert.equal(section(examplePlan, name).match(/ {3}- Why it ranks here: Answered /g).length, 3);
  });
});

test("the rest of the example's gaps run from 4 to 19 with a first step each", () => {
  const rest = section(example, "The rest of your gaps, in order").split("\n").filter((line) => /^\d+\. /.test(line));
  assert.equal(rest.length, 16);
  rest.forEach((line, index) => {
    assert.ok(line.startsWith(index + 4 + ". **"));
    assert.match(line, /\. First step: .+\.$/);
  });
});

test("the summary states the ranking rule when there are gaps", () => {
  assert.match(example, /Ranked by lowest score first \(Not sure counts as 0\), then by the impact weight of the question, then by the lower area score, then by the order of the questions\./);
  assert.doesNotMatch(summary(all(3), ""), /Ranked by/);
});

test("the example's strong points are listed with the level they reached", () => {
  const strong = section(example, "What is already strong").split("\n").filter((line) => line.startsWith("- "));
  assert.equal(strong.length, 3);
  assert.equal(
    strong[0],
    "- **How does a new inbound lead get to a rep?** Leads are assigned automatically, the rules are written and versioned, and each assignment records the rule that made it."
  );
});

test("the summary ends with the four levels and their cut-offs", () => {
  const levels = section(example, "The levels").split("\n").filter((line) => line.startsWith("- "));
  assert.deepEqual(levels.map((line) => line.slice(0, line.indexOf("%. ") + 2)), [
    "- **Ad hoc:** 0% to 39%.",
    "- **Managed:** 40% to 64%.",
    "- **Measured:** 65% to 84%.",
    "- **Engineered:** 85% to 100%.",
  ]);
});

test("with no gaps the summary says so and has no rest of the gaps section", () => {
  const text = summary(all(3), "");
  assert.match(text, /### Top three to fix first\n\nNo gaps yet\./);
  assert.doesNotMatch(text, /The rest of your gaps/);
});

test("with nothing at the top level the summary says so", () => {
  assert.match(summary(all(2), ""), /### What is already strong\n\nNo question is at the top level yet\./);
});

test("with no answers the summary still reads cleanly", () => {
  const text = summary([], "");
  assert.match(text, /- \*\*Overall score:\*\* No score yet\n/);
  assert.match(text, /- \*\*Questions answered:\*\* 0 of 30\n/);
  assert.doesNotMatch(text, /null|undefined|NaN/);
});

test("the example summary has no stray values and no blank runs", () => {
  assert.doesNotMatch(example, /null|undefined|NaN|\[object/);
  assert.doesNotMatch(example, /\n{3,}/);
  assert.ok(example.endsWith("\n"));
});

test("nothing in the example needed escaping, so it reads as written", () => {
  assert.doesNotMatch(example, /\\/);
  assert.doesNotMatch(examplePlan, /\\/);
});

test("the only links in the example summary and plan are the tool pages", () => {
  const allowed = Object.keys(TOOLS).map((id) => TOOLS[id].url);
  [example, examplePlan].forEach((text) => {
    const found = text.match(/https?:\/\/[^\s)]+/g) || [];
    assert.ok(found.length > 0);
    found.forEach((url) => assert.ok(allowed.includes(url), url));
  });
});

test("the plan starts with its title, the company and the overall score", () => {
  const lines = examplePlan.split("\n");
  assert.equal(lines[0], "## 90 day plan from the GTM Systems Scorecard: Larkspur Freight (made-up example)");
  assert.equal(lines[2], "Built from 30 of 30 questions answered. Overall score: 39%, Ad hoc.");
});

test("the example plan has three blocks of three gaps and the rest after day 90", () => {
  const heads = examplePlan.split("\n").filter((line) => line.startsWith("### "));
  assert.deepEqual(heads, ["### Days 1 to 30", "### Days 31 to 60", "### Days 61 to 90", "### After day 90"]);
  const ranks = (name) => section(examplePlan, name).split("\n").filter((line) => /^\d+\. /.test(line)).map((line) => parseInt(line, 10));
  assert.deepEqual(ranks("Days 1 to 30"), [1, 2, 3]);
  assert.deepEqual(ranks("Days 31 to 60"), [4, 5, 6]);
  assert.deepEqual(ranks("Days 61 to 90"), [7, 8, 9]);
  assert.deepEqual(ranks("After day 90"), [10, 11, 12, 13, 14, 15, 16, 17, 18, 19]);
});

test("every gap in a plan block has its answer, what good looks like and a first step", () => {
  ["Days 1 to 30", "Days 31 to 60", "Days 61 to 90"].forEach((name) => {
    const block = section(examplePlan, name);
    assert.equal(block.match(/ {3}- Now: /g).length, 3);
    assert.equal(block.match(/ {3}- What good looks like: /g).length, 3);
    assert.equal(block.match(/ {3}- First step: /g).length, 3);
  });
});

test("the plan's first block matches the summary's top three", () => {
  const heads = (text) => text.split("\n").filter((line) => /^[123]\. \*\*/.test(line));
  assert.deepEqual(heads(section(examplePlan, "Days 1 to 30")), heads(section(example, "Top three to fix first")));
});

test("the plan states the ranking rule and that it is a self-assessment", () => {
  assert.match(examplePlan, /Each block takes the next three gaps\. Ranked by lowest score first/);
  assert.match(examplePlan, /It is not a benchmark against other companies\./);
});

test("a plan with four gaps has two blocks and nothing after day 90", () => {
  const answers = all(3);
  [0, 7, 14, 21].forEach((index) => (answers[index] = 0));
  const heads = plan(answers, "").split("\n").filter((line) => line.startsWith("### "));
  assert.deepEqual(heads, ["### Days 1 to 30", "### Days 31 to 60"]);
});

test("a plan with no gaps says so and has no blocks", () => {
  const text = plan(all(3), "Acme");
  assert.match(text, /No gaps yet\./);
  assert.doesNotMatch(text, /### /);
});

test("a company name is cleaned: line breaks become spaces and it is cut at 80 characters", () => {
  assert.equal(Report.cleanCompany("  Acme\r\n\tFreight  "), "Acme Freight");
  assert.equal(Report.cleanCompany("A".repeat(200)).length, 80);
  assert.equal(Report.MAX_COMPANY, 80);
});

test("a company name that is not text counts as no name", () => {
  [null, undefined, 12, {}, ["Acme"]].forEach((value) => assert.equal(Report.cleanCompany(value), ""));
});

test("Markdown in a company name is escaped in the summary title", () => {
  const first = summary(EXAMPLE.answers, "**Acme** [click](http://bad.example) `x` | y # z").split("\n")[0];
  assert.equal(first, "## GTM Systems Scorecard: \\*\\*Acme\\*\\* \\[click\\](http\\://bad.example) \\`x\\` \\| y \\# z");
});

test("HTML in a company name becomes entities", () => {
  const first = summary(EXAMPLE.answers, '<img src=x onerror="alert(1)"> & Sons').split("\n")[0];
  assert.equal(first, '## GTM Systems Scorecard: &lt;img src=x onerror="alert(1)"&gt; &amp; Sons');
});

test("a company name cannot start a new line, a heading or a table row", () => {
  const text = summary(EXAMPLE.answers, "Acme\n# Heading\n| a | b |\n- item");
  assert.equal(text.split("\n")[0], "## GTM Systems Scorecard: Acme \\# Heading \\| a \\| b \\| - item");
  assert.equal(text.split("\n").length, example.split("\n").length);
});

test("a bare web address in a company name does not become a link", () => {
  const first = summary(EXAMPLE.answers, "www.bad.example https://bad.example mailto:a@bad.example").split("\n")[0];
  assert.doesNotMatch(first, /www\.bad|https:\/\/|mailto:a/);
});

test("a company name cut at 80 characters never ends in half of a character", () => {
  // An emoji is two code units. With 79 letters in front, the cut falls between them.
  const emoji = String.fromCodePoint(0x1f680);
  const cutName = Report.cleanCompany("A".repeat(79) + emoji + "tail");
  assert.equal(cutName, "A".repeat(79));
  assert.doesNotMatch(cutName, /[\ud800-\udbff]$/);
  // An emoji that fits whole is kept whole.
  assert.equal(Report.cleanCompany("A".repeat(78) + emoji + "tail"), "A".repeat(78) + emoji);
  // No output carries a lone half: the summary title, the plan title and the CSV cell.
  const lone = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;
  const name = "A".repeat(79) + emoji + emoji;
  assert.doesNotMatch(summary(EXAMPLE.answers, name).split("\n")[0], lone);
  assert.doesNotMatch(plan(EXAMPLE.answers, name).split("\n")[0], lone);
  assert.doesNotMatch(Report.buildCsvRows(result(EXAMPLE.answers), context(name))[1][0], lone);
});

test("a bare email address in a company name does not become a mail link", () => {
  assert.equal(Report.escapeMarkdown("bob@evil.example"), "bob@<!-- -->evil.example");
  const first = summary(EXAMPLE.answers, "bob@evil.example").split("\n")[0];
  assert.equal(first, "## GTM Systems Scorecard: bob@<!-- -->evil.example");
  assert.doesNotMatch(first, /[A-Za-z0-9]@[A-Za-z0-9]/);
  assert.doesNotMatch(plan(EXAMPLE.answers, "Ask bob@evil.example").split("\n")[0], /[A-Za-z0-9]@[A-Za-z0-9]/);
});

test("a backslash in a company name is escaped first, so it cannot undo another escape", () => {
  assert.equal(Report.escapeMarkdown("\\*bold\\*"), "\\\\\\*bold\\\\\\*");
});

test("the same escaping protects the plan's title", () => {
  const first = plan(EXAMPLE.answers, "[x](javascript:alert(1))").split("\n")[0];
  assert.equal(first, "## 90 day plan from the GTM Systems Scorecard: \\[x\\](javascript:alert(1))");
});

test("a company name changes the title line and nothing else", () => {
  const withName = summary(EXAMPLE.answers, "Acme").split("\n").slice(1);
  const without = summary(EXAMPLE.answers, "").split("\n").slice(1);
  assert.deepEqual(withName, without);
});

test("a tool id that is not in the list adds no link", () => {
  const scored = result(all(0));
  const text = Report.buildSummary(scored, { company: "", tools: {}, levels: S.LEVELS, answerText: S.answerText });
  assert.doesNotMatch(text, /Free tool|https?:/);
  const odd = Report.buildSummary(scored, { company: "", tools: Object.create({ "crm-dedupe-auditor": { name: "x", url: "http://bad.example" } }), levels: S.LEVELS, answerText: S.answerText });
  assert.doesNotMatch(odd, /bad\.example/);
});

test("the module has no DOM and no network in it", () => {
  const source = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "report.js"), "utf8");
  assert.doesNotMatch(source, /document|window|navigator|location|fetch|XMLHttpRequest/);
});

test("an @ before a letter or a digit of any script, not only an unaccented one, cannot become a mention in the Markdown", () => {
  assert.equal(Report.escapeMarkdown("ask @\u00e9mile about it"), "ask @<!-- -->\u00e9mile about it");
  assert.equal(Report.escapeMarkdown("@\u03a9mega and odette@\u00e9cole.example"), "@<!-- -->\u03a9mega and odette@<!-- -->\u00e9cole.example");
  assert.equal(Report.escapeMarkdown("cc @\u043e\u043b\u044c\u0433\u0430 and @\u0663abc"), "cc @<!-- -->\u043e\u043b\u044c\u0433\u0430 and @<!-- -->\u0663abc");
  // An @ before a space or a mark is still left as it is.
  assert.equal(Report.escapeMarkdown("5 @ 10, @"), "5 @ 10, @");
});
