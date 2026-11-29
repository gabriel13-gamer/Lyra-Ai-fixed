/* Lyra · documents
 * ---------------------------------------------------------------------------
 * Turns an answer into a real file — .pdf, .docx, .xlsx, .pptx — made in the
 * browser, and opens Word and Excel files so they can be edited and saved
 * again. Nothing is uploaded anywhere; the libraries are served from this site.
 *
 * Adding it: an Export button appears next to Copy on every answer.
 */
(() => {
  "use strict";
  if (window.__LYRA_DOCS__) return;

  const T = (en, pt) => (/^pt/i.test(navigator.language || "") ? pt : en);
  const VENDOR = "./vendor/";

  // ------------------------------------------------------------------ styling
  const css = `
  .ld-btn{border-radius:8px;padding:5px 9px;font-size:11px;font-weight:600;line-height:1;display:inline-flex;align-items:center;gap:5px;
    color:hsl(var(--foreground));border:1px solid hsl(var(--border));background:hsl(var(--primary)/.12);transition:transform .15s,background .2s}
  .ld-btn:hover{background:hsl(var(--primary)/.24);transform:translateY(-1px)}
  .ld-btn svg{width:13px;height:13px}
  .ld-menu{position:fixed;z-index:9998;min-width:210px;padding:6px;border-radius:14px;border:1px solid hsl(var(--border));
    background:hsl(var(--card,#16161c));color:hsl(var(--foreground));box-shadow:0 24px 60px -20px rgba(0,0,0,.7)}
  .ld-menu button{display:flex;align-items:center;gap:9px;width:100%;text-align:left;padding:9px 10px;border-radius:9px;border:0;
    background:transparent;color:inherit;font:inherit;font-size:13px;cursor:pointer}
  .ld-menu button:hover{background:hsl(var(--accent,#26262f))}
  .ld-menu .sep{height:1px;margin:5px 4px;background:hsl(var(--border))}
  .ld-menu .hint{font-size:11px;opacity:.55;padding:4px 10px 6px}
  .ld-sheet{position:fixed;inset:0;z-index:9997;display:flex;flex-direction:column;background:hsl(var(--background)/.95);
    backdrop-filter:blur(12px);padding:14px;gap:10px;animation:ldIn .2s ease both}
  @keyframes ldIn{from{opacity:0}to{opacity:1}}
  .ld-top{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
  .ld-title{font-size:13px;font-weight:650;margin-right:auto}
  .ld-top button{height:32px;padding:0 12px;border-radius:999px;font-size:12px;font-weight:600;border:1px solid hsl(var(--border));
    background:hsl(var(--secondary,#22222a));color:inherit;cursor:pointer}
  .ld-top button.primary{background:hsl(var(--primary,#7c5cff));color:hsl(var(--primary-foreground,#fff));border-color:transparent}
  .ld-body{flex:1;min-height:0;overflow:auto;border:1px solid hsl(var(--border));border-radius:14px;background:hsl(var(--card,#141419))}
  .ld-body textarea{width:100%;height:100%;min-height:60vh;border:0;outline:0;resize:none;padding:16px;background:transparent;color:inherit;
    font:14px/1.6 ui-monospace,SFMono-Regular,Menlo,monospace}
  table.ld-grid{border-collapse:collapse;width:100%;font-size:12.5px}
  table.ld-grid td,table.ld-grid th{border:1px solid hsl(var(--foreground)/.16);padding:6px 9px;min-width:90px}
  table.ld-grid td{background:hsl(var(--foreground)/.03)}
  table.ld-grid th{background:hsl(var(--foreground)/.10);position:sticky;top:0;font-weight:700;letter-spacing:.01em}
  table.ld-grid td[contenteditable]:focus{outline:2px solid hsl(var(--primary));outline-offset:-2px;background:hsl(var(--primary)/.08)}
  .ld-toast{position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:9999;padding:10px 16px;border-radius:12px;
    background:hsl(var(--foreground,#eee));color:hsl(var(--background,#111));font-size:13px;box-shadow:0 16px 40px -14px rgba(0,0,0,.6)}
  @media (max-width:640px){.ld-sheet{padding:10px}.ld-title{display:none}}
  `;
  const style = document.createElement("style");
  style.textContent = css;
  document.head.appendChild(style);

  const ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="m7 12 5 5 5-5"/><path d="M5 21h14"/></svg>`;

  function toast(text, ms = 2600) {
    const el = document.createElement("div");
    el.className = "ld-toast";
    el.textContent = text;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), ms);
  }

  // ------------------------------------------------------------------ vendor
  const loaded = {};
  function load(file, check) {
    if (check()) return Promise.resolve();
    if (loaded[file]) return loaded[file];
    loaded[file] = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = VENDOR + file;
      s.async = true;
      s.onload = () => (check() ? resolve() : reject(new Error("Library did not initialise: " + file)));
      s.onerror = () => reject(new Error("Could not load " + file));
      document.head.appendChild(s);
    });
    return loaded[file];
  }
  const lib = {
    pdf: () => load("jspdf.umd.min.js", () => !!(window.jspdf && window.jspdf.jsPDF)).then(() => window.jspdf.jsPDF),
    xlsx: () => load("xlsx.full.min.js", () => !!window.XLSX).then(() => window.XLSX),
    pptx: () => load("pptxgen.bundle.js", () => !!window.PptxGenJS).then(() => window.PptxGenJS),
    docx: () => load("docx.umd.js", () => !!window.docx).then(() => window.docx),
    mammoth: () => load("mammoth.browser.min.js", () => !!window.mammoth).then(() => window.mammoth),
  };

  // ------------------------------------------------- read an answer as markdown
  function inline(el) {
    return [...el.childNodes]
      .map((n) => {
        if (n.nodeType === 3) return n.textContent;
        if (n.nodeType !== 1) return "";
        const tag = n.tagName;
        if (tag === "STRONG" || tag === "B") return "**" + inline(n) + "**";
        if (tag === "EM" || tag === "I") return "_" + inline(n) + "_";
        if (tag === "CODE") return "`" + n.textContent + "`";
        if (tag === "A") return `[${inline(n) || n.getAttribute("href")}](${n.getAttribute("href") || ""})`;
        if (tag === "BR") return "\n";
        if (n.classList && n.classList.contains("katex")) return n.textContent || "";
        return inline(n);
      })
      .join("");
  }

  function codeOf(block) {
    const pre = block.querySelector("pre");
    if (!pre) return { lang: "", code: "" };
    const parts = [...pre.childNodes]
      .filter((n) => !(n.nodeType === 1 && n.getAttribute && n.getAttribute("aria-hidden") === "true"))
      .map((n) => n.textContent);
    const label = block.firstElementChild && block.firstElementChild.querySelector("span");
    return { lang: (label && label.textContent.trim().toLowerCase()) || "", code: parts.join("") };
  }

  function tableToMd(table) {
    const rows = [...table.querySelectorAll("tr")].map((tr) =>
      [...tr.children].map((cell) => cell.innerText.replace(/\s+/g, " ").trim()),
    );
    if (!rows.length) return "";
    const head = rows[0];
    const body = rows.slice(1);
    const line = (cells) => "| " + cells.join(" | ") + " |";
    return [line(head), line(head.map(() => "---")), ...body.map(line)].join("\n");
  }

  function toMarkdown(root) {
    const out = [];
    const block = (el) => {
      const tag = el.tagName;
      if (el.matches('[data-testid="code-block"]')) {
        const { lang, code } = codeOf(el);
        out.push("```" + lang + "\n" + code.replace(/\n+$/, "") + "\n```");
        return;
      }
      if (tag === "H1" || tag === "H2" || tag === "H3" || tag === "H4") {
        out.push("#".repeat(Number(tag[1])) + " " + inline(el).trim());
      } else if (tag === "P") {
        const t = inline(el).trim();
        if (t) out.push(t);
      } else if (tag === "UL" || tag === "OL") {
        const items = [...el.children].filter((li) => li.tagName === "LI");
        out.push(
          items
            .map((li, i) => {
              const nested = [...li.children].find((c) => c.tagName === "UL" || c.tagName === "OL");
              const text = [...li.childNodes]
                .filter((n) => !(n.nodeType === 1 && (n.tagName === "UL" || n.tagName === "OL")))
                .map((n) => (n.nodeType === 3 ? n.textContent : inline(n)))
                .join("")
                .trim();
              const prefix = tag === "OL" ? `${i + 1}. ` : "- ";
              const inner = nested ? "\n" + toMarkdown(nested).replace(/^/gm, "  ") : "";
              return prefix + text.replace(/\n/g, " ") + inner;
            })
            .join("\n"),
        );
      } else if (tag === "TABLE") {
        out.push(tableToMd(el));
      } else if (tag === "BLOCKQUOTE") {
        out.push(inline(el).trim().replace(/^/gm, "> "));
      } else if (tag === "HR") {
        out.push("---");
      } else if (tag === "PRE") {
        out.push("```\n" + el.innerText.replace(/\n+$/, "") + "\n```");
      } else if (el.children.length) {
        [...el.children].forEach(block);
      } else {
        const t = inline(el).trim();
        if (t) out.push(t);
      }
    };
    [...root.children].forEach(block);
    return out.join("\n\n").replace(/\n{3,}/g, "\n\n").trim();
  }

  // -------------------------------------------------------------- md parsing
  function parse(md) {
    const blocks = [];
    const lines = String(md).split("\n");
    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      if (/^```/.test(line)) {
        const lang = line.slice(3).trim();
        const buf = [];
        i++;
        while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]);
        i++;
        blocks.push({ type: "code", lang, text: buf.join("\n") });
        continue;
      }
      if (/^\s*\|.*\|\s*$/.test(line) && i + 1 < lines.length && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1])) {
        const rows = [];
        const head = line.split("|").slice(1, -1).map((c) => c.trim());
        i += 2;
        while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) {
          rows.push(lines[i].split("|").slice(1, -1).map((c) => c.trim()));
          i++;
        }
        blocks.push({ type: "table", head, rows });
        continue;
      }
      const h = line.match(/^(#{1,4})\s+(.*)$/);
      if (h) {
        blocks.push({ type: "heading", level: h[1].length, text: h[2].trim() });
        i++;
        continue;
      }
      if (/^\s*[-*]\s+/.test(line) || /^\s*\d+[.)]\s+/.test(line)) {
        const ordered = /^\s*\d+[.)]\s+/.test(line);
        const items = [];
        while (i < lines.length && (/^\s*[-*]\s+/.test(lines[i]) || /^\s*\d+[.)]\s+/.test(lines[i])))
          items.push(lines[i++].replace(/^\s*(?:[-*]|\d+[.)])\s+/, "").trim());
        blocks.push({ type: "list", ordered, items });
        continue;
      }
      if (!line.trim()) {
        i++;
        continue;
      }
      const buf = [];
      while (i < lines.length && lines[i].trim() && !/^```/.test(lines[i]) && !/^#{1,4}\s/.test(lines[i]))
        buf.push(lines[i++]);
      blocks.push({ type: "para", text: buf.join(" ") });
    }
    return blocks;
  }

  const plain = (s) =>
    String(s || "")
      .replace(/\*\*(.+?)\*\*/g, "$1")
      .replace(/_(.+?)_/g, "$1")
      .replace(/`([^`]+)`/g, "$1")
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");

  // ----------------------------------------------------------------- outputs
  function saveBlob(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => (URL.revokeObjectURL(url), a.remove()), 4000);
  }

  async function makePdf(md, name) {
    const JsPDF = await lib.pdf();
    const doc = new JsPDF({ unit: "mm", format: "a4" });
    const M = 16;
    const W = 210 - M * 2;
    let y = M;
    const page = () => {
      doc.addPage();
      y = M;
    };
    const need = (h) => {
      if (y + h > 281) page();
    };
    const text = (str, size, opts = {}) => {
      doc.setFontSize(size);
      doc.setFont(opts.mono ? "courier" : "helvetica", opts.bold ? "bold" : "normal");
      const lines = doc.splitTextToSize(str, W);
      for (const l of lines) {
        need(size * 0.6);
        doc.text(l, M, y);
        y += size * 0.52;
      }
    };
    for (const b of parse(md)) {
      if (b.type === "heading") {
        y += 3;
        need(10);
        text(plain(b.text), b.level === 1 ? 18 : b.level === 2 ? 15 : 13, { bold: true });
        y += 2;
      } else if (b.type === "para") {
        text(plain(b.text), 11);
        y += 3;
      } else if (b.type === "list") {
        b.items.forEach((it, i) => {
          need(6);
          text((b.ordered ? `${i + 1}. ` : "• ") + plain(it), 11);
        });
        y += 2;
      } else if (b.type === "code") {
        const lines = String(b.text).split("\n");
        lines.forEach((l) => {
          need(5);
          doc.setFillColor(244, 244, 248);
          doc.rect(M - 2, y - 3.4, W + 4, 5, "F");
          text(l || " ", 9, { mono: true });
        });
        y += 3;
      } else if (b.type === "table") {
        text(b.head.join("  |  "), 10, { bold: true });
        b.rows.forEach((r) => text(r.join("  |  "), 10));
        y += 3;
      }
    }
    doc.save(name.replace(/\.pdf$/, "") + ".pdf");
  }

  async function makeDocx(md, name) {
    const D = await lib.docx();
    const { Document, Packer, Paragraph, TextRun, HeadingLevel, Table, TableRow, TableCell, WidthType } = D;
    const kids = [];
    for (const b of parse(md)) {
      if (b.type === "heading") {
        kids.push(
          new Paragraph({
            heading: b.level === 1 ? HeadingLevel.HEADING_1 : b.level === 2 ? HeadingLevel.HEADING_2 : HeadingLevel.HEADING_3,
            children: [new TextRun({ text: plain(b.text), bold: true })],
          }),
        );
      } else if (b.type === "para") {
        kids.push(new Paragraph({ children: [new TextRun(plain(b.text))], spacing: { after: 140 } }));
      } else if (b.type === "list") {
        b.items.forEach((it, i) =>
          kids.push(
            new Paragraph({
              text: b.ordered ? `${i + 1}. ${plain(it)}` : plain(it),
              bullet: b.ordered ? undefined : { level: 0 },
            }),
          ),
        );
      } else if (b.type === "code") {
        String(b.text)
          .split("\n")
          .forEach((line) =>
            kids.push(
              new Paragraph({
                children: [new TextRun({ text: line || " ", font: "Consolas", size: 18 })],
                shading: { fill: "F2F2F6" },
              }),
            ),
          );
      } else if (b.type === "table") {
        kids.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [b.head, ...b.rows].map(
              (r, ri) =>
                new TableRow({
                  children: r.map(
                    (c) => new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: plain(c), bold: ri === 0 })] })] }),
                  ),
                }),
            ),
          }),
        );
      }
    }
    const doc = new Document({
      creator: "Lyra",
      title: name,
      description: "Made with Lyra",
      sections: [{ children: kids }],
    });
    saveBlob(await Packer.toBlob(doc), name.replace(/\.docx$/, "") + ".docx");
  }

  async function makeXlsx(md, name) {
    const XLSX = await lib.xlsx();
    const wb = XLSX.utils.book_new();
    const tables = parse(md).filter((b) => b.type === "table");
    if (tables.length) {
      tables.forEach((t, i) => {
        const ws = XLSX.utils.aoa_to_sheet([t.head, ...t.rows]);
        ws["!cols"] = t.head.map(() => ({ wch: 24 }));
        XLSX.utils.book_append_sheet(wb, ws, "Table " + (i + 1));
      });
    } else {
      const rows = parse(md)
        .filter((b) => b.type !== "code")
        .map((b) => [b.text || (b.items || []).join("; ") || ""]);
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows.length ? rows : [[""]]), "Answer");
    }
    XLSX.writeFile(wb, name.replace(/\.xlsx$/, "") + ".xlsx");
  }

  async function makePptx(md, name) {
    const PptxGenJS = await lib.pptx();
    const pptx = new PptxGenJS();
    pptx.layout = "LAYOUT_16x9";
    pptx.author = "Lyra";
    pptx.company = "Lyra";
    pptx.subject = name;
    pptx.title = name;
    const blocks = parse(md);
    let slide = null;
    let bullets = [];
    const flush = () => {
      if (!slide) return;
      if (bullets.length) slide.addText(bullets, { x: 0.6, y: 1.5, w: 8.8, h: 3.6, fontSize: 16, bullet: true, color: "333333" });
      bullets = [];
    };
    const first = blocks.find((b) => b.type === "heading");
    const cover = pptx.addSlide();
    cover.addText(plain(first ? first.text : "Lyra"), { x: 0.6, y: 2.2, w: 8.8, h: 1.4, fontSize: 34, bold: true, color: "1A1A22" });
    cover.addText(new Date().toLocaleDateString(), { x: 0.6, y: 3.6, w: 8.8, h: 0.5, fontSize: 13, color: "666" });
    let skipFirst = !!first;
    for (const b of blocks) {
      if (b.type === "heading") {
        if (skipFirst && b === first) {
          skipFirst = false;
          continue;
        }
        flush();
        slide = pptx.addSlide();
        slide.addText(plain(b.text), { x: 0.6, y: 0.5, w: 8.8, h: 0.9, fontSize: 24, bold: true, color: "1A1A22" });
      } else if (b.type === "para") {
        if (!slide) {
          slide = pptx.addSlide();
        }
        bullets.push({ text: plain(b.text), options: { bullet: false, breakLine: true } });
      } else if (b.type === "list") {
        if (!slide) slide = pptx.addSlide();
        b.items.forEach((it) => bullets.push({ text: plain(it), options: { bullet: true } }));
      } else if (b.type === "code") {
        if (!slide) slide = pptx.addSlide();
        flush();
        slide.addText(String(b.text).slice(0, 1200), {
          x: 0.6,
          y: 1.5,
          w: 8.8,
          h: 3.6,
          fontSize: 11,
          fontFace: "Consolas",
          color: "222",
          fill: { color: "F4F4F8" },
          valign: "top",
        });
        slide = null;
      } else if (b.type === "table") {
        if (!slide) slide = pptx.addSlide();
        flush();
        const rows = [b.head, ...b.rows].slice(0, 10).map((r) => r.map((c) => ({ text: plain(c) })));
        slide.addTable(rows, { x: 0.6, y: 1.5, w: 8.8, fontSize: 11, border: { pt: 1, color: "DDDDDD" } });
        slide = null;
      }
    }
    flush();
    await pptx.writeFile({ fileName: name.replace(/\.pptx$/, "") + ".pptx" });
  }

  // ------------------------------------------------------------------ menus
  function closeMenu() {
    document.querySelectorAll(".ld-menu").forEach((m) => m.remove());
  }

  function openMenu(anchor, md, name) {
    closeMenu();
    const menu = document.createElement("div");
    menu.className = "ld-menu";
    const item = (label, fn) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = label;
      b.onclick = async () => {
        closeMenu();
        try {
          await fn();
        } catch (e) {
          toast(T("Could not make that file: ", "Não consegui criar esse ficheiro: ") + (e.message || e));
        }
      };
      menu.appendChild(b);
    };
    const hint = document.createElement("div");
    hint.className = "hint";
    hint.textContent = T("Save this answer as", "Guardar esta resposta como");
    menu.appendChild(hint);
    item("PDF (.pdf)", () => makePdf(md, name));
    item(T("Word (.docx)", "Word (.docx)"), () => makeDocx(md, name));
    item(T("Excel (.xlsx)", "Excel (.xlsx)"), () => makeXlsx(md, name));
    item(T("PowerPoint (.pptx)", "PowerPoint (.pptx)"), () => makePptx(md, name));
    const sep = document.createElement("div");
    sep.className = "sep";
    menu.appendChild(sep);
    item(T("Open a Word or Excel file…", "Abrir um ficheiro Word ou Excel…"), () => pickFile());
    document.body.appendChild(menu);
    const r = anchor.getBoundingClientRect();
    const w = menu.offsetWidth;
    menu.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left)) + "px";
    menu.style.top = Math.min(window.innerHeight - menu.offsetHeight - 8, r.bottom + 6) + "px";
    setTimeout(() => document.addEventListener("pointerdown", closeMenu, { once: true }), 0);
  }

  // ---------------------------------------------------------- file editing
  function pickFile() {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".docx,.xlsx,.xls,.csv";
    input.onchange = async () => {
      const file = input.files && input.files[0];
      if (!file) return;
      try {
        if (/\.(xlsx|xls|csv)$/i.test(file.name)) await editSheet(file);
        else if (/\.docx$/i.test(file.name)) await editDoc(file);
        else toast(T("That file type isn't supported yet.", "Esse tipo de ficheiro ainda não é suportado."));
      } catch (e) {
        toast(T("Could not open it: ", "Não consegui abrir: ") + (e.message || e));
      }
    };
    input.click();
  }

  function sheetEditor(title, aoa, onSave) {
    const wrap = document.createElement("div");
    wrap.className = "ld-sheet";
    wrap.innerHTML = `
      <div class="ld-top">
        <span class="ld-title"></span>
        <button data-a="add">${T("Add row", "Nova linha")}</button>
        <button data-a="save" class="primary">${T("Save", "Guardar")}</button>
        <button data-a="x">${T("Close", "Fechar")}</button>
      </div>
      <div class="ld-body"><table class="ld-grid"></table></div>`;
    wrap.querySelector(".ld-title").textContent = title;
    const table = wrap.querySelector("table");
    const draw = () => {
      table.innerHTML = "";
      aoa.forEach((row, ri) => {
        const tr = document.createElement("tr");
        row.forEach((cell, ci) => {
          const td = document.createElement(ri === 0 ? "th" : "td");
          td.setAttribute("contenteditable", "true");
          td.textContent = cell == null ? "" : String(cell);
          td.oninput = () => (aoa[ri][ci] = td.textContent);
          tr.appendChild(td);
        });
        table.appendChild(tr);
      });
    };
    draw();
    wrap.addEventListener("click", async (e) => {
      const a = e.target.dataset && e.target.dataset.a;
      if (!a) return;
      if (a === "x") wrap.remove();
      if (a === "add") {
        aoa.push(new Array(Math.max(1, aoa[0] ? aoa[0].length : 3)).fill(""));
        draw();
      }
      if (a === "save") {
        await onSave(aoa);
        wrap.remove();
      }
    });
    document.body.appendChild(wrap);
  }

  async function editSheet(file) {
    const XLSX = await lib.xlsx();
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: "array" });
    const sheetName = wb.SheetNames[0];
    const aoa = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { header: 1, blankrows: false });
    const rows = aoa.length ? aoa : [[""]];
    rows.forEach((r, i) => {
      while (r.length < 3) r.push("");
      rows[i] = r;
    });
    sheetEditor(file.name, rows, async (grid) => {
      const out = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(out, XLSX.utils.aoa_to_sheet(grid), sheetName.slice(0, 30) || "Sheet1");
      const data = XLSX.write(out, { type: "array", bookType: "xlsx" });
      saveBlob(new Blob([data], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), file.name.replace(/\.(csv|xls)$/i, ".xlsx"));
      toast(T("Saved a new copy.", "Guardei uma cópia nova."));
    });
  }

  async function editDoc(file) {
    const mammoth = await lib.mammoth();
    const buf = await file.arrayBuffer();
    const { value } = await mammoth.extractRawText({ arrayBuffer: buf });
    const wrap = document.createElement("div");
    wrap.className = "ld-sheet";
    wrap.innerHTML = `
      <div class="ld-top">
        <span class="ld-title"></span>
        <button data-a="save" class="primary">${T("Save as Word", "Guardar como Word")}</button>
        <button data-a="x">${T("Close", "Fechar")}</button>
      </div>
      <div class="ld-body"><textarea spellcheck="false"></textarea></div>`;
    wrap.querySelector(".ld-title").textContent = file.name;
    const ta = wrap.querySelector("textarea");
    ta.value = value;
    wrap.addEventListener("click", async (e) => {
      const a = e.target.dataset && e.target.dataset.a;
      if (a === "x") wrap.remove();
      if (a === "save") {
        await makeDocx(ta.value, file.name.replace(/\.docx$/i, "-edited"));
        wrap.remove();
        toast(T("Saved a new copy.", "Guardei uma cópia nova."));
      }
    });
    document.body.appendChild(wrap);
  }

  // ------------------------------------------------------------- injection
  function messageOf(prose) {
    let el = prose.parentElement;
    for (let i = 0; i < 8 && el; i++) {
      if (el.querySelectorAll("button").length >= 1) return el;
      el = el.parentElement;
    }
    return prose.parentElement;
  }

  function enhance(prose) {
    const host = messageOf(prose);
    if (!host) return;
    // Already has one anywhere around this message? Leave it alone.
    for (let el = prose, i = 0; el && i < 10; el = el.parentElement, i++) {
      if (el.querySelector && el.querySelector('[data-testid="button-export-doc"]')) return;
    }
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "ld-btn";
    btn.setAttribute("data-testid", "button-export-doc");
    btn.setAttribute("aria-label", T("Save as a file", "Guardar como ficheiro"));
    btn.innerHTML = `${ICON}<span>${T("Export", "Exportar")}</span>`;
    btn.onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      const md = toMarkdown(prose);
      const title =
        (document.title || "lyra").replace(/\s*[—|-]\s*Lyra.*$/i, "").trim() ||
        T("Lyra answer", "Resposta da Lyra");
      openMenu(btn, md, title.slice(0, 60));
    };
    const row = [...host.querySelectorAll("button")].find((b) => /copy|share/i.test(b.getAttribute("aria-label") || b.textContent || ""));
    if (row && row.parentElement) row.parentElement.appendChild(btn);
    else host.appendChild(btn);
  }

  let queued = false;
  function scan() {
    document.querySelectorAll(".prose-lyra").forEach((el) => {
      if (!el.closest(".ld-sheet") && el.innerText.trim()) enhance(el);
    });
  }
  const observer = new MutationObserver(() => {
    if (queued || document.hidden) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      scan();
    });
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
  scan();

  window.__LYRA_DOCS__ = { toMarkdown, makePdf, makeDocx, makeXlsx, makePptx, editSheet, editDoc, scan };
})();
