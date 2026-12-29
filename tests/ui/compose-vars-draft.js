// parity: macos windows linux
// Regression for #1699: an unsaved .env edit in Compose -> Variables survives
// the list refreshes and focus/redraw events that rebuild the view behind it,
// stays isolated per project directory, preserves the caret, and handles
// concurrent saves, discards, and project removal safely.
const R = [];
const t = (name, fn) => { try { fn(); R.push("PASS " + name); } catch (e) { R.push("FAIL " + name + ": " + e.message); } };
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(m + ": got " + JSON.stringify(a) + " want " + JSON.stringify(b)); };
const click = (el) => el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
const ta = () => document.querySelector("#cmp-vars-ta");
const dot = () => !!document.querySelector('[data-cmptab="vars"] .edot');
const discVisible = () => { const d = document.querySelector("[data-cmpvardiscard]"); return !!d && !d.hidden; };
const type = (text) => { ta().value = text; ta().dispatchEvent(new Event("input", { bubbles: true })); };

ui.vm = "running";
const lists = {
  type: "lists",
  containers: [
    { Id: "d1", Names: ["/shop-web-1"], Image: "nginx", State: "running", Status: "Up", Created: 1, Ports: [], Labels: { "com.docker.compose.project": "shop", "com.docker.compose.service": "web" } },
    { Id: "d2", Names: ["/blog-web-1"], Image: "nginx", State: "running", Status: "Up", Created: 1, Ports: [], Labels: { "com.docker.compose.project": "blog", "com.docker.compose.service": "web" } },
  ],
  images: [], volumes: [], networks: [],
};
const proj = { name: "shop", dir: "/w/shop", files: ["/w/shop/compose.yaml"], readable: true, error: null, updated: 1,
  services: [{ name: "web", image: "nginx", build: "", ports: [], volumes: [], depends: [], networks: [], kinds: [] }],
  containers: [{ service: "web", id: "d1", name: "shop-web-1", image: "nginx", state: "running", status: "Up" }] };
const projBlog = { name: "blog", dir: "/w/blog", files: ["/w/blog/compose.yaml"], readable: true, error: null, updated: 1,
  services: [{ name: "web", image: "nginx", build: "", ports: [], volumes: [], depends: [], networks: [], kinds: [] }],
  containers: [{ service: "web", id: "d2", name: "blog-web-1", image: "nginx", state: "running", status: "Up" }] };
const names = [{ name: "MY_TOKEN", required: true, default: false }];
const saved = (extra) => ({ type: "composevars", name: "shop", vars: {}, names, text: "", ...extra });
kiri.on(lists);
kiri.on({ type: "composeprojects", logos: {}, projects: [proj, projBlog] });
show("compose");
cmpOpen("shop");
prefs.composeVars = true;
click(document.querySelector('[data-cmptab="vars"]'));
kiri.on(saved());

const DRAFT = "NEW_VAR=typed\n";

t("typing keeps a draft, marks the tab, and shows Discard", () => {
  type(DRAFT);
  eq([ta().value, dot(), discVisible(), cmp.varDrafts.get("shop\0/w/shop")], [DRAFT, true, true, DRAFT], "draft, dot and discard");
});

t("a list refresh keeps the draft, dot, highlight, and caret position", () => {
  ta().setSelectionRange(4, 7);
  kiri.on(lists);
  eq([ta().value, dot(), document.querySelectorAll("#cmp-vars-gut div").length, ta().selectionStart, ta().selectionEnd], [DRAFT, true, 2, 4, 7], "after lists");
});

t("a redraw with the same project list keeps the draft", () => {
  kiri.on({ type: "composeprojects", logos: {}, projects: [proj, projBlog] });
  eq([ta().value, dot()], [DRAFT, true], "after composeprojects");
});

t("an unsolicited composevars answer keeps the draft and caret", () => {
  ta().setSelectionRange(2, 5);
  kiri.on(saved());
  eq([ta().value, dot(), ta().selectionStart, ta().selectionEnd], [DRAFT, true, 2, 5], "after composevars");
});

t("a plain render and a lost/regained window focus keep the draft", () => {
  render();
  window.dispatchEvent(new Event("blur"));
  window.dispatchEvent(new Event("focus"));
  kiri.on({ type: "dockersock", ok: true });
  eq([ta().value, dot()], [DRAFT, true], "after render and focus");
});

t("editing back to the saved text clears the draft", () => {
  type("");
  eq([dot(), discVisible(), cmp.varDrafts.has("shop\0/w/shop")], [false, false, false], "cleared on revert");
  type(DRAFT);
});

t("a refused Save keeps the draft and says why", () => {
  click(document.querySelector("[data-cmpvarsave]"));
  kiri.on({ type: "composevars", name: "shop", error: "PATH isn't a variable Kiri can set" });
  eq([ta().value, dot(), !!document.querySelector("#cmp-tab .warn")], [DRAFT, true, true], "after refused save");
});

t("editing while Save is in flight preserves the newer edit", () => {
  click(document.querySelector("[data-cmpvarsave]"));
  const NEWER = "NEW_VAR=typed\nEXTRA=1\n";
  type(NEWER);
  kiri.on(saved({ vars: { NEW_VAR: "typed" }, text: DRAFT }));
  eq([ta().value, dot(), cmp.varDrafts.get("shop\0/w/shop")], [NEWER, true, NEWER], "newer edit survived save ack");
});

t("a successful Save clears the draft and adopts what was kept", () => {
  type(DRAFT);
  sent.length = 0;
  click(document.querySelector("[data-cmpvarsave]"));
  eq(sent.find((m) => m.type === "composevars")?.value?.text, DRAFT, JSON.stringify(sent));
  const kept = "# note\nNEW_VAR=typed\n";
  kiri.on(saved({ vars: { NEW_VAR: "typed" }, text: kept }));
  eq([ta().value, dot(), discVisible(), cmp.varDrafts.has("shop\0/w/shop")], [kept, false, false, false], "after saved answer");
});

t("switching between projects keeps independent drafts and ignores unrelated responses", () => {
  type("SHOP_ONLY=1\n");
  click(document.querySelector("[data-cmpvarsave]"));
  // Unrelated project response must not clear shop's pending save or draft.
  kiri.on({ type: "composevars", name: "blog", vars: {}, names: [], text: "" });
  eq([ta().value, dot(), cmp.varSaving?.name], ["SHOP_ONLY=1\n", true, "shop"], "blog response did not clear shop save");
  kiri.on(saved({ error: "retry" }));

  // Switch to blog, type a separate draft, then switch back to shop.
  cmpOpen("blog");
  click(document.querySelector('[data-cmptab="vars"]'));
  kiri.on({ type: "composevars", name: "blog", vars: {}, names: [], text: "" });
  type("BLOG_ONLY=2\n");
  cmpOpen("shop");
  click(document.querySelector('[data-cmptab="vars"]'));
  kiri.on(saved({ vars: { NEW_VAR: "typed" }, text: "# note\nNEW_VAR=typed\n" }));
  eq([ta().value, dot(), cmp.varDrafts.get("blog\0/w/blog")], ["SHOP_ONLY=1\n", true, "BLOG_ONLY=2\n"], "both drafts preserved");
});

t("Discard reverts the draft and hides the dot", () => {
  click(document.querySelector("[data-cmpvardiscard]"));
  eq([ta().value, dot(), discVisible(), cmp.varDrafts.has("shop\0/w/shop")], ["# note\nNEW_VAR=typed\n", false, false, false], "after discard");
});

t("forgetting a project and reopening another directory with the same name never leaks the old draft", () => {
  type("SECRET_FROM_OLD_DIR=hunter2\n");
  eq(cmp.varDrafts.has("shop\0/w/shop"), true, "old dir draft present");
  // Simulate project forget + new project under the same name at a different path.
  cmpVarClear("shop");
  const projNew = { ...proj, dir: "/w/shop-other", files: ["/w/shop-other/compose.yaml"] };
  kiri.on({ type: "composeprojects", logos: {}, projects: [projNew, projBlog] });
  cmpOpen("shop");
  click(document.querySelector('[data-cmptab="vars"]'));
  kiri.on(saved({ vars: {}, text: "" }));
  eq([ta().value, dot(), cmp.varDrafts.size], ["", false, 1], "old dir secret not restored; blog draft intact");
});
report(R);
