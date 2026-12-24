const SYMPTOMES_PRESETS = [
  "Fièvre", "Toux", "Rhume", "Mal de gorge", "Mal de ventre",
  "Vomissements", "Fatigue", "Maux de tête", "Otite", "Éruption"
];

const STATUT_META = {
  a_jour: { label: "À jour", color: "#10b981", bg: "rgba(16,185,129,0.14)" },
  planifie: { label: "Planifié", color: "#3b82f6", bg: "rgba(59,130,246,0.14)" },
  a_prevoir: { label: "À prévoir", color: "#f59e0b", bg: "rgba(245,158,11,0.14)" },
  a_confirmer: { label: "À confirmer", color: "#8b5cf6", bg: "rgba(139,92,246,0.14)" },
  en_retard: { label: "En retard", color: "#ef4444", bg: "rgba(239,68,68,0.14)" },
  fait: { label: "Fait", color: "#10b981", bg: "rgba(16,185,129,0.14)" },
  a_venir: { label: "À venir", color: "#3b82f6", bg: "rgba(59,130,246,0.14)" },
};

function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function fmtAge(months) {
  if (months == null) return "";
  const y = Math.floor(months / 12);
  const m = months % 12;
  if (y === 0) return `${m} mois`;
  return m ? `${y} ans ${m} mois` : `${y} ans`;
}

function fmtDate(iso) {
  if (!iso) return "—";
  const d = new Date(iso.length === 10 ? iso + "T12:00:00" : iso);
  if (isNaN(d)) return iso;
  return d.toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric" });
}

function fmtDateTime(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d)) return iso;
  return d.toLocaleString("fr-FR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

function fmtCountdown(iso) {
  if (!iso) return "Disponible";
  const diff = Math.max(0, new Date(iso).getTime() - Date.now());
  if (diff <= 0) return "Disponible";
  const mins = Math.ceil(diff / 60000);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `Dans ${h}h${String(m).padStart(2, "0")}` : `Dans ${m} min`;
}

function localDatetimeInputValue(date = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function todayDateInputValue() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function renderSvgChart(points, { color = "#0ea5e9", unit = "", refLine = null, refColor = "#ef4444", minVal = null, maxVal = null, band = null } = {}) {
  if (!points || points.length < 2) {
    return `<div class="empty-chart">Ajoutez au moins 2 mesures pour afficher la courbe</div>`;
  }
  const W = 520, H = 165, PL = 42, PR = 16, PT = 16, PB = 26;
  const vals = points.map((p) => p.v);
  let lo = minVal !== null ? Math.min(minVal, ...vals) : Math.min(...vals);
  let hi = maxVal !== null ? Math.max(maxVal, ...vals) : Math.max(...vals);
  if (band && band.length === points.length) {
    lo = Math.min(lo, ...band.map((b) => b[0]));
    hi = Math.max(hi, ...band.map((b) => b[2]));
  }
  if (refLine !== null) { lo = Math.min(lo, refLine); hi = Math.max(hi, refLine); }
  const span = hi - lo || 1;
  lo -= span * 0.12;
  hi += span * 0.12;

  const x = (i) => PL + (i / (points.length - 1)) * (W - PL - PR);
  const y = (v) => PT + (1 - (v - lo) / (hi - lo)) * (H - PT - PB);

  const linePath = points.map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join(" ");
  const areaPath = `${linePath} L${x(points.length - 1).toFixed(1)},${(H - PB).toFixed(1)} L${x(0).toFixed(1)},${(H - PB).toFixed(1)} Z`;
  const gradId = "g" + Math.random().toString(36).slice(2, 8);

  let omsSvg = "";
  if (band && band.length === points.length) {
    const topPts = band.map((b, i) => `${x(i).toFixed(1)},${y(b[2]).toFixed(1)}`).join(" ");
    const botPts = [...band].reverse().map((b, j) => `${x(band.length - 1 - j).toFixed(1)},${y(b[0]).toFixed(1)}`).join(" ");
    const midPath = band.map((b, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(b[1]).toFixed(1)}`).join(" ");
    omsSvg = `
      <polygon points="${topPts} ${botPts}" fill="rgba(16,185,129,0.12)" stroke="none"/>
      <path d="${midPath}" fill="none" stroke="rgba(16,185,129,0.55)" stroke-width="1.3" stroke-dasharray="4,4"/>
    `;
  }

  const yTicks = [lo + (hi - lo) * 0.15, (lo + hi) / 2, hi - (hi - lo) * 0.15];
  const grid = yTicks.map((t) => {
    const yy = y(t).toFixed(1);
    return `<line x1="${PL}" y1="${yy}" x2="${W - PR}" y2="${yy}" stroke="var(--divider-color, rgba(148,163,184,0.2))" stroke-dasharray="3,3"/>
            <text x="${PL - 6}" y="${Number(yy) + 4}" text-anchor="end" font-size="10" fill="var(--secondary-text-color, #94a3b8)">${t.toFixed(1)}</text>`;
  }).join("");

  const refSvg = refLine !== null ? `
    <line x1="${PL}" y1="${y(refLine).toFixed(1)}" x2="${W - PR}" y2="${y(refLine).toFixed(1)}" stroke="${refColor}" stroke-width="1.4" stroke-dasharray="5,4"/>
    <text x="${W - PR}" y="${y(refLine) - 4}" text-anchor="end" font-size="10" fill="${refColor}">${refLine}${unit}</text>
  ` : "";

  const dots = points.map((p, i) => `
    <circle cx="${x(i).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="4" fill="${color}" stroke="var(--card-background-color, #1e293b)" stroke-width="2">
      <title>${esc(p.label)} : ${p.v} ${unit}</title>
    </circle>
  `).join("");

  const xLabels = [0, Math.floor((points.length - 1) / 2), points.length - 1]
    .filter((v, idx, arr) => arr.indexOf(v) === idx)
    .map((idx) => `<text x="${x(idx).toFixed(1)}" y="${H - 6}" text-anchor="middle" font-size="10" fill="var(--secondary-text-color, #94a3b8)">${esc(points[idx].label)}</text>`)
    .join("");

  return `
    <svg viewBox="0 0 ${W} ${H}" class="chart-svg">
      <defs>
        <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${color}" stop-opacity="0.32"/>
          <stop offset="100%" stop-color="${color}" stop-opacity="0.0"/>
        </linearGradient>
      </defs>
      ${grid}
      ${omsSvg}
      ${refSvg}
      <path d="${areaPath}" fill="url(#${gradId})"/>
      <path d="${linePath}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
      ${dots}
      ${xLabels}
    </svg>`;
}

class CarnetSantePanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._hass = null;
    this._carnets = [];
    this._selectedId = null;
    this._state = null;
    this._tab = "overview";
    this._modal = null;
    this._toast = null;
    this._loading = true;
    this._ticker = null;
    this._selectedSymptomes = new Set();
    this._bdpmResults = [];
    this._bdpmLoading = false;
    this._bdpmQuery = "";
  }

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (first) this._loadList();
  }

  connectedCallback() {
    this._ticker = setInterval(() => {
      if (this._state && !this._modal) this._render();
    }, 30000);
  }

  disconnectedCallback() {
    if (this._ticker) clearInterval(this._ticker);
  }

  async _loadList() {
    this._loading = true;
    this._render();
    try {
      const res = await this._hass.callWS({ type: "carnet_sante/list" });
      this._carnets = res.carnets || [];
      if (this._carnets.length && !this._selectedId) {
        this._selectedId = this._carnets[0].entry_id;
      }
      if (this._selectedId) {
        await this._loadState();
      } else {
        this._loading = false;
        this._render();
      }
    } catch (err) {
      this._loading = false;
      this._showToast(err.message || "Erreur de chargement", true);
      this._render();
    }
  }

  async _loadState() {
    if (!this._selectedId) return;
    try {
      this._state = await this._hass.callWS({
        type: "carnet_sante/state",
        entry_id: this._selectedId,
      });
    } catch (err) {
      this._showToast(err.message || "Erreur de lecture", true);
    }
    this._loading = false;
    this._render();
  }

  async _callAction(action, data = {}, successMsg = "Enregistré") {
    try {
      this._state = await this._hass.callWS({
        type: "carnet_sante/action",
        entry_id: this._selectedId,
        action,
        data,
      });
      this._modal = null;
      this._showToast(successMsg, false);
      this._render();
    } catch (err) {
      this._showToast(err.message || "Action refusée", true);
      this._render();
    }
  }

  _showToast(msg, isError = false) {
    this._toast = { msg, isError };
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => {
      this._toast = null;
      this._render();
    }, 4500);
  }

  _openModal(type, payload = {}) {
    this._modal = { type, payload };
    this._selectedSymptomes = new Set();
    this._bdpmResults = [];
    this._bdpmLoading = false;
    this._bdpmQuery = "";
    this._render();
  }

  async _searchBdpm(query) {
    this._bdpmQuery = query;
    if (!query || query.trim().length < 2) {
      this._bdpmResults = [];
      this._bdpmLoading = false;
      this._render();
      return;
    }
    this._bdpmLoading = true;
    this._render();
    try {
      const res = await this._hass.callWS({
        type: "carnet_sante/search_bdpm",
        query: query.trim(),
      });
      this._bdpmResults = res.results || [];
    } catch (err) {
      this._showToast(err.message || "Erreur recherche BDPM", true);
      this._bdpmResults = [];
    }
    this._bdpmLoading = false;
    this._render();
  }

  _printPediatricSheet() {
    const s = this._state;
    if (!s) return;
    const p = s.profil || {};
    const cutoff = Date.now() - 72 * 3600 * 1000;
    const temps72 = (s.temperatures || []).filter((t) => new Date(t.quand).getTime() >= cutoff);
    const prises72 = (s.prises || []).filter((x) => !x.annulee && new Date(x.quand).getTime() >= cutoff);
    const { poids, taille, imc, oms_poids, oms_taille } = s.synthese_croissance || {};
    const html = `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>Fiche Pédiatre — ${esc(s.prenom)}</title>
      <style>
        body{font-family:system-ui,-apple-system,sans-serif;color:#0f172a;max-width:820px;margin:24px auto;padding:0 16px;font-size:13px;line-height:1.45}
        h1{margin:0 0 4px;font-size:22px} h2{margin:20px 0 8px;font-size:15px;border-bottom:2px solid #e2e8f0;padding-bottom:4px}
        .meta{color:#475569;margin-bottom:14px} .allergy{background:#fee2e2;color:#991b1b;padding:8px 12px;border-radius:8px;font-weight:700;margin:10px 0}
        .grid{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin:10px 0}
        .box{border:1px solid #cbd5e1;border-radius:8px;padding:10px} .lbl{font-size:11px;color:#64748b;text-transform:uppercase} .val{font-size:16px;font-weight:700;margin-top:2px}
        table{width:100%;border-collapse:collapse;margin-top:6px} th,td{border:1px solid #e2e8f0;padding:6px 8px;text-align:left} th{background:#f8fafc;font-size:12px}
        .foot{margin-top:24px;font-size:11px;color:#64748b;border-top:1px solid #e2e8f0;padding-top:8px}
      </style></head><body>
      <h1>Fiche de suivi médical — ${esc(s.prenom)}</h1>
      <div class="meta">Né(e) le ${esc(fmtDate(s.naissance))} (${esc(fmtAge(s.age_mois))})${p.sexe ? ` · ${p.sexe === "F" ? "Fille" : "Garçon"}` : ""}${p.groupe_sanguin ? ` · Groupe ${esc(p.groupe_sanguin)}` : ""} · Éditée le ${fmtDateTime(new Date().toISOString())}</div>
      ${p.allergies ? `<div class="allergy">⚠️ ALLERGIES CONNUES : ${esc(p.allergies)}</div>` : ""}
      ${p.medecin ? `<div><strong>Médecin / Pédiatre :</strong> ${esc(p.medecin)}${p.telephone_medecin ? ` (${esc(p.telephone_medecin)})` : ""}</div>` : ""}
      ${p.notes ? `<div style="margin-top:4px"><strong>Notes médicales :</strong> ${esc(p.notes)}</div>` : ""}
      <div class="grid">
        <div class="box"><div class="lbl">Poids</div><div class="val">${poids != null ? `${poids} kg` : "—"}</div>${oms_poids ? `<div class="lbl">OMS P3–P97 : ${oms_poids[0]}–${oms_poids[2]} kg</div>` : ""}</div>
        <div class="box"><div class="lbl">Taille</div><div class="val">${taille != null ? `${taille} cm` : "—"}</div>${oms_taille ? `<div class="lbl">OMS P3–P97 : ${oms_taille[0]}–${oms_taille[2]} cm</div>` : ""}</div>
        <div class="box"><div class="lbl">IMC</div><div class="val">${imc != null ? `${imc} kg/m²` : "—"}</div></div>
      </div>
      <h2>🌡️ Températures & symptômes (72 dernières heures)</h2>
      ${temps72.length ? `<table><tr><th>Date / heure</th><th>Temp.</th><th>Symptômes / Notes</th></tr>${temps72.map((t) => `<tr><td>${fmtDateTime(t.quand)}</td><td><strong>${t.temperature.toFixed(1)} °C</strong></td><td>${esc((t.symptomes || []).join(", "))}${t.note ? ` — ${esc(t.note)}` : ""}</td></tr>`).join("")}</table>` : `<p>Aucune mesure sur les 72 dernières heures.</p>`}
      <h2>💊 Prises de médicaments (72 dernières heures)</h2>
      ${prises72.length ? `<table><tr><th>Date / heure</th><th>Médicament</th><th>Dose</th><th>Substance(s)</th></tr>${prises72.map((x) => `<tr><td>${fmtDateTime(x.quand)}</td><td><strong>${esc(x.medicament)}</strong></td><td>${esc(x.dose)}</td><td>${esc((x.substances || []).join(", "))}</td></tr>`).join("")}</table>` : `<p>Aucune prise enregistrée sur les 72 dernières heures.</p>`}
      <h2>💉 Derniers vaccins enregistrés (${(s.vaccins || []).length})</h2>
      ${(s.vaccins || []).length ? `<table><tr><th>Date</th><th>Vaccin</th><th>Maladies</th><th>Dose / Lot</th></tr>${s.vaccins.slice(0, 10).map((v) => `<tr><td>${fmtDate(v.date)}</td><td>${esc(v.nom)}</td><td>${esc((v.maladies || []).join(", "))}</td><td>${esc([v.dose, v.lot].filter(Boolean).join(" · "))}</td></tr>`).join("")}</table>` : `<p>Aucun vaccin renseigné.</p>`}
      <div class="foot">Document généré depuis Home Assistant (Carnet de santé) à titre informatif — ne remplace pas un dossier médical officiel.</div>
      <script>window.onload = () => window.print();</script></body></html>`;
    const w = window.open("", "_blank", "width=900,height=750");
    if (w) {
      w.document.open();
      w.document.write(html);
      w.document.close();
    } else {
      this._showToast("Autorisez les pop-ups pour imprimer la fiche pédiatre", true);
      this._render();
    }
  }

  _renderHeader() {
    const s = this._state;
    const p = s?.profil || {};
    const options = this._carnets
      .map((c) => `<option value="${esc(c.entry_id)}" ${c.entry_id === this._selectedId ? "selected" : ""}>${esc(c.prenom)}</option>`)
      .join("");
    const retards = s ? s.suivis.filter((x) => x.statut === "en_retard").length : 0;
    const lastTemp = s && s.temperatures.length ? s.temperatures[0] : null;
    const hasFever = lastTemp && lastTemp.temperature >= 38.0;

    return `
      <header class="topbar">
        <div class="topbar-left">
          <button class="icon-btn menu-btn" data-action="toggle-menu" title="Menu">☰</button>
          <div class="avatar">${s ? esc(s.prenom[0].toUpperCase()) : "✚"}</div>
          <div>
            <div class="title-row">
              ${this._carnets.length > 1
                ? `<select class="child-select" data-action="switch-child">${options}</select>`
                : `<h1>Carnet de ${s ? esc(s.prenom) : "santé"}</h1>`}
              ${s ? `<span class="age-pill">${esc(fmtAge(s.age_mois))}</span>` : ""}
              ${p.groupe_sanguin ? `<span class="age-pill">${esc(p.groupe_sanguin)}</span>` : ""}
            </div>
            <div class="subtitle">
              ${s ? `Né(e) le ${esc(fmtDate(s.naissance))}` : "Suivi santé familial"}
              ${p.allergies ? `<span class="badge badge-red">⚠️ Allergies : ${esc(p.allergies)}</span>` : ""}
              ${hasFever ? `<span class="badge badge-red">Fièvre ${lastTemp.temperature} °C</span>` : ""}
              ${retards ? `<span class="badge badge-amber">${retards} suivi(s) en retard</span>` : ""}
            </div>
          </div>
        </div>
        <div class="topbar-actions">
          ${s ? `<button class="btn btn-soft" data-action="open-temp">🌡️ Température</button>` : ""}
          ${s ? `<button class="btn btn-primary" data-action="open-add-med">💊 + Médicament</button>` : ""}
          ${s && p.url_documents ? `<a class="btn btn-soft" href="${esc(p.url_documents)}" target="_blank" rel="noopener" style="text-decoration:none" title="Ordonnances & Documents">📄 Ordonnances</a>` : ""}
          ${s ? `<button class="btn btn-soft" data-action="print-sheet" title="Imprimer / PDF Fiche Pédiatre">🖨️ Fiche</button>` : ""}
          ${s ? `<button class="icon-btn" data-action="open-profil" title="Profil & Allergies">👤</button>` : ""}
          <button class="icon-btn" data-action="refresh" title="Rafraîchir">↻</button>
        </div>
      </header>
      ${s ? `
      <nav class="tabs">
        ${[
          ["overview", "Vue d'ensemble"],
          ["meds", `Médicaments (${s.medicaments.length})`],
          ["fever", "Fièvre & Symptômes"],
          ["growth", "Croissance"],
          ["care", "Suivis & Vaccins"],
        ].map(([id, label]) => `
          <button class="tab ${this._tab === id ? "active" : ""}" data-tab="${id}">${label}</button>
        `).join("")}
      </nav>` : ""}
    `;
  }

  _renderAlertes() {
    const alertes = this._state?.alertes || [];
    if (!alertes.length) return "";
    return `
      <section class="alerts-wrap">
        ${alertes.map((a) => `
          <div class="alert-banner alert-${esc(a.severity)}">
            <div class="alert-title">${a.severity === "danger" ? "🚨" : (a.severity === "warning" ? "⚠️" : "ℹ️")} ${esc(a.title)}</div>
            <div class="alert-detail">${esc(a.detail)}</div>
          </div>
        `).join("")}
      </section>
    `;
  }

  _renderOverview() {
    const s = this._state;
    const lastTemp = s.temperatures[0];
    const nextRdv = s.suivis
      .filter((x) => x.rdv && new Date(x.rdv) > new Date())
      .sort((a, b) => new Date(a.rdv) - new Date(b.rdv))[0];
    const { poids, taille, imc } = s.synthese_croissance;

    const kpis = `
      <section class="kpi-grid">
        <div class="kpi-card ${lastTemp && lastTemp.temperature >= 38 ? "kpi-alert" : ""}">
          <div class="kpi-label">Dernière température</div>
          <div class="kpi-value">${lastTemp ? `${lastTemp.temperature.toFixed(1)} °C` : "—"}</div>
          <div class="kpi-sub">${lastTemp ? fmtDateTime(lastTemp.quand) : "Aucune mesure"}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Croissance</div>
          <div class="kpi-value">${poids != null ? `${poids} kg` : "—"} <span class="kpi-sep">·</span> ${taille != null ? `${taille} cm` : "—"}</div>
          <div class="kpi-sub">${imc != null ? `IMC ${imc} kg/m²` : "Ajoutez poids & taille"}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Prochain rendez-vous</div>
          <div class="kpi-value small">${nextRdv ? esc(nextRdv.nom) : "Aucun RDV"}</div>
          <div class="kpi-sub">${nextRdv ? `${fmtDateTime(nextRdv.rdv)}${nextRdv.praticien ? " · " + esc(nextRdv.praticien) : ""}` : "Tous les suivis sont calmes"}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Prochain vaccin</div>
          <div class="kpi-value small">${s.prochain_vaccin.nom ? esc(s.prochain_vaccin.nom) : "À jour"}</div>
          <div class="kpi-sub">${s.prochain_vaccin.date ? `Prévu vers ${fmtDate(s.prochain_vaccin.date)}` : "Aucun rappel en attente"}</div>
        </div>
      </section>
    `;

    const medsBlock = `
      <section class="card">
        <div class="card-head">
          <h2>💊 Prise rapide de médicaments</h2>
          <button class="btn btn-sm btn-soft" data-action="open-add-med">+ Ajouter</button>
        </div>
        ${s.medicaments.length === 0 ? `<div class="empty">Aucun médicament configuré. Ajoutez-en un avec les valeurs de l'ordonnance.</div>` : `
          <div class="med-grid">
            ${s.medicaments.map((m) => this._renderMedCard(m, true)).join("")}
          </div>
        `}
      </section>
    `;

    const tempPts = [...s.temperatures].reverse().slice(-14).map((t) => ({
      v: t.temperature,
      label: new Date(t.quand).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" }) + " " + new Date(t.quand).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }),
    }));

    const bottomGrid = `
      <div class="two-col">
        <section class="card">
          <div class="card-head">
            <h2>🌡️ Courbe de température</h2>
            <button class="btn btn-sm btn-soft" data-action="open-temp">+ Mesure</button>
          </div>
          ${renderSvgChart(tempPts, { color: "#f97316", unit: "°C", refLine: 38.0, minVal: 36.2, maxVal: 39.2 })}
        </section>
        <section class="card">
          <div class="card-head">
            <h2>🩺 Suivis médicaux</h2>
            <button class="btn btn-sm btn-soft" data-tab="care">Tout voir</button>
          </div>
          <div class="list">
            ${s.suivis.map((sv) => {
              const meta = STATUT_META[sv.statut] || STATUT_META.a_prevoir;
              return `
                <div class="list-row">
                  <div>
                    <div class="row-title">${esc(sv.nom)}</div>
                    <div class="row-sub">${sv.rdv ? `RDV : ${fmtDateTime(sv.rdv)}` : (sv.dernier ? `Dernier : ${fmtDate(sv.dernier)}` : "Jamais renseigné")}</div>
                  </div>
                  <span class="pill" style="color:${meta.color};background:${meta.bg}">${meta.label}</span>
                </div>`;
            }).join("")}
          </div>
        </section>
      </div>
    `;

    return this._renderAlertes() + kpis + medsBlock + bottomGrid;
  }

  _renderMedCard(m, compact = false) {
    const ok = m.disponible;
    const pct = Math.min(100, Math.round((m.prises_24h / Math.max(1, m.max_24h)) * 100));
    return `
      <div class="med-card ${ok ? "med-ok" : "med-wait"}">
        <div class="med-top">
          <div>
            <div class="med-name">${esc(m.nom)}</div>
            <div class="med-sub">${esc(m.substance)} · min ${m.intervalle_h}h · max ${m.max_24h}/24h</div>
          </div>
          <span class="pill ${ok ? "pill-ok" : "pill-wait"}">${ok ? "✓ Disponible" : fmtCountdown(m.prochaine)}</span>
        </div>
        <div class="progress-wrap">
          <div class="progress-bar"><div class="progress-fill" style="width:${pct}%;background:${pct >= 100 ? "#ef4444" : "#0ea5e9"}"></div></div>
          <span class="progress-txt">${m.prises_24h} / ${m.max_24h} prises (24h)</span>
        </div>
        ${!ok ? `<div class="wait-hint">${m.bloque_motif ? `${esc(m.bloque_motif)} · ` : ""}Autorisé à partir du ${fmtDateTime(m.prochaine)}</div>` : ""}
        <div class="med-actions">
          <button class="btn btn-sm ${ok ? "btn-success" : "btn-disabled"}" data-action="give-now" data-med="${esc(m.nom)}" data-dose="${esc(m.dose_defaut)}">
            ${ok ? `✓ Donner${m.dose_defaut ? ` (${esc(m.dose_defaut)})` : ""}` : "Bloqué (délai)"}
          </button>
          <button class="btn btn-sm btn-soft" data-action="open-prise" data-med="${esc(m.nom)}" data-dose="${esc(m.dose_defaut)}">Autre heure / dose</button>
          ${!compact ? `
            ${m.cis ? `<a class="icon-btn-sm" href="https://base-donnees-publique.medicaments.gouv.fr/affichageDoc.php?specid=${esc(m.cis)}&typedoc=N" target="_blank" rel="noopener" title="Notice officielle BDPM" style="text-decoration:none">📄</a>` : ""}
            <button class="icon-btn-sm" data-action="edit-med" data-sid="${esc(m.subentry_id)}" title="Modifier">✎</button>
            <button class="icon-btn-sm danger" data-action="del-med" data-sid="${esc(m.subentry_id)}" data-nom="${esc(m.nom)}" title="Supprimer">✕</button>
          ` : ""}
        </div>
      </div>
    `;
  }

  _renderMeds() {
    const s = this._state;
    const alts = s.alternances || [];
    return `
      ${this._renderAlertes()}
      <section class="card">
        <div class="card-head">
          <h2>💊 Médicaments configurés</h2>
          <button class="btn btn-primary btn-sm" data-action="open-add-med">+ Ajouter un médicament</button>
        </div>
        ${s.medicaments.length === 0 ? `<div class="empty">Aucun médicament. Cliquez sur "+ Ajouter un médicament" avec l'ordonnance.</div>` : `
          <div class="med-grid">
            ${s.medicaments.map((m) => this._renderMedCard(m, false)).join("")}
          </div>
        `}
      </section>
      <section class="card">
        <div class="card-head">
          <h2>🔄 Règles d'alternance entre molécules</h2>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            ${!alts.length ? `<button class="btn btn-sm btn-soft" data-action="quick-alt-para-ibu">+ Paracétamol ↔ Ibuprofène (3 h)</button>` : ""}
            <button class="btn btn-sm btn-primary" data-action="open-alt">+ Nouvelle règle</button>
          </div>
        </div>
        ${!alts.length ? `<div class="empty">Aucune règle d'alternance. Ajoutez par ex. <strong>paracétamol ↔ ibuprofène (3 h)</strong> si votre médecin a prescrit une alternance.</div>` : `
          <div class="list">
            ${alts.map((a) => `
              <div class="list-row">
                <div>
                  <div class="row-title">${esc(a.substance_a)} ↔ ${esc(a.substance_b)}</div>
                  <div class="row-sub">Espacement minimal : <strong>${a.espacement_h} h</strong> entre les deux molécules</div>
                </div>
                <button class="icon-btn-sm danger" data-action="del-alt" data-id="${esc(a.id)}" title="Supprimer">✕</button>
              </div>
            `).join("")}
          </div>
        `}
      </section>
      <section class="card">
        <div class="card-head"><h2>🕒 Historique des prises</h2></div>
        ${s.prises.length === 0 ? `<div class="empty">Aucune prise enregistrée.</div>` : `
          <div class="list">
            ${s.prises.map((p) => `
              <div class="list-row ${p.annulee ? "muted-row" : ""}">
                <div>
                  <div class="row-title">${esc(p.medicament)} · <strong>${esc(p.dose)}</strong> ${p.annulee ? `<span class="pill pill-muted">Annulée</span>` : ""}</div>
                  <div class="row-sub">${fmtDateTime(p.quand)} · ${(p.substances || []).map(esc).join(", ")}</div>
                </div>
                ${!p.annulee ? `<button class="btn btn-sm btn-danger-soft" data-action="cancel-prise" data-id="${esc(p.id)}" data-med="${esc(p.medicament)}">Annuler</button>` : ""}
              </div>
            `).join("")}
          </div>
        `}
      </section>
    `;
  }

  _renderFever() {
    const s = this._state;
    const pts = [...s.temperatures].reverse().slice(-24).map((t) => ({
      v: t.temperature,
      label: new Date(t.quand).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" }) + " " + new Date(t.quand).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }),
    }));
    const tl = s.timeline || [];
    return `
      ${this._renderAlertes()}
      <section class="card">
        <div class="card-head">
          <h2>🌡️ Évolution de la température</h2>
          <button class="btn btn-primary btn-sm" data-action="open-temp">+ Nouvelle mesure</button>
        </div>
        ${renderSvgChart(pts, { color: "#f97316", unit: "°C", refLine: 38.0, minVal: 36.2, maxVal: 39.5 })}
      </section>
      <section class="card">
        <div class="card-head"><h2>🕒 Chronologie combinée (Fièvre & Prises)</h2></div>
        ${!tl.length ? `<div class="empty">Aucun événement récent.</div>` : `
          <div class="list">
            ${tl.map((ev) => `
              <div class="list-row">
                <div>
                  <div class="row-title">
                    ${ev.kind === "temp"
                      ? `<span class="temp-badge ${ev.temperature >= 38.5 ? "temp-high" : (ev.temperature >= 38.0 ? "temp-mid" : "temp-ok")}">🌡️ ${esc(ev.title)}</span>`
                      : `<span class="pill pill-ok">💊 ${esc(ev.title)}</span>`}
                    <span class="row-sub" style="margin:0">${fmtDateTime(ev.quand)}</span>
                  </div>
                  ${ev.sub ? `<div class="row-sub">${esc(ev.sub)}</div>` : ""}
                </div>
              </div>
            `).join("")}
          </div>
        `}
      </section>
      <section class="card">
        <div class="card-head"><h2>📋 Journal Fièvre & Symptômes</h2></div>
        ${s.temperatures.length === 0 ? `<div class="empty">Aucune température enregistrée.</div>` : `
          <div class="list">
            ${s.temperatures.map((t) => `
              <div class="list-row">
                <div>
                  <div class="row-title">
                    <span class="temp-badge ${t.temperature >= 38.5 ? "temp-high" : (t.temperature >= 38.0 ? "temp-mid" : "temp-ok")}">${t.temperature.toFixed(1)} °C</span>
                    <span>${fmtDateTime(t.quand)}</span>
                  </div>
                  <div class="row-sub">
                    ${(t.symptomes || []).map((sy) => `<span class="chip-mini">${esc(sy)}</span>`).join(" ")}
                    ${t.note ? `<span>${esc(t.note)}</span>` : ""}
                  </div>
                </div>
                <button class="icon-btn-sm danger" data-action="del-temp" data-id="${esc(t.id)}" title="Supprimer">✕</button>
              </div>
            `).join("")}
          </div>
        `}
      </section>
    `;
  }

  _renderGrowth() {
    const s = this._state;
    const { poids, taille, imc, oms_poids, oms_taille } = s.synthese_croissance;
    const sortedAsc = [...s.mesures].reverse();
    const poidsItems = sortedAsc.filter((m) => m.poids != null);
    const tailleItems = sortedAsc.filter((m) => m.taille != null);
    const poidsPts = poidsItems.map((m) => ({ v: m.poids, label: fmtDate(m.date) }));
    const taillePts = tailleItems.map((m) => ({ v: m.taille, label: fmtDate(m.date) }));
    const poidsBand = poidsItems.every((m) => m.oms_poids) ? poidsItems.map((m) => m.oms_poids) : null;
    const tailleBand = tailleItems.every((m) => m.oms_taille) ? tailleItems.map((m) => m.oms_taille) : null;

    return `
      <section class="kpi-grid three">
        <div class="kpi-card">
          <div class="kpi-label">Poids actuel</div>
          <div class="kpi-value">${poids != null ? `${poids} kg` : "—"}</div>
          ${oms_poids ? `<div class="kpi-sub">Repère OMS (P3–P50–P97) : ${oms_poids[0]} · ${oms_poids[1]} · ${oms_poids[2]} kg</div>` : ""}
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Taille actuelle</div>
          <div class="kpi-value">${taille != null ? `${taille} cm` : "—"}</div>
          ${oms_taille ? `<div class="kpi-sub">Repère OMS (P3–P50–P97) : ${oms_taille[0]} · ${oms_taille[1]} · ${oms_taille[2]} cm</div>` : ""}
        </div>
        <div class="kpi-card">
          <div class="kpi-label">IMC calculé</div>
          <div class="kpi-value">${imc != null ? `${imc} kg/m²` : "—"}</div>
          <div class="kpi-sub">Courbe OMS : ${(s.profil?.sexe || "M") === "F" ? "Fille" : "Garçon"}</div>
        </div>
      </section>
      <div class="two-col">
        <section class="card">
          <div class="card-head"><h2>⚖️ Courbe de poids (kg) · bande OMS P3–P97</h2></div>
          ${renderSvgChart(poidsPts, { color: "#0ea5e9", unit: " kg", band: poidsBand })}
        </section>
        <section class="card">
          <div class="card-head"><h2>📏 Courbe de taille (cm) · bande OMS P3–P97</h2></div>
          ${renderSvgChart(taillePts, { color: "#10b981", unit: " cm", band: tailleBand })}
        </section>
      </div>
      <section class="card">
        <div class="card-head">
          <h2>📈 Mesures enregistrées${s.profil?.capteur_poids ? ` <span class="chip-mini" title="Synchronisation automatique active">⚖️ ${esc(s.profil.capteur_poids)}</span>` : ""}</h2>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            ${s.profil?.capteur_poids ? `
              <button class="btn btn-soft btn-sm" data-action="sync-poids" title="Lire le poids actuel de la balance">↻ Sync balance</button>
              <button class="btn btn-soft btn-sm" data-action="import-poids-hist" title="Importer la courbe de poids depuis l'historique HA">📥 Importer historique</button>
            ` : ""}
            <button class="btn btn-primary btn-sm" data-action="open-mesure">+ Ajouter une mesure</button>
          </div>
        </div>
        ${s.mesures.length === 0 ? `<div class="empty">Aucune mesure enregistrée.</div>` : `
          <div class="list">
            ${s.mesures.map((m) => `
              <div class="list-row">
                <div>
                  <div class="row-title">${fmtDate(m.date)} ${m.source === "balance" ? `<span class="chip-mini">⚖️ balance</span>` : ""}</div>
                  <div class="row-sub">
                    ${m.poids != null ? `Poids : <strong>${m.poids} kg</strong>` : ""}
                    ${m.poids != null && m.taille != null ? " · " : ""}
                    ${m.taille != null ? `Taille : <strong>${m.taille} cm</strong>` : ""}
                  </div>
                </div>
                <button class="icon-btn-sm danger" data-action="del-mesure" data-id="${esc(m.id)}" title="Supprimer">✕</button>
              </div>
            `).join("")}
          </div>
        `}
      </section>
    `;
  }

  _renderCare() {
    const s = this._state;
    return `
      <section class="card">
        <div class="card-head"><h2>🩺 Suivis médicaux & Rendez-vous</h2></div>
        <div class="suivi-grid">
          ${s.suivis.map((sv) => {
            const meta = STATUT_META[sv.statut] || STATUT_META.a_prevoir;
            return `
              <div class="suivi-card">
                <div class="med-top">
                  <div class="med-name">${esc(sv.nom)}</div>
                  <span class="pill" style="color:${meta.color};background:${meta.bg}">${meta.label}</span>
                </div>
                <div class="row-sub" style="margin:6px 0">
                  ${sv.rdv ? `📅 RDV : <strong>${fmtDateTime(sv.rdv)}</strong>${sv.praticien ? ` (${esc(sv.praticien)})` : ""}` : "Aucun RDV planifié"}
                  <br/>Dernier : ${sv.dernier ? fmtDate(sv.dernier) : "—"} · Périodicité : ${sv.mois ? `tous les ${sv.mois} mois` : "libre"}
                </div>
                <div class="med-actions">
                  <button class="btn btn-sm btn-soft" data-action="open-rdv" data-suivi="${esc(sv.key)}">📅 RDV</button>
                  <button class="btn btn-sm btn-success" data-action="open-fait" data-suivi="${esc(sv.key)}">✓ Fait</button>
                  ${sv.rdv ? `<button class="btn btn-sm btn-danger-soft" data-action="cancel-rdv" data-suivi="${esc(sv.key)}">Annuler RDV</button>` : ""}
                  <button class="icon-btn-sm" data-action="open-regler" data-suivi="${esc(sv.key)}" data-mois="${sv.mois}" data-avance="${sv.avance}" title="Périodicité">⚙</button>
                </div>
              </div>`;
          }).join("")}
        </div>
      </section>

      <section class="card">
        <div class="card-head">
          <h2>💉 Calendrier vaccinal (repère FR — à vérifier avec le médecin)</h2>
          <div style="display:flex;gap:8px">
            <button class="btn btn-sm btn-soft" data-action="open-csv">Importer CSV</button>
            <button class="btn btn-sm btn-primary" data-action="open-vaccin">+ Ajouter un vaccin</button>
          </div>
        </div>
        <div class="list">
          ${s.calendrier_vaccinal.map((v) => {
            const meta = STATUT_META[v.statut] || STATUT_META.a_venir;
            return `
              <div class="list-row">
                <div>
                  <div class="row-title">${esc(v.nom)}</div>
                  <div class="row-sub">Cible : ${fmtDate(v.date_cible)} · ${v.doses_faites}/${v.doses_requises} dose(s)</div>
                </div>
                <span class="pill" style="color:${meta.color};background:${meta.bg}">${meta.label}</span>
              </div>`;
          }).join("")}
        </div>
      </section>

      <section class="card">
        <div class="card-head"><h2>📜 Vaccins enregistrés (${s.vaccins.length})</h2></div>
        ${s.vaccins.length === 0 ? `<div class="empty">Aucun vaccin enregistré pour l'instant.</div>` : `
          <div class="list">
            ${s.vaccins.map((v) => `
              <div class="list-row">
                <div>
                  <div class="row-title">${esc(v.nom)} ${v.dose ? `· Dose ${esc(v.dose)}` : ""}</div>
                  <div class="row-sub">${fmtDate(v.date)} · ${(v.maladies || []).map(esc).join(", ")}${v.lot ? ` · Lot ${esc(v.lot)}` : ""}${v.praticien ? ` · ${esc(v.praticien)}` : ""}</div>
                </div>
                <button class="icon-btn-sm danger" data-action="del-vaccin" data-id="${esc(v.id)}" title="Supprimer">✕</button>
              </div>
            `).join("")}
          </div>
        `}
      </section>
    `;
  }

  _renderModal() {
    if (!this._modal) return "";
    const { type, payload } = this._modal;
    let title = "", body = "";

    if (type === "add-med" || type === "edit-med") {
      const m = payload.med || {};
      title = type === "edit-med" ? `Modifier ${esc(m.nom)}` : "Nouveau médicament (base BDPM / ANSM)";
      const bdpmBox = type === "add-med" ? `
        <div class="bdpm-box">
          <div class="bdpm-row">
            <input type="text" id="bdpm-input" value="${esc(this._bdpmQuery)}" placeholder="Rechercher un médicament (ex: Doliprane, Advil, Amoxicilline...)" />
            <button type="button" class="btn btn-sm btn-primary" data-action="bdpm-search">${this._bdpmLoading ? "..." : "🔍 Chercher"}</button>
          </div>
          ${this._bdpmResults.length ? `
            <div class="bdpm-list">
              ${this._bdpmResults.map((r, idx) => `
                <button type="button" class="bdpm-item" data-bdpm-idx="${idx}">
                  <div class="bdpm-name">${esc(r.nom)}</div>
                  <div class="bdpm-sub">${esc(r.substance || "Substance non précisée")}${r.forme ? ` · ${esc(r.forme)}` : ""}${!r.commercialise ? " · (non commercialisé)" : ""}</div>
                </button>
              `).join("")}
            </div>
          ` : (this._bdpmQuery && !this._bdpmLoading ? `<div class="bdpm-empty">Aucun résultat BDPM pour « ${esc(this._bdpmQuery)} »</div>` : "")}
        </div>
      ` : "";
      body = `
        ${bdpmBox}
        <form data-form="${type}">
          ${type === "edit-med" ? `<input type="hidden" name="subentry_id" value="${esc(m.subentry_id)}"/>` : ""}
          <input type="hidden" name="cis" value="${esc(m.cis || "")}"/>
          <label>Nom du médicament<input required name="nom" value="${esc(m.nom || "")}" placeholder="ex: Doliprane sirop"/></label>
          <label>Substance(s) active(s) (séparées par virgules)<input required name="substance" value="${esc(m.substance || "")}" placeholder="ex: paracétamol"/></label>
          <div class="form-row">
            <label>Intervalle min (heures)<input required type="number" step="0.5" min="1" max="48" name="intervalle_h" value="${m.intervalle_h ?? ""}" placeholder="6"/></label>
            <label>Max prises / 24h<input required type="number" step="1" min="1" max="12" name="max_24h" value="${m.max_24h ?? ""}" placeholder="4"/></label>
          </div>
          <label>Dose habituelle (optionnel, pour le bouton 1-clic)<input name="dose_defaut" value="${esc(m.dose_defaut || "")}" placeholder="ex: 1 pipette poids"/></label>
          <div class="modal-actions">
            <button type="button" class="btn btn-soft" data-action="close-modal">Annuler</button>
            <button type="submit" class="btn btn-primary">Enregistrer</button>
          </div>
        </form>`;
    } else if (type === "prise") {
      title = `Prise de ${esc(payload.med)}`;
      body = `
        <form data-form="prise">
          <input type="hidden" name="medicament" value="${esc(payload.med)}"/>
          <label>Dose administrée<input required name="dose" value="${esc(payload.dose || "")}" placeholder="ex: 1 pipette, 250 mg..."/></label>
          <label>Date / heure (laisser vide = maintenant, contrôlé par le garde-fou)<input type="datetime-local" name="quand"/></label>
          <div class="modal-actions">
            <button type="button" class="btn btn-soft" data-action="close-modal">Annuler</button>
            <button type="submit" class="btn btn-primary">Valider la prise</button>
          </div>
        </form>`;
    } else if (type === "temp") {
      title = "Enregistrer une température";
      body = `
        <form data-form="temp">
          <div class="form-row">
            <label>Température (°C)<input required type="number" step="0.1" min="34" max="43" name="temperature" value="38.0"/></label>
            <label>Quand<input type="datetime-local" name="quand" value="${localDatetimeInputValue()}"/></label>
          </div>
          <div class="chips-label">Symptômes (optionnel)</div>
          <div class="chips-wrap">
            ${SYMPTOMES_PRESETS.map((sy) => `<button type="button" class="chip-btn ${this._selectedSymptomes.has(sy) ? "selected" : ""}" data-sym="${esc(sy)}">${esc(sy)}</button>`).join("")}
          </div>
          <label>Note<input name="note" placeholder="ex: avant Doliprane, frissons..."/></label>
          <div class="modal-actions">
            <button type="button" class="btn btn-soft" data-action="close-modal">Annuler</button>
            <button type="submit" class="btn btn-primary">Enregistrer</button>
          </div>
        </form>`;
    } else if (type === "mesure") {
      title = "Ajouter une mesure de croissance";
      body = `
        <form data-form="mesure">
          <label>Date<input type="date" name="date" value="${todayDateInputValue()}"/></label>
          <div class="form-row">
            <label>Poids (kg)<input type="number" step="0.1" min="1" max="150" name="poids" placeholder="ex: 24.5"/></label>
            <label>Taille (cm)<input type="number" step="0.5" min="30" max="220" name="taille" placeholder="ex: 122"/></label>
          </div>
          <div class="modal-actions">
            <button type="button" class="btn btn-soft" data-action="close-modal">Annuler</button>
            <button type="submit" class="btn btn-primary">Enregistrer</button>
          </div>
        </form>`;
    } else if (type === "rdv") {
      title = "Planifier un rendez-vous";
      body = `
        <form data-form="rdv">
          <input type="hidden" name="suivi" value="${esc(payload.suivi)}"/>
          <label>Date et heure<input required type="datetime-local" name="quand" value="${localDatetimeInputValue()}"/></label>
          <label>Praticien / lieu<input name="praticien" placeholder="Dr ..."/></label>
          <div class="modal-actions">
            <button type="button" class="btn btn-soft" data-action="close-modal">Annuler</button>
            <button type="submit" class="btn btn-primary">Planifier</button>
          </div>
        </form>`;
    } else if (type === "fait") {
      title = "Marquer le suivi effectué";
      body = `
        <form data-form="fait">
          <input type="hidden" name="suivi" value="${esc(payload.suivi)}"/>
          <label>Date<input type="date" name="date" value="${todayDateInputValue()}"/></label>
          <label>Praticien<input name="praticien" placeholder="Dr ..."/></label>
          <label>Note / compte-rendu<textarea name="note" rows="3" placeholder="RAS, prochaine visite..."></textarea></label>
          <div class="modal-actions">
            <button type="button" class="btn btn-soft" data-action="close-modal">Annuler</button>
            <button type="submit" class="btn btn-primary">Valider</button>
          </div>
        </form>`;
    } else if (type === "regler") {
      title = "Régler la périodicité";
      body = `
        <form data-form="regler">
          <input type="hidden" name="suivi" value="${esc(payload.suivi)}"/>
          <div class="form-row">
            <label>Périodicité (mois, 0 = libre)<input required type="number" min="0" max="60" name="mois" value="${payload.mois ?? 12}"/></label>
            <label>Anticipation (mois)<input required type="number" min="0" max="12" name="avance" value="${payload.avance ?? 2}"/></label>
          </div>
          <div class="modal-actions">
            <button type="button" class="btn btn-soft" data-action="close-modal">Annuler</button>
            <button type="submit" class="btn btn-primary">Enregistrer</button>
          </div>
        </form>`;
    } else if (type === "vaccin") {
      title = "Ajouter un vaccin";
      body = `
        <form data-form="vaccin">
          <div class="form-row">
            <label>Date<input required type="date" name="date" value="${todayDateInputValue()}"/></label>
            <label>Nom du vaccin<input required name="nom" placeholder="ex: Boostrixtetra"/></label>
          </div>
          <label>Maladies (séparées par , ou |)<input required name="maladies" placeholder="ex: diphtérie, tétanos, coqueluche"/></label>
          <div class="form-row">
            <label>Dose<input name="dose" placeholder="1"/></label>
            <label>Lot<input name="lot"/></label>
          </div>
          <label>Praticien<input name="praticien"/></label>
          <div class="modal-actions">
            <button type="button" class="btn btn-soft" data-action="close-modal">Annuler</button>
            <button type="submit" class="btn btn-primary">Enregistrer</button>
          </div>
        </form>`;
    } else if (type === "profil") {
      const p = this._state?.profil || {};
      title = `Profil médical de ${esc(this._state?.prenom || "")}`;
      body = `
        <form data-form="profil">
          <div class="form-row">
            <label>Sexe (courbes OMS)
              <select name="sexe" style="background:var(--primary-background-color,#0f172a);color:inherit;border:1px solid var(--divider-color,rgba(148,163,184,0.28));border-radius:10px;padding:9px 11px;font-size:14px">
                <option value="M" ${(p.sexe || "M") === "M" ? "selected" : ""}>Garçon</option>
                <option value="F" ${p.sexe === "F" ? "selected" : ""}>Fille</option>
              </select>
            </label>
            <label>Groupe sanguin<input name="groupe_sanguin" value="${esc(p.groupe_sanguin || "")}" placeholder="ex: A+, O-..."/></label>
          </div>
          <label>Allergies connues<input name="allergies" value="${esc(p.allergies || "")}" placeholder="ex: Pénicilline, arachides (laisser vide si aucune)"/></label>
          <div class="form-row">
            <label>Pédiatre / Médecin<input name="medecin" value="${esc(p.medecin || "")}" placeholder="Dr ..."/></label>
            <label>Téléphone<input name="telephone_medecin" value="${esc(p.telephone_medecin || "")}" placeholder="01 ..."/></label>
          </div>
          <div class="form-row">
            <label>Capteur balance (poids HA)<input name="capteur_poids" value="${esc(p.capteur_poids || "")}" placeholder="ex: sensor.nael_weight"/></label>
            <label>Lien ordonnances (Paperless...)<input name="url_documents" value="${esc(p.url_documents || "")}" placeholder="ex: http://10.0.0.146:8000"/></label>
          </div>
          <label>Notes médicales / antécédents<textarea name="notes" rows="2" placeholder="Asthme, lunettes, remarques...">${esc(p.notes || "")}</textarea></label>
          <div class="modal-actions">
            <button type="button" class="btn btn-soft" data-action="close-modal">Annuler</button>
            <button type="submit" class="btn btn-primary">Enregistrer</button>
          </div>
        </form>`;
    } else if (type === "alt") {
      title = "Règle d'alternance entre molécules";
      body = `
        <form data-form="alt">
          <label>Substance active 1<input required name="substance_a" value="paracétamol" placeholder="ex: paracétamol"/></label>
          <label>Substance active 2<input required name="substance_b" value="ibuprofène" placeholder="ex: ibuprofène"/></label>
          <label>Espacement minimal (heures, selon l'ordonnance)<input required type="number" step="0.5" min="0.5" max="24" name="espacement_h" value="3"/></label>
          <div class="modal-actions">
            <button type="button" class="btn btn-soft" data-action="close-modal">Annuler</button>
            <button type="submit" class="btn btn-primary">Enregistrer</button>
          </div>
        </form>`;
    } else if (type === "csv") {
      title = "Importer des vaccins (CSV)";
      body = `
        <form data-form="csv">
          <label>Contenu CSV (séparateur ;)
            <textarea required name="csv" rows="6" placeholder="date;nom;maladies;dose;lot;praticien;commentaire&#10;2023-05-02;Infanrix;diphtérie|tétanos|coqueluche;1;;;"></textarea>
          </label>
          <div class="modal-actions">
            <button type="button" class="btn btn-soft" data-action="close-modal">Annuler</button>
            <button type="submit" class="btn btn-primary">Importer</button>
          </div>
        </form>`;
    }

    return `
      <div class="modal-backdrop" data-action="close-modal-bg">
        <div class="modal">
          <div class="modal-head">
            <h3>${title}</h3>
            <button class="icon-btn-sm" data-action="close-modal">✕</button>
          </div>
          ${body}
        </div>
      </div>`;
  }

  _render() {
    const content = this._loading
      ? `<div class="center-msg">Chargement du carnet de santé…</div>`
      : !this._state
        ? `<div class="center-msg">Aucun carnet configuré.<br/>Ajoutez l'intégration <strong>Carnet de santé</strong> dans <em>Paramètres → Appareils et services</em>.</div>`
        : this._tab === "overview" ? this._renderOverview()
        : this._tab === "meds" ? this._renderMeds()
        : this._tab === "fever" ? this._renderFever()
        : this._tab === "growth" ? this._renderGrowth()
        : this._renderCare();

    this.shadowRoot.innerHTML = `
      <style>
        :host {
          display: block;
          min-height: 100vh;
          background: var(--primary-background-color, #0f172a);
          color: var(--primary-text-color, #f1f5f9);
          font-family: var(--paper-font-body1_-_font-family, system-ui, -apple-system, sans-serif);
          box-sizing: border-box;
        }
        * { box-sizing: border-box; }
        .wrap { max-width: 1180px; margin: 0 auto; padding: 16px 20px 48px; }
        .topbar {
          display: flex; flex-wrap: wrap; gap: 14px; align-items: center; justify-content: space-between;
          padding: 16px 20px; border-radius: 20px;
          background: linear-gradient(135deg, rgba(14,165,233,0.16), rgba(16,185,129,0.12));
          border: 1px solid var(--divider-color, rgba(148,163,184,0.18));
          margin-bottom: 16px;
        }
        .topbar-left { display: flex; align-items: center; gap: 14px; }
        .avatar {
          width: 46px; height: 46px; border-radius: 15px; display: grid; place-items: center;
          background: linear-gradient(135deg, #0ea5e9, #10b981); color: #fff; font-weight: 700; font-size: 20px;
          box-shadow: 0 6px 18px rgba(14,165,233,0.28); flex-shrink: 0;
        }
        .title-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
        h1 { margin: 0; font-size: 20px; font-weight: 700; }
        h2 { margin: 0; font-size: 16px; font-weight: 650; }
        h3 { margin: 0; font-size: 17px; font-weight: 650; }
        .subtitle { font-size: 13px; color: var(--secondary-text-color, #94a3b8); margin-top: 3px; display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
        .age-pill {
          font-size: 12px; font-weight: 600; padding: 3px 10px; border-radius: 999px;
          background: rgba(14,165,233,0.18); color: #38bdf8;
        }
        .badge { font-size: 11px; font-weight: 600; padding: 2px 8px; border-radius: 999px; }
        .badge-red { background: rgba(239,68,68,0.18); color: #f87171; }
        .badge-amber { background: rgba(245,158,11,0.18); color: #fbbf24; }
        .topbar-actions { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
        .child-select {
          background: var(--card-background-color, #1e293b); color: inherit; border: 1px solid var(--divider-color, rgba(148,163,184,0.3));
          border-radius: 10px; padding: 6px 10px; font-size: 16px; font-weight: 700;
        }
        .tabs {
          display: flex; gap: 6px; overflow-x: auto; padding-bottom: 6px; margin-bottom: 16px;
        }
        .tab {
          background: var(--card-background-color, rgba(30,41,59,0.7)); color: var(--secondary-text-color, #94a3b8);
          border: 1px solid var(--divider-color, rgba(148,163,184,0.16));
          padding: 9px 15px; border-radius: 12px; cursor: pointer; font-size: 13px; font-weight: 600; white-space: nowrap;
          transition: all 0.15s ease;
        }
        .tab.active {
          background: linear-gradient(135deg, #0ea5e9, #0284c7); color: #fff; border-color: transparent;
          box-shadow: 0 4px 12px rgba(14,165,233,0.28);
        }
        .kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 12px; margin-bottom: 16px; }
        .kpi-grid.three { grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); }
        .kpi-card {
          background: var(--card-background-color, #1e293b);
          border: 1px solid var(--divider-color, rgba(148,163,184,0.16));
          border-radius: 16px; padding: 15px 16px;
        }
        .kpi-card.kpi-alert { border-color: rgba(239,68,68,0.55); background: linear-gradient(135deg, rgba(239,68,68,0.12), var(--card-background-color, #1e293b)); }
        .kpi-label { font-size: 12px; color: var(--secondary-text-color, #94a3b8); text-transform: uppercase; letter-spacing: 0.4px; }
        .kpi-value { font-size: 24px; font-weight: 700; margin: 6px 0 3px; }
        .kpi-value.small { font-size: 17px; }
        .kpi-sep { opacity: 0.4; }
        .kpi-sub { font-size: 12px; color: var(--secondary-text-color, #94a3b8); }
        .card {
          background: var(--card-background-color, #1e293b);
          border: 1px solid var(--divider-color, rgba(148,163,184,0.16));
          border-radius: 18px; padding: 18px; margin-bottom: 16px;
        }
        .card-head { display: flex; justify-content: space-between; align-items: center; gap: 10px; margin-bottom: 14px; flex-wrap: wrap; }
        .two-col { display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap: 16px; }
        .med-grid, .suivi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(290px, 1fr)); gap: 12px; }
        .med-card, .suivi-card {
          border-radius: 14px; padding: 14px;
          background: rgba(148,163,184,0.06);
          border: 1px solid var(--divider-color, rgba(148,163,184,0.18));
        }
        .med-card.med-ok { border-left: 4px solid #10b981; }
        .med-card.med-wait { border-left: 4px solid #f59e0b; }
        .med-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; }
        .med-name { font-weight: 700; font-size: 15px; }
        .med-sub { font-size: 12px; color: var(--secondary-text-color, #94a3b8); margin-top: 2px; }
        .progress-wrap { display: flex; align-items: center; gap: 10px; margin: 10px 0 6px; }
        .progress-bar { flex: 1; height: 6px; border-radius: 99px; background: rgba(148,163,184,0.2); overflow: hidden; }
        .progress-fill { height: 100%; border-radius: 99px; transition: width 0.25s ease; }
        .progress-txt { font-size: 11px; color: var(--secondary-text-color, #94a3b8); white-space: nowrap; }
        .wait-hint { font-size: 12px; color: #f59e0b; margin-bottom: 8px; }
        .med-actions { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 10px; align-items: center; }
        .pill { font-size: 11px; font-weight: 700; padding: 4px 9px; border-radius: 999px; white-space: nowrap; }
        .pill-ok { background: rgba(16,185,129,0.16); color: #10b981; }
        .pill-wait { background: rgba(245,158,11,0.16); color: #f59e0b; }
        .pill-muted { background: rgba(148,163,184,0.2); color: var(--secondary-text-color, #94a3b8); }
        .btn {
          border: none; border-radius: 10px; padding: 9px 14px; font-size: 13px; font-weight: 600;
          cursor: pointer; transition: opacity 0.15s, transform 0.1s;
        }
        .btn:active { transform: scale(0.98); }
        .btn-sm { padding: 6px 11px; font-size: 12px; }
        .btn-primary { background: linear-gradient(135deg, #0ea5e9, #0284c7); color: #fff; }
        .btn-success { background: #10b981; color: #fff; }
        .btn-soft { background: rgba(148,163,184,0.16); color: var(--primary-text-color, #f1f5f9); }
        .btn-danger-soft { background: rgba(239,68,68,0.14); color: #ef4444; }
        .btn-disabled { background: rgba(148,163,184,0.14); color: var(--secondary-text-color, #94a3b8); cursor: not-allowed; }
        .icon-btn, .icon-btn-sm {
          border: 1px solid var(--divider-color, rgba(148,163,184,0.22));
          background: rgba(148,163,184,0.1); color: inherit; border-radius: 10px; cursor: pointer;
          width: 36px; height: 36px; display: grid; place-items: center; font-size: 16px;
        }
        .icon-btn-sm { width: 28px; height: 28px; font-size: 13px; border-radius: 8px; }
        .icon-btn-sm.danger { color: #ef4444; border-color: rgba(239,68,68,0.28); }
        .list { display: flex; flex-direction: column; gap: 8px; }
        .list-row {
          display: flex; justify-content: space-between; align-items: center; gap: 12px;
          padding: 10px 12px; border-radius: 12px; background: rgba(148,163,184,0.06);
        }
        .muted-row { opacity: 0.55; }
        .row-title { font-weight: 600; font-size: 14px; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
        .row-sub { font-size: 12px; color: var(--secondary-text-color, #94a3b8); margin-top: 2px; line-height: 1.45; }
        .temp-badge { font-weight: 700; padding: 2px 8px; border-radius: 8px; font-size: 13px; }
        .temp-ok { background: rgba(16,185,129,0.16); color: #10b981; }
        .temp-mid { background: rgba(245,158,11,0.18); color: #f59e0b; }
        .temp-high { background: rgba(239,68,68,0.2); color: #ef4444; }
        .chip-mini {
          display: inline-block; font-size: 11px; padding: 2px 7px; border-radius: 999px;
          background: rgba(14,165,233,0.14); color: #38bdf8; margin-right: 4px;
        }
        .chart-svg { width: 100%; height: auto; display: block; }
        .empty, .empty-chart, .center-msg {
          text-align: center; padding: 26px 14px; color: var(--secondary-text-color, #94a3b8); font-size: 13px;
        }
        .modal-backdrop {
          position: fixed; inset: 0; background: rgba(2,6,23,0.65); backdrop-filter: blur(4px);
          display: grid; place-items: center; padding: 16px; z-index: 99;
        }
        .modal {
          width: 100%; max-width: 460px; background: var(--card-background-color, #1e293b);
          border: 1px solid var(--divider-color, rgba(148,163,184,0.25));
          border-radius: 20px; padding: 20px; box-shadow: 0 24px 60px rgba(0,0,0,0.45);
        }
        .modal-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 14px; }
        form { display: flex; flex-direction: column; gap: 12px; }
        label { display: flex; flex-direction: column; gap: 5px; font-size: 12px; font-weight: 600; color: var(--secondary-text-color, #94a3b8); }
        input, textarea {
          background: var(--primary-background-color, #0f172a); color: var(--primary-text-color, #f1f5f9);
          border: 1px solid var(--divider-color, rgba(148,163,184,0.28)); border-radius: 10px;
          padding: 9px 11px; font-size: 14px; font-family: inherit;
        }
        .form-row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
        .chips-label { font-size: 12px; font-weight: 600; color: var(--secondary-text-color, #94a3b8); }
        .chips-wrap { display: flex; flex-wrap: wrap; gap: 6px; }
        .chip-btn {
          border: 1px solid var(--divider-color, rgba(148,163,184,0.28)); background: transparent; color: inherit;
          padding: 5px 10px; border-radius: 999px; font-size: 12px; cursor: pointer;
        }
        .chip-btn.selected { background: #0ea5e9; color: #fff; border-color: #0ea5e9; }
        .modal-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 6px; }
        .bdpm-box {
          margin-bottom: 14px; padding: 10px; border-radius: 12px;
          background: rgba(14,165,233,0.08); border: 1px solid rgba(14,165,233,0.25);
        }
        .bdpm-row { display: flex; gap: 8px; }
        .bdpm-row input { flex: 1; }
        .bdpm-list {
          max-height: 185px; overflow-y: auto; margin-top: 8px;
          display: flex; flex-direction: column; gap: 5px;
        }
        .bdpm-item {
          text-align: left; border: 1px solid var(--divider-color, rgba(148,163,184,0.2));
          background: var(--card-background-color, #1e293b); color: inherit;
          border-radius: 10px; padding: 8px 10px; cursor: pointer;
        }
        .bdpm-item:hover { border-color: #0ea5e9; }
        .bdpm-name { font-size: 13px; font-weight: 600; }
        .bdpm-sub { font-size: 11px; color: var(--secondary-text-color, #94a3b8); margin-top: 2px; }
        .bdpm-empty { font-size: 12px; color: var(--secondary-text-color, #94a3b8); margin-top: 8px; text-align: center; }
        .alerts-wrap { display: flex; flex-direction: column; gap: 8px; margin-bottom: 16px; }
        .alert-banner { border-radius: 14px; padding: 12px 15px; border: 1px solid transparent; }
        .alert-danger { background: rgba(239,68,68,0.14); border-color: rgba(239,68,68,0.45); }
        .alert-warning { background: rgba(245,158,11,0.14); border-color: rgba(245,158,11,0.45); }
        .alert-info { background: rgba(14,165,233,0.12); border-color: rgba(14,165,233,0.35); }
        .alert-title { font-weight: 700; font-size: 14px; }
        .alert-detail { font-size: 12px; color: var(--secondary-text-color, #cbd5e1); margin-top: 3px; line-height: 1.4; }
        .toast {
          position: fixed; bottom: 20px; right: 20px; z-index: 120;
          padding: 12px 16px; border-radius: 12px; font-size: 13px; font-weight: 600; color: #fff;
          background: #10b981; box-shadow: 0 12px 30px rgba(0,0,0,0.35);
        }
        .toast.err { background: #ef4444; }
        @media (max-width: 600px) {
          .wrap { padding: 10px 12px 40px; }
          .form-row { grid-template-columns: 1fr; }
        }
      </style>
      <div class="wrap">
        ${this._renderHeader()}
        ${content}
      </div>
      ${this._renderModal()}
      ${this._toast ? `<div class="toast ${this._toast.isError ? "err" : ""}">${esc(this._toast.msg)}</div>` : ""}
    `;
    this._bindEvents();
  }

  _bindEvents() {
    const root = this.shadowRoot;
    root.querySelectorAll("[data-tab]").forEach((el) => {
      el.addEventListener("click", () => {
        this._tab = el.dataset.tab;
        this._render();
      });
    });

    const childSel = root.querySelector("[data-action='switch-child']");
    if (childSel) {
      childSel.addEventListener("change", (e) => {
        this._selectedId = e.target.value;
        this._loadState();
      });
    }

    root.querySelectorAll("[data-action]").forEach((el) => {
      el.addEventListener("click", (e) => {
        const act = el.dataset.action;
        if (act === "close-modal-bg" && e.target !== el) return;
        if (act === "toggle-menu") {
          this.dispatchEvent(new CustomEvent("hass-toggle-menu", { bubbles: true, composed: true }));
        } else if (act === "refresh") {
          this._loadState();
        } else if (act === "close-modal" || act === "close-modal-bg") {
          this._modal = null;
          this._render();
        } else if (act === "open-add-med") {
          this._openModal("add-med");
        } else if (act === "edit-med") {
          const med = this._state.medicaments.find((x) => x.subentry_id === el.dataset.sid);
          if (med) this._openModal("edit-med", { med });
        } else if (act === "del-med") {
          if (confirm(`Supprimer le médicament « ${el.dataset.nom} » ?`)) {
            this._callAction("supprimer_medicament", { subentry_id: el.dataset.sid }, "Médicament supprimé");
          }
        } else if (act === "give-now") {
          if (el.classList.contains("btn-disabled")) return;
          if (el.dataset.dose) {
            this._callAction("enregistrer_prise", { medicament: el.dataset.med, dose: el.dataset.dose }, `Prise de ${el.dataset.med} enregistrée`);
          } else {
            this._openModal("prise", { med: el.dataset.med, dose: "" });
          }
        } else if (act === "open-prise") {
          this._openModal("prise", { med: el.dataset.med, dose: el.dataset.dose || "" });
        } else if (act === "cancel-prise") {
          this._callAction("annuler_prise", { id: el.dataset.id, medicament: el.dataset.med }, "Prise annulée");
        } else if (act === "open-temp") {
          this._openModal("temp");
        } else if (act === "del-temp") {
          this._callAction("supprimer_temperature", { id: el.dataset.id }, "Température supprimée");
        } else if (act === "open-mesure") {
          this._openModal("mesure");
        } else if (act === "sync-poids") {
          this._callAction("sync_poids", {}, "Poids synchronisé depuis la balance");
        } else if (act === "import-poids-hist") {
          this._callAction("importer_historique_poids", {}, "Historique de poids importé depuis la balance");
        } else if (act === "del-mesure") {
          this._callAction("supprimer_mesure", { id: el.dataset.id }, "Mesure supprimée");
        } else if (act === "open-rdv") {
          this._openModal("rdv", { suivi: el.dataset.suivi });
        } else if (act === "cancel-rdv") {
          this._callAction("annuler_rdv", { suivi: el.dataset.suivi }, "Rendez-vous annulé");
        } else if (act === "open-fait") {
          this._openModal("fait", { suivi: el.dataset.suivi });
        } else if (act === "open-regler") {
          this._openModal("regler", { suivi: el.dataset.suivi, mois: el.dataset.mois, avance: el.dataset.avance });
        } else if (act === "open-vaccin") {
          this._openModal("vaccin");
        } else if (act === "del-vaccin") {
          this._callAction("supprimer_vaccin", { id: el.dataset.id }, "Vaccin supprimé");
        } else if (act === "open-csv") {
          this._openModal("csv");
        } else if (act === "open-alt") {
          this._openModal("alt");
        } else if (act === "open-profil") {
          this._openModal("profil");
        } else if (act === "print-sheet") {
          this._printPediatricSheet();
        } else if (act === "quick-alt-para-ibu") {
          this._callAction("ajouter_alternance", { substance_a: "paracétamol", substance_b: "ibuprofène", espacement_h: 3 }, "Alternance 3 h activée");
        } else if (act === "del-alt") {
          this._callAction("supprimer_alternance", { id: el.dataset.id }, "Règle d'alternance supprimée");
        } else if (act === "bdpm-search") {
          const inp = root.getElementById("bdpm-input");
          if (inp) this._searchBdpm(inp.value);
        }
      });
    });

    const bdpmInput = root.getElementById("bdpm-input");
    if (bdpmInput) {
      bdpmInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          this._searchBdpm(bdpmInput.value);
        }
      });
    }

    root.querySelectorAll("[data-bdpm-idx]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const r = this._bdpmResults[Number(btn.dataset.bdpmIdx)];
        if (!r) return;
        const sub = (r.substance || "").toLowerCase();
        const preset = sub.includes("parac") ? { intervalle_h: 6, max_24h: 4 }
          : sub.includes("ibuprof") ? { intervalle_h: 6, max_24h: 4 }
          : {};
        this._modal.payload = {
          med: {
            nom: r.nom,
            substance: r.substance,
            cis: r.cis,
            ...preset,
          },
        };
        this._bdpmResults = [];
        this._render();
      });
    });

    root.querySelectorAll("[data-sym]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const sy = btn.dataset.sym;
        if (this._selectedSymptomes.has(sy)) this._selectedSymptomes.delete(sy);
        else this._selectedSymptomes.add(sy);
        btn.classList.toggle("selected");
      });
    });

    const form = root.querySelector("form[data-form]");
    if (form) {
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        const fd = Object.fromEntries(new FormData(form).entries());
        const kind = form.dataset.form;
        if (kind === "add-med") this._callAction("ajouter_medicament", fd, "Médicament ajouté");
        else if (kind === "edit-med") this._callAction("modifier_medicament", fd, "Médicament modifié");
        else if (kind === "prise") {
          if (!fd.quand) delete fd.quand;
          this._callAction("enregistrer_prise", fd, `Prise de ${fd.medicament} enregistrée`);
        } else if (kind === "temp") {
          fd.symptomes = Array.from(this._selectedSymptomes);
          if (!fd.quand) delete fd.quand;
          this._callAction("ajouter_temperature", fd, "Température enregistrée");
        } else if (kind === "mesure") {
          if (!fd.poids) delete fd.poids;
          if (!fd.taille) delete fd.taille;
          this._callAction("ajouter_mesure", fd, "Mesure enregistrée");
        } else if (kind === "rdv") this._callAction("planifier_rdv", fd, "Rendez-vous planifié");
        else if (kind === "fait") this._callAction("marquer_fait", fd, "Suivi marqué fait");
        else if (kind === "regler") this._callAction("regler_suivi", fd, "Périodicité mise à jour");
        else if (kind === "vaccin") this._callAction("ajouter_vaccin", fd, "Vaccin ajouté");
        else if (kind === "alt") this._callAction("ajouter_alternance", fd, "Règle d'alternance enregistrée");
        else if (kind === "profil") this._callAction("modifier_profil", fd, "Profil médical mis à jour");
        else if (kind === "csv") this._callAction("importer_vaccins", fd, "Vaccins importés");
      });
    }
  }
}

if (!customElements.get("carnet-sante-panel")) {
  customElements.define("carnet-sante-panel", CarnetSantePanel);
}
