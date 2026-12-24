import { DOCUMENT_TYPE_LABELS, canonicalIdentity, evidenceGradeFor, foldDerivativeRecords, formatCalendarDate, mergeSignalLayers } from "./lib/records.mjs";
import { buildGraph, isSourceChecked } from "./lib/graph.mjs";
import { createResolver, SURFACE_TYPE_LABELS, ACCESS_EXTENT_LABELS, isIndependentEvent } from "./lib/source-registry.mjs";

export const state = {
  labs: [], methods: [], glossary: [], resources: [], signals: [], network: null, meta: null,
  researchProfiles: new Map(), researchCounts: null, watchedLabIds: new Set(),
  coverage: null, coverageByLab: new Map(), graph: null, bundles: null, manifest: null,
  papers: [], paperLinks: [], papersByDoi: new Map(), papersByCanonicalId: new Map(), linksByPaper: new Map(),
  recordOverlays: new Map(),
  source: "all", topic: "all", documentClass: "all", signalSort: "relevance", visibleSignals: 8,
  labCategory: "All", labSearch: "", methodGroup: "All", methodSearch: "",
  resourceType: "All", glossarySearch: "", visibleGlossary: 8, selectedMechanism: "lipid-peroxidation",
  explainers: [], glossaryLang: "en", glossarySort: "corpus", termUsage: new Map(),
  paperTheme: "All", paperSearch: "",
};

// Collapsing removes rows from above the viewport, so the document shortens under the reader and
// the browser leaves them wherever that lands — usually somewhere unrelated, further down the
// page. Returning to the top of the list they just collapsed keeps them where they were looking.
// Optional-called throughout because the test harness's stub elements implement no geometry.
function returnToListTop(selector) {
  $(selector)?.scrollIntoView?.({ behavior: "smooth", block: "start" });
}

// One "show more" step, and the length each list returns to when collapsed. Expansion used to be
// one-way: the signal list only ever grew by 8, and the terminology list jumped straight to every
// entry with no way back. A control that can only go one direction is not an expand/collapse.
const PAGE_STEP = 8;
// The list length at the end of the previous render, so an expansion can animate only the records
// it actually added rather than replaying the entrance for the whole list.
let renderedSignalCount = 0;
let renderedGlossaryCount = 0;

const categoryLabels = { core: "Core mechanisms", methods: "Methods & chemistry", translational: "Disease & translation", adjacent: "Strategic adjacent fields" };
// The badge states the route a record arrived by. What kind of document it is comes from
// the separate document badge, because a PubMed hit can be original research, a Spotlight
// or an erratum and the route cannot tell them apart.
const sourceLabels = { paper: "Literature record", preprint: "Preprint", trial: "Clinical registry" };
const evidenceOrder = { A: 4, B: 3, C: 2, D: 1 };
const topicMap = {
  "脂质过氧化": "lipid peroxidation", "铁稳态": "iron homeostasis", "溶酶体": "lysosome", "线粒体": "mitochondria",
  "硒代谢": "selenium metabolism", "细胞器接触": "organelle contacts", "肿瘤转化": "cancer translation", "肾损伤": "kidney injury",
  "方法学": "methods", "临床试验": "clinical study", "膜锚定": "membrane anchoring", "结构生物学": "structural biology",
  "神经退行": "neurodegeneration", "多胺": "polyamines", "代谢": "metabolism", "机制": "mechanism", "药物发现": "drug discovery",
  "器官移植": "organ transplantation", "铁死亡抑制剂": "ferroptosis inhibitor", "离体灌流": "ex situ perfusion", "转化": "translation",
  "维生素B2": "vitamin B2", "蛋白质稳态": "protein quality control", "肺癌": "lung cancer", "体内模型": "in vivo models",
  "肿瘤转移": "metastasis", "微环境": "microenvironment", "黑色素瘤": "melanoma", "化学生物学": "chemical biology",
  "死亡传播": "death propagation", "异质性": "heterogeneity", "活细胞成像": "live-cell imaging", "细胞衰老": "senescence",
  "化学蛋白质组": "chemical proteomics", "药物筛选": "screening", "肿瘤微环境": "tumour microenvironment",
  "磷脂过氧化": "phospholipid peroxidation", "质膜": "plasma membrane", "光遗传": "optogenetics", "膜生物物理": "membrane biophysics",
  "雌二醇": "oestradiol", "醚脂质": "ether lipids", "氧化磷脂": "oxidized phospholipids", "可重复性": "reproducibility",
  "证据标准": "evidence standards", "癌症转化": "cancer translation", "负结果": "negative results", "研究诚信": "research integrity",
  "纳米铁": "iron-loaded nanoparticles", "实体瘤": "solid tumours", "胶质母细胞瘤": "glioblastoma", "药物再利用": "drug repurposing",
  "生物标志物": "biomarkers", "危重症": "critical illness", "观察研究": "observational study"
};

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const hasCjk = (value = "") => /[\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af]/u.test(String(value));
const escapeHtml = (value = "") => String(value).replace(/[&<>'"]/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[character]);
const safeUrl = (value = "") => { try { const url = new URL(value, location.href); return ["https:", "http:"].includes(url.protocol) ? url.href : "#"; } catch { return "#"; } };
const plain = (value, fallback = "") => value && !hasCjk(value) ? value : fallback;

async function readJson(path, fallback) {
  try { const response = await fetch(path, { cache: "no-store" }); if (!response.ok) throw new Error(`${response.status} ${response.statusText}`); return await response.json(); }
  catch (error) { console.error(`Could not read ${path}`, error); return fallback; }
}

// A stored date is a calendar date in the publisher's own frame. Formatting it through
// `new Date(date)` reads it as UTC midnight and renders the previous day in any negative
// UTC offset, which put the ingestion layer's timezone defect straight back into the
// browser. The components are read out of the string instead; see formatCalendarDate.
function formatDate(date) {
  if (!date) return "Date unavailable";
  return formatCalendarDate(date) || escapeHtml(date);
}

function timeAgo(date) {
  if (!date) return "not updated";
  const hours = Math.max(0, Math.floor((Date.now() - new Date(date).getTime()) / 3_600_000));
  if (hours < 1) return "within 1 hour"; if (hours < 24) return `${hours} hours ago`; return `${Math.floor(hours / 24)} days ago`;
}

function normalizeTopics(topics = []) { return topics.map((topic) => topicMap[topic] || plain(topic, "ferroptosis")); }

// What kind of document a record is, answered by whoever read the most. A curated audit
// outranks a published reading record, which outranks the ingestion classifier, which
// outranks the discovery route. The route on its own can only say that something matched
// a search, so its answer is "PubMed record", never "peer reviewed original research".
function documentClassOf(item) {
  const overlay = state.recordOverlays.get(item.canonicalId);
  if (overlay?.documentType) return { documentType: overlay.documentType, documentTypeBasis: overlay.documentTypeBasis || "curated-audit", documentSubtype: overlay.documentSubtype || "" };
  if (state.papersByCanonicalId.has(item.canonicalId)) return { documentType: "original-research", documentTypeBasis: "paper-layer-audit", documentSubtype: "" };
  if (item.documentType) return { documentType: item.documentType, documentTypeBasis: item.documentTypeBasis || "ingestion", documentSubtype: item.documentSubtype || "" };
  if (item.sourceType === "trial") return { documentType: "trial-record", documentTypeBasis: "discovery-route", documentSubtype: "" };
  if (item.sourceType === "preprint") return { documentType: "preprint", documentTypeBasis: "discovery-route", documentSubtype: "" };
  return { documentType: "unknown", documentTypeBasis: "discovery-route", documentSubtype: "" };
}

function normalizeSignal(item, briefMap, labMap) {
  const brief = briefMap.get(item.id) || {};
  const labs = (item.trackedLabIds || []).map((id) => labMap.get(id)?.pi).filter(Boolean);
  const fallback = item.reviewStatus === "automated"
    ? (labs.length ? `Primary-source alert matched by the laboratory watch: ${labs.join(", ")}.` : "Automatically captured from a source index; open the primary record before interpretation.")
    : "Open the primary source and the evidence card before reusing this claim.";
  const overlay = state.recordOverlays.get(item.canonicalId);
  // A curated brief outranks an AI reading draft, which outranks the discovery route's
  // one-line note. A draft explains; it never touches the grade or the document class.
  const draft = brief.takeaway ? null : state.aiDrafts?.get(item.canonicalId) || null;
  return {
    ...item,
    aiDraft: draft,
    ...documentClassOf(item),
    ...evidenceGradeFor({ reviewStatus: item.reviewStatus, declaredGrade: item.evidence || item.evidenceGrade, overlayGrade: overlay?.evidenceGrade }),
    title: plain(item.title, "Untitled source record"),
    topics: brief.topics || normalizeTopics(item.topics),
    takeaway: brief.takeaway || plain(draft?.takeaway, "") || plain(item.takeaway, fallback),
    caveat: brief.caveat || plain(draft?.caveat, "") || plain(item.caveat, ""),
    trackedLabs: labs,
  };
}

// An unassessed record shows an empty meter rather than one filled bar, so "nobody has
// graded this" cannot be misread as "graded, and weak".
function meter(level, sourceType) {
  const value = evidenceOrder[level] || 0;
  return `<div class="meter ${sourceType === "preprint" ? "orange" : ""}${value ? "" : " unassessed"}">${[1,2,3,4].map((number) => `<i class="${number <= value ? "on" : ""}"></i>`).join("")}</div>`;
}

function renderFrontiers() {
  const items = state.signals.filter((item) => item.featured).sort((a,b) => (b.relevance || 0) - (a.relevance || 0)).slice(0,3);
  $("#frontierGrid").innerHTML = items.map((item, index) => `<a class="frontier-card" data-index="0${index + 1}" href="${safeUrl(item.url)}" target="_blank" rel="noreferrer"><div class="frontier-top"><span class="tag">${escapeHtml(item.frontier || item.topics?.[0] || "FRONTIER")}</span><span class="date">${formatDate(item.date)}</span></div><h3>${escapeHtml(item.title)}</h3><p>${escapeHtml(item.takeaway)}</p></a>`).join("");
}

function renderTopicOptions() {
  const topics = [...new Set(state.signals.flatMap((item) => item.topics || []))].sort((a,b) => a.localeCompare(b, "en"));
  $("#topicFilter").innerHTML = '<option value="all">All topics</option>' + topics.map((topic) => `<option value="${escapeHtml(topic)}">${escapeHtml(topic)}</option>`).join("");
}

// A commentary and an original research paper are not interchangeable, so the reader can
// separate them instead of having to recognise a Spotlight by its title.
function renderDocumentOptions() {
  const counts = new Map();
  for (const item of state.signals) counts.set(item.documentType, (counts.get(item.documentType) || 0) + 1);
  const types = [...counts.keys()].sort((a,b) => (DOCUMENT_TYPE_LABELS[a] || a).localeCompare(DOCUMENT_TYPE_LABELS[b] || b, "en"));
  $("#documentFilter").innerHTML = `<option value="all">All document types (${state.signals.length})</option>` + types.map((type) => `<option value="${escapeHtml(type)}">${escapeHtml(DOCUMENT_TYPE_LABELS[type] || type)} (${counts.get(type)})</option>`).join("");
}

function filteredSignals() {
  const items = state.signals.filter((item) => (state.source === "all" || item.sourceType === state.source)
    && (state.topic === "all" || item.topics?.includes(state.topic))
    && (state.documentClass === "all" || item.documentType === state.documentClass));
  // An unassessed record sorts below every graded one instead of being treated as grade D.
  return items.sort((a,b) => state.signalSort === "date" ? String(b.date || "").localeCompare(String(a.date || "")) : state.signalSort === "evidence" ? (evidenceOrder[b.evidenceGrade] || 0) - (evidenceOrder[a.evidenceGrade] || 0) || (b.relevance || 0) - (a.relevance || 0) : (b.relevance || 0) - (a.relevance || 0) || String(b.date || "").localeCompare(String(a.date || "")));
}

function documentBadge(item) {
  // An unclassified automated hit says what it is: a record that matched a PubMed query.
  // An unclassified curated card says the type was never written down, which is a
  // different gap and should not be disguised as the same one.
  const label = item.documentType === "unknown"
    ? (item.reviewStatus === "curated" ? "Document type not recorded" : DOCUMENT_TYPE_LABELS.unknown)
    : (DOCUMENT_TYPE_LABELS[item.documentType] || "Document type not recorded");
  const detail = item.documentSubtype ? ` · ${item.documentSubtype}` : "";
  return `<span class="doc-badge ${escapeHtml(item.documentType || "unknown")}" title="Document class established by: ${escapeHtml(item.documentTypeBasis || "discovery-route")}">${escapeHtml(label + detail)}</span>`;
}

// Partial degradation and a wholly retained record are different facts. A card whose every
// automated route failed is being published from retained bytes; a card that lost one route
// of several is still backed by a source that succeeded, and saying "retained" about it
// would overstate the damage in one direction and hide it in the other.
function freshnessBadge(item) {
  const stale = item.staleSourceNames || [];
  if (item.freshnessState === "stale" || (!item.freshnessState && item.stale)) {
    const detail = stale.length ? `: ${stale.join(", ")}` : "";
    return `<span class="review-badge stale" title="Published from the records this source last returned${escapeHtml(detail)}.">retained · every source route last failed</span>`;
  }
  if (item.freshnessState === "partially-stale") {
    return `<span class="review-badge partial-stale" title="Still backed by a discovery route that succeeded in this run.">one route retained · ${escapeHtml(stale.join(", ") || "a secondary source")} last failed</span>`;
  }
  return "";
}

function evidenceBlock(item) {
  const graded = Boolean(item.evidenceGrade);
  const heading = graded ? `Evidence level ${escapeHtml(item.evidenceGrade)}` : "Evidence not assessed";
  const basis = graded ? "" : '<small class="evidence-basis">No curated audit has graded this record.</small>';
  return `<div class="evidence"><span>${heading}</span>${meter(item.evidenceGrade, item.sourceType)}${basis}<b class="relevance">Research fit ${Number(item.relevance || 0)}/100</b></div>`;
}

function aiDraftBadge(draft) {
  if (!draft) return "";
  if (draft.status === "reviewed") return `<span class="review-badge ai-reviewed" title="AI reading of the ${escapeHtml(draft.basis)}, reviewed by ${escapeHtml(draft.reviewedBy)} on ${escapeHtml(draft.reviewedAt)}">AI-read ${escapeHtml(draft.basis)} · reviewed</span>`;
  return `<span class="review-badge ai-draft" title="Summary and boundary drafted by an AI from the ${escapeHtml(draft.basis)} on ${escapeHtml(draft.draftedAt)}. Not yet reviewed; open the primary source before reuse.">AI-read ${escapeHtml(draft.basis)} · unreviewed</span>`;
}

// A commentary folded into the study it discusses stays reachable from that study's card.
function discussedIn(item) {
  if (!item.foldedRecords?.length) return "";
  return `<p class="signal-discussed">Discussed in ${item.foldedRecords.map((record) => `<a href="${safeUrl(record.url)}" target="_blank" rel="noreferrer">${escapeHtml(record.title)}</a> <span>(${escapeHtml(DOCUMENT_TYPE_LABELS[record.documentType] || record.documentType)})</span>`).join(" · ")}</p>`;
}

export function renderSignals() {
  const all = filteredSignals(), visible = all.slice(0, state.visibleSignals);
  // Only records that were not on screen a moment ago animate in. A filter change rebuilds every
  // card, and without this the whole list would replay its entrance every time a dropdown moved —
  // motion that carries no information is just noise.
  const enterFrom = visible.length > renderedSignalCount ? renderedSignalCount : visible.length;
  $("#signalList").innerHTML = visible.length ? visible.map((item, index) => `<article class="signal-item${index >= enterFrom ? " is-entering" : ""}"${index >= enterFrom ? ` style="--enter-index:${index - enterFrom}"` : ""}><div class="signal-source"><span class="source-badge ${escapeHtml(item.sourceType)}">${escapeHtml(sourceLabels[item.sourceType] || item.sourceType)}</span>${documentBadge(item)}<span class="review-badge ${escapeHtml(item.reviewStatus)}">${item.reviewStatus === "curated" ? "curated" : "automated alert"}</span>${item.alsoDiscoveredAutomatically ? '<span class="review-badge merged">also matched by the laboratory watch</span>' : ""}${aiDraftBadge(item.aiDraft)}${freshnessBadge(item)}<time datetime="${escapeHtml(item.date || "")}">${formatDate(item.date)}</time></div><div class="signal-main"><h3>${escapeHtml(item.title)}</h3><p class="signal-finding">${escapeHtml(item.takeaway)}</p>${item.caveat ? `<p class="signal-boundary"><span>Stops at</span>${escapeHtml(item.caveat)}</p>` : ""}${discussedIn(item)}<div class="signal-tags">${(item.trackedLabs || []).slice(0,2).map((lab) => `<span class="chip lab-hit">LAB · ${escapeHtml(lab)}</span>`).join("")}${(item.topics || []).slice(0,4).map((topic) => `<span class="chip">${escapeHtml(topic)}</span>`).join("")}</div></div>${evidenceBlock(item)}<a class="signal-arrow" href="${safeUrl(item.url)}" target="_blank" rel="noreferrer" aria-label="Open primary source">↗</a></article>`).join("") : '<div class="empty">No signals match the current filters.</div>';
  renderedSignalCount = visible.length;
  $("#loadMoreSignals").hidden = visible.length >= all.length;
  $("#collapseSignals").hidden = visible.length <= PAGE_STEP;
}

function labMethods(labId) { return state.methods.filter((method) => method.distinctiveLabs?.includes(labId)); }

// No laboratory-site crawler exists, so a laboratory without an author watch is not
// "site watched" — it is read by a person. The badge says which of the two it is.
function coverageBadge(labId) {
  const row = state.coverageByLab.get(labId);
  if (row && row.authorWatch !== "none") {
    const pending = row.watchState === "pending-first-run";
    if (pending) return '<span class="watch-state pending">● author watch · first run pending</span>';
    // The match count is the watch's own one-year PubMed window, written by the run.
    const count = Number.isInteger(row.matchesPastYear) ? row.matchesPastYear : null;
    const detail = count === null ? "" : count ? ` · ${count} ${count === 1 ? "match" : "matches"} in 12 months` : " · no matches in 12 months";
    const title = row.lastRunAt ? ` title="Last run ${escapeHtml(row.lastRunAt)}"` : "";
    return `<span class="watch-state on"${title}>● author watch${escapeHtml(detail)}</span>`;
  }
  return '<span class="watch-state manual">● manual official link · not yet automated</span>';
}

function coverageSummary() {
  const rows = state.coverage?.labs || [];
  if (!rows.length) return "";
  const active = rows.filter((row) => row.authorWatch !== "none" && row.watchState === "active").length;
  const pendingRun = rows.filter((row) => row.authorWatch !== "none" && row.watchState === "pending-first-run").length;
  const manual = rows.filter((row) => row.authorWatch === "none").length;
  const siteMonitored = rows.filter((row) => row.siteMonitor && row.siteMonitor !== "none").length;
  return `Monitoring coverage: ${active}/${rows.length} laboratories have a running author watch; ${pendingRun} further author watches were added and have not run yet; ${manual} are manual-only; ${siteMonitored}/${rows.length} have an automated site monitor, because no laboratory-site crawler exists.`;
}
function renderLabCategories() {
  const categories = ["All", ...Object.values(categoryLabels)];
  $("#labCategories").innerHTML = categories.map((category) => `<button type="button" data-category="${escapeHtml(category)}" aria-pressed="${category === state.labCategory}" class="${category === state.labCategory ? "active" : ""}">${escapeHtml(category)}</button>`).join("");
  $$("#labCategories button").forEach((button) => button.addEventListener("click", () => { state.labCategory = button.dataset.category; renderLabCategories(); renderLabs(); }));
}

function renderLabs() {
  const term = state.labSearch.trim().toLowerCase();
  const labs = state.labs.filter((lab) => state.labCategory === "All" || categoryLabels[lab.category] === state.labCategory).filter((lab) => !term || [lab.pi, lab.institution, lab.region, lab.focus, lab.question, ...(lab.tags || []), ...(lab.aliases || []), ...labMethods(lab.id).map((method) => method.name)].join(" ").toLowerCase().includes(term)).sort((a,b) => (b.relevance || 0) - (a.relevance || 0));
  $("#labGrid").innerHTML = labs.length ? labs.map((lab, index) => { const profile = state.researchProfiles.get(lab.id); const audited = profile?.audit?.status !== "pending"; return `<article class="lab-card"><span class="lab-number">${String(index + 1).padStart(2,"0")} / ${String(labs.length).padStart(2,"0")}</span><span class="lab-class">${escapeHtml(categoryLabels[lab.category])}</span><span class="research-stage ${audited ? "audited" : "screened"}">${audited ? "evidence-audited archive" : "screened profile"}</span><h3>${escapeHtml(lab.pi)}</h3><div class="institution">${escapeHtml(lab.institution)}</div><p class="lab-question">${escapeHtml(lab.question || lab.focus)}</p><div class="lab-tags">${(lab.tags || []).slice(0,5).map((tag) => `<span>${escapeHtml(tag)}</span>`).join("")}</div><div class="lab-bottom"><span class="region">${escapeHtml(lab.region)}</span>${coverageBadge(lab.id)}<button class="research-open" data-lab-id="${escapeHtml(lab.id)}" type="button">profile</button><a class="visit" href="${safeUrl(lab.website)}" target="_blank" rel="noreferrer">lab ↗</a></div></article>`; }).join("") : '<div class="empty">No laboratory matches this search.</div>';
}

export function renderResearchProfile(labId) {
  const lab = state.labs.find((item) => item.id === labId), profile = state.researchProfiles.get(labId); if (!lab) return;
  const methods = labMethods(labId); const studies = (profile?.majorStudies || []).map((study) => {
    const english = paperFor(study.url);
    const link = paperLabs(english?.id || "").find((entry) => entry.labId === labId);
    const status = english
      ? `${articleStageLabels[english.articleStage] || english.articleStage} · ${postPublicationLabels[english.postPublicationStatus] || english.postPublicationStatus}`
      : "publication state not yet verified in English";
    // The laboratory layer opens with the question the laboratory is pursuing, and the paper layer
    // should read the same way: what was open, what this work added, what it rests on, where it
    // stops. Every one of those sentences already exists in English on the paper record — the
    // profile was showing only the reading status and a link, so the most teachable content in the
    // project was one click away and invisible. The Chinese `study.question` / `study.finding`
    // fields are deliberately NOT used: they are unpublished pending a checked translation, and
    // rendering them here would both break the English surface and publish uncorroborated text.
    const brief = english?.sixtySecond;
    const teaching = brief
      ? `<section class="study-question"><span>What was open</span><strong>${escapeHtml(brief.story)}</strong></section>
         <dl class="study-chain">
           <dt>What this adds</dt><dd>${escapeHtml(brief.advance)}</dd>
           <dt>Rests on</dt><dd>${escapeHtml(brief.evidenceAnchor)}</dd>
           <dt class="limit">Stops at</dt><dd class="limit">${escapeHtml(brief.scope)}</dd>
           ${brief.openQuestion ? `<dt class="open">Still open</dt><dd class="open">${escapeHtml(brief.openQuestion)}</dd>` : ""}
         </dl>`
      : "";
    const released = english
      ? `<p class="study-released"><b>English reading record</b>${escapeHtml(depthBadge(english))}. Metadata re-checked against the DOI record on ${escapeHtml(english.verification?.checkedAt || "an unrecorded date")}${link ? `. This laboratory is recorded as ${escapeHtml(roleLabels[link.role] || link.role)}.` : "."}</p><div class="study-actions"><button type="button" class="paper-open" data-paper-id="${escapeHtml(english.id)}">Open reading record ↗</button><a href="${safeUrl(study.url)}" target="_blank" rel="noreferrer">Open original paper ↗</a></div>`
      : `<p class="study-limit"><b>English release status</b>The source and audit metadata are retained. The interpretive text remains unpublished until English translation is checked against the paper.</p><a href="${safeUrl(study.url)}" target="_blank" rel="noreferrer">Open original paper ↗</a>`;
    return `<article class="research-study"><div class="reading-layer-label"><span>Scale 1 · 60-second paper card</span><small>${english ? "Scale 2 · figure chain published in English" : "Legacy archive audit recorded, not yet published in English"} · ${escapeHtml(status)}</small></div><div class="study-meta">${escapeHtml(study.journal)} · ${escapeHtml(study.year)}</div><h5>${escapeHtml(study.title)}</h5>${teaching}${released}</article>`;
  }).join("");
  $("#labResearchContent").innerHTML = `<p class="eyebrow">GLOBAL LAB PROFILE · ENGLISH VERIFIED LAYER</p><h3>${escapeHtml(lab.pi)}</h3><p class="research-institution">${escapeHtml(lab.institution)} · ${escapeHtml(lab.region)}</p><p class="reading-layer-kicker">Scale 3 · longitudinal laboratory synthesis</p><section class="research-question"><span>Persistent question</span><strong>${escapeHtml(lab.question)}</strong><p>${escapeHtml(lab.focus)}</p></section><section class="research-block"><h4>Distinctive method capability</h4><div class="research-chips">${methods.length ? methods.map((method) => `<span>${escapeHtml(method.name)}</span>`).join("") : '<span>Capability mapping in progress</span>'}</div></section><section class="research-block"><h4>Representative source records · paper-level evidence</h4>${studies || '<p class="research-pending">No representative paper has passed the source-attribution gate yet.</p>'}</section><section class="research-block audit-block"><h4>Language and evidence control</h4><p class="audit-good">✓ English PI, institution, focus and question are published.</p><p class="audit-open">? Chinese/Japanese names are search aliases, not parallel narrative copies.</p><p class="audit-fix">↺ Legacy Chinese figure notes remain offline until source-checked English migration.</p></section><div class="research-actions"><a href="${safeUrl(lab.website)}" target="_blank" rel="noreferrer">Lab website ↗</a></div>`;
  $("#labResearchDialog").showModal();
}

// Where a paper sits in the publishing pipeline and what happened to it afterwards are
// two different facts. A version of record that was once read as a corrected proof has
// no published correction; conflating the two invents a correction history.
const articleStageLabels = { "version-of-record": "version of record", "accepted-manuscript": "accepted manuscript", "corrected-proof": "corrected proof", preprint: "preprint" };
const postPublicationLabels = { none: "no post-publication notice", corrected: "carries a registered correction", "expression-of-concern": "expression of concern", "editor-note": "editor's note on the record", retracted: "retracted", contested: "formally contested" };
const readingDepthLabels = { metadata: "metadata record", abstract: "abstract-level reading", "figure-chain": "figure chain", longitudinal: "longitudinal synthesis" };
const verificationDepthLabels = { "not-read": "Not read", "curated-unverified": "Curated, unverified", "archive-derived": "Archive-derived", "metadata-only": "Metadata-only", "metadata-checked": "Metadata-checked", "abstract-checked": "Abstract-checked", "figures-legends-checked": "Figures and legends checked", "methods-checked": "Methods-checked", "supplement-checked": "Supplement-checked", "full-text-rechecked": "Full-text-rechecked", "raw-data-rechecked": "Raw-data-rechecked" };
const noticeTypeLabels = { "author-correction": "Author Correction", "publisher-correction": "Publisher Correction", "matters-arising": "Matters Arising", reply: "Reply", "editor-note": "Editor's Note", "expression-of-concern": "Expression of Concern", retraction: "Retraction", "article-stage-reclassification": "Article-stage reclassification" };
const conclusionImpactLabels = {
  "none-stated": "the notice states no conclusion change",
  "explicitly-none": "the notice states that conclusions are unaffected",
  "potentially-material": "the change could bear on the conclusions",
  material: "the conclusions are affected",
  unknown: "conclusion impact not established",
};
const roleLabels = { lead: "lead laboratory", "co-lead": "co-lead laboratory", "method collaborator": "method collaborator", "conceptual collaborator": "conceptual collaborator", "pre-independence": "first-author work before independent appointment", "contributing-author": "contributing author, role unverified" };

// The badge that appears on the card and at the top of the dialog, so the distance
// between "we re-read the figures" and "we rewrote an existing audit" is visible before
// the reader scrolls, not only in a footnote at the bottom of a long modal.
function depthBadge(paper) {
  const reading = readingDepthLabels[paper.readingDepth] || paper.readingDepth || "reading depth unrecorded";
  const verification = verificationDepthLabels[paper.verificationDepth] || paper.verificationDepth || "verification depth unrecorded";
  const sources = paper.verification?.sources || [];
  const parts = [`${verification} ${reading}`];
  if (sources.some((source) => source.kind === "pubmed" && source.status === "source-checked")) parts.push("abstract cross-checked");
  const fullText = sources.find((source) => source.kind === "publisher-full-text");
  if (!fullText || fullText.status !== "source-checked") parts.push("full figures pending");
  return parts.join(" · ");
}

function paperFor(url = "") { return state.papersByDoi.get(url.toLowerCase().replace(/^https?:\/\/(?:dx\.)?doi\.org\//, "").replace(/\/$/, "")); }
function paperLabs(paperId) { return (state.linksByPaper.get(paperId) || []).map((link) => ({ ...link, lab: state.labs.find((lab) => lab.id === link.labId) })).filter((entry) => entry.lab); }

function renderPaperThemes() {
  const themes = ["All", ...new Set(state.papers.map((paper) => paper.theme))];
  $("#paperThemes").innerHTML = themes.map((theme) => `<button type="button" data-paper-theme="${escapeHtml(theme)}" aria-pressed="${theme === state.paperTheme}" class="${theme === state.paperTheme ? "active" : ""}">${escapeHtml(theme)}</button>`).join("");
  $$("#paperThemes button").forEach((button) => button.addEventListener("click", () => { state.paperTheme = button.dataset.paperTheme; renderPaperThemes(); renderPapers(); }));
}

function renderPapers() {
  const term = state.paperSearch.trim().toLowerCase();
  const papers = state.papers
    .filter((paper) => state.paperTheme === "All" || paper.theme === state.paperTheme)
    .filter((paper) => !term || [paper.title, paper.journal, paper.theme, paper.sixtySecond?.story, paper.sixtySecond?.advance, ...paperLabs(paper.id).map((entry) => entry.lab.pi)].join(" ").toLowerCase().includes(term))
    .sort((a, b) => b.year - a.year || a.title.localeCompare(b.title, "en"));
  $("#paperGrid").innerHTML = papers.length ? papers.map((paper) => {
    const leads = paperLabs(paper.id).filter((entry) => ["lead", "co-lead", "pre-independence"].includes(entry.role));
    return `<article class="paper-card"><div class="paper-top"><span>${escapeHtml(paper.journal)} · ${escapeHtml(String(paper.year))}</span><b class="paper-status ${paper.postPublicationStatus && paper.postPublicationStatus !== "none" ? "flagged" : ""}">${escapeHtml(articleStageLabels[paper.articleStage] || paper.articleStage)}${paper.postPublicationStatus && paper.postPublicationStatus !== "none" ? ` · ${escapeHtml(postPublicationLabels[paper.postPublicationStatus] || paper.postPublicationStatus)}` : ""}</b></div><h3>${escapeHtml(paper.title)}</h3><p class="paper-depth">${escapeHtml(depthBadge(paper))}</p><p>${escapeHtml(paper.sixtySecond.advance)}</p><div class="paper-tags">${paper.contested ? '<span class="chip contested">formally contested</span>' : ""}${leads.slice(0, 2).map((entry) => `<span class="chip lab-hit">LAB · ${escapeHtml(entry.lab.pi)}</span>`).join("")}</div><div class="paper-bottom"><button type="button" class="paper-open" data-paper-id="${escapeHtml(paper.id)}">Open reading record ↗</button><a href="${safeUrl(paper.url)}" target="_blank" rel="noreferrer">Primary source ↗</a></div></article>`;
  }).join("") : '<div class="empty">No paper matches this filter.</div>';
}

export function renderPaperDetail(paperId) {
  const paper = state.papers.find((item) => item.id === paperId); if (!paper) return;
  const sixty = paper.sixtySecond, verification = paper.verification || {};
  const events = (paper.versionEvents || []).map((event) => {
    const read = (event.reviews || []).some((review) => review.reviewState === "source-checked");
    const readOn = (event.reviews || [])[0]?.checkedAt;
    return `<li><b>${escapeHtml(noticeTypeLabels[event.noticeType] || event.type)}</b> · ${escapeHtml(event.date)}${event.doi ? ` · <a href="${safeUrl(`https://doi.org/${event.doi}`)}" target="_blank" rel="noreferrer">${escapeHtml(event.doi)}</a>` : ""}${event.sourceUrl ? ` · <a href="${safeUrl(event.sourceUrl)}" target="_blank" rel="noreferrer">open the notice ↗</a>` : ""}<span class="event-domains">Affects: ${escapeHtml((event.affectedDomains || []).join(", ") || "domain not recorded")}</span><span class="event-impact">${escapeHtml(conclusionImpactLabels[event.conclusionImpact] || conclusionImpactLabels.unknown)}</span><span>${escapeHtml(event.note)}</span><small>${read ? `Notice text read in full on ${escapeHtml(readOn || "an unrecorded date")}` : `Classified from metadata on ${escapeHtml(event.classifiedAt || "an unrecorded date")}; notice text not opened`}</small></li>`;
  }).join("");
  const checkedSources = (verification.sources || []).filter((source) => source.status === "source-checked");
  const uncheckedSources = (verification.sources || []).filter((source) => source.status !== "source-checked");
  const sourceRows = (verification.sources || []).map((source) => `<li class="source-row ${escapeHtml(source.status || "unknown")}"><b>${escapeHtml(source.kind)}</b><span>${source.status === "source-checked" ? `${escapeHtml(verificationDepthLabels[source.verificationDepth] || source.verificationDepth || "checked")}${source.checkedAt ? ` on ${escapeHtml(source.checkedAt)}` : ""}` : "not checked in this pass"}</span><span>${escapeHtml((source.scope || []).map((scope) => typeof scope === "string" ? scope : scope.label).join(", ") || "no field was read from this source")}</span>${source.url ? `<a href="${safeUrl(source.url)}" target="_blank" rel="noreferrer">open ↗</a>` : ""}</li>`).join("");
  // The one-line summary is generated from the structured source list, so it cannot
  // drift away from what the record actually says was checked.
  const verificationSummary = `Checked on ${verification.checkedAt || "an unrecorded date"} against ${checkedSources.map((source) => source.kind).join(", ") || "no source"}. Not opened in this pass: ${uncheckedSources.map((source) => source.kind).join(", ") || "nothing"}.`;
  const derivation = verification.derivation
    ? `<p class="audit-open">? This reading record was produced by ${escapeHtml(verification.derivation.type)} from ${escapeHtml(verification.derivation.sourceRecord || "an unrecorded record")}${verification.derivation.sourceCommit ? ` at repository commit ${escapeHtml(verification.derivation.sourceCommit)}` : ""}. It is not a fresh reading of the full text.</p>`
    : "";
  const figures = (paper.figureAudit || []).map((figure) => `<article class="figure-unit"><div class="figure-head"><b>${escapeHtml(figure.figure)}</b><small>${escapeHtml(figure.sourceScope)}</small></div><p class="figure-question">${escapeHtml(figure.question)}</p><dl><dt>Intervention</dt><dd>${escapeHtml(figure.intervention)}</dd><dt>Readout</dt><dd>${escapeHtml(figure.readout)}</dd><dt>Answer</dt><dd>${escapeHtml(figure.answer)}</dd></dl><p class="figure-boundary"><b>Stops at</b>${escapeHtml(figure.boundary)}</p></article>`).join("");
  const attribution = paperLabs(paper.id).map((entry) => `<li><b>${escapeHtml(entry.lab.pi)}</b> · ${escapeHtml(roleLabels[entry.role] || entry.role)}<span>${escapeHtml(entry.roleBasis)}</span><span>${escapeHtml(entry.continuity)}</span></li>`).join("");
  $("#paperContent").innerHTML = `<p class="eyebrow">${escapeHtml(paper.journal)} · ${escapeHtml(String(paper.year))} · ${escapeHtml(articleStageLabels[paper.articleStage] || paper.articleStage)} · ${escapeHtml(postPublicationLabels[paper.postPublicationStatus] || paper.postPublicationStatus)}${paper.contested ? " · FORMALLY CONTESTED" : ""}</p><h3>${escapeHtml(paper.title)}</h3><p class="depth-banner">${escapeHtml(depthBadge(paper))}</p><p class="paper-citation">${escapeHtml(paper.citation || "")} · ${escapeHtml(paper.doi)}</p>
<section class="research-block"><p class="reading-layer-kicker">Scale 1 · 60-second question card</p><div class="sixty-grid"><div><span>What was open</span><p>${escapeHtml(sixty.story)}</p></div><div><span>What this adds</span><p>${escapeHtml(sixty.advance)}</p></div><div><span>Rests on</span><p>${escapeHtml(sixty.evidenceAnchor)}</p></div><div><span>Stops at</span><p>${escapeHtml(sixty.scope)}</p></div><div><span>Still open</span><p>${escapeHtml(sixty.openQuestion)}</p></div></div></section>
<section class="research-block"><h4>Condition vector</h4><p class="condition-vector">${escapeHtml(paper.conditionVector)}</p></section>
${events ? `<section class="research-block"><h4>Version and correction history</h4><ul class="version-events">${events}</ul></section>` : ""}
<section class="research-block"><p class="reading-layer-kicker">Scale 2 · Figure-level causal audit</p><div class="figure-chain">${figures}</div></section>
<section class="research-block"><h4>Laboratory attribution</h4><ul class="attribution-list">${attribution || `<li>${escapeHtml(paper.noTrackedLaboratory?.reason || "No attribution record.")}</li>`}</ul></section>
<section class="research-block audit-block"><h4>What was verified, and when</h4><p class="audit-good">✓ ${escapeHtml(verificationSummary)}</p><ul class="verification-sources">${sourceRows || "<li>No structured source record.</li>"}</ul>${derivation}${(verification.unresolved || []).map((item) => `<p class="audit-fix">↺ ${escapeHtml(item)}</p>`).join("")}</section>
<div class="research-actions"><a href="${safeUrl(paper.url)}" target="_blank" rel="noreferrer">Open the primary source ↗</a></div>`;
  $("#paperDialog").showModal();
}

function renderMethodGroups() {
  const groups = ["All", ...new Set(state.methods.map((method) => method.group))];
  $("#methodGroups").innerHTML = groups.map((group) => `<button type="button" data-group="${escapeHtml(group)}" aria-pressed="${group === state.methodGroup}" class="${group === state.methodGroup ? "active" : ""}">${escapeHtml(group)}</button>`).join("");
  $$("#methodGroups button").forEach((button) => button.addEventListener("click", () => { state.methodGroup = button.dataset.group; renderMethodGroups(); renderMethods(); }));
}

function renderMethods() {
  const term = state.methodSearch.trim().toLowerCase();
  const methods = state.methods.filter((method) => state.methodGroup === "All" || method.group === state.methodGroup).filter((method) => !term || [method.name, method.group, method.evidenceRole, method.plainEnglish, method.measures, method.cannotProve, ...method.distinctiveLabs.map((id) => state.labs.find((lab) => lab.id === id)?.pi || "")].join(" ").toLowerCase().includes(term));
  $("#methodGrid").innerHTML = methods.length ? methods.map((method) => `<article class="method-card"><div class="method-top"><span>${escapeHtml(method.group)}</span><b>${escapeHtml(method.evidenceRole)}</b></div><h3>${escapeHtml(method.name)}</h3><p>${escapeHtml(method.plainEnglish)}</p><div class="method-boundary"><span>Cannot prove alone</span>${escapeHtml(method.cannotProve)}</div><div class="method-labs">${method.distinctiveLabs.slice(0,4).map((id) => state.labs.find((lab) => lab.id === id)?.pi).filter(Boolean).map((name) => `<span>${escapeHtml(name)}</span>`).join("")}</div>${method.decisionProfile ? `<p class="method-schema-state">${Number(method.decisionProfile.sourceCheckedFields)} of ${Number(method.decisionProfile.sourceCheckedFields) + Number(method.decisionProfile.pendingFields)} decision fields source-checked</p>` : ""}<button type="button" class="method-open" data-method-id="${escapeHtml(method.id)}">Open evidence card ↗</button></article>`).join("") : '<div class="empty">No method matches this search.</div>';
}

const DECISION_AXIS_LABELS = {
  specimen: "Specimen or model", question: "Question it answers", perturbation: "What is changed",
  readout: "What is measured", quantificationUnit: "Quantification unit", instrument: "Instrument or platform",
  positiveControl: "Essential positive control", negativeControl: "Essential negative control", processControl: "Process control",
  orthogonalConfirmation: "Orthogonal confirmation", timing: "Timing constraint",
  compartmentResolution: "Compartment resolution", confounders: "Confounders",
};
const SOURCE_ROUTE_LABELS = {
  "vendor-protocol": "Vendor protocol", "field-recommendation": "Field recommendation",
  "original-research-demonstration": "Original research demonstration",
  "local-laboratory-capability": "Local laboratory capability", "unclassified-source": "Source not yet classified",
};
// How the cited passage supports the sentence, shown so a reader can tell an explicit source
// statement from an analytical leap rather than having both hide behind one citation.
const SUPPORT_MODE_LABELS = {
  explicit: "Explicit in source", derived: "Derived from source",
  "analytical-inference": "Analytical inference", "curated-guidance": "Curated guidance",
};

// The decision schema is only useful if the gaps are as visible as the answers. A field
// nobody has established renders as an unresolved question naming what has to be read,
// never as an empty row a reader can mistake for "not applicable".
function decisionProfileHtml(method) {
  const profile = method.decisionProfile;
  if (!profile) return "";
  // A checked field resolves each piece of evidence through the canonical registry: the source
  // record, the review event and the reviewed scope it cites. It shows the exact clause the
  // evidence supports, its support mode, the document surface that was opened and how much of
  // it (never an ordinal depth), the reader and date of the selected event, the source document
  // class and version, the scope boundary and a link to the source that was actually opened.
  const registry = state.registry || createResolver(state.sourceReviews || {});
  const routesById = new Map((method.sourceRoutes || []).map((route) => [route.id, route]));
  const evidenceHtml = (field) => (field.evidence || []).map((entry) => {
    const route = routesById.get(entry.sourceRecordId);
    const source = route ? registry.source(route.sourceId) : null;
    const event = route?.reviewEventId ? registry.event(route.reviewEventId) : null;
    const scope = source ? registry.scope(source.id, entry.scopeId) : null;
    const independent = event ? isIndependentEvent(event) : false;
    const stateLabel = independent ? "Independently rechecked" : "Source checked";
    const surfaceLabel = scope ? `${SURFACE_TYPE_LABELS[scope.surfaceType] || scope.surfaceType}, ${ACCESS_EXTENT_LABELS[scope.accessExtent] || scope.accessExtent}` : "";
    const readerLine = event ? `${registry.reviewerName(event.reviewerId)}${event.checkedAt ? ` · ${event.checkedAt}` : ""}` : "";
    const versionLine = source ? `${SOURCE_ROUTE_LABELS[route.kind] || route.kind} · ${source.documentClass}${source.version?.label ? ` · ${source.version.label}` : ""}` : "";
    const agreementLine = independent && event ? `Second reader agreement: ${escapeHtml(event.agreement || "")}${event.discrepancyNote ? ` — ${escapeHtml(event.discrepancyNote)}` : ""}` : "";
    return `<li class="field-evidence ${escapeHtml(entry.supportMode || "")}">`
      + `<span class="ev-mode">${escapeHtml(SUPPORT_MODE_LABELS[entry.supportMode] || entry.supportMode || "")}</span>`
      + `<span class="ev-fragment">${escapeHtml(entry.claimFragment || "")}</span>`
      + `<span class="ev-scope">${escapeHtml(scope?.label || entry.scopeId || "")}${surfaceLabel ? ` · ${escapeHtml(surfaceLabel)}` : ""}</span>`
      + `<span class="ev-state">${escapeHtml(stateLabel)} · ${escapeHtml(versionLine)}</span>`
      + `${readerLine ? `<span class="ev-reader">Read by ${escapeHtml(readerLine)}</span>` : ""}`
      + `${agreementLine ? `<span class="ev-agreement">${agreementLine}</span>` : ""}`
      + `<p class="ev-note">${escapeHtml(entry.supportNote || "")}</p>`
      + `${scope?.boundary ? `<p class="ev-boundary">Not established here: ${escapeHtml(scope.boundary)}</p>` : ""}`
      + `${source?.url ? `<a href="${safeUrl(source.url)}" target="_blank" rel="noreferrer">Opened source ↗</a>` : ""}</li>`;
  }).join("");
  const rows = Object.entries(DECISION_AXIS_LABELS).map(([axis, label]) => {
    const field = profile.fields?.[axis];
    if (!field) return "";
    const checked = field.status === "source-checked";
    const body = checked
      ? `<p>${escapeHtml(field.value)}</p><ul class="field-evidence-list">${evidenceHtml(field)}</ul>`
      : `<p class="field-unresolved">${escapeHtml(field.unresolved)}</p>${field.curatedStatement ? `<small class="field-curated">The module itself states: ${escapeHtml(field.curatedStatement)} This has not been checked against a source.</small>` : ""}`;
    return `<div class="decision-row ${checked ? "checked" : "pending"}"><b>${escapeHtml(label)}</b><span class="field-status">${checked ? "source-checked" : "pending source review"}</span>${body}</div>`;
  }).join("");
  const banner = profile.reviewState === "pending-source-review"
    ? `<p class="provisional-banner"><b>Provisional module</b>${escapeHtml(profile.provisionalBecause)} ${profile.sourceCheckedFields} of ${profile.sourceCheckedFields + profile.pendingFields} decision fields are source-checked.</p>`
    : "";
  return `<section class="research-block"><h4>Decision fields</h4>${banner}<div class="decision-grid">${rows}</div></section>`;
}

function sourceRoutesHtml(method) {
  const routes = method.sourceRoutes || [];
  if (!routes.length) return "";
  const registry = state.registry || createResolver(state.sourceReviews || {});
  return `<section class="research-block"><h4>Declared sources</h4><div class="source-routes">${routes.map((route) => {
    const source = registry.source(route.sourceId);
    const event = route.reviewEventId ? registry.event(route.reviewEventId) : null;
    const independent = event ? isIndependentEvent(event) : false;
    const statusClass = event ? (independent ? "independently-rechecked" : "source-checked") : "not-checked";
    // A vendor page is shown as a vendor page, never as a scientific "full text": the surface
    // label comes from the registry surface vocabulary, not from an ordinal depth.
    const readLabel = event ? `${independent ? "independently rechecked" : "read"} ${escapeHtml(event.checkedAt || "")}` : "not read";
    return `<article class="source-route ${escapeHtml(statusClass)}"><div class="route-top"><span>${escapeHtml(SOURCE_ROUTE_LABELS[route.kind] || route.kind)}</span><b>${readLabel}</b></div><p>${escapeHtml(route.kindBasis)}</p>${source ? `<p class="route-class">${escapeHtml(source.documentClass)}${source.version?.label ? ` · ${escapeHtml(source.version.label)}` : ""}</p>` : ""}<p class="route-boundary"><b>What declaring it does not prove</b>${escapeHtml(route.boundary)}</p>${source?.url ? `<a href="${safeUrl(source.url)}" target="_blank" rel="noreferrer">Open source ↗</a>` : ""}</article>`;
  }).join("")}</div></section>`;
}

// distinctiveLabs is a curated shortlist, not evidence. A capability claim counts here only
// when a source-checked claim links a paper to this module and the attribution layer
// independently places the laboratory on that paper.
function capabilityHtml(method) {
  const attribution = method.capabilityAttribution;
  if (!attribution) return "";
  const name = (id) => state.labs.find((lab) => lab.id === id)?.pi || id;
  const demonstrated = (attribution.demonstrated || []).map((row) => `<article class="capability-row"><div class="capability-top"><b>${escapeHtml(name(row.labId))}</b><span>${escapeHtml(row.role)}${row.listedAsDistinctive ? "" : " · not on the curated shortlist"}</span></div><button type="button" class="paper-open" data-paper-id="${escapeHtml(row.paperId)}">${escapeHtml(state.papers.find((paper) => paper.id === row.paperId)?.title || row.paperId)}</button><small>${escapeHtml(row.figure)} · attribution checked ${escapeHtml(row.checkedAt)}</small><p class="capability-boundary">${escapeHtml(row.boundary)}</p></article>`).join("");
  const claimed = (attribution.claimedWithoutEvidence || []).map((row) => `<span title="${escapeHtml(row.reason)}">${escapeHtml(name(row.labId))}</span>`).join("");
  return `<section class="research-block"><h4>Laboratory capability</h4><p class="capability-note">${escapeHtml(attribution.note)}</p>${demonstrated ? `<div class="capability-list"><span class="capability-heading">Demonstrated through a source-checked claim (${(attribution.demonstrated || []).length})</span>${demonstrated}</div>` : '<p class="research-pending">No paper in this repository links a laboratory to this module through a source-checked claim.</p>'}${claimed ? `<div class="capability-claimed"><span class="capability-heading">Listed by curated judgement, no evidence recorded (${(attribution.claimedWithoutEvidence || []).length})</span><div class="research-chips muted">${claimed}</div></div>` : ""}</section>`;
}

// P1-D: a module built on a dataset that no independent party has read says so. The review
// fingerprint mechanism only protects content once someone has actually reviewed the bytes.
function datasetReviewHtml() {
  const entry = state.manifest?.files?.["methods.json"];
  if (!entry?.reviewPending) return "";
  return `<p class="dataset-review"><b>Underlying dataset awaiting review</b>This module is published from data/methods.json, which is owned but has no independent byte-level review recorded (reviewPending). Nothing on this card is pinned to reviewed bytes.</p>`;
}

export function renderMethodDetail(methodId) {
  const method = state.methods.find((item) => item.id === methodId); if (!method) return;
  // A method is answered as part of a decision, not as an item in a catalogue: what
  // question it belongs to, what has to accompany it, and what the result still cannot
  // support afterwards.
  const standalone = (state.bundles?.neverStandalone || []).find((entry) => entry.methodId === method.id);
  // A side-by-side box, shown on both methods it compares, so the difference between a probe
  // signal and a named oxidised species is visible on the assay page rather than only in prose.
  const comparisons = (state.bundles?.comparisons || []).filter((entry) => (entry.methodIds || []).includes(method.id));
  const comparisonHtml = comparisons.map((entry) => `<section class="research-block"><h4>${escapeHtml(entry.title)}</h4><p class="comparison-question">${escapeHtml(entry.question)}</p><div class="comparison-grid"><div class="comparison-head"><span></span><b>${escapeHtml(state.methods.find((m) => m.id === entry.methodIds[0])?.name || entry.methodIds[0])}</b><b>${escapeHtml(state.methods.find((m) => m.id === entry.methodIds[1])?.name || entry.methodIds[1])}</b></div>${(entry.rows || []).map((row) => `<div class="comparison-row"><span class="comparison-axis">${escapeHtml(row.axis)}</span><p>${escapeHtml(row.bodipy)}</p><p>${escapeHtml(row.lcms)}</p></div>`).join("")}</div><p class="comparison-bottom"><b>Bottom line</b>${escapeHtml(entry.bottomLine)}</p><p class="comparison-boundary">${escapeHtml(entry.boundary)}</p></section>`).join("");
  const inBundles = (state.bundles?.bundles || []).filter((bundle) => (bundle.minimumBundle || []).some((step) => step.methodId === method.id) || (bundle.optionalDepth || []).some((step) => step.methodId === method.id));
  const bundleHtml = inBundles.map((bundle) => {
    const step = (bundle.minimumBundle || []).find((entry) => entry.methodId === method.id);
    const optional = (bundle.optionalDepth || []).find((entry) => entry.methodId === method.id);
    const companions = (bundle.minimumBundle || []).filter((entry) => entry.methodId !== method.id).map((entry) => state.methods.find((item) => item.id === entry.methodId)?.name).filter(Boolean);
    return `<article class="bundle-card"><span class="bundle-model">${escapeHtml(bundle.model)}</span><b>${escapeHtml(bundle.question)}</b><p>${escapeHtml(step ? `Required in this bundle: ${step.why}` : `Optional depth: ${optional?.adds || ""}`)}</p><p class="bundle-companions"><b>Must be read together with</b>${escapeHtml(companions.join(" · ") || "no other measurement recorded")}</p><p class="bundle-boundary"><b>Still cannot support</b>${escapeHtml(bundle.interpretationBoundary)}</p></article>`;
  }).join("");
  $("#methodContent").innerHTML = `<p class="eyebrow">${escapeHtml(method.group)} · ${escapeHtml(method.evidenceRole)}</p><h3>${escapeHtml(method.name)}</h3>${watchButtons(state.explainers.filter((entry) => entry.methodIds?.includes(method.id)))}<section class="research-question"><span>In simple English</span><strong>${escapeHtml(method.plainEnglish)}</strong><p><b>Measures:</b> ${escapeHtml(method.measures)}</p></section>${standalone ? `<p class="never-standalone"><b>Never a standalone answer</b>${escapeHtml(standalone.reason)}</p>` : ""}<section class="research-block"><h4>Cannot prove alone</h4><p class="method-warning">${escapeHtml(method.cannotProve)}</p></section>${bundleHtml ? `<section class="research-block"><h4>Where this measurement sits in a decision</h4><div class="bundle-grid">${bundleHtml}</div></section>` : ""}${comparisonHtml}<section class="research-block two-columns"><div><h4>Better practice</h4><ol>${method.bestPractice.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ol></div><div><h4>Common failure modes</h4><ol>${method.commonPitfalls.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ol></div></section>${decisionProfileHtml(method)}${sourceRoutesHtml(method)}${capabilityHtml(method)}${datasetReviewHtml()}<div class="research-actions"><a href="${safeUrl(method.source)}" target="_blank" rel="noreferrer">Method source ↗</a></div>`;
  $("#methodDialog").showModal();
}

// ---- mechanism graph: deterministic force-directed layout ------------------------------------
// Positions come from a small seeded force simulation (node repulsion + edge springs + centering) so
// the map reads like a relationship graph rather than a fixed diagram, yet is byte-identical on every
// load and inside the Node render harness: pure arithmetic, no browser APIs and no Math.random. It is
// recomputed only when the SET of node ids changes, so selecting a node never reshuffles the layout.
// Every mechanism in the data is laid out and drawn — the previous hardcoded coordinate table
// silently hid any node it did not list (the four round-10 nodes were invisible for exactly that reason).
// The graph is laid out as a directional reasoning chain, and colour/layer encode each node's ROLE in
// that chain. The six roles are grounded in the mechanistic scheme of the field's consensus paper
// (Mishima et al., Nat Rev Mol Cell Biol 2025, Fig. 1): drivers feed the core peroxidation reaction,
// membrane composition (pro-ferroptotic PUFA vs anti-ferroptotic MUFA) tunes susceptibility, enzymatic
// defence systems restrain it, execution follows, and disease/therapy context modulates the whole. This
// is our own re-expression informed by that scheme, not a copy of the figure. An unmapped node falls
// back to "context" and is still drawn (a missing node is never dropped). y/x are pre-normalisation
// target coordinates that place each role's band; the force pass relaxes within the bands.
const MECHANISM_GROUP = {
  "iron-homeostasis": "drive", "mitochondrial-metabolism": "drive", "organelle-spatial": "drive",
  "pufa-remodelling": "composition", "mufa-membrane-remodelling": "composition",
  "acsl4-lpcat3": "composition",
  "lipid-peroxidation": "core",
  "gpx4-gsh": "defence", "fsp1-coq": "defence", "selenium-selenoprotein": "defence",
  "system-xc": "defence", "gch1-bh4": "defence", "mevalonate-sterol": "defence",
  "death-execution": "execution", "tissue-injury": "execution",
  "tumour-ecology": "context", "immune-regulation": "context", "translation": "context",
};
// x/y place each role's band; sy/sx are how hard a node snaps to that band's row and column. The spine
// roles snap hard in Y (they are horizontal layers); the defence arm is a vertical column on the right,
// so it snaps hard in X but loosely in Y, letting its now-six systems stack instead of piling onto one point.
const ROLE_META = {
  drive:       { hue: 22,  label: "Drivers",              y: 14, x: 44, sy: 0.32, sx: 0.20 },
  composition: { hue: 45,  label: "Membrane composition", y: 30, x: 44, sy: 0.32, sx: 0.20 },
  core:        { hue: 194, label: "Core reaction",        y: 48, x: 42, sy: 0.34, sx: 0.22 },
  defence:     { hue: 150, label: "Defence systems",      y: 48, x: 82, sy: 0.10, sx: 0.34 },
  execution:   { hue: 352, label: "Execution",            y: 70, x: 42, sy: 0.32, sx: 0.22 },
  context:     { hue: 274, label: "Disease & therapy",    y: 88, x: 50, sy: 0.30, sx: 0.14 },
};
const ROLE_ORDER = ["drive", "composition", "core", "defence", "execution", "context"];
const groupOf = (id) => (MECHANISM_GROUP[id] && ROLE_META[MECHANISM_GROUP[id]] ? MECHANISM_GROUP[id] : "context");
const hueOf = (id) => ROLE_META[groupOf(id)].hue;

// A tiny seeded PRNG (mulberry32) keeps the initial placement deterministic without Math.random.
function seededRandom(seed) { return function () { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// Resolve a mechanism edge's evidence DOIs to the paper records that anchor it.
function edgeEvidence(edge) {
  return (edge.evidence || []).map((doi) => state.papersByDoi.get(String(doi).toLowerCase())).filter(Boolean);
}
// Per-paper reading depth: was THIS paper read to its figure chain, or only at abstract/metadata level?
const paperReadDepth = (paper) => (paper.readingDepth === "figure-chain" ? "figure" : "abstract");
const READ_DEPTH_LABEL = { figure: "figure chain audited", abstract: "abstract-level · figures not audited" };
// The edge's depth is the SHALLOWEST of its anchors: it may claim "figure chain audited" and the thick
// "strong" visual only if EVERY cited paper was figure-audited. One abstract anchor pulls the whole edge
// down, so a shallow paper can never ride along a figure-chain paper looking verified — however
// established the underlying biology is, the reader sees how deeply this project actually read it.
function edgeAnchorDepth(edge) {
  const papers = edgeEvidence(edge);
  if (!papers.length) return "unbacked";
  return papers.every((paper) => paperReadDepth(paper) === "figure") ? "figure" : "abstract";
}
function edgeAnchorHtml(edge) {
  const papers = edgeEvidence(edge);
  if (!papers.length) return `<small class="edge-anchor unbacked">no paper anchor recorded</small>`;
  const shortTitle = (paper) => { const title = paper.title || paper.doi; return title.length > 46 ? `${title.slice(0, 44)}…` : title; };
  // Each anchor carries ITS OWN depth, so a figure-audited paper and an abstract-level one on the same
  // edge are never merged under a single reassuring label.
  const items = papers.map((paper) => { const d = paperReadDepth(paper); return `<button type="button" class="paper-open" data-paper-id="${escapeHtml(paper.id)}">${escapeHtml(shortTitle(paper))}</button> <em class="anchor-${d}">${READ_DEPTH_LABEL[d]}</em>`; }).join("; ");
  return `<small class="edge-anchor anchor-${edgeAnchorDepth(edge)}">anchored to ${items}</small>`;
}

// A free-text confidence string maps to one of three visual weights: contested/model-limited claims
// render thin and dashed, strong/established claims thick and solid. But an edge whose only evidence was
// read at abstract level is not figure-verified, so it may NOT claim the thick "strong" tier however
// established the biology — it caps at "moderate" and carries an anchor-depth class the reader can see.
function edgeWeight(edge) {
  const c = String(edge.confidence || "").toLowerCase();
  const base = /contested|may contribute|model-dependent|preclinical|induction-specific/.test(c) ? "tentative"
    : /strong|established/.test(c) ? "strong" : "moderate";
  return base === "strong" && edgeAnchorDepth(edge) !== "figure" ? "moderate" : base;
}

// A layered ("Sugiyama-lite") force pass: each node is pulled hard toward its role band's Y so the
// causal chain reads top -> bottom (drivers -> composition -> core -> execution -> context, with the
// defence systems held to the right as a restraining arm), while node repulsion spreads a band out
// horizontally and weak edge springs pull connected nodes together without collapsing the bands.
// Deterministic (seeded, no Math.random), recomputed only when the node-id SET changes.
let networkLayout = null;
function computeNetworkLayout(mechanisms, edges) {
  const ids = mechanisms.map((m) => m.id);
  const key = ids.slice().sort().join("|");
  if (networkLayout && networkLayout.key === key) return networkLayout.pos;
  const n = ids.length, index = new Map(ids.map((id, i) => [id, i]));
  const rand = seededRandom(0x9e3779b1);
  const target = ids.map((id) => ROLE_META[groupOf(id)]);
  const pos = target.map((t) => [t.x + (rand() - 0.5) * 16, t.y + (rand() - 0.5) * 4]);
  const links = edges.map((e) => [index.get(e.source), index.get(e.target)]).filter(([a, b]) => a != null && b != null);
  const K = 15;
  for (let step = 0; step < 600; step++) {
    const disp = pos.map(() => [0, 0]);
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const dx = pos[i][0] - pos[j][0], dy = pos[i][1] - pos[j][1], d = Math.hypot(dx, dy) || 0.01, f = (K * K) / (d * d);
      disp[i][0] += dx * f; disp[i][1] += dy * f; disp[j][0] -= dx * f; disp[j][1] -= dy * f;
    }
    for (const [a, b] of links) {
      const dx = pos[a][0] - pos[b][0], dy = pos[a][1] - pos[b][1], d = Math.hypot(dx, dy) || 0.01, f = (d / K) * 0.10;
      disp[a][0] -= dx * f; disp[a][1] -= dy * f; disp[b][0] += dx * f; disp[b][1] += dy * f;
    }
    for (let i = 0; i < n; i++) {
      // integrate the repulsion/spring forces (capped), THEN snap toward the role band: a strong Y snap
      // holds the layer and a moderate X snap holds the column, so the causal chain stays legible while
      // repulsion still spreads each band out horizontally.
      const dl = Math.hypot(disp[i][0], disp[i][1]) || 0.01, cap = Math.min(dl, 3.5);
      pos[i][0] += (disp[i][0] / dl) * cap; pos[i][1] += (disp[i][1] / dl) * cap;
      pos[i][1] += (target[i].y - pos[i][1]) * target[i].sy;
      pos[i][0] += (target[i].x - pos[i][0]) * target[i].sx;
    }
  }
  // Y fills the vertical space (min-max), but X keeps its raw role-column value (clamped, not stretched):
  // the lone defence arm on the right must not skew the central spine left, which a min-max X would do.
  const ys = pos.map((p) => p[1]), minY = Math.min(...ys), maxY = Math.max(...ys);
  const padX = 10, padY = 9, spanY = 100 - 2 * padY;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const scale = (v, lo, hi) => (hi > lo ? (v - lo) / (hi - lo) : 0.5);
  const map = new Map(ids.map((id, i) => [id, [clamp(pos[i][0], padX, 100 - padX), padY + scale(pos[i][1], minY, maxY) * spanY]]));
  networkLayout = { key, pos: map };
  return map;
}

function renderNetwork() {
  const mechanisms = state.network?.mechanisms || [], edges = state.network?.mechanismEdges || [];
  if (!mechanisms.length) { $("#networkMap").innerHTML = ""; renderNetworkDetail(); return; }
  const layout = computeNetworkLayout(mechanisms, edges);
  const degree = new Map(mechanisms.map((m) => [m.id, 0]));
  for (const e of edges) { if (degree.has(e.source)) degree.set(e.source, degree.get(e.source) + 1); if (degree.has(e.target)) degree.set(e.target, degree.get(e.target) + 1); }
  const maxDeg = Math.max(1, ...degree.values());
  const selected = state.selectedMechanism;
  const neighbours = new Set();
  for (const e of edges) { if (e.source === selected) neighbours.add(e.target); if (e.target === selected) neighbours.add(e.source); }

  // Direction is carried by a per-edge gradient (source hue -> target hue) so it survives the
  // stretched coordinate space that a triangular arrowhead would skew; a flowing dash on the active
  // edges reinforces the cause -> effect reading. Thickness/dash come from the confidence weight.
  const defs = edges.map((e, i) => { const a = layout.get(e.source), b = layout.get(e.target); if (!a || !b) return ""; return `<linearGradient id="edge${i}" gradientUnits="userSpaceOnUse" x1="${a[0].toFixed(2)}" y1="${a[1].toFixed(2)}" x2="${b[0].toFixed(2)}" y2="${b[1].toFixed(2)}"><stop offset="0" stop-color="hsl(${hueOf(e.source)} 70% 55%)"/><stop offset="1" stop-color="hsl(${hueOf(e.target)} 72% 62%)"/></linearGradient>`; }).join("");
  const links = edges.map((e, i) => {
    const a = layout.get(e.source), b = layout.get(e.target); if (!a || !b) return "";
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
    let nx = -(b[1] - a[1]), ny = b[0] - a[0]; const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
    const cx = mx + nx * 5, cy = my + ny * 5;
    const active = e.source === selected || e.target === selected;
    return `<path d="M${a[0].toFixed(2)} ${a[1].toFixed(2)} Q${cx.toFixed(2)} ${cy.toFixed(2)} ${b[0].toFixed(2)} ${b[1].toFixed(2)}" class="network-link ${edgeWeight(e)} anchor-${edgeAnchorDepth(e)} ${active ? "active" : "dim"}" data-source="${escapeHtml(e.source)}" data-target="${escapeHtml(e.target)}" stroke="url(#edge${i})" fill="none" />`;
  }).join("");

  const nodes = mechanisms.map((node) => {
    const p = layout.get(node.id); if (!p) return "";
    const r = 15 + 13 * Math.sqrt((degree.get(node.id) || 0) / maxDeg);
    const isSel = node.id === selected, isNb = neighbours.has(node.id);
    const emphasis = isSel ? "focus" : isNb ? "neighbour" : (selected ? "dim" : "");
    return `<button type="button" role="listitem" data-mechanism-id="${escapeHtml(node.id)}" data-group="${groupOf(node.id)}" aria-pressed="${isSel}" class="network-node ${emphasis}" style="left:${p[0].toFixed(2)}%;top:${p[1].toFixed(2)}%;--r:${r.toFixed(1)}px;--hue:${hueOf(node.id)}"><span class="node-orb"><b>${escapeHtml(node.short)}</b></span><span class="node-label">${escapeHtml(node.label)}</span></button>`;
  }).join("");

  // Role-band captions: a faint uppercase label above each role cluster so the reasoning-chain layers
  // (drivers -> composition -> core -> defence -> execution -> context) name themselves in place, which
  // documents the colour coding far better than a swatch key in the corner.
  const roleGroups = new Map();
  for (const node of mechanisms) { const g = groupOf(node.id); const p = layout.get(node.id); if (!p) continue; (roleGroups.get(g) || roleGroups.set(g, []).get(g)).push(p); }
  const captions = ROLE_ORDER.filter((g) => roleGroups.has(g)).map((g) => {
    const pts = roleGroups.get(g), cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, topY = Math.min(...pts.map((p) => p[1]));
    return `<span class="role-caption" style="left:${cx.toFixed(2)}%;top:${Math.max(2.5, topY - 7).toFixed(2)}%;--hue:${ROLE_META[g].hue}">${escapeHtml(ROLE_META[g].label)}</span>`;
  }).join("");

  $("#networkMap").innerHTML = `<svg class="network-links" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><defs>${defs}</defs>${links}</svg>${captions}${nodes}<div class="network-legend"><span><i class="lg-size"></i>node size = evidence connections</span><span><i class="lg-dash"></i>dashed = contested / model-limited</span><span><i class="lg-dot"></i>dotted = abstract-level anchor, figures not audited</span><span class="lg-note">layers read cause → effect (top → bottom); defence arm at right</span></div>`;
  $$(".network-node").forEach((button) => {
    button.addEventListener("click", () => { state.selectedMechanism = button.dataset.mechanismId; renderNetwork(); });
    button.addEventListener("mouseenter", () => applyNetworkFocus(button.dataset.mechanismId, edges));
    button.addEventListener("mouseleave", () => applyNetworkFocus(state.selectedMechanism, edges));
    button.addEventListener("focus", () => applyNetworkFocus(button.dataset.mechanismId, edges));
    button.addEventListener("blur", () => applyNetworkFocus(state.selectedMechanism, edges));
  });
  renderNetworkDetail();
}

// Hover/focus emphasis is a browser-only progressive enhancement: it re-labels the existing DOM nodes
// and links in place (querySelectorAll returns [] in the render test harness, so this never runs there,
// and the initial paint already dims correctly for the selected node without any JavaScript).
function applyNetworkFocus(focusId, edges) {
  const neighbours = new Set();
  for (const e of edges) { if (e.source === focusId) neighbours.add(e.target); if (e.target === focusId) neighbours.add(e.source); }
  $$(".network-node").forEach((el) => {
    const id = el.dataset.mechanismId;
    el.classList.remove("focus", "neighbour", "dim");
    if (id === focusId) el.classList.add("focus"); else if (neighbours.has(id)) el.classList.add("neighbour"); else if (focusId) el.classList.add("dim");
  });
  $$(".network-link").forEach((el) => {
    const on = el.dataset.source === focusId || el.dataset.target === focusId;
    el.classList.toggle("active", on); el.classList.toggle("dim", !on);
  });
}

// ------------------------------------------------- FerrDb V3 integration (non-visual)
// These read the concept-node -> representative-gene map (data/node-gene-map.json, a
// FerroScope-authored mapping) and the license-gated ingestion layer
// (data/ferrdb-regulators.json). They render deep links to FerrDb single-gene pages and a
// weighting badge, but never restate FerrDb's driver/suppressor classification as a claim:
// the badge is explicitly labelled as literature counts, association-level and non-causal.
// The .ferrdb-* classes are styled in v09.css.
function ferrdbNodeGenes(nodeId) {
  return state.nodeGeneMap?.nodes?.[nodeId]?.genes || [];
}
function ferrdbGeneLinksHtml(nodeId) {
  const genes = ferrdbNodeGenes(nodeId);
  if (!genes.length) return "";
  return `<div class="ferrdb-gene-links"><span>Representative genes — open the FerrDb V3 record ↗</span>${genes.map((gene) => `<a href="${safeUrl(gene.ferrdbUrl)}" target="_blank" rel="noreferrer" title="${escapeHtml(gene.role || "")}">${escapeHtml(gene.symbol)}</a>`).join("")}</div>`;
}
function ferrdbBadgeHtml(nodeId) {
  const genes = ferrdbNodeGenes(nodeId);
  if (!genes.length) return "";
  const ferrdb = state.ferrdb || {};
  const counts = ferrdb.publishedCounts;
  const licensed = ferrdb.status === "license-confirmed" && (ferrdb.regulators || []).length;
  const globalLine = counts ? `FerrDb V3 (paper Table 2, ferroptosis): ${counts.driver} driver / ${counts.suppressor} suppressor / ${counts.marker} marker literature entries across the modality.` : "FerrDb V3 counts are not loaded.";
  // A licensed run would compute this node's member-gene driver/suppressor literature totals
  // and its most-disputed member here; until redistribution permission exists, only the
  // paper's published global counts and the deep links are shown.
  const pending = licensed ? "" : "Per-node member-gene aggregation (N driver / M suppressor papers, most-disputed gene) is pending FerrDb redistribution permission.";
  return `<div class="ferrdb-badge"><span>FerrDb V3 · evidence weighting</span><p class="ferrdb-global">${escapeHtml(globalLine)}</p><p class="ferrdb-boundary">Literature counts, association-level, not causal. Publication-centric: one gene can be recorded as both driver and suppressor across different papers.</p>${pending ? `<p class="ferrdb-pending">${escapeHtml(pending)}</p>` : ""}</div>`;
}

export function renderNetworkDetail() {
  const node = state.network.mechanisms.find((item) => item.id === state.selectedMechanism); if (!node) return;
  const edges = state.network.mechanismEdges.filter((edge) => edge.source === node.id || edge.target === node.id);
  const methodIds = state.network.methodLinks.filter((link) => link.mechanisms.includes(node.id)).map((link) => link.method);
  const methods = state.methods.filter((method) => methodIds.includes(method.id));
  const terms = state.glossary.filter((entry) => (entry.mechanismIds || []).includes(node.id));
  const labIds = [...new Set(methods.flatMap((method) => method.distinctiveLabs))];
  const labs = labIds.map((id) => state.labs.find((lab) => lab.id === id)).filter(Boolean).slice(0,8);
  // Evidence for a mechanism is shown as the individual paper claims that produced it,
  // with the figure, the conditions and the confidence attached. A supporting claim and
  // a claim that cannot separate two explanations are never averaged into one arrow.
  const mechanismNode = `mechanism:${node.id}`;
  const claimGroups = [
    ["Supports, within these conditions", "SUPPORTS_IN_CONTEXT"],
    ["Replicates in another setting", "REPLICATES"],
    ["Contradicts", "CONTRADICTS"],
    ["Cannot separate this from an alternative", "CANNOT_DISTINGUISH"],
  ];
  const paperEdges = (state.graph?.edges || []).filter((edge) => edge.to === mechanismNode && edge.paperId);
  const paperTitle = (paperId) => state.papers.find((paper) => paper.id === paperId)?.title || paperId;
  const claimHtml = claimGroups.map(([heading, relation]) => {
    const group = paperEdges.filter((edge) => edge.relation === relation);
    if (!group.length) return "";
    // The access extent is shown alongside the depth so a scope read only in part does not render
    // identically to one read in full; a bare depth label was hiding that qualification.
    const extentNote = (edge) => (edge.scopeAccessExtent && edge.scopeAccessExtent !== "complete-scope" ? ` · ${ACCESS_EXTENT_LABELS[edge.scopeAccessExtent] || edge.scopeAccessExtent}` : "");
    return `<section class="claim-group"><span>${escapeHtml(heading)}</span>${group.map((edge) => `<article class="claim-row"><button type="button" class="paper-open" data-paper-id="${escapeHtml(edge.paperId)}">${escapeHtml(paperTitle(edge.paperId))}</button><small>${escapeHtml(edge.figure || "figure not recorded")} · ${escapeHtml(edge.confidence)} · ${escapeHtml(edge.verificationDepth)}${escapeHtml(extentNote(edge))}</small><p>${escapeHtml(edge.claimScope)}</p><small class="claim-conditions">${escapeHtml(Object.entries(edge.conditionVector || {}).map(([key, value]) => `${key}: ${value}`).join(" · ") || "conditions not recorded")}</small></article>`).join("")}</section>`;
  }).join("");
  // A curated assay-class boundary and a claim read out of an audited figure are different
  // kinds of statement. The boundary list therefore says, per entry, whether its declared
  // source has been read — it must not inherit the confidence of the paper claims above it.
  const boundaryEdges = (state.graph?.edges || []).filter((edge) => edge.relation === "CANNOT_DISTINGUISH" && edge.to === mechanismNode && edge.provenanceClass === "curated-method-module");
  const boundaryItems = [...new Map(boundaryEdges.map((edge) => [edge.claimScope, edge])).values()];
  const provisionalBoundaries = boundaryItems.filter((edge) => !isSourceChecked(edge.reviewState)).length;
  $("#networkDetail").innerHTML = `<p class="eyebrow">SELECTED MECHANISM</p><h3>${escapeHtml(node.label)}</h3><p>${escapeHtml(node.description)}</p>${watchButtons(state.explainers.filter((entry) => entry.mechanismIds.includes(node.id)))}<div class="network-relations">${edges.map((edge) => { const otherId = edge.source === node.id ? edge.target : edge.source; const other = state.network.mechanisms.find((item) => item.id === otherId); return `<section><span>${escapeHtml(edge.relation)}</span><b>${escapeHtml(other?.label || otherId)}</b><p>${escapeHtml(edge.label)}</p><small>${escapeHtml(edge.confidence)}</small>${edgeAnchorHtml(edge)}</section>`; }).join("")}</div><h4>Figure-audited paper claims for this node</h4><div class="claim-groups">${claimHtml || '<p class="research-pending">No figure-audited paper claim has been recorded against this node yet. The relationships above show its evidence anchors and how deeply each was read.</p>'}</div><h4>Methods that interrogate this node</h4><div class="research-chips">${methods.map((method) => `<span>${escapeHtml(method.name)}</span>`).join("")}</div>${boundaryItems.length ? `<div class="assay-boundaries"><span>Cannot prove alone</span>${provisionalBoundaries ? `<p class="provisional-note">${provisionalBoundaries} of ${boundaryItems.length} of these boundaries are curated method-module statements whose declared source has not been read and dated. They are not paper claims and are shown as provisional.</p>` : ""}<ul>${boundaryItems.map((edge) => `<li>${escapeHtml(edge.claimScope)}${isSourceChecked(edge.reviewState) ? `<small class="edge-review">method source checked ${escapeHtml(edge.checkedAt || "")}</small>` : '<small class="edge-review pending">curated method module · awaiting source review</small>'}</li>`).join("")}</ul></div>` : ""}<h4>Laboratories connected through those methods</h4><div class="network-labs">${labs.map((lab) => `<button type="button" data-network-lab="${escapeHtml(lab.id)}">${escapeHtml(lab.pi)}</button>`).join("")}</div>${terms.length ? `<h4>Terminology for this node</h4><div class="network-terms">${terms.map((entry) => `<button type="button" data-term-jump="${escapeHtml(entry.id)}"><b>${escapeHtml(entry.term)}</b><small>${escapeHtml(termUsageLine(entry))}</small></button>`).join("")}</div>` : ""}${ferrdbGeneLinksHtml(node.id)}${ferrdbBadgeHtml(node.id)}`;
  $$("[data-network-lab]").forEach((button) => button.addEventListener("click", () => renderResearchProfile(button.dataset.networkLab)));
}

// How often a term is actually used by the papers this project has read, derived at
// render time from the paper layer rather than stored. It is a usage count over the
// audited records — a reading-order hint, not a claim about the field's literature, and
// the interface says so in those words. Matching is whole-word over the English surface
// forms (term, abbreviation, English aliases) so "CoQ" cannot match "CoQH₂'s" neighbour
// text by accident, and a paper counts once however many times it uses the word.
const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function buildTermUsage() {
  const documents = state.papers.map((paper) => [
    paper.title, paper.theme, paper.journal,
    ...Object.values(paper.sixtySecond || {}),
    ...(state.claimsByPaper?.get(paper.id) || []),
  ].filter(Boolean).join(" ").toLowerCase());

  const usage = new Map();
  for (const entry of state.glossary) {
    const surfaces = [entry.term, entry.abbreviation, ...(entry.aliases?.en || [])]
      .filter(Boolean)
      .map((value) => String(value).toLowerCase().trim())
      // A one or two character surface form ("LD") matches far too much prose to be
      // evidence of anything, so it is not counted rather than counted badly.
      .filter((value) => value.length >= 3);
    const patterns = [...new Set(surfaces)].map((value) => new RegExp(`(^|[^a-z0-9])${escapeRegex(value)}([^a-z0-9]|$)`, "i"));
    const papers = state.papers.filter((_, index) => patterns.some((pattern) => pattern.test(documents[index])));
    usage.set(entry.id, { count: papers.length, paperIds: papers.map((paper) => paper.id) });
  }
  return usage;
}

function termUsageLine(entry) {
  const count = state.termUsage.get(entry.id)?.count || 0;
  return count ? `used in ${count} read ${count === 1 ? "paper" : "papers"}` : "not used in the read papers";
}

function usageBadge(entry) {
  const usage = state.termUsage.get(entry.id);
  const total = state.papers.length;
  if (!usage || !total) return "";
  const { count } = usage;
  const label = count ? `Used in ${count} of ${total} read ${total === 1 ? "paper" : "papers"}` : `Not used in the ${total} read papers`;
  return `<span class="term-usage${count ? "" : " none"}" title="Whole-word matches of this term's English surface forms across the paper reading records. A usage count over this project's audited corpus, not a measure of the field.">${escapeHtml(label)}</span>`;
}

// The terminology corpus and the mechanism network describe the same biology at two
// scales, so each card carries the nodes its term belongs to and the chip selects that
// node in the network. The mapping is declared in glossary.json and validated against
// the network; it is never inferred from string overlap, which put GPX4 in ten nodes.
function mechanismChips(entry) {
  const nodes = (entry.mechanismIds || [])
    .map((id) => state.network?.mechanisms?.find((mechanism) => mechanism.id === id))
    .filter(Boolean);
  if (!nodes.length) return "";
  return `<div class="term-mechanisms"><span>Mechanism node</span>${nodes.map((node) => `<button type="button" class="term-mechanism" data-mechanism-jump="${escapeHtml(node.id)}">${escapeHtml(node.label)}</button>`).join("")}</div>`;
}

// English leads by default. Choosing 中文 or 日本語 promotes that script's alias to the
// card's heading and shows the English term beneath it — the definition below is
// untouched, because no checked translation of it exists.
const LANGUAGE_LABELS = { en: "English", zh: "中文", ja: "日本語" };

function glossaryHeading(entry) {
  const lang = state.glossaryLang;
  const aliases = entry.aliases || {};
  const translated = (aliases[lang] || [])[0];
  // Where the other language simply uses the English name (RSL3, erastin, SLC7A11), the
  // translated heading and the English line beneath it would be the same word twice.
  if (lang === "en" || !translated || normalizeName(translated) === normalizeName(entry.term)) {
    return `<h3>${escapeHtml(entry.term)}</h3>`;
  }
  return `<h3 lang="${escapeHtml(lang === "zh" ? "zh-Hans" : "ja")}">${escapeHtml(translated)}</h3><p class="term-en">${escapeHtml(entry.term)}</p>`;
}

// Aliases are search terms, and a search term the card already shows is noise. The heading
// carries the lead name (and the English term under a translated one), so the alias block
// lists only names that appear nowhere else on the card, deduplicated across languages and
// compared without case, spacing or hyphenation ("RSL3" in three scripts is one name). A
// language with nothing new to add is omitted, and a card with nothing new has no block.
const normalizeName = (value) => String(value || "").toLowerCase().replace(/[\s\-‐-―·・/]+/g, "");

function glossaryAliasRows(entry) {
  const aliases = entry.aliases || {};
  const lang = state.glossaryLang;
  const shown = new Set([entry.term, entry.abbreviation, lang === "en" ? null : (aliases[lang] || [])[0]].filter(Boolean).map(normalizeName));
  const order = lang === "en" ? ["zh", "ja", "en"] : [lang, "en", ...["zh", "ja"].filter((code) => code !== lang)];
  const rows = [];
  for (const code of order) {
    const fresh = [];
    for (const value of aliases[code] || []) {
      const key = normalizeName(value);
      if (!key || shown.has(key)) continue;
      shown.add(key);
      fresh.push(value);
    }
    if (fresh.length) rows.push(`<p><b>${escapeHtml(LANGUAGE_LABELS[code])}</b><span${code === "en" ? "" : ` lang="${code === "zh" ? "zh-Hans" : "ja"}"`}>${escapeHtml(fresh.join(" · "))}</span></p>`);
  }
  return rows.length ? `<div class="term-aliases">${rows.join("")}</div>` : "";
}

// Translated definitions sit beside the English, never in place of it: the English is the
// authoritative text, the translation carries its own status, and a reader can check one
// against the other line by line. An AI draft says so on the card until a named reviewer
// promotes it; an entry with no translation shows the English alone rather than a gap.
function translationOf(entry) {
  const lang = state.glossaryLang;
  return lang === "en" ? null : entry.translations?.[lang] || null;
}

function translationStatus(translation) {
  if (translation.status === "reviewed") return `<small class="tr-status reviewed">Reviewed · ${escapeHtml(translation.reviewedBy)} · ${escapeHtml(translation.reviewedAt)}</small>`;
  return '<small class="tr-status draft" title="AI draft awaiting review. The English is authoritative.">AI draft</small>';
}

function glossaryDefinition(entry) {
  const translation = translationOf(entry);
  if (!translation) return `<p>${escapeHtml(entry.simpleEnglish)}</p>`;
  const lang = state.glossaryLang === "zh" ? "zh-Hans" : "ja";
  return `<div class="bilingual"><p lang="${lang}">${escapeHtml(translation.simple)}</p><p class="bilingual-en" lang="en"><b>EN</b>${escapeHtml(entry.simpleEnglish)}</p>${translationStatus(translation)}</div>`;
}

function glossaryPrecision(entry) {
  const translation = translationOf(entry);
  if (!translation) return `<div class="precision-note"><b>Precision note</b>${escapeHtml(entry.precisionNote)}</div>`;
  const lang = state.glossaryLang === "zh" ? "zh-Hans" : "ja";
  return `<div class="precision-note"><b>Precision note</b><span lang="${lang}">${escapeHtml(translation.precision)}</span><span class="bilingual-en" lang="en"><b>EN</b>${escapeHtml(entry.precisionNote)}</span></div>`;
}

function sortedGlossary(entries) {
  if (state.glossarySort === "alpha") return [...entries].sort((a, b) => a.term.localeCompare(b.term, "en"));
  if (state.glossarySort === "frequency") {
    return [...entries].sort((a, b) =>
      (state.termUsage.get(b.id)?.count || 0) - (state.termUsage.get(a.id)?.count || 0)
      || a.term.localeCompare(b.term, "en"));
  }
  return entries;
}

// ------------------------------------------------------------------ explainers
//
// Short silent animations of ideas the glossary and the read papers already state. The
// captions live in data/explainers.json beside their translations, and follow the glossary's
// language switch; the video itself carries only molecule names. An explainer illustrates a
// mechanism and is never evidence for it, so the player always shows where the picture stops
// and which papers it rests on.
const inLang = (texts) => texts[state.glossaryLang] || texts.en;
const langAttr = () => ({ en: "en", zh: "zh-Hans", ja: "ja" })[state.glossaryLang];
const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

function explainerBadge(entry) {
  return entry.status === "reviewed"
    ? `<span class="review-badge">Reviewed · ${escapeHtml(entry.reviewedBy)} · ${escapeHtml(entry.reviewedAt)}</span>`
    : '<span class="review-badge ai-draft" title="Animation and captions were made by an AI from the papers and definitions listed, and await a named reviewer.">AI-made schematic · unreviewed</span>';
}

// Only the terminology section may show Chinese or Japanese, so a button elsewhere asks for
// the English title whatever the glossary is set to.
function watchButtons(entries, textLang = "en") {
  const lang = { en: "en", zh: "zh-Hans", ja: "ja" }[textLang];
  return entries.map((entry) => `<button type="button" class="watch-button" data-explainer="${escapeHtml(entry.id)}" title="Watch the animation"><span aria-hidden="true">▶</span> <span lang="${lang}">${escapeHtml(entry.title[textLang])}</span> · ${clock(entry.duration)}</button>`).join("");
}

export function renderExplainers() {
  $("#explainerStrip").innerHTML = state.explainers.map((entry) => `<button type="button" class="explainer-card" data-explainer="${escapeHtml(entry.id)}"><span class="explainer-poster" style="background-image:url('${escapeHtml(entry.poster)}')"><i aria-hidden="true">▶</i><small>${clock(entry.duration)}</small></span><b lang="${langAttr()}">${escapeHtml(inLang(entry.title))}</b></button>`).join("");
}

export function openExplainer(id) {
  const entry = state.explainers.find((item) => item.id === id);
  if (!entry) return;
  const bilingual = state.glossaryLang !== "en";
  const both = (texts) => `<span lang="${langAttr()}">${escapeHtml(inLang(texts))}</span>${bilingual ? `<span class="bilingual-en" lang="en"><b>EN</b>${escapeHtml(texts.en)}</span>` : ""}`;
  const papers = entry.sources.map((doi) => state.papersByDoi.get(doi.toLowerCase())).filter(Boolean);
  $("#explainerContent").innerHTML = `<p class="eyebrow">ANIMATED EXPLAINER</p><h3 lang="${langAttr()}">${escapeHtml(inLang(entry.title))}</h3>${explainerBadge(entry)}
    <video src="${escapeHtml(entry.src)}" poster="${escapeHtml(entry.poster)}" width="1280" height="720" controls muted playsinline preload="metadata"></video>
    <p class="explainer-note">Silent, with captions. Select a step to jump to it.</p>
    <ol class="explainer-steps">${entry.steps.map((step, index) => `<li><button type="button" data-seek="${Number(step.start)}" data-step="${index}"><time>${clock(step.start)}</time><span>${both(step)}</span></button></li>`).join("")}</ol>
    <div class="precision-note"><b>Where the picture stops</b>${both(entry.boundary)}</div>
    <h4>Read papers behind it</h4><div class="explainer-sources">${papers.map((paper) => `<button type="button" class="paper-open" data-paper-id="${escapeHtml(paper.id)}">${escapeHtml(paper.title)}</button>`).join("")}</div>
    ${entry.abstractSources?.length ? `<h4>Checked at abstract level only</h4><div class="explainer-sources">${entry.abstractSources.map((source) => `<a href="${safeUrl(`https://doi.org/${source.doi}`)}" target="_blank" rel="noreferrer">${escapeHtml(source.title)} <small>${escapeHtml(source.citation)}</small></a>`).join("")}</div>` : ""}`;
  const video = $("#explainerContent video");
  const steps = $$("#explainerContent [data-step]");
  // Cues are added through the API rather than a .vtt file, so one dataset serves the caption,
  // the step list and the validator.
  const track = video.addTextTrack?.("captions", LANGUAGE_LABELS[state.glossaryLang], langAttr());
  if (track) {
    entry.steps.forEach((step, index) => {
      const cue = new VTTCue(step.start, entry.steps[index + 1]?.start ?? entry.duration, inLang(step));
      // The scenes leave everything below 80% of the frame empty for this line.
      cue.snapToLines = false; cue.line = 82;
      track.addCue(cue);
    });
    track.mode = "showing";
  }
  video.addEventListener("timeupdate", () => {
    const current = entry.steps.findLastIndex((step) => video.currentTime >= step.start);
    steps.forEach((button, index) => { button.classList.toggle("active", index === current); if (index === current) button.setAttribute("aria-current", "step"); else button.removeAttribute("aria-current"); });
  });
  steps.forEach((button) => button.addEventListener("click", () => { video.currentTime = Number(button.dataset.seek); video.play?.(); }));
  $("#explainerDialog").showModal();
  if (!globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches) video.play?.()?.catch(() => {});
}

export function renderGlossary() {
  const term = state.glossarySearch.trim().toLowerCase();
  const filtered = sortedGlossary(state.glossary.filter((item) => !term || [item.term, item.abbreviation, item.simpleEnglish, item.precisionNote, ...Object.values(item.aliases || {}).flat()].join(" ").toLowerCase().includes(term)));
  const visible = filtered.slice(0, term ? filtered.length : state.visibleGlossary);
  const enterFrom = visible.length > renderedGlossaryCount ? renderedGlossaryCount : visible.length;
  $("#glossaryGrid").innerHTML = visible.length ? visible.map((item, index) => `<article class="glossary-card${index >= enterFrom ? " is-entering" : ""}"${index >= enterFrom ? ` style="--enter-index:${index - enterFrom}"` : ""}><div class="glossary-term"><span>${item.abbreviation && normalizeName(item.abbreviation) !== normalizeName(item.term) ? escapeHtml(item.abbreviation) : ""}</span>${usageBadge(item)}</div>${glossaryHeading(item)}${glossaryDefinition(item)}${glossaryAliasRows(item)}${mechanismChips(item)}${watchButtons(state.explainers.filter((entry) => entry.termIds.includes(item.id)), state.glossaryLang)}${glossaryPrecision(item)}</article>`).join("") : '<div class="empty">No terminology entry matches this search.</div>';
  renderedGlossaryCount = visible.length;
  $("#loadMoreGlossary").hidden = Boolean(term) || visible.length >= filtered.length;
  $("#collapseGlossary").hidden = Boolean(term) || visible.length <= PAGE_STEP;
}

function renderResourceTypes() {
  const types = ["All", ...new Set(state.resources.map((item) => item.type))];
  $("#resourceTypes").innerHTML = types.map((type) => `<button type="button" data-resource-type="${escapeHtml(type)}" aria-pressed="${type === state.resourceType}" class="${type === state.resourceType ? "active" : ""}">${escapeHtml(type)}</button>`).join("");
  $$("#resourceTypes button").forEach((button) => button.addEventListener("click", () => { state.resourceType = button.dataset.resourceType; renderResourceTypes(); renderResources(); }));
}

function renderResources() {
  const resources = state.resources.filter((item) => state.resourceType === "All" || item.type === state.resourceType);
  $("#resourceGrid").innerHTML = resources.map((item) => `<article class="resource-card"><div class="resource-top"><span>${escapeHtml(item.type)}</span><b>${escapeHtml(item.authority)}</b></div><h3>${escapeHtml(item.name)}</h3><p>${escapeHtml(item.description)}</p><div class="resource-caution"><b>Stops at</b>${escapeHtml(item.caution)}</div><div class="resource-bottom"><span>${escapeHtml(item.language)} · checked ${escapeHtml(item.checkedAt)}</span><a href="${safeUrl(item.url)}" target="_blank" rel="noreferrer">Open resource ↗</a></div></article>`).join("");
}

function renderFreshness() {
  const updated = state.meta?.generatedAt;
  // Trouble is visible from the top bar, not only inside the dialog. Under the
  // failure-publishing policy the aggregation timestamp stays fresh even while a
  // source is degraded or failed, so without this cue the button would always read
  // healthy and the one indirect signal the old freeze gave — a visibly stale
  // timestamp — would be gone with nothing in its place.
  const troubled = (state.meta?.sources || []).filter((row) => ["degraded", "failed"].includes(row.state || (row.ok ? "ok" : "failed")));
  $("#topUpdated").textContent = updated ? `${timeAgo(updated)}${troubled.length ? ` · ${troubled.length} source ${troubled.length === 1 ? "alert" : "alerts"}` : ""}` : "offline data";
  $("#freshnessButton").classList.toggle("attention", troubled.length > 0);
  $("#footerUpdated").textContent = `Last aggregation: ${updated ? formatDate(updated) : "unknown"}`;
  $("#labCount").textContent = state.labs.length; $("#methodCount").textContent = state.methods.length; $("#trialCount").textContent = state.meta?.counts?.clinicalTrials ?? state.signals.filter((item) => item.sourceType === "trial").length;
  if (state.researchCounts) { $("#researchCoverage").textContent = `${state.researchCounts.audited} laboratory archives audited; ${state.researchCounts.figureAuditedStudies}/${state.researchCounts.studies} unique representative papers carry a figure chain in the legacy archive, which is the source the English records were rewritten from; ${state.researchCounts.studyRecords} lab–paper relationship records.`; $("#longitudinalLabCount").textContent = `${state.researchCounts.audited} lab syntheses`; }
  const figureChains = state.papers.filter((paper) => paper.readingDepth === "figure-chain").length;
  // Anything at figures-and-legends depth or deeper had a reviewer open the paper this round;
  // an archive-derived record did not, however recently its metadata was re-queried.
  const reReadDepths = new Set(["figures-legends-checked", "methods-checked", "supplement-checked", "full-text-rechecked", "raw-data-rechecked"]);
  const fullTextRechecked = state.papers.filter((paper) => reReadDepths.has(paper.verificationDepth)).length;
  $("#paperCount").textContent = state.papers.length;
  $("#quickStudyCount").textContent = `${state.papers.length} papers published in English${state.researchCounts ? ` of ${state.researchCounts.studies} indexed` : ""}`;
  $("#figureStudyCount").textContent = `${figureChains} archive-derived figure chains; ${fullTextRechecked} re-opened at figures/legends or deeper from a primary source`;
  $("#monitoringCoverage").textContent = coverageSummary();
  $("#freshnessList").innerHTML = (state.meta?.sources || []).map((row) => {
    const state_ = row.state || (row.ok ? "ok" : "failed");
    const attempted = row.lastAttemptAt || row.updatedAt;
    const detail = state_ === "degraded"
      ? `retained ${Number(row.retainedItems || 0)} stale records · last success ${timeAgo(row.lastSuccessAt)}`
      : state_ === "failed"
        ? `no usable retained data · last success ${timeAgo(row.lastSuccessAt)}`
        : `last attempt ${timeAgo(attempted)}`;
    return `<div class="freshness-row ${escapeHtml(state_)}"><b>${escapeHtml(row.name)}</b><span>${escapeHtml(state_)} · ${escapeHtml(detail)}</span><small>${escapeHtml(plain(row.note, "No status note was recorded for this source."))}</small></div>`;
  }).join("") || '<div class="empty">No update record is available.</div>';
}

function bindEvents() {
  $$("#sourceFilters button").forEach((button) => button.addEventListener("click", () => { state.source = button.dataset.source; state.visibleSignals = 8; $$("#sourceFilters button").forEach((item) => { item.classList.toggle("active", item === button); item.setAttribute?.("aria-pressed", String(item === button)); }); renderSignals(); }));
  $("#topicFilter").addEventListener("change", (event) => { state.topic = event.target.value; state.visibleSignals = 8; renderSignals(); });
  $("#documentFilter").addEventListener("change", (event) => { state.documentClass = event.target.value; state.visibleSignals = 8; renderSignals(); });
  $("#signalSort").addEventListener("change", (event) => { state.signalSort = event.target.value; renderSignals(); });
  $("#loadMoreSignals").addEventListener("click", () => { state.visibleSignals += PAGE_STEP; renderSignals(); });
  $("#collapseSignals").addEventListener("click", () => { state.visibleSignals = PAGE_STEP; renderSignals(); returnToListTop("#signalList"); });
  $("#labSearch").addEventListener("input", (event) => { state.labSearch = event.target.value; renderLabs(); });
  $("#labGrid").addEventListener("click", (event) => { const button = event.target.closest(".research-open"); if (button) renderResearchProfile(button.dataset.labId); });
  $("#paperSearch").addEventListener("input", (event) => { state.paperSearch = event.target.value; renderPapers(); });
  $("#paperGrid").addEventListener("click", (event) => { const button = event.target.closest(".paper-open"); if (button) renderPaperDetail(button.dataset.paperId); });
  $("#labResearchContent").addEventListener("click", (event) => { const button = event.target.closest(".paper-open"); if (button) { $("#labResearchDialog").close(); renderPaperDetail(button.dataset.paperId); } });
  $("#networkDetail").addEventListener("click", (event) => { const button = event.target.closest(".paper-open"); if (button) renderPaperDetail(button.dataset.paperId); });
  $("#methodSearch").addEventListener("input", (event) => { state.methodSearch = event.target.value; renderMethods(); });
  $("#methodGrid").addEventListener("click", (event) => { const button = event.target.closest(".method-open"); if (button) renderMethodDetail(button.dataset.methodId); });
  $$("#glossaryLang button").forEach((button) => button.addEventListener("click", () => {
    state.glossaryLang = button.dataset.lang;
    $$("#glossaryLang button").forEach((item) => { item.classList.toggle("active", item === button); item.setAttribute?.("aria-pressed", String(item === button)); });
    renderExplainers(); renderGlossary();
  }));
  for (const container of ["#explainerStrip", "#glossaryGrid", "#networkDetail"]) $(container).addEventListener("click", (event) => { const button = event.target.closest?.("[data-explainer]"); if (button) openExplainer(button.dataset.explainer); });
  $("#explainerContent").addEventListener("click", (event) => { const button = event.target.closest?.(".paper-open"); if (button) { $("#explainerDialog").close(); renderPaperDetail(button.dataset.paperId); } });
  $("#methodContent").addEventListener("click", (event) => { const button = event.target.closest?.("[data-explainer]"); if (button) { $("#methodDialog").close(); openExplainer(button.dataset.explainer); } });
  $("#explainerDialog").addEventListener("close", () => $("#explainerContent video")?.pause?.());
  $("#glossarySort").addEventListener("change", (event) => { state.glossarySort = event.target.value; renderGlossary(); });
  // The two directions of the terminology/network link. A term chip selects its mechanism
  // and moves the reader to the network; a node's term button carries them back to the
  // card, searched so the entry is on screen rather than somewhere in a collapsed list.
  $("#glossaryGrid").addEventListener("click", (event) => {
    const button = event.target.closest?.("[data-mechanism-jump]");
    if (!button) return;
    state.selectedMechanism = button.dataset.mechanismJump;
    renderNetwork();
    returnToListTop("#network");
  });
  $("#networkDetail").addEventListener("click", (event) => {
    const button = event.target.closest?.("[data-term-jump]");
    if (!button) return;
    const entry = state.glossary.find((item) => item.id === button.dataset.termJump);
    if (!entry) return;
    state.glossarySearch = entry.term;
    const input = $("#glossarySearch");
    if (input) input.value = entry.term;
    renderGlossary();
    returnToListTop("#glossary");
  });
  $("#glossarySearch").addEventListener("input", (event) => { state.glossarySearch = event.target.value; renderGlossary(); });
  $("#loadMoreGlossary").addEventListener("click", () => { state.visibleGlossary += PAGE_STEP; renderGlossary(); });
  $("#collapseGlossary").addEventListener("click", () => { state.visibleGlossary = PAGE_STEP; renderGlossary(); returnToListTop("#glossaryGrid"); });
  $("#freshnessButton").addEventListener("click", () => $("#freshnessDialog").showModal());
  for (const dialog of $$("dialog")) { dialog.querySelector(".dialog-close")?.addEventListener("click", () => dialog.close()); dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); }); }
}

async function init() {
  const [rawLabs, englishLabs, curated, live, meta, watchQueries, research, methods, glossary, network, resources, briefs, papers, paperLinks, recordOverlays, coverage, claims, bundles, manifest, sourceReviews, nodeGeneMap, ferrdbRegulators, aiDrafts, explainers] = await Promise.all([
    readJson("data/labs.json", []), readJson("data/labs-en.json", []), readJson("data/intelligence-curated.json", []), readJson("data/live.json", []), readJson("data/meta.json", null), readJson("data/watch-queries.json", []), readJson("data/lab-research.json", { profiles: [], counts: null }), readJson("data/methods.json", []), readJson("data/glossary.json", []), readJson("data/knowledge-network.json", { mechanisms: [], mechanismEdges: [], methodLinks: [] }), readJson("data/resources.json", []), readJson("data/signal-briefs-en.json", []), readJson("data/papers-en.json", []), readJson("data/lab-paper-links.json", []), readJson("data/record-overlays.json", []), readJson("data/monitoring-coverage.json", { labs: [] }), readJson("data/paper-claims.json", { contexts: [], perturbations: [], claims: [] }), readJson("data/evidence-bundles.json", { bundles: [], neverStandalone: [] }), readJson("data/schema-versions.json", { files: {} }), readJson("data/source-reviews.json", { sources: [], reviewEvents: [], reviewers: [] }), readJson("data/node-gene-map.json", { nodes: {} }), readJson("data/ferrdb-regulators.json", { status: "unavailable", publishedCounts: null, regulators: [] }), readJson("data/ai-reading-drafts.json", []), readJson("data/explainers.json", { explainers: [] })
  ]);
  const overlays = new Map(englishLabs.map((item) => [item.id, item]));
  state.labs = rawLabs.map((lab) => ({ ...lab, ...(overlays.get(lab.id) || {}) })).filter((lab) => overlays.has(lab.id));
  state.methods = methods; state.glossary = glossary; state.network = network; state.resources = resources; state.meta = meta;
  state.explainers = explainers.explainers || [];
  state.nodeGeneMap = nodeGeneMap; state.ferrdb = ferrdbRegulators;
  state.researchProfiles = new Map(research.profiles.map((profile) => [profile.labId, profile])); state.researchCounts = research.counts; state.watchedLabIds = new Set(watchQueries.map((item) => item.labId));
  state.coverage = coverage; state.coverageByLab = new Map((coverage.labs || []).map((row) => [row.labId, row])); state.bundles = bundles; state.manifest = manifest;
  state.recordOverlays = new Map(recordOverlays.map((row) => [row.canonicalId, row]));
  state.aiDrafts = new Map((Array.isArray(aiDrafts) ? aiDrafts : []).map((draft) => [draft.canonicalId, draft]));
  state.papers = papers; state.paperLinks = paperLinks; state.sourceReviews = sourceReviews;
  state.registry = createResolver(sourceReviews);
  state.papersByDoi = new Map(papers.map((paper) => [paper.doi.toLowerCase(), paper]));
  state.papersByCanonicalId = new Map(papers.map((paper) => [canonicalIdentity(paper).canonicalId, paper]));
  state.linksByPaper = paperLinks.reduce((map, link) => map.set(link.paperId, [...(map.get(link.paperId) || []), link]), new Map());
  // The graph is derived here rather than shipped as a generated file, so it can never
  // describe a version of the records that is no longer on disk. A malformed input is
  // surfaced in the console and leaves the rest of the interface working.
  try {
    state.graph = buildGraph({ papers, labs: rawLabs, labsEn: englishLabs, links: paperLinks, methods, network, claims, sourceReviews });
  } catch (error) {
    console.error("The provenance graph could not be built", error);
    state.graph = null;
  }
  // Claim text is indexed by paper so the terminology usage count can read the figure-level
  // scopes as well as the 60-second card, which is where most method vocabulary appears.
  state.claimsByPaper = (claims.claims || []).reduce((map, claim) => map.set(claim.paperId, [...(map.get(claim.paperId) || []), claim.claimScope]), new Map());
  state.termUsage = buildTermUsage();
  const labMap = new Map(state.labs.map((lab) => [lab.id, lab])), briefMap = new Map(briefs.map((item) => [item.id, item]));
  // Curated and automated records for the same DOI, PMID or NCT identifier collapse onto
  // one canonical record before rendering, so a study registered in two layers appears
  // once and keeps both the curated card and the automated laboratory match.
  state.signals = mergeSignalLayers([
    ...curated.map((item) => ({ ...item, reviewStatus: "curated" })),
    ...live.map((item) => ({ ...item, reviewStatus: "automated" })),
  ]).map((item) => normalizeSignal(item, briefMap, labMap));
  state.signals = foldDerivativeRecords(state.signals, state.recordOverlays);
  renderFrontiers(); renderTopicOptions(); renderDocumentOptions(); renderSignals(); renderPaperThemes(); renderPapers(); renderMethodGroups(); renderMethods(); renderNetwork(); renderLabCategories(); renderLabs(); renderExplainers(); renderGlossary(); renderResourceTypes(); renderResources(); renderFreshness(); bindEvents();
}

export const ready = init();
