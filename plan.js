"use strict";
const WEEKDAY_TITLES = ["Горизонт A", "Стойка и гибкость", "Тяговая тренировка", "Гибкость и мобильность", "Горизонт B", "Стойка и гибкость", "Отдых"];
const WEEKDAY_KEYS = ["horizon_a", "handstand_day", "pull_day", "mobility_day", "horizon_b", "handstand_day", "rest_day"];
const WARMUPS = {
  arm_circles: ["Вращения руками", "15 вперёд и 15 назад. Плавно увеличивайте амплитуду."],
  wrist_rocks: ["Перенос веса на кисти", "На четвереньках плавно перенесите вес вперёд. Ладони на полу."],
  reverse_wrist_rocks: ["Перенос веса с разворотом кистей", "Разверните пальцы в сторону коленей в комфортном диапазоне. Переносите вес без сильного давления."],
  cat_cow: ["Кошка-корова", "На четвереньках мягко чередуйте округление спины и возвращение к лёгкому прогибу."],
  pelvic_tilt: ["Подкручивание таза", "Лягте на спину и согните колени. На выдохе слегка подкрутите таз."]
};
function parsePlan(source) {
  const lines = source.replace(/^\uFEFF/, "").split(/\r?\n/).map(line => line.trim());
  const sections = {};
  let section = 0;
  for (const line of lines) {
    const heading = line.match(/^(\d+)\. [А-ЯЁ]/u);
    if (heading) section = Number(heading[1]);
    else (sections[section] ??= []).push(line);
  }
  const title = sections[0].filter(Boolean)[0];
  const version = sections[0].find(line => /Версия/i.test(line)) || "Импортированная программа";
  const weeks = Number(version.match(/Цикл:\s*(\d+)/i)?.[1]) || 4;
  const schedule = (sections[3] || []).filter(line => /^(ПН|ВТ|СР|ЧТ|ПТ|СБ|ВС):/.test(line));
  const days = ["ПН", "ВТ", "СР", "ЧТ", "ПТ", "СБ", "ВС"].map((day, i) => {
    const entry = schedule.find(line => line.startsWith(`${day}:`))?.slice(3).replace(/\.$/, "").trim();
    const [name, duration] = entry?.split(/,\s*/) || [];
    return { key: WEEKDAY_KEYS[i], name: name ? name[0].toUpperCase() + name.slice(1) : WEEKDAY_TITLES[i], duration: duration || "" };
  });
  const instructions = Object.fromEntries((sections[6] || []).flatMap(line => {
    const match = line.match(/^([a-z_]+):\s*(.+)$/);
    return match ? [[match[1], match[2]]] : [];
  }));
  Object.assign(instructions, Object.fromEntries(Object.entries(WARMUPS).map(([id, [, info]]) => [id, info])));
  const templates = { rest_day: { items: [], note: "Отдых и обычная повседневная активность." } };
  let template;
  for (const line of sections[5] || []) {
    const heading = line.match(/—\s*([a-z_]+)(?:$|:)/);
    if (heading) template = templates[heading[1]] ??= { items: [], note: "" };
    else if (template && /^[a-z_]+\s*\|/.test(line)) {
      const [id, name, setCount, target, rest] = line.split("|").map(value => value.trim());
      const amount = target?.match(/^(\d+)(?:[–—-](\d+))?\s*(мин|сек|повторени[йяе])/);
      if (!name || !/^\d+$/.test(setCount) || !amount) throw Error(`Проверьте строку упражнения ${id}.`);
      const sets = Number(setCount);
      const clock = !amount[3].startsWith("повтор");
      const work = clock ? Number(amount[1]) * (amount[3] === "мин" ? 60 : 1) : Number(target.match(/удержание\s+(\d+)/)?.[1] || 0) * Number(amount[1]);
      if (sets < 1 || sets > 30 || work > 3600 || Number(amount[1]) < 1) throw Error(`Проверьте дозировку упражнения ${id}.`);
      template.items.push({ id, name, sets, target, rest: Number(rest?.match(/^\d+/)?.[0] || 0), restText: rest || "—", side: /на сторону/.test(target), clock, work, minimum: Number(amount[1]), hold: Number(target.match(/удержание\s+(\d+)/)?.[1] || 0) });
    } else if (template && line) template.note += `${template.note ? " " : ""}${line}`;
  }
  if (!title || !sections[2]?.length || weeks > 52 || days.some(day => day.key !== "rest_day" && !templates[day.key]?.items.length)) throw Error("Ожидается TXT с разделами исходных показателей, расписания и тренировок, как в calisthenics_plan.txt.");
  const categories = { profile: 1, baseline: 2, warmup: 4, progression: 7 };
  const sourceDetails = Object.fromEntries(Object.entries(categories).map(([key, n]) => [key, (sections[n] || []).join("\n").trim()]));
  return { title, version, weeks, days, templates, instructions, ...sourceDetails };
}

// Coordinates follow the same joint order in all drawings for consistent silhouettes.
const POSES = {
  assisted_tuck: [[192,58,18],[181,76],[144,106],[[173,112],[166,157]],[[187,114],[185,157]],[[182,115],[139,151]],[[181,122],[149,151]],"blocks"],
  planche_lean: [[245,59,18],[230,79],[144,108],[[215,119],[196,158]],[[228,116],[207,158]],[[100,128],[52,155]],[[105,131],[62,157]]],
  pseudo_pushup: [[246,99,19],[229,112],[145,126],[[204,91],[193,154]],[[215,91],[209,156]],[[100,137],[55,156]],[[106,141],[60,157]]],
  pushup: [[240,98,19],[219,108],[128,125],[[189,91],[192,156]],[[202,92],[207,157]],[[83,139],[43,156]],[[94,145],[57,157]]],
  scapular_pushup: [[244,64,18],[223,83],[136,108],[[218,117],[214,157]],[[232,115],[231,157]],[[90,133],[51,156]],[[99,136],[60,157]]],
  hollow_hold: [[54,129,20],[77,139],[150,151],[[59,114],[27,96]],[[64,110],[39,92]],[[197,134],[243,112]],[[196,139],[252,118]]],
  wall_walk: [[169,116,18],[181,101],[230,69],[[174,129],[164,157]],[[185,131],[181,157]],[[269,59],[302,44]],[[273,67],[302,52]],"wall"],
  handstand_wall_chest: [[277,123,17],[268,109],[265,69],[[268,132],[266,156]],[[282,132],[282,156]],[[270,38],[276,12]],[[278,38],[288,11]],"wall"],
  pike_compression: [[105,64,18],[108,82],[113,148],[[126,115],[146,156]],[[112,116],[129,156]],[[170,125],[225,115]],[[174,130],[236,121]]],
  pullup: [[151,31,20],[150,57],[152,113],[[111,79],[110,42]],[[189,79],[189,42]],[[144,134],[157,156]],[[162,134],[174,155]],"bar"],
  scapular_pullup: [[150,64,19],[150,86],[150,125],[[123,60],[108,41]],[[177,60],[192,41]],[[143,141],[145,156]],[[158,141],[162,156]],"bar"],
  active_hang: [[150,71,19],[150,91],[150,128],[[127,65],[111,41]],[[174,65],[189,41]],[[143,144],[143,156]],[[156,143],[159,156]],"bar"],
  hanging_knee_raise: [[146,65,19],[144,87],[143,129],[[119,61],[105,41]],[[164,63],[181,41]],[[188,109],[206,144]],[[199,114],[219,147]],"bar"],
  pike_pushup: [[223,122,19],[206,113],[153,64],[[187,113],[211,156]],[[193,107],[225,156]],[[106,109],[67,156]],[[114,112],[78,156]]],
  dead_bug: [[66,148,19],[91,145],[146,151],[[97,110],[92,74]],[[64,138],[32,129]],[[162,106],[201,107]],[[197,147],[250,147]]],
  hamstring_stretch: [[56,146,20],[78,145],[147,151],[[107,107],[147,87]],[[105,116],[153,99]],[[160,94],[168,40]],[[190,147],[242,151]],"strap"],
  hip_flexor_stretch: [[143,56,19],[147,77],[152,117],[[167,100],[185,121]],[[165,106],[195,119]],[[191,118],[204,156]],[[119,153],[65,153]]],
  butterfly: [[150,66,19],[150,85],[150,134],[[123,108],[144,149]],[[177,108],[156,149]],[[102,140],[145,154]],[[198,140],[155,154]]],
  shoulder_stretch: [[202,111,18],[185,115],[118,108],[[221,106],[271,106]],[[219,111],[258,111]],[[123,153],[78,155]],[[138,153],[99,156]],"bench"],
  open_book: [[68,133,19],[93,144],[153,151],[[127,122],[177,115]],[[69,107],[37,81]],[[192,132],[189,157]],[[207,139],[200,157]]],
  bird_dog: [[200,93,18],[180,102],[123,104],[[178,129],[179,156]],[[216,100],[262,98]],[[118,153],[85,156]],[[81,105],[41,105]]],
  glute_bridge: [[65,148,18],[86,144],[147,112],[[114,151],[149,153]],[[121,148],[158,151]],[[186,109],[203,156]],[[199,112],[222,156]]],
  arm_circles: [[149,42,18],[149,62],[150,115],[[117,46],[102,20]],[[185,71],[216,50]],[[139,136],[133,156]],[[163,134],[175,156]],"circle"],
  wrist_rocks: [[197,90,18],[178,104],[112,104],[[168,128],[160,156]],[[182,131],[174,156]],[[107,148],[72,154]],[[118,150],[81,157]]],
  reverse_wrist_rocks: [[182,88,18],[165,105],[104,104],[[163,127],[163,156]],[[178,129],[178,156]],[[110,151],[73,156]],[[122,152],[89,156]],"wrist"],
  cat_cow: [[203,119,18],[181,105],[111,99],[[184,130],[179,156]],[[195,129],[194,156]],[[118,149],[81,157]],[[128,149],[97,157]],"arch"],
  pelvic_tilt: [[57,148,18],[78,148],[138,148],[[103,154],[134,154]],[[109,151],[139,151]],[[177,112],[208,157]],[[184,114],[218,157]]]
};
function drawPose(canvas, id) {
  const pose = POSES[id];
  if (!pose) { canvas.hidden = true; return; }
  const c = canvas.getContext("2d");
  c.scale(2, 2);
  const [head, shoulder, hip, nearArm, farArm, nearLeg, farLeg, prop] = pose;
  function path(points, color, width) {
    c.beginPath(); c.moveTo(...points[0]);
    for (const point of points.slice(1)) c.lineTo(...point);
    c.strokeStyle = color; c.lineWidth = width; c.lineCap = "round"; c.lineJoin = "round"; c.stroke();
  }
  path([[22,162],[307,162]], "#435449", 1);
  if (prop === "wall") path([[307,10],[307,162]], "#718e75", 4);
  if (prop === "bar") path([[83,39],[218,39]], "#a4bda8", 4);
  if (prop === "bench") path([[239,114],[283,114],[283,160]], "#718e75", 6);
  if (prop === "blocks") path([[157,160],[191,160]], "#a4bda8", 6);
  if (prop === "strap") path([[149,90],[177,45],[166,38]], "#a4bda8", 2);
  if (prop === "wrist") path([[154,160],[164,156]], "#a4bda8", 4);
  if (prop === "circle") {
    c.beginPath(); c.arc(107, 54, 35, .9, 4.4); c.strokeStyle = "#718e75"; c.lineWidth = 2; c.stroke();
  }
  path([hip,...farLeg], "#75956f", 7); path([shoulder,...farArm], "#75956f", 7);
  path([hip,...nearLeg], "#cced9a", 8); path([shoulder,...nearArm], "#dbfa94", 8);
  const torso = prop === "arch" ? [shoulder,[150,88],hip] : [shoulder,hip];
  path(torso, "#dbfa94", 15);
  c.beginPath(); c.arc(head[0],head[1],head[2] * .47,0,Math.PI*2); c.fillStyle="#dbfa94"; c.fill();
}
if (typeof module !== "undefined") module.exports = { parsePlan, POSES };
