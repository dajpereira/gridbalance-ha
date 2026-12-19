/* Browser interface. All data lives in memory until the tab is closed. */
"use strict";

(() => {
  const $ = id => document.getElementById(id);
  const words = {
    light: ["Tema claro", "Light theme"], dark: ["Tema escuro", "Dark theme"],
    title: ["Simulador de carga noturna", "Overnight charging simulator"],
    sub: ["Divide a potência disponível entre o carro e a bateria de casa.", "Share available power between the car and the home battery."],
    offline: ["Simulação local", "Offline simulation"], export: ["Guardar CSV", "Save CSV"],
    profile: ["Cenário", "Scenario"], steadyProfile: ["Consumo estável", "Steady demand"],
    peakProfile: ["Picos de consumo", "Demand spikes"], outageProfile: ["Falha de leitura", "Sensor outage"],
    settings: ["Configuração", "Settings"], reset: ["Repor", "Reset"],
    priority: ["Prioridade", "Priority"], auto: ["Automática", "Automatic"],
    ev: ["Carro", "Car"], battery: ["Bateria", "Battery"], home: ["Casa", "Home"],
    limit: ["Objetivo", "Target"], limitW: ["Objetivo da rede", "Grid target"],
    houseW: ["Consumo base", "Base demand"], startPct: ["Carga inicial", "Initial charge"],
    targetPct: ["Meta da bateria", "Battery target"], hours: ["Duração", "Duration"],
    enabled: ["Carro autorizado", "Car authorised"], advanced: ["Mais parâmetros", "More settings"],
    capacityKWh: ["Capacidade útil", "Usable capacity"], maxEV: ["Máximo do carro", "Car limit"],
    maxDC: ["Máximo da bateria", "Battery limit"], voltageAC: ["Tensão da rede", "Grid voltage"],
    voltageDC: ["Tensão da bateria", "Battery voltage"],
    evEnergy: ["Energia na wallbox", "EV energy"], endBattery: ["Carga final", "Final charge"],
    peak: ["Pico da rede", "Peak import"], chart: ["Potência ao longo da noite", "Power over time"],
    synthetic: ["Dados fictícios", "Synthetic data"], inspect: ["Explorar", "Inspect"],
    import: ["Rede", "Grid"], method: ["Como funciona o modelo", "How the model works"],
    assumptions: [
      "Modelo monofásico em passos de 10 s. Usa 94% de rendimento na conversão e 90% no armazenamento. As tensões são constantes. Não simula produção solar, descarga da bateria, atrasos físicos ou o limite de carga do veículo. O eixo mostra tempo decorrido. A energia na wallbox é medida do lado da rede.",
      "Single-phase model in 10 s steps. Assumes 94% conversion efficiency and 90% storage efficiency, at constant voltages. Excludes solar generation, battery discharge, physical delays and the vehicle’s charge limit. Times are elapsed. Charger energy is measured on the grid side."
    ],
    footer: ["Simulação experimental sem ligação ao Home Assistant ou a equipamentos.", "Experimental simulation with no connection to Home Assistant or devices."],
    autoInfo: ["Em modo automático, calcula-se a potência para atingir a meta no tempo restante. Quando o consumo sobe acima do objetivo, a bateria cede potência primeiro.", "Automatic mode budgets power to reach the battery target in the time left. The battery yields first when demand exceeds the target."],
    evInfo: ["O carro recebe primeiro a potência disponível. A bateria usa a margem que sobrar.", "The car takes available power first. The battery can use the remainder."],
    batteryInfo: ["Depois de reservar o mínimo para o carro, o modelo dá prioridade à bateria até atingir a meta.", "After reserving the car minimum, the model prioritises the battery until its target is met."],
    common: ["Com autorização e margem, o carro recebe pelo menos 6 A. Os aumentos são graduais. A confirmação da reserva demora um minuto simulado.", "The car gets a minimum of 6 A when authorised and feasible. Increases are gradual. Reserve confirmation takes one simulated minute."],
    peaksInfo: ["Há três aumentos temporários do consumo da casa.", "Three temporary increases are added to household demand."],
    outageInfo: ["Uma leitura em falta durante 5% do período interrompe os dois carregamentos.", "A missing reading pauses both chargers for 5% of the window."],
    steadyInfo: ["O consumo base mantém-se constante.", "Base demand stays constant."],
    reached: ["Meta atingida", "Target reached"], missed: ["Abaixo da meta", "Below target"],
    spare: ["de margem", "to spare"], above: ["acima do objetivo", "above target"],
    disabled: ["Sem autorização", "Not authorised"], active: ["em carga", "charging"],
    over: ["Só a casa já ultrapassa o objetivo. Os dois carregamentos estão em pausa.", "Home demand alone exceeds the target. Both chargers are paused."],
    outage: ["Leitura indisponível. Ambos os carregamentos foram suspensos.", "Reading unavailable. Both chargers are paused."],
    reserve: ["A confirmar a reserva. Os aumentos ficam temporariamente bloqueados.", "Confirming the battery reserve. Increases are temporarily blocked."],
    reduce: ["A potência foi reduzida para ajustar a repartição.", "Charging power was reduced to rebalance the loads."],
    wait: ["A aguardar estabilidade antes de aumentar a corrente.", "Waiting for stable readings before increasing current."],
    start: ["O carro começa a carregar a 6 A.", "The car starts charging at 6 A."],
    charge: ["A corrente sobe um passo de cada vez.", "Current is rising one step at a time."],
    steady: ["A repartição mantém-se estável.", "The allocation is stable."],
    pause: ["A margem disponível não permite os 6 A do carro.", "There is too little headroom for the car’s 6 A minimum."],
    plotLabel: ["Potência da casa, da bateria e do carro em kW. Explora os valores com o cursor abaixo.", "Home, battery and vehicle power in kW. Use the slider below to inspect samples."]
  };
  const sliders = [
    ["limitW", 2000, 12000, 100, "W"], ["houseW", 0, 12000, 50, "W"],
    ["startPct", 0, 100, 1, "%"], ["targetPct", 0, 100, 1, "%"],
    ["hours", 1, 12, 1, "h"], ["capacityKWh", 1, 50, 1, "kWh"],
    ["maxEV", 6, 32, 1, "A AC"], ["maxDC", 0, 100, 5, "A DC"],
    ["voltageAC", 200, 250, 1, "V"], ["voltageDC", 40, 60, 1, "V"]
  ];
  let lang = navigator.language.toLowerCase().startsWith("pt") ? 0 : 1;
  let c = {...GridBalance.defaults}, result, fraction = 0.45;
  let left, width, top, height, maxKW;
  const tr = key => words[key][lang];
  const format = (n, digits = 0) => n.toLocaleString(lang ? "en-GB" : "pt-PT",
    {minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: true});
  const time = t => [Math.floor(t / 3600), Math.floor(t / 60) % 60, t % 60]
    .map(x => String(x).padStart(2, "0")).join(":");
  const watts = value => format(value) + " W";
  const fill = el => el.style.setProperty("--fill", 100 * (el.value - el.min) / (el.max - el.min) + "%");

  for (const [i, [key, min, max, step]] of sliders.entries()) {
    const label = document.createElement("label");
    label.className = "setting";
    label.htmlFor = key;
    label.innerHTML = '<span class="row"><span data-i="' + key + '"></span><output id="' + key +
      'Out" for="' + key + '"></output></span><input type="range" id="' + key +
      '" min="' + min + '" max="' + max + '" step="' + step + '">';
    $(i < 5 ? "sliders" : "advanced").append(label);
    $(key).setAttribute("aria-labelledby", key + "Label");
    label.querySelector("[data-i]").id = key + "Label";
    $(key).addEventListener("input", e => {
      c[key] = Number(e.target.value);
      update();
    });
  }

  function translate() {
    document.documentElement.lang = lang ? "en" : "pt-PT";
    document.title = "GridBalance HA · " + tr("title");
    document.querySelectorAll("[data-i]").forEach(el => { el.textContent = tr(el.dataset.i); });
    $("lang").textContent = lang ? "PT" : "EN";
    $("lang").setAttribute("aria-label", lang ? "Português" : "English");
    for (const id of ["light", "dark", "export"]) {
      $(id).title = tr(id);
      $(id).setAttribute("aria-label", tr(id));
    }
    $("plot").setAttribute("aria-label", tr("plotLabel"));
  }

  function summary() {
    const charging = result.samples.filter(s => s.evA > 0).length * GridBalance.stepSeconds;
    $("evEnergy").innerHTML = format(result.evKWh, 2) + " <small>kWh</small>";
    $("evComment").textContent = c.enabled ? time(charging) + " " + tr("active") : tr("disabled");
    $("soc").innerHTML = format(result.finalPct, 1) + " <small>%</small>";
    const missed = result.reachedAt === null;
    $("socComment").textContent = tr(missed ? "missed" : "reached") + " · " + c.targetPct + "%";
    $("socComment").classList.toggle("warn", missed);
    const spare = c.limitW - result.peakW;
    $("peak").innerHTML = format(result.peakW / 1000, 2) + " <small>kW</small>";
    $("peakComment").textContent = watts(Math.abs(spare)) + " " + tr(spare < 0 ? "above" : "spare");
    $("peakComment").classList.toggle("warn", spare < 0);
    $("details").textContent = [tr(c.priority + "Info"), tr("common"), tr(c.profile + "Info")].join(" ");
  }

  function draw() {
    const plot = $("plot");
    const w = plot.clientWidth, h = plot.clientHeight;
    if (!w || !result) return;
    left = 34; top = 18; width = w - left - 12; height = h - top - 26;
    maxKW = Math.ceil(Math.max(c.limitW, result.peakW) / 1000 * 1.08);
    const y = watts => top + height * (1 - watts / (1000 * maxKW));
    let svg = '<text x="0" y="12">kW</text>';
    const interval = Math.max(1, Math.ceil(maxKW / 5));
    for (let k = 0; k <= maxKW; k += interval) {
      const row = y(k * 1000);
      svg += '<text x="22" y="' + (row + 4) + '" text-anchor="end">' + k + '</text>' +
        '<path d="M' + left + ' ' + row + 'h' + width + '" stroke="var(--line)"/>';
    }
    const tick = Math.ceil(c.hours / (w < 430 ? 4 : 8));
    for (let n = 0; n <= c.hours; n++) {
      if (n !== c.hours && (n % tick || c.hours - n < tick * 0.55)) continue;
      svg += '<text text-anchor="middle" x="' + (left + width * n / c.hours) + '" y="' + (h - 4) + '">' + n + 'h</text>';
    }
    for (const [colour, getW] of [["car", s => s.gridW], ["bat", s => s.batteryW + s.houseW], ["home", s => s.houseW]]) {
      let path = "M" + left + " " + y(0), last;
      result.samples.forEach(s => {
        const value = getW(s);
        if (value !== last) {
          path += "H" + (left + s.t / result.duration * width).toFixed(2) + "V" + y(value).toFixed(2);
          last = value;
        }
      });
      svg += '<path fill="var(--' + colour + ')" d="' + path + 'H' + (left + width) + "V" + y(0) + 'Z"/>';
    }
    svg += '<path d="M' + left + ' ' + y(c.limitW) + 'h' + width + '" stroke="var(--limit)" stroke-dasharray="6 4" stroke-width="2"/>' +
      '<g id="indicator"><path d="M0 ' + top + 'v' + height + '" stroke="var(--ink)" stroke-dasharray="3 3" stroke-width="1.5"/>' +
      '<circle id="point" r="5" stroke="white" stroke-width="2" fill="#103f38"/></g>';
    plot.innerHTML = svg;
    inspect();
  }

  function inspect() {
    const slider = $("cursor");
    const i = Math.min(result.samples.length - 1, Math.round(fraction * result.samples.length));
    const s = result.samples[i];
    slider.value = i;
    fill(slider);
    const x = left + (i + 0.5) * width / result.samples.length;
    $("indicator").setAttribute("transform", "translate(" + x + " 0)");
    $("point").setAttribute("cy", top + height * (1 - s.gridW / (maxKW * 1000)));
    $("timestamp").textContent = time(s.t);
    $("homeW").textContent = watts(s.houseW);
    $("batteryW").innerHTML = watts(s.batteryW) + " <small>· " + s.dcA + " A DC</small>";
    $("evW").innerHTML = watts(s.evW) + " <small>· " + s.evA + " A AC</small>";
    $("gridW").textContent = watts(s.gridW);
    $("reason").textContent = tr(s.reason) + " " + tr("battery") + " " + format(s.soc, 1) + "%.";
    $("reason").parentElement.classList.toggle("warn", ["over","pause","outage"].includes(s.reason));
    slider.setAttribute("aria-valuetext", [time(s.t), tr("import") + " " + watts(s.gridW), tr(s.reason)].join(", "));
  }

  function update() {
    for (const [key, , , , unit] of sliders) {
      $(key).value = c[key];
      $(key + "Out").textContent = format(c[key]) + " " + unit;
      $(key).setAttribute("aria-valuetext", $(key + "Out").textContent);
      fill($(key));
    }
    $("profile").value = c.profile;
    $("enabled").checked = c.enabled;
    document.querySelector('input[value="' + c.priority + '"]').checked = true;
    result = GridBalance.simulate(c);
    $("cursor").max = result.samples.length - 1;
    summary();
    draw();
  }

  $("cursor").addEventListener("input", e => { fraction = e.target.value / result.samples.length; inspect(); });
  function seek(e) {
    const offset = e.clientX - $("plot").getBoundingClientRect().left - left;
    fraction = Math.max(0, Math.min(1, offset / width));
    inspect();
  }
  $("plot").addEventListener("pointerdown", seek);
  $("plot").addEventListener("pointermove", e => { if (e.buttons === 1) seek(e); });
  $("lang").addEventListener("click", () => { lang = 1 - lang; translate(); update(); });
  $("reset").addEventListener("click", () => { c = {...GridBalance.defaults}; fraction = 0.45; update(); });
  $("profile").addEventListener("change", e => {
    c.profile = e.target.value;
    fraction = c.profile === "outage" ? 0.42 : 0.45;
    update();
  });
  document.querySelectorAll("[name=priority]").forEach(el => el.addEventListener("change", () => {
    c.priority = el.value;
    update();
  }));
  $("enabled").addEventListener("change", e => { c.enabled = e.target.checked; update(); });
  $("export").addEventListener("click", () => {
    const url = URL.createObjectURL(new Blob([GridBalance.csv(result)], {type:"text/csv;charset=utf-8"}));
    const link = document.createElement("a");
    link.href = url;
    link.download = "gridbalance-" + c.profile + "-" + c.priority + ".csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  });
  function theme(value) {
    document.documentElement.dataset.theme = value;
    for (const id of ["light", "dark"]) $(id).setAttribute("aria-pressed", String(value === id));
  }
  theme(matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  $("light").addEventListener("click", () => theme("light"));
  $("dark").addEventListener("click", () => theme("dark"));
  translate();
  update();
  new ResizeObserver(draw).observe($("plot"));
})();
