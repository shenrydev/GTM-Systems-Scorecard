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
const { QUESTIONS, TOOLS, EXAMPLE } = require("../questions.js");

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
  assert.match(reader, /var answers = Share\.decode\(location\.hash, QUESTIONS\.length\);/);
  assert.match(reader, /if \(answers === null\) return false;/);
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
  assert.match(builder, /return location\.href\.split\("#"\)\[0\] \+ "#" \+ Share\.encode\(readAnswers\(\)\);/);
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

test("every download is saved by one function under one of two fixed names", () => {
  const app = read("app.js");
  assert.equal(app.match(/\.download = /g).length, 1);
  assert.match(app, /link\.download = fileName;/);
  assert.match(app, /var CSV_NAME = "gtm-systems-scorecard-results\.csv";/);
  assert.match(app, /var PLAN_NAME = "gtm-systems-scorecard-90-day-plan\.md";/);
  assert.equal(app.match(/saveFile\(/g).length, 3);
  assert.equal(app.match(/new Blob\(/g).length, 1);
});

test("the CSV download goes through the writer that makes formula cells safe", () => {
  const app = read("app.js");
  assert.match(app, /saveFile\("\\ufeff" \+ Csv\.serialize\(rows\), "text\/csv;charset=utf-8", CSV_NAME/);
  assert.equal(app.match(/Csv\./g).length, 1);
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
  const allowed = ["class", "viewBox", "preserveAspectRatio", "aria-hidden", "focusable", "x", "y", "width", "height", "x1", "x2", "y1", "y2", "draw"];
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
    "test/csv.test.js",
    "test/questions.test.js",
    "test/report.test.js",
    "test/score.test.js",
    "test/security.test.js",
    "test/share.test.js",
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
  assert.deepEqual(ids, ["company", "progress", "copy-text"]);
  ids.forEach((id) => assert.match(html, new RegExp(`<label for="${id}"`), `${id} has no label`));
  const buttons = [...html.matchAll(/<button\b[^>]*>([^<]*)<\/button>/g)];
  assert.equal(buttons.length, 8);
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
    assert.doesNotMatch(read(name), /hire me|book a call|pricing|\$\d|per month|discount|limited time/i, name);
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
  const radios = page.made.filter((node) => node.tagName === "input" && node.id !== "company");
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

// The numbers and links in the README are checked against the code, so the
// docs cannot drift from what the page does.
const readme = read("README.md");
const Score = require("../score.js");
const { AREAS } = require("../questions.js");

test("the README lists the other nine tools, says one of ten, and links only known places", () => {
  assert.match(readme, /This is one of ten open source tools in the same series\./);
  const start = readme.indexOf("## More free GTM tools");
  const table = readme.slice(start, readme.indexOf("## Contributing"));
  const rows = table.split("\n").filter((line) => /^\| \[/.test(line));
  assert.equal(rows.length, 9);
  const sites = rows.map((row) => row.match(/\]\((https:\/\/seankhenry\.com\/tools\/[a-z-]+)\)/)[1]);
  assert.deepEqual(sites.slice().sort(), Object.keys(TOOLS).map((id) => TOOLS[id].url).sort());
  rows.forEach((row) => assert.match(row, /\[Source\]\(https:\/\/github\.com\/shenrydev\/[A-Za-z-]+\) \|$/));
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
