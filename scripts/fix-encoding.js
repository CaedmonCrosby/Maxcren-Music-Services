const fs = require("fs");

function fix(file, replacements) {
  let t = fs.readFileSync(file, "utf8");
  const before = (t.match(/\uFFFD/g) || []).length;
  for (const [from, to] of replacements) {
    t = t.split(from).join(to);
  }
  t = t.replace(/id="dashboard-email">\uFFFD</g, 'id="dashboard-email">—<');
  t = t.replace(/id="dashboard-username">\uFFFD</g, 'id="dashboard-username">—<');
  t = t.replace(/id="hero-last-update">\uFFFD</g, 'id="hero-last-update">—<');
  const after = (t.match(/\uFFFD/g) || []).length;
  fs.writeFileSync(file, t, { encoding: "utf8" });
  console.log(file, "FFFD before", before, "after", after);
  if (after > 0) {
    let i = 0;
    let n = 0;
    while ((i = t.indexOf("\uFFFD", i)) >= 0 && n < 15) {
      const start = Math.max(0, i - 35);
      const end = Math.min(t.length, i + 35);
      console.log(" leftover:", JSON.stringify(t.slice(start, end)));
      i += 1;
      n += 1;
    }
  }
}

fix("index.html", [
  ["Master Only \uFFFD online mastering", "Master Only — online mastering"],
  ["$49\uFFFD$199", "$49–$199"],
  ["Fran\uFFFDais", "Français"],
  ["Espa\uFFFDol", "Español"],
  ["&nbsp;\uFFFD&nbsp;", "&nbsp;·&nbsp;"],
  [
    "\uFFFDClean, musical master \uFFFD and the revision notes actually made sense.\uFFFD \uFFFD ",
    "“Clean, musical master — and the revision notes actually made sense.” — ",
  ],
  [
    "\uFFFDThe master translated on car speakers and earbuds without crushing the dynamics.\uFFFD",
    "“The master translated on car speakers and earbuds without crushing the dynamics.”",
  ],
  [
    "\uFFFDMix + master in one lane fixed the low end and kept the aggression.\uFFFD",
    "“Mix + master in one lane fixed the low end and kept the aggression.”",
  ],
  [
    "\uFFFDFast, clear notes, and a loudness pass that still felt musical.\uFFFD",
    "“Fast, clear notes, and a loudness pass that still felt musical.”",
  ],
  ["$45\uFFFD$85", "$45–$85"],
  ["Limited spots \uFFFD No card \uFFFD No account", "Limited spots · No card · No account"],
  ["inbox \uFFFD on us.", "inbox — on us."],
  ["reviewed \uFFFD not automated", "reviewed — not automated"],
  ["preview \uFFFD $0.00 ?", "preview — $0.00 →"],
  ["preview \uFFFD $0.00", "preview — $0.00"],
  ["1\uFFFD2 business days", "1–2 business days"],
  ["\uFFFD 2026 Maxcren", "© 2026 Maxcren"],
  ["time \uFFFD debounced", "time — debounced"],
]);

fix("dashboard.html", [
  ["resolves \uFFFD prevents", "resolves — prevents"],
  ["workspace \uFFFD Maxcren", "workspace · Maxcren"],
  ["\uFFFD 2026 Maxcren", "© 2026 Maxcren"],
  ['title="Dismiss">\uFFFD</button>', 'title="Dismiss">×</button>'],
]);
