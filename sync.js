"use strict";

const emptyWorkoutData = () => ({ plans: [], logs: {}, tests: [] });
const hasWorkoutData = snapshot => Boolean(snapshot.plans.length || Object.keys(snapshot.logs).length || snapshot.tests.length);
const accountDataKey = id => `amplituda.account.v1.${id}`;
const syncSnapshotTable = "amplituda_accounts";

function equalSyncValue(left, right) {
  if (Object.is(left, right)) return true;
  if (!left || !right || typeof left !== "object" || typeof right !== "object" || Array.isArray(left) !== Array.isArray(right)) return false;
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length && keys.every(key => Object.hasOwn(right,key) && equalSyncValue(left[key],right[key]));
}

function snapshotItems(items) {
  const used = new Map();
  return items.map((item, index) => {
    const fingerprint = JSON.stringify([item.date,item.metric,item.value,item.maximum,item.unit,item.method,item.notes,item.verified]);
    const seen = used.get(fingerprint) || 0;
    used.set(fingerprint, seen + 1);
    const id = item.id || `legacy:${fingerprint}:${seen}`;
    return { ...item, id, order: item.order ?? index };
  });
}

function mergeSnapshots(base, local, remote) {
  function mapMerge(before, ours, theirs, resolve) {
    return Object.fromEntries([...new Set([...Object.keys(theirs),...Object.keys(ours),...Object.keys(before)])].flatMap(key => {
      const get = source => Object.hasOwn(source,key) ? source[key] : undefined;
      const value = resolve(get(before),get(ours),get(theirs));
      return value === undefined ? [] : [[key,value]];
    }));
  }
  function resolve(before, ours, theirs) {
    return equalSyncValue(before,ours) ? theirs : ours;
  }
  function mergeLog(before, ours, theirs) {
    if (equalSyncValue(before,ours)) return theirs;
    if (!ours || !theirs) return ours;
    if (ours.workout && theirs.workout && !equalSyncValue(ours.workout,theirs.workout)) {
      const ownProgress = Object.keys(ours.entries).length;
      const cloudProgress = Object.keys(theirs.entries).length;
      const selected = cloudProgress > ownProgress ? theirs : ours;
      return { ...selected, diary: mapMerge(before?.diary || {},ours.diary,theirs.diary,resolve) };
    }
    const merged = mapMerge(before || {},ours,theirs,resolve);
    merged.entries = mapMerge(before?.entries || {},ours.entries,theirs.entries,resolve);
    merged.diary = mapMerge(before?.diary || {},ours.diary,theirs.diary,resolve);
    if (!merged.workout) merged.workout = ours.workout || theirs.workout || null;
    if (ours.startedAt && theirs.startedAt) merged.startedAt = Math.min(ours.startedAt,theirs.startedAt);
    if (merged.workout && !merged.endedAt && ![ours.status,theirs.status].includes("completed")) {
      const entries = Object.values(merged.entries);
      if (entries.length) merged.status = entries.some(entry=>!entry.skipped) ? "partial" : "skipped";
    }
    return merged;
  }
  function mergeList(name) {
    const keyed = list => Object.fromEntries(snapshotItems(list).map(item=>[item.id,item]));
    return Object.values(mapMerge(keyed(base[name]),keyed(local[name]),keyed(remote[name]),resolve))
      .sort((a,b)=>a.order-b.order || a.id.localeCompare(b.id));
  }
  return { plans:mergeList("plans"), logs:mapMerge(base.logs,local.logs,remote.logs,mergeLog), tests:mergeList("tests") };
}

function createWorkoutAccount({ storage, authClient, getLocal, applyLocal, refreshUi }) {
  const profile = { user:null, ready:!authClient, status:"", recovery:false, guestAvailable:false };
  let baseline = emptyWorkoutData();
  let pending = null;
  let scheduled;
  let running = null;
  let activateAfter = null;

  function readStored(key, fallback) {
    try { return JSON.parse(storage.getItem(key)) || fallback; }
    catch { return fallback; }
  }
  function storeLocal(id, snapshot) {
    storage.setItem(accountDataKey(id),JSON.stringify({ base:baseline, local:snapshot }));
  }
  function updateStatus(text, redraw=false) {
    profile.status = text;
    refreshUi(redraw);
  }
  function activate(event, session) {
    const user = session?.user || null;
    const previous = profile.user?.id;
    profile.ready = true;
    if (event === "PASSWORD_RECOVERY") profile.recovery = true;
    if (previous !== user?.id) {
      clearTimeout(scheduled);
      profile.user = user;
      if (!user) profile.recovery = false;
      profile.guestAvailable = hasWorkoutData(readStored("amplituda.v1",emptyWorkoutData()));
      const cached = user ? readStored(accountDataKey(user.id),{}) : {};
      baseline = cached.base || emptyWorkoutData();
      applyLocal(user ? (cached.local || emptyWorkoutData()) : readStored("amplituda.v1",emptyWorkoutData()),event !== "INITIAL_SESSION");
      updateStatus(user ? "Проверяем синхронизацию…" : "",true);
      if (user) void sync();
    } else refreshUi(event === "PASSWORD_RECOVERY" || event === "INITIAL_SESSION");
  }
  function directActivate(event, session) {
    if (running) { activateAfter={event,session}; return; }
    activate(event,session);
  }
  async function exchange(id) {
    const table = () => authClient.from(syncSnapshotTable);
    for (let attempt=0;attempt<4;attempt++) {
      const { data: row,error } = await table().select("revision,snapshot").eq("user_id",id).maybeSingle();
      if (error) throw error;
      if (activateAfter && activateAfter.session?.user?.id !== id) return false;
      const remote = row?.snapshot || emptyWorkoutData();
      const sent = structuredClone(getLocal());
      const merged = mergeSnapshots(baseline,sent,remote);
      if (!equalSyncValue(merged,remote)) {
        const result = row
          ? await table().update({ snapshot:merged,revision:row.revision+1 }).eq("user_id",id).eq("revision",row.revision).select("revision").maybeSingle()
          : await table().insert({ user_id:id,snapshot:merged }).select("revision").maybeSingle();
        if (result.error && result.error.code !== "23505") throw result.error;
        if (!result.data) continue;
      }
      if (activateAfter && activateAfter.session?.user?.id !== id) return false;
      const latest = getLocal();
      const next = mergeSnapshots(sent,latest,merged);
      const changed = !equalSyncValue(latest,next);
      baseline = merged;
      if (changed) applyLocal(next,false);
      storeLocal(id,next);
      if (!equalSyncValue(next,merged)) queue(0);
      updateStatus(equalSyncValue(next,merged)?"Данные синхронизированы":"Сохраняем изменения…",changed);
      return true;
    }
    throw Error("Concurrent cloud update");
  }
  async function sync() {
    if (!profile.user || profile.recovery) return false;
    if (running) return running;
    const id = profile.user.id;
    running = exchange(id).catch(() => {
      updateStatus("Связаться с облаком не удалось. Изменения сохранены в этом браузере.");
      return false;
    });
    try { return await running; }
    finally {
      running = null;
      if (activateAfter) {
        const {event,session}=activateAfter;
        activateAfter=null;
        activate(event,session);
      }
    }
  }
  function queue(delay=300) {
    clearTimeout(scheduled);
    scheduled=setTimeout(async ()=>{
      if (running) await running;
      void sync();
    },delay);
  }
  function save() {
    if (profile.user) {
      storeLocal(profile.user.id,getLocal());
      updateStatus("Сохраняем изменения…");
      queue();
    } else storage.setItem("amplituda.v1",JSON.stringify(getLocal()));
  }
  async function importGuest() {
    if (!profile.user) return false;
    const before = readStored("amplituda.v1",emptyWorkoutData());
    if (!hasWorkoutData(before)) return false;
    const id = profile.user.id;
    applyLocal(mergeSnapshots(emptyWorkoutData(),getLocal(),before),true);
    save();
    if (running) await running;
    const synced = await sync();
    if (synced && profile.user?.id === id && equalSyncValue(before,readStored("amplituda.v1",emptyWorkoutData()))) {
      storage.removeItem("amplituda.v1");
      profile.guestAvailable = false;
      refreshUi(true);
    }
    return synced;
  }
  function init() {
    if (!authClient) return;
    authClient.auth.onAuthStateChange((event,session)=>{
      setTimeout(()=>directActivate(event,session),0);
    });
    window.addEventListener("focus",()=>void sync());
    window.addEventListener("online",()=>void sync());
    document.addEventListener("visibilitychange",()=>{ if (!document.hidden) void sync(); });
    setInterval(()=>{ if (!document.hidden) void sync(); },15000);
  }
  return { profile, init, sync, save, importGuest };
}

if (typeof module !== "undefined") module.exports = { createWorkoutAccount, emptyWorkoutData, mergeSnapshots };
