// An unsaved .env edit is the person's own: list refreshes, redraws and a
// refused Save must not put the saved text back over it. A successful Save
// adopts what the engine kept, and the tab says when there is a draft (#1699).
const R = [];
const t = (name, fn) => { try { fn(); R.push("PASS " + name); } catch (e) { R.push("FAIL " + name + ": " + e.message); } };
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(m + ": got " + JSON.stringify(a) + " want " + JSON.stringify(b)); };
const click = (el) => el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
const ta = () => document.querySelector("#cmp-vars-ta");
const dot = () => !!document.querySelector('[data-cmptab="vars"] .edot');
const type = (text) => { ta().value = text; ta().dispatchEvent(new Event("input", { bubbles: true })); };

ui.vm = "running";
const lists = { type: "lists", containers: [{ Id: "d1", Names: ["/shop-web-1"], Image: "nginx", State: "running", Status: "Up", Created: 1, Ports: [], Labels: { "com.docker.compose.project": "shop", "com.docker.compose.service": "web" } }], images: [], volumes: [], networks: [] };
const proj = { name: "shop", dir: "/w/shop", files: ["/w/shop/compose.yaml"], readable: true, error: null, updated: 1,
  services: [{ name: "web", image: "nginx", build: "", ports: [], volumes: [], depends: [], networks: [], kinds: [] }],
  containers: [{ service: "web", id: "d1", name: "shop-web-1", image: "nginx", state: "running", status: "Up" }] };
const names = [{ name: "MY_TOKEN", required: true, default: false }];
const saved = (extra) => ({ type: "composevars", name: "shop", vars: {}, names, text: "", ...extra });
kiri.on(lists);
kiri.on({ type: "composeprojects", logos: {}, projects: [proj] });
show("compose");
cmpOpen("shop");
prefs.composeVars = true;
click(document.querySelector('[data-cmptab="vars"]'));
kiri.on(saved());

const DRAFT = "NEW_VAR=typed\n";

t("typing keeps a draft and marks the tab", () => {
  type(DRAFT);
  eq([ta().value, dot(), cmp.varDraft], [DRAFT, true, { name: "shop", text: DRAFT }], "draft and dot");
});

t("a list refresh keeps the draft, the dot and the highlight", () => {
  kiri.on(lists);
  eq([ta().value, dot(), document.querySelectorAll("#cmp-vars-gut div").length], [DRAFT, true, 2], "after lists");
});

t("a redraw with the same project list keeps the draft", () => {
  kiri.on({ type: "composeprojects", logos: {}, projects: [proj] });
  eq([ta().value, dot()], [DRAFT, true], "after composeprojects");
});

t("a fresh composevars answer keeps the draft", () => {
  kiri.on(saved());
  eq([ta().value, dot()], [DRAFT, true], "after composevars");
});

t("a plain render and a lost/regained window focus keep the draft", () => {
  render();
  window.dispatchEvent(new Event("blur"));
  window.dispatchEvent(new Event("focus"));
  kiri.on({ type: "dockersock", ok: true });
  eq([ta().value, dot()], [DRAFT, true], "after render and focus");
});

t("a refused Save keeps the draft and says why", () => {
  click(document.querySelector("[data-cmpvarsave]"));
  kiri.on({ type: "composevars", name: "shop", error: "PATH isn't a variable Kiri can set" });
  eq([ta().value, dot(), !!document.querySelector("#cmp-tab .warn")], [DRAFT, true, true], "after refused save");
});

t("a successful Save clears the draft and adopts what was kept", () => {
  sent.length = 0;
  click(document.querySelector("[data-cmpvarsave]"));
  eq(sent.find((m) => m.type === "composevars")?.value?.text, DRAFT, JSON.stringify(sent));
  const kept = "# note\nNEW_VAR=typed\n";
  kiri.on(saved({ vars: { NEW_VAR: "typed" }, text: kept }));
  eq([ta().value, dot(), cmp.varDraft], [kept, false, null], "after saved answer");
});

t("a new draft again survives a refresh", () => {
  type("OTHER=x\n");
  kiri.on(lists);
  eq([ta().value, dot()], ["OTHER=x\n", true], "second draft");
});

t("another project's answer does not take over this project's draft", () => {
  kiri.on({ type: "composevars", name: "other", vars: {}, names: [], text: "" });
  kiri.on(saved({ vars: { NEW_VAR: "typed" }, text: "# note\nNEW_VAR=typed\n" }));
  eq([ta().value, dot(), cmp.varDraft], ["OTHER=x\n", true, { name: "shop", text: "OTHER=x\n" }], "after another project's answer");
});
report(R);
