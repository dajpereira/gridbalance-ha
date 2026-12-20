// GridBalance HA 0.2.0 | MIT | GridBalance HA contributors
// No external dependencies. Entity IDs belong to each dashboard configuration.
(() => {
  "use strict";
  const tag = "gridbalance-ha-card";
  if (customElements.get(tag)) return;
  const pt = hass => (hass?.language || navigator.language).startsWith("pt");
  const fields = [
    ["grid", "Rede elétrica", "Grid", "W"],
    ["battery", "Bateria", "Battery", "W"],
    ["car", "Wallbox", "EV charger", "W"],
    ["soc", "Carga da bateria", "Battery level", "%"],
    ["sun", "Produção solar", "Solar production", "W"],
    ["load", "Consumo da casa", "Household load", "W"],
    ["voltage", "Tensão da rede", "Grid voltage", "V"],
    ["current", "Corrente do carro", "EV current", "A"],
    ["active", "Carregamento ativo", "Charging active", ""],
    ["plan", "Plano", "Plan", ""],
    ["mode", "Gestão", "Mode", ""],
    ["priority", "Prioridade", "Priority", ""],
    ["target", "Meta da bateria", "Battery target", "%"],
    ["limit", "Objetivo da rede", "Grid target", "W"],
    ["end", "Fim previsto", "Scheduled end", ""],
    ["evLimit", "Limite da wallbox", "EV limit", "A"],
    ["dcLimit", "Limite do inversor", "Inverter limit", "A"]
  ];
  const flips = [
    ["invert_grid", "Rede negativa ao importar", "Negative grid power when importing"],
    ["invert_battery", "Bateria negativa ao carregar", "Negative battery power when charging"]
  ];
  const domains = ["sensor", "binary_sensor", "number", "input_number", "input_select",
    "select", "input_datetime", "input_boolean", "switch", "time"];
  const valid = id => typeof id === "string" && domains.includes(id.split(".")[0]) &&
    /^[a-z_]+\.[a-z0-9_]+$/.test(id);
  const local = (h, a, b) => pt(h) ? a : b;

  class Editor extends HTMLElement {
    setConfig(config) { this.config = config; this.draw(); }
    set hass(h) { this.h = h; this.draw(); }
    draw() {
      if (!this.h || !this.config) return;
      if (!this.form) {
        this.form = document.createElement("ha-form");
        this.form.addEventListener("value-changed", event => {
          event.stopPropagation();
          const config = {...this.config};
          for (const [k] of [...fields, ...flips, ["title"]]) {
            const v = event.detail.value[k];
            if (v === undefined || v === null || v === "" || v === false) delete config[k];
            else config[k] = v;
          }
          this.config = config;
          this.dispatchEvent(new CustomEvent("config-changed", {
            detail: {config}, bubbles: true, composed: true
          }));
        });
        this.append(this.form);
      }
      const f = this.form;
      f.hass = this.h;
      if (this.language !== this.h.language || !this.labels) {
        this.language = this.h.language;
        const lang = pt(this.h) ? 1 : 2;
        this.labels = Object.fromEntries([...fields, ...flips].map(row =>
          [row[0], row[lang] + (row[3] ? " (" + (row[3] === "W" ? "W / kW" : row[3]) + ")" : "")]));
        this.labels.title = local(this.h, "Título", "Title");
        this.labels.extra = local(this.h, "Mais leituras e limites", "More readings and limits");
        const entity = ([name]) => ({name, selector: {entity: {filter: [{domain: domains}]}}});
        f.computeLabel = schema => this.labels[schema.name] || schema.name;
        f.schema = [{name: "title", selector: {text: {}}}, ...fields.slice(0,6).map(entity),
          ...flips.map(([name]) => ({name, selector: {boolean: {}}})),
          {type: "expandable", name: "extra", flatten: true, schema: fields.slice(6).map(entity)}];
      }
      f.data = this.config;
    }
  }

  function reading(state, unit, reverse) {
    if (!state || ["unavailable", "unknown", "none", ""].includes(state.state?.trim())) return null;
    if (!unit) return state.state;
    const u = state.attributes?.unit_of_measurement;
    if (u !== unit && !(unit === "W" && u === "kW")) return undefined;
    const value = Number(state.state) * (u === "kW" ? 1000 : 1) * (reverse ? -1 : 1);
    if (!Number.isFinite(value) || (unit === "%" && (value < 0 || value > 100))) return null;
    return value;
  }
  class Card extends HTMLElement {
    static getConfigElement() { return document.createElement(tag + "-editor"); }
    static getStubConfig() { return {}; }
    constructor() {
      super();
      this.attachShadow({mode: "open"});
      this.shadowRoot.innerHTML = `
      <style>
        :host{display:block;color:var(--primary-text-color);font:inherit}
        ha-card{display:block;overflow:hidden;padding:18px;container-type:inline-size}
        header,footer{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
        header{font-size:18px;font-weight:600;overflow-wrap:anywhere}
        small,footer,p{color:var(--secondary-text-color);font-size:13px;font-weight:400}
        header small{display:flex;align-items:center;gap:6px}
        header small:before{content:"";height:8px;width:8px;border-radius:50%;background:var(--primary-color)}
        main{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(136px,100%),1fr));gap:10px;margin:16px 0}
        section{background:var(--secondary-background-color);border-radius:14px;padding:13px;overflow-wrap:anywhere;min-width:0}
        strong{display:block;font-size:21px;font-weight:550;margin:5px 0;font-variant-numeric:tabular-nums}
        section:first-child{background:color-mix(in srgb,var(--primary-color) 12%,var(--card-background-color))}
        article{display:flex;justify-content:space-between;gap:12px;padding:10px 0;border-top:1px solid var(--divider-color)}
        article span{text-align:right;overflow-wrap:anywhere}
        footer{margin-top:8px}
        p{margin:12px 0}
      </style>
      <ha-card><header><span></span><small></small></header><p></p><main></main><div></div><footer></footer></ha-card>`;
    }
    setConfig(config) {
      for (const [k] of fields) if (config[k] && !valid(config[k])) throw Error("Invalid entity / Entidade inválida · " + k);
      this.config = {...config};
      this.previous = null;
      this.draw();
    }
    set hass(hass) { this.h = hass; this.draw(); }
    getCardSize() { return 2 + Math.ceil(this.rows?.length / 2 || 1); }
    draw() {
      if (!this.h || !this.config) return;
      const h = this.h, cfg = this.config, root = this.shadowRoot;
      const t = (a,b) => local(h,a,b);
      const connected = h.connected !== false && h.connection?.connected !== false;
      const refs = [connected, h.language, ...fields.map(([k])=>h.states[cfg[k]])];
      if (this.previous?.every((v,i)=>v===refs[i])) return;
      this.previous = refs;
      const find = sel => root.querySelector(sel);
      find("header span").textContent = cfg.title || "GridBalance HA";
      find("header small").textContent = connected ? t("Só leitura","Read only") : t("Sem ligação","Disconnected");
      const fmt = new Intl.NumberFormat(pt(h) ? "pt-PT" : "en-GB",{maximumFractionDigits:2});
      const main = find("main"), list = find("div");
      main.replaceChildren(); list.replaceChildren();
      this.rows = fields.filter(([k])=>cfg[k]);
      const message = find("p");
      message.hidden = this.rows.length > 0;
      message.textContent = t("Edita o cartão e escolhe pelo menos uma entidade.","Edit the card and choose at least one entity.");
      let count = 0;
      for (const row of this.rows) {
        const [k,,,unit] = row, state = connected && h.states[cfg[k]];
        const value = reading(state,unit,cfg["invert_"+k] === true);
        let note = "", text = "—";
        if (value == null) {
          note = value === undefined ? t("Verifica a unidade","Check unit") :
            !state && connected ? t("Entidade em falta","Entity missing") : t("Sem leitura","Unavailable");
        } else {
          count++;
          if (typeof value === "number") {
            const directed = k === "grid" || k === "battery";
            text = fmt.format(directed ? Math.abs(value) : value) + " " + unit;
            if (directed) note = !value ? t("Em repouso","Idle") : k === "grid"
              ? (value > 0 ? t("Importação","Import") : t("Exportação","Export"))
              : (value > 0 ? t("A carregar","Charging") : t("A descarregar","Discharging"));
          } else text = value === "on" ? t("Sim","Yes") : value === "off" ? t("Não","No") : value;
        }
        const label = row[pt(h) ? 1 : 2], large = fields.indexOf(row)<6;
        const el = document.createElement(large ? "section" : "article");
        el.innerHTML = large ? "<small></small><strong></strong><small></small>" : "<small></small><span></span>";
        el.children[0].textContent = label;
        el.children[1].textContent = large || !note ? text : note;
        if (large) el.children[2].textContent = note;
        (large ? main : list).append(el);
      }
      find("footer").textContent = this.rows.length ? count + "/" + this.rows.length + t(" leituras disponíveis"," readings available") : "";
    }
  }
  customElements.define(tag+"-editor",Editor);
  customElements.define(tag,Card);
  window.customCards = window.customCards || [];
  window.customCards.push({type:tag,name:"GridBalance HA",description:"EV · Solar · Grid · Battery / Rede · Bateria",preview:false});
})();
