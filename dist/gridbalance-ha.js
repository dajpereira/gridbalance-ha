// GridBalance HA 0.5.1 | MIT | GridBalance HA contributors
// No external dependencies. Entity IDs belong to each dashboard configuration.
(() => {
  "use strict";
  // Net battery power is positive while charging. Power at the battery is DC.
  const numbers = [
    ["capacity_kwh","Capacidade útil","Usable capacity","kWh",0.1,500,0.001],
    ["max_ev_a","Máximo do carro e cabo","EV and cable maximum","A",6,32,1],
    ["max_dc_w","Máximo de carga DC","DC charging maximum","W",1,20000,1],
    ["line_a","Limite de importação","Import current limit","A",1,100,1],
    ["grid_w","Objetivo da rede","Grid target","W",1,30000,1],
    ["target_pct","Meta de carga","Battery target","%",0,100,1],
    ["grid_v","Tensão AC fixa","Fixed AC voltage","V",190,255,1],
    ["battery_v","Tensão DC fixa","Fixed DC voltage","V",40,62,0.1],
    ["soc_minutes","Idade máxima da carga (%)","Maximum age of battery level","min",5,120,1],
    ["max_age","Idade máxima das potências","Power freshness limit","s",15,900,1],
    ["cutoff_min","Parar carga da bateria antes do fim","Battery cutoff before end","min",0,120,1]
  ];
  const options = [
    ["night","Recomendação noturna · só leitura","Night advice · read only"],
    ["night_start","Início","Start"],["night_end","Fim","End"],
    ["night_priority","Prioridade de cálculo","Planning priority"],
    ["load_basis","O consumo da casa inclui o carro?","Does household load include the EV?"],
    ["battery_voltage","Tensão da bateria (V)","Battery voltage (V)"],
    ["allowed","Permissão de carga da bateria (opcional)","Battery charging allowed (optional)"],
    ["pending","Reserva pendente (opcional)","Reserve pending (optional)"],
    ...numbers
  ];
  const defaults = {night_start:"00:00:00",night_end:"07:00:00",cutoff_min:5,
    night_priority:"auto",max_age:125,soc_minutes:60};
  function minute(value) {
    const m = /^(\d\d):(\d\d)(?::[0-5]\d)?$/.exec(value);
    return m && +m[1]<24 && +m[2]<60 ? +m[1]*60 + +m[2] : NaN;
  }

  // Resolve the wall clock in HA's zone, including the offset at the deadline.
  function windowLeft(now, zone, start, end) {
    if (!zone || !Number.isFinite(start+end) || start===end) return NaN;
    try {
      const clock = new Intl.DateTimeFormat("en-GB",{timeZone:zone,hourCycle:"h23",
        hour:"2-digit",minute:"2-digit"});
      const localMinute = ms => minute(clock.format(ms));
      const m = localMinute(now);
      if ((m-start+1440)%1440 >= (end-start+1440)%1440) return 0;
      let left = (end-m+1440)%1440;
      const at = localMinute(now+left*60000);
      left += (end-at+2160)%1440-720;
      if (left<=0 || localMinute(now+left*60000)!==end) return NaN;
      return left;
    } catch { return NaN; }
  }

  function advise(cfg, states, now, zone) {
    const c = {...defaults,...cfg};
    const get = (name,unit) => reading(states[c[name]],unit,c["invert_"+name]===true);
    const end = c.end ? get("end","") : c.night_end;
    const left = windowLeft(now,zone,minute(c.night_start),minute(end));
    if (!Number.isFinite(left)) return {stop:"clock"};
    if (!left) return {stop:"outside"};
    const mode = c.priority ? get("priority","") : c.night_priority;
    const priority = new Map([["auto","auto"],["automatic","auto"],["automática","auto"],
      ["ev","ev"],["car","ev"],["carro","ev"],["battery","battery"],["bateria","battery"]])
      .get(String(mode).trim().toLowerCase());
    if (!priority) return {stop:"priority"};
    if (!["included","excluded"].includes(c.load_basis)) return {stop:"load_basis"};
    for (const [field,source,unit] of [["grid_w","limit","W"],["target_pct","target","%"],
      ["grid_v","voltage","V"],["battery_v","battery_voltage","V"]]) {
      if (c[source]) c[field]=get(source,unit);
    }
    for (const [key,,,,min,max,step] of numbers) {
      const n=c[key];
      if (!Number.isFinite(n) || n<min || n>max ||
          (step===1 && !["grid_w","grid_v","target_pct"].includes(key) && !Number.isInteger(n)))
        return {stop:"config",key};
    }
    const ids = new Set(), values={};
    for (const key of ["grid","battery","car","load","soc","voltage","battery_voltage"]) {
      if (!c[key] && ["voltage","battery_voltage"].includes(key)) continue;
      const unit=key==="soc"?"%":key.includes("voltage")?"V":"W";
      if (ids.has(c[key])) return {stop:"duplicate",key};
      ids.add(c[key]);
      const state=states[c[key]];
      values[key]=get(key,unit);
      if (!Number.isFinite(values[key])) return {stop:"reading",key};
      const age = (now-Date.parse(state.last_reported || state.last_updated))/1000;
      if (key==="soc") values.socAge=Math.max(0,Math.floor(age/60));
      const validFor=key==="soc" ? c.soc_minutes*60 : unit==="W" ? c.max_age : 900;
      if (!(age>=-5 && age<validFor))
        return {stop:"stale",key};
    }
    const {grid,battery,car,load,soc}=values;
    if (car<0 || load<0 || car>9000 || load>50000 || Math.abs(grid)>50000 ||
        Math.abs(battery)>30000 || (c.load_basis==="included" && car>load+100))
      return {stop:"inconsistent"};
    for (const key of ["active","allowed","pending"]) {
      if (c[key] && !["on","off"].includes(get(key,""))) return {stop:"reading",key};
    }

    // Persisted settings (e.g. input_number) may legitimately remain unchanged.
    // Live measurements and interlocks need a recent report.
    for (const key of ["active","allowed","pending","limit","target","end","priority"]) {
      const id=c[key];
      if (!id) continue;
      if (ids.has(id)) return {stop:"duplicate",key};
      ids.add(id);
      if (!/^(binary_sensor|sensor|switch)\./.test(id)) continue;
      const s=states[id];
      const age=(now-Date.parse(s?.last_reported || s?.last_updated))/1000;
      if (!(age>=-5 && age<c.max_age)) return {stop:"stale",key};
    }
    const ev = c.active ? get("active","")==="on" : car>=150;
    if (!ev && car>=150) return {stop:"inconsistent"};
    if (c.pending && get("pending","")==="on") return {stop:"pending"};
    if (battery < -250) return {stop:"discharge"};
    const ac=Math.max(210,c.grid_v), dc=c.battery_v;
    const limit=Math.min(c.grid_w,c.line_a*c.grid_v);
    if (grid>=limit+800) return {stop:"peak"};
    const base=Math.max(0,load-(c.load_basis==="included"?car:0)+65,
      grid-car-Math.max(0,battery)/0.94+Math.max(0,-battery));
    const budget=Math.max(0,limit-base);
    const minutes=Math.max(0,left-c.cutoff_min);
    const gap=Math.max(0,c.target_pct-soc)*c.capacity_kwh*10;
    const need=minutes ? gap*60/minutes/0.9 : 0;
    const permitted=!c.allowed || get("allowed","")==="on";
    const step=5*dc/0.94;
    const cap=minutes && gap && permitted ? Math.min(20,Math.floor(c.max_dc_w/(5*dc))) : 0;
    const desired=Math.ceil(need/(5*dc));
    const quota=priority==="battery" || !ev ? cap : priority==="ev" ? 0 : Math.min(cap,desired);
    const minimum=ev && budget>=6*ac ? 6 : 0;
    let keep=minimum;
    const measuredA=Math.floor(car/ac);
    if (minimum && priority==="auto" && grid>limit)
      keep=Math.max(6,Math.min(c.max_ev_a,measuredA,Math.floor(budget/ac)));
    const free=budget-keep*ac;
    let steps=Math.min(quota,Math.floor(free/step));
    let amps=minimum ? Math.min(c.max_ev_a,keep+Math.floor((free-steps*step)/ac)) : 0;
    if (priority==="ev" || !amps) steps=Math.min(cap,Math.floor((budget-amps*ac)/step));
    if (ev && !minimum) steps=0;
    if (grid>=limit+500) { amps=Math.min(amps,6); steps=0; }
    else if (grid>limit+200) {
      amps=Math.min(amps,measuredA);
      if (amps<6) amps=0;
      steps=Math.min(steps,Math.floor(Math.max(0,battery)/(5*dc)));
    }
    const projected=base+amps*ac+steps*step;
    const potential=Math.max(0,budget-minimum*ac)/step;
    const risk=gap>0 && (!minutes || !permitted || steps<desired);
    const feasible=minutes>0 && permitted && desired<=Math.min(cap,Math.floor(potential));
    const reason=base>limit?"house":grid>=limit+500?"urgent":ev&&!minimum?"pause":
      grid>limit?"reduce":!gap?"met":!minutes?"cutoff":!permitted?"disabled":
      !ev?"noEv":priority==="ev"?"evFirst":priority==="battery"?"batFirst":
      steps<desired?"short":"pace";
    return {reason,priority,base,budget,grid,limit,minimum,minutes,left,gap,need,amps,feasible,
      ac,dc,ev,target:c.target_pct,soc,socAge:values.socAge,currentCap:limit<c.grid_w,
      dcA:steps*5,projected,risk,evW:amps*ac,batteryW:steps*step,car,battery,
      increase:amps*ac>car+50 || steps*5*dc>battery+50,
      margin:grid<limit-260 && battery>-150};
  }

  if (typeof window==="undefined") { module.exports={advise}; return; }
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
          for (const [k] of [...fields, ...flips, ...options, ["title"]]) {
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
        this.labels = Object.fromEntries([...fields, ...flips, ...options].map(row =>
          [row[0], row[lang] + (row[3] ? " (" + (row[3] === "W" ? "W / kW" : row[3]) + ")" : "")]));
        this.labels.title = local(this.h, "Título", "Title");
        this.labels.extra = local(this.h, "Mais leituras e limites", "More readings and limits");
        const entity = ([name]) => ({name, selector: {entity: {filter: [{domain: domains}]}}});
        f.computeLabel = schema => this.labels[schema.name] || schema.name;
        this.labels.advisor = local(this.h,"Plano noturno · monofásico","Night plan · single phase");
        const choose = (name,choices) => ({name,selector:{select:{options:choices.map(row=>({value:row[0],label:row[lang]}))}}});
        const advisor = {type:"expandable", name:"advisor", flatten:true, schema:[
          {name:"night",selector:{boolean:{}}},
          choose("load_basis",[["included","Inclui o carro","Includes EV"],["excluded","Exclui o carro","Excludes EV"]]),
          choose("night_priority",[["auto","Automática","Automatic"],["ev","Carro","EV"],["battery","Bateria","Battery"]]),
          ...["night_start","night_end"].map(name=>({name,selector:{time:{}}})),
          ...numbers.map(([name,,,unit_of_measurement,min,max,step])=>({name,selector:{
            number:{unit_of_measurement,min,max,step,mode:"box"}}})),
          ...["battery_voltage","allowed","pending"].map(name=>entity([name]))
        ]};
        f.schema = [{name: "title", selector: {text: {}}}, ...fields.slice(0,6).map(entity),
          advisor, ...flips.map(([name]) => ({name, selector: {boolean: {}}})),
          {type: "expandable", name: "extra", flatten: true, schema: fields.slice(6).map(entity)}];
      }
      f.data = {...defaults,...this.config};
    }
  }

  function reading(state, unit, reverse) {
    if (!state || typeof state.state!=="string" || ["unavailable", "unknown", "none", ""].includes(state.state.trim())) return null;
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
        aside{padding:14px;margin-top:12px;border-radius:14px;background:color-mix(in srgb,var(--primary-color) 8%,var(--card-background-color));overflow-wrap:anywhere;line-height:1.55}
        .split{font-weight:600;font-size:17px;margin:6px 0}
        .age,.policy,.math{font-size:13px;color:var(--secondary-text-color);white-space:pre-line}
        .risk:not(:empty),.wait:not(:empty){border-left:3px solid var(--warning-color,#be8220);padding-left:8px;margin:7px 0}
        summary{cursor:pointer;margin-top:5px;text-decoration:underline}
        p{margin:12px 0}
      </style>
      <ha-card><header><span></span><small></small></header><aside hidden><b></b><div class="why"></div><div class="details"><div class="policy"></div>
        <div class="split"></div><div class="forecast"></div><div class="wait"></div><div class="risk"></div><div class="age"></div>
        <details><summary></summary><div class="math"></div></details></div></aside><p></p><main></main><div></div><footer></footer></ha-card>`;
    }
    setConfig(config) {
      for (const [k] of [...fields,["battery_voltage"],["allowed"],["pending"]]) if (config[k] && !valid(config[k])) throw Error("Invalid entity / Entidade inválida · " + k);
      this.config = {...config};
      this.since=null;
      this.previous = null;
      this.draw();
    }
    set hass(hass) { this.h = hass; this.draw(); }
    connectedCallback() {
      clearInterval(this.timer);
      this.timer=setInterval(()=>{if(this.config?.night) this.draw();},5000);
    }
    disconnectedCallback() { clearInterval(this.timer); this.since=null; this.previous=null; }
    showNight(t,fmt,connected) {
      const area=this.shadowRoot.querySelector("aside");
      area.hidden=this.config.night!==true;
      if (area.hidden) return;
      const now=Date.now();
      const p=connected ? advise(this.config,this.h.states,now,this.h.config?.time_zone) : {stop:"offline"};
      const label=key=>{
        const item=[...fields,...options].find(row=>row[0]===key);
        return item ? t(item[1],item[2]) : "";
      };
      const reasons={
        offline:t("Sem ligação ao Home Assistant","Disconnected from Home Assistant"),
        clock:t("Confirma o fuso e o horário da noite","Check time zone and night schedule"),
        outside:t("Fora do horário da noite","Outside the night window"),
        priority:t("Prioridade desconhecida","Unknown priority"),
        load_basis:t("Indica se o consumo inclui o carro","Specify whether load includes the EV"),
        config:t("Configura ou verifica","Set or check"),
        duplicate:t("Entidade repetida","Duplicate entity"),
        reading:t("Verifica a leitura e a unidade","Check reading and unit"),
        stale:t("Leitura desatualizada ou sem data","Stale or undated reading"),
        inconsistent:t("Leituras incompatíveis. Confirma sensores e sinais.","Inconsistent readings. Check sensors and signs."),
        pending:t("À espera da confirmação da reserva","Waiting for reserve confirmation"),
        discharge:t("A bateria está a alimentar a casa. Rever a reserva.","Battery is supplying the house. Check reserve."),
        peak:t("Pico de importação. Rever consumos antes de repartir.","Import spike. Review loads before allocating."),
        house:t("Só a casa já excede o objetivo.","Household demand alone exceeds the target."),
        urgent:t("Pico de consumo. A bateria cede toda a potência.","Demand spike. Battery yields its full share."),
        pause:t("Sem margem para os 6 A do carro. Pausa no modelo.","No room for the EV minimum of 6 A. Model pauses charging."),
        reduce:t("Acima do objetivo. Reduzir a carga total.","Above target. Reduce total charging."),
        met:t("Meta atingida. A bateria já não precisa de carga.","Target met. Battery charging is no longer needed."),
        cutoff:t("Terminou a janela da bateria.","Battery charging window has closed."),
        disabled:t("Carga da bateria pela rede indisponível.","Grid charging is unavailable for the battery."),
        noEv:t("Sem sessão do carro. A bateria recebe a margem disponível.","No EV session. Available power goes to the battery."),
        evFirst:t("O carro tem prioridade. A bateria usa a margem restante.","EV first. The battery uses remaining headroom."),
        batFirst:t("Após os 6 A do carro, a bateria tem prioridade.","Battery first after reserving 6 A for the EV."),
        short:t("Após reservar 6 A, falta margem para manter o ritmo da bateria.","After 6 A for the EV, there is too little power to sustain the battery target."),
        pace:t("Reservar 6 A, cobrir a meta da bateria e dar o restante ao carro.","Reserve 6 A, cover the battery target and give the rest to the EV.")
      };
      const put=(sel,text)=>{const el=area.querySelector(sel); if(el.textContent!==text) el.textContent=text;};
      const watts=v=>fmt.format(Math.round(v))+" W";
      const duration=m=>Math.floor(m/60)+" h "+String(m%60).padStart(2,"0")+" min";
      put("b",t("Plano noturno · estimativa","Night plan · estimate"));
      put(".why",reasons[p.stop || p.reason]+(p.key?" · "+label(p.key):""));
      area.querySelector(".details").hidden=!!p.stop;
      if (p.stop || !p.margin || this.lastLimit!==p.limit || !this.lastTick || now-this.lastTick>12000 || now<this.lastTick) this.since=null;
      this.lastTick=now; this.lastLimit=p.limit;
      if(p.stop) return;
      if(p.margin) this.since ??= now;
      const reducing=p.car>p.evW+50 || p.battery>p.dcA*p.dc+50;
      const wait=p.increase && (!p.margin || now-this.since<30000);
      let action=t("Manter a repartição.","Maintain the split.");
      if (p.reason==="house" || p.reason==="pause") action=t("Rever o consumo da casa.","Review household load.");
      else if (p.battery>p.dcA*p.dc+50) action=t("Primeiro reduzir a carga da bateria.","Reduce battery charging first.");
      else if (reducing) action=t("Primeiro reduzir a parcela do carro.","Reduce the EV share first.");
      else if (wait) action=t("Aguardar margem estável durante 30 s antes de considerar aumentos.","Wait for 30 s of stable headroom before considering increases.");
      else if (p.increase) action=p.dcA*p.dc>p.battery+50
        ? t("A bateria pode aproveitar a margem.","The battery can use the headroom.")
        : t("O carro pode aproveitar a margem.","The EV can use the headroom.");
      put(".age",p.socAge>=15 ? t("Última atualização da carga há ","Battery level updated ")+p.socAge+t(" min."," min ago."):"");
      put(".policy",({auto:t("Automática","Automatic"),ev:t("Carro","EV"),battery:t("Bateria","Battery")})[p.priority]+" · "+duration(p.left));
      put(".split",t("Carro ","EV ")+p.amps+" A AC   ·   "+t("Bateria ","Battery ")+p.dcA+" A DC");
      put(".wait",action);
      put(".risk",p.risk ? (p.feasible ?
        t("Meta em risco nesta repartição. Há margem para dar mais à bateria.","Target at risk with this split. More power could go to the battery.") :
        t("Meta em risco se estas condições continuarem.","Target at risk if these conditions persist.")) : "");
      put(".forecast",t("Rede agora → prevista","Grid now → projected")+"   "+watts(p.grid)+" → "+watts(p.projected));
      put("summary",t("Como foi calculado?","How was this calculated?"));
      put(".math",[
        t("Objetivo efetivo","Effective target")+" "+watts(p.limit)+" − "+t("casa estimada","estimated household load")+" "+watts(p.base)+" = "+t("margem útil","available")+" "+watts(p.budget),
        p.currentCap ? t("O limite em amperes restringe a importação total.","The current limit caps total grid import.") : "",
        t("Carga atual → meta","Charge → target")+"   "+fmt.format(p.soc)+"% → "+fmt.format(p.target)+"%",
        t("Faltam ","Remaining ")+fmt.format(p.gap/1000)+" kWh · "+duration(p.minutes)+(p.minutes?" · "+watts(p.need)+t(" DC em média"," DC average"):""),
        t("Tensões","Voltages")+" "+fmt.format(p.ac)+" V AC · "+fmt.format(p.dc)+" V DC",
        t("Potência do carro","EV power")+" "+watts(p.car)+" → "+watts(p.evW),
        t("Bateria do lado da rede","Grid-side battery input")+" "+watts(Math.max(0,p.battery)/0.94)+" → "+watts(p.batteryW),
        t("Estimativa monofásica. Sem comandos.","Single-phase estimate. No commands.")
      ].filter(Boolean).join("\n"));
    }
    getCardSize() { return (this.config?.night?7:2) + Math.ceil(this.rows?.length / 2 || 1); }
    draw() {
      if (!this.h || !this.config) return;
      const h = this.h, cfg = this.config, root = this.shadowRoot;
      const t = (a,b) => local(h,a,b);
      const connected = h.connected !== false && h.connection?.connected !== false;
      const refs = [connected,h.language,h.config?.time_zone,cfg.night && Math.floor(Date.now()/5000),h.states[cfg.battery_voltage],h.states[cfg.allowed],h.states[cfg.pending], ...fields.map(([k])=>h.states[cfg[k]])];
      if (this.previous?.every((v,i)=>v===refs[i])) return;
      this.previous = refs;
      const find = sel => root.querySelector(sel);
      find("header span").textContent = cfg.title || "GridBalance HA";
      find("header small").textContent = connected ? t("Só leitura","Read only") : t("Sem ligação","Disconnected");
      const fmt = new Intl.NumberFormat(pt(h) ? "pt-PT" : "en-GB",{maximumFractionDigits:2});
      this.showNight(t,fmt,connected);
      const main = find("main"), list = find("ha-card > div");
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
