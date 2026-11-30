const parts = [
  ["髪色", [["黒", "black hair"], ["茶", "brown hair"], ["金", "blonde hair"], ["銀", "silver hair"], ["赤", "red hair"]]],
  ["髪の長さ", [["短い", "short hair"], ["肩まで", "medium hair"], ["長い", "long hair"], ["腰より下", "very long hair"]]],
  ["髪型", [["ストレート", "straight hair"], ["ウェーブ", "wavy hair"], ["ポニーテール", "ponytail"], ["ツインテール", "twintails"], ["お団子", "hair bun"]]],
  ["瞳の色", [["茶", "brown eyes"], ["青", "blue eyes"], ["緑", "green eyes"], ["赤", "red eyes"], ["紫", "purple eyes"]]],
  ["体型", [["小柄", "petite"], ["細身", "slender"], ["長身", "tall"], ["筋肉質", "muscular"]]],
  ["服装", [["制服", "school uniform"], ["ワンピース", "dress"], ["スーツ", "suit"], ["パーカー", "hoodie"], ["和服", "kimono"]]],
  ["表情", [["微笑み", "smile"], ["笑顔", "open mouth smile"], ["真顔", "expressionless"], ["照れ", "blush"], ["驚き", "surprised"]]],
  ["ポーズ", [["立つ", "standing"], ["座る", "sitting"], ["振り向く", "looking back"], ["手を振る", "waving"], ["ダンス", "dancing"]]],
  ["背景", [["無地", "simple background"], ["室内", "indoors"], ["公園", "park"], ["街", "city street"], ["海辺", "beach"]]],
];

export function characterBuilder(el, api) {
  const positive = el("positive"), list = el("characterCards"), note = el("characterNote");
  const editor = el("characterEditor"), selectedParts = new Map();
  let items = [], selected = null, cursor = null, editing = null, deleted = null;
  let managed = "", offset = 0, before = "", context = 0;

  function rememberEdit() {
    const after = positive.value;
    if (managed && after !== before) {
      let prefix = 0, suffix = 0;
      while (prefix < Math.min(before.length, after.length) && before[prefix] === after[prefix]) prefix++;
      while (suffix < Math.min(before.length, after.length) - prefix &&
        before[before.length - 1 - suffix] === after[after.length - 1 - suffix]) suffix++;
      if (before.length - suffix <= offset) offset += after.length - before.length;
      else if (prefix < offset + managed.length) managed = "";
    }
    before = after;
  }

  function apply(tags) {
    rememberEdit();
    const original = positive.value;
    const manual = managed ? original.slice(0, offset) + original.slice(offset + managed.length) : original;
    const block = tags ? tags + (manual && !/^\s*[,\n]/.test(manual) ? ", " : "") : "";
    if (block.length + manual.length > positive.maxLength) {
      note.textContent = "正のプロンプトが長すぎます。短くしてから選び直してください。";
      return false;
    }
    managed = block;
    offset = 0;
    positive.value = before = block + manual;
    note.textContent = "";
    return true;
  }

  const customTags = () => [...selectedParts.entries()].sort(([a], [b]) => a - b).map(([, value]) => value).filter(Boolean).join(", ");
  positive.addEventListener("input", rememberEdit);

  function button(text, action) {
    const node = document.createElement("button");
    node.type = "button";
    node.className = "secondary";
    node.textContent = text;
    node.addEventListener("click", action);
    return node;
  }

  parts.forEach(([label, options], i) => {
    const group = document.createElement("details");
    const heading = document.createElement("summary");
    heading.textContent = label;
    const choices = document.createElement("div");
    choices.className = "chips";
    const custom = document.createElement("input");
    custom.size = 1;
    custom.maxLength = 160;
    custom.placeholder = "英語タグ";
    custom.setAttribute("aria-label", label + "の自由入力");
    custom.hidden = true;
    const update = value => {
      const previous = selectedParts.get(i);
      selectedParts.set(i, value);
      if (!apply(customTags())) { selectedParts.set(i, previous); return false; }
      heading.textContent = value ? label + " · " + value : label;
      return true;
    };
    custom.addEventListener("input", () => update(custom.value.trim()));
    custom.addEventListener("keydown", event => {
      if (event.key === "Enter" && !event.isComposing) event.preventDefault();
    });
    const chips = [...options, ["その他(自由入力)", null]].map(([name, value]) => {
      const chip = button(name, () => {
        const active = chip.getAttribute("aria-pressed") === "true";
        if (!update(active ? "" : value ?? custom.value.trim())) return;
        for (const other of chips) other.setAttribute("aria-pressed", String(other === chip && !active));
        custom.hidden = active || value !== null;
        if (!custom.hidden) custom.focus();
      });
      chip.setAttribute("aria-pressed", "false");
      return chip;
    });
    choices.append(...chips);
    group.append(heading, choices, custom);
    el("parts").append(group);
  });

  function choose(id, tags) {
    if (!apply(tags)) return;
    selected = id;
    editor.hidden = true;
    render();
  }

  function render() {
    const cards = items.map(item => {
      const card = button("", () => choose(item.id, item.tags));
      card.classList.add("character-card");
      card.setAttribute("aria-pressed", String(selected === item.id));
      const name = document.createElement("strong");
      name.textContent = item.name;
      card.append(name);
      if (item.description) {
        const desc = document.createElement("span");
        desc.textContent = item.description;
        card.append(desc);
      }
      return card;
    });
    const other = button("その他", () => choose("other", customTags()));
    other.setAttribute("aria-pressed", String(selected === "other"));
    list.replaceChildren(...cards, other);
    el("characterEmpty").hidden = items.length > 0 || Boolean(cursor);
    el("characterMore").hidden = !cursor;
    el("parts").hidden = selected !== "other";
    el("editCharacter").hidden = !items.some(item => item.id === selected);
    el("undoCharacter").hidden = !deleted;
  }

  const post = (path, method, body) => api(path, { method, body: JSON.stringify(body) });

  async function load(more = false) {
    const current = context;
    const page = await api("/api/characters" + (more ? "?cursor=" + encodeURIComponent(cursor) : ""));
    if (current !== context) return;
    const combined = [...(more ? items : []), ...page.characters];
    items = [...new Map(combined.map(item => [item.id, item])).values()];
    cursor = page.cursor;
    render();
  }

  function edit(item) {
    editing = item?.id || null;
    el("characterName").value = item?.name || "";
    el("characterDescription").value = item?.description || "";
    el("characterTags").value = item?.tags || positive.value.trim();
    el("deleteCharacter").hidden = !editing;
    editor.hidden = false;
    el("characterName").focus();
  }

  function busy(id, handler) {
    el(id).onclick = async () => {
      const control = el(id), current = context;
      control.disabled = true;
      try { await handler(current); }
      catch (error) { if (current === context) note.textContent = error.message; }
      finally { control.disabled = false; }
    };
  }

  editor.addEventListener("keydown", event => {
    if (event.key === "Enter" && !event.isComposing && event.target instanceof HTMLInputElement)
      event.preventDefault();
  });
  el("saveCharacter").onclick = () => edit(null);
  el("editCharacter").onclick = () => edit(items.find(item => item.id === selected));
  el("closeCharacter").onclick = () => { editor.hidden = true; };
  busy("characterMore", () => load(true));
  busy("commitCharacter", async current => {
    const details = {
      name: el("characterName").value.trim(),
      description: el("characterDescription").value.trim(),
      tags: el("characterTags").value.trim(),
    };
    if (!details.name || !details.tags) {
      note.textContent = "名前とタグを入れてください。";
      return;
    }
    const id = editing;
    const item = await post("/api/characters" + (id ? "/" + id : ""), id ? "PUT" : "POST", details);
    if (current !== context) return;
    items = [item, ...items.filter(other => other.id !== item.id)];
    if (id && selected === id) apply(item.tags);
    editor.hidden = true;
    render();
    note.textContent = "キャラを保存しました。";
  });

  busy("deleteCharacter", async current => {
    const item = items.find(item => item.id === editing);
    if (!item || !confirm("「" + item.name + "」を削除しますか？")) return;
    await api("/api/characters/" + item.id, { method: "DELETE" });
    if (current !== context) return;
    deleted = item;
    items = items.filter(other => other.id !== item.id);
    if (selected === item.id) selected = null;
    editor.hidden = true;
    render();
    note.textContent = "キャラを削除しました。";
  });
  busy("undoCharacter", async current => {
    const item = await post("/api/characters", "POST", deleted);
    if (current !== context) return;
    deleted = null;
    items = [item, ...items];
    render();
    note.textContent = "削除したキャラを元に戻しました。";
  });

  busy("tagify", async current => {
    const text = el("tagText").value.trim(), status = el("tagNote");
    if (!text) { status.textContent = "描きたい内容を入力してください。"; return; }
    status.textContent = "PCの順番を待っています。";
    try {
      const { id } = await post("/api/tagify", "POST", { text });
      for (let attempt = 0; attempt < 104 && current === context; attempt++) {
        await new Promise(resolve => setTimeout(resolve, 3000));
        if (current !== context) return;
        const result = await api("/api/tagify/" + id);
        if (current !== context) return;
        if (result.status === "tag_processing") status.textContent = "PCのLM Studioで変換しています。";
        if (result.status === "tag_failed") throw new Error("PCのLM Studioが応答しない");
        if (result.status !== "tag_done") continue;
        const prompt = positive.value;
        const join = prompt.trim() && !/[,\n]\s*$/.test(prompt) ? ", " : "";
        if (prompt.length + join.length + result.tags.length > positive.maxLength)
          throw new Error("正のプロンプトを短くしてから、もう一度変換してください。");
        positive.value = prompt + join + result.tags;
        rememberEdit();
        status.textContent = "正のプロンプトにタグを追加しました。";
        return;
      }
      if (current === context) throw new Error("PCのLM Studioが応答しない");
    } catch (error) {
      if (current === context) status.textContent = error.message;
    }
  });

  return {
    load: () => {
      render();
      return load().catch(error => { note.textContent = error.message; });
    },
    restore(state) {
      before = positive.value;
      managed = typeof state?.managed === "string" && Number.isInteger(state.offset) &&
        before.slice(state.offset, state.offset + state.managed.length) === state.managed ? state.managed : "";
      offset = managed ? state.offset : 0;
    },
    snapshot: () => ({ managed, offset }),
    reset() {
      context++;
      items = [];
      selected = cursor = editing = deleted = null;
      editor.hidden = true;
      note.textContent = el("tagNote").textContent = "";
      render();
    },
  };
}
