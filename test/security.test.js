// Guards the promises in SECURITY.md so a later change cannot quietly break them.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");
const scripts = ["guard.js", "questions.js", "score.js", "share.js", "csv.js", "report.js", "chart.js", "app.js"];
const html = read("index.html");
const { QUESTIONS, TOOLS, EXAMPLE, AREAS } = require("../questions.js");
const Score = require("../score.js");

// Every file in the project, apart from what git and the editor keep.
function listFiles(dir, prefix) {
  let found = [];
  fs.readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
    if (entry.name === ".git" || entry.name === "node_modules") return;
    const name = prefix ? prefix + "/" + entry.name : entry.name;
    if (entry.isDirectory()) found = found.concat(listFiles(path.join(dir, entry.name), name));
    else found.push(name);
  });
  return found.sort();
}
const files = listFiles(root, "");
const textFiles = files.filter((name) => !/\.png$/.test(name));

test("the page forbids all network requests and unsafe script sinks", () => {
  const policy = html.match(/http-equiv="Content-Security-Policy"\s+content="([^"]+)"/)[1];
  assert.match(policy, /default-src 'none'/);
  assert.match(policy, /script-src 'self'(;|$)/);
  assert.match(policy, /require-trusted-types-for 'script'/);
  assert.doesNotMatch(policy, /unsafe-inline|unsafe-eval|https?:|\*/);
});

test("the policy is exactly the one the series uses, with nothing loosened", () => {
  const policy = html.match(/http-equiv="Content-Security-Policy"\s+content="([^"]+)"/)[1];
  assert.equal(
    policy,
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; require-trusted-types-for 'script'; trusted-types 'none'"
  );
  assert.equal(html.match(/Content-Security-Policy/g).length, 1);
});

test("the policy allows no connections, frames, fonts, media or objects", () => {
  const policy = html.match(/http-equiv="Content-Security-Policy"\s+content="([^"]+)"/)[1];
  assert.doesNotMatch(policy, /connect-src|frame-src|child-src|font-src|media-src|object-src|worker-src|manifest-src/);
});

test("the policy comes before anything the page loads", () => {
  assert.ok(html.indexOf("Content-Security-Policy") < html.indexOf("<link"));
  assert.ok(html.indexOf("Content-Security-Policy") < html.indexOf("<script"));
});

test("the page sends no referrer when a link is followed", () => {
  assert.match(html, /<meta name="referrer" content="no-referrer" \/>/);
});

test("the page loads nothing from another site", () => {
  const loaded = [...html.matchAll(/<(?:script|link|img|iframe)[^>]*\s(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(loaded.length > 0);
  for (const url of loaded) assert.doesNotMatch(url, /^(https?:)?\/\//, `${url} is loaded from another site`);
});

test("everything the page loads is a file in the project", () => {
  const loaded = [...html.matchAll(/<(?:script|link)[^>]*\s(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(loaded, ["style.css"].concat(scripts));
  loaded.forEach((name) => assert.ok(files.includes(name), name));
});

test("the page has no images, frames, forms that post, or embedded objects", () => {
  assert.doesNotMatch(html, /<(img|iframe|object|embed|video|audio|source|base)\b/i);
  assert.doesNotMatch(html, /\saction\s*=|\smethod\s*=|<input[^>]*type="(submit|file|hidden)"/i);
});

test("the page has no inline scripts, handlers, or styles", () => {
  assert.doesNotMatch(html, /<script(?![^>]*\ssrc=)[^>]*>/);
  assert.doesNotMatch(html, /\son[a-z]+\s*=/i);
  assert.doesNotMatch(html, /\sstyle\s*=|<style/i);
});

test("the frame guard runs before every other script", () => {
  const order = [...html.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(order, scripts);
  assert.ok(html.indexOf('<script src="guard.js">') < html.indexOf("<body"));
});

test("the page stays hidden until the frame guard says it is the top page", () => {
  const css = read("style.css");
  assert.match(css, /main \{\s*visibility: hidden;\s*\}/);
  assert.match(css, /\.ready main \{\s*visibility: visible;\s*\}/);
  assert.match(css, /\.framed main \{\s*display: none;\s*\}/);
  assert.match(read("guard.js"), /framed = window\.top !== window\.self/);
});

test("the frame guard hides the page when it is framed and shows it when it is not", () => {
  const run = (top, self) => {
    const document = { documentElement: { className: "" } };
    const window = { self };
    Object.defineProperty(window, "top", { get: top });
    vm.runInNewContext(read("guard.js"), { window, document });
    return document.documentElement.className;
  };
  const self = {};
  assert.equal(run(() => self, self), "ready");
  assert.equal(run(() => ({}), self), "framed");
  assert.equal(
    run(() => {
      throw new Error("blocked");
    }, self),
    "framed"
  );
});

test("scripts never build HTML from text, run text as code, store data, or call out", () => {
  const banned =
    /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\s*\(|new Function|localStorage|sessionStorage|indexedDB|document\.cookie|\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts|\bimport\s*\(/;
  for (const name of scripts) assert.doesNotMatch(read(name), banned, `${name} uses a banned API`);
  assert.doesNotMatch(html, banned);
});

test("scripts open no windows, workers, sockets or channels", () => {
  const banned =
    /window\.open|postMessage|new Worker|SharedWorker|serviceWorker|RTCPeerConnection|BroadcastChannel|new Image|\.src\s*=|setAttribute\(\s*["']src["']|require\s*\(/;
  for (const name of scripts) assert.doesNotMatch(read(name), banned, `${name} uses a banned API`);
});

test("scripts never run a string on a timer", () => {
  for (const name of scripts) {
    assert.doesNotMatch(read(name), /set(Timeout|Interval)\(\s*["'`]/, name);
    assert.doesNotMatch(read(name), /setInterval/, name);
  }
});

test("scripts never set inline styles, which the policy would block", () => {
  const banned = /\.style\b|cssText|setAttribute\(\s*["']style["']|createElement\(\s*["']style["']\)/;
  for (const name of scripts) assert.doesNotMatch(read(name), banned, `${name} sets a style from script`);
});

test("text is only ever placed on the page as plain text", () => {
  const app = read("app.js");
  // Every node is built by one helper that sets textContent.
  assert.match(app, /node\.textContent = text/);
  for (const name of scripts) {
    assert.doesNotMatch(read(name), /createContextualFragment|DOMParser|srcdoc|\.setHTML|document\.execCommand\(\s*["']insertHTML|createHTML|trustedTypes/, name);
  }
});

test("only the page script, the chart and the frame guard touch the page", () => {
  ["questions.js", "score.js", "share.js", "csv.js", "report.js"].forEach((name) => {
    assert.doesNotMatch(read(name), /\bdocument\b|\bwindow\b|\bnavigator\b|\blocation\b|\bhistory\b/, name);
  });
});

test("a shared link is read by one function that only accepts the fixed answer characters", () => {
  const app = read("app.js");
  const reader = app.slice(app.indexOf("function readHash()"), app.indexOf("buildQuestions();"));
  assert.ok(reader.length > 0);
  // The fragment goes straight to the strict reader and nowhere else.
  assert.match(reader, /var fragment = location\.hash;\s+var answers = Share\.decode\(fragment, QUESTIONS\.length\);/);
  // The efforts and owners in a link come out of that same text through the same reader.
  assert.match(reader, /setNotes\(Share\.decodeNotes\(fragment, QUESTIONS\.length\)\);/);
  assert.equal(app.match(/decodeNotes\(/g).length, 1);
  // Text that is not a set of answers goes to the one other strict reader, for a combined set, and nowhere else.
  assert.match(reader, /if \(answers === null\) return readTeamLink\(fragment\);/);
  const teamReader = app.slice(app.indexOf("function readTeamLink("), app.indexOf("// Returns \"answers\" for a link with a set of answers"));
  assert.match(teamReader, /var read = Share\.decodeTeam\(fragment, QUESTIONS\.length, Score\.MIN_PEOPLE, Score\.MAX_PEOPLE\);\s+if \(read === null\) return false;/);
  assert.equal(app.match(/decodeTeam\(/g).length, 1);
  assert.equal(app.match(/readTeamLink\(/g).length, 2);
  assert.equal(app.match(/location\.hash/g).length, 1);
  assert.doesNotMatch(app, /location\.search|URLSearchParams|decodeURI|unescape|document\.referrer|document\.URL|window\.name/);
  // The strict reader checks the whole text against a fixed pattern.
  assert.match(read("share.js"), /if \(!\/\^\[0-3nx-\]\+\$\/\.test\(body\)\) return null;/);
});

test("answers are checked against the six fixed values again before a button is ticked", () => {
  const app = read("app.js");
  const apply = app.slice(app.indexOf("function applyAnswers("), app.indexOf("function context("));
  assert.match(apply, /var clean = Score\.normalizeAnswers\(QUESTIONS, answers\);/);
  assert.match(apply, /\.checked = clean\[index\] === value;/);
  assert.equal(app.match(/\.checked = /g).length, 1);
});

test("typing and answering never change the address, so answers stay out of browser history", () => {
  const app = read("app.js");
  assert.doesNotMatch(app, /pushState|location\.hash\s*=|location\.href\s*=|location\.assign|location\.replace|location\s*=/);
  // The one allowed use removes a link's answers from the address after reading them.
  assert.equal(app.match(/replaceState/g).length, 1);
  assert.match(app, /replaceState\(null, "", location\.href\.split\("#"\)\[0\]\)/);
  for (const name of scripts.filter((item) => item !== "app.js")) assert.doesNotMatch(read(name), /replaceState|pushState|location/, name);
});

test("the page has no link that jumps to a part of itself, which would change the address", () => {
  assert.doesNotMatch(html, /href="#/);
});

test("the link is only built when its button is pressed, and never holds the company name", () => {
  const app = read("app.js");
  assert.equal(app.match(/answersLink\(\)/g).length, 2);
  const builder = app.slice(app.indexOf("function answersLink()"), app.indexOf("function readHash()"));
  assert.match(builder, /lastLink = Share\.encodeWithNotes\(readAnswers\(\), gapNotes\(\)\);\s+return location\.href\.split\("#"\)\[0\] \+ "#" \+ lastLink\.text;/);
  assert.doesNotMatch(builder, /company/);
  assert.doesNotMatch(read("share.js"), /company/i);
});

test("the only web addresses a script puts in a link are the fixed tool pages and a file it just built", () => {
  const app = read("app.js");
  const sets = app.match(/\.href = [^;]+;/g);
  assert.deepEqual(sets, [".href = tool.url;", ".href = url;"]);
  assert.match(app, /var url = URL\.createObjectURL\(blob\);/);
  assert.match(app, /Object\.prototype\.hasOwnProperty\.call\(TOOLS, gap\.question\.tool\) \? TOOLS\[gap\.question\.tool\] : null/);
  for (const name of scripts.filter((item) => item !== "app.js")) assert.doesNotMatch(read(name), /\.href\b/, name);
});

test("every tool page is on the author's own site, under /tools/", () => {
  Object.keys(TOOLS).forEach((id) => assert.match(TOOLS[id].url, /^https:\/\/seankhenry\.com\/tools\/[a-z-]+$/));
});

test("the page itself links to three fixed places, each with rel noopener", () => {
  const links = [...html.matchAll(/<a\s([^>]*)>/g)].map((m) => m[1]);
  assert.deepEqual(
    links.map((attrs) => attrs.match(/href="([^"]+)"/)[1]),
    [
      "https://shenrydev.github.io/GTM-Systems-Scorecard/",
      "https://seankhenry.com/?intent=project#contact",
      "https://github.com/shenrydev/GTM-Systems-Scorecard",
    ]
  );
  links.forEach((attrs) => assert.match(attrs, /rel="noopener"/));
  assert.doesNotMatch(html, /target="_blank"/);
});

test("every download is saved by one function under one of four fixed names", () => {
  const app = read("app.js");
  assert.equal(app.match(/\.download = /g).length, 1);
  assert.match(app, /link\.download = fileName;/);
  assert.match(app, /var CSV_NAME = "gtm-systems-scorecard-results\.csv";/);
  assert.match(app, /var PLAN_NAME = "gtm-systems-scorecard-90-day-plan\.md";/);
  assert.match(app, /var TEAM_NAME = "gtm-systems-scorecard-combined-answers\.csv";/);
  assert.match(app, /var TEAM_PLAN_NAME = "gtm-systems-scorecard-combined-90-day-plan\.md";/);
  // The function itself and one call for each of the four files.
  assert.equal(app.match(/saveFile\(/g).length, 5);
  const names = [...app.matchAll(/saveFile\([^;]*?, "text\/[a-z]+;charset=utf-8", ([A-Z_]+),/g)].map((m) => m[1]);
  assert.deepEqual(names, ["CSV_NAME", "PLAN_NAME", "TEAM_NAME", "TEAM_PLAN_NAME"]);
  assert.equal(app.match(/new Blob\(/g).length, 1);
});

test("both CSV downloads go through the writer that makes formula cells safe", () => {
  const app = read("app.js");
  assert.match(app, /saveFile\("\\ufeff" \+ Csv\.serialize\(rows\), "text\/csv;charset=utf-8", CSV_NAME/);
  assert.match(app, /saveFile\("\\ufeff" \+ Csv\.serialize\(teamRows\), "text\/csv;charset=utf-8", TEAM_NAME/);
  assert.equal(app.match(/Csv\./g).length, 2);
  assert.match(read("csv.js"), /return \/\^\[=\+\\-@\\t\\r\]\/\.test\(text\) \? "'" \+ text : text;/);
});

test("the page writes to the clipboard when asked and never reads it", () => {
  for (const name of scripts) assert.doesNotMatch(read(name), /readText|clipboard\.read|["']paste["']/, name);
  assert.equal(read("app.js").match(/clipboard\.writeText\(/g).length, 1);
});

test("the company name is never stored and never written into an attribute", () => {
  const app = read("app.js");
  const uses = app.match(/byId\("company"\)[^;\n]*/g);
  uses.forEach((use) => assert.match(use, /^byId\("company"\)(\.value( = (""|Data\.EXAMPLE\.company)| === Data\.EXAMPLE\.company\))?|\.addEventListener\("input", function \(\) \{)/, use));
  assert.doesNotMatch(app, /setAttribute\([^)]*company/i);
  assert.match(html, /<input id="company" type="text" maxlength="80" autocomplete="off"/);
});

test("the only attributes a script sets are a fixed, harmless few", () => {
  const allowed = ["for", "aria-labelledby", "scope", "start", "readonly", "aria-label"];
  const names = [];
  ["app.js", "chart.js"].forEach((name) => {
    [...read(name).matchAll(/setAttribute\(\s*"([^"]+)"/g)].forEach((m) => names.push(m[1]));
  });
  assert.ok(names.length > 0);
  names.forEach((name) => assert.ok(allowed.includes(name), `setAttribute("${name}")`));
});

test("the chart sets its own attributes from a fixed list and its lengths from clamped numbers", () => {
  const chart = read("chart.js");
  assert.match(chart, /function clamp\(percent\)/);
  assert.match(chart, /width: clamp\(area\.percent\)/);
  const keys = [...chart.matchAll(/[{,]\s*"?([a-zA-Z-]+[a-zA-Z0-9]*)"?:/g)].map((m) => m[1]);
  const allowed = ["class", "viewBox", "preserveAspectRatio", "aria-hidden", "focusable", "x", "y", "width", "height", "x1", "x2", "y1", "y2", "draw", "points", "drawLines"];
  keys.forEach((key) => assert.ok(allowed.includes(key), `chart attribute ${key}`));
});

test("there are no dependencies to compromise", () => {
  const pkg = JSON.parse(read("package.json"));
  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.devDependencies, undefined);
  assert.equal(pkg.optionalDependencies, undefined);
  assert.equal(pkg.peerDependencies, undefined);
  assert.deepEqual(pkg.scripts, { test: "node --test" });
  assert.deepEqual(Object.keys(pkg).sort(), ["description", "license", "name", "private", "scripts", "version"]);
});

test("there is no lock file, no installed package folder and no build output", () => {
  ["package-lock.json", "yarn.lock", "pnpm-lock.yaml", "node_modules", "dist", "build"].forEach((name) => {
    assert.equal(fs.existsSync(path.join(root, name)), false, name);
  });
});

test("the list of files in the project is pinned", () => {
  assert.deepEqual(files, [
    ".gitattributes",
    ".github/ISSUE_TEMPLATE/bug_report.md",
    ".github/ISSUE_TEMPLATE/config.yml",
    ".github/ISSUE_TEMPLATE/feature_request.md",
    ".github/dependabot.yml",
    ".github/workflows/test.yml",
    "CONTRIBUTING.md",
    "LICENSE",
    "README.md",
    "SECURITY.md",
    "app.js",
    "chart.js",
    "csv.js",
    "guard.js",
    "index.html",
    "package.json",
    "questions.js",
    "report.js",
    "score.js",
    "screenshot.png",
    "share.js",
    "style.css",
    "test/compare.test.js",
    "test/csv.test.js",
    "test/history.test.js",
    "test/notes.test.js",
    "test/questions.test.js",
    "test/report.test.js",
    "test/score.test.js",
    "test/security.test.js",
    "test/share.test.js",
    "test/team.test.js",
  ]);
});

test("the tests load only Node's own modules and the project's own files", () => {
  files.filter((name) => name.startsWith("test/")).forEach((name) => {
    [...read(name).matchAll(/require\("([^"]+)"\)/g)].forEach((m) => {
      assert.match(m[1], /^(node:(test|assert\/strict|fs|path|vm)|\.\.\/[a-z]+\.js)$/, `${name} requires ${m[1]}`);
    });
  });
});

test("the test workflow is pinned to a commit, read-only, and runs on Linux and Windows", () => {
  const workflow = read(".github/workflows/test.yml");
  const uses = [...workflow.matchAll(/uses:\s*(\S+)/g)].map((m) => m[1]);
  assert.equal(uses.length, 1);
  assert.match(uses[0], /^actions\/checkout@[0-9a-f]{40}$/);
  assert.match(workflow, /permissions:\s*\n\s*contents: read/);
  assert.match(workflow, /persist-credentials: false/);
  assert.match(workflow, /os: \[ubuntu-latest, windows-latest\]/);
  assert.match(workflow, /- run: node --test/);
});

test("no file in the project has a long dash", () => {
  for (const name of textFiles) {
    const text = read(name);
    assert.ok(!text.includes(String.fromCharCode(0x2014)), `${name} has an em dash`);
    assert.ok(!text.includes(String.fromCharCode(0x2013)), `${name} has an en dash`);
  }
});

test("no file name has a character that Windows refuses", () => {
  files.forEach((name) => assert.match(name, /^[A-Za-z0-9._\/-]+$/, name));
});

test("the styles set no fixed width that could push a narrow screen sideways", () => {
  const css = read("style.css");
  assert.doesNotMatch(css, /(^|[\s;{])(min-)?width:\s*\d{3,}px/);
  assert.doesNotMatch(css, /@import|url\(|expression\(|javascript:/i);
});

test("every control on the page has a label, and every button has words on it", () => {
  const ids = [...html.matchAll(/<(?:input|select|textarea|progress)\b[^>]*\sid="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(ids, ["company", "progress", "copy-text", "earlier", "plan-order", "team-links", "team-copy-text", "team-rule-pick", "history-links", "history-copy-text"]);
  ids.forEach((id) => assert.match(html, new RegExp(`<label for="${id}"`), `${id} has no label`));
  const buttons = [...html.matchAll(/<button\b[^>]*>([^<]*)<\/button>/g)];
  assert.equal(buttons.length, 23);
  buttons.forEach((m) => {
    assert.ok(m[1].trim().length > 3, m[0]);
    assert.match(m[0], /type="button"/);
  });
});

test("no id is used twice on the page", () => {
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length);
});

test("the page says in plain words that it is a self-assessment and not a benchmark", () => {
  assert.match(html.replace(/\s+/g, " "), /This is a self-assessment built from your own answers\. It is not a benchmark against other companies/);
});

test("the page and the docs carry no prices and no sales pitch beyond the one footer line", () => {
  for (const name of ["index.html", "README.md", "SECURITY.md", "CONTRIBUTING.md"]) {
    // The table of other tools names the Discount Impact Calculator. That one row, word for word, is set aside, and the word stays refused everywhere else.
    const toolRow = "| [Discount Impact Calculator](https://seankhenry.com/tools/discount-impact-calculator) | What a discount does to margin per deal and how many more deals it takes to make the same total margin, with the working shown line by line. Runs in the browser. | [Source](https://github.com/shenrydev/discount-impact-calculator) |";
    assert.doesNotMatch(name === "README.md" ? read(name).replace(toolRow, "") : read(name), /hire me|book a call|pricing|\$\d|per month|discount|limited time/i, name);
  }
  assert.equal(html.match(/Talk to Sean Henry/g).length, 1);
});

// A stand-in for the page, with just enough of the DOM to run the page's
// scripts in Node. It records every element the scripts make and every
// attribute they set, so the tests below can check where text ends up.
function openPage(hash) {
  const made = [];
  const downloads = [];
  const blobs = new Map();
  const byId = {};
  const copied = [];
  class Node {
    constructor(tag) {
      this.tagName = tag;
      this.children = [];
      this.attributes = {};
      this.listeners = {};
      this.text = "";
      this.value = "";
      this.checked = false;
      this.hidden = false;
      this.className = "";
      made.push(this);
    }
    set id(value) {
      this.idValue = value;
      byId[value] = this;
    }
    get id() {
      return this.idValue;
    }
    set textContent(value) {
      this.children = [];
      this.text = String(value);
    }
    get textContent() {
      return this.text + this.children.map((child) => child.textContent).join("");
    }
    get firstChild() {
      return this.children[0] || null;
    }
    appendChild(child) {
      this.children.push(child);
      return child;
    }
    removeChild(child) {
      this.children = this.children.filter((item) => item !== child);
    }
    setAttribute(name, value) {
      this.attributes[name] = String(value);
    }
    addEventListener(type, handler) {
      (this.listeners[type] = this.listeners[type] || []).push(handler);
    }
    fire(type) {
      (this.listeners[type] || []).forEach((handler) => handler({ target: this }));
    }
    focus() {}
    select() {}
    scrollIntoView() {}
    click() {
      if (this.tagName === "a") downloads.push({ name: this.download, text: blobs.get(this.href) });
      else this.fire("click");
    }
  }
  // The elements index.html already holds.
  [...html.matchAll(/<([a-z0-9]+)\b[^>]*\sid="([^"]+)"/g)].forEach((m) => {
    new Node(m[1]).id = m[2];
  });
  const location = { href: "https://shenrydev.github.io/GTM-Systems-Scorecard/" + (hash || ""), hash: hash || "" };
  const replaced = [];
  const windowListeners = {};
  const context = {
    document: {
      body: new Node("body"),
      getElementById: (id) => byId[id] || null,
      createElement: (tag) => new Node(tag),
      createElementNS: (ns, tag) => new Node(tag),
      createTextNode: (text) => {
        const node = new Node("#text");
        node.text = String(text);
        return node;
      },
      execCommand: () => false,
    },
    location,
    history: {
      replaceState: (state, title, url) => {
        replaced.push(url);
        location.href = url;
        location.hash = "";
      },
    },
    navigator: { clipboard: { writeText: (text) => (copied.push(text), { then: (done) => done() }) } },
    setTimeout: () => 0,
    Blob: function (parts) {
      this.text = parts.join("");
    },
    URL: {
      createObjectURL: (blob) => {
        const url = "blob:" + blobs.size;
        blobs.set(url, blob.text);
        return url;
      },
      revokeObjectURL: () => {},
    },
  };
  context.window = context;
  context.globalThis = context;
  context.addEventListener = (type, handler) => (windowListeners[type] = handler);
  context.print = () => {};
  vm.createContext(context);
  scripts.slice(1).forEach((name) => vm.runInContext(read(name), context, { filename: name }));
  const get = (id) => byId[id];
  return {
    get,
    made,
    downloads,
    copied,
    replaced,
    location,
    click: (id) => get(id).click(),
    answers: () => QUESTIONS.map((question) => {
      const picked = [0, 1, 2, 3, "n", "x"].filter((value) => get("q-" + question.id + "-" + value).checked);
      assert.ok(picked.length <= 1);
      return picked.length ? picked[0] : null;
    }),
    pick: (id, value) => {
      [0, 1, 2, 3, "n", "x"].forEach((item) => (get("q-" + id + "-" + item).checked = item === value));
      get("questions").fire("change");
    },
    openLink: (fragment) => {
      location.hash = fragment;
      location.href = location.href.split("#")[0] + fragment;
      windowListeners.hashchange();
    },
  };
}

test("the page builds 30 questions with six radio buttons each, all from the data file", () => {
  const page = openPage();
  const radios = page.made.filter((node) => node.tagName === "input" && node.id !== "company" && node.id !== "earlier");
  assert.equal(radios.length, 180);
  radios.forEach((radio) => {
    assert.equal(radio.type, "radio");
    assert.match(radio.value, /^[0-3nx]$/);
  });
  assert.equal(page.made.filter((node) => node.tagName === "fieldset").length, 30);
  assert.equal(page.made.filter((node) => node.tagName === "legend").length, 30);
  assert.equal(page.get("progress").max, 30);
});

test("every radio button has a label that points at it, and a group name shared by its question", () => {
  const page = openPage();
  const labels = page.made.filter((node) => node.tagName === "label" && node.children.length > 0);
  assert.equal(labels.length, 180);
  labels.forEach((label) => {
    const input = label.children[0];
    assert.equal(label.attributes.for, input.id);
    assert.ok(label.textContent.length > 3);
  });
  QUESTIONS.forEach((question) => {
    const group = page.made.filter((node) => node.tagName === "input" && node.name === "q-" + question.id);
    assert.equal(group.length, 6);
  });
});

test("a fresh page has no answers, no score and an unchanged address", () => {
  const page = openPage();
  assert.equal(page.get("progress-text").textContent, "0 of 30 answered.");
  assert.equal(page.get("results-body").hidden, true);
  assert.equal(page.get("results-empty").hidden, false);
  assert.deepEqual(page.replaced, []);
});

test("the example fills the page with the figures the scoring tests expect", () => {
  const page = openPage();
  page.click("load-example");
  assert.deepEqual(page.answers(), EXAMPLE.answers);
  assert.equal(page.get("progress-text").textContent, "30 of 30 answered. Score so far: 39%, Ad hoc.");
  assert.equal(page.get("overall-score").textContent, "39%, Ad hoc");
  assert.match(page.get("overall-note").textContent, /^Based on 30 of 30 questions answered: 34 of 87 points\./);
  assert.equal(page.get("area-rows").children.length, 6);
  assert.equal(page.get("area-rows").children[5].textContent, "AI and agent readiness20%Ad hoc5 of 5");
  assert.equal(page.get("top-three").children.length, 3);
  assert.equal(page.get("rest").children.length, 16);
  assert.equal(page.get("rest").attributes.start, "4");
  assert.equal(page.get("strong").children.length, 3);
  assert.match(page.get("unsure-note").textContent, /"Not sure" to 2 questions\. Not knowing is itself a finding\./);
  assert.match(page.get("chart").attributes["aria-label"], /AI and agent readiness: 20%, Ad hoc\. The table below has the same figures\.$/);
  assert.equal(page.get("company").value, EXAMPLE.company);
});

test("every gap on the page says why it ranks where it does, and the rule is stated above the list", () => {
  const page = openPage();
  page.click("load-example");
  assert.equal(
    page.get("gaps-rule").textContent,
    "19 gaps. Ranked by lowest score first (Not sure counts as 0), then by the impact weight of the question, then by the lower area score, then by the order of the questions."
  );
  const top = page.get("top-three").children;
  assert.match(top[0].textContent, /^Is there a written rule for what an AI agent or an automation may read and change\? AI and agent readiness/);
  assert.match(top[0].textContent, /Why it ranks here: Answered at the lowest level, 0 of 3 points\. Impact weight 3 of 3\. Its area scores 20%\./);
  assert.match(top[1].textContent, /Why it ranks here: Answered Not sure, which counts as 0 of 3 points\. Impact weight 3 of 3\. Its area scores 20%\./);
  const all = top.concat(page.get("rest").children);
  assert.equal(all.length, 19);
  all.forEach((item) => assert.equal(item.textContent.match(/Why it ranks here: Answered /g).length, 1));
  // Past the top three the reason is one of the lines the printed report leaves out.
  top.forEach((item) => assert.equal(item.children.filter((line) => line.className === "gap-why").length, 1));
  page.get("rest").children.forEach((item) => assert.equal(item.children.filter((line) => line.className === "gap-why gap-detail").length, 1));
  assert.match(read("style.css"), /\.gap-detail,\s*\.gaps-rest \.gap-tool \{\s*display: none;/);
  // The reason moves with the answers: one more point in the area changes its score.
  page.pick("ai-data-readiness", 2);
  assert.match(page.get("top-three").children[0].textContent, /Its area scores 27%\./);
});

test("answering one question at a time updates the score and never touches the address", () => {
  const page = openPage();
  page.pick("crm-duplicates", 3);
  assert.equal(page.get("progress-text").textContent, "1 of 30 answered. Score so far: 100%, Engineered.");
  page.pick("ai-undo", "n");
  assert.equal(page.get("progress-text").textContent, "2 of 30 answered. Score so far: 50%, Managed.");
  assert.match(page.get("overall-note").textContent, /28 questions are still open, so this will move\./);
  page.pick("tools-access", "x");
  assert.equal(page.get("progress-text").textContent, "3 of 30 answered. Score so far: 50%, Managed.");
  assert.deepEqual(page.replaced, []);
  assert.equal(page.location.hash, "");
});

test("clearing takes every answer away, and the example's company name with them", () => {
  const page = openPage();
  page.click("load-example");
  page.click("clear");
  assert.deepEqual(page.answers(), QUESTIONS.map(() => null));
  assert.equal(page.get("results-body").hidden, true);
  assert.equal(page.get("company").value, "");
});

test("the copied link holds the answers and nothing else, and opening it restores them", () => {
  const page = openPage();
  page.click("load-example");
  page.get("company").value = "Secret Co";
  page.click("copy-link");
  assert.deepEqual(page.copied, ["https://shenrydev.github.io/GTM-Systems-Scorecard/#a=12101310022123112n1x301120n102"]);
  const opened = openPage("#a=12101310022123112n1x301120n102");
  assert.deepEqual(opened.answers(), EXAMPLE.answers);
  assert.equal(opened.get("overall-score").textContent, "39%, Ad hoc");
  assert.equal(opened.get("company").value, "");
  // The answers are taken out of the address once they are read.
  assert.deepEqual(opened.replaced, ["https://shenrydev.github.io/GTM-Systems-Scorecard/"]);
});

test("a link pasted into a page that is already open replaces the answers", () => {
  const page = openPage();
  page.pick("crm-duplicates", 0);
  page.openLink("#a=" + "3".repeat(30));
  assert.deepEqual(page.answers(), QUESTIONS.map(() => 3));
  assert.equal(page.get("overall-score").textContent, "100%, Engineered");
});

for (const [name, fragment] of [
  ["a script tag", "#<script>alert(1)</script>"],
  ["a script tag after the key", "#a=<script>alert(document.domain)</script>"],
  ["an image with a handler, padded to 30 characters", "#a=<img src=x onerror=alert(1)>12"],
  ["a javascript address", "#javascript:alert(1)"],
  ["a prototype key", "#__proto__[x]=1&constructor[prototype][y]=2"],
  ["31 answers", "#a=" + "1".repeat(31)],
  ["a level that does not exist", "#a=" + "4".repeat(30)],
  ["a megabyte of text", "#a=" + "1".repeat(1000000)],
  ["an ordinary anchor", "#results"],
]) {
  test(`a link with ${name} changes nothing on the page`, () => {
    const page = openPage(fragment);
    assert.deepEqual(page.answers(), QUESTIONS.map(() => null));
    assert.equal(page.get("results-body").hidden, true);
    assert.deepEqual(page.replaced, []);
    // No part of the fragment was written anywhere.
    const marker = fragment.slice(1, 12);
    page.made.forEach((node) => {
      assert.ok(!node.text.includes(marker));
      assert.ok(!String(node.value).includes(marker));
      Object.keys(node.attributes).forEach((key) => assert.ok(!node.attributes[key].includes(marker)));
    });
    // The same link pasted into the open page, after an answer, leaves that answer alone.
    page.pick("crm-duplicates", 2);
    page.openLink(fragment);
    assert.equal(page.answers()[0], 2);
  });
}

test("a hostile company name only ever lands as plain text, escaped in Markdown and neutralized in the CSV", () => {
  const page = openPage();
  const hostile = '=HYPERLINK("http://bad.example")<img src=x onerror=alert(1)>[x](y)';
  page.click("load-example");
  page.get("company").value = hostile;
  page.get("company").fire("input");
  // On the page it is the text of one paragraph, shown only in print.
  assert.equal(page.get("print-company").textContent, hostile);
  page.made.forEach((node) => {
    Object.keys(node.attributes).forEach((key) => assert.ok(!node.attributes[key].includes("bad.example"), key));
    assert.ok(node.href === undefined || !String(node.href).includes("bad.example"));
  });
  page.click("copy-summary");
  const first = page.copied[0].split("\n")[0];
  assert.equal(
    first,
    '## GTM Systems Scorecard: =HYPERLINK("http\\://bad.example")&lt;img src=x onerror=alert(1)&gt;\\[x\\](y)'
  );
  page.click("save-csv");
  page.click("save-plan");
  assert.deepEqual(page.downloads.map((file) => file.name), ["gtm-systems-scorecard-results.csv", "gtm-systems-scorecard-90-day-plan.md"]);
  const lines = page.downloads[0].text.split("\r\n");
  assert.equal(lines.length, 31);
  assert.ok(lines[0].startsWith("\ufeffCompany,Area,"));
  lines.slice(1).forEach((line) => assert.ok(line.startsWith('"\'=HYPERLINK(""http://bad.example"")'), line.slice(0, 50)));
  assert.match(page.downloads[1].text.split("\n")[0], /^## 90 day plan from the GTM Systems Scorecard: =HYPERLINK\("http\\:/);
});

test("every link the page makes for a gap goes to one of the nine tool pages, with rel noopener", () => {
  const page = openPage();
  page.openLink("#a=" + "0".repeat(30));
  const allowed = Object.keys(TOOLS).map((id) => TOOLS[id].url);
  const links = page.made.filter((node) => node.tagName === "a" && node.href !== undefined);
  assert.equal(links.length, QUESTIONS.filter((question) => question.tool).length);
  links.forEach((link) => {
    assert.ok(allowed.includes(link.href), link.href);
    assert.equal(link.rel, "noopener");
    assert.equal(link.target, undefined);
  });
});

test("the chart's bars take their lengths from whole numbers between 0 and 100", () => {
  const page = openPage();
  page.click("load-example");
  const fills = page.made.filter((node) => node.tagName === "rect" && node.attributes.class === "bar-fill");
  assert.deepEqual(fills.slice(-6).map((node) => node.attributes.width), ["33", "40", "60", "33", "47", "20"]);
  page.made.filter((node) => node.tagName === "line").forEach((node) => assert.ok(["40", "65", "85"].includes(node.attributes.x1)));
});

test("the page shows the four levels with their cut-offs", () => {
  const page = openPage();
  assert.deepEqual(
    page.get("levels").children.map((item) => item.textContent.slice(0, item.textContent.indexOf("%. ") + 2)),
    ["Ad hoc 0% to 39%.", "Managed 40% to 64%.", "Measured 65% to 84%.", "Engineered 85% to 100%."]
  );
});

// Retake and compare. An earlier link is pasted into a field, read by the
// strict reader, and set beside the current answers.
const EARLIER = "a=0110n110021123211n0x201130n00-";
const PAGE_URL = "https://shenrydev.github.io/GTM-Systems-Scorecard/";

function pasteAndCompare(page, text) {
  page.get("earlier").value = text;
  page.click("compare");
}

test("pasted text reaches one function, the strict reader, and is never opened, stored or written out", () => {
  const app = read("app.js");
  const reader = app.slice(app.indexOf("function compareWithPasted()"), app.indexOf("buildQuestions();"));
  assert.ok(reader.length > 0);
  assert.match(reader, /var answers = Share\.decodePasted\(field\.value, QUESTIONS\.length\);/);
  assert.match(reader, /if \(answers === null\) \{/);
  assert.match(reader, /var clean = Score\.normalizeAnswers\(QUESTIONS, answers\);/);
  assert.match(reader, /earlier = clean;\s+field\.value = "";/);
  assert.equal(app.match(/decodePasted\(/g).length, 1);
  // The field is only ever read inside that function, and once more to listen for Enter.
  assert.deepEqual(app.match(/byId\("earlier"\)[^;\n]*/g), ['byId("earlier")', 'byId("earlier").addEventListener("keydown", function (event) {']);
  assert.equal(app.match(/field\.value/g).length, 3);
  // Nothing in the reader builds a link, moves the page or sets an attribute.
  assert.doesNotMatch(reader, /href|location|history|setAttribute|window\.open|new URL|createElement|make\(/);
  for (const name of scripts) assert.doesNotMatch(read(name), /new URL\(|URL\.parse|\.assign\(|\.navigate\(/, name);
  // The strict reader's own rules.
  const share = read("share.js");
  assert.match(share, /if \(typeof text !== "string" \|\| text\.length > MAX_PASTED\) return null;/);
  assert.match(share, /var MAX_PASTED = 2048;/);
  assert.match(share, /return decode\(trimmed\.slice\(at\), count\);/);
  assert.match(html, /<input id="earlier" type="text" maxlength="2048" autocomplete="off" spellcheck="false"/);
});

test("the page tells people to save the link so they can compare later", () => {
  const text = html.replace(/\s+/g, " ");
  assert.match(text, /To compare next time, press "Copy link to these answers" above and save the link/);
  assert.match(text, /The link is read on this page\. It is never opened, stored or sent\./);
  assert.equal(html.match(/>Copy link to these answers</g).length, 1);
});

test("pasting the earlier example link shows the earlier scores, the change in each and what moved", () => {
  const page = openPage();
  page.click("load-example");
  assert.equal(page.get("since").hidden, true);
  assert.equal(page.get("compare-clear").hidden, true);
  pasteAndCompare(page, PAGE_URL + "#" + EARLIER);
  assert.equal(page.get("since").hidden, false);
  assert.equal(page.get("compare-clear").hidden, false);
  assert.equal(page.get("since-overall").textContent, "Overall score: 29%, Ad hoc last time. 39%, Ad hoc now. Up 10 percentage points.");
  assert.deepEqual(page.get("since-rows").children.map((row) => row.children.map((cell) => cell.textContent)), [
    ["CRM data quality", "13%", "33%", "Up 20"],
    ["Lead routing and speed to lead", "27%", "40%", "Up 13"],
    ["Pipeline and forecasting", "60%", "60%", "No change"],
    ["Reporting and attribution", "17%", "33%", "Up 16"],
    ["Tools and automation", "47%", "47%", "No change"],
    ["AI and agent readiness", "0%", "20%", "Up 20"],
  ]);
  page.get("since-rows").children.forEach((row) => assert.equal(row.children[0].attributes.scope, "row"));
  assert.equal(
    page.get("since-note").textContent,
    "Changes are in percentage points. The earlier run had 29 of 30 questions answered. 2 questions were not compared. A question that was blank or marked Does not apply either time is left out."
  );
  const lists = page.get("since-lists").children;
  assert.deepEqual(lists.filter((node) => node.tagName === "h4").map((node) => node.textContent), ["Moved up: 9", "Moved down: 2", "Gaps closed: 4", "New gaps: 1"]);
  assert.deepEqual(lists.filter((node) => node.tagName === "ul").map((node) => node.children.length), [9, 2, 4, 1]);
  assert.equal(
    lists[1].children[0].textContent,
    "How are duplicate accounts, contacts and leads handled? CRM data qualityLast time: Nobody checks for duplicates.Now: Duplicates are cleaned up by hand when someone complains."
  );
  // The current results are untouched.
  assert.deepEqual(page.answers(), EXAMPLE.answers);
  assert.equal(page.get("overall-score").textContent, "39%, Ad hoc");
  assert.equal(page.get("area-rows").children.length, 6);
});

test("a pasted link is emptied from its field once read, and never reaches the address or the copied link", () => {
  const page = openPage();
  page.click("load-example");
  pasteAndCompare(page, "https://example.com/some/copy/#" + EARLIER);
  assert.equal(page.get("earlier").value, "");
  assert.deepEqual(page.replaced, []);
  assert.equal(page.location.hash, "");
  assert.equal(page.location.href, PAGE_URL);
  page.click("copy-link");
  assert.deepEqual(page.copied, [PAGE_URL + "#a=12101310022123112n1x301120n102"]);
  page.made.forEach((node) => {
    assert.ok(!node.text.includes("example.com/some"));
    assert.ok(!String(node.value).includes("example.com/some"));
    assert.ok(node.href === undefined || !String(node.href).includes("example.com"));
    Object.keys(node.attributes).forEach((key) => assert.ok(!node.attributes[key].includes("example.com")));
  });
});

test("just the answers part works, and so does pressing Enter in the field", () => {
  const page = openPage();
  page.click("load-example");
  page.get("earlier").value = "  " + EARLIER + "\n";
  page.get("earlier").listeners.keydown.forEach((handler) => handler({ key: "a" }));
  assert.equal(page.get("since").hidden, true);
  page.get("earlier").listeners.keydown.forEach((handler) => handler({ key: "Enter" }));
  assert.equal(page.get("since").hidden, false);
  assert.match(page.get("compare-status").textContent, /^Comparing with the earlier run\./);
});

test("the comparison follows the answers as they change, and the earlier run stays as it was", () => {
  const page = openPage();
  page.click("load-example");
  pasteAndCompare(page, EARLIER);
  page.pick("crm-duplicates", 3);
  assert.equal(page.get("since-rows").children[0].textContent, "CRM data quality13%47%Up 34");
  assert.match(page.get("since-overall").textContent, /^Overall score: 29%, Ad hoc last time\. 41%, Managed now\. Up 12 percentage points\.$/);
  assert.equal(page.get("since-lists").children[0].textContent, "Moved up: 9");
  assert.equal(page.get("since-lists").children.filter((node) => node.tagName === "h4")[2].textContent, "Gaps closed: 5");
});

test("Clear answers drops the earlier run, so one new answer is not compared with it", () => {
  const page = openPage();
  page.click("load-example");
  pasteAndCompare(page, EARLIER);
  assert.equal(page.get("since").hidden, false);
  page.click("clear");
  assert.equal(page.get("results-body").hidden, true);
  assert.equal(page.get("since").hidden, true);
  assert.equal(page.get("compare-clear").hidden, true);
  assert.equal(page.get("since-rows").children.length, 0);
  assert.equal(page.get("compare-status").textContent, "Comparison removed.");
  assert.equal(page.get("start-status").textContent, "Answers cleared. The comparison was removed too.");
  page.pick("crm-duplicates", 3);
  assert.equal(page.get("overall-score").textContent, "100%, Engineered");
  assert.equal(page.get("since").hidden, true);
  assert.equal(page.get("since-overall").textContent.includes("29%"), false);
  page.click("copy-summary");
  assert.ok(!page.copied[0].includes("Since last time"));
  // With no earlier run to drop, the message is the plain one.
  page.click("clear");
  assert.equal(page.get("start-status").textContent, "Answers cleared.");
});

test("Load an example drops the earlier run too, and the example can then be compared afresh", () => {
  const page = openPage();
  page.pick("crm-duplicates", 3);
  pasteAndCompare(page, EARLIER);
  assert.equal(page.get("since").hidden, false);
  page.click("load-example");
  assert.deepEqual(page.answers(), EXAMPLE.answers);
  assert.equal(page.get("since").hidden, true);
  assert.equal(page.get("compare-status").textContent, "Comparison removed.");
  assert.equal(page.get("start-status").textContent, "Example loaded. It is a made-up company. The comparison was removed.");
  pasteAndCompare(page, EARLIER);
  assert.match(page.get("since-overall").textContent, /Up 10 percentage points\.$/);
  const fresh = openPage();
  fresh.click("load-example");
  assert.equal(fresh.get("start-status").textContent, "Example loaded. It is a made-up company.");
});

test("Since last time says how many questions are answered now when the retake is part way through", () => {
  const page = openPage();
  page.pick("crm-duplicates", 3);
  pasteAndCompare(page, EARLIER);
  assert.match(page.get("since-overall").textContent, /^Overall score: 29%, Ad hoc last time\. 100%, Engineered now\. Up 71 percentage points\.$/);
  assert.equal(
    page.get("since-note").textContent,
    "Changes are in percentage points. The earlier run had 29 of 30 questions answered. This run has 1 of 30 answered so far. 29 questions were not compared. A question that was blank or marked Does not apply either time is left out."
  );
  assert.equal(page.get("since-rows").children[1].children[3].textContent, "No score now");
  // With every question answered the note stays as it was.
  const full = openPage("#a=" + "3".repeat(30));
  pasteAndCompare(full, EARLIER);
  assert.doesNotMatch(full.get("since-note").textContent, /This run has/);
});

test("an old link still opens, and can then be compared with a link pasted in", () => {
  const page = openPage("#a=12101310022123112n1x301120n102");
  assert.deepEqual(page.answers(), EXAMPLE.answers);
  pasteAndCompare(page, "#" + EARLIER);
  assert.match(page.get("since-overall").textContent, /Up 10 percentage points\.$/);
});

test("a share link opened in a page that is already open drops the earlier run and the example's name", () => {
  const page = openPage();
  page.click("load-example");
  pasteAndCompare(page, EARLIER);
  assert.equal(page.get("since").hidden, false);
  assert.equal(page.get("company").value, EXAMPLE.company);
  page.openLink("#a=" + "3".repeat(30));
  assert.deepEqual(page.answers(), QUESTIONS.map(() => 3));
  // The earlier run belonged to the answers that were here before, so it goes.
  assert.equal(page.get("since").hidden, true);
  assert.equal(page.get("compare-clear").hidden, true);
  assert.equal(page.get("since-rows").children.length, 0);
  assert.equal(page.get("compare-status").textContent, "Comparison removed.");
  assert.equal(page.get("start-status").textContent, "Answers loaded from the link. The comparison was removed.");
  // So does the made-up company's name, which is not the name of whoever sent the link.
  assert.equal(page.get("company").value, "");
  assert.equal(page.get("print-company").textContent, "");
  page.click("copy-summary");
  assert.equal(page.copied[0].split("\n")[0], "## GTM Systems Scorecard");
  assert.ok(!page.copied[0].includes("Since last time"));
  page.click("save-csv");
  assert.ok(page.downloads[0].text.split("\r\n")[0].endsWith(",Free tool,Why it ranks here"));
  // The link can be compared afresh.
  pasteAndCompare(page, EARLIER);
  assert.match(page.get("since-overall").textContent, /^Overall score: 29%, Ad hoc last time\. 100%, Engineered now\. Up 71 percentage points\.$/);
});

test("a share link opened in an open page keeps a company name that was typed, and a link that is not one changes nothing", () => {
  const page = openPage();
  page.click("load-example");
  page.get("company").value = "Typed Co";
  page.get("company").fire("input");
  pasteAndCompare(page, EARLIER);
  // A fragment that is not a set of answers leaves the comparison and the name alone.
  page.openLink("#results");
  assert.equal(page.get("since").hidden, false);
  assert.equal(page.get("company").value, "Typed Co");
  page.openLink("#a=" + "2".repeat(30));
  assert.equal(page.get("since").hidden, true);
  assert.equal(page.get("company").value, "Typed Co");
  assert.equal(page.get("print-company").textContent, "Typed Co");
  // With no earlier run to drop, the message is the plain one.
  const fresh = openPage();
  fresh.openLink("#a=" + "2".repeat(30));
  assert.equal(fresh.get("start-status").textContent, "Answers loaded from the link.");
  assert.equal(openPage("#a=" + "2".repeat(30)).get("start-status").textContent, "Answers loaded from the link.");
});

test("Remove comparison takes the section away and the downloads go back to what they were", () => {
  const page = openPage();
  page.click("load-example");
  page.click("copy-summary");
  page.click("save-csv");
  pasteAndCompare(page, EARLIER);
  page.click("copy-summary");
  page.click("save-csv");
  page.click("compare-clear");
  assert.equal(page.get("since").hidden, true);
  assert.equal(page.get("compare-clear").hidden, true);
  assert.equal(page.get("since-rows").children.length, 0);
  assert.equal(page.get("since-lists").children.length, 0);
  assert.equal(page.get("compare-status").textContent, "Comparison removed.");
  page.click("copy-summary");
  page.click("save-csv");
  assert.equal(page.copied[2], page.copied[0]);
  assert.equal(page.downloads[2].text, page.downloads[0].text);
  assert.ok(!page.copied[0].includes("Since last time"));
  assert.match(page.copied[1], /\n### Since last time\n\nCompared with an earlier set of answers, pasted in as a link\.\n\n- \*\*Overall score:\*\* 29%, Ad hoc last time\. 39%, Ad hoc now\. Up 10 percentage points\.\n/);
  const lines = page.downloads[1].text.split("\r\n");
  assert.equal(lines.length, 31);
  assert.ok(lines[0].endsWith(",Free tool,Why it ranks here,Area score % last time,Answer last time,Points last time,Change since last time,Gap since last time"));
  assert.ok(lines[1].endsWith(",13,Nobody checks for duplicates.,0,Up,"));
  assert.equal(page.downloads[0].text.split("\r\n")[0].endsWith(",Free tool,Why it ranks here"), true);
  assert.deepEqual(page.downloads.map((file) => file.name), Array(3).fill("gtm-systems-scorecard-results.csv"));
});

for (const [name, text] of [
  ["a script tag", "<script>alert(1)</script>"],
  ["a script tag where the answers go", PAGE_URL + "#a=<script>alert(document.domain)</script>"],
  ["an image with a handler, padded to 30 characters", "#a=<img src=x onerror=alert(1)>12"],
  ["a javascript address", "javascript:alert(document.cookie)"],
  ["a javascript address in front of real answers", "javascript:alert(1)//#" + EARLIER],
  ["a data address in front of real answers", "data:text/html,<b>x</b>#" + EARLIER],
  ["markup in front of real answers", '"><svg onload=alert(1)>#' + EARLIER],
  ["a prototype key", "__proto__[polluted]=1&constructor[prototype][y]=2"],
  ["31 answers", "a=" + "1".repeat(31)],
  ["a level that does not exist", "a=" + "4".repeat(30)],
  ["a megabyte of text", "a=" + "1".repeat(1000000)],
  ["a link to some other page", "https://bad.example/steal?x=1"],
  ["a spreadsheet formula", '=HYPERLINK("http://bad.example","x")'],
]) {
  test(`pasting ${name} is ignored with a plain message and changes nothing`, () => {
    const page = openPage();
    page.click("load-example");
    const before = page.made.length;
    pasteAndCompare(page, text);
    assert.equal(page.get("compare-status").textContent, "That is not a link from this scorecard, so it was ignored. Nothing changed.");
    assert.equal(page.get("since").hidden, true);
    assert.equal(page.get("compare-clear").hidden, true);
    assert.deepEqual(page.answers(), EXAMPLE.answers);
    assert.equal(page.get("overall-score").textContent, "39%, Ad hoc");
    assert.deepEqual(page.replaced, []);
    assert.equal(page.location.href, PAGE_URL);
    // Nothing was built from it, and no part of it was written anywhere but the field it was typed in.
    assert.equal(page.made.length, before);
    const marker = text.slice(0, 12);
    page.made.forEach((node) => {
      if (node.id === "earlier") return;
      assert.ok(!node.text.includes(marker));
      assert.ok(!String(node.value).includes(marker));
      assert.ok(node.href === undefined || !String(node.href).includes(marker));
      Object.keys(node.attributes).forEach((key) => assert.ok(!node.attributes[key].includes(marker)));
    });
    assert.equal(({}).polluted, undefined);
    // The same paste on top of a good comparison leaves that comparison alone.
    pasteAndCompare(page, EARLIER);
    pasteAndCompare(page, text);
    assert.equal(page.get("since").hidden, false);
    assert.match(page.get("since-overall").textContent, /Up 10 percentage points\.$/);
    page.click("copy-summary");
    assert.ok(!page.copied[0].includes(marker));
  });
}

test("an empty field and a link with no answers each get their own plain message", () => {
  const page = openPage();
  page.click("load-example");
  page.click("compare");
  assert.equal(page.get("compare-status").textContent, "Paste a link first.");
  pasteAndCompare(page, "a=" + "-".repeat(30));
  assert.equal(page.get("compare-status").textContent, "That link has no answers in it, so there is nothing to compare.");
  assert.equal(page.get("since").hidden, true);
});

test("comparing makes no new kind of link, sets no attribute but a table scope, and saves nothing", () => {
  const page = openPage();
  page.click("load-example");
  const links = page.made.filter((node) => node.tagName === "a").length;
  const before = page.made.length;
  pasteAndCompare(page, EARLIER);
  const added = page.made.slice(before);
  assert.ok(added.length > 0);
  // Redrawing the results makes the same gap links again, to the fixed tool pages. Nothing else is a link.
  const allowed = Object.keys(TOOLS).map((id) => TOOLS[id].url);
  assert.equal(added.filter((node) => node.tagName === "a").length, links);
  added.forEach((node) => {
    if (node.tagName === "a") return assert.ok(allowed.includes(node.href), node.href);
    Object.keys(node.attributes).forEach((key) => assert.ok(["scope", "class", "viewBox", "preserveAspectRatio", "aria-hidden", "focusable", "x", "y", "width", "height", "x1", "x2", "y1", "y2", "for", "start"].includes(key), key));
    assert.equal(node.href, undefined);
  });
  assert.deepEqual(page.downloads, []);
  assert.deepEqual(page.copied, []);
});

test("the Since last time section prints, and the field and its buttons do not", () => {
  const flat = html.replace(/\s+/g, " ");
  const controls = flat.slice(flat.indexOf('<div class="no-print"> <h3 id="compare-title">'), flat.indexOf('<div id="since" hidden>'));
  ["earlier", "compare", "compare-clear", "compare-status", "compare-reminder"].forEach((id) => assert.ok(controls.includes(`id="${id}"`), id));
  const since = flat.slice(flat.indexOf('<div id="since" hidden>'), flat.indexOf('<h3 id="areas-title">'));
  assert.doesNotMatch(since, /no-print/);
  assert.match(since, /<h3 id="since-title">Since last time<\/h3>/);
});

// Combine several people's answers. Links are pasted one on each line, read
// by the strict reader, and set side by side.
const TEAM_TEXT = EXAMPLE.people.map((person) => person[0] + " " + person[1]).join("\n");
const TEAM_OVERALL = "3 people. Overall scores run from 39% to 40%. People disagree on 11 of 30 questions and agree on 19.";

function pasteAndCombine(page, text) {
  page.get("team-links").value = text;
  page.click("team-combine");
}

test("pasted lines reach one function, the strict reader, and are never opened, stored or written out", () => {
  const app = read("app.js");
  const reader = app.slice(app.indexOf("function combinePasted()"), app.indexOf("// The answers travel in the part of the address"));
  assert.ok(reader.length > 0);
  assert.match(reader, /var read = Share\.decodeLines\(box\.value, QUESTIONS\.length, Score\.MIN_PEOPLE, Score\.MAX_PEOPLE\);/);
  assert.match(reader, /if \(!read\.runs\) \{\s+status\.textContent = teamError\(read\);\s+return;/);
  assert.match(reader, /return \{ label: Report\.cleanCompany\(run\.label\), answers: Score\.normalizeAnswers\(QUESTIONS, run\.answers\) \};/);
  // The reader is called in one more place, for the history of runs, with limits of its own.
  assert.deepEqual(app.match(/Share\.decodeLines\([^;]+;/g), [
    "Share.decodeLines(pasted.value, QUESTIONS.length, Score.MIN_RUNS, Score.MAX_RUNS);",
    "Share.decodeLines(box.value, QUESTIONS.length, Score.MIN_PEOPLE, Score.MAX_PEOPLE);",
  ]);
  // The box is read in that function only. The other uses write the page's own text into it, or empty it.
  assert.deepEqual(app.match(/byId\("team-links"\)[^;\n]*/g), ['byId("team-links")', 'byId("team-links").value = read.runs', 'byId("team-links")', 'byId("team-links").value = Data.EXAMPLE.people', 'byId("team-links").value = ""']);
  assert.equal(app.match(/box\.value/g).length, 6);
  // The one new write is a combined set from a link: checked names and fixed answer characters, as lines for this same reader.
  assert.match(app, /byId\("team-links"\)\.value = read\.runs\s+\.map\(function \(run\) \{\s+return \(run\.label === "" \? "" : run\.label \+ \(\/\[:,=\]\$\/\.test\(run\.label\) \? ": " : " "\)\) \+ Share\.encode\(run\.answers\);\s+\}\)\s+\.join\("\\n"\);\s+byId\("team-rule-pick"\)\.value = read\.rule === "common" \? "common" : "lowest";\s+combinePasted\(\);/);
  // Nothing in the reader builds a link, moves the page or sets an attribute.
  assert.doesNotMatch(reader, /href|location|history|setAttribute|window\.open|new URL|createElement|make\(/);
  // A refusal names a line by its number and nothing else from the text.
  const errors = app.slice(app.indexOf("function teamError("), app.indexOf("// Reads the pasted lines with the strict reader"));
  assert.ok(errors.length > 0);
  assert.doesNotMatch(errors, /value|label\b(?!")|runs/);
  assert.match(html, /<textarea id="team-links" rows="5" maxlength="30000" autocomplete="off" spellcheck="false"/);
});

test("a fresh page shows no combined answers, and the section is left out of a printed report", () => {
  const page = openPage();
  assert.equal(page.get("team-results").hidden, true);
  assert.equal(page.get("team-clear").hidden, true);
  page.click("load-example");
  assert.equal(page.get("team-results").hidden, true);
  const flat = html.replace(/\s+/g, " ");
  assert.match(flat, /<section id="team" class="results team no-print" aria-labelledby="team-title">/);
  assert.match(read("app.js"), /byId\("team"\)\.className = shown \? "results team" : "results team no-print";/);
  // The only classes a script changes after a node is made are this one and the same for the history of runs.
  assert.deepEqual(read("app.js").match(/\.className = [^;]+;/g), ['.className = className;', '.className = "offscreen";', '.className = shown ? "results team" : "results team no-print";', '.className = shown ? "results history" : "results history no-print";']);
});

test("the three made-up people combine into the figures the scoring tests expect", () => {
  const page = openPage();
  page.click("team-example");
  assert.equal(page.get("team-links").value, TEAM_TEXT);
  assert.equal(page.get("team-results").hidden, false);
  assert.equal(page.get("team-clear").hidden, false);
  assert.equal(page.get("team").className, "results team");
  assert.equal(page.get("team-overall").textContent, TEAM_OVERALL);
  assert.equal(page.get("team-status").textContent, "Three made-up people loaded and combined. The results are below.");
  const cells = (id) => page.get(id).children.map((row) => row.children.map((cell) => cell.textContent));
  assert.deepEqual(cells("team-people-rows"), [
    ["Ops lead", "39%, Ad hoc", "30 of 30"],
    ["Sales lead", "40%, Managed", "30 of 30"],
    ["Marketing lead", "40%, Managed", "30 of 30"],
  ]);
  assert.deepEqual(cells("team-area-rows"), [
    ["CRM data quality", "33%", "33%", "0"],
    ["Lead routing and speed to lead", "40%", "53%", "13"],
    ["Pipeline and forecasting", "60%", "73%", "13"],
    ["Reporting and attribution", "33%", "33%", "0"],
    ["Tools and automation", "40%", "47%", "7"],
    ["AI and agent readiness", "7%", "27%", "20"],
    ["Overall", "39%", "40%", "1"],
  ]);
  assert.match(page.get("team-rule").textContent, /^People disagree on a question when two or more of them answered it/);
  assert.equal(page.get("team-agree").hidden, true);
  const items = page.get("team-disagreements").children;
  assert.equal(items.length, 11);
  assert.equal(
    items[0].textContent,
    "Do you know how long a new lead waits for a first response? Lead routing and speed to lead" +
      "2 people: It was measured once, or is estimated from memory. (Ops lead, Marketing lead)" +
      "1 person: It is worked out for each lead from timestamps, with the median and the slowest tenth, and reviewed every week. (Sales lead)"
  );
  assert.deepEqual(page.get("team-question-head").children.map((cell) => cell.textContent), ["Question", "0 points", "1 point", "2 points", "3 points", "Not sure", "Does not apply", "Not answered", "People disagree"]);
  page.get("team-question-head").children.forEach((cell) => assert.equal(cell.attributes.scope, "col"));
  const rows = page.get("team-question-rows").children;
  assert.equal(rows.length, 30);
  assert.deepEqual(rows[0].children.map((cell) => cell.textContent), ["1. How are duplicate accounts, contacts and leads handled?", "0", "2", "1", "0", "0", "0", "0", "Yes"]);
  assert.equal(rows.filter((row) => row.className === "disagree").length, 11);
  rows.forEach((row) => {
    assert.equal(row.children[0].attributes.scope, "row");
    assert.equal(row.className === "disagree", row.children[8].textContent === "Yes");
    // The counts and the blanks in a row add up to the number of people.
    assert.equal(row.children.slice(1, 8).reduce((sum, cell) => sum + Number(cell.textContent), 0), 3);
  });
  // The answers on the page and the address are untouched.
  assert.deepEqual(page.answers(), QUESTIONS.map(() => null));
  assert.equal(page.get("results-body").hidden, true);
  assert.deepEqual(page.replaced, []);
});

test("whole share links work as lines, an old link included, and names are optional", () => {
  const page = openPage();
  pasteAndCombine(page, "Ana " + PAGE_URL + "#" + EXAMPLE.people[0][1] + "\r\n\r\n" + PAGE_URL + "#" + EARLIER + "\r\n");
  assert.equal(page.get("team-status").textContent, "Combined 2 sets of answers. The results are below.");
  assert.deepEqual(page.get("team-people-rows").children.map((row) => row.children.map((cell) => cell.textContent)), [
    ["Ana", "39%, Ad hoc", "30 of 30"],
    ["Person 2", "29%, Ad hoc", "29 of 30"],
  ]);
  // The same two runs that Retake and compare sets side by side.
  assert.equal(page.get("team-area-rows").children[0].textContent, "CRM data quality13%33%20");
  assert.equal(page.get("team-area-rows").children[6].textContent, "Overall29%39%10");
  // The links are not written anywhere but the box they were typed in.
  page.made.forEach((node) => {
    if (node.id === "team-links") return;
    assert.ok(!node.text.includes("shenrydev.github.io"));
    assert.ok(node.href === undefined || !String(node.href).includes("a="));
  });
});

test("the combined summary and CSV are built from the set, under fixed names, with nothing sent", () => {
  const page = openPage();
  page.get("company").value = "Typed Co";
  page.click("team-copy");
  page.click("team-csv");
  assert.deepEqual(page.copied, []);
  assert.deepEqual(page.downloads, []);
  page.click("team-example");
  page.click("team-copy");
  assert.equal(page.copied.length, 1);
  assert.equal(page.copied[0].split("\n")[0], "## GTM Systems Scorecard, several people's answers: Typed Co");
  assert.ok(page.copied[0].includes("| Do you know how long a new lead waits for a first response? | Lead routing and speed to lead | 0 | 2 | 0 | 1 | 0 | 0 | 0 | 1 to 3 |"));
  assert.equal(page.get("team-copy-status").textContent, "Combined summary copied.");
  page.click("team-csv");
  assert.deepEqual(page.downloads.map((file) => file.name), ["gtm-systems-scorecard-combined-answers.csv"]);
  const lines = page.downloads[0].text.split("\r\n");
  assert.equal(lines.length, 31);
  assert.ok(lines[0].startsWith("\ufeffCompany,Area,Area score lowest %,Area score highest %,Question,People who answered,0 points,"));
  assert.ok(lines[0].endsWith(",People disagree,Lowest points,Highest points,Answer from Ops lead,Answer from Sales lead,Answer from Marketing lead,Combined answer,Combined by"));
  assert.equal(lines.slice(1).filter((line) => line.includes(",Yes,")).length, 11);
  assert.equal(page.get("team-copy-status").textContent, "Saved gtm-systems-scorecard-combined-answers.csv.");
  // The results' own status line is not used for the combined set.
  assert.equal(page.get("copy-status").textContent, "");
});

test("when the clipboard is not there the combined summary goes to its own read-only box", () => {
  const page = openPage();
  page.click("team-example");
  const real = page.copied.length;
  // A clipboard that refuses, as on a page opened from a file.
  const app = read("app.js");
  assert.match(app, /else showCopyBox\(text, boxLabel, prefix\);/);
  assert.match(app, /prefix = prefix === "team-" \|\| prefix === "history-" \? prefix : "";/);
  assert.match(app, /statusId = statusId === "team-copy-status" \? statusId : "copy-status";/);
  assert.match(html, /<textarea id="team-copy-text" rows="8" readonly><\/textarea>/);
  assert.equal(page.get("team-copy-box").hidden, true);
  assert.equal(page.copied.length, real);
});

for (const [name, bad] of [
  ["a script tag", "<script>alert(1)</script>"],
  ["a script tag where the answers go", PAGE_URL + "#a=<script>alert(document.domain)</script>"],
  ["an image with a handler, padded to 30 characters", "#a=<img/src=x/onerror=alert(1)>12"],
  ["a javascript address", "javascript:alert(document.cookie)"],
  ["a javascript address in front of real answers", "javascript:alert(1)//#" + EARLIER],
  ["a data address in front of real answers", "data:text/html,<b>x</b>#" + EARLIER],
  ["markup in front of real answers", '"><svg/onload=alert(1)>#' + EARLIER],
  ["a prototype key", "__proto__[polluted]=1&constructor[prototype][y]=2"],
  ["31 answers", "a=" + "1".repeat(31)],
  ["a level that does not exist", "a=" + "4".repeat(30)],
  ["a link to some other page", "https://bad.example/steal?x=1"],
  ["a spreadsheet formula", '=HYPERLINK("http://bad.example","x")'],
]) {
  test(`a paste where one line is ${name} is refused whole and changes nothing`, () => {
    const page = openPage();
    const before = page.made.length;
    pasteAndCombine(page, "Ana " + EARLIER + "\n" + bad + "\nBen " + EXAMPLE.people[0][1]);
    assert.equal(page.get("team-status").textContent, "Line 2 does not end in a link from this scorecard, so none were read. Nothing changed.");
    assert.equal(page.get("team-results").hidden, true);
    assert.equal(page.get("team-clear").hidden, true);
    assert.equal(page.get("team").className, "results team no-print");
    // Nothing was built from it, the good lines included, and no part of it was written anywhere but its own box.
    assert.equal(page.made.length, before);
    const marker = bad.slice(0, 12);
    page.made.forEach((node) => {
      if (node.id === "team-links") return;
      assert.ok(!node.text.includes(marker));
      assert.ok(!node.text.includes("Ana"));
      assert.ok(!String(node.value).includes(marker));
      assert.ok(node.href === undefined || !String(node.href).includes(marker));
      Object.keys(node.attributes).forEach((key) => assert.ok(!node.attributes[key].includes(marker)));
    });
    assert.equal(({}).polluted, undefined);
    assert.deepEqual(page.replaced, []);
    assert.equal(page.location.href, PAGE_URL);
    // The same paste on top of a good set leaves that set alone.
    page.click("team-example");
    pasteAndCombine(page, "Ana " + EARLIER + "\n" + bad);
    assert.equal(page.get("team-overall").textContent, TEAM_OVERALL);
    page.click("team-copy");
    assert.ok(!page.copied[0].includes(marker));
    assert.ok(!page.copied[0].includes("Ana"));
  });
}

test("too few lines, too many, too much text, an empty link and a long name each get a plain message", () => {
  const page = openPage();
  const link = EXAMPLE.people[0][1];
  page.click("team-combine");
  assert.equal(page.get("team-status").textContent, "Paste at least 2 links first, one on each line.");
  pasteAndCombine(page, link);
  assert.equal(page.get("team-status").textContent, "Paste at least 2 links, one on each line.");
  pasteAndCombine(page, Array(13).fill(link).join("\n"));
  assert.equal(page.get("team-status").textContent, "That is more than 12 lines, so none were read. Nothing changed.");
  pasteAndCombine(page, link + "\n" + link + "\n" + "x".repeat(30000));
  assert.equal(page.get("team-status").textContent, "That is too much text, so it was not read. Nothing changed.");
  pasteAndCombine(page, link + "\n" + link + "\nAna a=" + "-".repeat(30));
  assert.equal(page.get("team-status").textContent, "Line 3 is a link with no answers in it, so none were read. Nothing changed.");
  pasteAndCombine(page, "N".repeat(41) + " " + link + "\n" + link);
  assert.equal(page.get("team-status").textContent, "Line 1 has a name that is over 40 characters or is not plain text, so none were read. Nothing changed.");
  assert.equal(page.get("team-results").hidden, true);
  pasteAndCombine(page, Array(12).fill(link).join("\n"));
  assert.equal(page.get("team-status").textContent, "Combined 12 sets of answers. The results are below.");
  assert.equal(page.get("team-people-rows").children.length, 12);
});

test("a hostile name only ever lands as plain text, escaped in Markdown and neutralized in the CSV", () => {
  const page = openPage();
  const names = ['=HYPERLINK("http://bad.example")', "<img src=x onerror=alert(1)>", "[x](javascript:alert(1))", "__proto__"];
  const before = page.made.length;
  pasteAndCombine(page, names.map((name, index) => name + " a=" + String(index).repeat(30)).join("\n"));
  assert.deepEqual(page.get("team-people-rows").children.map((row) => row.children[0].textContent), names);
  const added = page.made.slice(before);
  // Every node made is a table part, a list part or plain text, and none is a link, an image or a script.
  added.forEach((node) => {
    assert.ok(["tr", "th", "td", "li", "p", "strong", "span", "#text"].includes(node.tagName), node.tagName);
    assert.equal(node.href, undefined);
    Object.keys(node.attributes).forEach((key) => {
      assert.equal(key, "scope");
      assert.ok(["row", "col"].includes(node.attributes[key]));
    });
    assert.ok(["", "gap", "gap-title", "gap-area", "gap-label", "team-who", "disagree"].includes(node.className), node.className);
  });
  assert.ok(added.some((node) => node.text === " (" + names[0] + ")"));
  page.click("team-copy");
  assert.ok(page.copied[0].includes('| =HYPERLINK("http\\://bad.example") | 0%, Ad hoc | 30 of 30 |'));
  assert.ok(page.copied[0].includes("| &lt;img src=x onerror=alert(1)&gt; | 33%, Ad hoc | 30 of 30 |"));
  assert.ok(page.copied[0].includes("| \\[x\\](javascript:alert(1)) | 67%, Measured | 30 of 30 |"));
  assert.doesNotMatch(page.copied[0], /<img|[^\\]\[x\]/);
  page.click("team-csv");
  const head = page.downloads[0].text.split("\r\n")[0];
  assert.ok(head.endsWith(',"Answer from =HYPERLINK(""http://bad.example"")",Answer from <img src=x onerror=alert(1)>,Answer from [x](javascript:alert(1)),Answer from __proto__,Combined answer,Combined by'));
  page.downloads[0].text.split("\r\n").forEach((line) => assert.doesNotMatch(line.replace(/^\ufeff/, ""), /(^|,)"?[=+\-@]/, line.slice(0, 60)));
  assert.equal(({}).polluted, undefined);
});

test("Add the answers on this page puts them on a new line as the text a link carries, and they combine", () => {
  const page = openPage();
  page.click("team-add");
  assert.equal(page.get("team-status").textContent, "Answer a question on this page first.");
  assert.equal(page.get("team-links").value, "");
  page.click("load-example");
  page.get("company").value = "Secret Co";
  page.click("team-add");
  assert.equal(page.get("team-links").value, EXAMPLE.people[0][1] + "\n");
  page.get("team-links").value = "Ben " + EARLIER;
  page.click("team-add");
  assert.equal(page.get("team-links").value, "Ben " + EARLIER + "\n" + EXAMPLE.people[0][1] + "\n");
  assert.ok(!page.get("team-links").value.includes("Secret"));
  page.click("team-combine");
  assert.deepEqual(page.get("team-people-rows").children.map((row) => row.children[0].textContent), ["Ben", "Person 2"]);
  assert.deepEqual(page.replaced, []);
  assert.equal(page.location.href, PAGE_URL);
});

test("the combined set stays through Clear answers, Load an example and an opened link, and goes with Remove", () => {
  const page = openPage();
  page.click("team-example");
  page.click("load-example");
  page.click("clear");
  page.openLink("#a=" + "3".repeat(30));
  assert.equal(page.get("team-overall").textContent, TEAM_OVERALL);
  assert.equal(page.get("team-results").hidden, false);
  // It is no part of the results' own summary, CSV, plan or link.
  page.click("copy-summary");
  page.click("save-csv");
  page.click("copy-link");
  assert.ok(!page.copied[0].includes("several people"));
  assert.ok(!page.downloads[0].text.includes("Ops lead"));
  assert.equal(page.copied[1], PAGE_URL + "#a=" + "3".repeat(30));
  page.click("team-clear");
  assert.equal(page.get("team-results").hidden, true);
  assert.equal(page.get("team-clear").hidden, true);
  assert.equal(page.get("team").className, "results team no-print");
  assert.equal(page.get("team-links").value, "");
  assert.equal(page.get("team-overall").textContent, "");
  ["team-people-rows", "team-area-rows", "team-disagreements", "team-question-head", "team-question-rows"].forEach((id) => assert.equal(page.get(id).children.length, 0, id));
  assert.equal(page.get("team-status").textContent, "Combined answers removed.");
  const copies = page.copied.length;
  page.click("team-copy");
  assert.equal(page.copied.length, copies);
});

test("people who all agree get a plain line and no list of disagreements", () => {
  const page = openPage();
  pasteAndCombine(page, EARLIER + "\n" + EARLIER);
  assert.equal(page.get("team-agree").hidden, false);
  assert.equal(page.get("team-disagreements").hidden, true);
  assert.equal(page.get("team-rule").textContent, "");
  assert.equal(page.get("team-overall").textContent, "2 people. Overall scores run from 29%. People disagree on 0 of 30 questions and agree on 29.");
  // The question both left blank has no flag.
  assert.equal(page.get("team-question-rows").children[29].children[8].textContent, "");
});

test("the combined results print, and the box, its buttons and the copy box do not", () => {
  const flat = html.replace(/\s+/g, " ");
  const section = flat.slice(flat.indexOf('<section id="team"'), flat.indexOf('<section id="history"'));
  const controls = section.slice(0, section.indexOf('<div id="team-results" hidden>'));
  assert.match(controls, /<h2 id="team-title">Combine several people's answers<\/h2> <div class="no-print">/);
  ["team-links", "team-combine", "team-add", "team-example", "team-clear", "team-status"].forEach((id) => assert.ok(controls.includes(`id="${id}"`), id));
  const results = section.slice(section.indexOf('<div id="team-results" hidden>'));
  assert.match(results, /<div class="actions no-print"> <button type="button" id="team-copy"/);
  assert.match(results, /<div id="team-copy-box" class="copy-box no-print" hidden>/);
  // The rule to pick and the two buttons under the combined set of answers do not print either.
  assert.match(results, /<div class="field no-print"> <label for="team-rule-pick">/);
  assert.match(results, /<div class="actions no-print"> <button type="button" id="team-plan"/);
  assert.equal(results.match(/no-print/g).length, 4);
  assert.match(results, /This is not a benchmark against other companies\./);
  assert.match(flat, /The links are read on this page\. They are never opened, stored or sent\./);
});

// An effort and an owner on each gap. Both are set under the gap, kept by
// the question's position, and carried by the plan, the CSV and the link.
const NOTES_LINK = "#a=12101310022123112n1x301120n102&e=---l----s------s-s---m---lm-s-&o=---0----1------0-2---0---11-1-&n=Sales%20lead,Ops%20lead,Marketing%20lead";

function setNote(page, id, effort, owner) {
  if (effort !== undefined) {
    page.get("effort-" + id).value = effort;
    page.get("effort-" + id).fire("change");
  }
  if (owner !== undefined) {
    page.get("owner-" + id).value = owner;
    page.get("owner-" + id).fire("input");
  }
}

test("every gap has an effort to pick and an owner to type, each with a label, and neither is set to start with", () => {
  const page = openPage();
  page.click("load-example");
  const gaps = page.get("top-three").children.concat(page.get("rest").children);
  assert.equal(gaps.length, 19);
  gaps.forEach((item) => {
    const box = item.children.filter((node) => node.className === "gap-plan no-print");
    assert.equal(box.length, 1);
    const fields = box[0].children;
    assert.deepEqual(fields.map((field) => field.children.map((node) => node.tagName)), [["label", "select"], ["label", "input"]]);
    const [effortLabel, select] = fields[0].children;
    const [ownerLabel, input] = fields[1].children;
    assert.equal(effortLabel.textContent, "Effort");
    assert.equal(ownerLabel.textContent, "Owner");
    assert.match(select.id, /^effort-[a-z-]+$/);
    assert.equal(input.id, "owner-" + select.id.slice(7));
    assert.equal(effortLabel.attributes.for, select.id);
    assert.equal(ownerLabel.attributes.for, input.id);
    assert.deepEqual(select.children.map((choice) => [choice.value, choice.textContent]), [["", "Not set"], ["s", "Small"], ["m", "Medium"], ["l", "Large"]]);
    assert.equal(select.value, "");
    assert.equal(input.value, "");
    assert.equal(input.type, "text");
    assert.equal(input.maxLength, 40);
    // The line for the printed report is there, hidden and empty.
    const line = item.children.filter((node) => node.className === "gap-assigned print-only");
    assert.equal(line.length, 1);
    assert.deepEqual([line[0].hidden, line[0].textContent], [true, ""]);
  });
  // The ids come from the data file.
  const ids = QUESTIONS.map((question) => question.id);
  page.made.filter((node) => node.tagName === "select" && node.id !== "plan-order" && node.id !== "team-rule-pick" && node.id !== undefined).forEach((node) => assert.ok(ids.includes(node.id.slice(7)), node.id));
  assert.match(html, /<select id="plan-order" aria-describedby="plan-order-help">\s*<option value="rank">By rank alone<\/option>\s*<option value="effort">By rank, with small efforts first in each 30 days<\/option>\s*<\/select>/);
});

test("with nothing set, the plan, the CSV and the link are what they were before efforts existed", () => {
  const page = openPage();
  page.click("load-example");
  page.get("company").value = "";
  page.click("save-plan");
  page.click("save-csv");
  page.click("copy-link");
  assert.equal(page.get("copy-status").textContent, "Link copied. Anyone with it can see these answers.");
  page.get("plan-order").value = "effort";
  page.click("save-plan");
  const Report = require("../report.js");
  const result = Score.score(AREAS, QUESTIONS, EXAMPLE.answers);
  const old = { company: "", tools: TOOLS, levels: Score.LEVELS, answerText: Score.answerText };
  assert.equal(page.downloads[0].text, Report.buildPlan(result, Score.plan(result.gaps), old));
  assert.equal(page.downloads[1].text, "\ufeff" + require("../csv.js").serialize(Report.buildCsvRows(result, old)));
  assert.deepEqual(page.copied, [PAGE_URL + "#a=12101310022123112n1x301120n102"]);
  assert.equal(page.get("link-note").textContent, "");
  // The other order with no small effort set moves nothing, and says which order it is.
  assert.deepEqual(
    page.downloads[2].text.split("\n").filter((line) => /^- Rank \d+: /.test(line)).map((line) => Number(line.match(/^- Rank (\d+)/)[1])),
    [1, 2, 3, 4, 5, 6, 7, 8, 9]
  );
  assert.ok(page.downloads[2].text.includes("Inside each block, gaps marked as a small effort come first"));
});

test("an effort and an owner set on a gap reach the plan, the CSV, the printed line and the link, and the link brings them back", () => {
  const page = openPage();
  page.click("load-example");
  page.get("company").value = "";
  [
    ["ai-written-rules", "l", "Ops lead"],
    ["ai-undo", "m", "Ops lead"],
    ["ai-approval", "s", "Ops lead"],
    ["tools-sync-failures", "m", "Sales lead"],
    ["crm-definitions", "l", "Sales lead"],
    ["reporting-attribution", "s", "Marketing lead"],
    ["routing-after-hours", "s", "Ops lead"],
    ["reporting-one-source", "s", "Sales lead"],
  ].forEach((note) => setNote(page, note[0], note[1], note[2]));
  // Setting them redraws nothing, so the field being typed in is never replaced.
  const made = page.made.length;
  setNote(page, "ai-written-rules", "l", "Ops lead");
  assert.equal(page.made.length, made);
  const line = page.get("top-three").children[0].children.filter((node) => node.className === "gap-assigned print-only")[0];
  assert.deepEqual([line.hidden, line.textContent], [false, "Effort: Large. Owner: Ops lead."]);

  page.click("save-plan");
  page.get("plan-order").value = "effort";
  page.click("save-plan");
  page.click("save-csv");
  page.click("copy-link");
  const order = (text) => text.split("\n").filter((row) => /^(- Rank )?\d+[.:] \*\*/.test(row)).map((row) => Number(row.match(/\d+/)[0]));
  assert.deepEqual(order(page.downloads[0].text), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.deepEqual(order(page.downloads[1].text), [3, 1, 2, 6, 4, 5, 8, 7, 9]);
  assert.ok(page.downloads[0].text.includes("   - Effort: Large\n   - Owner: Ops lead\n"));
  assert.ok(page.downloads[1].text.includes("\n10. Where do leadership's numbers come from? (Reporting and attribution) Effort: Small. Owner: Sales lead.\n"));
  const rows = page.downloads[2].text.split("\r\n");
  assert.ok(rows[0].endsWith(",Free tool,Why it ranks here,Effort,Owner"));
  assert.equal(rows.filter((row) => /,Small,(Ops|Sales|Marketing) lead$/.test(row)).length, 4);
  assert.equal(rows.filter((row) => row.endsWith(",,")).length, 22);
  assert.deepEqual(page.copied, [PAGE_URL + NOTES_LINK]);
  assert.equal(page.get("copy-status").textContent, "Link copied with the efforts and owners you set. Anyone with it can see them and these answers.");
  assert.equal(page.get("link-note").textContent, "");
  assert.deepEqual(page.replaced, []);

  // The link opens to the same answers, the same scores and the same efforts and owners.
  const opened = openPage(NOTES_LINK);
  assert.deepEqual(opened.answers(), EXAMPLE.answers);
  assert.equal(opened.get("overall-score").textContent, "39%, Ad hoc");
  assert.deepEqual(opened.replaced, [PAGE_URL]);
  assert.equal(opened.get("effort-ai-approval").value, "s");
  assert.equal(opened.get("owner-reporting-attribution").value, "Marketing lead");
  assert.equal(opened.get("effort-routing-target").value, "");
  opened.get("plan-order").value = "effort";
  opened.click("save-plan");
  assert.equal(opened.downloads[0].text, page.downloads[1].text);
  opened.click("copy-link");
  assert.deepEqual(opened.copied, [PAGE_URL + NOTES_LINK]);
});

test("an effort and an owner follow their question when the ranks change, and drop out of the files when it is no longer a gap", () => {
  const page = openPage();
  page.click("load-example");
  setNote(page, "crm-duplicates", "s", "Ana");
  assert.match(page.get("rest").children[5].textContent, /^How are duplicate accounts, contacts and leads handled\?/);
  // Rank 9 becomes a top three gap.
  page.pick("crm-duplicates", 0);
  assert.equal(page.get("effort-crm-duplicates").value, "s");
  assert.equal(page.get("owner-crm-duplicates").value, "Ana");
  // Answered at a high level it is not a gap, has no fields, and is in no file and no link.
  page.pick("crm-duplicates", 3);
  page.click("save-csv");
  page.click("save-plan");
  page.click("copy-link");
  assert.ok(page.downloads[0].text.split("\r\n")[0].endsWith(",Free tool,Why it ranks here"));
  assert.doesNotMatch(page.downloads[1].text, /Effort|Owner|Ana/);
  assert.match(page.copied[0], /#a=[0-3nx-]{30}$/);
  // Back to a gap, they are still there.
  page.pick("crm-duplicates", 1);
  assert.equal(page.get("owner-crm-duplicates").value, "Ana");
  page.click("copy-link");
  assert.match(page.copied[1], /&e=s-{29}&o=0-{29}&n=Ana$/);
});

test("Clear answers, Load an example and a link with none each take the efforts and owners away", () => {
  for (const reset of [(page) => page.click("clear"), (page) => page.click("load-example"), (page) => page.openLink("#a=12101310022123112n1x301120n102")]) {
    const page = openPage();
    page.click("load-example");
    setNote(page, "ai-undo", "m", "Ana");
    reset(page);
    page.click("load-example");
    assert.equal(page.get("effort-ai-undo").value, "");
    assert.equal(page.get("owner-ai-undo").value, "");
    page.click("copy-link");
    assert.deepEqual(page.copied, [PAGE_URL + "#a=12101310022123112n1x301120n102"]);
  }
});

test("owners that do not fit are left out of the link, and the page says so in a line that stays", () => {
  const page = openPage();
  page.click("load-example");
  const gaps = Score.score(AREAS, QUESTIONS, EXAMPLE.answers).gaps;
  gaps.forEach((gap, index) => setNote(page, gap.question.id, index % 2 ? "s" : "l", "Person with a long name number " + index));
  page.click("copy-link");
  assert.match(page.copied[0], /#a=12101310022123112n1x301120n102&e=[-sl]{30}$/);
  assert.ok(page.copied[0].length <= PAGE_URL.length + 200);
  assert.equal(
    page.get("copy-status").textContent,
    "Link copied without the owners. They did not fit in the link, so they were left out. The efforts are in it. Anyone with it can see these answers."
  );
  assert.equal(page.get("link-note").textContent, "The last link you copied does not hold the owners. They did not fit in it.");
  // The plan and the CSV still hold every owner.
  page.click("save-plan");
  assert.equal(page.downloads[0].text.match(/Owner: Person with a long name number \d+/g).length, 19);
  // With fewer owners the next link holds them, and the line goes.
  gaps.slice(2).forEach((gap) => setNote(page, gap.question.id, undefined, ""));
  page.click("copy-link");
  assert.match(page.copied[1], /&n=Person%20with%20a%20long%20name%20number%200,Person%20with%20a%20long%20name%20number%201$/);
  assert.equal(page.get("link-note").textContent, "");
});

test("a hostile owner only ever lands as plain text, escaped in the plan, neutralized in the CSV and packed in the link", () => {
  const page = openPage();
  page.click("load-example");
  const hostile = '=HYPERLINK("http://bad.example")<img src=x>';
  const before = page.made.length;
  setNote(page, "ai-written-rules", "s", hostile);
  // Typing made no node. The text is the value of its own field and the text of one line.
  assert.equal(page.made.length, before);
  const holders = page.made.filter((node) => node.text.includes("bad.example") || String(node.value).includes("bad.example"));
  assert.deepEqual(holders.map((node) => node.tagName + "." + node.className).sort(), ["input.", "p.gap-assigned print-only"]);
  page.made.forEach((node) => {
    Object.keys(node.attributes).forEach((key) => assert.ok(!node.attributes[key].includes("bad.example"), key));
    assert.ok(node.href === undefined || !String(node.href).includes("bad.example"));
    assert.ok(node.id === undefined || !String(node.id).includes("bad"));
  });
  page.click("save-plan");
  page.click("save-csv");
  page.click("copy-link");
  assert.ok(page.downloads[0].text.includes('   - Owner: =HYPERLINK("http\\://bad.example")&lt;img src\n'));
  assert.doesNotMatch(page.downloads[0].text, /<img/);
  const row = page.downloads[1].text.split("\r\n")[26];
  assert.ok(row.endsWith(',Small,"\'=HYPERLINK(""http://bad.example"")<img src"'), row.slice(-70));
  assert.match(page.copied[0], /^https:\/\/shenrydev\.github\.io\/GTM-Systems-Scorecard\/#a=[0-3nx-]{30}&e=[-s]{30}&o=[-0]{30}&n=[A-Za-z0-9_%-]+$/);
  assert.deepEqual(page.downloads.map((file) => file.name), ["gtm-systems-scorecard-90-day-plan.md", "gtm-systems-scorecard-results.csv"]);
  // The same name coming back in through a link lands in the same two places and nowhere else.
  const opened = openPage(page.copied[0].slice(PAGE_URL.length));
  assert.equal(opened.get("owner-ai-written-rules").value, '=HYPERLINK("http://bad.example")<img src');
  opened.made.forEach((node) => {
    if (node.text.includes("bad.example")) assert.equal(node.className, "gap-assigned print-only");
    Object.keys(node.attributes).forEach((key) => assert.ok(!node.attributes[key].includes("bad.example"), key));
    assert.ok(node.href === undefined || !String(node.href).includes("bad.example"));
  });
});

for (const [name, tail] of [
  ["a script tag where the efforts go", "&e=<script>alert(document.domain)</scrip"],
  ["a raw script tag as an owner", "&o=" + "0".repeat(30) + "&n=<script>alert(1)</script>"],
  ["a packed line break in an owner", "&o=" + "0".repeat(30) + "&n=Ana%0A%23%20Heading"],
  ["an owner of 41 characters", "&o=" + "0".repeat(30) + "&n=" + "N".repeat(41)],
  ["a prototype key", "&__proto__[polluted]=1"],
  ["a megabyte of owners", "&o=" + "0".repeat(30) + "&n=" + "N".repeat(1000000)],
]) {
  test(`a link with ${name} after good answers is ignored whole, answers and all`, () => {
    const fragment = "#a=12101310022123112n1x301120n102" + tail;
    const page = openPage(fragment);
    assert.deepEqual(page.answers(), QUESTIONS.map(() => null));
    assert.equal(page.get("results-body").hidden, true);
    assert.deepEqual(page.replaced, []);
    const marker = tail.slice(0, 14);
    page.made.forEach((node) => {
      assert.ok(!node.text.includes(marker));
      assert.ok(!String(node.value).includes(marker));
      Object.keys(node.attributes).forEach((key) => assert.ok(!node.attributes[key].includes(marker)));
    });
    assert.equal(({}).polluted, undefined);
    // Opened in a page with efforts set, it leaves them and the answers alone.
    const open = openPage();
    open.click("load-example");
    setNote(open, "ai-undo", "m", "Ana");
    open.openLink(fragment);
    assert.deepEqual(open.answers(), EXAMPLE.answers);
    assert.equal(open.get("owner-ai-undo").value, "Ana");
    // Pasted in to compare, it is refused like any other text that is not a link.
    open.get("earlier").value = fragment.slice(0, 2000);
    open.click("compare");
    assert.equal(open.get("compare-status").textContent, "That is not a link from this scorecard, so it was ignored. Nothing changed.");
  });
}

test("efforts and owners are read and written in one place each, and an owner never reaches an attribute", () => {
  const app = read("app.js");
  const fields = app.slice(app.indexOf("function gapFields("), app.indexOf("// One gap: the question, the answer picked"));
  assert.ok(fields.length > 0);
  assert.match(fields, /notes\.efforts\[index\] = Score\.normalizeEffort\(select\.value\);/);
  assert.match(fields, /notes\.owners\[index\] = Report\.cleanOwner\(input\.value\);/);
  assert.match(fields, /input\.maxLength = Report\.MAX_OWNER;/);
  assert.deepEqual(fields.match(/setAttribute\([^)]*\)/g), ['setAttribute("for", select.id)', 'setAttribute("for", input.id)']);
  assert.doesNotMatch(fields, /href|location|history/);
  // Whatever sets them, from a link or from nothing, goes through the same two checks.
  const setter = app.slice(app.indexOf("function setNotes("), app.indexOf("// The efforts and owners of the questions that are gaps"));
  assert.match(setter, /return Score\.normalizeEffort\(read && read\.efforts \? read\.efforts\[index\] : ""\);/);
  assert.match(setter, /return Report\.cleanOwner\(read && read\.owners \? read\.owners\[index\] : ""\);/);
  assert.equal(app.match(/[^.]\bnotes = /g).length, 2);
  assert.equal(app.match(/notes\.(efforts|owners)\[[a-z.]+\] = /g).length, 2);
  assert.equal(app.match(/encodeWithNotes\(/g).length, 1);
  const share = read("share.js");
  assert.match(share, /if \(name === "" \|\| name\.length > limit \|\| CONTROL\.test\(name\)\) return null;/);
  assert.match(share, /if \(fits && names\.length <= DIGITS\.length && withOwners\.length \+ 1 <= MAX_LENGTH\) \{/);
});

// History of runs. Three or more links are pasted one on each line, oldest
// first, read by the strict reader, and set in a row.
const RUNS_TEXT = EXAMPLE.runs.map((run) => run[0] + " " + run[1]).join("\n");
const RUNS_OVERALL = "4 runs. Overall score: 19%, Ad hoc in the first run. 39%, Ad hoc in the last. Up 20 percentage points.";

function pasteAndShow(page, text) {
  page.get("history-links").value = text;
  page.click("history-show");
}

test("pasted runs reach one function, the strict reader, and are never opened, stored or written out", () => {
  const app = read("app.js");
  const reader = app.slice(app.indexOf("function showPastedRuns()"), app.indexOf("// What to say when the pasted lines are refused."));
  assert.ok(reader.length > 0);
  assert.match(reader, /var read = Share\.decodeLines\(pasted\.value, QUESTIONS\.length, Score\.MIN_RUNS, Score\.MAX_RUNS\);/);
  assert.match(reader, /if \(!read\.runs\) \{\s+status\.textContent = trendError\(read\);\s+return;/);
  assert.match(reader, /return \{ label: Report\.cleanCompany\(run\.label\), answers: Score\.normalizeAnswers\(QUESTIONS, run\.answers\) \};/);
  assert.doesNotMatch(reader, /href|location|history\.|setAttribute|window\.open|new URL|createElement|make\(/);
  // The box is read in that function only. The other uses write the page's own text into it, or empty it.
  assert.deepEqual(app.match(/byId\("history-links"\)[^;\n]*/g), ['byId("history-links")', 'byId("history-links")', 'byId("history-links").value = Data.EXAMPLE.runs', 'byId("history-links").value = ""']);
  assert.equal(app.match(/pasted\.value/g).length, 6);
  // A refusal names a line by its number and nothing else from the text.
  const errors = app.slice(app.indexOf("function trendError("), app.indexOf("// Reads the pasted runs with the same strict reader"));
  assert.ok(errors.length > 0);
  assert.doesNotMatch(errors, /value|label\b(?!")|runs\b(?!")/);
  assert.match(html, /<textarea id="history-links" rows="5" maxlength="30000" autocomplete="off" spellcheck="false"/);
  // The browser's own history is touched once, to take a link's answers out of the address.
  assert.equal(app.match(/\bhistory\.[a-zA-Z]/g).length, 1);
});

test("a fresh page shows no history, and the section is left out of a printed report", () => {
  const page = openPage();
  assert.equal(page.get("history-results").hidden, true);
  assert.equal(page.get("history-clear").hidden, true);
  assert.equal(page.get("history").className, "results history no-print");
  page.click("load-example");
  assert.equal(page.get("history-results").hidden, true);
  assert.match(html.replace(/\s+/g, " "), /<section id="history" class="results history no-print" aria-labelledby="history-title">/);
  page.click("history-copy");
  assert.deepEqual(page.copied, []);
});

test("the four made-up runs show the score across runs as a table and as lines, and the gaps between first and last", () => {
  const page = openPage();
  page.click("history-example");
  assert.equal(page.get("history-links").value, RUNS_TEXT);
  assert.equal(page.get("history-results").hidden, false);
  assert.equal(page.get("history-clear").hidden, false);
  assert.equal(page.get("history").className, "results history");
  assert.equal(page.get("history-overall").textContent, RUNS_OVERALL);
  assert.equal(page.get("history-status").textContent, "Four made-up runs loaded. The results are below.");
  assert.deepEqual(page.get("history-head").children.map((cell) => [cell.textContent, cell.attributes.scope]), [
    ["Run", "col"], ["Overall", "col"], ["CRM data", "col"], ["Routing", "col"], ["Pipeline", "col"], ["Reporting", "col"], ["Tools", "col"], ["AI readiness", "col"],
  ]);
  assert.deepEqual(page.get("history-rows").children.map((row) => row.children.map((cell) => cell.textContent)), [
    ["Q1", "19%", "7%", "13%", "47%", "8%", "33%", "0%"],
    ["Q2", "29%", "13%", "27%", "60%", "17%", "47%", "0%"],
    ["Q3", "34%", "27%", "33%", "67%", "25%", "47%", "7%"],
    ["Q4", "39%", "33%", "40%", "60%", "33%", "47%", "20%"],
    ["Change, first to last", "Up 20", "Up 26", "Up 27", "Up 13", "Up 25", "Up 14", "Up 20"],
  ]);
  page.get("history-rows").children.forEach((row) => {
    assert.deepEqual([row.children[0].tagName, row.children[0].attributes.scope], ["th", "row"]);
    row.children.slice(1).forEach((cell) => assert.deepEqual([cell.tagName, cell.attributes.scope], ["td", undefined]));
  });
  assert.equal(
    page.get("history-note").textContent,
    "The runs are taken in the order they were pasted. The page does not know their dates. Changes are from the first run to the last, in percentage points." +
      " 2 questions were not compared between the first run and the last. A question that was blank or marked Does not apply either time is left out."
  );
  // Seven lines: overall and the six areas, each with its last score beside it.
  const chart = page.get("history-chart");
  assert.equal(chart.children.length, 7);
  assert.deepEqual(chart.children.map((row) => [row.children[0].textContent, row.children[2].textContent]), [
    ["Overall", "39%"], ["CRM data", "33%"], ["Routing", "40%"], ["Pipeline", "60%"], ["Reporting", "33%"], ["Tools", "47%"], ["AI readiness", "20%"],
  ]);
  const overall = chart.children[0].children[1];
  assert.equal(overall.tagName, "svg");
  assert.deepEqual(overall.children.map((node) => node.tagName), ["rect", "line", "line", "line", "line", "polyline"]);
  assert.equal(overall.children[5].attributes.points, "3,22.44 34.33,20.04 65.67,18.84 97,17.64");
  assert.match(
    chart.attributes["aria-label"],
    /^Line chart of the overall score and the six area scores across 4 runs, oldest first\. Overall: 19%, 29%, 34%, 39%\. CRM data quality: 7%, 13%, 27%, 33%\. .*AI and agent readiness: 0%, 0%, 7%, 20%\. The table below has the same figures\.$/
  );
  const lists = page.get("history-lists").children;
  assert.deepEqual(lists.filter((node) => node.tagName === "h4").map((node) => node.textContent), [
    "Gaps closed between the first run and the last: 6",
    "Gaps opened between the first run and the last: 1",
  ]);
  assert.deepEqual(lists.filter((node) => node.tagName === "ul").map((node) => node.children.length), [6, 1]);
  assert.equal(
    lists[3].children[0].textContent,
    "What happens between a deal being won and the customer being looked after? Pipeline and forecasting" +
      "First run: A handoff record with standard fields is filled in for every won deal.Last run: There is a handoff meeting, but nothing is written down."
  );
  // The answers on the page, the comparison and the address are untouched.
  assert.deepEqual(page.answers(), QUESTIONS.map(() => null));
  assert.equal(page.get("results-body").hidden, true);
  assert.equal(page.get("since-rows").children.length, 0);
  assert.deepEqual(page.replaced, []);
  assert.equal(page.location.href, PAGE_URL);
});

test("every point of every line is a pair of numbers inside the drawing, and a run with no score breaks the line", () => {
  const page = openPage();
  pasteAndShow(page, ["a=" + "x".repeat(30), "a=" + "0".repeat(30), "a=" + "3".repeat(30), "a=" + "-".repeat(29) + "1", "a=" + "2".repeat(30)].join("\n"));
  const chart = page.get("history-chart");
  const overall = chart.children[0].children[1];
  // No score in the first run: the line starts at the second, and the dots are the four scored runs.
  assert.deepEqual(overall.children.map((node) => node.tagName), ["rect", "line", "line", "line", "line", "polyline"]);
  assert.equal(overall.children[5].attributes.points, "26.5,27 50,3 73.5,19.08 97,10.92");
  // The fourth run has one answer, in the last area. Every other area's line stops at the third run and starts again at the fifth.
  const crm = chart.children[1].children[1];
  assert.deepEqual(crm.children.map((node) => node.tagName), ["rect", "line", "line", "polyline", "line"]);
  assert.equal(crm.children[3].attributes.points, "26.5,27 50,3");
  assert.equal(chart.children[1].children[2].textContent, "67%");
  page.made.filter((node) => node.tagName === "polyline").forEach((node) => {
    assert.match(node.attributes.points, /^\d+(\.\d+)?,\d+(\.\d+)?( \d+(\.\d+)?,\d+(\.\d+)?)+$/);
    node.attributes.points.split(/[ ,]/).forEach((value, index) => assert.ok(Number(value) >= 0 && Number(value) <= (index % 2 ? 30 : 100), value));
  });
  page.made.filter((node) => node.tagName === "line" && node.attributes.class === "line-dot").forEach((node) => {
    assert.equal(node.attributes.x1, node.attributes.x2);
    assert.equal(node.attributes.y1, node.attributes.y2);
    assert.ok(Number(node.attributes.x1) >= 3 && Number(node.attributes.x1) <= 97);
    assert.ok(Number(node.attributes.y1) >= 3 && Number(node.attributes.y1) <= 27);
  });
  assert.match(chart.attributes["aria-label"], /Overall: no score, 0%, 100%, 33%, 67%\. CRM data quality: no score, 0%, 100%, no score, 67%\./);
  assert.equal(page.get("history-rows").children[5].children[1].textContent, "No score last time");
});

test("whole links, old links and links with efforts work as runs, and names are optional", () => {
  const page = openPage();
  pasteAndShow(page, "2026-03 " + PAGE_URL + "#" + EXAMPLE.runs[0][1] + "\r\n\r\n" + PAGE_URL + "#" + EARLIER + "\r\n" + NOTES_LINK.slice(1) + "\r\n");
  assert.equal(page.get("history-status").textContent, "Showing 3 runs, oldest first. The results are below.");
  assert.deepEqual(page.get("history-rows").children.map((row) => row.children.slice(0, 2).map((cell) => cell.textContent)), [
    ["2026-03", "19%"],
    ["Run 2", "29%"],
    ["Run 3", "39%"],
    ["Change, first to last", "Up 20"],
  ]);
  // The links, and the owners one of them holds, are written nowhere but the box they were typed in.
  page.made.forEach((node) => {
    if (node.id === "history-links") return;
    assert.ok(!node.text.includes("shenrydev.github.io"));
    assert.ok(!node.text.includes("Ops lead"));
    assert.ok(node.href === undefined || !String(node.href).includes("a="));
  });
});

for (const [name, bad] of [
  ["a script tag", "<script>alert(1)</script>"],
  ["a script tag where the answers go", PAGE_URL + "#a=<script>alert(document.domain)</script>"],
  ["a javascript address in front of real answers", "javascript:alert(1)//#" + EARLIER],
  ["a data address in front of real answers", "data:text/html,<b>x</b>#" + EARLIER],
  ["markup in front of real answers", '"><svg/onload=alert(1)>#' + EARLIER],
  ["a prototype key", "__proto__[polluted]=1&constructor[prototype][y]=2"],
  ["31 answers", "a=" + "1".repeat(31)],
  ["a link to some other page", "https://bad.example/steal?x=1"],
  ["a spreadsheet formula", '=HYPERLINK("http://bad.example","x")'],
  ["good answers with a script tag where the efforts go", EARLIER + "&e=<script>alert(1)</script>"],
]) {
  test(`a history where one line is ${name} is refused whole and changes nothing`, () => {
    const page = openPage();
    const before = page.made.length;
    pasteAndShow(page, "Ana " + EARLIER + "\n" + bad + "\nBen " + EXAMPLE.runs[0][1] + "\n" + EXAMPLE.runs[3][1]);
    assert.equal(page.get("history-status").textContent, "Line 2 does not end in a link from this scorecard, so none were read. Nothing changed.");
    assert.equal(page.get("history-results").hidden, true);
    assert.equal(page.get("history").className, "results history no-print");
    assert.equal(page.made.length, before);
    const marker = bad.slice(0, 12);
    page.made.forEach((node) => {
      if (node.id === "history-links") return;
      assert.ok(!node.text.includes(marker));
      assert.ok(!node.text.includes("Ana"));
      assert.ok(!String(node.value).includes(marker));
      assert.ok(node.href === undefined || !String(node.href).includes(marker));
      Object.keys(node.attributes).forEach((key) => assert.ok(!node.attributes[key].includes(marker)));
    });
    assert.equal(({}).polluted, undefined);
    assert.deepEqual(page.replaced, []);
    // The same paste on top of a good history leaves that history alone.
    page.click("history-example");
    pasteAndShow(page, "Ana " + EARLIER + "\n" + bad + "\n" + EARLIER);
    assert.equal(page.get("history-overall").textContent, RUNS_OVERALL);
    page.click("history-copy");
    assert.ok(!page.copied[0].includes(marker));
    assert.ok(!page.copied[0].includes("Ana"));
  });
}

test("too few runs, too many, too much text, an empty link and a long name each get a plain message", () => {
  const page = openPage();
  const link = EXAMPLE.runs[3][1];
  page.click("history-show");
  assert.equal(page.get("history-status").textContent, "Paste at least 3 links first, oldest first, one on each line.");
  pasteAndShow(page, link + "\n" + link);
  assert.equal(page.get("history-status").textContent, "Paste at least 3 links, oldest first, one on each line.");
  pasteAndShow(page, Array(13).fill(link).join("\n"));
  assert.equal(page.get("history-status").textContent, "That is more than 12 lines, so none were read. Nothing changed.");
  pasteAndShow(page, link + "\n" + link + "\n" + "x".repeat(30000));
  assert.equal(page.get("history-status").textContent, "That is too much text, so it was not read. Nothing changed.");
  pasteAndShow(page, link + "\n" + link + "\nAna a=" + "-".repeat(30));
  assert.equal(page.get("history-status").textContent, "Line 3 is a link with no answers in it, so none were read. Nothing changed.");
  pasteAndShow(page, link + "\n" + "N".repeat(41) + " " + link + "\n" + link);
  assert.equal(page.get("history-status").textContent, "Line 2 has a name that is over 40 characters or is not plain text, so none were read. Nothing changed.");
  assert.equal(page.get("history-results").hidden, true);
  pasteAndShow(page, Array(12).fill(link).join("\n"));
  assert.equal(page.get("history-status").textContent, "Showing 12 runs, oldest first. The results are below.");
  assert.equal(page.get("history-rows").children.length, 13);
});

test("a hostile run name only ever lands as plain text in a table cell, and is escaped in the copied summary", () => {
  const page = openPage();
  const names = ['=HYPERLINK("http://bad.example")', "<img src=x onerror=alert(1)>", "[x](javascript:alert(1))", "__proto__"];
  const before = page.made.length;
  pasteAndShow(page, names.map((name, index) => name + " a=" + String(index).repeat(30)).join("\n"));
  assert.deepEqual(page.get("history-rows").children.slice(0, 4).map((row) => row.children[0].textContent), names);
  const added = page.made.slice(before);
  added.forEach((node) => {
    assert.ok(["tr", "th", "td", "div", "span", "svg", "rect", "line", "polyline", "h4", "ul", "li", "p", "strong", "#text"].includes(node.tagName), node.tagName);
    assert.equal(node.href, undefined);
    Object.keys(node.attributes).forEach((key) => {
      assert.ok(["scope", "class", "viewBox", "preserveAspectRatio", "aria-hidden", "focusable", "x", "y", "width", "height", "x1", "x2", "y1", "y2", "points"].includes(key), key);
      names.forEach((name) => assert.ok(!node.attributes[key].includes(name.slice(0, 8)), key));
    });
  });
  // Each name is the text of one row header and nothing else. It is not in the chart or its label.
  names.forEach((name) => assert.deepEqual(added.filter((node) => node.text.includes(name)).map((node) => node.tagName), ["th"]));
  names.forEach((name) => assert.ok(!page.get("history-chart").attributes["aria-label"].includes(name)));
  page.click("history-copy");
  assert.equal(page.get("history-copy-status").textContent, "History copied.");
  assert.ok(page.copied[0].includes('| =HYPERLINK("http\\://bad.example") | 0% |'));
  assert.ok(page.copied[0].includes("| &lt;img src=x onerror=alert(1)&gt; | 33% |"));
  assert.doesNotMatch(page.copied[0], /<img|[^\\]\[x\]/);
  assert.equal(({}).polluted, undefined);
  assert.deepEqual(page.downloads, []);
});

test("Add the answers on this page puts them on the last line as the text a link carries, without efforts or owners", () => {
  const page = openPage();
  page.click("history-add");
  assert.equal(page.get("history-status").textContent, "Answer a question on this page first.");
  assert.equal(page.get("history-links").value, "");
  page.click("load-example");
  page.get("company").value = "Secret Co";
  setNote(page, "ai-undo", "m", "Ana");
  page.get("history-links").value = EXAMPLE.runs.slice(0, 2).map((run) => run[0] + " " + run[1]).join("\n");
  page.click("history-add");
  assert.equal(page.get("history-links").value, "Q1 " + EXAMPLE.runs[0][1] + "\nQ2 " + EXAMPLE.runs[1][1] + "\n" + EXAMPLE.runs[3][1] + "\n");
  assert.ok(!/Secret|Ana/.test(page.get("history-links").value));
  page.click("history-show");
  assert.deepEqual(page.get("history-rows").children.map((row) => row.children[1].textContent), ["19%", "29%", "39%", "Up 20"]);
  assert.deepEqual(page.replaced, []);
});

test("the history stays through Clear answers, Load an example and an opened link, leaves the other outputs alone, and goes with Remove", () => {
  const page = openPage();
  page.click("history-example");
  page.click("load-example");
  page.click("clear");
  page.openLink("#a=" + "3".repeat(30));
  assert.equal(page.get("history-overall").textContent, RUNS_OVERALL);
  page.click("copy-summary");
  page.click("save-csv");
  page.click("copy-link");
  assert.ok(!page.copied[0].includes("history of runs"));
  assert.ok(!page.downloads[0].text.includes("Q1"));
  assert.equal(page.copied[1], PAGE_URL + "#a=" + "3".repeat(30));
  // The two-run comparison still works beside it.
  pasteAndCompare(page, EARLIER);
  assert.match(page.get("since-overall").textContent, /^Overall score: 29%, Ad hoc last time\. 100%, Engineered now\. Up 71 percentage points\.$/);
  assert.equal(page.get("history-overall").textContent, RUNS_OVERALL);
  page.click("history-copy");
  assert.equal(page.copied[2].split("\n")[0], "## GTM Systems Scorecard, history of runs");
  page.click("history-clear");
  assert.equal(page.get("history-results").hidden, true);
  assert.equal(page.get("history-clear").hidden, true);
  assert.equal(page.get("history").className, "results history no-print");
  assert.equal(page.get("history-links").value, "");
  assert.equal(page.get("history-overall").textContent, "");
  ["history-chart", "history-head", "history-rows", "history-lists"].forEach((id) => assert.equal(page.get(id).children.length, 0, id));
  assert.equal(page.get("history-status").textContent, "History removed.");
  assert.equal(page.get("since").hidden, false);
});

test("the history prints, and the box, its buttons and the copy box do not", () => {
  const flat = html.replace(/\s+/g, " ");
  const section = flat.slice(flat.indexOf('<section id="history"'), flat.indexOf("<footer>"));
  const controls = section.slice(0, section.indexOf('<div id="history-results" hidden>'));
  assert.match(controls, /<h2 id="history-title">History of runs<\/h2> <div class="no-print">/);
  ["history-links", "history-show", "history-add", "history-example", "history-clear", "history-status"].forEach((id) => assert.ok(controls.includes(`id="${id}"`), id));
  const results = section.slice(section.indexOf('<div id="history-results" hidden>'));
  assert.match(results, /<div class="actions no-print"> <button type="button" id="history-copy"/);
  assert.match(results, /<div id="history-copy-box" class="copy-box no-print" hidden>/);
  assert.equal(results.match(/no-print/g).length, 2);
  assert.match(results, /This is not a benchmark against other companies\./);
  assert.match(read("style.css"), /\.line-path \{[^}]*fill: none;[^}]*vector-effect: non-scaling-stroke;/);
});

// One combined set of answers out of several people's, the plan made from
// it, and the link that carries the whole combined set.
const TEAM_LINK = "#t=l;12101310022123112n1x301120n102:Ops%20lead;12101330023123212n1x301n20n001:Sales%20lead;2210031002212310211x30112nn103:Marketing%20lead";
const RULE_LOWEST = "Each question takes the lowest answer anyone gave. Not sure counts as 0 points, and a level statement is used ahead of Not sure when both score 0. Does not apply is used only when everyone who answered gave it. A question nobody answered stays blank.";

function pickRule(page, rule) {
  page.get("team-rule-pick").value = rule;
  page.get("team-rule-pick").fire("change");
}

test("the page offers two rules for combining an answer, with the lowest answer given first", () => {
  assert.match(
    html,
    /<label for="team-rule-pick">How to combine the answers to a question<\/label>\s*<select id="team-rule-pick" aria-describedby="team-combined-rule">\s*<option value="lowest">Lowest answer given<\/option>\s*<option value="common">Most common answer<\/option>\s*<\/select>/
  );
  const Report = require("../report.js");
  assert.deepEqual(Score.COMBINE_RULES, ["lowest", "common"]);
  assert.equal(Report.COMBINE_RULES.lowest.text, RULE_LOWEST);
});

test("the three made-up people give one combined set of answers, stated with its rule, and the rule can be changed", () => {
  const page = openPage();
  page.click("team-example");
  assert.equal(page.get("team-combined-rule").textContent, RULE_LOWEST);
  assert.equal(page.get("team-combined-overall").textContent, "Combined overall score: 33%, Ad hoc, from 30 of 30 questions. 20 gaps.");
  const cells = () => page.get("team-combined-rows").children.map((row) => row.children.map((cell) => cell.textContent));
  assert.deepEqual(cells(), [
    ["CRM data quality", "27%", "Ad hoc"],
    ["Lead routing and speed to lead", "40%", "Managed"],
    ["Pipeline and forecasting", "60%", "Managed"],
    ["Reporting and attribution", "25%", "Ad hoc"],
    ["Tools and automation", "40%", "Managed"],
    ["AI and agent readiness", "7%", "Ad hoc"],
  ]);
  page.get("team-combined-rows").children.forEach((row) => assert.equal(row.children[0].attributes.scope, "row"));
  const top = page.get("team-combined-top").children;
  assert.equal(top.length, 3);
  assert.equal(top[0].textContent, "Is there a written rule for what an AI agent or an automation may read and change? AI and agent readinessCombined answer: There is no rule.");
  assert.equal(top[1].textContent, "Can a change made by an agent or a bulk automation be undone? AI and agent readinessCombined answer: Not sure");

  const made = page.made.length;
  pickRule(page, "common");
  assert.match(page.get("team-combined-rule").textContent, /^Each question takes the answer most people gave\. A tie goes to the lower answer/);
  assert.equal(page.get("team-combined-overall").textContent, "Combined overall score: 38%, Ad hoc, from 30 of 30 questions. 20 gaps.");
  assert.deepEqual(cells().map((row) => row[1]), ["33%", "40%", "60%", "33%", "47%", "13%"]);
  assert.equal(page.get("team-combined-top").children.length, 3);
  // Changing the rule redraws only the combined set of answers. The rest of the section is not rebuilt.
  page.made.slice(made).forEach((node) => assert.ok(["tr", "th", "td", "li", "p", "strong", "span", "#text"].includes(node.tagName), node.tagName));
  assert.equal(page.get("team-overall").textContent, TEAM_OVERALL);
  // A value that is not one of the two counts as the lowest answer given.
  pickRule(page, "<script>");
  assert.equal(page.get("team-combined-rule").textContent, RULE_LOWEST);
  assert.equal(page.get("team-combined-overall").textContent, "Combined overall score: 33%, Ad hoc, from 30 of 30 questions. 20 gaps.");
  // The answers on the page are not touched by any of it.
  assert.deepEqual(page.answers(), QUESTIONS.map(() => null));
});

test("the 90 day plan from the combined answers is saved under its own fixed name and says which rule made it", () => {
  const page = openPage();
  page.click("team-plan");
  page.click("team-link");
  assert.deepEqual(page.downloads, []);
  assert.deepEqual(page.copied, []);
  // Answers, efforts and a comparison on the page stay out of the combined plan.
  page.click("load-example");
  page.get("company").value = "";
  setNote(page, "ai-undo", "m", "Ana");
  page.get("plan-order").value = "effort";
  pasteAndCompare(page, EARLIER);
  page.click("team-example");
  page.click("team-plan");
  pickRule(page, "common");
  page.click("team-plan");
  assert.deepEqual(page.downloads.map((file) => file.name), Array(2).fill("gtm-systems-scorecard-combined-90-day-plan.md"));
  assert.equal(page.get("team-copy-status").textContent, "Saved gtm-systems-scorecard-combined-90-day-plan.md.");
  const lines = page.downloads[0].text.split("\n");
  assert.equal(lines[0], "## 90 day plan from the GTM Systems Scorecard");
  assert.equal(lines[2], "These are the combined answers of 3 people. Rule: lowest answer given. " + RULE_LOWEST);
  assert.equal(lines[4], "Built from 30 of 30 questions answered. Overall score: 33%, Ad hoc.");
  assert.equal(lines.filter((line) => /^\d+\. /.test(line)).length, 20);
  assert.doesNotMatch(page.downloads[0].text, /Effort|Owner|Ana|Rank \d|Inside each block|Since last time|Ops lead/);
  assert.match(page.downloads[1].text, /Rule: most common answer\. .*\n\nBuilt from 30 of 30 questions answered\. Overall score: 38%, Ad hoc\./);
  // It is the plan those combined answers give when scored like any others.
  const Report = require("../report.js");
  const Share = require("../share.js");
  const result = Score.score(AREAS, QUESTIONS, Share.decode("a=12100310022123102n1x301n20n001", 30));
  const old = { company: "", tools: TOOLS, levels: Score.LEVELS, answerText: Score.answerText };
  assert.equal(page.downloads[0].text.replace(lines[2] + "\n\n", ""), Report.buildPlan(result, Score.plan(result.gaps), old));
  // The page's own plan is still the page's own.
  page.click("save-plan");
  assert.equal(page.downloads[2].name, "gtm-systems-scorecard-90-day-plan.md");
  assert.match(page.downloads[2].text, /Overall score: 39%, Ad hoc\.[\s\S]*Owner: Ana/);
  assert.doesNotMatch(page.downloads[2].text, /combined answers/);
});

test("the combined summary and CSV carry the one combined set of answers and its rule", () => {
  const page = openPage();
  page.click("team-example");
  page.click("team-copy");
  assert.ok(page.copied[0].includes("\n### One combined set of answers\n\nThese are the combined answers of 3 people. Rule: lowest answer given. " + RULE_LOWEST + "\n\nCombined overall score: 33%, Ad hoc, from 30 of 30 questions. 20 gaps.\n"));
  pickRule(page, "common");
  page.click("team-csv");
  const lines = page.downloads[0].text.split("\r\n");
  assert.ok(lines[0].endsWith(",Answer from Marketing lead,Combined answer,Combined by"));
  lines.slice(1).forEach((line) => assert.ok(line.endsWith(",Most common answer"), line.slice(-60)));
  assert.ok(lines[1].endsWith(",Duplicates are cleaned up by hand when someone complains.,Duplicates are cleaned up by hand when someone complains.,Duplicates are checked for on a schedule.,Duplicates are cleaned up by hand when someone complains.,Most common answer"));
});

test("the link to a combined set holds the rule, the answers and the names, and opening it brings the same set back", () => {
  const page = openPage();
  page.click("team-example");
  page.click("team-link");
  assert.deepEqual(page.copied, [PAGE_URL + TEAM_LINK]);
  assert.equal(page.get("team-copy-status").textContent, "Link to the combined set copied.");
  assert.equal(page.get("team-link-status").textContent, "Anyone with the link can see every person's answers and the names beside them.");
  assert.deepEqual(page.replaced, []);
  assert.equal(page.location.href, PAGE_URL);
  pickRule(page, "common");
  assert.equal(page.get("team-link-status").textContent, "");
  page.click("team-link");
  assert.equal(page.copied[1], PAGE_URL + TEAM_LINK.replace("#t=l;", "#t=c;"));

  const opened = openPage(TEAM_LINK);
  assert.equal(opened.get("team-results").hidden, false);
  assert.equal(opened.get("team-overall").textContent, TEAM_OVERALL);
  assert.equal(opened.get("team-links").value, TEAM_TEXT);
  assert.equal(opened.get("team-rule-pick").value, "lowest");
  assert.equal(opened.get("team-combined-overall").textContent, "Combined overall score: 33%, Ad hoc, from 30 of 30 questions. 20 gaps.");
  assert.deepEqual(opened.get("team-people-rows").children.map((row) => row.children.map((cell) => cell.textContent)), [
    ["Ops lead", "39%, Ad hoc", "30 of 30"],
    ["Sales lead", "40%, Managed", "30 of 30"],
    ["Marketing lead", "40%, Managed", "30 of 30"],
  ]);
  assert.equal(opened.get("team-status").textContent, "Combined 3 sets of answers. The results are below.");
  assert.equal(opened.get("start-status").textContent, "Combined answers loaded from the link. They are in \"Combine several people's answers\" below.");
  // The set is taken out of the address once read, and the questions above stay unanswered.
  assert.deepEqual(opened.replaced, [PAGE_URL]);
  assert.deepEqual(opened.answers(), QUESTIONS.map(() => null));
  assert.equal(opened.get("results-body").hidden, true);
  // Everything made from it matches what the first page made.
  page.click("team-copy");
  pickRule(page, "lowest");
  page.click("team-copy");
  opened.click("team-copy");
  assert.equal(opened.copied[0], page.copied[3]);
  opened.click("team-link");
  assert.equal(opened.copied[1], PAGE_URL + TEAM_LINK);
  const common = openPage(TEAM_LINK.replace("#t=l;", "#t=c;"));
  assert.equal(common.get("team-rule-pick").value, "common");
  assert.equal(common.get("team-combined-overall").textContent, "Combined overall score: 38%, Ad hoc, from 30 of 30 questions. 20 gaps.");
});

test("a combined link opened in a page that is already open replaces the combined set and leaves the answers, efforts and comparison alone", () => {
  const page = openPage();
  page.click("load-example");
  setNote(page, "ai-undo", "m", "Ana");
  pasteAndCompare(page, EARLIER);
  pasteAndCombine(page, EARLIER + "\n" + EARLIER);
  page.openLink(TEAM_LINK);
  assert.equal(page.get("team-overall").textContent, TEAM_OVERALL);
  assert.deepEqual(page.answers(), EXAMPLE.answers);
  assert.equal(page.get("owner-ai-undo").value, "Ana");
  assert.equal(page.get("since").hidden, false);
  assert.equal(page.get("company").value, EXAMPLE.company);
  assert.equal(page.get("start-status").textContent, "Combined answers loaded from the link. They are in \"Combine several people's answers\" below.");
  assert.deepEqual(page.replaced, [PAGE_URL]);
  // A link to answers opened after it says nothing about a comparison it did not remove.
  page.click("compare-clear");
  page.openLink("#a=" + "2".repeat(30));
  assert.equal(page.get("start-status").textContent, "Answers loaded from the link.");
  assert.equal(page.get("team-overall").textContent, TEAM_OVERALL);
});

test("names that do not fit are left out of the combined link, and the page says so in a line that stays", () => {
  const page = openPage();
  const names = Array.from({ length: 12 }, (unused, index) => "田".repeat(39) + String.fromCharCode(65 + index));
  pasteAndCombine(page, names.map((name) => name + " " + EXAMPLE.people[0][1]).join("\n"));
  assert.equal(page.get("team-people-rows").children[11].children[0].textContent, names[11]);
  page.click("team-link");
  assert.match(page.copied[0], /#t=l(;[0-3nx-]{30}){12}$/);
  assert.equal(
    page.get("team-link-status").textContent,
    "The link was copied without the names. They did not fit in it, so the people will be numbered instead. Anyone with the link can see every person's answers."
  );
  const opened = openPage(page.copied[0].slice(PAGE_URL.length));
  assert.deepEqual(opened.get("team-people-rows").children.map((row) => row.children[0].textContent), names.map((name, index) => "Person " + (index + 1)));
  // People with no names of their own make a link with none, and nothing is said to be left out.
  pasteAndCombine(page, EARLIER + "\n" + EXAMPLE.people[0][1]);
  page.click("team-link");
  assert.match(page.copied[1], /#t=l;[0-3nx-]{30}:Person%201;[0-3nx-]{30}:Person%202$/);
  assert.equal(page.get("team-link-status").textContent, "Anyone with the link can see every person's answers and the names beside them.");
});

for (const [name, fragment] of [
  ["a script tag", "#t=l;<script>alert(1)</script>"],
  ["a script tag as a name", "#t=l;12101310022123112n1x301120n102:<script>alert(1)</script>;12101310022123112n1x301120n102"],
  ["a packed script tag as a name of 41 characters", "#t=l;12101310022123112n1x301120n102:%3Cscript%3Ealert(document.domain)%3C%2Fscript%3E;12101310022123112n1x301120n102"],
  ["a packed line break and a second link in a name", "#t=l;12101310022123112n1x301120n102:Ana%0Aa%3D" + "3".repeat(30) + ";12101310022123112n1x301120n102"],
  ["a javascript address as a name", "#t=l;12101310022123112n1x301120n102:javascript:alert(1);12101310022123112n1x301120n102"],
  ["one person", "#t=l;12101310022123112n1x301120n102"],
  ["thirteen people", "#t=l" + ";12101310022123112n1x301120n102".repeat(13)],
  ["a person with no answers", "#t=l;12101310022123112n1x301120n102;" + "-".repeat(30)],
  ["a rule that does not exist", "#t=z;12101310022123112n1x301120n102;12101310022123112n1x301120n102"],
  ["a prototype key", "#t=l;__proto__[polluted]=1;constructor[prototype][y]=2"],
  ["a megabyte of people", "#t=l" + ";12101310022123112n1x301120n102".repeat(33000)],
]) {
  test(`a combined link with ${name} changes nothing on the page`, () => {
    const page = openPage(fragment);
    assert.equal(page.get("team-results").hidden, true);
    assert.equal(page.get("team").className, "results team no-print");
    assert.equal(page.get("team-links").value, "");
    assert.deepEqual(page.answers(), QUESTIONS.map(() => null));
    assert.deepEqual(page.replaced, []);
    assert.equal(page.get("start-status").textContent, "");
    const marker = fragment.slice(4, 18);
    page.made.forEach((node) => {
      assert.ok(!node.text.includes("alert("));
      assert.ok(!node.text.includes(marker));
      assert.ok(!String(node.value).includes(marker));
      Object.keys(node.attributes).forEach((key) => assert.ok(!node.attributes[key].includes("alert(")));
    });
    assert.equal(({}).polluted, undefined);
    // Opened on top of a good set and some answers, it leaves both alone.
    const open = openPage();
    open.click("team-example");
    open.pick("crm-duplicates", 2);
    open.openLink(fragment);
    assert.equal(open.get("team-overall").textContent, TEAM_OVERALL);
    assert.equal(open.get("team-links").value, TEAM_TEXT);
    assert.equal(open.answers()[0], 2);
    assert.deepEqual(open.replaced, []);
  });
}

test("a hostile name that reaches the page through a combined link lands only where a pasted name does", () => {
  const Share = require("../share.js");
  const names = ['=HYPERLINK("http://bad.example")', "<img src=x onerror=alert(1)>", "[x](javascript:alert(1))", "__proto__"];
  const packed = Share.encodeTeam("lowest", names.map((label, index) => ({ label, answers: QUESTIONS.map(() => index) })));
  assert.match(packed.text, /^t=l(;[0-3]{30}:[A-Za-z0-9_%-]+){4}$/);
  const page = openPage("#" + packed.text);
  assert.deepEqual(page.get("team-people-rows").children.map((row) => row.children[0].textContent), names);
  page.made.forEach((node) => {
    assert.equal(node.tagName === "img" || node.tagName === "script", false);
    assert.ok(node.href === undefined || !/bad\.example|javascript/.test(String(node.href)));
    Object.keys(node.attributes).forEach((key) => assert.doesNotMatch(node.attributes[key], /bad\.example|onerror|javascript/, key));
    // A name is the text of a table cell or of the list of who said what, or sits in the box of lines.
    if (/bad\.example|onerror/.test(node.text)) assert.ok(["th", "span"].includes(node.tagName), node.tagName);
    if (/bad\.example|onerror/.test(String(node.value))) assert.equal(node.id, "team-links");
  });
  page.click("team-plan");
  assert.doesNotMatch(page.downloads[0].text, /bad\.example|onerror|javascript/);
  page.click("team-copy");
  assert.ok(page.copied[0].includes('| =HYPERLINK("http\\://bad.example") | 0%, Ad hoc | 30 of 30 |'));
  assert.doesNotMatch(page.copied[0], /<img/);
  assert.equal(({}).polluted, undefined);
});

test("the combined link is only built when its button is pressed, by one function, and holds no company name", () => {
  const app = read("app.js");
  assert.equal(app.match(/Share\.encodeTeam\(/g).length, 1);
  const builder = app.slice(app.indexOf('byId("team-link").addEventListener("click"'), app.indexOf('byId("history-show")'));
  assert.ok(builder.length > 0);
  assert.match(builder, /copyText\(location\.href\.split\("#"\)\[0\] \+ "#" \+ packed\.text, /);
  assert.doesNotMatch(builder, /company|owner|notes/i);
  assert.match(app, /var rule = byId\("team-rule-pick"\)\.value === "common" \? "common" : "lowest";/);
  // The address is cleaned in one place, used by both kinds of link.
  assert.equal(app.match(/cleanAddress\(\)/g).length, 3);
  const share = read("share.js");
  assert.match(share, /var MAX_TEAM_LENGTH = 2000;/);
  assert.match(share, /if \(fragment\.length > MAX_TEAM_LENGTH \|\| !\(min >= 1\) \|\| !\(max >= min\)\) return null;/);
  assert.match(share, /if \(body\.length !== count \|\| !\/\^\[0-3nx-\]\+\$\/\.test\(body\) \|\| \/\^-\+\$\/\.test\(body\)\) return null;/);
});

// The numbers and links in the README are checked against the code, so the
// docs cannot drift from what the page does.
const readme = read("README.md");

test("the README lists the other nineteen tools, gives no count of the series, and links only known places", () => {
  assert.match(readme, /This is one of a series of open source tools\./);
  const start = readme.indexOf("## More free GTM tools");
  const table = readme.slice(start, readme.indexOf("## Contributing"));
  assert.doesNotMatch(table, /one of (two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|\d+)\b/i);
  assert.doesNotMatch(readme, /tools in the same series/);
  const rows = table.split("\n").filter((line) => /^\| \[/.test(line));
  assert.deepEqual(
    rows.map((row) => [row.match(/\]\((https:\/\/seankhenry\.com\/tools\/[a-z-]+)\)/)[1], row.match(/\[Source\]\(https:\/\/github\.com\/shenrydev\/([A-Za-z-]+)\) \|$/)[1]]),
    [
      ["https://seankhenry.com/tools/speed-to-lead-calculator", "speed-to-lead-calculator"],
      ["https://seankhenry.com/tools/crm-dedupe-auditor", "crm-dedupe-auditor"],
      ["https://seankhenry.com/tools/rev-share-payout-calculator", "rev-share-payout-calculator"],
      ["https://seankhenry.com/tools/dedupe-cli", "Dedupe-CLI"],
      ["https://seankhenry.com/tools/gtm-agent-skills", "gtm-agent-skills"],
      ["https://seankhenry.com/tools/gtm-mcp-server", "GTMMCPserver"],
      ["https://seankhenry.com/tools/revops-plugin", "RevOpspluginforClaudeCode"],
      ["https://seankhenry.com/tools/awesome-gtm-engineering", "awesome-gtm-engineering"],
      ["https://seankhenry.com/tools/agent-guardrail-starter", "agent-guardrail-starter"],
      ["https://seankhenry.com/tools/icp-account-scorer", "ICP-account-scorer"],
      ["https://seankhenry.com/tools/reverse-funnel-calculator", "reverse-funnel-calculator"],
      ["https://seankhenry.com/tools/pipeline-coverage-calculator", "pipeline-coverage-calculator"],
      ["https://seankhenry.com/tools/account-research-brief", "account-research-brief"],
      ["https://seankhenry.com/tools/call-transcript-to-crm-notes", "call-transcript-to-crm-notes"],
      ["https://seankhenry.com/tools/sales-capacity-planner", "sales-capacity-planner"],
      ["https://seankhenry.com/tools/cac-payback-ltv-calculator", "cac-payback-ltv-calculator"],
      ["https://seankhenry.com/tools/sales-commission-calculator", "sales-commission-calculator"],
      ["https://seankhenry.com/tools/discount-impact-calculator", "discount-impact-calculator"],
      ["https://seankhenry.com/tools/outbound-math-calculator", "outbound-math-calculator"],
    ]
  );
  assert.equal(rows.length, 19);
  // Every tool a gap can link to is in the table, and the scorecard itself is not.
  const sites = rows.map((row) => row.match(/\]\((https:\/\/seankhenry\.com\/tools\/[a-z-]+)\)/)[1]);
  Object.keys(TOOLS).forEach((id) => assert.ok(sites.includes(TOOLS[id].url), id));
  assert.ok(!sites.includes("https://seankhenry.com/tools/gtm-systems-scorecard"));
  const links = [...readme.matchAll(/\]\((https?:\/\/[^)]+)\)/g)].map((m) => m[1]);
  links.forEach((url) => assert.match(url, /^https:\/\/(seankhenry\.com(\/tools\/[a-z-]+)?|github\.com\/shenrydev\/[A-Za-z-]+(\/actions\/workflows\/test\.yml(\/badge\.svg)?)?|shenrydev\.github\.io\/GTM-Systems-Scorecard\/)$/, url));
});

test("the README's level table matches the cut-offs in the code", () => {
  Score.LEVELS.forEach((level) => {
    assert.ok(readme.includes(`| ${level.name} | ${level.min}% to ${level.max}% | ${level.meaning} |`), level.name);
  });
});

test("the README's example figures match a real run", () => {
  const result = Score.score(AREAS, QUESTIONS, EXAMPLE.answers);
  result.areas.forEach((area) => assert.ok(readme.includes(`| ${area.name} | ${area.percent}% | ${area.level.name} |`), area.name));
  assert.ok(readme.includes(`| **Overall** | **${result.overall.percent}%** | **${result.overall.level.name}** |`));
  assert.ok(readme.includes(`It has ${result.gaps.length} gaps, ${result.overall.notSure} "Not sure" answers and ${result.strong.length} strong points.`));
  assert.ok(readme.includes(`${result.overall.available} points are available. It earns ${result.overall.points}, which is ${result.overall.percent}%.`));
});

test("the README's comparison example matches a real run of the earlier link it prints", () => {
  const Share = require("../share.js");
  const Report = require("../report.js");
  const section = readme.slice(readme.indexOf("## Retake and compare"), readme.indexOf("## How it scores"));
  const pasted = section.match(/```\r?\n(a=[0-3nx-]{30})\r?\n```/)[1];
  assert.equal(pasted, EARLIER);
  const now = Score.score(AREAS, QUESTIONS, EXAMPLE.answers);
  const compared = Score.compare(Score.score(AREAS, QUESTIONS, Share.decodePasted(pasted, QUESTIONS.length)), now);
  compared.areas.forEach((area) => {
    assert.ok(section.includes(`| ${area.name} | ${area.before.percent}% | ${area.now.percent}% | ${Report.changeText(area.change)} |`), area.name);
  });
  assert.ok(section.includes(`| **Overall** | **${compared.overall.before.percent}%** | **${compared.overall.now.percent}%** | **${Report.changeText(compared.overall.change)}** |`));
  assert.ok(
    section.includes(
      `${compared.up.length} questions moved up, ${compared.down.length} moved down, ${compared.closed.length} gaps were closed and ${compared.opened.length} is new. ${compared.notCompared} questions were not compared`
    )
  );
  assert.ok(readme.includes(`the overall score up ${compared.overall.change} percentage points from ${compared.overall.before.percent}%`));
  assert.equal(Report.CSV_SINCE_HEADERS.length, 5);
  assert.ok(section.includes("the CSV gains five columns on the right"));
});

test("the README's ranking rule, its example reason and its top three match the code", () => {
  const Report = require("../report.js");
  const section = readme.slice(readme.indexOf("## How gaps are ranked"), readme.indexOf("## The example"));
  ["1. Lowest score first.", "2. Then the higher impact weight first.", "3. Then the gap in the area with the lower score first.", "4. Then the order of the questions in `questions.js`."].forEach((line) => assert.ok(section.includes(line), line));
  const result = Score.score(AREAS, QUESTIONS, EXAMPLE.answers);
  assert.ok(section.includes('"' + Report.rankReason(result.gaps[0]) + '"'));
  assert.ok(section.includes('"' + Report.WHY_LABEL + '"'));
  assert.deepEqual(result.topThree.map((gap) => gap.question.id), ["ai-written-rules", "ai-undo", "ai-approval"]);
  result.topThree.forEach((gap) => assert.deepEqual([gap.points, gap.question.weight, gap.area.name, gap.area.percent], [0, 3, "AI and agent readiness", 20]));
  assert.deepEqual([result.gaps[3].question.id, result.gaps[3].points, result.gaps[3].question.weight, result.gaps[3].area.percent], ["tools-sync-failures", 0, 3, 47]);
  assert.ok(readme.includes("AI and agent readiness at 20%. Finding out that a sync has broken has the same score and weight in an area that scores 47%, so it is fourth."));
});

test("the README's combined example matches a real run of the three lines it prints", () => {
  const Share = require("../share.js");
  const Report = require("../report.js");
  const section = readme.slice(readme.indexOf("## Combine several people's answers"), readme.indexOf("## How it scores"));
  const pasted = section.match(/```\r?\n((?:[A-Za-z ]+ a=[0-3nx-]{30}\r?\n){3})```/)[1];
  assert.deepEqual(pasted.trim().split(/\r?\n/), EXAMPLE.people.map((person) => person[0] + " " + person[1]));
  const read = Share.decodeLines(pasted, QUESTIONS.length, Score.MIN_PEOPLE, Score.MAX_PEOPLE);
  const team = Score.combine(AREAS, QUESTIONS, read.runs);
  team.areas.forEach((area) => assert.ok(section.includes(`| ${area.name} | ${area.low}% | ${area.high}% | ${area.spread} |`), area.name));
  assert.ok(section.includes(`| **Overall** | **${team.overall.low}%** | **${team.overall.high}%** | **${team.overall.spread}** |`));
  const scores = team.people.map((person) => person.overall.percent + "%");
  assert.ok(section.includes(`The three overall scores are ${scores[0]}, ${scores[1]} and ${scores[2]}, and the three people still disagree on ${team.disagreements.length} of the 30 questions and agree on ${team.agreed}.`));
  const widest = team.disagreements[0];
  assert.equal(widest.question.id, "routing-response-time");
  assert.ok(section.includes(`where the answers run from ${widest.low} point to ${widest.high}.`));
  assert.ok(section.includes(`Two to ${["", "", "two", "", "", "", "", "", "", "", "", "", "twelve"][Score.MAX_PEOPLE]} lines.`));
  assert.ok(section.includes(`up to ${Share.MAX_LABEL} characters`));
  assert.ok(readme.includes("paste two to twelve saved links"));
  assert.equal(Report.TEAM_CSV_HEADERS[13], "People disagree");
});

test("the README's effort and owner example matches a real run of the link it prints", () => {
  const Share = require("../share.js");
  const section = readme.slice(readme.indexOf("## Effort, owner and the order of the plan"), readme.indexOf("## History of runs"));
  const link = section.match(/```\r?\n(#a=[^\s`]+)\r?\n```/)[1];
  assert.equal(link, NOTES_LINK);
  assert.ok(section.includes(`That is ${link.length - 1} characters after the \`#\`.`));
  const result = Score.score(AREAS, QUESTIONS, Share.decode(link, QUESTIONS.length));
  assert.deepEqual(result.answers, EXAMPLE.answers);
  const notes = Share.decodeNotes(link, QUESTIONS.length);
  const small = result.gaps.filter((gap) => notes.efforts[gap.index] === "s").map((gap) => gap.rank);
  assert.ok(section.includes(`Gaps ${small.slice(0, -1).join(", ")} and ${small[small.length - 1]} are marked small`));
  const blocks = Score.plan(result.gaps, "effort", notes.efforts).phases.map((phase) => phase.gaps.map((gap) => gap.rank).join(", "));
  assert.ok(section.includes(`the three blocks read ${blocks[0]}, then ${blocks[1]}, then ${blocks[2]}, and gap 10 stays after day 90`));
  assert.equal(result.gaps.filter((gap) => notes.efforts[gap.index] !== "" || notes.owners[gap.index] !== "").length, 8);
  assert.ok(section.includes("on eight of its gaps"));
  assert.ok(section.includes(`an owner to type, up to ${Share.MAX_OWNER} characters`));
  assert.ok(section.includes(`A link is never longer than ${Share.MAX_LENGTH} characters after the address.`));
  // How many different names fit, worked out the way the README says.
  const fits = (people) => Share.encodeWithNotes(EXAMPLE.answers, { efforts: [], owners: QUESTIONS.map((question, index) => (index < people ? "Owner " + index : "")) }).owners;
  assert.deepEqual([fits(12), fits(13)], [true, false]);
  assert.ok(section.includes('twelve names of the form "Owner 0" fit in the link and thirteen do not'));
});

test("the README's history example matches a real run of the four lines it prints", () => {
  const Share = require("../share.js");
  const Report = require("../report.js");
  const section = readme.slice(readme.indexOf("## History of runs"), readme.indexOf("## Combine several people's answers"));
  const pasted = section.match(/```\r?\n((?:Q[1-4] a=[0-3nx-]{30}\r?\n){4})```/)[1];
  assert.deepEqual(pasted.trim().split(/\r?\n/), EXAMPLE.runs.map((run) => run[0] + " " + run[1]));
  const trend = Score.trend(AREAS, QUESTIONS, Share.decodeLines(pasted, QUESTIONS.length, Score.MIN_RUNS, Score.MAX_RUNS).runs);
  Report.trendRows(trend).forEach((row) => assert.ok(section.includes("| " + row.join(" | ") + " |"), row[0]));
  assert.ok(section.includes(`Between Q1 and Q4, ${trend.ends.closed.length} gaps closed and ${trend.ends.opened.length} opened. The number of gaps in each run goes ${trend.runs.map((run) => run.gaps).join(", ")}.`));
  assert.ok(section.includes(`Three to ${["", "", "", "", "", "", "", "", "", "", "", "", "twelve"][Score.MAX_RUNS]} lines.`));
  assert.equal(Score.MIN_RUNS, 3);
  assert.ok(readme.includes("paste three to twelve saved links, oldest first"));
});

test("the README's one combined set of answers matches a real run of the three made-up people", () => {
  const Share = require("../share.js");
  const Report = require("../report.js");
  const section = readme.slice(readme.indexOf("### One combined set of answers"), readme.indexOf("## How it scores"));
  const team = Score.combine(AREAS, QUESTIONS, Share.decodeLines(TEAM_TEXT, QUESTIONS.length, Score.MIN_PEOPLE, Score.MAX_PEOPLE).runs);
  const lowest = Score.score(AREAS, QUESTIONS, Score.combineAnswers(team, "lowest"));
  const common = Score.score(AREAS, QUESTIONS, Score.combineAnswers(team, "common"));
  assert.ok(
    section.includes(
      `the lowest answer given comes to ${lowest.overall.percent}%, ${lowest.overall.level.name}, with ${lowest.gaps.length} gaps, and the most common answer comes to ${common.overall.percent}%, ${common.overall.level.name}, with ${common.gaps.length} gaps`
    )
  );
  const areas = lowest.areas.map((area) => area.percent + "%");
  assert.ok(section.includes(`By the lowest answer the six areas score ${areas.slice(0, 5).join(", ")} and ${areas[5]}.`));
  assert.ok(section.includes(`The link to the set, with its three names, is ${Share.encodeTeam("lowest", team.people).text.length} characters.`));
  assert.ok(section.includes(`The link can be up to ${Share.MAX_TEAM_LENGTH} characters after the address.`));
  assert.ok(section.includes("**" + Report.COMBINE_RULES.lowest.name + "**"));
  assert.ok(section.includes("**" + Report.COMBINE_RULES.common.name + ".**"));
  // The rules in the README say what the code's own words say.
  const plain = section.replace(/"(Not sure|Does not apply)"/g, "$1");
  assert.ok(plain.includes("Each question takes the lowest answer anyone gave. Not sure counts as 0 points, and a level statement is used ahead of Not sure when both score 0. Does not apply is used only when everyone who answered gave it."));
  assert.ok(plain.includes("Each question takes the answer most people gave. A tie goes to the lower answer, with a level statement ahead of Not sure when both score 0, and Does not apply loses any tie."));
  assert.ok(Report.COMBINE_RULES.lowest.text.startsWith("Each question takes the lowest answer anyone gave. Not sure counts as 0 points, and a level statement is used ahead of Not sure when both score 0. Does not apply is used only when everyone who answered gave it."));
  assert.ok(Report.COMBINE_RULES.common.text.startsWith("Each question takes the answer most people gave. A tie goes to the lower answer, with a level statement ahead of Not sure when both score 0, and Does not apply loses any tie."));
});

test("SECURITY.md gives the limits of the combined paste as the code has them", () => {
  const Share = require("../share.js");
  const security = read("SECURITY.md");
  assert.ok(security.includes(`Text longer than ${Share.MAX_LINES_TEXT} characters is refused unread.`));
  assert.ok(security.includes(`There must be ${Score.MIN_PEOPLE} to ${Score.MAX_PEOPLE} lines that are not blank.`));
  assert.ok(security.includes(`one over ${Share.MAX_LABEL} characters`));
  assert.ok(security.includes("The four downloads always have the same four fixed file names."));
  // The limits of the newer links and of the history paste, as the code has them.
  assert.ok(security.includes(`the whole link stays within ${Share.MAX_LENGTH} characters`));
  assert.ok(security.includes(`must unpack to 1 to ${Share.MAX_OWNER} characters`));
  assert.ok(security.includes(`It must be no longer than ${Share.MAX_TEAM_LENGTH} characters`));
  assert.ok(security.includes(`with a limit of ${Score.MIN_RUNS} to ${Score.MAX_RUNS} lines`));
  assert.ok(security.includes(`hold ${Score.MIN_PEOPLE} to ${Score.MAX_PEOPLE} people`));
  assert.ok(security.includes("`` \\| ` * _ [ ] ~ # ``"));
  assert.ok(security.includes("an empty comment is put after `@`"));
});

test("the README's weight counts and tool link count match the data file", () => {
  [3, 2, 1].forEach((weight) => {
    const count = QUESTIONS.filter((question) => question.weight === weight).length;
    assert.match(readme, new RegExp(`\\| ${weight} \\| [^|]+ \\| ${count} \\|`));
  });
  assert.ok(readme.includes(`${QUESTIONS.filter((question) => question.tool).length} of the 30 questions point to another free tool`));
});

test("the README shows the screenshot, and the file is a real PNG", () => {
  assert.match(readme, /\]\(screenshot\.png\)\]\(https:\/\/shenrydev\.github\.io\/GTM-Systems-Scorecard\/\)/);
  const png = fs.readFileSync(path.join(root, "screenshot.png"));
  assert.equal(png.subarray(1, 4).toString("latin1"), "PNG");
  // The width is stored as four bytes at offset 16.
  assert.equal(png.readUInt32BE(16), 1280);
});

test("SECURITY.md names every script the page loads, and the count it gives is right", () => {
  const security = read("SECURITY.md");
  ["index.html"].concat(scripts).forEach((name) => assert.ok(security.includes("`" + name + "`"), name));
  assert.match(security, /It is nine small files/);
  assert.equal(scripts.length + 1, 9);
});

// Characters that take no room on the line or change the direction text is
// shown in. A name that holds one can read as another name.
const HIDDEN = ["\u00ad", "\u061c", "\u200b", "\u200c", "\u200d", "\u200e", "\u200f", "\u202a", "\u202b", "\u202c", "\u202d", "\u202e", "\u2060", "\u2061", "\u2064", "\u2066", "\u2067", "\u2068", "\u2069", "\ufeff"];
const HIDDEN_ANY = /[\u00ad\u061c\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/;
const codeOf = (char) => "U+" + char.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0");
const ZEROS = "0".repeat(30);

test("a link whose owner name holds an invisible or direction-changing character is refused whole", () => {
  const Share = require("../share.js");
  // The link from the report of this problem: the name reads as "reverted".
  const reported = "#a=000000000000000000000000000000&o=000000000000000000000000000000&n=%E2%80%AEdetrever";
  assert.equal(Share.decode(reported, 30), null);
  assert.equal(Share.decodeNotes(reported, 30), null);
  assert.equal(Share.decodePasted(reported, 30), null);
  assert.deepEqual(Share.decodeNotes(reported.replace("%E2%80%AE", ""), 30).owners, QUESTIONS.map(() => "detrever"));
  HIDDEN.forEach((char) => {
    [char + "Ana", "A" + char + "na", "Ana" + char, "Ana B" + char + " C"].forEach((name) => {
      const link = "#a=" + ZEROS + "&o=" + ZEROS + "&n=" + encodeURIComponent(name);
      assert.equal(Share.decode(link, 30), null, codeOf(char));
      assert.equal(Share.decodeNotes(link, 30), null, codeOf(char));
      const team = "#t=l;" + ZEROS + ":" + encodeURIComponent(name) + ";" + ZEROS + ":Ben";
      assert.equal(Share.decodeTeam(team, 30, 2, 12), null, codeOf(char));
    });
    // A pasted line with such a name refuses the paste, as a control character does.
    assert.deepEqual(Share.decodeLines("A" + char + "na a=" + ZEROS + "\nBen a=" + ZEROS, 30, 2, 12), { error: "label", line: 1 }, codeOf(char));
  });
  assert.notEqual(Share.decodeTeam("#t=l;" + ZEROS + ":Ana;" + ZEROS + ":Ben", 30, 2, 12), null);
  // The page leaves such a link alone: nothing is ticked and no name is set.
  const page = openPage(reported);
  assert.deepEqual(page.answers(), QUESTIONS.map(() => null));
  assert.deepEqual(page.replaced, []);
  page.made.forEach((node) => assert.ok(!node.text.includes("detrever") && !String(node.value).includes("detrever")));
  const team = openPage("#t=l;" + ZEROS + ":%E2%80%AEdetrever;" + ZEROS + ":Ben");
  assert.equal(team.get("team-links").value, "");
  assert.equal(team.get("team-people-rows").children.length, 0);
  assert.deepEqual(team.replaced, []);
});

test("typed names lose invisible and direction-changing characters before they reach a link, the page, Markdown or CSV", () => {
  const Share = require("../share.js");
  const Report = require("../report.js");
  HIDDEN.forEach((char) => {
    const typed = char + "An" + char + "a  Lee" + char;
    assert.equal(Share.cleanName(typed, 40), "Ana Lee", codeOf(char));
    assert.equal(Report.cleanOwner(typed), "Ana Lee", codeOf(char));
    assert.equal(Report.cleanCompany(typed), "Ana Lee", codeOf(char));
    assert.equal(Report.escapeMarkdown(typed), "Ana  Lee", codeOf(char));
    const owners = QUESTIONS.map(() => "");
    owners[0] = typed;
    assert.ok(Share.encodeWithNotes(QUESTIONS.map(() => 0), { efforts: [], owners }).text.endsWith("&n=Ana%20Lee"), codeOf(char));
    assert.ok(Share.encodeTeam("lowest", [{ label: typed, answers: QUESTIONS.map(() => 0) }, { label: "Ben", answers: QUESTIONS.map(() => 1) }]).text.includes(":Ana%20Lee;"), codeOf(char));
  });
  // Only what is hidden goes. Letters with marks, other scripts and paired characters stay.
  ["Zoë Ångström", "山田 太郎", "علي", "Ana 😀", "O'Neil, Dana: ops=1"].forEach((name) => {
    assert.equal(Share.cleanName(name, 40), name);
    assert.equal(Report.cleanOwner(name), name);
  });

  // Through the page: an owner typed on a gap, into every file and the link.
  const page = openPage();
  page.click("load-example");
  page.get("company").value = "\u202eAcme\u200b Co\ufeff";
  setNote(page, "crm-duplicates", "s", "\u202eAn\u200ba\u2066 Lee\u2069\u00ad");
  page.click("copy-summary");
  page.click("copy-link");
  page.click("save-csv");
  page.click("save-plan");
  assert.equal(page.copied.length, 2);
  assert.equal(page.downloads.length, 2);
  assert.equal(page.copied[0].split("\n")[0], "## GTM Systems Scorecard: Acme Co");
  assert.match(page.copied[1], /&n=Ana%20Lee$/);
  assert.equal(page.downloads[0].text.split("\r\n").filter((line) => line.endsWith(",Small,Ana Lee")).length, 1);
  assert.ok(page.downloads[0].text.split("\r\n")[1].startsWith("Acme Co,"));
  assert.match(page.downloads[1].text, /Owner: Ana Lee/);
  // The first character of the CSV file is the mark that says it is UTF-8. It is the only one.
  page.copied.concat(page.downloads.map((file) => file.text.replace(/^\ufeff/, ""))).forEach((text) => assert.doesNotMatch(text, HIDDEN_ANY));
  assert.doesNotMatch(page.get("print-company").textContent, HIDDEN_ANY);

  // A person's name in pasted lines is refused, and nothing is combined.
  pasteAndCombine(page, "\u202eAna a=" + ZEROS + "\nBen a=" + ZEROS);
  assert.equal(page.get("team-status").textContent, "Line 1 has a name that is over 40 characters or is not plain text, so none were read. Nothing changed.");
  assert.equal(page.get("team-people-rows").children.length, 0);
  page.get("history-links").value = "Q1\u200b a=" + ZEROS.replace(/0/g, "1") + "\nQ2 a=" + ZEROS.replace(/0/g, "2") + "\nQ3 a=" + ZEROS.replace(/0/g, "3");
  page.click("history-show");
  assert.match(page.get("history-status").textContent, /^Line 1 has a name that is over 40 characters or is not plain text/);
});

test("a link to a combined set gives back every name it can hold, exactly, through the page", () => {
  const Share = require("../share.js");
  const names = ["Dana:", "Ops,", "A=", "B :", "x::", ":", "=", ",", "a = b,", "Sales: lead", "Zoë, Ops=", "Plain"];
  const runs = names.map((label, index) => ({ label, answers: QUESTIONS.map((question, at) => (at + index) % 4) }));
  ["lowest", "common"].forEach((rule) => {
    const packed = Share.encodeTeam(rule, runs);
    assert.equal(packed.names, true);
    assert.deepEqual(Share.decodeTeam(packed.text, 30, 2, 12).runs.map((run) => run.label), names);
    const page = openPage("#" + packed.text);
    assert.equal(page.get("team-status").textContent, "Combined 12 sets of answers. The results are below.");
    assert.deepEqual(page.get("team-people-rows").children.map((row) => row.children[0].textContent), names);
    // The link the page then makes is the link that was opened.
    page.click("team-link");
    assert.equal(page.copied[0], PAGE_URL + "#" + packed.text);
    // The lines in the box are lines a person could paste: combining them again changes nothing.
    page.click("team-combine");
    assert.deepEqual(page.get("team-people-rows").children.map((row) => row.children[0].textContent), names);
  });
  // People with no name stay numbered, next to named ones.
  const mixed = Share.encodeTeam("lowest", [runs[0], { label: "", answers: runs[1].answers }, runs[2]]);
  const page = openPage("#" + mixed.text);
  assert.deepEqual(page.get("team-people-rows").children.map((row) => row.children[0].textContent), ["Dana:", "Person 2", "A="]);
  // A name typed with a ":" after it still loses that one mark, as the page says.
  const typed = openPage();
  pasteAndCombine(typed, "Dana: a=" + ZEROS + "\nBen, a=" + ZEROS);
  assert.deepEqual(typed.get("team-people-rows").children.map((row) => row.children[0].textContent), ["Dana", "Ben"]);
});

test("the documents say which hidden characters a name may not hold and that a combined link gives names back whole", () => {
  const security = read("SECURITY.md");
  ["U+00AD", "U+061C", "U+200B to U+200F", "U+202A to U+202E", "U+2060 to U+2064", "U+2066 to U+2069", "U+FEFF"].forEach((range) => assert.ok(security.includes(range), range));
  // Every character the documents name is one the code refuses in a link and removes from a typed name.
  const Share = require("../share.js");
  [0xad, 0x61c, 0x200b, 0x200c, 0x200d, 0x200e, 0x200f, 0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2060, 0x2061, 0x2062, 0x2063, 0x2064, 0x2066, 0x2067, 0x2068, 0x2069, 0xfeff].forEach((code) => {
    const char = String.fromCharCode(code);
    assert.equal(Share.cleanName("A" + char + "b", 40), "Ab", code.toString(16));
    assert.equal(Share.decodeTeam("t=l;" + ZEROS + ":A" + encodeURIComponent(char) + "b;" + ZEROS, 30, 2, 12), null, code.toString(16));
  });
  // The neighbours of those ranges are ordinary characters and are kept.
  [0xac, 0xae, 0x200a, 0x2010, 0x2065, 0x2070].forEach((code) => assert.equal(Share.cleanName("A" + String.fromCharCode(code) + "b", 40).length, 3, code.toString(16)));
  assert.match(security, /no control character, no line break, no character that takes no room or changes the direction of text, and no stray spaces/);
  assert.match(security, /comes back exactly as the link held it/);
  assert.match(readme, /Characters you cannot see are not kept in names\./);
  assert.match(readme, /with every name exactly as the link holds it, a name that ends in `:`, `,` or `=` included/);
});

// More characters that take no room: the Hangul fillers, the Mongolian vowel
// separator, the combining grapheme joiner, the deprecated format characters,
// the blank braille pattern, the variation selectors and the tag characters.
const range = (from, to) => Array.from({ length: to - from + 1 }, (unused, index) => from + index);
const FILLERS = [0x3164, 0x115f, 0x1160, 0xffa0, 0x180e, 0x034f, 0x2800].concat(range(0x206a, 0x206f), range(0xfe00, 0xfe0f), range(0xe0000, 0xe007f));
const pointOf = (code) => "U+" + code.toString(16).toUpperCase().padStart(4, "0");

test("a name made of fillers, variation selectors or tag characters cannot look blank: a link holding one is refused whole and a typed name loses them", () => {
  const Share = require("../share.js");
  const Report = require("../report.js");
  assert.equal(FILLERS.length, 7 + 6 + 16 + 128);
  FILLERS.forEach((code) => {
    const char = String.fromCodePoint(code);
    // A name that is nothing else is no name at all.
    assert.equal(Share.cleanName(char, 40), "", pointOf(code));
    assert.equal(Report.cleanOwner(char + char), "", pointOf(code));
    assert.equal(Report.cleanCompany(char), "", pointOf(code));
    // Typed among letters they go, with no space left behind.
    const typed = char + "An" + char + "a  Lee" + char;
    assert.equal(Share.cleanName(typed, 40), "Ana Lee", pointOf(code));
    assert.equal(Report.cleanOwner(typed), "Ana Lee", pointOf(code));
    assert.equal(Report.cleanCompany(typed), "Ana Lee", pointOf(code));
    assert.equal(Report.escapeMarkdown(typed), "Ana  Lee", pointOf(code));
    const owners = QUESTIONS.map(() => "");
    owners[0] = typed;
    assert.ok(Share.encodeWithNotes(QUESTIONS.map(() => 0), { efforts: [], owners }).text.endsWith("&n=Ana%20Lee"), pointOf(code));
    // Read from a link or a pasted line, they refuse it whole.
    [char, char + "Ana", "A" + char + "na", "Ana" + char].forEach((name) => {
      const link = "#a=" + ZEROS + "&o=" + ZEROS + "&n=" + encodeURIComponent(name);
      assert.equal(Share.decode(link, 30), null, pointOf(code));
      assert.equal(Share.decodeNotes(link, 30), null, pointOf(code));
      assert.equal(Share.decodePasted(link, 30), null, pointOf(code));
      assert.equal(Share.decodeTeam("#t=l;" + ZEROS + ":" + encodeURIComponent(name) + ";" + ZEROS + ":Ben", 30, 2, 12), null, pointOf(code));
    });
    assert.deepEqual(Share.decodeLines("A" + char + "na a=" + ZEROS + "\nBen a=" + ZEROS, 30, 2, 12), { error: "label", line: 1 }, pointOf(code));
  });
  // The neighbours of those characters are ordinary and are kept, and so is a character outside the first plane.
  [0x3163, 0x3165, 0x115e, 0x1161, 0xff9f, 0xffa1, 0x034e, 0x0350, 0x2070, 0x27ff, 0x2801, 0xfdff, 0xfe10, 0xe0080, 0x1f600].forEach((code) => {
    const name = "A" + String.fromCodePoint(code) + "b";
    assert.equal(Share.cleanName(name, 40), name, pointOf(code));
    assert.equal(Report.cleanOwner(name), name, pointOf(code));
    assert.notEqual(Share.decodeTeam("#t=l;" + ZEROS + ":" + encodeURIComponent(name) + ";" + ZEROS + ":Ben", 30, 2, 12), null, pointOf(code));
  });

  // Through the page: a link whose name is one Hangul filler ticks nothing and sets no name.
  const linked = openPage("#a=" + ZEROS + "&o=" + ZEROS + "&n=%E3%85%A4");
  assert.deepEqual(linked.answers(), QUESTIONS.map(() => null));
  assert.deepEqual(linked.replaced, []);
  const team = openPage("#t=l;" + ZEROS + ":%E3%85%A4;" + ZEROS + ":Ben");
  assert.equal(team.get("team-people-rows").children.length, 0);
  // A company and an owner typed with them come out plain, and one typed as nothing else is left out.
  const page = openPage();
  page.click("load-example");
  page.get("company").value = "\u3164Acme\u2800 Co\udb40\udc41\ufe0f";
  setNote(page, "crm-duplicates", "s", "\u115fAn\u034fa\u206a Lee\uffa0\u180e\u1160");
  page.click("copy-summary");
  page.click("copy-link");
  page.click("save-csv");
  assert.equal(page.copied[0].split("\n")[0], "## GTM Systems Scorecard: Acme Co");
  assert.match(page.copied[1], /&n=Ana%20Lee$/);
  assert.equal(page.downloads[0].text.split("\r\n").filter((line) => line.endsWith(",Small,Ana Lee")).length, 1);
  const blank = openPage();
  blank.click("load-example");
  blank.get("company").value = "\u3164\u3164";
  blank.click("copy-summary");
  assert.equal(blank.copied[0].split("\n")[0], "## GTM Systems Scorecard");
  pasteAndCombine(blank, "\u3164 a=" + ZEROS + "\nBen a=" + ZEROS);
  assert.equal(blank.get("team-status").textContent, "Line 1 has a name that is over 40 characters or is not plain text, so none were read. Nothing changed.");
});

test("share.js and report.js hold the same list of hidden characters, and the documents name every one", () => {
  const list = (name, label) => new RegExp("var " + label + " = /\\[(.*)\\]\\+?/(g?u)").exec(read(name));
  const shareHidden = list("share.js", "HIDDEN");
  const reportHidden = list("report.js", "HIDDEN");
  const control = list("share.js", "CONTROL");
  assert.ok(shareHidden && reportHidden && control);
  assert.equal(shareHidden[1], reportHidden[1]);
  assert.equal(shareHidden[2], "gu");
  assert.equal(reportHidden[2], "gu");
  assert.equal(control[2], "u");
  assert.ok(control[1].endsWith(shareHidden[1]));
  const security = read("SECURITY.md");
  ["U+034F", "U+115F", "U+1160", "U+180E", "U+206A to U+206F", "U+2800", "U+3164", "U+FE00 to U+FE0F", "U+FFA0", "U+E0000 to U+E007F"].forEach((name) => assert.ok(security.includes(name), name));
  assert.match(readme, /A soft hyphen, a zero width space or joiner, a filler that shows as a blank, a variation selector, a tag character and the marks that change the direction text is shown in are removed from a company name and an owner before they are shown or written\./);
});

test("the print layout is tight enough for the page counts the README states, on A4 and on US Letter", () => {
  const css = read("style.css");
  const print = css.slice(css.indexOf("@media print"));
  // Measured in a browser: at 1.3 the plain example runs three lines on to a third page on US Letter.
  assert.match(print, /body \{\s*font-size: 9pt;\s*line-height: 1\.25;\s*\}/);
  assert.match(print, /@page \{\s*margin: 10mm;\s*\}/);
  // No text on paper is set smaller than the footer's 8pt.
  for (const size of print.match(/font-size: [\d.]+pt/g)) assert.ok(parseFloat(size.slice(11)) >= 8, size);
  assert.match(
    readme,
    /On A4 and on US Letter paper the example prints on two pages\. With the earlier run beside it that is four, with a combined set of three people five, and with a history of four runs three\. The additions do not simply add up: the earlier run and the three people together print on six pages, the three people and the history on six, and all three on seven\. The earlier run and the history together print on four pages on A4 and five on US Letter\./
  );
  assert.doesNotMatch(readme, /adds three more|adds one\./);
});
