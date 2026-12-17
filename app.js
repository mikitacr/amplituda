"use strict";
const $ = selector => document.querySelector(selector);
const dateFormatter = new Intl.DateTimeFormat("ru", { day: "numeric", month: "long", year: "numeric" });
const monthFormatter = new Intl.DateTimeFormat("ru", { month: "long", year: "numeric" });
const state = readState();
const authClient = window.amplitudaSupabase && window.supabase
  ? window.supabase.createClient(window.amplitudaSupabase.url,window.amplitudaSupabase.key) : null;
let accountMode = "signin";
const statuses = { planned: "По плану", completed: "Выполнено", partial: "Частично", skipped: "Пропущено" };
const statusSymbols = { planned: "·", completed: "✓", partial: "◐", skipped: "×" };
const levels = ["Адаптация. Начните с нижней границы диапазонов.", "Закрепление техники и стабильности подходов.", "При хорошем восстановлении меняйте один параметр нагрузки.", "Уменьшите объём примерно на треть. Повторите диагностику после восстановления."];
let page = "today", selected = today(), month = selected.slice(0,7), noticeTimer;
const workoutAccount = createWorkoutAccount({
  storage:localStorage, authClient, getLocal:()=>state,
  applyLocal:(data, switching)=>{
    Object.assign(state,data);
    if (switching) go("account");
  },
  refreshUi:(changed)=>{
    if (workoutAccount.profile.recovery && page!=="account") go("account");
    else if (changed && ["today","calendar","account"].includes(page)) render();
    else if ($("#account-status")) $("#account-status").textContent=workoutAccount.profile.status;
  }
});

function readState() {
  try { return JSON.parse(localStorage.getItem("amplituda.v1")) || emptyWorkoutData(); }
  catch { return emptyWorkoutData(); }
}
function save() {
  try { workoutAccount.save(); return true; }
  catch { notify("Не удалось записать данные в браузер. Скачайте резервную копию."); return false; }
}
function escape(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[char]));
}
function dateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`;
}
function today() { return dateKey(new Date()); }
function dayDate(key) { return new Date(`${key}T12:00:00`); }
function offset(key, days) { const date = dayDate(key); date.setDate(date.getDate()+days); return dateKey(date); }
function weekday(key) { return (dayDate(key).getDay()+6)%7; }
function weekStart(key) { return offset(key,-weekday(key)); }
function formatDate(key) { return dateFormatter.format(dayDate(key)); }
function elapsedDays(a,b) { return Math.round((dayDate(a) - dayDate(b))/86400000); }
function currentPlan() { return state.plans.at(-1); }
function schedule(key) {
  const plan = [...state.plans].reverse().find(item => elapsedDays(key,item.start) >= 0 && elapsedDays(key,item.start) < 7*item.weeks);
  if (!plan) return null;
  const day = plan.days[weekday(key)];
  return { ...day, planId: plan.id, week: Math.floor(elapsedDays(key,plan.start)/7)+1, ...plan.templates[day.key] };
}
function session(key) { return state.logs[key]; }
function workout(key) { return session(key)?.workout || schedule(key); }
function status(key) { return session(key)?.status || (schedule(key)?.items.length ? "planned" : ""); }
function makeLog(key) {
  const log=state.logs[key] ??= { workout: null, status: "", entries: {}, diary: {}, timer: null };
  log.workout ??= schedule(key);
  return log;
}
function displayStatus(key) { const name=status(key); return name ? `<span class="tag ${name}">${statuses[name]}</span>` : ""; }
function plural(n, names) {
  const last = n%10, lastTwo = n%100;
  return names[lastTwo>=11&&lastTwo<=14 ? 2 : last===1 ? 0 : last>=2&&last<=4 ? 1 : 2];
}
function notify(message) {
  $("#message").textContent=message;
  clearTimeout(noticeTimer);
  noticeTimer=setTimeout(() => { $("#message").textContent=""; },4300);
}
function action(name, text, classes="secondary", attrs="") { return `<button type="button" class="${classes}" data-action="${name}" ${attrs}>${text}</button>`; }
function go(name) {
  page=name;
  if (name==="today") selected=today();
  if (name==="calendar") month=selected.slice(0,7);
  render(); window.scrollTo(0,0);
}
function render() {
  const active = page==="training" || page==="diary" ? (selected===today()?"today":"calendar") : page;
  document.querySelectorAll("nav button").forEach(button => {
    if (button.dataset.go===active) button.setAttribute("aria-current","page");
    else button.removeAttribute("aria-current");
  });
  $("#view").innerHTML=({today:renderToday, calendar:renderCalendar, training:renderTraining, diary:renderDiary, progress:renderProgress, plan:renderPlan, account:renderAccount})[page]();
  updateClock();
}
function pageHead(title, sub="") { return `<div class="meta">${escape(sub)}</div><h1>${escape(title)}</h1>`; }
function listExercises(items) {
  return `<div class="list">${items.map((item,i)=>`<button class="exercise" data-action="technique" data-id="${escape(item.id)}"><span class="index">${String(i+1).padStart(2,"0")}</span><span><strong>${escape(item.name)}</strong><small>${item.sets} × ${escape(item.target)}${item.rest ? ` · отдых ${item.rest} сек` : ""}</small></span><svg><use href="#arrow"/></svg></button>`).join("")}</div>`;
}
function renderToday() {
  const plan=currentPlan(), work=workout(selected), log=session(selected);
  const title=work?.name || (plan ? "Нет тренировки по плану" : "Ваши тренировки");
  const summary=work?.items.length ? `${work.duration} · ${work.items.length} ${plural(work.items.length,["упражнение","упражнения","упражнений"])} · вечером` : (work?.note || (plan ? "Проверьте даты текущего цикла в программе." : "Импортируйте TXT с вашей программой. Расписание, упражнения и исходные показатели появятся сразу."));
  const end=weekStart(selected);
  const complete=Array.from({length:7},(_,i)=>offset(end,i)).filter(key=>status(key)==="completed").length;
  return `<section class="card hero"><div class="meta">Сегодня · ${formatDate(selected)}</div><h1>${escape(title)}</h1><p class="muted">${escape(summary)}</p><div class="actions">${work?.items.length ? action("train",`${log?.endedAt?"Открыть тренировку":log?.startedAt?"Продолжить тренировку":"Начать тренировку"} <svg><use href="#arrow"/></svg>`,"primary") : !plan ? `<button class="primary" data-go="plan">Импортировать программу <svg><use href="#arrow"/></svg></button>` : ""}${plan ? action("diary","Дневник дня") : ""}${displayStatus(selected)}</div></section>
  <div class="grid section"><section class="card"><h2>${work?.items.length ? "Упражнения на сегодня" : "Эта неделя"}</h2><div class="spacer">${work?.items.length ? listExercises(work.items) : weekStrip()}</div></section><div class="stack"><section class="card"><div class="meta">${work?.week ? `Неделя ${work.week}` : "Календарь"}</div><h2 class="spacer">${complete} ${plural(complete,["тренировка","тренировки","тренировок"])} за неделю</h2>${work?.items.length ? weekStrip() : ""}${work?.week && levels[work.week-1] ? `<p class="muted spacer">${levels[work.week-1]}</p>` : ""}</section><section class="card"><h2>Еженедельные замеры</h2><p class="muted spacer">${escape(measureStatus())}</p><button class="secondary spacer" data-go="progress">Открыть замеры</button></section></div></div>`;
}
function weekStrip() {
  const start=weekStart(selected);
  return `<div class="week spacer">${["Пн","Вт","Ср","Чт","Пт","Сб","Вс"].map((name,i)=>`<div class="week-label">${name}</div>`).join("")}${Array.from({length:7},(_,i)=>dayButton(offset(start,i),false)).join("")}</div>`;
}
function dayButton(key,outside) { const name=status(key); return `<button data-action="day" data-key="${key}" class="day ${name} ${key===selected?"selected":""} ${outside?"outside":""}" aria-label="${formatDate(key)}${name ? `, ${statuses[name]}` : ""}"><span>${Number(key.slice(-2))}</span><span class="day-symbol" aria-hidden="true">${statusSymbols[name] || ""}</span></button>`; }
function renderCalendar() {
  const first=`${month}-01`, start=weekStart(first);
  const count=Math.ceil((weekday(first)+new Date(dayDate(first).getFullYear(), dayDate(first).getMonth()+1,0).getDate())/7)*7;
  const work=workout(selected), log=session(selected);
  return `${pageHead("Календарь","История тренировок")}<div class="grid section"><section class="card"><div class="spread">${action("month","←","secondary",'data-offset="-1" aria-label="Предыдущий месяц"')}<h2>${escape(monthFormatter.format(dayDate(first)))}</h2>${action("month","→","secondary",'data-offset="1" aria-label="Следующий месяц"')}</div><div class="week spacer">${["Пн","Вт","Ср","Чт","Пт","Сб","Вс"].map(item=>`<div class="week-label">${item}</div>`).join("")}${Array.from({length:count},(_,i)=>{const key=offset(start,i);return dayButton(key,!key.startsWith(month));}).join("")}</div><div class="legend" aria-label="Обозначения">${["completed","partial","skipped","planned"].map(name=>`<span class="${name}"><b aria-hidden="true">${statusSymbols[name]}</b>${statuses[name]}</span>`).join("")}</div></section><section class="card stack"><div class="meta">${formatDate(selected)}</div><div class="spread"><h2>${escape(work?.name || "Запись дня")}</h2>${displayStatus(selected)}</div><p class="muted">${log?.diary?.notes ? escape(log.diary.notes) : work?.duration || "Запись можно добавить в дневник."}</p><div class="actions">${work?.items.length?action("train","Тренировка","primary"):""}${action("diary",log?"Открыть дневник":"Добавить запись")}</div></section></div>`;
}
function tasks(work) {
  return work.items.flatMap((item,i)=>Array.from({length:item.sets},(_,j)=>(item.side?["Левая","Правая"]:[""]).map(side=>({...item, i, set:j+1, sideName:side, key:`${i}:${j+1}:${side}`})))).flat();
}
function nextTask(log) { return tasks(log.workout).find(item=>!log.entries[item.key]); }
function timeLabel(seconds) { return `${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,"0")}`; }
function trackingField(label, name, value="", type="text", attrs="") {
  return `<label>${label}<input name="${name}" type="${type}" value="${escape(value)}" ${attrs}></label>`;
}
function renderTraining() {
  const log=session(selected), work=workout(selected);
  if (!work?.items.length) return renderToday();
  const item=log ? nextTask(log) : tasks(work)[0];
  const all=tasks(work), checked=Object.values(log?.entries||{}).filter(row=>!row.skipped).length;
  const processed=Object.keys(log?.entries||{}).length;
  const rest=log?.timer?.kind==="rest";
  const ended=!!log?.endedAt;
  const timerEnabled=item && (!ended || rest);
  const timerCue=rest ? "Отдых" : item?.clock ? "Таймер удержания / времени" : item?.hold ? "Таймер подхода с удержаниями" : "Секундомер подхода";
  const instructionNote=work.note ? `<p class="muted spacer">${escape(work.note)}</p>` : "";
  const progress=`<div class="spread"><h2>Ход тренировки</h2><small>${checked} / ${all.length} выполнено</small></div><div class="meter"><div style="width:${100*checked/all.length}%"></div></div>`;
  return `${pageHead(work.name,formatDate(selected))}<div class="grid section"><div class="stack">${instructionNote}<section class="card timer-card">${progress}${timerEnabled ? `<p class="meta spacer">${escape(timerCue)}</p><div class="timer-number" id="clock">0:00</div><p id="timer-done" class="muted" hidden>Время вышло</p><div class="actions spacer">${action("toggle-timer", "Старт", "primary", 'id="toggle"')}${action("reset-timer","Сброс")}${rest?action("end-rest","К подходу"):action("optional-rest","Отдых")}</div>` : `<p class="muted">${ended ? "Тренировка закрыта." : "Все подходы отмечены. Можно открыть дневник."}</p>`}</section>
  ${item && !ended ? `<section class="card"><div class="meta">Подход ${item.set} из ${item.sets}${item.sideName?` · ${item.sideName} сторона`:""}</div><h2 class="spacer">${escape(item.name)}</h2><p class="muted">${escape(item.target)} · отдых ${escape(item.restText)}</p><div class="spacer">${action("technique","Техника и иллюстрация","secondary",`data-id="${escape(item.id)}"`)}</div>
  <form id="set-form" data-set="${escape(item.key)}" class="stack spacer"><div class="fields">${item.clock?trackingField("Фактическое время, сек","actualHold","","number",'min="0" step="0.1" inputmode="decimal"'):trackingField("Фактические повторения","actualReps","","number",'min="0" step="1" inputmode="numeric"')}${item.hold?trackingField("Удержание за повтор, сек","actualHold","","number",'min="0" step="0.1"'):""}${item.id==="planche_lean"?trackingField("Смещение плеч, см","distance","","number",'step="0.1"'):""}${trackingField("Вариант / помощь","variation")}${trackingField("Боль или дискомфорт","pain")}${trackingField("Заметка","notes")}<label class="check"><input type="checkbox" name="clean"> Техника сохранена</label></div><div class="actions"><button class="primary" ${rest?"disabled":""}>Отметить подход</button>${rest?"":action("skip-set","Пропустить подход","quiet",`data-set="${escape(item.key)}"`)}</div></form></section>` : ""}
  <section class="card"><div class="actions">${ended && item ? action("resume","Возобновить") : !ended ? action("finish",processed===all.length?"Завершить тренировку":"Сохранить и завершить") : ""}${action("diary","Дневник дня",!item?"primary":"secondary")}</div></section></div><div class="stack"><section class="card"><h2>План занятия</h2><div class="spacer">${listExercises(work.items)}</div></section>${processed ? `<section class="card"><details><summary>Отмеченные подходы</summary>${entryList(log)}</details></section>` : ""}</div></div>`;
}
function clockData(log) {
  if (!log) return null;
  const item=nextTask(log);
  return log.timer || (item ? { kind:"work", limit:item.work, spent:0, since:null } : null);
}
function secondsSpent(timer) { return timer ? Math.floor((timer.spent+(timer.since ? Math.max(0,Date.now()-timer.since) : 0))/1000) : 0; }
function updateClock() {
  const display=$("#clock");
  if (!display) return;
  const timer=clockData(session(selected));
  if (!timer) return;
  const elapsed=secondsSpent(timer);
  const expired=timer.limit>0 && elapsed>=timer.limit;
  display.textContent=timeLabel(timer.limit ? Math.max(0,timer.limit-elapsed):elapsed);
  $("#toggle").textContent=expired?"Повторить":timer.since?"Пауза":elapsed?"Продолжить":"Старт";
  $("#timer-done").hidden=!expired;
  if (expired && timer.since) {
    timer.spent=timer.limit*1000; timer.since=null; save();
    if (navigator.vibrate) navigator.vibrate(140);
  }
}
function diaryText(key, log) {
  const info=log.diary;
  const records=log.workout?.items.length ? tasks(log.workout) : [];
  const rows=records.filter(item=>log.entries[item.key]).map(item=>{
    const row=log.entries[item.key];
    const result=row.skipped?"пропущен": [row.actualReps!=null?`${row.actualReps} повт.`:"",row.actualHold!=null?`${row.actualHold} сек`:"",row.distance!=null?`${row.distance} см`:"", row.clean?"техника сохранена":"",row.variation,row.pain?`дискомфорт: ${row.pain}`:"",row.notes].filter(Boolean).join(", ") || "выполнен";
    return `${item.name}, подход ${item.set}${item.sideName ? ` (${item.sideName})` : ""}: ${result}`;
  });
  const totals=log.workout?.items.flatMap((exercise,index)=>{
    const exerciseTasks=records.filter(item=>item.i===index);
    const sides=[...new Set(exerciseTasks.map(item=>item.sideName))];
    return sides.flatMap(side=>{
      const entries=exerciseTasks.filter(item=>item.sideName===side).map(item=>log.entries[item.key]).filter(row=>row&&!row.skipped);
      const groups=Map.groupBy ? Map.groupBy(entries,row=>row.variation || "Вариант не указан") : entries.reduce((result,row)=>{ const variation=row.variation || "Вариант не указан"; if (!result.has(variation)) result.set(variation,[]); result.get(variation).push(row); return result; },new Map());
      return Array.from(groups,([variant, readings])=>{
        const repetitions=readings.filter(row=>row.actualReps!=null).map(row=>row.actualReps);
        const times=exercise.clock?readings.filter(row=>row.actualHold!=null).map(row=>row.actualHold):[];
        const cleanTimes=exercise.clock?readings.filter(row=>row.clean && row.actualHold!=null).map(row=>row.actualHold):[];
        if (!repetitions.length && !times.length) return "";
        return `${exercise.name}${side?` (${side})`:""} / ${variant}: ${[repetitions.length?`объём ${repetitions.reduce((a,b)=>a+b,0)} повт.`:"",times.length?`суммарно ${times.reduce((a,b)=>a+b,0).toFixed(1)} сек`:"",cleanTimes.length?`лучший чистый подход ${Math.max(...cleanTimes)} сек`:""].filter(Boolean).join(", ")}`;
      }).filter(Boolean);
    });
  }) || [];
  const tests=state.tests.filter(test=>test.date===key).map(test=>`${test.metric}: ${test.value}${test.maximum!=null?`–${test.maximum}`:""} ${test.unit} (${test.method})${test.notes?` · ${test.notes}`:""}`);
  return [`Дневник тренировки — ${formatDate(key)}`,`Тренировка: ${log.workout?.name || "День без тренировки"}`,`Статус: ${statuses[log.status] || "Не указан"}`,log.startedAt&&log.endedAt?`Длительность: ${Math.max(1,Math.round((log.endedAt-log.startedAt)/60000))} мин`:"",`Сложность: ${info.difficulty||"—"}/10`,`Усталость: ${info.fatigue||"—"}/10`,`Самочувствие: ${info.condition||"—"}/10`,`Боль или дискомфорт: ${info.pain||"—"}`,`Заметки: ${info.notes||"—"}`,...(rows.length?["\nПодходы:",...rows]:[]),...(totals.length?["\nОбъём:",...totals]:[]),...(tests.length?["\nЗамеры:",...tests]:[])].filter(Boolean).join("\n");
}
function entryList(log) {
  return tasks(log.workout).filter(item=>log.entries[item.key]).map(item=>{const row=log.entries[item.key];return `<p class="record"><strong>${escape(item.name)} · ${item.set}${item.sideName?` · ${item.sideName}`:""}</strong><br><small>${row.skipped?"Пропущен":escape([row.actualReps!=null?`${row.actualReps} повт.`:"",row.actualHold!=null?`${row.actualHold} сек`:"",row.variation,row.notes].filter(Boolean).join(" · ") || "Выполнен")}</small></p>`;}).join("");
}
function renderDiary() {
  const log=session(selected), info=log?.diary||{};
  return `${pageHead("Дневник",formatDate(selected))}<div class="grid section"><form id="diary-form" class="card stack"><div class="spread"><h2>${escape(workout(selected)?.name||"Запись дня")}</h2>${displayStatus(selected)}</div><div class="fields">${[["Сложность, 1–10","difficulty"],["Усталость, 1–10","fatigue"],["Самочувствие, 1–10","condition"]].map(([label,name])=>trackingField(label,name,info[name],"number",'min="1" max="10" step="1" inputmode="numeric"')).join("")}<label>Статус<select name="status"><option value="">Автоматически</option>${Object.entries(statuses).filter(([id])=>id!=="planned").map(([id,name])=>`<option value="${id}" ${id===log?.status?"selected":""}>${name}</option>`).join("")}</select></label><label class="wide">Боль или дискомфорт<textarea name="pain">${escape(info.pain)}</textarea></label><label class="wide">Заметки<textarea name="notes" placeholder="Что получилось? Что изменить в следующий раз?">${escape(info.notes)}</textarea></label></div><div class="actions"><button class="primary">Сохранить дневник</button>${action("copy-diary","Копировать для ChatGPT")}${action("download-diary","Скачать TXT")}</div></form><section class="card"><h2>Подходы</h2><div class="spacer">${log?.workout?.items.length && Object.keys(log.entries).length ? entryList(log) : '<p class="muted">Подходы появятся после отметок в тренировке.</p>'}</div></section></div>`;
}
const METRICS = [["Вес","кг"],["Подтягивания","повт."],["Обычные отжимания","повт."],["Отжимания узким хватом","повт."],["Отжимания с наклоном","повт."],["Отжимания уголком","повт."],["Брусья","повт."],["Выход силой","повт."],["Planche Lean · удержание","сек"],["Planche Lean · смещение плеч","см"],["Закрытый горизонт","сек"],["Tuck Planche","сек"],["Лодочка на спине","сек"],["Уголок","сек"],["Активная компрессия","сек"],["Свободная стойка","сек"],["Стойка лицом к стене","сек"],["Стойка спиной к стене","сек"],["Передний вис","сек"],["Пальцы до пола","см"]];
function measureStatus() {
  const start=weekStart(today());
  const week=state.tests.filter(test=>test.date>=start&&test.date<=today()&&test.method==="Измерено");
  if (!week.length) return "На этой неделе замеров ещё нет.";
  if (!week.some(test=>test.metric==="Вес")) return "Силовые замеры есть. Добавьте вес за эту неделю.";
  if (!week.some(test=>test.unit==="повт." || test.unit==="сек")) return "Вес записан. Можно добавить силовые замеры.";
  return "Вес и силовые показатели за эту неделю записаны.";
}
function renderProgress() {
  const plan=currentPlan();
  return `${pageHead("Замеры","Отслеживание прогресса")}<p class="muted">${escape(measureStatus())}</p><div class="grid section"><form id="test-form" class="card stack"><h2>Добавить замер</h2><div class="fields"><label>Показатель<select name="preset" id="metric">${METRICS.map(([name,unit])=>`<option value="${escape(name)}" data-unit="${unit}">${escape(name)}</option>`).join("")}<option value="custom">Другой показатель</option></select></label>${trackingField("Дата","date",today(),"date","required")}
  <label class="wide" id="custom-metric" hidden>Название<input name="custom"></label>${trackingField("Результат / нижняя граница","value","","number",'required step="0.01" inputmode="decimal"')}${trackingField("Верхняя граница (если есть)","maximum","","number",'step="0.01" inputmode="decimal"')}${trackingField("Единица","unit","кг","text","required")}<label>Метод<select name="method"><option>Измерено</option><option>Оценка</option><option>Исторический результат</option></select></label><label class="wide">Вариант, подходы и условия<textarea name="notes" placeholder="Порядок, разминка, отдых, усталость, положение камеры"></textarea></label><label class="check wide"><input type="checkbox" name="verified"> Техника проверена</label></div><button class="primary">Сохранить замер</button></form><div class="stack"><section class="card"><h2>История замеров</h2><div class="spacer">${[...state.tests].reverse().sort((a,b)=>b.date.localeCompare(a.date)).map(test=>`<article class="record"><div class="spread"><h3>${escape(test.metric)}</h3><span class="tag">${escape(test.method)}</span></div><p>${test.value}${test.maximum!=null?`–${test.maximum}`:""} ${escape(test.unit)} · ${formatDate(test.date)}</p><small>${escape(test.notes)}${test.verified ? " · Техника проверена" : ""}</small></article>`).join("") || '<p class="muted">Здесь появятся новые записи.</p>'}</div></section>${plan?.baseline?`<section class="card"><details open><summary><strong>Исходные показатели и диагностика</strong></summary><p class="text-block spacer">${escape(plan.baseline)}</p></details></section>`:""}</div></div>`;
}
function renderPlan() {
  const plan=currentPlan();
  return `${pageHead("Программа","Расписание и данные")}<div class="grid section"><section class="card stack"><h2>${plan?"Загрузить новую версию":"Импортировать план"}</h2><p class="muted">Выберите исходный файл calisthenics_plan.txt. ${workoutAccount.profile.user ? "Программа будет доступна на устройствах с этим аккаунтом." : "Программа сохраняется в этом браузере. Для синхронизации войдите в аккаунт."}</p><form id="import-form" class="stack"><label>Файл программы<input type="file" name="source" accept=".txt,text/plain" required></label>${trackingField("Начало цикла","start",plan?today():weekStart(today()),"date","required")}<button class="primary">Импортировать</button></form><details><summary>Резервная копия</summary><div class="actions spacer">${action("backup","Скачать JSON")}<label class="pick">Восстановить JSON<input type="file" id="restore" accept=".json,application/json" class="file-hidden"></label></div><p class="muted spacer">Копия содержит ваши личные данные и дневники.</p></details></section><div class="stack">${plan?`<section class="card stack"><div class="meta">Текущий цикл</div><h2>${escape(plan.version)}</h2><p>${formatDate(plan.start)} — ${formatDate(offset(plan.start,plan.weeks*7-1))}</p><div>${plan.days.map((day,i)=>`<div class="record spread"><strong>${["Пн","Вт","Ср","Чт","Пт","Сб","Вс"][i]} · ${escape(day.name)}</strong><small>${escape(day.duration)}</small></div>`).join("")}</div></section><section class="card stack">${[["Профиль, цели и инвентарь",plan.profile],["Разминка",plan.warmup],["Прогрессия и безопасность",plan.progression]].filter(([,body])=>body).map(([name,body])=>`<details><summary>${name}</summary><p class="text-block spacer">${escape(body)}</p></details>`).join("")}<details><summary>Версии программы (${state.plans.length})</summary>${[...state.plans].reverse().map(item=>`<p class="record">${formatDate(item.start)} · ${escape(item.version)}</p>`).join("")}</details></section>`:""}</div></div>`;
}
function technique(id) {
  const work=workout(selected);
  const plan=state.plans.find(item=>item.id===work?.planId) || currentPlan();
  const candidates=work?.items||[];
  const item=candidates.find(item=>item.id===id);
  const extra=WARMUPS[id];
  const all=Object.values(plan?.templates||{}).flatMap(template=>template.items);
  const name=item?.name||all.find(exercise=>exercise.id===id)?.name||extra?.[0]||id;
  const groupLinks=(ids)=>ids.map(([key,label])=>action("technique",escape(label),"secondary",`data-id="${key}"`)).join("");
  const warmup=id==="warmup"||id==="warmup_short";
  const stretch=id==="stretch_short";
  let desc=plan?.instructions[id]||extra?.[1]||"";
  if (warmup) desc=plan?.warmup || "";
  $("#modal-content").innerHTML=`<div class="meta">Техника упражнения</div><h2 class="spacer">${escape(name)}</h2>${POSES[id]?`<canvas class="spacer" width="640" height="354" role="img" aria-label="Схема положения тела: ${escape(name)}"></canvas>`:""}<p class="text-block spacer">${escape(desc)}</p>${warmup?`<div class="actions spacer">${groupLinks([...Object.entries(WARMUPS).map(([key,[label]])=>[key,label]),["scapular_pushup","Лопаточные отжимания"],[work?.key==="pull_day"?"scapular_pullup":"pushup",work?.key==="pull_day"?"Лопаточные подтягивания":"Отжимания"]])}</div>`:""}${stretch?`<div class="actions spacer">${groupLinks([["hamstring_stretch","Задняя поверхность бедра"],["shoulder_stretch","Плечи с опорой"],["hip_flexor_stretch","Сгибатели бедра"]])}</div>`:""}${item?`<p class="muted spacer">${item.sets} × ${escape(item.target)} · отдых ${escape(item.restText)}</p>`:""}`;
  const canvas=$("#modal-content canvas");
  if (canvas) drawPose(canvas,id);
  if (!$("#modal").open) $("#modal").showModal();
}
function valuable(form,name) { return String(form.get(name)||"").trim(); }
function numeric(form,name) { const value=valuable(form,name); return value==="" ? null : Number(value); }
function startTraining() {
  const log=makeLog(selected);
  if (log.workout?.items.length && !log.startedAt) {
    log.startedAt=Date.now();
    save();
  }
  go("training");
}
function markSet(skipped, form, expected) {
  const log=session(selected), item=log && nextTask(log);
  if (!item || log.endedAt || log.timer?.kind==="rest" || item.key!==expected) {
    render(); notify("Тренировка обновилась. Проверьте текущий подход."); return;
  }
  log.entries[item.key]=skipped ? { skipped:true } : {
    actualHold:numeric(form,"actualHold") ?? (item.clock && secondsSpent(log.timer)>0 ? Math.min(secondsSpent(log.timer),item.work) : null),
    actualReps:numeric(form,"actualReps"), distance:numeric(form,"distance"), variation:valuable(form,"variation"),
    pain:valuable(form,"pain"), notes:valuable(form,"notes"), clean:form.has("clean")
  };
  const following=nextTask(log);
  const done=Object.values(log.entries).filter(entry=>!entry.skipped).length;
  log.status=done===tasks(log.workout).length ? "completed" : done ? "partial" : "skipped";
  log.timer=!skipped && following?.i===item.i && following.set!==item.set && item.rest>0 ? {limit:item.rest, kind:"rest", spent:0, since:Date.now()} : null;
  save(); render();
}
function saveDiary() {
  const form=$("#diary-form");
  if (!form.reportValidity()) return null;
  const data=new FormData(form), log=makeLog(selected);
  log.diary={ difficulty:numeric(data,"difficulty"), fatigue:numeric(data,"fatigue"), condition:numeric(data,"condition"), pain:valuable(data,"pain"), notes:valuable(data,"notes") };
  if (data.get("status")) log.status=data.get("status");
  save();
  return log;
}
function download(name, text, type) {
  const url=URL.createObjectURL(new Blob([text],{type}));
  const anchor=document.createElement("a"); anchor.href=url; anchor.download=name;
  document.body.append(anchor); anchor.click(); anchor.remove();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
}
async function copyDiary() {
  const log=saveDiary();
  if (!log) return;
  const text=diaryText(selected,log);
  try { await navigator.clipboard.writeText(text); notify("Текст дневника скопирован."); }
  catch {
    $("#modal-content").innerHTML=`<h2>Текст дневника</h2><label class="spacer">Выделите и скопируйте<textarea readonly>${escape(text)}</textarea></label>`;
    $("#modal").showModal(); $("#modal-content textarea").select();
  }
}

document.addEventListener("click", event=>{
  const button=event.target.closest("button");
  if (!button) return;
  if (button.dataset.go) { go(button.dataset.go); return; }
  const log=session(selected);
  switch(button.dataset.action) {
    case "technique": technique(button.dataset.id); break;
    case "train": startTraining(); break;
    case "diary": go("diary"); break;
    case "skip-set": markSet(true,null,button.dataset.set); break;
    case "account-mode": accountMode=button.dataset.mode; render(); break;
    case "cloud-refresh": void workoutAccount.sync(); break;
    case "cloud-import": void importBrowserData(button); break;
    case "cloud-signout": void signOutAccount(button); break;
    case "finish": {
      log.endedAt=Date.now(); log.timer=null;
      if (!log.status) log.status="skipped";
      save(); go("diary"); break;
    }
    case "resume": log.endedAt=null; save(); render(); break;
    case "toggle-timer": {
      const timer=log.timer ??= clockData(log);
      if (timer.limit && secondsSpent(timer)>=timer.limit) {timer.spent=0; timer.since=null;}
      if (timer.since) {timer.spent+=Math.max(0,Date.now()-timer.since); timer.since=null;}
      else timer.since=Date.now();
      save(); updateClock(); break;
    }
    case "reset-timer": if (log.timer) {log.timer.spent=0;log.timer.since=null;} save(); updateClock(); break;
    case "optional-rest": {
      const item=nextTask(log);
      log.timer={limit:item.rest || 60, kind:"rest", spent:0, since:Date.now()};
      save(); render(); break;
    }
    case "end-rest": log.timer=null; save(); render(); break;
    case "day": selected=button.dataset.key; go("calendar"); break;
    case "month": {
      const first=dayDate(`${month}-01`); first.setMonth(first.getMonth()+Number(button.dataset.offset));
      selected=dateKey(first); month=selected.slice(0,7); render(); break;
    }
    case "copy-diary": void copyDiary(); break;
    case "download-diary": {
      const diary=saveDiary(); if (diary) download(`diary-${selected}.txt`,diaryText(selected,diary),"text/plain;charset=utf-8"); break;
    }
    case "backup": download(`amplituda-${today()}.json`,JSON.stringify({ version:1,...state },null,2),"application/json"); break;
  }
});
document.addEventListener("submit", async event=>{
  const form=event.target;
  if (!["set-form","diary-form","import-form","test-form","account-form"].includes(form.id)) return;
  event.preventDefault();
  const data=new FormData(form);
  if (form.id==="set-form") markSet(false,data,form.dataset.set);
  if (form.id==="account-form") await submitAccount(form,data);
  if (form.id==="diary-form" && saveDiary()) {render();notify("Дневник сохранён.");}
  if (form.id==="import-form") {
    try {
      const file=data.get("source");
      if (file.size>1024*1024) throw Error("Размер файла должен быть меньше 1 МБ.");
      const source=await file.text();
      const plan=parsePlan(source);
      state.plans.push({...plan,id:crypto.randomUUID?.()||String(Date.now()),order:Date.now(),start:valuable(data,"start")});
      save(); go("today"); notify("План загружен.");
    } catch (error) { notify(error.message); }
  }
  if (form.id==="test-form") {
    const value=numeric(data,"value"), maximum=numeric(data,"maximum");
    if (maximum!=null && maximum<value) {notify("Верхняя граница должна быть не меньше результата."); return;}
    state.tests.push({id:crypto.randomUUID?.()||String(Date.now()),order:Date.now(),date:valuable(data,"date"),metric:data.get("preset")==="custom"?valuable(data,"custom"):valuable(data,"preset"), value, maximum, unit:valuable(data,"unit"),method:valuable(data,"method"),notes:valuable(data,"notes"),verified:data.has("verified")});
    if (save()) {render();notify("Замер сохранён.");}
  }
});
function restoreValid(copy) {
  const validLog=log=>log && log.entries && log.diary && (!log.workout || Array.isArray(log.workout.items));
  return copy?.version===1 && Array.isArray(copy.plans) && copy.plans.every(plan=>plan?.id && /^\d{4}-\d{2}-\d{2}$/.test(plan.start) && Array.isArray(plan.days) && plan.days.length===7 && plan.templates && plan.days.every(day=>Array.isArray(plan.templates[day.key]?.items))) && copy.logs && typeof copy.logs==="object" && !Array.isArray(copy.logs) && Object.values(copy.logs).every(validLog) && Array.isArray(copy.tests) && copy.tests.every(test=>test?.metric && /^\d{4}-\d{2}-\d{2}$/.test(test.date) && Number.isFinite(test.value));
}
document.addEventListener("change", async event=>{
  if (event.target.id==="metric") {
    const custom=event.target.value==="custom";
    $("#custom-metric").hidden=!custom;
    $("#custom-metric input").required=custom;
    $("#test-form [name=unit]").value=event.target.selectedOptions[0].dataset.unit||"";
  }
  if (event.target.id==="restore") {
    const file=event.target.files[0];
    event.target.value="";
    if (!file) return;
    try {
      const copy=JSON.parse(await file.text());
      if (!restoreValid(copy)) throw Error("Этот файл не похож на резервную копию Амплитуды.");
      const populated=state.plans.length || Object.keys(state.logs).length || state.tests.length;
      if (populated && !confirm("Заменить текущие данные содержимым резервной копии?")) return;
      Object.assign(state,{plans:copy.plans,logs:copy.logs,tests:copy.tests});
      if (save()) {go("today");notify("Резервная копия восстановлена.");}
    } catch (error) { notify(error.message); }
  }
});
setInterval(updateClock,250);
render();
workoutAccount.init();

function renderAccount() {
  const {user,ready,status,recovery,guestAvailable} = workoutAccount.profile;
  const head=pageHead("Аккаунт","Синхронизация устройств");
  if (!authClient || !ready) return `${head}<div class="card section account-card"><p class="muted">${authClient?"Проверяем вход…":"Синхронизация пока недоступна. Записи доступны в этом браузере."}</p></div>`;
  if (user && !recovery) return `${head}<div class="card section stack account-card"><h2>${escape(user.email || "Ваш аккаунт")}</h2><p class="muted" id="account-status" role="status">${escape(status)}</p><p>Войдите на другом устройстве с тем же email и паролем. Изменения появятся при открытии приложения или в течение нескольких секунд.</p>${guestAvailable?'<p class="muted">На этом устройстве есть записи, сделанные до входа. Их можно добавить в аккаунт.</p>':""}<div class="actions">${guestAvailable?action("cloud-import","Добавить записи этого браузера","primary"):""}${action("cloud-refresh","Синхронизировать сейчас")}${action("cloud-signout","Выйти на этом устройстве","quiet")}</div></div>`;
  const mode=recovery ? "update" : accountMode;
  const labels={ signin:"Войти", signup:"Создать аккаунт", reset:"Получить ссылку", update:"Сохранить новый пароль" };
  return `${head}<form class="card section stack account-card" id="account-form" data-mode="${mode}"><h2>${labels[mode]}</h2>
  ${mode!=="update"?trackingField("Email","email","","email",'autocomplete="username" required'):""}
  ${mode!=="reset"?trackingField(mode==="update"?"Новый пароль":"Пароль","password","","password",`autocomplete="${mode==="signin"?"current-password":"new-password"}" required ${mode==="signin"?"":'minlength="10"'}`):""}
  ${mode==="signup"?'<p class="muted">Для регистрации используйте email своего аккаунта Supabase. На него придёт ссылка подтверждения.</p>':""}
  <p class="muted" id="auth-feedback" role="status" hidden></p>
  <div class="actions"><button class="primary">${labels[mode]}</button>${mode==="signin"?action("account-mode","Создать аккаунт","secondary",'data-mode="signup"')+action("account-mode","Забыли пароль?","quiet",'data-mode="reset"'): mode!=="update"?action("account-mode","К входу","quiet",'data-mode="signin"'):""}</div></form>`;
}

function authMessage(error) {
  const messages={ invalid_credentials:"Проверьте email и пароль.", email_not_confirmed:"Сначала подтвердите email по ссылке из письма.", over_email_send_rate_limit:"Письмо уже запрашивали недавно. Попробуйте позже.", signup_disabled:"Создание аккаунтов сейчас отключено.", weak_password:"Выберите более длинный пароль.", email_address_not_authorized:"Введите email своего аккаунта Supabase. На другие адреса проект пока не может отправлять письма." };
  return messages[error?.code] || "Не удалось выполнить запрос. Проверьте соединение и попробуйте ещё раз.";
}

async function submitAccount(form,data) {
  if (!authClient) return;
  const button=form.querySelector('button[type="submit"],button:not([type])');
  const feedback=form.querySelector("#auth-feedback");
  const email=valuable(data,"email"), password=String(data.get("password")||"");
  const redirect=new URL(location.pathname,location.origin).href;
  button.disabled=true;
  feedback.hidden=false;
  feedback.textContent="Выполняем запрос…";
  try {
    const mode=form.dataset.mode;
    if (mode==="signin") {
      const {error}=await authClient.auth.signInWithPassword({email,password});
      if (error) throw error;
    } else if (mode==="signup") {
      const {error,data:result}=await authClient.auth.signUp({email,password,options:{emailRedirectTo:redirect}});
      if (error) throw error;
      if (!result.session) feedback.textContent="Запрос отправлен. Подтвердите email по ссылке из письма, затем войдите на обоих устройствах.";
    } else if (mode==="reset") {
      const {error}=await authClient.auth.resetPasswordForEmail(email,{redirectTo:redirect});
      if (error) throw error;
      feedback.textContent="Если аккаунт существует, на почту придёт ссылка для сброса пароля.";
    } else if (mode==="update") {
      const {error}=await authClient.auth.updateUser({password});
      if (error) throw error;
      workoutAccount.profile.recovery=false;
      render(); void workoutAccount.sync();
      notify("Пароль обновлён.");
    }
  } catch (error) { feedback.textContent=authMessage(error); }
  finally { button.disabled=false; }
}

async function importBrowserData(button) {
  button.disabled=true;
  try {
    const saved=await workoutAccount.importGuest();
    notify(saved?"Записи этого браузера добавлены в аккаунт.":"Записи сохранены в браузере. Синхронизация повторится автоматически.");
  } catch { notify("Не удалось перенести записи. Попробуйте ещё раз."); }
  finally { button.disabled=false; }
}

async function signOutAccount(button) {
  button.disabled=true;
  try {
    await workoutAccount.sync();
    const {error}=await authClient.auth.signOut({scope:"local"});
    if (error) throw error;
    accountMode="signin";
  } catch { notify("Не удалось выйти из аккаунта. Попробуйте ещё раз."); }
  finally { button.disabled=false; }
}
