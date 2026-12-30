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
    "test/compare.test.js",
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
  assert.deepEqual(ids, ["company", "progress", "copy-text", "earlier"]);
  ids.forEach((id) => assert.match(html, new RegExp(`<label for="${id}"`), `${id} has no label`));
  const buttons = [...html.matchAll(/<button\b[^>]*>([^<]*)<\/button>/g)];
  assert.equal(buttons.length, 10);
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

// The numbers and links in the README are checked against the code, so the
// docs cannot drift from what the page does.
const readme = read("README.md");
const Score = require("../score.js");
const { AREAS } = require("../questions.js");

test("the README lists the other twelve tools, gives no count of the series, and links only known places", () => {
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
    ]
  );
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
