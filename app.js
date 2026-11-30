import { characterBuilder } from "./characters.js?v=20261130-faceid";

const el = (id) => document.getElementById(id);
let base = localStorage.getItem("comfy-mobile-worker") || "https://comfy-mobile.trustsignalbot.workers.dev";
let pass = "", session = "", loginVersion = 0;
let remembered;
try { remembered = JSON.parse(localStorage.getItem("comfy-mobile-session") || "null"); } catch (_) {}
let timer;
const STAGE = { queued: "受付に届いた。PCが拾うのを待ってる", processing: "PCで描いてる", done: "できた", delivery_queued: "Discordへ送る順番待ち", delivering: "Discordへ送ってる" };
el("workerUrl").value = base;
el("pass").value = localStorage.getItem("comfy-mobile-pass") || "";
const head = () => pass ? { "x-comfy-pass": pass } : session ? { authorization: "Bearer " + session } : {};
const post = body => ({ method: "POST", body: JSON.stringify(body) });
async function api(path, options = {}) {
  let response;
  const ctrl = new AbortController(), wait = setTimeout(() => ctrl.abort(), 20000);
  try { response = await fetch(base.replace(/\/$/, "") + path, { ...options, signal: ctrl.signal, headers: { "content-type": "application/json", ...head(), ...(options.headers || {}) } }); }
  catch (error) { throw new Error(error.name === "AbortError" ? "受付から20秒返事がない。もう一度押してみて" : "受付に届かない(電波かWorker URLを確認)"); }
  finally { clearTimeout(wait); }
  if (!response.ok) {
    const error = new Error(response.status === 401 ? "ログインを確認できませんでした。" : "受付がエラーを返しました(" + response.status + ")");
    error.status = response.status;
    if (response.status === 401 && session && !el("account").hidden) {
      logout();
      el("connectNote").textContent = "ログインの有効期限が切れました。もう一度ログインしてください。";
    }
    throw error;
  }
  return response.status === 204 ? null : response.json();
}
async function imageUrl(id, n = 0) {
  const response = await fetch(base + "/api/images/" + id + (n ? "?n=" + n : ""), { headers: head() });
  if (!response.ok) throw new Error("image fetch failed");
  return URL.createObjectURL(await response.blob());
}
// 11-10: 枚数2〜4のとき2枚目以降をここへ並べる(以前は1枚目しか出していなかった)
function clearMore() { const box = el("moreImages"); box.querySelectorAll("img").forEach((img) => { if (img.src.startsWith("blob:")) URL.revokeObjectURL(img.src); }); box.replaceChildren(); }
function showMore(urls) {
  clearMore();
  urls.forEach((url, index) => {
    const img = document.createElement("img");
    img.alt = "生成結果 " + (index + 2) + "枚目";
    img.src = url;
    el("moreImages").append(img);
  });
}
const LORA_NAMES = [
  [/^fusohlocal_v1[\\/]fusohlocal_v1\.safetensors$/i, () => "扶桑・自前学習の完成版(おすすめ・強さ0.7)"],
  [/^fusohlocal_v1[\\/]fusohlocal_v1-0*(\d+)\.safetensors$/i, (m) => "扶桑・自前学習の途中保存(" + m[1] + "周目)"],
  [/^fusoh_v0/i, () => "扶桑 v0・手描き風(旧・PixAI製)"],
  [/^fusoh_v2/i, () => "扶桑 v2・漫画風"],
  [/^itsumono/i, () => "いつもの(twitter用)"],
];
const LORA_HIDE = /minimax_h3|h3-image/i; // 動画(H3)用。この画面の絵のモデルには効かない
function loraName(value) { for (const [re, f] of LORA_NAMES) { const m = value.match(re); if (m) return f(m); } return value.split(/[\\/]/).pop().replace(/\.safetensors$/i, ""); }
function loraList(values) { return values.filter((v) => !LORA_HIDE.test(v)).map((v, i) => ({ v, i, rank: LORA_NAMES.findIndex(([re]) => re.test(v)) })).sort((a, b) => (a.rank < 0 ? 99 : a.rank) - (b.rank < 0 ? 99 : b.rank) || a.i - b.i).map((x) => x.v); }
function options(id, values, allowNone, label = (v) => v) { const select = el(id); select.replaceChildren(); if (allowNone) select.add(new Option("なし(使わない)", "")); values.forEach((value) => select.add(new Option(label(value), value))); }
const builder = characterBuilder(el, api);
function save() {
  const data = {};
  for (const id of ["checkpoint", "lora1", "lora2", "strength1", "strength2", "positive", "negative", "size", "count", "steps", "cfg", "sampler", "scheduler", "seed"]) data[id] = el(id).value;
  data.builder = builder.snapshot();
  localStorage.setItem("comfy-mobile-settings", JSON.stringify(data));
}
function restore() {
  let data = {};
  try { data = JSON.parse(localStorage.getItem("comfy-mobile-settings") || "{}") || {}; } catch (_) {}
  for (const [id, value] of Object.entries(data)) {
    const control = el(id);
    if (!control || typeof value !== "string" || !control.closest("#jobForm") || control.closest("#characterBuilder")) continue;
    if (control instanceof HTMLSelectElement && !Array.from(control.options).some(option => option.value === value)) continue;
    control.value = value;
  }
  if (!el("negative").value.trim()) el("negative").value = el("negative").defaultValue;
  builder.restore(data.builder);
}

function workerBase() {
  try {
    const url = new URL(el("workerUrl").value.trim());
    const loopback = ["localhost", "127.0.0.1"].includes(url.hostname);
    if (!(url.protocol === "https:" || (loopback && url.protocol === "http:")) ||
        url.username || url.password || url.pathname !== "/" || url.search || url.hash) throw new Error();
    return url.origin;
  } catch {
    el("workerSettings").open = true;
    throw new Error("接続先の設定でWorker URLを確認してください。");
  }
}

async function connect() {
  const cap = await api("/api/capabilities");
  options("checkpoint", cap.checkpoints || [], false);
  options("lora1", loraList(cap.loras || []), true, loraName);
  options("lora2", loraList(cap.loras || []), true, loraName);
  restore();
  localStorage.setItem("comfy-mobile-worker", base);
  localStorage.removeItem("comfy-mobile-pass");
  el("pass").value = "";
  el("connectionCard").hidden = true;
  el("jobForm").hidden = false;
  el("account").hidden = false;
  el("registerFace").hidden = !pass || !window.PublicKeyCredential;
  el("connection").textContent = cap.checkpoints?.length ? "接続しました" : "接続しました。PCからモデル一覧が届くまでお待ちください。";
  builder.load();
}

function logout() {
  loginVersion++;
  localStorage.removeItem("comfy-mobile-session");
  remembered = null;
  pass = session = "";
  el("pass").value = "";
  clearTimeout(timer);
  const image = el("image");
  if (image.src.startsWith("blob:")) URL.revokeObjectURL(image.src);
  image.removeAttribute("src");
  image.hidden = true;
  delete image.dataset.jobId;
  clearMore();
  el("result").hidden = true;
  el("jobForm").hidden = true;
  el("account").hidden = true;
  el("accountNote").textContent = "";
  el("connectionCard").hidden = false;
  el("passLogin").open = false;
  el("connection").textContent = "顔認証または合言葉でログインできます";
  el("connectNote").textContent = "";
  builder.reset();
}

const decode64 = value => Uint8Array.from(atob(value.replaceAll("-", "+").replaceAll("_", "/")), c => c.charCodeAt(0));
const encode64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");

async function passkey(register) {
  if (!window.PublicKeyCredential || !navigator.credentials) throw new Error("このブラウザでは顔認証を使えません。");
  const prefix = "/api/passkey/" + (register ? "register" : "login");
  const options = await api(prefix + "/options", post({}));
  options.challenge = decode64(options.challenge);
  for (const key of ["excludeCredentials", "allowCredentials"]) {
    if (options[key]) for (const credential of options[key]) credential.id = decode64(credential.id);
  }
  if (register) options.user.id = decode64(options.user.id);
  const result = await navigator.credentials[register ? "create" : "get"]({ publicKey: options });
  if (!result) throw new Error("顔認証を完了できませんでした。");
  const data = { clientDataJSON: encode64(result.response.clientDataJSON) };
  for (const key of register ? ["attestationObject"] : ["authenticatorData", "signature", "userHandle"]) {
    if (result.response[key]) data[key] = encode64(result.response[key]);
  }
  return api(prefix + "/verify", post({ id: encode64(result.rawId), type: result.type, response: data }));
}

function passkeyError(error, registering) {
  if (error.status === 404 && !registering) return "先に合言葉で入り、この端末を登録してください。";
  if (error.status === 503) return "顔認証の準備ができていません。合言葉で入れます。";
  if (error.status === 429) return "試行回数が上限に達しました。少し待ってください。";
  if (error.name === "NotAllowedError" || error.name === "AbortError") return "顔認証が中断されました。もう一度試せます。";
  if (error.name === "InvalidStateError" || error.status === 409) return "このパスキーは登録済みです。";
  return error.message;
}

el("logout").onclick = logout;
el("registerFace").onclick = async () => {
  const button = el("registerFace"), note = el("accountNote"), version = loginVersion;
  button.disabled = true;
  note.textContent = "";
  try {
    await passkey(true);
    if (version === loginVersion) note.textContent = "登録しました。次回は顔認証で入れます。";
  } catch (error) {
    if (version === loginVersion) note.textContent = passkeyError(error, true);
  } finally { button.disabled = false; }
};

async function signIn(withFace) {
  const face = el("faceLogin"), passButton = el("connect"), note = el("connectNote");
  face.disabled = passButton.disabled = true;
  note.textContent = "";
  try {
    base = workerBase();
    if (withFace) {
      pass = session = "";
      session = (await passkey(false)).token;
    } else {
      pass = el("pass").value.trim();
      session = "";
      if (!pass) throw new Error("合言葉を入力してください。");
    }
    await connect();
    if (withFace) localStorage.setItem("comfy-mobile-session", JSON.stringify({ base, token: session }));
    else localStorage.removeItem("comfy-mobile-session");
  } catch (error) {
    pass = session = "";
    note.textContent = withFace ? passkeyError(error, false) : error.status === 401 ? "合言葉を確認してください。" : error.message;
  } finally { face.disabled = passButton.disabled = false; }
}
function settings() {
  const loras = [1, 2].map((n) => ({ name: el("lora" + n).value, strength: Number(el("strength" + n).value) })).filter((x) => x.name);
  return { checkpoint: el("checkpoint").value, loras, positive: el("positive").value, negative: el("negative").value, size: el("size").value, steps: Number(el("steps").value), cfg: Number(el("cfg").value), sampler: el("sampler").value, scheduler: el("scheduler").value, seed: el("seed").value === "" ? null : Number(el("seed").value), count: Number(el("count").value) };
}
let watchVersion = 0;
async function watch(id, started) {
  const version = loginVersion, current = ++watchVersion;
  const active = () => version === loginVersion && current === watchVersion;
  el("result").hidden = false;
  clearTimeout(timer);
  const tick = async () => {
    try {
      const job = await api("/api/jobs/" + id);
      if (!active()) return;
      const sec = Math.floor((Date.now() - started) / 1000);
      el("status").textContent = (STAGE[job.status] || job.status) + "(" + sec + "秒)" +
        (sec > 120 && job.status === "processing" ? " いつもより遅い。PCで会話用のAIを載せ直している最中だと、それが終わるまで待ってから描く(最大10分ほど)" : "");
      if (job.status !== "done") { timer = setTimeout(tick, 3000); return; }
      const count = Math.max(1, Math.min(4, job.imageCount || 1));
      const urls = [];
      try {
        for (let n = 0; n < count && active(); n++) urls.push(await imageUrl(id, n));
      } catch (error) {
        urls.forEach(url => URL.revokeObjectURL(url));
        throw error;
      }
      if (!active()) { urls.forEach(url => URL.revokeObjectURL(url)); return; }
      const image = el("image");
      if (image.src.startsWith("blob:")) URL.revokeObjectURL(image.src);
      image.src = urls[0];
      image.dataset.jobId = id;
      image.hidden = false;
      showMore(urls.slice(1));
      for (const [buttonId, label] of [["sendDiscord", "Discordへ送る"], ["deleteImage", "削除する"]]) {
        const button = el(buttonId);
        button.hidden = button.disabled = false;
        button.textContent = label;
      }
      el("status").textContent = "できた(" + (count > 1 ? count + "枚・" : "") + Math.floor((Date.now() - started) / 1000) + "秒)。画像は24時間で消える";
      await api("/api/jobs/" + id + "/shown", post({}));
    } catch (error) {
      if (!active()) return;
      el("status").textContent = error.message;
      if (!error.status || error.status >= 500) timer = setTimeout(tick, 3000);
    }
  };
  timer = setTimeout(tick, 0);
}

el("pass").onkeydown = event => { if (event.key === "Enter") { event.preventDefault(); el("connect").click(); } };
el("connect").onclick = () => signIn(false);
el("faceLogin").onclick = () => signIn(true);
el("jobForm").onsubmit = async event => {
  event.preventDefault();
  const button = event.submitter, version = loginVersion;
  button.disabled = true;
  try {
    save();
    const job = await api("/api/jobs", post(settings()));
    if (version === loginVersion) await watch(job.id, Date.now());
  } catch (error) {
    if (version !== loginVersion) return;
    el("result").hidden = false;
    el("status").textContent = error.message;
  } finally { button.disabled = false; }
};
el("sendDiscord").onclick = async () => { const button = el("sendDiscord"), id = el("image").dataset.jobId; button.disabled = true; try { await api("/api/jobs/" + id + "/discord", { method: "POST", body: "{}" }); button.textContent = "送る手配をした(PCが数秒で部屋へ貼る)"; } catch (error) { button.disabled = false; el("status").textContent = error.message; } };
el("deleteImage").onclick = async () => {
  const button = el("deleteImage"), image = el("image"), id = image.dataset.jobId;
  if (!id || !confirm("この画像を受付から消す? ページとDiscordへ送る分が消える(PCの保存分は残る)")) return;
  button.disabled = true; button.textContent = "削除中…";
  try { await api("/api/jobs/" + id, { method: "DELETE" }); if (image.src.startsWith("blob:")) URL.revokeObjectURL(image.src); image.removeAttribute("src"); image.hidden = true; delete image.dataset.jobId; clearMore(); el("sendDiscord").hidden = true; button.hidden = true; el("status").textContent = "消した。PCのComfyUIの出力フォルダには残っている"; }
  catch (error) { button.disabled = false; button.textContent = "削除する"; el("status").textContent = error.status === 409 ? "Discordへ送っている最中なので、終わってから消してね" : error.message; }
};
if (remembered?.base === base && remembered.token) {
  const controls = [el("faceLogin"), el("connect")];
  controls.forEach(button => { button.disabled = true; });
  session = remembered.token;
  connect().catch(error => {
    session = "";
    if (error.status === 401) localStorage.removeItem("comfy-mobile-session");
    el("connectNote").textContent = "もう一度ログインしてください。";
  }).finally(() => controls.forEach(button => { button.disabled = false; }));
}
