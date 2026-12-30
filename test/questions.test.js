// Checks the shape of the content in questions.js, so an edit to the wording
// cannot quietly break the scoring, the links or the house rules.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { AREAS, TOOLS, QUESTIONS, EXAMPLE } = require("../questions.js");
const source = fs.readFileSync(path.join(__dirname, "..", "questions.js"), "utf8");

// The only addresses a gap may link to.
const ALLOWED_TOOL_URLS = [
  "https://seankhenry.com/tools/speed-to-lead-calculator",
  "https://seankhenry.com/tools/crm-dedupe-auditor",
  "https://seankhenry.com/tools/rev-share-payout-calculator",
  "https://seankhenry.com/tools/dedupe-cli",
  "https://seankhenry.com/tools/gtm-agent-skills",
  "https://seankhenry.com/tools/gtm-mcp-server",
  "https://seankhenry.com/tools/revops-plugin",
  "https://seankhenry.com/tools/awesome-gtm-engineering",
  "https://seankhenry.com/tools/agent-guardrail-starter",
];

// Every piece of text a person reads, with where it came from.
const texts = [];
AREAS.forEach((area) => texts.push([`area ${area.id}`, area.name], [`area ${area.id} short`, area.short]));
QUESTIONS.forEach((question) => {
  texts.push([`${question.id} text`, question.text], [`${question.id} good`, question.good], [`${question.id} step`, question.step]);
  question.levels.forEach((level, index) => texts.push([`${question.id} level ${index}`, level]));
});
Object.keys(TOOLS).forEach((id) => texts.push([`tool ${id}`, TOOLS[id].name]));
texts.push(["example company", EXAMPLE.company]);
EXAMPLE.people.forEach((person, index) => texts.push(["example person " + (index + 1), person[0]]));

test("there are six areas, in the stated order", () => {
  assert.deepEqual(
    AREAS.map((area) => area.name),
    [
      "CRM data quality",
      "Lead routing and speed to lead",
      "Pipeline and forecasting",
      "Reporting and attribution",
      "Tools and automation",
      "AI and agent readiness",
    ]
  );
});

test("every area has a unique id, a name and a short name", () => {
  const ids = AREAS.map((area) => area.id);
  assert.equal(new Set(ids).size, 6);
  AREAS.forEach((area) => {
    assert.match(area.id, /^[a-z]+$/);
    assert.ok(area.name.length > 0);
    assert.ok(area.short.length > 0 && area.short.length <= 14, `${area.id} short name must fit beside a bar`);
  });
});

test("there are 30 questions", () => {
  assert.equal(QUESTIONS.length, 30);
});

for (const area of AREAS) {
  test(`${area.name} has five questions, kept together`, () => {
    const positions = QUESTIONS.map((question, index) => (question.area === area.id ? index : -1)).filter((index) => index >= 0);
    assert.equal(positions.length, 5);
    assert.equal(positions[4] - positions[0], 4, "the questions of an area must sit next to each other");
  });
}

test("the areas' questions come in the order of the areas", () => {
  const order = [];
  QUESTIONS.forEach((question) => {
    if (order[order.length - 1] !== question.area) order.push(question.area);
  });
  assert.deepEqual(order, AREAS.map((area) => area.id));
});

test("every question id is unique and uses only lowercase letters, digits and hyphens", () => {
  const ids = QUESTIONS.map((question) => question.id);
  assert.equal(new Set(ids).size, ids.length);
  ids.forEach((id) => assert.match(id, /^[a-z][a-z0-9-]{2,40}$/));
});

test("every question id starts with the id of its area", () => {
  QUESTIONS.forEach((question) => assert.ok(question.id.startsWith(question.area + "-"), question.id));
});

test("every question belongs to a known area", () => {
  const known = AREAS.map((area) => area.id);
  QUESTIONS.forEach((question) => assert.ok(known.includes(question.area), question.id));
});

test("every question has only the known keys", () => {
  const allowed = ["id", "area", "text", "levels", "good", "step", "weight", "tool"];
  QUESTIONS.forEach((question) => {
    Object.keys(question).forEach((key) => assert.ok(allowed.includes(key), `${question.id} has an unknown key ${key}`));
  });
});

test("every question has exactly four answer levels, each a full sentence", () => {
  QUESTIONS.forEach((question) => {
    assert.equal(question.levels.length, 4, question.id);
    question.levels.forEach((level) => {
      assert.equal(typeof level, "string");
      assert.ok(level.length >= 8 && level.length <= 160, `${question.id}: "${level}"`);
      assert.match(level, /^[A-Z].*\.$/, `${question.id}: "${level}" must start with a capital and end with a period`);
    });
  });
});

test("the four levels of a question are all different", () => {
  QUESTIONS.forEach((question) => assert.equal(new Set(question.levels).size, 4, question.id));
});

test("no answer level is a bare grade", () => {
  QUESTIONS.forEach((question) => {
    question.levels.forEach((level) => {
      assert.doesNotMatch(level, /^(poor|fair|good|great|excellent|bad|average|none|basic|advanced|low|medium|high)\.?$/i, question.id);
    });
  });
});

test("every question is a question", () => {
  QUESTIONS.forEach((question) => {
    assert.match(question.text, /^[A-Z].{15,140}\?$/, question.id);
  });
});

test("no two questions have the same wording", () => {
  assert.equal(new Set(QUESTIONS.map((question) => question.text)).size, 30);
});

test("every question says what good looks like", () => {
  QUESTIONS.forEach((question) => {
    assert.equal(typeof question.good, "string");
    assert.ok(question.good.length >= 40 && question.good.length <= 260, question.id);
    assert.match(question.good, /\.$/);
  });
});

test("every question has a concrete first step", () => {
  QUESTIONS.forEach((question) => {
    assert.equal(typeof question.step, "string");
    assert.ok(question.step.length >= 40 && question.step.length <= 220, question.id);
    assert.match(question.step, /\.$/);
  });
});

test("every question has an impact weight of 1, 2 or 3", () => {
  QUESTIONS.forEach((question) => assert.ok([1, 2, 3].includes(question.weight), question.id));
});

test("all three weights are in use, so the tie break means something", () => {
  assert.deepEqual([...new Set(QUESTIONS.map((question) => question.weight))].sort(), [1, 2, 3]);
});

test("every area has at least one question with the top weight", () => {
  AREAS.forEach((area) => {
    assert.ok(QUESTIONS.some((question) => question.area === area.id && question.weight === 3), area.id);
  });
});

test("the nine free tools are listed, each with a name and an allowed address", () => {
  const ids = Object.keys(TOOLS);
  assert.equal(ids.length, 9);
  assert.deepEqual(ids.map((id) => TOOLS[id].url).sort(), [...ALLOWED_TOOL_URLS].sort());
  ids.forEach((id) => {
    assert.deepEqual(Object.keys(TOOLS[id]).sort(), ["name", "url"]);
    assert.ok(TOOLS[id].name.length > 0);
    assert.ok(TOOLS[id].url.endsWith("/tools/" + id), id);
  });
});

test("every tool a question points to is in the list", () => {
  QUESTIONS.forEach((question) => {
    if (question.tool === undefined) return;
    assert.ok(Object.prototype.hasOwnProperty.call(TOOLS, question.tool), `${question.id} points to ${question.tool}`);
    assert.ok(ALLOWED_TOOL_URLS.includes(TOOLS[question.tool].url));
  });
});

test("the file holds no web address other than the nine tool pages", () => {
  const found = source.match(/[a-z][a-z0-9+.-]*:\/\/[^\s"']+/gi) || [];
  assert.equal(found.length, 9);
  found.forEach((url) => assert.ok(ALLOWED_TOOL_URLS.includes(url), url));
});

test("some questions link a tool and some do not", () => {
  const linked = QUESTIONS.filter((question) => question.tool).length;
  assert.ok(linked >= 5 && linked <= 15, `${linked} questions link a tool`);
});

test("no text has a long dash", () => {
  assert.doesNotMatch(source, /[\u2012-\u2015\u2212]/);
  texts.forEach(([where, text]) => assert.doesNotMatch(text, /[\u2012-\u2015\u2212]|--/, where));
});

test("no text has characters that Markdown or a table would trip on", () => {
  texts.forEach(([where, text]) => assert.doesNotMatch(text, /[|`*_\[\]~#<>&\\\r\n\t]/, where));
});

test("every text is plain ASCII, so it reads the same in every file it is written to", () => {
  texts.forEach(([where, text]) => assert.match(text, /^[\x20-\x7e]+$/, where));
});

test("the content names no vendor, product or AI model", () => {
  const banned =
    /salesforce|hubspot|pipedrive|zoho|dynamics|marketo|pardot|outreach\.io|salesloft|gong|zoominfo|apollo|clay\b|zapier|slack|openai|chatgpt|gpt|anthropic|claude|gemini|copilot|llama/i;
  texts.forEach(([where, text]) => {
    if (where.startsWith("tool ")) return;
    assert.doesNotMatch(text, banned, where);
  });
});

test("the content has no statistics, prices or benchmarks", () => {
  texts.forEach(([where, text]) => {
    assert.doesNotMatch(text, /\d\s?%|percent of companies|studies show|research shows|on average, companies|industry average|\$\d|benchmark/i, where);
  });
});

test("the content has no sales language", () => {
  texts.forEach(([where, text]) => assert.doesNotMatch(text, /hire me|book a call|pricing|discount|consult/i, where));
});

test("the example has one valid answer for every question", () => {
  assert.equal(EXAMPLE.answers.length, 30);
  EXAMPLE.answers.forEach((answer) => assert.ok([0, 1, 2, 3, "n", "x"].includes(answer)));
});

test("the example uses every kind of answer, so every part of the page has something to show", () => {
  [0, 1, 2, 3, "n", "x"].forEach((kind) => assert.ok(EXAMPLE.answers.includes(kind), `no ${kind} in the example`));
});

test("the example company says it is made up", () => {
  assert.match(EXAMPLE.company, /made-up/);
  assert.ok(EXAMPLE.company.length <= 80);
});

test("the example only marks the partner payouts question as not applying", () => {
  const skipped = QUESTIONS.filter((question, index) => EXAMPLE.answers[index] === "x").map((question) => question.id);
  assert.deepEqual(skipped, ["reporting-partner-payouts"]);
});

test("the module exports exactly four things", () => {
  assert.deepEqual(Object.keys(require("../questions.js")).sort(), ["AREAS", "EXAMPLE", "QUESTIONS", "TOOLS"]);
});
