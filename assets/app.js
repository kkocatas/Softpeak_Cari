/* Cari Takip — arayüz. Veriler api.php üzerinden MySQL'de, fatura PDF'leri sunucudaki klasörde. */
(function () {
"use strict";
const COLS = ["cariler", "projeler", "faturalar", "hareketler"];
const S = {
  me: null, csrf: "", firmaVkn: "", ay: {}, pdfMaxMb: 20, canWrite: false, loaded: false,
  data: { cariler: [], projeler: [], faturalar: [], hareketler: [], dagitim: [], teklifler: [] }, acikFat: {}, bosAcik: false, yapAcik: {}, yapKapali: (() => { try { return localStorage.getItem("cari-yap-kapali") === "1"; } catch (e) { return false; } })(), selOde: new Set(), oFiltre: null, ara: null,
  agGun: (() => { try { const x = localStorage.getItem("cari-ag-gun"); return x !== null && x !== "" ? x : null; } catch (e) { return null; } })(),
  rTip: "personel", rBas: "", rBit: "", rQ: "", rAcik: {}, fDurum: "tum",
  view: "ozet", detail: null, donem: ymNow(), fTur: "tum", fDonem: "", fQ: "", hTur: "tum", hQ: "",
  modal: null, imp: [], users: null, log: null, selPer: new Set(), selFat: new Set(), selFatCari: null,
};

/* ---------- yardımcılar ---------- */
function ymNow() { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0"); }
function today() { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
const AYLAR = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
function ymLabel(ym) { if (!ym) return ""; const [y, m] = ym.split("-"); return AYLAR[+m - 1] + " " + y; }
function ymShift(ym, n) { let [y, m] = ym.split("-").map(Number); m += n; while (m < 1) { m += 12; y--; } while (m > 12) { m -= 12; y++; } return y + "-" + String(m).padStart(2, "0"); }
function esc(s) { return String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
const nf = new Intl.NumberFormat("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function tl(n) { return nf.format(Math.round((+n || 0) * 100) / 100) + " ₺"; }
function r2(n) { return Math.round((+n || 0) * 100) / 100; }
function fd(d) { if (!d) return ""; const [y, m, g] = d.split("-"); return g + "." + m + "." + y; }
function num(v) {
  if (typeof v === "number") return v; v = String(v || "").trim().replace(/\s|₺|TL/gi, ""); if (!v) return 0;
  if (v.includes(",")) v = v.replace(/\./g, "").replace(",", "."); else if (/^\d{1,3}(\.\d{3})+$/.test(v)) v = v.replace(/\./g, "");
  return parseFloat(v) || 0;
}
function kb(n) { return n > 1048576 ? (n / 1048576).toFixed(1).replace(".", ",") + " MB" : Math.max(1, Math.round(n / 1024)) + " KB"; }
function balHtml(v) {
  v = r2(v); if (Math.abs(v) < 0.005) return '<span class="bal muted">0,00 ₺</span>';
  return '<span class="bal ' + (v > 0 ? "b" : "a") + '">' + tl(Math.abs(v)) + '<span class="tag">' + (v > 0 ? "(B)" : "(A)") + "</span></span>";
}
function cari(id) { return S.data.cariler.find(c => c.id === id); }
function proje(id) { return S.data.projeler.find(p => p.id === id); }
function cariAd(id) { const c = cari(id); return c ? c.ad : "—"; }
function calcF(f) {
  const m = num(f.matrah), k = m * num(f.kdvOran) / 100, t = k * num(f.tevkifat) / 10, s = m * num(f.stopajOran) / 100;
  return { matrah: r2(m), kdv: r2(k), tevkif: r2(t), stopaj: r2(s), net: r2(m + k - t - s), brut: r2(m + k) };
}
function pdfUrl(id, indir) { return "api.php?a=pdf&id=" + encodeURIComponent(id) + (indir ? "&indir=1" : ""); }
/* ---------- firma ayarlarından gelen değerler (koda gömülü değil) ---------- */
function firmaAd() { return (S.ay && S.ay.firma_ad) || "Firma"; }
function vKdv() { const x = num(S.ay && S.ay.varsayilan_kdv); return x >= 0 && S.ay && S.ay.varsayilan_kdv !== undefined && S.ay.varsayilan_kdv !== "" ? x : 20; }
function kdvListe() { const l = String((S.ay && S.ay.kdv_oranlari) || "20,18,10,8,1,0").split(",").map(Number).filter(x => !isNaN(x)); return l.length ? l : [20]; }
function kdvOpts(sel) { const l = kdvListe().slice(); if (sel != null && sel !== "" && !l.includes(+sel)) l.push(+sel); return l.map(x => opt(x, "%" + String(x).replace(".", ","), sel)).join(""); }
function odemeListe() { const l = String((S.ay && S.ay.odeme_yontemleri) || "Havale / EFT").split(/\n/).map(x => x.trim()).filter(Boolean); return l.length ? l : ["Havale / EFT"]; }
function odemeOpts(sel) { const l = odemeListe().slice(); if (sel && !l.includes(sel)) l.push(sel); return l.map(x => opt(x, x, sel || l[0])).join(""); }
function firmaBar() {
  const a = S.ay || {};
  const sag = S.personel ? '<span class="fb-sag">' + temaBtn() + "</span>" : '<span class="fb-sag"><button class="ara-btn" data-act="ara" title="Ara (Ctrl+K)" aria-label="Ara">' + ic("ara") + '<span class="ara-yazi">Personel, fatura, tutar ara</span><kbd>Ctrl K</kbd></button>' + temaBtn() + "</span>";
  if (!a.firma_ad) return '<div class="firma-bar">' + (S.canWrite ? '<span class="muted small">Firma unvanı girilmemiş.</span><a href="#" data-nav="ayar">Ayarlar\'dan girin</a>' : "") + sag + "</div>";
  return '<div class="firma-bar"><span class="unvan">' + esc(a.firma_ad) + "</span>" + (a.firma_vkn ? '<span class="vkn">VKN ' + esc(a.firma_vkn) + "</span>" : "") + sag + "</div>";
}
function logoKoyuUygula() { document.documentElement.setAttribute("data-logo-koyu", (S.ay && S.ay.logo_koyu) || "normal"); }
function logoSrc() { return (S.ay && S.ay.logo_url) || ""; }
function csvAd(ek) { const f = String((S.ay && S.ay.firma_ad) || "cari").toLocaleLowerCase("tr").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ı/g, "i").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "cari"; return f + "-" + ek; }
function kdvli(b) { return '<div class="small muted kdvli">KDV dahil ' + tl(b) + "</div>"; }
function ckdv(c) { return 1 + num(c.kdvOran ?? vKdv()) / 100; }
function belgeEtiket(f) { return f.belgeTur && f.belgeTur !== "pdf" ? "e-Fatura" : "PDF"; }
const BIRIMLER = ["gün", "saat", "adet", "ay", "hafta"];
/** "23 gün", "160 saat"; miktar girilmemiş gelen faturada Firma A/G'den tam / yarım gün çıkıyorsa tahmini gösterir. */
function miktarF(f) {
  const m = num(f.miktar);
  if (m > 0) return { m, b: f.birim || "adet", tahmin: false };
  const ac = [...String(f.aciklama || "").matchAll(/(?:^|[\s(·|-])(\d{1,4}(?:[.,]\d{1,2})?)\s*(gün|saat|adet)(?![a-zçğıöşü])/gi)];
  if (ac.length === 1) return { m: num(ac[0][1]), b: ac[0][2].toLocaleLowerCase("tr"), tahmin: true, kaynak: "açıklamadan" };
  if (f.tur !== "gelen") return null;
  const c = cari(f.cariId), ag = c && c.tip === "personel" ? num(c.aylikAlis) : 0;
  if (!(ag > 0) || !(num(f.matrah) > 0)) return null;
  const g = num(f.matrah) / ag;
  return g > 0 && g <= 31 && Math.abs(g * 2 - Math.round(g * 2)) < 0.005 ? { m: Math.round(g * 2) / 2, b: "gün", tahmin: true, kaynak: "Firma A/G'ye bölünerek hesaplandı" } : null;
}
/** Fatura penceresinde birim "gün" iken miktar × A/G ile matrahı önerir (gelen: Firma A/G, kesilen: personelin Müşteri A/G'si). */
function miktarMatrah() {
  const h = document.getElementById("m-miktar-hint"), mt = document.getElementById("m-matrah"); if (!h || !mt) return;
  h.textContent = "";
  if (v("m-birim") !== "gün" || !S.canWrite) return;
  const gelen = v("m-tur") === "gelen", p = cari(gelen ? v("m-cari") : v("m-personel")), ag = p && p.tip === "personel" ? num(gelen ? p.aylikAlis : p.aylikSatis) : 0, g = num(v("m-miktar"));
  if (!(ag > 0)) return;
  h.textContent = (gelen ? "Firma" : "Müşteri") + " A/G " + tl(ag) + " × gün";
  if (g > 0 && (!mt.value || mt.dataset.oto === mt.value)) { mt.value = nf.format(r2(g * ag)); mt.dataset.oto = mt.value; updCalc(); }
}
function miktarYaz(x) { return x ? nf.format(x.m).replace(/,00$/, "") + " " + x.b : ""; }
function miktarHtml(f, cls) {
  const x = miktarF(f); if (!x) return "";
  return '<span class="miktar ' + (cls || "") + (x.tahmin ? " tahmin" : "") + '"' + (x.tahmin ? ' title="Faturada miktar girilmemiş; ' + esc(x.kaynak) + '"' : "") + ">" + (x.tahmin ? "≈ " : "") + miktarYaz(x) + "</span>";
}
/** Belge metninden miktar + birim: "23 Gün 10.100TL", "160 Saat 450,00". Aynı birimli satırlar toplanır; farklı birimler varsa boş döner. */
function miktarBul(T) {
  T = normText(T || ""); const top = {};
  const re = /(?:^|[\s|])(\d{1,6}(?:[.,]\d{1,2})?)\s*(gün|gun|saat|adet|ay|hafta)\s+(?!\d{1,2}[.\/]\d{1,2}[.\/]\d{2,4})\d/gi;
  let m; while ((m = re.exec(T))) { const b = m[2].toLocaleLowerCase("tr").replace("gun", "gün"); top[b] = (top[b] || 0) + num(m[1]); }
  const k = Object.keys(top); return k.length === 1 ? { miktar: r2(top[k[0]]), birim: k[0] } : null;
}

function kaynakChip(f) { return f.kaynak === "personel" ? ' <span class="chip in kaynak">Personel yükledi</span>' : ""; }
function pdfLink(f) { return f.pdf ? '<a class="pdf-link" href="' + pdfUrl(f.id) + '" target="_blank" rel="noopener" data-stop="1" title="' + esc(f.pdfAd || "Fatura") + '">' + belgeEtiket(f) + "</a>" : ""; }

/* Ekstre kuralı: kesilen fatura ve ödeme = Borç; gelen fatura ve tahsilat = Alacak.
   Bakiye > 0 (B): karşı taraf bize borçlu. Bakiye < 0 (A): firma (biz) borçlu. */
function movements(cariId, projeId) {
  const rows = [];
  S.data.faturalar.forEach(f => {
    if ((cariId && f.cariId !== cariId) || (projeId && f.projeId !== projeId)) return;
    const c = calcF(f);
    rows.push({ tarih: f.tarih, kind: "fatura", rec: f, tur: f.tur === "kesilen" ? "Kesilen fatura" : "Gelen fatura", belge: f.no || "", acik: f.aciklama || "", borc: f.tur === "kesilen" ? c.net : 0, alacak: f.tur === "gelen" ? c.net : 0 });
  });
  S.data.hareketler.forEach(h => {
    if (cariId && h.cariId !== cariId) return;
    let t = num(h.tutar), kisim = false;
    // Projede: projeye bağlı ödemeler ile projenin faturalarına dağıtılmış ödemeler (ödeme kaydında proje seçilmemiş olsa da)
    if (projeId && h.projeId !== projeId) {
      t = r2(dagH(h.id).filter(d => { const f = S.data.faturalar.find(x => x.id === d.faturaId); return f && f.projeId === projeId; }).reduce((s, d) => s + num(d.tutar), 0));
      if (t <= 0.004) return; kisim = t < num(h.tutar) - 0.004;
    }
    rows.push({ tarih: h.tarih, kind: "hareket", rec: h, tur: h.tur === "tahsilat" ? "Tahsilat" : "Ödeme", belge: h.yontem || "", acik: (h.aciklama || "") + (kisim ? (h.aciklama ? " · " : "") + "toplam " + tl(num(h.tutar)) + ", bu projeye düşen kısım" : ""), borc: h.tur === "odeme" ? t : 0, alacak: h.tur === "tahsilat" ? t : 0 });
  });
  rows.sort((a, b) => (a.tarih || "").localeCompare(b.tarih || "") || (a.kind === "fatura" ? -1 : 1));
  let run = 0; rows.forEach(r => { run = r2(run + r.borc - r.alacak); r.bakiye = run; });
  return rows;
}
function bakiye(cariId) {
  let b = 0;
  S.data.faturalar.forEach(f => { if (f.cariId !== cariId) return; const n = calcF(f).net; b += f.tur === "kesilen" ? n : -n; });
  S.data.hareketler.forEach(h => { if (h.cariId !== cariId) return; const t = num(h.tutar); b += h.tur === "odeme" ? t : -t; });
  return r2(b);
}

/* ---------- fatura ödeme durumu ---------- */
function odenenF(fid, haricH) { return r2(S.data.dagitim.reduce((t, d) => t + (d.faturaId === fid && d.hareketId !== haricH ? d.tutar : 0), 0)); }
function kalanF(f, haricH) { return r2(calcF(f).net - odenenF(f.id, haricH)); }
function dagH(hid) { return S.data.dagitim.filter(d => d.hareketId === hid); }
function bosH(h) { return r2(num(h.tutar) - dagH(h.id).reduce((t, d) => t + d.tutar, 0)); }
function durumF(f) { const o = odenenF(f.id), n = calcF(f).net; return o <= 0.004 ? "acik" : o >= n - 0.004 ? "odendi" : "kismi"; }
function durumChipF(f) { const d = durumF(f), g = f.tur === "gelen"; return d === "odendi" ? '<span class="chip odendi">' + (g ? "Ödendi" : "Tahsil edildi") + "</span>" : d === "kismi" ? '<span class="chip kismi">Kısmi</span>' : '<span class="chip acik">Açık</span>'; }
/** Açık faturalar (eskiden yeniye) — ödeme için gelen, tahsilat için kesilen. */
function acikFaturalar(cariId, harTur, haricH) { const ft = harTur === "odeme" ? "gelen" : "kesilen"; return S.data.faturalar.filter(f => f.cariId === cariId && f.tur === ft && kalanF(f, haricH) > 0.004).sort((a, b) => (a.tarih || "").localeCompare(b.tarih || "") || a.id - b.id); }
/** Tutarı eskiden yeniye açık faturalara dağıtır: {faturaId: tutar} */
function fifo(cariId, harTur, tutar, haricH) { const out = {}; let k = r2(tutar); for (const f of acikFaturalar(cariId, harTur, haricH)) { if (k <= 0.004) break; const t = Math.min(k, kalanF(f, haricH)); if (t > 0.004) { out[f.id] = r2(t); k = r2(k - t); } } return out; }
function setDagitim(hid, list) { S.data.dagitim = S.data.dagitim.filter(d => d.hareketId !== hid).concat(list || []); }

/* ---------- kesilen fatura ↔ personel eşleştirme (açıklamadaki addan) ---------- */
/** Büyük/küçük harf, Türkçe karakter, boşluk ve noktalama farklarını yok sayan karşılaştırma anahtarı. */
/** Net A/G'nin Müşteri A/G'ye oranı, ör. "%11,7". */
function agYuzde(ms, fa) { ms = num(ms); fa = num(fa); return ms > 0 ? "%" + new Intl.NumberFormat("tr-TR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format((ms - fa) / ms * 100) : ""; }
function foldName(s) { return String(s || "").toLocaleLowerCase("tr").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ı/g, "i").replace(/[^a-z0-9]/g, ""); }
function adAnahtarlari(ad) { const t = String(ad || "").trim().split(/\s+/).filter(Boolean); const a = [foldName(ad)]; if (t.length > 1) a.push(foldName(t.slice(1).concat(t[0]).join(" "))); return a.filter(x => x.length >= 5); }
function adGeciyor(metinKey, c) { return adAnahtarlari(c.ad).some(k => metinKey.includes(k)); }
const MONEY_RE = /\d{1,3}(?:\.\d{3})+,\d{2}|\d+,\d{2}/g;
/**
 * Kesilen faturanın hangi personele ne kadar (matrah) ait olduğu: [{pid, matrah|null, kaynak}].
 * Faturada "Hizmeti veren personel" seçiliyse o; değilse açıklamada adı geçen personel.
 * Açıklamada birden çok personel varsa her kalem satırının tutarı o satırdaki personele yazılır.
 */
function faturaPersonelleri(f) {
  if (f.tur !== "kesilen") return [];
  const net = calcF(f).matrah;
  if (f.personelId) return [{ pid: f.personelId, matrah: net, kaynak: "secim" }];
  const key = foldName(f.aciklama); if (!key) return [];
  const per = S.data.cariler.filter(c => c.tip === "personel");
  let bulunan = per.filter(c => c.musteriId === f.cariId && adGeciyor(key, c));
  if (!bulunan.length) bulunan = per.filter(c => adGeciyor(key, c));
  if (!bulunan.length) return [];
  if (bulunan.length === 1) return [{ pid: bulunan[0].id, matrah: net, kaynak: "aciklama" }];
  const pay = {};
  String(f.aciklama).split(/\s*\|\s*|\n/).forEach(line => {
    const lk = foldName(line), kim = bulunan.filter(c => adGeciyor(lk, c)), ms = line.match(MONEY_RE);
    if (kim.length === 1 && ms) pay[kim[0].id] = r2((pay[kim[0].id] || 0) + num(ms[ms.length - 1]));
  });
  return bulunan.map(c => ({ pid: c.id, matrah: pay[c.id] != null ? pay[c.id] : null, kaynak: "aciklama", ortak: true }));
}
/** PDF metninden kalem satırlarını (açıklama + satır tutarı) ve notları çıkarır; fatura açıklamasına yazılır. */
function kalemler(T) {
  T = normText(T);
  const out = [];
  let end = T.search(/Mal\s*[\/-]?\s*Hizmet\s*Toplam\s*Tutar/i);
  if (end < 0) end = T.search(/\n\s*(?:Ara\s*Toplam|Toplam\s*Tutar|KDV\s*Matrah[ıi]|Matrah\b)/i);
  let start = end >= 0 ? T.lastIndexOf("Sıra", end) : -1; if (start < 0 && end >= 0) start = T.slice(0, end).search(/S[ıi]ra\s*No|(?:Mal\s*[\/-]?\s*Hizmet|Malzeme|Hizmet)\s*(?:Açıklama|Adı|Cinsi)/i);
  if (end >= 0 && start >= 0) {
    let blok = T.slice(start, end); const m = blok.match(/(?:^|\n)\s*1\s+(?=[^\d\s%])/);
    if (m) {
      blok = blok.slice(m.index);
      blok.split(/\n\s*(?=\d{1,3}\s+[^\d\s%.,])/).forEach(r => {
        r = r.replace(/\s+/g, " ").trim().replace(/^\d{1,3}\s+/, "");
        const ms = r.match(MONEY_RE), tutar = ms ? ms[ms.length - 1] : "";
        const d = r.replace(/%\s*\d+(?:,\d+)?/g, " ").replace(/\d[\d.,]*\s*(?:TL|₺)?/g, " ").replace(/(^|\s)(TL|₺|Gün|Ay|Adet|Saat|Hafta)(?=\s|$)/gi, " ").replace(/\s+/g, " ").trim();
        if (!d && out.length) { if (tutar) out[out.length - 1].t = tutar; return; }
        if (d) out.push({ d, t: tutar });
      });
    }
  }
  const satirlar = out.map(x => x.d + (x.t ? " · " + x.t + " TL" : ""));
  const not = T.match(/Not\s*:\s*([^\n]+)/i);
  if (not && !/^Yaln[ıi]z/i.test(not[1].trim())) satirlar.push("Not: " + not[1].trim());
  return satirlar.join(" | ").slice(0, 500);
}
/** Kalem tablosu bulunamazsa: PDF metninde adı geçen personelin satırları (eşleştirme için yeterli). */
function personelSatirlari(T) {
  const per = S.data.cariler.filter(c => c.tip === "personel"), out = [];
  normText(T).split("\n").forEach(l => { const k = foldName(l); if (k && per.some(c => adGeciyor(k, c)) && !out.includes(l.trim())) out.push(l.replace(/\s+/g, " ").trim()); });
  return out.join(" | ").slice(0, 500);
}
function bosAciklamalar() { return S.data.faturalar.filter(f => f.tur === "kesilen" && f.pdf && !(f.aciklama || "").trim() && !f.personelId); }
async function aciklamalariDoldur() {
  if (S.acikBusy) return;
  const list = bosAciklamalar();
  S.acikBusy = true; S.acikSonuc = null; render();
  let n = 0; const hata = [];
  for (const f of list) {
    const ad = (f.no || fd(f.tarih)) + " (" + cariAd(f.cariId) + ")";
    try {
      const isPdf = !f.belgeTur || f.belgeTur === "pdf";
      const r = await fetch(pdfUrl(f.id, !isPdf), { credentials: "same-origin" }); if (!r.ok) throw new Error("belge sunucuda açılamadı");
      const blob = await r.blob();
      let ac = "";
      if (isPdf) {
        const T = await pdfText(blob);
        if (T.replace(/\s+/g, "").length < 40) throw new Error("PDF'te metin yok (taranmış / resim olarak kaydedilmiş)");
        ac = kalemler(T) || personelSatirlari(T);
        if (!ac) throw new Error("kalem tablosu bulunamadı ve personel adı geçmiyor");
      } else ac = (await faturaDosyalari(new File([blob], "fatura." + f.belgeTur, { type: f.belgeTur === "zip" ? "application/zip" : "application/xml" })))[0].ubl.aciklama;
      if (!ac) throw new Error("e-Fatura dosyasında kalem açıklaması yok");
      const j = await api("save", { q: "&t=faturalar", body: Object.assign({}, f, { aciklama: ac }) }); upsert("faturalar", j.rec); n++;
    } catch (e) { hata.push(ad + ": " + e.message); }
  }
  S.acikBusy = false;
  S.acikSonuc = { n, hata };
  // Okunamayanlar için uyarı bir daha kendiliğinden çıkmasın (yeni boş fatura gelince yeniden çıkar)
  if (hata.length) await yapGizle("acikbos:" + bosAciklamalar().map(f => f.id).sort().join("-").slice(0, 70));
  render();
  toast(n + " faturanın açıklaması dolduruldu" + (hata.length ? ", " + hata.length + " fatura okunamadı" : ""));
}
function acikUyari() {
  if (!S.canWrite) return "";
  const R = S.acikSonuc;
  if (R && R.hata.length) return '<div class="banner"><span><b>' + R.hata.length + " fatura okunamadı.</b> " + (R.n ? R.n + " faturanın açıklaması dolduruldu. " : "") + "Bunların açıklamasını fatura penceresinde elle yazabilir ya da \"Hizmeti veren personel\" alanından personeli seçebilirsiniz." +
    '<ul class="small acik-hata">' + R.hata.map(x => "<li>" + esc(x) + "</li>").join("") + '</ul></span><button class="btn ghost sm yap-sil" data-act="acik-kapat" aria-label="Kapat">✕</button></div>';
  const bos = bosAciklamalar(); if (!bos.length) return "";
  const k = "acikbos:" + bos.map(f => f.id).sort().join("-").slice(0, 70);
  if (yapGizli().has(k)) return "";
  return '<div class="banner"><span><b>' + bos.length + ' kesilen faturanın açıklaması boş.</b> Müşteriye kesilen faturayı personelle eşleştirmek için kalem satırlarını (personel adlarını) PDF\'lerden okuyalım.</span><span class="actions"><button class="btn" data-act="acik-doldur"' + (S.acikBusy ? " disabled" : "") + ">" + (S.acikBusy ? "Okunuyor…" : "PDF'lerden oku") + '</button><button class="btn ghost sm yap-sil" data-yapsil="' + k + '" aria-label="Uyarıyı kapat" title="Uyarıyı kapat">✕</button></span></div>';
}

/* ---------- sunucu ---------- */
async function api(a, opts = {}) {
  const init = { method: opts.method || (opts.body || opts.form ? "POST" : "GET"), credentials: "same-origin", headers: { "X-CSRF": S.csrf } };
  if (opts.form) init.body = opts.form;
  else if (opts.body) { init.headers["Content-Type"] = "application/json"; init.body = JSON.stringify(opts.body); }
  let r, j;
  try { r = await fetch("api.php?a=" + a + (opts.q || ""), init); }
  catch (e) { throw new Error("Sunucuya ulaşılamadı. İnternet bağlantınızı kontrol edin."); }
  try { j = await r.json(); } catch (e) { throw new Error("Sunucu beklenmeyen bir yanıt verdi (HTTP " + r.status + ")."); }
  if (r.status === 401 && a !== "password") { location.reload(); throw new Error(j.error); }
  if (!j.ok) { const e = new Error(j.error || "İşlem tamamlanamadı."); e.status = r.status; throw e; }
  return j;
}
function upsert(col, rec) { const l = S.data[col], i = l.findIndex(x => x.id === rec.id); if (i >= 0) l[i] = rec; else l.push(rec); }

/* ---------- toast ---------- */
let tT; function toast(msg) { const r = document.getElementById("toast-root"); r.innerHTML = '<div class="toast" role="status">' + esc(msg) + "</div>"; clearTimeout(tT); tT = setTimeout(() => r.innerHTML = "", 3000); }

/* ---------- ikonlar (çizgi, 24px ızgara) ---------- */
const IKON = {
  ozet: '<path d="M4 13h6V4H4zM14 20h6v-9h-6zM14 4h6v4h-6zM4 20h6v-3H4z"/>',
  personel: '<circle cx="9" cy="8" r="3.2"/><path d="M3.5 19c.6-3 2.9-4.8 5.5-4.8s4.9 1.8 5.5 4.8"/><path d="M15.5 5.2a3 3 0 0 1 0 5.6M17.5 14.6c1.6.6 2.7 2.1 3 4.4"/>',
  musteri: '<path d="M4 20V6.5L11 4v16M11 9h9v11M4 20h17"/><path d="M7 9h1M7 12.5h1M7 16h1M14.5 12.5h2M14.5 16h2"/>',
  proje: '<path d="M3.5 7.5h17v11a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5z"/><path d="M8.5 7.5V5.5A1.5 1.5 0 0 1 10 4h4a1.5 1.5 0 0 1 1.5 1.5v2M3.5 12.5h17"/>',
  fatura: '<path d="M6 3.5h12v17l-2.5-1.6-2.5 1.6-2.5-1.6-2.5 1.6L6 20.5z"/><path d="M9 8h6M9 11.5h6M9 15h3.5"/>',
  hareket: '<path d="M4 8h14l-3.5-3.5M20 16H6l3.5 3.5"/>',
  teklif: '<path d="M6.5 3.5h8l4 4v12a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1v-15a1 1 0 0 1 1-1z"/><path d="M14.5 3.5v4h4M9 12.5h6M9 16h4"/>',
  odenecek: '<path d="M4 7.5A1.5 1.5 0 0 1 5.5 6H18v3"/><path d="M4 7.5v10A1.5 1.5 0 0 0 5.5 19H19a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1H5.5A1.5 1.5 0 0 1 4 7.5"/><circle cx="16" cy="14" r="1.2"/>',
  rapor: '<path d="M4 20h16M7 16v-5M12 16V7M17 16v-8"/>',
  agrapor: '<rect x="4" y="5" width="16" height="15" rx="1.5"/><path d="M4 9.5h16M8.5 3.5v3M15.5 3.5v3M8 13.5h2M14 13.5h2M8 16.5h2"/>',
  arsiv: '<path d="M12 15V4M7.5 8.5 12 4l4.5 4.5"/><path d="M4.5 14v4.5A1.5 1.5 0 0 0 6 20h12a1.5 1.5 0 0 0 1.5-1.5V14"/>',
  ayar: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
  cikis: '<path d="M14 4h4.5A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5H14M10 16l4-4-4-4M14 12H4"/>',
  ara: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
  gunes: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/>',
  ay: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
  benim: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c.8-3.6 3.6-5.6 7-5.6s6.2 2 7 5.6"/>',
  daha: '<circle cx="5.5" cy="12" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><circle cx="18.5" cy="12" r="1.3" fill="currentColor"/>',
  telefon: '<rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M11 18.5h2"/>',
};
function ic(k) { return '<svg class="i" viewBox="0 0 24 24" aria-hidden="true">' + (IKON[k] || "") + "</svg>"; }

/* ---------- sözleşme ve belge ekleri ---------- */
function boyutYaz(b) { return b >= 1048576 ? (b / 1048576).toFixed(1).replace(".", ",") + " MB" : Math.max(1, Math.round(b / 1024)) + " KB"; }
const BELGE_KABUL = ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.odp,.rtf,.txt,.csv,.png,.jpg,.jpeg";
function belgeEkleBtn(tur, id, sm) {
  return S.canWrite ? '<label class="btn sm' + (sm ? " ghost" : "") + '">' + (S.belgeBusy ? "Yükleniyor…" : "+ Belge ekle") + '<input type="file" class="belge-in" data-belge-sahip="' + tur + ":" + id + '" accept="' + BELGE_KABUL + '" multiple hidden></label>' : "";
}
function belgeListe(tur, id, kompakt) {
  const bs = (S.data.belgeler || []).filter(b => b.sahipTur === tur && b.sahipId === id);
  if (!bs.length) return kompakt ? "" : '<div class="empty small">' + (S.canWrite ? "Sözleşme, teklif, ek protokol gibi belgeleri ekleyin ya da dosyayı bu alana sürükleyin. PDF, Word, Excel, PowerPoint ve resim dosyaları eklenebilir." : "Eklenmiş belge yok.") + "</div>";
  return '<ul class="belge-list' + (kompakt ? " kompakt" : "") + '">' + bs.map(b => {
    const goster = ["pdf", "png", "jpg", "jpeg", "txt", "csv"].includes(b.tur), url = "api.php?a=belge&id=" + encodeURIComponent(b.id);
    return '<li><span class="belge-tur t-' + esc(b.tur) + '">' + esc(b.tur.toUpperCase()) + '</span><div class="bl-ad"><a href="' + url + (goster ? "" : "&indir=1") + '" target="_blank" rel="noopener">' + esc(b.ad) + '</a><div class="small muted">' + fd((b.tarih || "").slice(0, 10)) + " · " + boyutYaz(b.boyut) + (b.aciklama ? " · " + esc(b.aciklama) : "") + "</div></div>" +
      '<div class="yap-btn">' + (goster ? '<a class="btn sm" href="' + url + '" target="_blank" rel="noopener">Aç</a>' : "") + '<a class="btn sm" href="' + url + '&indir=1">İndir</a>' +
      (S.canWrite ? '<button class="btn ghost sm sil" data-belge-sil="' + b.id + '">' + (S.belgeSilOnay === b.id ? "Silinsin mi?" : "Sil") + "</button>" : "") + "</div></li>";
  }).join("") + "</ul>";
}
function tarihSaat(t) { return t ? fd(t.slice(0, 10)) + (t.length > 15 ? " " + t.slice(11, 16) : "") : ""; }
function notlarHtml(tur, id, kompakt) {
  const ns = (S.data.notlar || []).filter(n => n.sahipTur === tur && n.sahipId === id);
  let h = S.canWrite ? '<form class="not-form" data-not-sahip="' + tur + ":" + id + '" novalidate><textarea rows="' + (kompakt ? 2 : 3) + '" maxlength="2000" placeholder="Not yazın; ör. görüşme notu, söz verilen ödeme tarihi" aria-label="Not"></textarea><button class="btn sm primary" type="submit">Not ekle</button></form>' : "";
  if (ns.length) h += '<ul class="not-list">' + ns.map(n => '<li><div class="not-metin">' + esc(n.metin) + '</div><div class="small muted">' + esc(n.yazan || "") + (n.yazan ? " · " : "") + tarihSaat(n.tarih) +
    (S.canWrite ? ' · <button class="linkbtn sil-link" data-not-sil="' + n.id + '">' + (S.notSilOnay === n.id ? "Silinsin mi?" : "Sil") + "</button>" : "") + "</div></li>").join("") + "</ul>";
  else if (!kompakt) h += '<div class="empty small">' + (S.canWrite ? "Henüz not yok." : "Not yok.") + "</div>";
  return h;
}
function ekPanel(tur, id) {
  return '<div class="panel ek-panel" data-belge-hedef="' + tur + ":" + id + '"><div class="panel-head"><h2>Notlar ve belgeler</h2>' + belgeEkleBtn(tur, id) + '</div><div class="ek-grid"><div><h3>Notlar</h3>' + notlarHtml(tur, id) + "</div><div><h3>Sözleşmeler ve belgeler</h3>" + belgeListe(tur, id) + "</div></div></div>";
}
function ekSayisi(tur, id) { return { n: (S.data.notlar || []).filter(x => x.sahipTur === tur && x.sahipId === id).length, b: (S.data.belgeler || []).filter(x => x.sahipTur === tur && x.sahipId === id).length }; }
function ekChip(f) { const e = ekSayisi("fatura", f.id); return e.n || e.b ? ' <span class="chip mute ek-chip" title="Bu faturaya eklenmiş notlar ve belgeler">' + [e.n && e.n + " not", e.b && e.b + " belge"].filter(Boolean).join(" · ") + "</span>" : ""; }
async function notEkle(sahip, metin, form) {
  metin = String(metin || "").trim(); if (!metin) { toast("Not boş olamaz."); return; }
  const [tur, id] = sahip.split(":");
  try { const j = await api("not_ekle", { body: { sahipTur: tur, sahipId: id, metin } }); (S.data.notlar = S.data.notlar || []).unshift(j.rec); render(); toast("Not eklendi"); }
  catch (e) { toast(e.message); }
}
async function notSil(id) {
  if (S.notSilOnay !== id) { S.notSilOnay = id; render(); setTimeout(() => { if (S.notSilOnay === id) { S.notSilOnay = null; render(); } }, 4000); return; }
  S.notSilOnay = null;
  try { await api("not_sil", { body: { id } }); S.data.notlar = S.data.notlar.filter(n => n.id !== id); render(); toast("Not silindi"); } catch (e) { toast(e.message); }
}

/* ---------- hatırlanan cihazlar ---------- */
function cihazAdi(ua) {
  ua = ua || ""; const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac OS X|Macintosh/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "Bilinmeyen cihaz";
  const br = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "";
  return os + (br ? " · " + br : "");
}
async function loadCihazlar() { try { S.cihazlar = (await api("cihazlar")).cihazlar; } catch (e) { S.cihazlar = []; } render(); }
function cihazPanel() {
  const L = S.cihazlar;
  let h = '<div class="panel"><div class="panel-head"><h2>Hatırlanan cihazlar</h2>' + (L && L.length ? '<button class="btn sm danger" data-act="cihaz-hepsi">Hepsinden çıkış yap</button>' : "") + '</div><p class="small muted" style="margin:0 0 10px">Girişte "Bu cihazda beni hatırla" işaretlenen cihazlar 30 gün boyunca şifre sormadan açılır. Kaybolan ya da artık kullanmadığınız bir cihazı buradan kaldırın. Şifrenizi değiştirince diğer cihazlar kendiliğinden çıkış yapar.</p>';
  if (!L) h += '<div class="empty small">Yükleniyor…</div>';
  else if (!L.length) h += '<div class="empty small">Hatırlanan cihaz yok.</div>';
  else h += '<ul class="belge-list">' + L.map(c => '<li><span class="belge-tur">' + ic("telefon") + '</span><div class="bl-ad"><b>' + esc(cihazAdi(c.cihaz)) + (c.bu ? ' <span class="chip ok">Bu cihaz</span>' : "") + '</b><div class="small muted">Son kullanım ' + tarihSaat(c.son_kullanim || c.olusturma) + " · " + fd(String(c.son_kullanma).slice(0, 10)) + ' tarihine kadar</div></div><div class="yap-btn"><button class="btn ghost sm sil" data-cihaz-sil="' + c.id + '">Kaldır</button></div></li>').join("") + "</ul>";
  return h + "</div>";
}

async function belgeYukle(sahip, files) {
  const [tur, id] = sahip.split(":"), ok = [...files], max = S.pdfMaxMb * 1048576;
  if (!ok.length || S.belgeBusy) return;
  S.belgeBusy = true; render(); let n = 0; const hata = [];
  for (const f of ok) {
    if (f.size > max) { hata.push(f.name + ": " + S.pdfMaxMb + " MB'tan büyük"); continue; }
    const fd_ = new FormData(); fd_.append("sahip_tur", tur); fd_.append("sahip_id", id); fd_.append("dosya", f, f.name);
    try { const j = await api("belge_yukle", { form: fd_ }); (S.data.belgeler = S.data.belgeler || []).unshift(j.rec); n++; } catch (e) { hata.push(f.name + ": " + e.message); }
  }
  S.belgeBusy = false; render();
  toast((n ? n + " belge eklendi" : "Belge eklenemedi") + (hata.length ? " · " + hata.join(" · ") : ""));
}
async function belgeSil(id) {
  if (S.belgeSilOnay !== id) { S.belgeSilOnay = id; render(); setTimeout(() => { if (S.belgeSilOnay === id) { S.belgeSilOnay = null; render(); } }, 4000); return; }
  S.belgeSilOnay = null;
  try { await api("belge_sil", { body: { id } }); S.data.belgeler = S.data.belgeler.filter(b => b.id !== id); render(); toast("Belge silindi"); } catch (e) { toast(e.message); }
}

/* ---------- KDV ve tevkifat özeti (fatura tarihine göre, aylık) ---------- */
function kdvSatirlari() {
  const ok = f => (!S.rBas || f.tarih >= S.rBas) && (!S.rBit || f.tarih <= S.rBit), m = {};
  S.data.faturalar.filter(ok).forEach(f => {
    const ay = (f.tarih || "").slice(0, 7); if (!ay) return;
    const r = m[ay] = m[ay] || { ay, sN: 0, sM: 0, sK: 0, sT: 0, sS: 0, aN: 0, aM: 0, aK: 0, aT: 0, aS: 0 }, c = calcF(f);
    if (f.tur === "kesilen") { r.sN++; r.sM += c.matrah; r.sK += c.kdv; r.sT += c.tevkif; r.sS += c.stopaj; }
    else { r.aN++; r.aM += c.matrah; r.aK += c.kdv; r.aT += c.tevkif; r.aS += c.stopaj; }
  });
  return Object.values(m).map(r => Object.assign(r, { beyan: r2(r.sK - r.sT), fark: r2(r.sK - r.sT - r.aK) })).sort((a, b) => b.ay.localeCompare(a.ay));
}
function vKdvOzet(h) {
  const rows = kdvSatirlari();
  if (!rows.length) return h + '<div class="panel"><div class="empty"><strong>Bu aralıkta fatura yok</strong>Tarih aralığını genişletin.</div></div>';
  const T = rows.reduce((t, r) => { Object.keys(t).forEach(k => t[k] += r[k]); return t; }, { sM: 0, sK: 0, sT: 0, beyan: 0, aM: 0, aK: 0, aT: 0, sS: 0, aS: 0, fark: 0 });
  const fark = x => x >= 0 ? tl(x) : '<span class="a">' + tl(-x) + '</span><div class="small muted">devreden</div>';
  h += '<div class="kpis">' + kpi("Hesaplanan KDV", tl(T.sK), "Kesilen faturalarda · tevkifat −" + tl(T.sT)) + kpi("Beyan edilecek KDV", tl(T.beyan), "Hesaplanan − alıcının ödediği tevkifat") + kpi("İndirilecek KDV", tl(T.aK), "Gelen faturalarda" + (T.aT ? " · 2 no.lu KDV " + tl(T.aT) : "")) + kpi(T.fark >= 0 ? "Tahmini ödenecek KDV" : "Tahmini devreden KDV", tl(Math.abs(T.fark)), "Beyan edilecek − indirilecek") + "</div>";
  h += '<div class="panel"><div class="panel-head"><h2>Aylık KDV ve tevkifat</h2><span class="small muted">Fatura tarihine göre · tutarlar ₺</span></div><div class="tw"><table class="kdvtab"><thead><tr><th>Ay</th><th class="num">Satış matrahı</th><th class="num">Hesaplanan KDV</th><th class="num">Tevkifat (satış)</th><th class="num">Beyan edilecek KDV</th><th class="num">Alış matrahı</th><th class="num">İndirilecek KDV</th><th class="num">Tevkifat (alış)</th><th class="num">Ödenecek / devreden</th></tr></thead><tbody>' +
    rows.map(r => "<tr><td><b>" + ymLabel(r.ay) + '</b><div class="small muted">' + r.sN + " kesilen · " + r.aN + ' gelen</div></td><td class="num">' + tl(r.sM) + '</td><td class="num">' + tl(r.sK) + '</td><td class="num">' + (r.sT ? "−" + tl(r.sT) : "—") + '</td><td class="num"><b>' + tl(r.beyan) + '</b></td><td class="num">' + tl(r.aM) + '</td><td class="num">' + tl(r.aK) + '</td><td class="num">' + (r.aT ? tl(r.aT) : "—") + '</td><td class="num"><b>' + fark(r.fark) + "</b></td></tr>").join("") +
    '</tbody><tfoot><tr><td>Toplam</td><td class="num">' + tl(T.sM) + '</td><td class="num">' + tl(T.sK) + '</td><td class="num">' + (T.sT ? "−" + tl(T.sT) : "—") + '</td><td class="num">' + tl(T.beyan) + '</td><td class="num">' + tl(T.aM) + '</td><td class="num">' + tl(T.aK) + '</td><td class="num">' + (T.aT ? tl(T.aT) : "—") + '</td><td class="num">' + fark(T.fark) + "</td></tr></tfoot></table></div>" +
    '<p class="small muted kdv-not">Tevkifat (satış): kesilen tevkifatlı faturalarda KDV\'nin alıcının beyan edip ödediği kısmı; bu kısmı siz beyan etmezsiniz. Tevkifat (alış): gelen tevkifatlı faturalarda sizin 2 no.lu KDV beyannamesiyle ödeyeceğiniz kısım.' + (T.sS || T.aS ? " Stopaj: satış " + tl(T.sS) + ", alış " + tl(T.aS) + "." : "") + " Ödenecek / devreden tutarı, önceki aydan devreden KDV ve diğer beyan kalemleri hariç tahminidir; beyan için mali müşavirinizle kontrol edin.</p></div>";
  return h;
}
function kdvExcel() {
  const rows = kdvSatirlari().slice().reverse();
  const x = [["Ay", "Kesilen fatura", "Satış matrahı", "Hesaplanan KDV", "Tevkifat (satış)", "Beyan edilecek KDV", "Stopaj (satış)", "Gelen fatura", "Alış matrahı", "İndirilecek KDV", "Tevkifat (alış, 2 no.lu)", "Stopaj (alış)", "Ödenecek (+) / devreden (−) KDV"]];
  rows.forEach(r => x.push([ymLabel(r.ay), { g: r.sN }, r.sM, r.sK, r.sT, r.beyan, r.sS, { g: r.aN }, r.aM, r.aK, r.aT, r.aS, r.fark]));
  excelIndir([{ ad: "KDV özeti", rows: x }], csvAd("kdv-ozeti") + ".xlsx");
}

/* ---------- cari mutabakat mektubu ---------- */
function mutabakatModal(id) {
  const c = cari(id); if (!c) return;
  document.getElementById("modal-root").innerHTML = '<div class="overlay" data-m="bg"><form class="modal" id="mt-form" data-id="' + id + '" role="dialog" aria-modal="true" aria-label="Mutabakat mektubu" novalidate><div class="modal-head"><h2>Mutabakat mektubu · ' + esc(c.ad) + '</h2><button type="button" class="btn ghost" data-m="close" aria-label="Kapat">✕</button></div>' +
    '<p class="small muted" style="margin:0 0 12px">Seçilen tarih itibarıyla cari bakiyeyi bildiren, karşı tarafın imzalayıp geri göndereceği mektup. Açılan sayfadan yazdırabilir ya da PDF olarak kaydedebilirsiniz.</p>' +
    '<div class="form"><label class="f">Bakiye tarihi<input type="date" id="mt-tarih" value="' + today() + '"></label><label class="f">Yanıt süresi (gün)<input type="number" id="mt-gun" min="1" max="60" value="15"></label>' +
    '<label class="f full chk"><input type="checkbox" id="mt-ekstre" checked> Hesap ekstresini (o tarihe kadarki hareketler) mektuba ekle</label></div>' +
    '<div class="modal-foot"><span></span><div class="r"><button type="button" class="btn" data-m="close">Vazgeç</button><button type="submit" class="btn primary">Mektubu oluştur</button></div></div></form></div>';
}
function mutabakatAc(id) {
  const c = cari(id), tarih = v("mt-tarih") || today(), gun = Math.max(1, Math.min(60, parseInt(v("mt-gun"), 10) || 15)), ekstre = document.getElementById("mt-ekstre").checked;
  const rows = movements(id).filter(r => (r.tarih || "") <= tarih);
  let b = 0, tb = 0, ta = 0; rows.forEach(r => { b = r2(b + r.borc - r.alacak); tb += r.borc; ta += r.alacak; });
  const a = S.ay || {}, firma = a.firma_ad || a.uygulama_ad || "", w = window.open("", "_blank");
  if (!w) { toast("Tarayıcı yeni pencereyi engelledi; açılır pencerelere izin verin."); return; }
  const para = x => tl(Math.abs(x)), durum = b > 0.004 ? "<b>" + para(b) + "</b> tutarında <b>borç</b> bakiyesi (şirketimize borçlu)" : b < -0.004 ? "<b>" + para(b) + "</b> tutarında <b>alacak</b> bakiyesi (şirketimizden alacaklı)" : "<b>sıfır (0,00 ₺)</b> bakiye";
  const logo = logoSrc() ? '<img src="' + new URL(logoSrc(), location.href).href + '" alt="" style="max-height:56px;max-width:180px">' : "";
  const tablo = !ekstre ? "" : '<h3>Hesap ekstresi (' + fd(tarih) + " itibarıyla)</h3><table><thead><tr><th>Tarih</th><th>İşlem</th><th>Belge / açıklama</th><th class=n>Borç</th><th class=n>Alacak</th><th class=n>Bakiye</th></tr></thead><tbody>" +
    (() => { let run = 0; return rows.map(r => { run = r2(run + r.borc - r.alacak); return "<tr><td>" + fd(r.tarih) + "</td><td>" + esc(r.tur) + "</td><td>" + esc(r.belge || "") + (r.acik ? " <small>" + esc(String(r.acik).slice(0, 120)) + "</small>" : "") + "</td><td class=n>" + (r.borc ? tl(r.borc) : "") + "</td><td class=n>" + (r.alacak ? tl(r.alacak) : "") + "</td><td class=n>" + para(run) + (run > 0.004 ? " (B)" : run < -0.004 ? " (A)" : "") + "</td></tr>"; }).join(""); })() +
    "</tbody><tfoot><tr><td colspan=3>Toplam</td><td class=n>" + tl(tb) + "</td><td class=n>" + tl(ta) + "</td><td class=n>" + para(b) + (b > 0.004 ? " (B)" : b < -0.004 ? " (A)" : "") + "</td></tr></tfoot></table>";
  w.document.write('<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>Mutabakat mektubu · ' + esc(c.ad) + "</title><style>" +
    "body{font-family:'Segoe UI',system-ui,-apple-system,sans-serif;color:#111;max-width:760px;margin:32px auto;padding:0 24px;font-size:14px;line-height:1.55}" +
    ".bas{display:flex;justify-content:space-between;align-items:flex-start;gap:20px;border-bottom:2px solid #111;padding-bottom:14px;margin-bottom:22px}.bas .f{text-align:right;font-size:12.5px;color:#444}.bas .f b{display:block;font-size:14px;color:#111}" +
    "h1{font-size:18px;margin:0 0 18px}h3{font-size:14px;margin:26px 0 8px}table{width:100%;border-collapse:collapse;font-size:12px}th,td{border-bottom:1px solid #ccc;padding:5px 6px;text-align:left;vertical-align:top}th{background:#f2f2f2}.n{text-align:right;white-space:nowrap}tfoot td{font-weight:600;border-top:2px solid #111}small{color:#555}" +
    ".kutu{border:1px solid #111;padding:14px 16px;margin:22px 0}.imza{display:grid;grid-template-columns:1fr 1fr;gap:40px;margin-top:36px}.imza div{border-top:1px solid #111;padding-top:6px;font-size:12.5px;min-height:70px}" +
    ".yaz{position:fixed;top:12px;right:12px;font:inherit;padding:8px 14px;border:0;border-radius:8px;background:#2f56d6;color:#fff;cursor:pointer}@media print{.yaz{display:none}body{margin:0 auto}}</style></head><body>" +
    '<button class="yaz" onclick="print()">Yazdır / PDF kaydet</button>' +
    '<div class="bas"><div>' + logo + '</div><div class="f"><b>' + esc(firma) + "</b>" + (a.firma_vkn ? "VKN " + esc(a.firma_vkn) + "<br>" : "") + fd(today()) + "</div></div>" +
    "<h1>Cari Hesap Mutabakat Mektubu</h1><p>Sayın <b>" + esc(c.ad) + "</b>" + (c.vkn ? " (VKN/TCKN " + esc(c.vkn) + ")" : "") + ",</p>" +
    "<p>Şirketimiz kayıtlarına göre <b>" + fd(tarih) + "</b> tarihi itibarıyla cari hesabınız " + durum + " vermektedir.</p>" +
    "<p>Bu bakiyeye mutabık olup olmadığınızı, mutabık değilseniz kendi kayıtlarınıza göre hesap ekstrenizi, bu mektubu aldığınız tarihten itibaren <b>" + gun + " gün</b> içinde bildirmenizi rica ederiz.</p>" +
    '<div class="kutu"><b>Yanıtımız:</b><br><br>☐ Mutabıkız.<br>☐ Mutabık değiliz. Kayıtlarımıza göre ' + fd(tarih) + " itibarıyla bakiye: ............................ ₺ (borç / alacak)</div>" +
    tablo + '<div class="imza"><div><b>' + esc(firma) + "</b><br>Kaşe / imza</div><div><b>" + esc(c.ad) + "</b><br>Kaşe / imza · tarih</div></div>" +
    "<script>setTimeout(function(){print()},400)<\/script></body></html>");
  w.document.close(); closeModal();
}

/* ---------- teklifler: teklif formu, Excel / Word / PDF çıktısı ---------- */
const TK_DURUM = { taslak: ["Taslak", "mute"], gonderildi: ["Gönderildi", "in"], onaylandi: ["Onaylandı", "ok"], reddedildi: ["Reddedildi", "no"] };
const TK_BIRIM = ["gün", "saat", "adet", "ay", "hafta", "paket", "kişi"];
function teklif(id) { return (S.data.teklifler || []).find(t => t.id === id); }
function tkHesap(t) {
  const kal = (t.kalemler || []).map(k => Object.assign({}, k, { miktar: num(k.miktar), fiyat: num(k.fiyat), tutar: r2(num(k.miktar) * num(k.fiyat)) }));
  const ara = r2(kal.reduce((s, k) => s + k.tutar, 0)), kdv = r2(ara * num(t.kdvOran) / 100);
  const ag = r2(kal.filter(k => k.birim === "gün").reduce((s, k) => s + k.miktar, 0));
  return { kal, ara, kdv, genel: r2(ara + kdv), ag };
}
function tkMusteri(t) { return t.musteriId ? cariAd(t.musteriId) : t.musteriAd || ""; }
function tkDurumChip(t) { const d = TK_DURUM[t.durum] || TK_DURUM.taslak; return '<span class="chip ' + d[1] + '">' + d[0] + "</span>"; }
function tkMiktar(n) { return nf.format(n).replace(/,00$/, ""); }
function tkYeni(preset) {
  const p = preset || {}, pr = p.projeId ? proje(p.projeId) : null;
  return { id: "", no: "", tarih: today(), gecerlilik: "", musteriId: p.musteriId || (pr ? pr.musteriId : "") || "", musteriAd: "", projeId: p.projeId || "", baslama: pr ? pr.baslangic || "" : "", teslim: pr ? pr.bitis || "" : "", onay: "",
    hazirlayan: (S.me && S.me.ad) || "", yetkili: "", isTanimi: pr ? pr.ad : "", kalemler: [{ miktar: "", birim: "gün", aciklama: "", fiyat: "" }], kdvOran: num(vKdv()), sartlar: (S.ay && S.ay.teklif_sartlar) || "", durum: "taslak" };
}
function tkAc(id, preset) {
  const t = id ? teklif(id) : null;
  S.tk = t ? JSON.parse(JSON.stringify(t)) : tkYeni(preset); S.tkDegisti = !t; S.tkSilOnay = false;
  S.detail = { type: "teklif", id: id || "" }; S.view = "teklif"; render(); window.scrollTo(0, 0);
}

function teklifTablo(list, kisa) {
  if (!list.length) return "";
  return '<div class="tw"><table class="tk-liste"><thead><tr><th>No</th><th>Tarih</th>' + (kisa ? "" : "<th>Müşteri</th>") + '<th>İş tanımı</th><th class="num">Tutar (KDV hariç)</th><th>Durum</th><th></th></tr></thead><tbody>' +
    list.map(t => { const h = tkHesap(t); return '<tr class="click" data-tk="' + t.id + '"><td><b>' + esc(t.no) + "</b></td><td>" + fd(t.tarih) + (t.gecerlilik ? '<div class="small muted">Geçerli: ' + fd(t.gecerlilik) + "</div>" : "") + "</td>" +
      (kisa ? "" : "<td>" + esc(tkMusteri(t)) + (t.projeId && proje(t.projeId) ? '<div class="small muted">Proje: ' + esc(proje(t.projeId).ad) + "</div>" : "") + "</td>") +
      '<td class="tk-is">' + esc(String(t.isTanimi || "").split("\n")[0].slice(0, 90) || "—") + (h.ag ? '<div class="small muted">' + tkMiktar(h.ag) + " adam/gün</div>" : "") + '</td><td class="num"><b>' + tl(h.ara) + '</b><div class="small muted">KDV dahil ' + tl(h.genel) + "</div></td><td>" + tkDurumChip(t) + "</td>" +
      '<td class="tk-cikti"><button class="btn sm" data-tk-cikti="xlsx:' + t.id + '" title="Excel indir">Excel</button><button class="btn sm" data-tk-cikti="docx:' + t.id + '" title="Word indir">Word</button><button class="btn sm" data-tk-cikti="pdf:' + t.id + '" title="PDF olarak kaydet / yazdır">PDF</button></td></tr>'; }).join("") +
    "</tbody></table></div>";
}
function vTeklifList() {
  const all = (S.data.teklifler || []).slice().sort((a, b) => (b.tarih || "").localeCompare(a.tarih || "") || +b.id - +a.id), fl = S.tkFiltre || "tum", q = foldName(S.tkQ || "");
  let list = all.filter(t => fl === "tum" || t.durum === fl);
  if (q) list = list.filter(t => foldName([t.no, tkMusteri(t), t.isTanimi, t.projeId && proje(t.projeId) ? proje(t.projeId).ad : ""].join(" ")).includes(q));
  const T = d => all.filter(t => t.durum === d).reduce((s, t) => s + tkHesap(t).ara, 0);
  let h = printHead("Teklifler") + '<div class="top"><div><h1>Teklifler</h1><div class="sub">Müşterilere verilen fiyat teklifleri · Excel, Word ve PDF olarak firma antetli çıktı</div></div><div class="actions"><button class="btn" data-act="print">Yazdır</button>' + (S.canWrite ? '<button class="btn primary" data-act="tk-yeni">+ Yeni teklif</button>' : "") + "</div></div>";
  h += '<div class="kpis">' + kpi("Bekleyen teklif", tl(T("gonderildi")), all.filter(t => t.durum === "gonderildi").length + " teklif · KDV hariç") + kpi("Onaylanan", tl(T("onaylandi")), all.filter(t => t.durum === "onaylandi").length + " teklif · KDV hariç") + kpi("Taslak", String(all.filter(t => t.durum === "taslak").length), "henüz gönderilmedi") + kpi("Reddedilen", String(all.filter(t => t.durum === "reddedildi").length), "teklif") + "</div>";
  h += '<div class="panel"><div class="toolbar"><div class="seg" role="group" aria-label="Durum">' + [["tum", "Tümü"], ["taslak", "Taslak"], ["gonderildi", "Gönderildi"], ["onaylandi", "Onaylandı"], ["reddedildi", "Reddedildi"]].map(([k, l]) => '<button data-tkfiltre="' + k + '" aria-pressed="' + (fl === k) + '">' + l + "</button>").join("") + '</div><input type="search" id="tk-q" placeholder="Müşteri, no, iş tanımı ara" value="' + esc(S.tkQ || "") + '" style="flex:1;min-width:160px"></div>';
  h += list.length ? teklifTablo(list) : '<div class="empty"><strong>' + (all.length ? "Eşleşen teklif yok" : "Henüz teklif yok") + "</strong>" + (all.length ? "Filtreyi değiştirin." : "\"Yeni teklif\" ile ilk teklifinizi hazırlayın; proje sayfasından da teklif eklenebilir.") + "</div>";
  return h + "</div>";
}
/** Proje ve müşteri sayfalarındaki teklifler bölümü */
function teklifPanel(filtre, preset, baslik) {
  const list = (S.data.teklifler || []).filter(filtre).sort((a, b) => (b.tarih || "").localeCompare(a.tarih || ""));
  if (!list.length && !S.canWrite) return "";
  return '<div class="panel"><div class="panel-head"><h2>' + esc(baslik || "Teklifler") + (list.length ? ' <span class="muted small">' + list.length + "</span>" : "") + "</h2>" + (S.canWrite ? '<button class="btn sm" data-act="tk-yeni" data-tk-preset="' + esc(JSON.stringify(preset)) + '">+ Teklif hazırla</button>' : "") + "</div>" +
    (list.length ? teklifTablo(list, !!preset.musteriId && !preset.projeId) : '<div class="empty small">Henüz teklif yok.</div>') + "</div>";
}

function vTeklif() {
  const t = S.tk; if (!t) { S.detail = null; return vTeklifList(); }
  const ro = RO(), h_ = tkHesap(t), yeni = !t.id, liste = S.tkElle || (!t.musteriId && !!t.musteriAd);
  const prOpts = opt("", "— Yok —", t.projeId) + S.data.projeler.filter(p => !t.musteriId || p.musteriId === t.musteriId || p.id === t.projeId).map(p => opt(p.id, p.ad + " · " + cariAd(p.musteriId), t.projeId)).join("");
  let h = '<button class="back" data-nav="teklif">← Teklifler</button><div class="top"><div><h1>' + (yeni ? "Yeni teklif" : "Teklif " + esc(t.no)) + '</h1><div class="meta">' + (yeni ? "<span>Teklif no kaydedince verilir (boş bırakırsanız sıradaki numara)</span>" : "<span>" + esc(tkMusteri(t)) + "</span><span>" + fd(t.tarih) + "</span>" + tkDurumChip(t)) + "</div></div>" +
    '<div class="actions">' + (!yeni ? '<button class="btn" data-tk-cikti="xlsx:">Excel</button><button class="btn" data-tk-cikti="docx:">Word</button><button class="btn" data-tk-cikti="pdf:">PDF</button>' : "") +
    (S.canWrite && !yeni ? '<button class="btn" data-act="tk-kopya">Kopyala</button>' : "") + (S.canWrite ? '<button class="btn primary" data-act="tk-kaydet">' + (S.tkBusy ? "Kaydediliyor…" : "Kaydet") + "</button>" : "") + "</div></div>";
  h += '<form id="tk-form" class="tk-form" novalidate autocomplete="off">';
  h += '<div class="panel"><div class="panel-head"><h2>Teklif bilgileri</h2></div><div class="form tk-ust">' +
    '<label class="f">Teklif no<input id="tk-no" value="' + esc(t.no) + '" maxlength="30" placeholder="otomatik"' + ro + "></label>" +
    '<label class="f">Teklif tarihi<input type="date" id="tk-tarih" value="' + esc(t.tarih) + '" required' + ro + "></label>" +
    '<label class="f">Geçerlilik tarihi<input type="date" id="tk-gecerlilik" value="' + esc(t.gecerlilik) + '"' + ro + '><span class="tk-hizli">' + (S.canWrite ? [15, 30, 60].map(g => '<button type="button" class="link" data-tk-gecer="' + g + '">' + g + " gün</button>").join("") : "") + "</span></label>" +
    '<label class="f">Durum<select id="tk-durum"' + ro + ">" + Object.entries(TK_DURUM).map(([k, d]) => opt(k, d[0], t.durum)).join("") + "</select></label>" +
    '<label class="f tk-genis">Müşteri' + (liste ? '<span class="tk-mus"><input id="tk-musad" value="' + esc(t.musteriAd) + '" maxlength="150" placeholder="Müşteri / firma adı"' + ro + '>' + (S.canWrite ? '<button type="button" class="btn sm" data-act="tk-mus-liste">Listeden seç</button>' : "") + "</span>" :
      '<span class="tk-mus"><select id="tk-musteri"' + ro + ">" + cariOpts("musteri", t.musteriId, "— Seçin —") + "</select>" + (S.canWrite ? '<button type="button" class="btn sm" data-act="tk-mus-elle" title="Henüz cari kartı olmayan bir firma için">Listede yok</button>' : "") + "</span>") + "</label>" +
    '<label class="f">Müşteri yetkilisi<input id="tk-yetkili" value="' + esc(t.yetkili) + '" maxlength="100" placeholder="Ad soyad"' + ro + "></label>" +
    '<label class="f">Hazırlayan<input id="tk-hazirlayan" value="' + esc(t.hazirlayan) + '" maxlength="100"' + ro + "></label>" +
    '<label class="f tk-genis">Proje<select id="tk-proje"' + ro + ">" + prOpts + "</select></label>" +
    '<label class="f">Başlama tarihi<input type="date" id="tk-baslama" value="' + esc(t.baslama) + '"' + ro + "></label>" +
    '<label class="f">Teslim tarihi<input type="date" id="tk-teslim" value="' + esc(t.teslim) + '"' + ro + "></label>" +
    '<label class="f">Onay tarihi<input type="date" id="tk-onay" value="' + esc(t.onay) + '"' + ro + "></label>" +
    '<label class="f">KDV oranı<select id="tk-kdv"' + ro + ">" + [...new Set([...kdvListe().map(Number), num(t.kdvOran)])].map(x => opt(String(x), "%" + x, String(num(t.kdvOran)))).join("") + "</select></label>" +
    '<label class="f full">İş tanımı<textarea id="tk-is" rows="2" maxlength="4000" placeholder="ör. Proje analiz, test ve geçmiş veri gönderimi"' + ro + ">" + esc(t.isTanimi) + "</textarea></label></div></div>";
  h += '<div class="panel"><div class="panel-head"><h2>Kalemler</h2><span class="small muted">Tutar = miktar × birim fiyat (KDV hariç)</span></div><div class="tk-kalemler" role="table" aria-label="Teklif kalemleri"><div class="tk-k tk-kbas" role="row"><span>Miktar</span><span>Birim</span><span>Açıklama</span><span class="num">Birim fiyatı</span><span class="num">Tutar</span><span></span></div>' +
    t.kalemler.map((k, i) => '<div class="tk-k" role="row" data-i="' + i + '">' +
      '<input class="num" data-k="miktar" inputmode="decimal" aria-label="Miktar" value="' + esc(k.miktar === "" || k.miktar == null ? "" : tkMiktar(num(k.miktar))) + '" placeholder="0"' + ro + ">" +
      '<select data-k="birim" aria-label="Birim"' + ro + ">" + TK_BIRIM.map(b => opt(b, b, k.birim || "gün")).join("") + "</select>" +
      '<input data-k="aciklama" aria-label="Açıklama" value="' + esc(k.aciklama) + '" maxlength="500" placeholder="ör. Analiz / test / dokümantasyon"' + ro + ">" +
      '<input class="num" data-k="fiyat" inputmode="decimal" aria-label="Birim fiyatı" value="' + esc(k.fiyat === "" || k.fiyat == null ? "" : nf.format(num(k.fiyat))) + '" placeholder="0,00"' + ro + ">" +
      '<span class="num tk-tutar" data-tutar="' + i + '">' + tl(h_.kal[i] ? h_.kal[i].tutar : 0) + "</span>" +
      (S.canWrite && t.kalemler.length > 1 ? '<button type="button" class="btn ghost sm tk-ksil" data-tk-ksil="' + i + '" aria-label="Kalemi sil">✕</button>' : "<span></span>") + "</div>").join("") +
    "</div>" + (S.canWrite ? '<button type="button" class="btn sm" data-act="tk-kalem">+ Kalem ekle</button>' : "") +
    '<div class="tk-toplam" id="tk-toplam">' + tkToplamHtml(t, h_) + "</div></div>";
  h += '<div class="panel"><div class="panel-head"><h2>Şartlar ve notlar</h2><span class="small muted">Çıktıda kalemlerin altında yer alır' + (S.canWrite ? " · varsayılan metin Ayarlar > Firma bilgilerinden değiştirilir" : "") + '</span></div><textarea id="tk-sartlar" rows="4" maxlength="3000" placeholder="ör. Fiyatlara KDV dahil değildir. Ödeme: fatura tarihinden itibaren 30 gün."' + ro + ">" + esc(t.sartlar) + "</textarea></div>";
  h += "</form>";
  if (!yeni && S.canWrite) h += '<div class="tk-alt">' + (S.tkSilOnay ? '<span class="small">Teklif kalıcı olarak silinecek.</span><button class="btn" data-act="tk-sil-vazgec">Vazgeç</button><button class="btn danger" data-act="tk-sil-evet">Evet, sil</button>' : '<button class="btn danger ghost" data-act="tk-sil">Teklifi sil</button>') + "</div>";
  if (!firmaBilgiVar()) h += '<div class="small muted tk-ipucu">İpucu: Çıktılardaki firma adresi, telefon, e-posta ve web adresi Ayarlar > Firma ve uygulama bölümünden girilir.</div>';
  return h;
}
function firmaBilgiVar() { const a = S.ay || {}; return !!(a.firma_adres || a.firma_telefon || a.firma_eposta || a.firma_web); }
function tkToplamHtml(t, h_) {
  return "<div><span>Toplam</span><b>" + tl(h_.ara) + "</b></div><div><span>KDV %" + num(t.kdvOran) + "</span><b>" + tl(h_.kdv) + '</b></div><div class="genel"><span>Genel toplam</span><b>' + tl(h_.genel) + "</b></div>" + (h_.ag ? '<div class="ag"><span>Toplam A/G</span><b>' + tkMiktar(h_.ag) + " gün</b></div>" : "");
}
/** Formdaki değerleri S.tk'ye okur (yeniden çizmeden; odak kaybolmasın) */
function tkOku() {
  const t = S.tk; if (!t || !document.getElementById("tk-form")) return;
  const g = id => { const e = document.getElementById(id); return e ? e.value : undefined; };
  [["no", "tk-no"], ["tarih", "tk-tarih"], ["gecerlilik", "tk-gecerlilik"], ["durum", "tk-durum"], ["yetkili", "tk-yetkili"], ["hazirlayan", "tk-hazirlayan"], ["projeId", "tk-proje"], ["baslama", "tk-baslama"], ["teslim", "tk-teslim"], ["onay", "tk-onay"], ["isTanimi", "tk-is"], ["sartlar", "tk-sartlar"]].forEach(([k, id]) => { const x = g(id); if (x !== undefined) t[k] = x; });
  if (g("tk-musteri") !== undefined) { t.musteriId = g("tk-musteri"); t.musteriAd = ""; }
  if (g("tk-musad") !== undefined) { t.musteriAd = g("tk-musad"); t.musteriId = ""; }
  if (g("tk-kdv") !== undefined) t.kdvOran = num(g("tk-kdv"));
  document.querySelectorAll(".tk-k[data-i]").forEach(r => { const k = t.kalemler[+r.dataset.i]; if (!k) return; r.querySelectorAll("[data-k]").forEach(e => { k[e.dataset.k] = e.dataset.k === "miktar" || e.dataset.k === "fiyat" ? (e.value.trim() === "" ? "" : num(e.value)) : e.value; }); });
}
function tkCanli() {
  tkOku(); S.tkDegisti = true; const t = S.tk, h_ = tkHesap(t);
  h_.kal.forEach((k, i) => { const e = document.querySelector('[data-tutar="' + i + '"]'); if (e) e.textContent = tl(k.tutar); });
  const tp = document.getElementById("tk-toplam"); if (tp) tp.innerHTML = tkToplamHtml(t, h_);
}
async function tkKaydet(sessiz) {
  tkOku(); const t = S.tk;
  if (!t.musteriId && !String(t.musteriAd || "").trim()) { toast("Müşteri seçin ya da adını yazın."); return null; }
  if (!t.kalemler.some(k => String(k.aciklama || "").trim() || num(k.miktar) || num(k.fiyat))) { toast("En az bir kalem girin."); return null; }
  S.tkBusy = true; if (!sessiz) render();
  try {
    const j = await api("teklif_kaydet", { body: t });
    S.data.teklifler = S.data.teklifler || []; upsert("teklifler", j.rec);
    S.tk = JSON.parse(JSON.stringify(j.rec)); S.tkDegisti = false; S.tkElle = false; S.detail = { type: "teklif", id: j.rec.id }; S.tkBusy = false; render();
    if (!sessiz) toast("Teklif kaydedildi · no " + j.rec.no);
    return j.rec;
  } catch (e) { S.tkBusy = false; render(); toast(e.message); return null; }
}
async function tkCikti(tur, id) {
  let t = id ? teklif(id) : S.tk;
  if (!id && S.canWrite && (S.tkDegisti || !t.id)) { t = await tkKaydet(true); if (!t) return; }
  if (!t) return;
  try {
    if (tur === "pdf") return tkPdf(t);
    toast(tur === "xlsx" ? "Excel hazırlanıyor…" : "Word hazırlanıyor…");
    const blob = tur === "xlsx" ? await tkExcel(t) : await tkWord(t);
    indir(blob, tkDosyaAdi(t) + "." + tur);
  } catch (e) { console.error(e); toast("Dosya oluşturulamadı: " + e.message); }
}
function tkDosyaAdi(t) { return ("Teklif-" + t.no + "-" + tkMusteri(t)).normalize("NFC").replace(/[\\/:*?"<>|\x00-\x1F]+/g, " ").replace(/\s+/g, "-").slice(0, 80).replace(/[.\-]+$/, ""); }

/* Çıktı ortak verisi */
function tkBelge(t) {
  const a = S.ay || {}, h_ = tkHesap(t);
  const iletisim = [a.firma_eposta && "E-posta: " + a.firma_eposta, a.firma_telefon && "Telefon: " + a.firma_telefon, a.firma_web].filter(Boolean);
  const sol = [["Başlama tarihi", fd(t.baslama)], ["Teslim tarihi", fd(t.teslim)], ["Onay tarihi", fd(t.onay)], t.projeId && proje(t.projeId) ? ["Proje", proje(t.projeId).ad] : null].filter(Boolean);
  const sag = [["Teklif tarihi", fd(t.tarih)], ["Teklif no", t.no], ["Müşteri", tkMusteri(t)], ["Geçerlilik tarihi", fd(t.gecerlilik)], ["Hazırlayan", t.hazirlayan], ["Müşteri yetkilisi", t.yetkili]];
  return { a, h: h_, firma: a.firma_ad || a.uygulama_ad || "", baslik: (a.firma_ad || "") + " Teklif Formu", adres: a.firma_adres || "", vkn: a.firma_vkn || "", iletisim, sol, sag };
}
/** Logo: PNG/JPEG baytları ve piksel boyutu (WEBP/GIF ise PNG'ye çevrilir). */
async function tkLogo() {
  const src = logoSrc(); if (!src) return null;
  try {
    const blob = await (await fetch(src, { credentials: "same-origin" })).blob();
    const url = URL.createObjectURL(blob), img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; });
    let data, ext = blob.type === "image/jpeg" ? "jpeg" : "png";
    if (blob.type === "image/png" || blob.type === "image/jpeg") data = new Uint8Array(await blob.arrayBuffer());
    else { const c = document.createElement("canvas"); c.width = img.naturalWidth; c.height = img.naturalHeight; c.getContext("2d").drawImage(img, 0, 0); data = new Uint8Array(await (await new Promise(r => c.toBlob(r, "image/png"))).arrayBuffer()); ext = "png"; }
    URL.revokeObjectURL(url);
    return { data, ext, w: img.naturalWidth || 400, h: img.naturalHeight || 120 };
  } catch (e) { return null; }
}
function tkSigdir(l, maxW, maxH) { const o = Math.min(maxW / l.w, maxH / l.h, 1.5); return { w: Math.round(l.w * o), h: Math.round(l.h * o) }; }

/* --- Excel --- */
async function tkExcel(t) {
  const B = tkBelge(t), h_ = B.h, logo = await tkLogo(), JSZip = await loadJSZip(), z = new JSZip();
  const x = xmlEsc, seri = iso => { const [y, m, d] = iso.split("-").map(Number); return (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000; };
  // stiller: 0 normal, 1 başlık, 2 adres(italik gri), 3 etiket kalın, 4 değer, 5 tarih, 6 tablo başlığı, 7 miktar, 8 metin hücre, 9 para, 10 toplam etiketi, 11 toplam para, 12 genel toplam etiketi, 13 genel toplam para, 14 uzun metin(wrap), 15 küçük gri, 16 değer kalın, 17 A/G sayı
  const styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<numFmts count="3"><numFmt numFmtId="164" formatCode="dd.mm.yyyy"/><numFmt numFmtId="165" formatCode="#,##0.00 &quot;₺&quot;"/><numFmt numFmtId="166" formatCode="#,##0.##"/></numFmts>' +
    '<fonts count="7"><font><sz val="10"/><name val="Calibri"/></font><font><b/><sz val="15"/><color rgb="FF3D5F87"/><name val="Calibri"/></font><font><i/><sz val="9"/><color rgb="FF555555"/><name val="Calibri"/></font><font><b/><sz val="10"/><name val="Calibri"/></font><font><b/><sz val="10"/><color rgb="FF4A5568"/><name val="Calibri"/></font><font><b/><sz val="12"/><name val="Calibri"/></font><font><sz val="9"/><color rgb="FF555555"/><name val="Calibri"/></font></fonts>' +
    '<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF2F5F9"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEEF3F9"/><bgColor indexed="64"/></patternFill></fill></fills>' +
    '<borders count="4"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="thin"><color rgb="FFD0D5DD"/></bottom><diagonal/></border><border><left/><right/><top style="thin"><color rgb="FF9DB6D3"/></top><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="thin"><color rgb="FF9DB6D3"/></bottom><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="21">' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
    '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"><alignment vertical="center"/></xf>' +
    '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"><alignment vertical="top" wrapText="1"/></xf>' +
    '<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"><alignment horizontal="left"/></xf>' +
    '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"><alignment horizontal="left"/></xf>' +
    '<xf numFmtId="0" fontId="4" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"><alignment horizontal="center" vertical="center"/></xf>' +
    '<xf numFmtId="166" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"><alignment horizontal="center" vertical="top"/></xf>' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"><alignment vertical="top" wrapText="1"/></xf>' +
    '<xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"><alignment vertical="top"/></xf>' +
    '<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"><alignment horizontal="right"/></xf>' +
    '<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
    '<xf numFmtId="0" fontId="5" fillId="3" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1"><alignment horizontal="right"/></xf>' +
    '<xf numFmtId="165" fontId="5" fillId="3" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"><alignment vertical="top" wrapText="1"/></xf>' +
    '<xf numFmtId="0" fontId="6" fillId="0" borderId="0" xfId="0" applyFont="1"><alignment vertical="top" wrapText="1"/></xf>' +
    '<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"><alignment horizontal="left" wrapText="1"/></xf>' +
    '<xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"><alignment horizontal="left"/></xf>' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="3" xfId="0" applyBorder="1"/>' +
    '<xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"><alignment horizontal="right"/></xf>' +
    '<xf numFmtId="0" fontId="5" fillId="0" borderId="0" xfId="0" applyFont="1"><alignment vertical="center"/></xf>' +
    '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  const rows = {}, merge = [], yuk = {};
  const put = (ref, xml) => { const r = +ref.replace(/^[A-Z]+/, ""); (rows[r] = rows[r] || []).push([ref, xml]); };
  const s = (ref, v, st) => { if (v == null || v === "") { if (st) put(ref, '<c r="' + ref + '" s="' + st + '"/>'); return; } put(ref, '<c r="' + ref + '" s="' + (st || 0) + '" t="inlineStr"><is><t xml:space="preserve">' + x(v) + "</t></is></c>"); };
  const n = (ref, v, st) => put(ref, '<c r="' + ref + '" s="' + st + '"><v>' + (+v || 0) + "</v></c>");
  const f = (ref, fm, v, st) => put(ref, '<c r="' + ref + '" s="' + st + '"><f>' + x(fm) + "</f><v>" + (+v || 0) + "</v></c>");
  const d = (ref, iso, st) => iso ? put(ref, '<c r="' + ref + '" s="' + (st || 5) + '"><v>' + seri(iso) + "</v></c>") : null;
  // Antet: solda firma adı, adres ve iletişim; sağda logo (F1)
  s("B1", B.firma, 1); merge.push("B1:E1"); yuk[1] = 24;
  s("B2", [B.adres, B.vkn ? "VKN " + B.vkn : ""].filter(Boolean).join(" · "), 15); merge.push("B2:E2"); yuk[2] = 15;
  s("B3", B.iletisim.join(" · "), 15); merge.push("B3:E3"); yuk[3] = 15;
  if (logo) { const o = tkSigdir(logo, 260, 66); yuk[1] = Math.max(24, Math.round(o.h * 0.75) - 26); }
  for (const c of "BCDEFG") s(c + "4", "", 18);
  s("B6", "TEKLİF FORMU", 1); yuk[6] = 26;
  if (tkKonu(t)) { s("B7", "Proje: " + tkKonu(t), 20); merge.push("B7:E7"); yuk[7] = 20; }
  // Bilgi blokları
  const sagSat = [["Teklif tarihi", t.tarih, "d"], ["Teklif no", t.no], ["Müşteri", tkMusteri(t), "b"], ["Geçerlilik tarihi", t.gecerlilik, "d"], ["Hazırlayan", t.hazirlayan], ["Müşteri yetkilisi", t.yetkili]];
  sagSat.forEach(([l, v, tip], i) => { const r = 8 + i; s("F" + r, l + " :", 3); if (tip === "d") d("G" + r, v); else s("G" + r, v, tip === "b" ? 16 : 4); });
  const solSat = [["Başlama tarihi", t.baslama], ["Teslim tarihi", t.teslim], ["Onay tarihi", t.onay]];
  solSat.forEach(([l, v], i) => { const r = 8 + i; s("B" + r, l + " :", 3); d("C" + r, v); merge.push("C" + r + ":D" + r); });
  if (t.projeId && proje(t.projeId)) { s("B11", "Proje :", 3); s("C11", proje(t.projeId).ad, 4); merge.push("C11:D11"); }
  // İş tanımı
  s("B15", "İş Tanımı :", 3);
  s("B16", t.isTanimi || "", 14); merge.push("B16:G16"); yuk[16] = Math.max(18, 15 * Math.ceil(Math.max(1, String(t.isTanimi || "").split("\n").reduce((a, l) => a + Math.max(1, Math.ceil(l.length / 110)), 0))));
  // Kalemler
  const H = 18; ["MİKTAR", "BİRİM", "AÇIKLAMA", "BİRİM FİYATI", "TUTAR"].forEach((l, i) => s("BCDEF"[i] + H, l, 6)); merge.push("F" + H + ":G" + H); s("G" + H, "", 6); yuk[H] = 22;
  h_.kal.forEach((k, i) => {
    const r = H + 1 + i;
    n("B" + r, k.miktar, 7); s("C" + r, k.birim, 8); s("D" + r, k.aciklama, 8); n("E" + r, k.fiyat, 9); f("F" + r, "B" + r + "*E" + r, k.tutar, 9); s("G" + r, "", 9); merge.push("F" + r + ":G" + r);
    if (String(k.aciklama).length > 48) yuk[r] = 15 * Math.ceil(String(k.aciklama).length / 48);
  });
  const son = H + Math.max(1, h_.kal.length), aralik = "F" + (H + 1) + ":F" + son;
  let r = son + 2;
  const top = (etk, fm, v, stE, stF) => { s("E" + r, etk, stE); f("F" + r, fm, v, stF); s("G" + r, "", stF); merge.push("F" + r + ":G" + r); return r++; };
  const rT = top("Toplam :", "SUM(" + aralik + ")", h_.ara, 10, 11);
  const rK = top("KDV %" + num(t.kdvOran) + " :", "ROUND(F" + rT + "*" + num(t.kdvOran) / 100 + ",2)", h_.kdv, 10, 11);
  top("Genel Toplam :", "F" + rT + "+F" + rK, h_.genel, 12, 13);
  if (h_.ag) top("Toplam A/G (gün) :", 'SUMIF(C' + (H + 1) + ":C" + son + ',"gün",B' + (H + 1) + ":B" + son + ")", h_.ag, 10, 19);
  r++;
  if (t.sartlar) { s("B" + r, "Şartlar ve notlar :", 3); r++; s("B" + r, t.sartlar, 15); merge.push("B" + r + ":G" + r); yuk[r] = 13 * String(t.sartlar).split("\n").reduce((a, l) => a + Math.max(1, Math.ceil(l.length / 120)), 0) + 4; r += 2; }
  r += 2; s("B" + r, (B.firma || "Firma"), 3); merge.push("B" + r + ":D" + r); s("F" + r, "Müşteri onayı", 3); merge.push("F" + r + ":G" + r);
  r++; s("B" + r, "İmza / kaşe", 15); s("F" + r, "İmza / kaşe / tarih", 15); yuk[r + 1] = 40; r++;
  const last = r + 1;
  const satirlar = Object.keys(rows).map(Number).sort((a, b) => a - b), kolSira = c => c.charCodeAt(0);
  const tumSat = [...new Set([...satirlar, ...Object.keys(yuk).map(Number)])].sort((a, b) => a - b);
  const sheet = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:G' + last + '"/><sheetViews><sheetView workbookViewId="0" showGridLines="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/>' +
    '<cols><col min="1" max="1" width="2.6" customWidth="1"/><col min="2" max="2" width="17" customWidth="1"/><col min="3" max="3" width="11" customWidth="1"/><col min="4" max="4" width="46" customWidth="1"/><col min="5" max="5" width="17" customWidth="1"/><col min="6" max="6" width="19" customWidth="1"/><col min="7" max="7" width="24" customWidth="1"/><col min="8" max="8" width="2.6" customWidth="1"/></cols><sheetData>' +
    tumSat.map(i => '<row r="' + i + '"' + (yuk[i] ? ' ht="' + yuk[i] + '" customHeight="1"' : "") + ">" + (rows[i] || []).sort((p, q) => kolSira(p[0]) - kolSira(q[0])).map(c => c[1]).join("") + "</row>").join("") +
    '</sheetData><mergeCells count="' + merge.length + '">' + merge.map(m => '<mergeCell ref="' + m + '"/>').join("") + "</mergeCells>" +
    '<printOptions horizontalCentered="1"/><pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="portrait" fitToWidth="1" fitToHeight="0"/>' +
    '<headerFooter><oddFooter>&amp;C&amp;8' + x(B.firma) + ' · Teklif ' + x(t.no) + ' · Sayfa &amp;P / &amp;N</oddFooter></headerFooter>' + (logo ? '<drawing r:id="rId1"/>' : "") + "</worksheet>";
  z.file("[Content_Types].xml", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
    (logo ? '<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>' : "") + "</Types>");
  z.file("_rels/.rels", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
  z.file("xl/workbook.xml", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Teklif" sheetId="1" r:id="rId1"/></sheets><definedNames><definedName name="_xlnm.Print_Area" localSheetId="0">Teklif!$A$1:$H$' + last + "</definedName></definedNames><calcPr calcId=\"191029\" fullCalcOnLoad=\"1\"/></workbook>");
  z.file("xl/_rels/workbook.xml.rels", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>');
  z.file("xl/styles.xml", styles);
  z.file("xl/worksheets/sheet1.xml", sheet);
  if (logo) {
    const o = tkSigdir(logo, 260, 66), E = 9525;
    z.file("xl/worksheets/_rels/sheet1.xml.rels", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/></Relationships>');
    z.file("xl/drawings/_rels/drawing1.xml.rels", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/logo.' + logo.ext + '"/></Relationships>');
    z.file("xl/drawings/drawing1.xml", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<xdr:oneCellAnchor><xdr:from><xdr:col>5</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>0</xdr:row><xdr:rowOff>38100</xdr:rowOff></xdr:from><xdr:ext cx="' + o.w * E + '" cy="' + o.h * E + '"/>' +
      '<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="2" name="Logo"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + o.w * E + '" cy="' + o.h * E + '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor></xdr:wsDr>');
    z.file("xl/media/logo." + logo.ext, logo.data);
  }
  return z.generateAsync({ type: "blob", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

/* --- Word --- */
async function tkWord(t) {
  const B = tkBelge(t), h_ = B.h, logo = await tkLogo(), JSZip = await loadJSZip(), z = new JSZip(), x = xmlEsc;
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
  const run = (txt, o = {}) => String(txt ?? "").split("\n").map((l, i) => (i ? "<w:r><w:br/></w:r>" : "") + "<w:r><w:rPr>" + (o.b ? "<w:b/>" : "") + (o.i ? "<w:i/>" : "") + (o.c ? '<w:color w:val="' + o.c + '"/>' : "") + (o.sz ? '<w:sz w:val="' + o.sz + '"/><w:szCs w:val="' + o.sz + '"/>' : "") + '</w:rPr><w:t xml:space="preserve">' + x(l) + "</w:t></w:r>").join("");
  const par = (ic, o = {}) => "<w:p><w:pPr>" + (o.sp != null ? '<w:spacing w:before="' + (o.bf || 0) + '" w:after="' + o.sp + '"/>' : "") + (o.jc ? '<w:jc w:val="' + o.jc + '"/>' : "") + "</w:pPr>" + ic + "</w:p>";
  const hucre = (ic, w, o = {}) => '<w:tc><w:tcPr><w:tcW w:w="' + w + '" w:type="dxa"/>' + (o.span ? '<w:gridSpan w:val="' + o.span + '"/>' : "") + (o.fill ? '<w:shd w:val="clear" w:color="auto" w:fill="' + o.fill + '"/>' : "") + (o.alt ? '<w:tcBorders><w:bottom w:val="single" w:sz="4" w:color="D0D5DD"/></w:tcBorders>' : "") + (o.ust ? '<w:tcBorders><w:top w:val="single" w:sz="12" w:color="111111"/></w:tcBorders>' : "") + '<w:vAlign w:val="' + (o.va || "top") + '"/></w:tcPr>' + (Array.isArray(ic) ? ic.join("") : ic) + "</w:tc>";
  const tablo = (gen, satirlar, o = {}) => '<w:tbl><w:tblPr><w:tblW w:w="' + gen.reduce((a, b) => a + b, 0) + '" w:type="dxa"/>' + (o.jc ? '<w:jc w:val="' + o.jc + '"/>' : "") + '<w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="40" w:type="dxa"/><w:left w:w="80" w:type="dxa"/><w:bottom w:w="40" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>' + gen.map(g => '<w:gridCol w:w="' + g + '"/>').join("") + "</w:tblGrid>" + satirlar.join("") + "</w:tbl>";
  const satir = (hc, bas) => "<w:tr>" + (bas ? '<w:trPr><w:tblHeader/></w:trPr>' : "") + hc.join("") + "</w:tr>";
  const TOPW = 10200;
  // Antet (her sayfada): solda firma bilgisi, sağda logo
  let logoXml = "";
  if (logo) {
    const o = tkSigdir(logo, 210, 60), E = 9525;
    logoXml = '<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="' + o.w * E + '" cy="' + o.h * E + '"/><wp:docPr id="1" name="Logo"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="1" name="Logo"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdLogo"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + o.w * E + '" cy="' + o.h * E + '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>';
  }
  const antetSol = [par(run(B.firma, { b: true, sz: 24 }), { sp: 20 }), B.adres || B.vkn ? par(run([B.adres, B.vkn ? "VKN " + B.vkn : ""].filter(Boolean).join(" · "), { sz: 16, c: "555555" }), { sp: 20 }) : "", B.iletisim.length ? par(run(B.iletisim.join(" · "), { sz: 16, c: "555555" }), { sp: 0 }) : ""].join("") || par("");
  const header = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr ' + W + ">" + tablo([6400, 3800], [satir([hucre(antetSol, 6400, { va: "center" }), hucre(par(logoXml, { jc: "right", sp: 0 }), 3800, { va: "center" })])]) + '<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="8" w:space="1" w:color="9DB6D3"/></w:pBdr><w:spacing w:after="0"/></w:pPr></w:p></w:hdr>';
  const footer = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr ' + W + "><w:p><w:pPr><w:jc w:val=\"center\"/></w:pPr>" + run(B.firma + " · Teklif " + t.no + " · Sayfa ", { sz: 16, c: "777777" }) + '<w:fldSimple w:instr="PAGE"><w:r><w:rPr><w:sz w:val="16"/><w:color w:val="777777"/></w:rPr><w:t>1</w:t></w:r></w:fldSimple></w:p></w:ftr>';
  // gövde
  const bilgi = (sat) => sat.filter(([, v]) => v).map(([l, v]) => par(run(l + ": ", { b: true, sz: 19 }) + run(v, { sz: 19 }), { sp: 40 })).join("") || par("");
  let body = par(run("TEKLİF FORMU", { b: true, sz: 30, c: "3D5F87" }), { sp: tkKonu(t) ? 40 : 160, bf: 120 });
  if (tkKonu(t)) body += par(run("Proje: ", { b: true, sz: 24, c: "555555" }) + run(tkKonu(t), { b: true, sz: 24, c: "3D5F87" }), { sp: 160 });
  body += tablo([5100, 5100], [satir([hucre(bilgi(B.sag), 5100), hucre(bilgi(B.sol), 5100)])]);
  if (t.isTanimi) body += par(run("İş tanımı", { b: true, sz: 21 }), { sp: 60, bf: 200 }) + par(run(t.isTanimi, { sz: 20 }), { sp: 120 });
  const kg = [1300, 1000, 4300, 1800, 1800];
  const kb = ["Miktar", "Birim", "Açıklama", "Birim fiyatı", "Tutar"].map((l, i) => hucre(par(run(l, { b: true, c: "4A5568", sz: 17 }), { jc: i >= 3 ? "right" : i < 2 ? "center" : "left", sp: 0 }), kg[i], { fill: "F2F5F9", va: "center" }));
  const ks = h_.kal.map(k => satir([
    hucre(par(run(tkMiktar(k.miktar), { sz: 19 }), { jc: "center", sp: 0 }), kg[0], { alt: 1 }), hucre(par(run(k.birim, { sz: 19 }), { jc: "center", sp: 0 }), kg[1], { alt: 1 }),
    hucre(par(run(k.aciklama, { sz: 19 }), { sp: 0 }), kg[2], { alt: 1 }), hucre(par(run(tl(k.fiyat), { sz: 19 }), { jc: "right", sp: 0 }), kg[3], { alt: 1 }), hucre(par(run(tl(k.tutar), { sz: 19 }), { jc: "right", sp: 0 }), kg[4], { alt: 1 })]));
  body += par("", { sp: 80, bf: 120 }) + tablo(kg, [satir(kb, true), ...ks]);
  const tp = [["Toplam", tl(h_.ara)], ["KDV %" + num(t.kdvOran), tl(h_.kdv)], ["Genel toplam", tl(h_.genel), 1]];
  if (h_.ag) tp.push(["Toplam A/G", tkMiktar(h_.ag) + " gün"]);
  body += par("", { sp: 60 }) + tablo([2400, 2000], tp.map(([l, v, g]) => satir([hucre(par(run(l, { b: true, sz: g ? 22 : 19 }), { jc: "right", sp: 0 }), 2400, g ? { fill: "EEF3F9" } : {}), hucre(par(run(v, { b: !!g, sz: g ? 22 : 19 }), { jc: "right", sp: 0 }), 2000, g ? { fill: "EEF3F9" } : {})])), { jc: "right" });
  if (t.sartlar) body += par(run("Şartlar ve notlar", { b: true, sz: 21 }), { sp: 60, bf: 280 }) + par(run(t.sartlar, { sz: 18, c: "333333" }), { sp: 120 });
  body += par("", { sp: 0, bf: 360 }) + tablo([5100, 5100], [satir([hucre(par(run((B.firma || "Firma") + "\nİmza / kaşe", { b: true, sz: 19 }), { sp: 0 }) + par("", { sp: 900 }), 5100), hucre(par(run("Müşteri onayı\nİmza / kaşe / tarih", { b: true, sz: 19 }), { sp: 0 }) + par("", { sp: 900 }), 5100)])]);
  const doc = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ' + W + "><w:body>" + body +
    '<w:sectPr><w:headerReference w:type="default" r:id="rIdH"/><w:footerReference w:type="default" r:id="rIdF"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1900" w:right="850" w:bottom="1000" w:left="850" w:header="450" w:footer="400" w:gutter="0"/></w:sectPr></w:body></w:document>';
  const stil = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/><w:sz w:val="20"/><w:szCs w:val="20"/><w:lang w:val="tr-TR"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="80" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style></w:styles>';
  z.file("[Content_Types].xml", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/>' +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/></Types>');
  z.file("_rels/.rels", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  z.file("word/_rels/document.xml.rels", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdS" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rIdH" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/><Relationship Id="rIdF" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/></Relationships>');
  z.file("word/_rels/header1.xml.rels", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + (logo ? '<Relationship Id="rIdLogo" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/logo.' + logo.ext + '"/>' : "") + "</Relationships>");
  if (logo) z.file("word/media/logo." + logo.ext, logo.data);
  z.file("word/document.xml", doc); z.file("word/styles.xml", stil); z.file("word/header1.xml", header); z.file("word/footer1.xml", footer);
  return z.generateAsync({ type: "blob", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
}

/** Tutarı Türkçe yazıyla yazar: 299118 → "iki yüz doksan dokuz bin yüz on sekiz" */
function sayiYazi(n) {
  const b = ["", "bir", "iki", "üç", "dört", "beş", "altı", "yedi", "sekiz", "dokuz"], o = ["", "on", "yirmi", "otuz", "kırk", "elli", "altmış", "yetmiş", "seksen", "doksan"], g = ["", "bin", "milyon", "milyar", "trilyon"];
  const uc = x => { const y = Math.floor(x / 100), r = x % 100; return [y ? (y > 1 ? b[y] + " " : "") + "yüz" : "", o[Math.floor(r / 10)], b[r % 10]].filter(Boolean).join(" "); };
  n = Math.floor(n); if (!n) return "sıfır";
  const p = []; let i = 0;
  while (n > 0) { const k = n % 1000; if (k) p.unshift(i === 1 && k === 1 ? "bin" : uc(k) + (g[i] ? " " + g[i] : "")); n = Math.floor(n / 1000); i++; }
  return p.join(" ");
}
function tutarYazi(x) {
  const tam = Math.floor(r2(x)), kr = Math.round((r2(x) - tam) * 100);
  return "Yalnız " + sayiYazi(tam) + " Türk lirası" + (kr ? " " + sayiYazi(kr) + " kuruş" : "") + ".";
}
function tkKonu(t) { const p = t.projeId && proje(t.projeId); return p ? p.ad : ""; }

/* --- PDF: antetli yazdırma sayfası (tarayıcıda "PDF olarak kaydet") --- */
function tkPdf(t) {
  const B = tkBelge(t), h_ = B.h, w = window.open("", "_blank");
  if (!w) { toast("Tarayıcı yeni pencereyi engelledi; açılır pencerelere izin verin."); return; }
  const logo = logoSrc() ? '<img class="logo" src="' + new URL(logoSrc(), location.href).href + '" alt="">' : '<div class="logo-yazi">' + esc(B.firma) + "</div>";
  const konu = tkKonu(t), isT = String(t.isTanimi || "").trim();
  const meta = [["Teklif no", t.no], ["Teklif tarihi", fd(t.tarih)], ["Geçerlilik", fd(t.gecerlilik)], ["Hazırlayan", t.hazirlayan]].filter(x => x[1]);
  const takvim = [["Başlama", t.baslama], ["Teslim", t.teslim], ["Onay", t.onay]].filter(x => x[1]);
  const sartlar = String(t.sartlar || "").split("\n").map(s => s.trim()).filter(Boolean);
  const kdvDahil = h_.genel;
  w.document.write('<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>' + esc(tkDosyaAdi(t)) + "</title><style>" +
    "@page{size:A4;margin:0}" +
    ":root{--ink:#243041;--ink2:#4a5568;--mut:#8a94a6;--line:#e6eaf0;--soft:#f7f9fc;--acc:#5b7fa8;--acc-soft:#eef3f9;--acc-ink:#3d5f87}" +
    "*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}" +
    "html{background:#eceff3}body{margin:0;font-family:'Segoe UI',Inter,'Helvetica Neue',Arial,sans-serif;color:var(--ink);font-size:11.5px;line-height:1.55}" +
    ".sayfa{width:210mm;min-height:297mm;margin:16px auto;background:#fff;box-shadow:0 6px 30px rgba(36,48,65,.10);padding:0 0 26mm;position:relative;overflow:hidden}" +
    ".serit{height:5px;background:linear-gradient(90deg,var(--acc),#9db6d3)}.ic{padding:13mm 16mm 0}" +
    /* antet */
    ".antet{display:flex;justify-content:space-between;align-items:flex-start;gap:24px}" +
    ".logo{max-height:56px;max-width:210px;display:block}.logo-yazi{font-size:18px;font-weight:700}" +
    ".firma{text-align:right;color:var(--mut);font-size:10.5px;line-height:1.6;max-width:62%}.firma b{color:var(--ink);font-size:11.5px;font-weight:600;display:block;margin-bottom:1px}" +
    ".baslik{display:flex;justify-content:space-between;align-items:flex-end;gap:20px;margin-top:22px;padding-bottom:12px;border-bottom:1px solid var(--line)}" +
    ".baslik h1{margin:0;font-size:22px;font-weight:600;letter-spacing:.14em;color:var(--acc-ink)}" +
    ".meta{display:flex;gap:22px}.meta div{display:flex;flex-direction:column}.meta span{font-size:9.5px;color:var(--mut);letter-spacing:.06em;text-transform:uppercase}.meta b{font-size:12px;font-weight:600;color:var(--ink)}" +
    /* müşteri ve proje */
    ".ust{display:grid;grid-template-columns:1fr 1.4fr;gap:14px;margin-top:16px}" +
    ".kart{border:1px solid var(--line);border-radius:12px;padding:12px 15px;background:#fff}.kart.p{background:var(--acc-soft);border-color:#dde6f1}" +
    ".e{font-size:9.5px;text-transform:uppercase;letter-spacing:.12em;color:var(--mut);font-weight:600;margin-bottom:5px}.kart.p .e{color:var(--acc)}" +
    ".kart .ad{font-size:13.5px;font-weight:600}.kart .alt{color:var(--ink2);margin-top:2px}" +
    ".kart.p .ad{font-size:16px;color:var(--acc-ink);line-height:1.3}.kart .is{white-space:pre-wrap;color:var(--ink2);margin-top:5px}" +
    ".takvim{display:flex;gap:6px;flex-wrap:wrap;margin-top:9px}.takvim span{background:#fff;border:1px solid #dde6f1;border-radius:999px;padding:2px 10px;font-size:10.5px;color:var(--ink2)}.takvim b{color:var(--ink);font-weight:600}" +
    /* kalemler */
    "table.k{width:100%;border-collapse:collapse;margin-top:20px}" +
    "table.k th{background:var(--soft);color:var(--ink2);font-weight:600;font-size:9.5px;letter-spacing:.08em;text-transform:uppercase;padding:9px 10px;text-align:left;border-top:1px solid var(--line);border-bottom:1px solid var(--line)}" +
    "table.k td{padding:10px;border-bottom:1px solid var(--line);vertical-align:top}" +
    ".n{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}.c{text-align:center;white-space:nowrap}.sira{color:var(--mut);width:26px}.ac{color:var(--ink)}" +
    /* toplam */
    ".alt-blok{display:grid;grid-template-columns:1fr 290px;gap:24px;margin-top:14px;align-items:start}" +
    ".yazi{color:var(--ink2);padding-top:4px;font-size:11px}.yazi b{color:var(--ink);font-weight:600}.yazi i{display:block;margin-top:4px;color:var(--mut)}" +
    ".top div{display:flex;justify-content:space-between;padding:5px 12px;font-variant-numeric:tabular-nums;color:var(--ink2)}" +
    ".top .g{margin-top:6px;background:var(--acc-soft);border:1px solid #dde6f1;border-radius:10px;color:var(--acc-ink);font-size:14.5px;font-weight:600;padding:10px 12px}" +
    /* şartlar, imza */
    ".sart{margin-top:22px;padding:12px 15px;background:var(--soft);border-radius:12px}.sart ol{margin:0;padding-left:18px;color:var(--ink2)}.sart li{margin:2px 0}" +
    ".imza{display:grid;grid-template-columns:1fr 1fr;gap:28px;margin-top:30px;break-inside:avoid}.imza>div{padding-top:8px;border-top:1px solid #cfd8e3;min-height:96px}" +
    ".imza b{display:block;font-weight:600}.imza small{color:var(--mut)}" +
    ".ayak{position:absolute;left:16mm;right:16mm;bottom:10mm;border-top:1px solid var(--line);padding-top:7px;display:flex;justify-content:space-between;gap:12px;color:var(--mut);font-size:9.5px}.ayak span:last-child{white-space:nowrap}" +
    ".yaz{position:fixed;top:14px;right:14px;font:600 13px 'Segoe UI',Arial,sans-serif;padding:10px 16px;border:0;border-radius:8px;background:var(--acc);color:#fff;cursor:pointer;box-shadow:0 4px 14px rgba(91,127,168,.35)}" +
    "@media print{html{background:#fff}.yaz{display:none}.sayfa{margin:0;box-shadow:none;width:auto;min-height:auto}.ayak{position:fixed}thead{display:table-header-group}tr{break-inside:avoid}}" +
    "</style></head><body>" +
    '<button class="yaz" onclick="print()">PDF olarak kaydet / yazdır</button><div class="sayfa"><div class="serit"></div><div class="ic">' +
    '<div class="antet"><div>' + logo + '</div><div class="firma"><b>' + esc(B.firma) + "</b>" + esc([B.adres, B.vkn ? "VKN " + B.vkn : ""].filter(Boolean).join(" · ")) + (B.iletisim.length ? "<br>" + esc(B.iletisim.join(" · ")) : "") + "</div></div>" +
    '<div class="baslik"><h1>TEKLİF FORMU</h1><div class="meta">' + meta.map(([l, v]) => "<div><span>" + esc(l) + "</span><b>" + esc(v) + "</b></div>").join("") + "</div></div>" +
    '<div class="ust"><div class="kart"><div class="e">Sayın</div><div class="ad">' + esc(tkMusteri(t)) + "</div>" + (t.yetkili ? '<div class="alt">' + esc(t.yetkili) + "</div>" : "") + "</div>" +
    '<div class="kart p"><div class="e">' + (konu ? "Proje" : "Konu") + '</div><div class="ad">' + esc(konu || isT.split("\n")[0] || "Fiyat teklifi") + "</div>" + (konu && isT ? '<div class="is">' + esc(isT) + "</div>" : !konu && isT.includes("\n") ? '<div class="is">' + esc(isT.split("\n").slice(1).join("\n")) + "</div>" : "") +
    (takvim.length ? '<div class="takvim">' + takvim.map(([l, v]) => "<span>" + l + " <b>" + fd(v) + "</b></span>").join("") + "</div>" : "") + "</div></div>" +
    '<table class="k"><thead><tr><th class="sira">#</th><th>Açıklama</th><th class="c">Miktar</th><th class="n">Birim fiyatı</th><th class="n">Tutar</th></tr></thead><tbody>' +
    h_.kal.map((k, i) => '<tr><td class="sira">' + (i + 1) + '</td><td class="ac">' + esc(k.aciklama || "—") + '</td><td class="c">' + tkMiktar(k.miktar) + " " + esc(k.birim) + '</td><td class="n">' + tl(k.fiyat) + '</td><td class="n"><b>' + tl(k.tutar) + "</b></td></tr>").join("") + "</tbody></table>" +
    '<div class="alt-blok"><div class="yazi">' + (h_.ag ? "Toplam iş gücü: <b>" + tkMiktar(h_.ag) + " adam/gün</b>" : "") + "<i>" + esc(tutarYazi(kdvDahil)) + " (KDV dahil)</i></div>" +
    '<div class="top"><div><span>Ara toplam</span><span>' + tl(h_.ara) + "</span></div><div><span>KDV %" + num(t.kdvOran) + "</span><span>" + tl(h_.kdv) + '</span></div><div class="g"><span>Genel toplam</span><span>' + tl(h_.genel) + "</span></div></div></div>" +
    (sartlar.length ? '<div class="sart"><div class="e">Şartlar ve notlar</div><ol>' + sartlar.map(s => "<li>" + esc(s) + "</li>").join("") + "</ol></div>" : "") +
    '<div class="imza"><div><div class="e">Teklif veren</div><b>' + esc(B.firma || "") + "</b>" + (t.hazirlayan ? "<small>" + esc(t.hazirlayan) + "</small>" : "") + '</div><div><div class="e">Müşteri onayı</div><b>' + esc(tkMusteri(t)) + "</b><small>" + (t.yetkili ? esc(t.yetkili) + " · " : "") + "İmza / kaşe / tarih</small></div></div>" +
    '<div class="ayak"><span>' + esc(B.firma) + (B.iletisim.length ? " · " + esc(B.iletisim.join(" · ")) : "") + "</span><span>Teklif formu " + esc(t.no) + " · " + fd(t.tarih) + "</span></div>" +
    "</div></div><script>window.onload=function(){setTimeout(function(){print()},350)}<\/script></body></html>");
  w.document.close();
}

/* ---------- personel girişi: kendi faturaları ve ödemeleri ---------- */
function portalOzet() {
  const fs = S.data.faturalar, T = { fat: 0, od: 0 };
  fs.forEach(f => { const n = calcF(f).net; T.fat += n; T.od += Math.min(odenenF(f.id), n); });
  const hs = S.data.hareketler.slice().sort((a, b) => (b.tarih || "").localeCompare(a.tarih || ""));
  return { fat: r2(T.fat), od: r2(T.od), kalan: r2(T.fat - T.od), son: hs[0] };
}
function vPortal() {
  const k = S.pk || {}, o = portalOzet(), W = 1;
  let h = '<div class="top"><div><h1>' + esc(k.ad || "Hesabım") + '</h1><div class="meta">' + (k.musteriAd ? "<span>Çalıştığı müşteri: " + esc(k.musteriAd) + "</span>" : "") + "<span>Firma A/G " + tl(k.aylikAlis || 0) + " (KDV hariç) · KDV %" + num(k.kdvOran) + "</span>" + (k.vadeGun ? "<span>Ödeme vadesi " + k.vadeGun + " gün</span>" : "") + '</div></div><div class="actions"><button class="btn primary" data-act="p-yeni">+ Fatura yükle</button></div></div>';
  h += '<div class="kpis">' + kpi("Toplam fatura", tl(o.fat), fs_sayi() + " fatura · KDV dahil, kesintiler düşülmüş") + kpi("Ödenen", tl(o.od), o.fat ? "%" + Math.round(o.od / o.fat * 100) + " ödendi" : "—", o.fat ? halka(o.od / o.fat, "credit", "Faturaların %" + Math.round(o.od / o.fat * 100) + "'i ödendi") : "") + kpi("Ödenecek", tl(o.kalan), o.kalan > 0.004 ? "Henüz ödenmemiş tutar" : "Ödenmemiş fatura yok") + kpi("Son ödeme", o.son ? tl(num(o.son.tutar)) : "—", o.son ? fd(o.son.tarih) + (o.son.yontem ? " · " + o.son.yontem : "") : "Henüz ödeme yok") + "</div>";
  if (S.pForm) h += portalForm();
  else h += '<label class="drop portal-drop" id="p-drop" for="p-dosya"><strong>Faturanızı yükleyin</strong>PDF veya e-Fatura zip/XML dosyasını buraya sürükleyin ya da dokunarak seçin; fatura bilgileri dosyadan okunur.<input type="file" id="p-dosya" accept=".pdf,.zip,.xml,application/pdf" hidden></label>';
  // Faturalar
  const fs = S.data.faturalar.slice().sort((a, b) => (b.tarih || "").localeCompare(a.tarih || ""));
  h += '<div class="panel"><div class="panel-head"><h2>Faturalarım</h2><span class="small muted">En yeni en üstte</span></div>';
  if (!fs.length) h += '<div class="empty small">Henüz fatura yok. Yukarıdan ilk faturanızı yükleyin.</div>';
  else h += '<div class="tw"><table><thead><tr><th>Tarih</th><th>Fatura</th><th>Dönem</th><th class="num">Tutar</th><th class="num">Ödenen</th><th class="num">Kalan</th><th>Ödeme tarihi</th><th>Durum</th><th></th></tr></thead><tbody>' + fs.map(f => {
    const c = calcF(f), od = Math.min(odenenF(f.id), c.net), ops = fatOdemeListe(f.id), son = ops.length ? ops[ops.length - 1].h.tarih : "", silinir = f.kaynak === "personel" && od <= 0.004;
    return '<tr><td>' + fd(f.tarih) + vadeHtml(f) + "</td><td><b>" + esc(f.no || "—") + "</b> " + pdfLink(f) + (f.aciklama ? '<div class="small muted">' + esc(f.aciklama) + "</div>" : "") + "</td><td>" + (f.donem ? ymLabel(f.donem) : "—") + (num(f.miktar) > 0 ? '<div class="small"><span class="miktar">' + miktarYaz({ m: num(f.miktar), b: f.birim || "adet" }) + "</span></div>" : "") + '</td><td class="num">' + tl(c.net) + '<div class="small muted kdvli">KDV hariç ' + tl(c.matrah) + '</div></td><td class="num">' + (od > 0.004 ? tl(od) : "—") + '</td><td class="num">' + (c.net - od > 0.004 ? "<b>" + tl(c.net - od) + "</b>" : "—") + "</td><td>" + (son ? fd(son) + (ops.length > 1 ? '<div class="small muted">' + ops.length + " ödeme</div>" : "") : '<span class="muted">—</span>') + "</td><td>" + durumChipF(f) + '</td><td class="num">' + (silinir ? '<button class="btn ghost sm sil" data-p-sil="' + f.id + '">' + (S.pSilOnay === f.id ? "Silinsin mi?" : "Sil") + "</button>" : "") + "</td></tr>";
  }).join("") + "</tbody></table></div>";
  h += "</div>";
  // Ödemeler
  const hs = S.data.hareketler.slice().sort((a, b) => (b.tarih || "").localeCompare(a.tarih || ""));
  h += '<div class="panel"><div class="panel-head"><h2>Ödemelerim</h2><span class="small muted">Size yapılan ödemeler</span></div>' + (!hs.length ? '<div class="empty small">Henüz ödeme yapılmadı.</div>' :
    '<div class="tw"><table><thead><tr><th>Tarih</th><th class="num">Tutar</th><th>Yöntem</th><th>Ödenen faturalar</th></tr></thead><tbody>' + hs.map(x => "<tr><td>" + fd(x.tarih) + '</td><td class="num"><b>' + tl(num(x.tutar)) + "</b></td><td>" + esc(x.yontem || "—") + "</td><td>" + (dagH(x.id).map(d => { const f = S.data.faturalar.find(y => y.id === d.faturaId); return f ? esc(f.no || fd(f.tarih)) + " (" + tl(num(d.tutar)) + ")" : ""; }).filter(Boolean).join(", ") || '<span class="muted">—</span>') + "</td></tr>").join("") + "</tbody></table></div>") + "</div>";
  h += '<div class="grid2 portal-alt"><div>' + cihazPanel() + '</div><div class="panel"><h2>Şifremi değiştir</h2><form id="pw-form" class="form" style="grid-template-columns:1fr"><label class="f">Mevcut şifre<input type="password" id="pw-old" autocomplete="current-password" required></label><label class="f">Yeni şifre (en az 10 karakter)<input type="password" id="pw-new" autocomplete="new-password" minlength="10" required></label><div><button class="btn" type="submit">Şifreyi değiştir</button></div></form></div></div>';
  return h;
}
function fs_sayi() { return S.data.faturalar.length; }
function portalForm() {
  const F = S.pForm, k = S.pk || {};
  return '<form class="panel portal-form" id="pf-form" novalidate><div class="panel-head"><h2>Fatura bilgileri</h2><button type="button" class="btn ghost sm" data-act="p-iptal">Vazgeç</button></div>' +
    (F.file ? '<div class="pdfbox"><span class="name">' + esc(F.file.name) + '</span><span class="small muted">' + boyutYaz(F.file.size) + (F.not ? " · " + esc(F.not) : "") + '</span><label class="btn sm" for="p-dosya">Değiştir</label><input type="file" id="p-dosya" accept=".pdf,.zip,.xml,application/pdf" hidden></div>' : '<div class="pdfbox"><span class="name">Fatura belgesi seçilmedi</span><label class="btn sm primary" for="p-dosya">Dosya seç</label><input type="file" id="p-dosya" accept=".pdf,.zip,.xml,application/pdf" hidden></div>') +
    '<div class="form" style="margin-top:14px"><label class="f">Fatura no<input id="pf-no" value="' + esc(F.no || "") + '" placeholder="ör. ABC2026000000012"></label><label class="f">Fatura tarihi<input type="date" id="pf-tarih" value="' + esc(F.tarih || "") + '"></label>' +
    '<label class="f">Hizmet dönemi<input type="month" id="pf-donem" value="' + esc(F.donem || "") + '"></label>' +
    '<label class="f">Çalışılan gün<input type="number" id="pf-gun" min="0" max="31" step="0.5" value="' + esc(F.gun || "") + '" placeholder="Matrahı hesaplamak için"><span class="small muted">Firma A/G ' + tl(k.aylikAlis || 0) + " × gün</span></label>" +
    '<label class="f">Matrah (KDV hariç)<input id="pf-matrah" inputmode="decimal" value="' + (F.matrah ? nf.format(F.matrah) : "") + '"></label><label class="f">KDV oranı<select id="pf-kdv">' + kdvOpts(F.kdvOran ?? k.kdvOran ?? vKdv()) + "</select></label>" +
    '<label class="f full">Açıklama<input id="pf-ack" value="' + esc(F.aciklama || "") + '" maxlength="500"></label>' +
    '<div class="calc" id="pf-calc"></div></div><div class="err" id="pf-err" hidden></div><div class="actions" style="margin-top:14px"><button class="btn primary" type="submit"' + (S.pBusy ? " disabled" : "") + ">" + (S.pBusy ? "Gönderiliyor…" : "Faturayı gönder") + "</button></div></form>";
}
function pfHesap() {
  const el = document.getElementById("pf-calc"); if (!el) return;
  const m = num(v("pf-matrah")), k = num(v("pf-kdv")), kdv = r2(m * k / 100);
  el.innerHTML = "<div>Matrah<b>" + tl(m) + "</b></div><div>KDV<b>" + tl(kdv) + '</b></div><div class="net">Toplam<b>' + tl(m + kdv) + "</b></div>";
}
async function portalDosya(file) {
  if (!file) return;
  if (!(isPdfFile(file) || isZipFile(file) || isXmlFile(file))) { toast("PDF, e-Fatura zip veya XML dosyası seçin."); return; }
  if (file.size > S.pdfMaxMb * 1048576) { toast("Dosya " + S.pdfMaxMb + " MB'tan büyük olamaz."); return; }
  const F = S.pForm = Object.assign(S.pForm || {}, { file, not: "okunuyor…" }); render();
  try {
    const pc = (await faturaDosyalari(file))[0];
    if (pc.kind === "ubl") { const u = pc.ubl; if (u.birim === "gün") F.gun = u.miktar; Object.assign(F, { file: pc.file, no: u.no, tarih: u.tarih, donem: u.donem, matrah: r2(u.matrah), miktar: u.miktar || "", birim: u.birim || "", kdvOran: u.kdvOran, aciklama: u.aciklama || F.aciklama, not: "e-Fatura dosyasından okundu, kontrol edin" }); }
    else { const t = await pdfText(file), p = parseFatura(t), mb = miktarBul(t); if (mb) { F.miktar = mb.miktar; F.birim = mb.birim; if (mb.birim === "gün") F.gun = mb.miktar; } Object.assign(F, { no: p.no || F.no, tarih: p.tarih || F.tarih, donem: p.donem || (p.tarih ? p.tarih.slice(0, 7) : F.donem), matrah: r2(p.matrah || F.matrah || 0), kdvOran: p.kdvOran ?? F.kdvOran, aciklama: F.aciklama || kalemler(t), not: t.replace(/\s/g, "").length ? "PDF'ten okundu, kontrol edin" : "PDF'te metin yok; bilgileri elle girin" }); }
  } catch (e) { F.not = "Dosya okunamadı; bilgileri elle girin"; }
  render(); pfHesap();
}
async function portalGonder() {
  const F = S.pForm, err = document.getElementById("pf-err"); err.hidden = true;
  const gun = num(v("pf-gun"));
  const data = { no: v("pf-no").trim(), tarih: v("pf-tarih"), donem: v("pf-donem"), matrah: num(v("pf-matrah")), miktar: gun > 0 ? gun : (F.birim && F.birim !== "gün" ? F.miktar || "" : ""), birim: gun > 0 ? "gün" : (F.birim && F.birim !== "gün" && F.miktar ? F.birim : ""), kdvOran: num(v("pf-kdv")), aciklama: v("pf-ack").trim() };
  const eksik = [!F.file && "fatura belgesi", !data.no && "fatura no", !data.tarih && "tarih", !data.donem && "dönem", !(data.matrah > 0) && "matrah"].filter(Boolean);
  if (eksik.length) { err.textContent = "Eksik: " + eksik.join(", ") + "."; err.hidden = false; return; }
  const fd_ = new FormData(); fd_.append("data", JSON.stringify(data)); fd_.append("pdf", F.file, F.file.name);
  S.pBusy = true; render();
  try { const j = await api("p_fatura_kaydet", { form: fd_ }); S.data.faturalar.push(j.rec); S.pForm = null; S.pBusy = false; render(); window.scrollTo(0, 0); toast("Faturanız gönderildi"); }
  catch (e) { S.pBusy = false; render(); const er = document.getElementById("pf-err"); er.textContent = e.message; er.hidden = false; }
}
async function portalSil(id) {
  if (S.pSilOnay !== id) { S.pSilOnay = id; render(); setTimeout(() => { if (S.pSilOnay === id) { S.pSilOnay = null; render(); } }, 4000); return; }
  S.pSilOnay = null;
  try { await api("p_fatura_sil", { body: { id } }); S.data.faturalar = S.data.faturalar.filter(f => f.id !== id); render(); toast("Fatura silindi"); } catch (e) { toast(e.message); }
}

/* ---------- menü ---------- */
function navItems() {
  if (S.personel) return [["benim", "Hesabım"]];
  const n = [["ozet", "Özet"], ["personel", "Personel"], ["musteri", "Müşteriler"], ["proje", "Projeler"], ["teklif", "Teklifler"], ["fatura", "Faturalar"], ["hareket", "Ödeme / Tahsilat"], ["odenecek", "Personel ödemeleri"]];
  if (S.canWrite) n.push(["arsiv", "PDF arşiv yükle"]);
  n.splice(8, 0, ["rapor", "Raporlar"], ["agrapor", "A/G Raporu"]);
  n.push(["ayar", "Ayarlar"]);
  return n;
}
function renderNav() {
  const counts = { personel: S.data.cariler.filter(c => c.tip === "personel").length, musteri: S.data.cariler.filter(c => c.tip === "musteri").length, proje: S.data.projeler.length, teklif: (S.data.teklifler || []).length, fatura: S.data.faturalar.length, hareket: S.data.hareketler.length };
  const uyari = S.personel ? {} : { ozet: S.loaded ? vadeAktif().length : 0, odenecek: S.loaded ? odenecekler().filter(x => x.d === "tahsil").length : 0 };
  document.getElementById("nav").innerHTML = navItems().map(([k, l]) => (k === "rapor" || k === "ayar" ? '<div class="nav-ayrac" role="presentation"></div>' : "") + '<button data-nav="' + k + '" aria-current="' + (S.view === k) + '">' + ic(k) + '<span class="nl">' + l + "</span>" + (uyari[k] ? '<span class="cnt uyari" title="' + (k === "ozet" ? "Vadesi geçen / yaklaşan fatura" : "Müşterisi ödedi, ödenebilir") + '">' + uyari[k] + "</span>" : counts[k] != null ? '<span class="cnt">' + counts[k] + "</span>" : "") + "</button>").join("") +
    '<button class="nav-logout" data-act="logout">' + ic("cikis") + '<span class="nl">Çıkış yap</span></button>';
  // Telefonda alttaki sekme çubuğu
  const ab = document.getElementById("altbar");
  if (ab && S.personel) { ab.innerHTML = '<button data-nav="benim" aria-current="true">' + ic("odenecek") + '<span>Hesabım</span></button><button data-act="p-yeni">' + ic("arsiv") + '<span>Fatura yükle</span></button><button data-act="tema">' + ic(temaSimdi() === "dark" ? "gunes" : "ay") + '<span>Tema</span></button><button data-act="logout">' + ic("cikis") + "<span>Çıkış</span></button>"; ab.style.gridTemplateColumns = "repeat(4,1fr)"; }
  else if (ab) {
    const ana = [["ozet", "Özet"], ["personel", "Personel"], ["fatura", "Faturalar"], ["hareket", "Ödemeler"]], anada = ana.some(([k]) => k === S.view);
    ab.innerHTML = ana.map(([k, l]) => '<button data-nav="' + k + '" aria-current="' + (S.view === k) + '">' + ic(k) + "<span>" + l + "</span>" + (uyari[k] ? '<span class="ab-n">' + uyari[k] + "</span>" : "") + "</button>").join("") +
      '<button data-act="daha" aria-current="' + !anada + '">' + ic("daha") + "<span>Daha</span>" + (uyari.odenecek ? '<span class="ab-n">' + uyari.odenecek + "</span>" : "") + "</button>";
  }
}
function dahaAc() {
  let r = document.getElementById("ara-root");
  if (!r) { r = document.createElement("div"); r.id = "ara-root"; document.body.appendChild(r); }
  const uy = S.loaded ? odenecekler().filter(x => x.d === "tahsil").length : 0;
  r.innerHTML = '<div class="overlay daha-ov" data-ara-bg="1"><div class="modal ara daha" role="dialog" aria-modal="true" aria-label="Tüm bölümler"><div class="daha-tutamak" aria-hidden="true"></div><div class="daha-grid">' +
    navItems().map(([k, l]) => '<button data-nav="' + k + '" aria-current="' + (S.view === k) + '">' + ic(k) + "<span>" + l + "</span>" + (k === "odenecek" && uy ? '<span class="ab-n">' + uy + "</span>" : "") + "</button>").join("") +
    '<button data-act="tema">' + ic(temaSimdi() === "dark" ? "gunes" : "ay") + "<span>" + (temaSimdi() === "dark" ? "Açık tema" : "Koyu tema") + '</span></button><button data-act="logout" class="daha-cikis">' + ic("cikis") + "<span>Çıkış yap</span></button></div></div></div>";
}

/* Telefonda tablolar kart olarak görünür: her hücreye sütun başlığı etiket olarak eklenir (CSS yalnız dar ekranda kullanır). */
function kartEtiket() {
  document.querySelectorAll("#main table").forEach(tb => {
    if (tb.matches(".agr,.imp,.mini")) return;
    const hs = [...tb.querySelectorAll("thead th")].map(th => th.textContent.trim()); if (!hs.length) return;
    tb.classList.add("kart-tablo");
    tb.querySelectorAll("tbody tr, tfoot tr").forEach(tr => {
      let i = 0;
      [...tr.children].forEach(td => { const cs = td.colSpan || 1; if (cs === 1 && hs[i] && !td.classList.contains("sel") && !td.hasAttribute("data-l")) td.setAttribute("data-l", hs[i]); i += cs; });
    });
  });
}

/* Telefona kurulum (ana ekrana ekle) */
let kurIstem = null;
addEventListener("beforeinstallprompt", e => { e.preventDefault(); kurIstem = e; if (S.loaded) render(); });
addEventListener("appinstalled", () => { kurIstem = null; toast("Uygulama ana ekrana eklendi"); });
function kuruluMu() { return matchMedia("(display-mode: standalone)").matches || navigator.standalone === true; }
function iosMu() { return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1); }
function kurulumYolu() {
  if (kurIstem) return '<button class="btn primary sm" data-act="kur">' + ic("telefon") + "Ana ekrana ekle</button>";
  if (iosMu()) return '<span class="small">Safari\'de alttaki <b>Paylaş</b> düğmesine, ardından <b>Ana Ekrana Ekle</b>\'ye dokunun.</span>';
  return '<span class="small">Tarayıcı menüsünden (⋮) <b>Ana ekrana ekle</b> ya da <b>Uygulamayı yükle</b>\'yi seçin.</span>';
}
function kurulumKart() {
  let gizli = false; try { gizli = localStorage.getItem("cari-kur-gizle") === "1"; } catch (e) {}
  if (gizli || kuruluMu() || !matchMedia("(max-width: 720px), (pointer: coarse)").matches) return "";
  return '<div class="kur-kart"><span class="kur-ik">' + ic("telefon") + '</span><div><b>Uygulamayı telefona kurun</b><div class="small muted">Ana ekrandan tek dokunuşla, tam ekran açılır.</div><div class="kur-yol">' + kurulumYolu() + '</div></div><button class="btn ghost sm yap-sil" data-act="kur-gizle" aria-label="Kapat">✕</button></div>';
}

/* ---------- görünümler ---------- */
function printHead(t) { return '<div class="print-head">' + (logoSrc() ? '<img src="' + esc(logoSrc()) + '" alt="">' : "<b>" + esc(firmaAd()) + "</b>") + "<span>" + esc(t) + " · " + fd(today()) + "</span></div>"; }
function topActions(extra) {
  return '<div class="actions">' + (extra || "") + '<button class="btn" data-act="print">Yazdır</button>' + (S.canWrite ? '<button class="btn" data-act="new-hareket">+ Ödeme / Tahsilat</button><button class="btn primary" data-act="new-fatura">+ Fatura</button>' : "") + "</div>";
}
function kpi(l, v, hint, ek) { return '<div class="kpi' + (ek ? " kpi-g" : "") + '"><span class="lbl">' + esc(l) + '</span><span class="val">' + v + '</span><span class="hint">' + esc(hint) + "</span>" + (ek ? '<span class="kpi-ek">' + ek + "</span>" : "") + "</div>"; }
/* ---------- küçük görseller: halka, eğri, çubuk ---------- */
function halka(oran, renk, baslik) {
  const o = Math.max(0, Math.min(1, oran || 0)), r = 15, c = 2 * Math.PI * r;
  return '<svg class="halka" viewBox="0 0 40 40" role="img" aria-label="' + esc(baslik) + '"><title>' + esc(baslik) + '</title><circle cx="20" cy="20" r="' + r + '" class="hz"/><circle cx="20" cy="20" r="' + r + '" class="hd" style="stroke:var(--' + renk + ')" stroke-dasharray="' + (c * o).toFixed(2) + " " + c.toFixed(2) + '" transform="rotate(-90 20 20)"/><text x="20" y="23.5" text-anchor="middle">' + Math.round(o * 100) + "</text></svg>";
}
function egri(vals, renk, baslik) {
  if (!vals.length || vals.every(x => !x)) return "";
  const W = 96, H = 30, mn = Math.min(0, ...vals), mx = Math.max(...vals, 1), dx = W / Math.max(1, vals.length - 1);
  const pt = vals.map((v, i) => [i * dx, H - 3 - (H - 6) * (v - mn) / (mx - mn || 1)]);
  const line = pt.map(p => p[0].toFixed(1) + "," + p[1].toFixed(1)).join(" "), son = pt[pt.length - 1];
  return '<svg class="egri" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + esc(baslik) + '"><title>' + esc(baslik) + '</title><polygon points="0,' + H + " " + line + " " + W + "," + H + '" style="fill:var(--' + renk + ');opacity:.12"/><polyline points="' + line + '" style="stroke:var(--' + renk + ')"/><circle cx="' + son[0].toFixed(1) + '" cy="' + son[1].toFixed(1) + '" r="2.6" style="fill:var(--' + renk + ')"/></svg>';
}
function odenmeOrani(fs) { let t = 0, o = 0; fs.forEach(f => { const n = calcF(f).net; t += n; o += Math.min(odenenF(f.id), n); }); return t > 0 ? o / t : null; }
/* Vadesine göre satır vurgusu: gecikme arttıkça kırmızı koyulaşır, yaklaşan sarı */
function gecSinif(f) { const v = vadeF(f); if (!v || kalanF(f) <= 0.004) return ""; const g = gunFark(v); return g < 0 ? (g < -45 ? " gec3" : g < -15 ? " gec2" : " gec1") : g <= uyariGun() ? " yak" : ""; }

/* ---------- vade çizelgesi: bugünden 30 gün geri ve ileri ---------- */
function vadeCizelge() {
  const G0 = -30, G1 = 30, ug = uyariGun();
  const vadeli = S.data.faturalar.some(f => vadeF(f));
  const it = S.data.faturalar.map(f => { const v = vadeF(f); if (!v) return null; const k = kalanF(f); if (k <= 0.004) return null; const g = gunFark(v); return g > G1 ? null : { f, v, g, k }; }).filter(Boolean);
  let h = '<div class="panel cizelge"><div class="panel-head"><h2>Vade çizelgesi</h2>';
  if (!vadeli) return h + '</div><div class="empty small">Müşteri kartlarına vade günü girdiğinizde açık faturalar burada, vadelerine göre bir zaman çizgisinde görünür.</div></div>';
  const top = (tur, kosul) => r2(it.filter(x => x.f.tur === tur && kosul(x.g)).reduce((t, x) => t + x.k, 0));
  h += '<div class="cz-ozet"><span><i class="cz-n gec"></i>Gecikmiş tahsilat <b>' + tl(top("kesilen", g => g < 0)) + '</b></span><span><i class="cz-n tah"></i>30 günde tahsil edilecek <b>' + tl(top("kesilen", g => g >= 0)) + '</b></span><span><i class="cz-n ode"></i>30 günde ödenecek <b>' + tl(top("gelen", g => g >= 0)) + "</b>" + (top("gelen", g => g < 0) ? ' <span class="b">(+' + tl(top("gelen", g => g < 0)) + " gecikmiş)</span>" : "") + "</span></div></div>";
  const mx = Math.max(1, ...it.map(x => x.k)), pos = g => (Math.max(G0, g) - G0) / (G1 - G0) * 100;
  const serit = (tur, ad) => {
    const xs = it.filter(x => x.f.tur === tur), gun = {};
    xs.forEach(x => { const k = Math.max(G0, x.g); (gun[k] = gun[k] || []).push(x); });
    let d = "";
    Object.values(gun).forEach(grp => grp.forEach((x, i) => {
      const s = Math.round(12 + 20 * Math.sqrt(x.k / mx)), dy = (i - (grp.length - 1) / 2) * 13;
      const durum = x.g < 0 ? "gec" : x.g <= ug ? "yak" : tur === "kesilen" ? "tah" : "ode";
      const bas = cariAd(x.f.cariId) + " · " + (x.f.no || fd(x.f.tarih)) + " · kalan " + tl(x.k) + " · vade " + fd(x.v) + " (" + vadeEtiket(x.g) + ")";
      d += '<button class="cz-n ' + durum + '" style="left:' + pos(x.g).toFixed(2) + "%;width:" + s + "px;height:" + s + "px;margin-top:" + dy.toFixed(1) + 'px" data-gitfat="' + x.f.id + '" title="' + esc(bas) + '" aria-label="' + esc(bas) + '"></button>';
    }));
    return '<div class="cz-serit"><span class="cz-ad">' + ad + '</span><div class="cz-iz">' + d + (xs.length ? "" : '<span class="cz-bos">Bu aralıkta açık fatura yok</span>') + "</div></div>";
  };
  let olcek = "";
  for (let g = -21; g <= 28; g += 7) olcek += '<span' + (g === 0 ? ' class="cz-bg"' : "") + ' style="left:' + pos(g).toFixed(2) + '%">' + (g === 0 ? "Bugün" : fd(gunEkle(today(), g)).slice(0, 5)) + "</span>";
  h += '<div class="cz"><div class="cz-alan"><div class="cz-arka" aria-hidden="true"><div class="cz-gecmis" style="width:' + pos(0) + '%"></div><div class="cz-bugun" style="left:' + pos(0) + '%"></div></div>' +
    serit("kesilen", "Tahsilat") + serit("gelen", "Ödeme") + '</div><div class="cz-olcek"><span class="cz-sol">daha eski</span>' + olcek + "</div></div>";
  return h + '<div class="small muted cz-not">Nokta büyüklüğü kalan tutarı gösterir; noktaya tıklayınca fatura açılır.</div></div>';
}

/* ---------- özet şeridi için 6 aylık seriler ---------- */
function altiAy(d) { const ms = []; for (let i = 5; i >= 0; i--) ms.push(ymShift(d, -i)); return ms; }
function ozetGorselleri(d) {
  const ms = altiAy(d), fsAy = m => S.data.faturalar.filter(f => f.donem === m);
  const kes = ms.map(m => fsAy(m).filter(f => f.tur === "kesilen").reduce((t, f) => t + calcF(f).matrah, 0));
  const gel = ms.map(m => fsAy(m).filter(f => f.tur === "gelen").reduce((t, f) => t + calcF(f).matrah, 0));
  const son6 = f => ms.includes(f.donem);
  const tO = odenmeOrani(S.data.faturalar.filter(f => f.tur === "kesilen" && son6(f))), pO = odenmeOrani(S.data.faturalar.filter(f => f.tur === "gelen" && son6(f)));
  return {
    tah: tO == null ? "" : halka(tO, "credit", "Son 6 ayda kesilen faturaların %" + Math.round(tO * 100) + "'i tahsil edildi"),
    ode: pO == null ? "" : halka(pO, "accent", "Son 6 ayda gelen faturaların %" + Math.round(pO * 100) + "'i ödendi"),
    kes: egri(kes, "accent", "Son 6 ay kesilen: " + kes.map(tl).join(", ")),
    marj: egri(kes.map((x, i) => x - gel[i]), "credit", "Son 6 ay marj: " + kes.map((x, i) => tl(x - gel[i])).join(", ")),
  };
}

function vOzet() {
  const per = S.data.cariler.filter(c => c.tip === "personel"), mus = S.data.cariler.filter(c => c.tip === "musteri");
  let alacak = 0, borc = 0; S.data.cariler.forEach(c => { const b = bakiye(c.id); if (b > 0) alacak += b; else borc -= b; });
  const d = S.donem, fd_ = S.data.faturalar.filter(f => f.donem === d);
  const satis = fd_.filter(f => f.tur === "kesilen").reduce((s, f) => s + calcF(f).matrah, 0), alis = fd_.filter(f => f.tur === "gelen").reduce((s, f) => s + calcF(f).matrah, 0);
  const satisB = fd_.filter(f => f.tur === "kesilen").reduce((s, f) => s + calcF(f).brut, 0), alisB = fd_.filter(f => f.tur === "gelen").reduce((s, f) => s + calcF(f).brut, 0);
  let h = printHead("Özet · " + ymLabel(d)) + '<div class="top"><div><h1>Özet</h1><div class="sub">' + ymLabel(d) + " dönemi · tutarlar KDV hariç, altında KDV dahil hali · bakiyeler KDV dahil ödenecek/tahsil edilecek tutar</div></div>" + topActions() + "</div>";
  if (!S.data.cariler.length && S.canWrite) h += '<div class="banner"><span><b>Başlarken:</b> önce müşterileri, sonra personeli ekleyin. Geçmiş faturalarınızı PDF arşiv yükle ekranından toplu aktarabilirsiniz.</span><button class="btn" data-nav="musteri">Müşteri ekle</button></div>';
  h += kurulumKart();
  const OG = ozetGorselleri(d);
  h += '<div class="kpis">' + kpi("Müşterilerden alacak", tl(alacak), "Tahsil edilmemiş, KDV dahil", OG.tah) + kpi("Personele borç", tl(borc), "Ödenmemiş, KDV dahil", OG.ode) +
    kpi(ymLabel(d) + " kesilen", tl(satis), "KDV dahil " + tl(satisB) + " · " + fd_.filter(f => f.tur === "kesilen").length + " fatura", OG.kes) + kpi(ymLabel(d) + " marj", tl(satis - alis), "KDV dahil " + tl(satisB - alisB) + " · gelen " + tl(alis) + " (KDV dahil " + tl(alisB) + ")", OG.marj) + "</div>";
  h += vadeCizelge();
  h += yapilacaklar(d);
  h += '<div class="panel"><div class="panel-head"><h2>Dönem tablosu</h2><div class="filters" style="margin:0"><button class="btn ghost" data-donem="-1" aria-label="Önceki ay">‹</button><input type="month" id="donem-sec" value="' + d + '"><button class="btn ghost" data-donem="1" aria-label="Sonraki ay">›</button></div></div>';
  h += acikUyari();
  if (!per.length) h += '<div class="empty"><strong>Henüz personel yok</strong>Personel sayfasından ekleyin; her ay gelen ve kesilen faturalar burada eşleşir.</div>';
  else {
    h += '<div class="tw"><table><thead><tr><th>Personel</th><th>Hizmet verdiği</th><th>Gelen fatura</th><th class="num">Gelen</th><th>Müşteriye fatura</th><th class="num">Kesilen</th><th class="num">Marj</th><th class="num">Personel bakiyesi</th></tr></thead><tbody>';
    let tg = 0, tk = 0, tgB = 0, tkB = 0;
    const atf = new Map(fd_.filter(f => f.tur === "kesilen").map(f => [f, faturaPersonelleri(f)]));
    const kesilenOf = pid => { const k = []; let ks = 0, ksB = 0, eksik = false, acik = false; atf.forEach((lst, f) => { const a = lst.find(x => x.pid === pid); if (!a) return; k.push(f); if (a.matrah == null) eksik = true; else { ks += a.matrah; ksB += a.matrah * (1 + num(f.kdvOran) / 100); } if (a.kaynak === "aciklama") acik = true; }); return { k, ks, ksB: r2(ksB), eksik, acik }; };
    per.filter(p => p.durum !== "pasif" || fd_.some(f => f.cariId === p.id) || kesilenOf(p.id).k.length).forEach(p => {
      const g = fd_.filter(f => f.tur === "gelen" && f.cariId === p.id), K = kesilenOf(p.id), k = K.k;
      const gs = g.reduce((s, f) => s + calcF(f).matrah, 0), ks = K.ks, gsB = g.reduce((s, f) => s + calcF(f).brut, 0), ksB = K.ksB; tg += gs; tk += ks; tgB += gsB; tkB += ksB;
      h += '<tr class="click" data-open="' + p.id + '"><td><b>' + esc(p.ad) + "</b></td><td>" + esc(p.musteriId ? cariAd(p.musteriId) : "—") + "</td>" +
        "<td>" + (g.length ? '<span class="chip ok">Girildi</span>' + (g.map(f => miktarHtml(f)).filter(Boolean).length ? '<div class="small">' + g.map(f => miktarHtml(f)).filter(Boolean).join(" + ") + "</div>" : "") : '<span class="chip no">Bekleniyor</span>') + '</td><td class="num">' + (g.length ? tl(gs) + kdvli(gsB) : "—") + "</td>" +
        "<td>" + (k.length ? '<span class="chip ok" title="' + esc(k.map(f => (f.no || fd(f.tarih)) + " · " + cariAd(f.cariId)).join("\n")) + '">Kesildi</span>' + (K.acik ? '<div class="small muted">açıklamadan eşleşti</div>' : "") : '<span class="chip no">Kesilmedi</span>') + '</td><td class="num">' + (k.length ? (K.eksik ? (ks ? tl(ks) + " + " : "") + '<span class="small muted" title="Fatura birden çok personeli kapsıyor; satır tutarları ayrılamadı">ortak fatura</span>' : tl(ks)) + (ks ? kdvli(ksB) : "") : "—") + "</td>" +
        '<td class="num">' + (g.length || k.length ? tl(ks - gs) + kdvli(ksB - gsB) : "—") + '</td><td class="num">' + balHtml(bakiye(p.id)) + "</td></tr>";
    });
    h += '</tbody><tfoot><tr><td colspan="3">Toplam</td><td class="num">' + tl(tg) + kdvli(tgB) + '</td><td></td><td class="num">' + tl(tk) + kdvli(tkB) + '</td><td class="num">' + tl(tk - tg) + kdvli(tkB - tgB) + "</td><td></td></tr></tfoot></table></div>";
  }
  h += "</div>";
  h += '<div class="grid2"><div class="panel chart"><div class="panel-head"><h2>Son 6 ay</h2><div class="legend"><span><i style="background:var(--accent)"></i>Kesilen</span><span><i style="background:var(--debit)"></i>Gelen</span></div></div>' + chart() + "</div>";
  const son = movements().slice(-8).reverse();
  h += '<div class="panel"><div class="panel-head"><h2>Son hareketler</h2></div>' + (son.length ? '<div class="tw"><table><tbody>' + son.map(r => '<tr class="click" data-edit="' + r.kind + ":" + r.rec.id + '"><td class="small muted" style="white-space:nowrap">' + fd(r.tarih) + "</td><td>" + esc(cariAd(r.rec.cariId)) + '<div class="small muted">' + r.tur + '</div></td><td class="num ' + (r.borc ? "b" : "a") + '">' + tl(r.borc || r.alacak) + "</td></tr>").join("") + "</tbody></table></div>" : '<div class="empty">Fatura veya ödeme girildiğinde burada listelenir.</div>') + "</div></div>";
  if (mus.length) h += '<div class="panel"><div class="panel-head"><h2>Müşteri bakiyeleri</h2></div><div class="tw"><table><thead><tr><th>Müşteri</th><th class="num">Bakiye</th></tr></thead><tbody>' + mus.map(m => '<tr class="click" data-open="' + m.id + '"><td>' + esc(m.ad) + '</td><td class="num">' + balHtml(bakiye(m.id)) + "</td></tr>").join("") + "</tbody></table></div></div>";
  return h;
}
function chart() {
  const ms = []; for (let i = 5; i >= 0; i--) ms.push(ymShift(S.donem, -i));
  const vals = ms.map(m => { const f = S.data.faturalar.filter(x => x.donem === m); return [f.filter(x => x.tur === "kesilen").reduce((s, x) => s + calcF(x).matrah, 0), f.filter(x => x.tur === "gelen").reduce((s, x) => s + calcF(x).matrah, 0)]; });
  const max = Math.max(4, ...vals.flat()), step = Math.pow(10, Math.floor(Math.log10(max))), top = Math.ceil(max / step) * step;
  const W = 520, H = 220, L = 62, B = 28, T = 10, cw = (W - L - 8) / 6, bw = Math.min(22, cw / 3);
  let s = '<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Son altı ayın kesilen ve gelen fatura toplamları">';
  for (let i = 0; i <= 4; i++) { const v = top * i / 4, y = H - B - (H - B - T) * i / 4; s += '<line x1="' + L + '" x2="' + (W - 8) + '" y1="' + y + '" y2="' + y + '" stroke="var(--line)" stroke-width="1"/><text x="' + (L - 6) + '" y="' + (y + 4) + '" text-anchor="end" font-size="10" fill="var(--muted)" font-family="IBM Plex Mono,monospace">' + (v >= 1000 ? Math.round(v / 1000) + "B" : Math.round(v)) + "</text>"; }
  vals.forEach(([k, g], i) => {
    const x = L + cw * i + cw / 2, hk = (H - B - T) * k / top, hg = (H - B - T) * g / top;
    s += '<rect x="' + (x - bw - 1) + '" y="' + (H - B - hk) + '" width="' + bw + '" height="' + hk + '" rx="2" fill="var(--accent)"><title>Kesilen ' + tl(k) + "</title></rect>";
    s += '<rect x="' + (x + 1) + '" y="' + (H - B - hg) + '" width="' + bw + '" height="' + hg + '" rx="2" fill="var(--debit)"><title>Gelen ' + tl(g) + "</title></rect>";
    s += '<text x="' + x + '" y="' + (H - 8) + '" text-anchor="middle" font-size="11" fill="' + (ms[i] === S.donem ? "var(--fg)" : "var(--muted)") + '" font-weight="' + (ms[i] === S.donem ? 600 : 400) + '">' + AYLAR[+ms[i].split("-")[1] - 1].slice(0, 3) + "</text>";
  });
  return s + '</svg><div class="small muted">Tutarlar KDV hariç, B = bin ₺</div>';
}

function odemeCubugu(c) {
  const o = odenmeOrani(S.data.faturalar.filter(f => f.cariId === c.id)); if (o == null) return "";
  const y = Math.round(o * 100), ad = c.tip === "personel" ? "ödendi" : "tahsil edildi";
  return '<div class="mini-bar ' + (y >= 99.5 ? "tam" : y >= 60 ? "iyi" : "az") + '" title="Faturaların %' + y + "'i " + ad + '"><i style="width:' + y + '%"></i></div><div class="mini-bar-y">%' + y + " " + ad + "</div>";
}
function vCariList(tip) {
  const list = S.data.cariler.filter(c => c.tip === tip).sort((a, b) => a.ad.localeCompare(b.ad, "tr"));
  const title = tip === "personel" ? "Personel" : "Müşteriler";
  let h = printHead(title) + '<div class="top"><div><h1>' + title + '</h1><div class="sub">' + (tip === "personel" ? "Firmanıza fatura kesen, müşterilerde çalışan personel" : "Hizmet ve proje faturası kestiğiniz firmalar") + '</div></div><div class="actions"><button class="btn" data-act="print">Yazdır</button>' + (S.canWrite ? '<button class="btn primary" data-act="new-cari" data-tip="' + tip + '">+ ' + (tip === "personel" ? "Personel" : "Müşteri") + " ekle</button>" : "") + "</div></div>";
  if (!list.length) return h + '<div class="panel"><div class="empty"><strong>Henüz ' + (tip === "personel" ? "personel" : "müşteri") + " yok</strong>" + (tip === "personel" ? "Personeli, çalıştığı müşteriyi ve aylık fatura bedellerini girin." : "Önce müşteriyi ekleyin; personel ve projeler müşteriye bağlanır.") + "</div></div>";
  const selOn = tip === "personel" && S.canWrite;
  if (selOn) { const ids = new Set(list.map(c => c.id)); [...S.selPer].forEach(x => { if (!ids.has(x)) S.selPer.delete(x); }); }
  if (selOn && S.selPer.size) {
    const borc = [...S.selPer].reduce((t, x) => t + Math.max(0, -bakiye(x)), 0);
    h += '<div class="banner selbar"><span><b>' + S.selPer.size + ' personel seçildi</b> · ödenmemiş toplam ' + tl(borc) + '</span><span class="actions"><button class="btn" data-act="sel-clear">Seçimi kaldır</button><button class="btn primary" data-act="bulk-pay">Seçilenlere ödeme yap</button></span></div>';
  }
  h += '<div class="panel"><div class="tw"><table><thead><tr>' + (selOn ? '<th class="sel"><input type="checkbox" data-sel="per-all" aria-label="Tümünü seç"' + (list.length && list.every(c => S.selPer.has(c.id)) ? " checked" : "") + "></th>" : "") + "<th>" + (tip === "personel" ? "Ad soyad" : "Firma") + "</th>" + (tip === "personel" ? '<th>Hizmet verdiği müşteri</th><th class="num">Müşteri A/G</th><th class="num">Firma A/G</th><th class="num">Net A/G</th>' : "<th>Personel</th><th>Proje</th>") + '<th>Durum</th><th class="num">Bakiye</th></tr></thead><tbody>';
  let tb = 0;
  list.forEach(c => {
    const b = bakiye(c.id); tb += b;
    h += '<tr class="click' + (selOn && S.selPer.has(c.id) ? " selected" : "") + '" data-open="' + c.id + '">' + (selOn ? '<td class="sel"><input type="checkbox" data-sel="per" value="' + c.id + '" aria-label="' + esc(c.ad) + ' seç"' + (S.selPer.has(c.id) ? " checked" : "") + "></td>" : "") + "<td><b>" + esc(c.ad) + "</b>" + (c.vkn ? '<div class="small muted">VKN/TCKN ' + esc(c.vkn) + "</div>" : "") + (c.telefon || c.eposta ? '<div class="small muted">' + [c.telefon, c.eposta].filter(Boolean).map(esc).join(" · ") + "</div>" : "") + "</td>" +
      (tip === "personel" ? "<td>" + esc(c.musteriId ? cariAd(c.musteriId) : "—") + '</td><td class="num">' + (c.aylikSatis ? tl(c.aylikSatis) + kdvli(num(c.aylikSatis) * ckdv(c)) : "—") + '</td><td class="num">' + (c.aylikAlis ? tl(c.aylikAlis) + kdvli(num(c.aylikAlis) * ckdv(c)) : "—") + '</td><td class="num">' + (c.aylikSatis || c.aylikAlis ? '<b>' + tl(r2(num(c.aylikSatis) - num(c.aylikAlis))) + "</b>" + kdvli((num(c.aylikSatis) - num(c.aylikAlis)) * ckdv(c)) + (num(c.aylikSatis) > 0 ? '<div class="small muted">' + agYuzde(c.aylikSatis, c.aylikAlis) + "</div>" : "") : "—") + "</td>"
        : "<td>" + S.data.cariler.filter(p => p.tip === "personel" && p.musteriId === c.id).length + "</td><td>" + S.data.projeler.filter(p => p.musteriId === c.id).length + "</td>") +
      "<td>" + (c.durum === "pasif" ? '<span class="chip mute">Pasif</span>' : '<span class="chip ok">Aktif</span>') + '</td><td class="num">' + balHtml(b) + odemeCubugu(c) + "</td></tr>";
  });
  if (tip === "personel") {
    const akt = list.filter(c => c.durum !== "pasif"), ts = akt.reduce((t, c) => t + num(c.aylikSatis), 0), ta = akt.reduce((t, c) => t + num(c.aylikAlis), 0), tsB = akt.reduce((t, c) => t + num(c.aylikSatis) * ckdv(c), 0), taB = akt.reduce((t, c) => t + num(c.aylikAlis) * ckdv(c), 0);
    return h + '</tbody><tfoot><tr><td colspan="' + (2 + (selOn ? 1 : 0)) + '">Toplam <span class="small muted">(A/G: aktif personel)</span></td><td class="num">' + tl(ts) + kdvli(tsB) + '</td><td class="num">' + tl(ta) + kdvli(taB) + '</td><td class="num">' + tl(ts - ta) + kdvli(tsB - taB) + (ts > 0 ? '<div class="small muted">' + agYuzde(ts, ta) + "</div>" : "") + '</td><td></td><td class="num">' + balHtml(tb) + "</td></tr></tfoot></table></div></div>";
  }
  return h + '</tbody><tfoot><tr><td colspan="' + (4 + (selOn ? 1 : 0)) + '">Toplam</td><td class="num">' + balHtml(tb) + "</td></tr></tfoot></table></div></div>";
}

/* Ekstre: bakiye eski→yeni hesaplanır, en yeni kayıt en üstte gösterilir. sel=true ise faturalar seçilebilir. */
function ekstreTable(rows, showCari, sel) {
  if (!rows.length) return '<div class="empty">Bu kayda ait fatura veya ödeme yok.</div>';
  sel = sel && S.canWrite;
  let tb = 0, ta = 0;
  const fats = rows.filter(r => r.kind === "fatura");
  let h = '<div class="tw"><table><thead><tr>' + (sel ? '<th class="sel"><input type="checkbox" data-sel="fat-all" aria-label="Tüm faturaları seç"' + (fats.length && fats.every(r => S.selFat.has(r.rec.id)) ? " checked" : "") + "></th>" : "") + '<th>Tarih</th><th>İşlem</th>' + (showCari ? "<th>Cari</th>" : "") + '<th>Belge / açıklama</th><th class="num">Borç</th><th class="num">Alacak</th><th class="num">Bakiye</th></tr></thead><tbody>';
  rows.slice().reverse().forEach(r => {
    tb += r.borc; ta += r.alacak;
    const on = sel && r.kind === "fatura" && S.selFat.has(r.rec.id);
    h += '<tr class="click' + (on ? " selected" : "") + '" data-edit="' + r.kind + ":" + r.rec.id + '">' + (sel ? '<td class="sel">' + (r.kind === "fatura" ? '<input type="checkbox" data-sel="fat" value="' + r.rec.id + '" aria-label="Faturayı seç"' + (on ? " checked" : "") + ">" : "") + "</td>" : "") + '<td style="white-space:nowrap">' + fd(r.tarih) + '</td><td><span class="chip ' + (r.borc ? "out" : "in") + '">' + r.tur + "</span></td>" + (showCari ? "<td>" + esc(cariAd(r.rec.cariId)) + "</td>" : "") +
      "<td>" + esc(r.belge) + (r.kind === "fatura" ? " " + pdfLink(r.rec) : "") + (r.acik ? '<div class="small muted">' + esc(r.acik) + "</div>" : "") + (r.kind === "fatura" && r.rec.donem ? '<div class="small muted">Dönem: ' + ymLabel(r.rec.donem) + "</div>" : "") +
      (r.kind === "fatura" ? '<div class="small" style="margin-top:3px">' + durumChipF(r.rec) + (durumF(r.rec) === "kismi" ? ' <span class="muted">kalan ' + tl(kalanF(r.rec)) + "</span>" : "") + "</div>" : (bosH(r.rec) > 0.004 && dagH(r.rec.id).length ? '<div class="small muted">' + tl(bosH(r.rec)) + " faturaya bağlanmadı</div>" : !dagH(r.rec.id).length ? '<div class="small muted">Faturaya bağlanmadı</div>' : "")) + "</td>" +
      '<td class="num">' + (r.borc ? tl(r.borc) : "") + '</td><td class="num">' + (r.alacak ? tl(r.alacak) : "") + '</td><td class="num">' + balHtml(r.bakiye) + "</td></tr>";
  });
  return h + '</tbody><tfoot><tr><td colspan="' + ((showCari ? 4 : 3) + (sel ? 1 : 0)) + '">Toplam</td><td class="num">' + tl(tb) + '</td><td class="num">' + tl(ta) + '</td><td class="num">' + balHtml(tb - ta) + "</td></tr></tfoot></table></div>";
}

/* Cari fatura listesi: yalnız faturalar; satıra tıklayınca altında o faturanın ödemeleri açılır. */
function fatOdemeListe(fid) {
  return S.data.dagitim.filter(d => d.faturaId === fid).map(d => ({ d, h: S.data.hareketler.find(x => x.id === d.hareketId) })).filter(x => x.h)
    .sort((a, b) => (a.h.tarih || "").localeCompare(b.h.tarih || ""));
}
function cariFaturaTable(id, c) {
  const fs = S.data.faturalar.filter(f => f.cariId === id).sort((a, b) => (b.tarih || "").localeCompare(a.tarih || "") || String(b.id).localeCompare(String(a.id), undefined, { numeric: true }));
  const sel = S.canWrite, g = c.tip === "personel", odeAd = g ? "Ödeme" : "Tahsilat", cols = 8 + (sel ? 1 : 0);
  if (!fs.length) return '<div class="empty">Bu cariye ait fatura yok.</div>';
  let h = '<div class="tw"><table class="fatlist"><thead><tr>' + (sel ? '<th class="sel"><input type="checkbox" data-sel="fat-all" aria-label="Tüm faturaları seç"' + (fs.every(f => S.selFat.has(f.id)) ? " checked" : "") + "></th>" : "") +
    '<th>Tarih</th><th>Fatura</th><th class="num">Miktar</th><th class="num">Tutar</th><th class="num">' + (g ? "Ödenen" : "Tahsil edilen") + '</th><th class="num">Kalan</th><th>' + odeAd + ' tarihi</th><th>Durum</th></tr></thead><tbody>';
  let tT = 0, tO = 0;
  fs.forEach(f => {
    const cf = calcF(f), od = odenenF(f.id), kal = r2(cf.net - od), ops = fatOdemeListe(f.id), ac = !!S.acikFat[f.id], on = sel && S.selFat.has(f.id);
    tT += cf.net; tO += od;
    const tarihler = [...new Set(ops.map(x => x.h.tarih))];
    h += '<tr class="click fat-row' + gecSinif(f) + (on ? " selected" : "") + (ac ? " open" : "") + '" data-fac="' + f.id + '" aria-expanded="' + ac + '">' + (sel ? '<td class="sel"><input type="checkbox" data-sel="fat" value="' + f.id + '" aria-label="Faturayı seç"' + (on ? " checked" : "") + "></td>" : "") +
      '<td style="white-space:nowrap"><span class="caret" aria-hidden="true">▸</span> ' + fd(f.tarih) + vadeHtml(f) + "</td>" +
      "<td><b>" + esc(f.no || "—") + "</b> " + pdfLink(f) + kaynakChip(f) + ekChip(f) + (f.aciklama ? '<div class="small muted">' + esc(f.aciklama) + "</div>" : "") + (f.donem ? '<div class="small muted">Dönem: ' + ymLabel(f.donem) + "</div>" : "") + "</td>" +
      '<td class="num">' + (miktarHtml(f) || '<span class="muted">—</span>') + "</td>" +
      '<td class="num">' + tl(cf.net) + '<div class="small muted kdvli">KDV hariç ' + tl(cf.matrah) + "</div></td>" +
      '<td class="num">' + (od > 0.004 ? tl(od) : "—") + '</td><td class="num">' + (kal > 0.004 ? "<b>" + tl(kal) + "</b>" : "—") + "</td>" +
      '<td style="white-space:nowrap">' + (tarihler.length ? fd(tarihler[tarihler.length - 1]) + (tarihler.length > 1 ? '<div class="small muted">' + ops.length + " " + odeAd.toLocaleLowerCase("tr") + "</div>" : "") : '<span class="muted">—</span>') + "</td>" +
      "<td>" + durumChipF(f) + "</td></tr>";
    if (ac) {
      let d = '<tr class="fat-detay"><td colspan="' + cols + '"><div class="fd-box">';
      d += '<div class="fd-ozet"><span>Matrah <b>' + tl(cf.matrah) + "</b></span><span>KDV %" + num(f.kdvOran) + " <b>" + tl(cf.kdv) + "</b></span>" + (cf.tevkif ? "<span>Tevkifat <b>−" + tl(cf.tevkif) + "</b></span>" : "") + (cf.stopaj ? "<span>Stopaj <b>−" + tl(cf.stopaj) + "</b></span>" : "") + "<span>KDV dahil <b>" + tl(cf.brut) + "</b></span><span>" + (g ? "Ödenecek" : "Tahsil edilecek") + " <b>" + tl(cf.net) + "</b></span></div>";
      d += ops.length ? '<table class="mini"><thead><tr><th>' + odeAd + ' tarihi</th><th>Yöntem</th><th>Açıklama</th><th class="num">Bu faturaya</th><th class="num">' + odeAd + ' toplamı</th>' + (S.canWrite ? "<th></th>" : "") + "</tr></thead><tbody>" +
        ops.map(x => "<tr><td>" + fd(x.h.tarih) + "</td><td>" + esc(x.h.yontem || "") + '</td><td class="small">' + esc(x.h.aciklama || "") + '</td><td class="num"><b>' + tl(x.d.tutar) + '</b></td><td class="num muted">' + tl(num(x.h.tutar)) + "</td>" + (S.canWrite ? '<td class="num" style="white-space:nowrap"><button class="btn ghost sm" data-edit="hareket:' + x.h.id + '">Düzenle</button><button class="btn ghost sm sil" data-sil="hareket:' + x.h.id + '">Sil</button></td>' : "") + "</tr>").join("") +
        '</tbody><tfoot><tr><td colspan="3">Toplam ' + (g ? "ödenen" : "tahsil edilen") + '</td><td class="num">' + tl(od) + '</td><td colspan="' + (S.canWrite ? 2 : 1) + '" class="num">' + (kal > 0.004 ? "Kalan " + tl(kal) : "") + "</td></tr></tfoot></table>"
        : '<div class="small muted">Bu faturaya henüz ' + odeAd.toLocaleLowerCase("tr") + " bağlanmadı.</div>";
      const ek = ekSayisi("fatura", f.id);
      if (S.canWrite || ek.n || ek.b) d += '<div class="fd-ek" data-belge-hedef="fatura:' + f.id + '"><div class="fd-ek-bas"><b>Notlar ve ekler</b>' + belgeEkleBtn("fatura", f.id, true) + "</div>" + notlarHtml("fatura", f.id, true) + belgeListe("fatura", f.id, true) + "</div>";
      if (S.canWrite) d += '<div class="actions">' + (kal > 0.004 ? '<button class="btn primary sm" data-act="pay-fatura" data-id="' + f.id + '">+ ' + odeAd + " ekle</button>" : "") + '<button class="btn sm" data-edit="fatura:' + f.id + '">Faturayı düzenle</button><button class="btn sm danger" data-sil="fatura:' + f.id + '">Faturayı sil</button></div>';
      h += d + "</div></td></tr>";
    }
  });
  h += '</tbody><tfoot><tr><td colspan="' + (2 + (sel ? 1 : 0)) + '">Toplam · ' + fs.length + ' fatura</td><td class="num">' + tl(tT) + '</td><td class="num">' + tl(tO) + '</td><td class="num">' + tl(tT - tO) + '</td><td colspan="2"></td></tr></tfoot></table></div>';
  const bos = S.data.hareketler.filter(x => x.cariId === id && bosH(x) > 0.004);
  if (bos.length) {
    const bt = r2(bos.reduce((t, x) => t + bosH(x), 0));
    h += '<div class="bos-not"><button class="linkbtn" data-act="bos-toggle">' + (S.bosAcik ? "▾" : "▸") + " Faturaya bağlanmamış " + odeAd.toLocaleLowerCase("tr") + ": " + tl(bt) + " (" + bos.length + " işlem)</button>";
    if (S.bosAcik) h += '<table class="mini"><tbody>' + bos.sort((a, b) => (b.tarih || "").localeCompare(a.tarih || "")).map(x => "<tr><td>" + fd(x.tarih) + "</td><td>" + esc(x.yontem || "") + '</td><td class="small">' + esc(x.aciklama || "") + '</td><td class="num">' + tl(bosH(x)) + "</td>" + (S.canWrite ? '<td class="num"><button class="btn ghost sm" data-edit="hareket:' + x.id + '">Düzenle</button></td>' : "") + "</tr>").join("") + "</tbody></table>";
    h += "</div>";
  }
  return h;
}

function vCari(id) {
  const c = cari(id); if (!c) { S.detail = null; return vCariList("personel"); }
  const b = bakiye(id), rows = movements(id);
  let h = printHead("Cari ekstre · " + c.ad) + '<button class="back" data-nav="' + (c.tip === "personel" ? "personel" : "musteri") + '">← ' + (c.tip === "personel" ? "Personel" : "Müşteriler") + "</button>";
  h += '<div class="top"><div><h1>' + esc(c.ad) + '</h1><div class="meta"><span>' + (c.tip === "personel" ? "Personel" : "Müşteri") + "</span>" + (c.vkn ? "<span>VKN/TCKN " + esc(c.vkn) + "</span>" : "") + (c.telefon ? '<span>Tel: <a href="tel:' + esc(c.telefon.replace(/[^0-9+]/g, "")) + '">' + esc(c.telefon) + "</a></span>" : "") + (c.eposta ? '<span>E-posta: <a href="mailto:' + esc(c.eposta) + '">' + esc(c.eposta) + "</a></span>" : "") +
    (c.tip === "personel" && c.musteriId ? "<span>Hizmet verdiği: " + esc(cariAd(c.musteriId)) + "</span>" : "") + (c.baslangic ? "<span>Başlangıç " + fd(c.baslangic) + "</span>" : "") + (c.durum === "pasif" ? '<span class="chip mute">Pasif</span>' : "") + "</div></div>" +
    '<div class="actions"><button class="btn" data-act="print">Yazdır</button><button class="btn" data-act="mutabakat" data-id="' + id + '">Mutabakat mektubu</button>' + (S.canWrite ? '<button class="btn" data-act="edit-cari" data-id="' + id + '">Düzenle</button><button class="btn" data-act="new-hareket" data-cari="' + id + '">+ ' + (c.tip === "personel" ? "Ödeme" : "Tahsilat") + '</button><button class="btn primary" data-act="new-fatura" data-cari="' + id + '">+ ' + (c.tip === "personel" ? "Gelen fatura" : "Kesilen fatura") + "</button>" : "") + "</div></div>";
  const fs = S.data.faturalar.filter(f => f.cariId === id), hs = S.data.hareketler.filter(x => x.cariId === id);
  const fat = fs.reduce((s, f) => s + calcF(f).net, 0), od = hs.reduce((s, x) => s + num(x.tutar), 0), sonOd = hs.map(x => x.tarih).sort().pop();
  h += '<div class="kpis">' + kpi("Bakiye", balHtml(b), b > 0 ? "Karşı taraf borçlu" : b < 0 ? "Firmanız borçlu" : "Kapalı") +
    kpi(c.tip === "personel" ? "Gelen faturalar" : "Kesilen faturalar", tl(fat), fs.length + " fatura · KDV dahil ödenecek · KDV hariç " + tl(fs.reduce((t, f) => t + calcF(f).matrah, 0)), (o => o == null ? "" : halka(o, c.tip === "personel" ? "accent" : "credit", "Faturaların %" + Math.round(o * 100) + "'i " + (c.tip === "personel" ? "ödendi" : "tahsil edildi")))(odenmeOrani(fs))) +
    kpi(c.tip === "personel" ? "Yapılan ödemeler" : "Alınan tahsilatlar", tl(od), hs.length + " işlem") +
    kpi(c.tip === "personel" ? "Son ödeme" : "Son tahsilat", sonOd ? fd(sonOd) : "—", c.tip === "personel" && (c.aylikAlis || c.aylikSatis) ? "Net A/G " + tl(r2(num(c.aylikSatis) - num(c.aylikAlis))) : "") + "</div>";
  if (c.tip === "personel" && (c.aylikAlis || c.aylikSatis)) { const ko = c.kdvOran ?? vKdv(), ms = num(c.aylikSatis), fa = num(c.aylikAlis);
    h += '<div class="panel ag-ozet"><div><span class="lbl">Müşteri A/G</span><b>' + tl(ms) + '</b><span class="small muted">KDV\'li ' + tl(ms * (1 + ko / 100)) + '</span></div><div><span class="lbl">Firma A/G</span><b>' + tl(fa) + '</b><span class="small muted">KDV\'li ' + tl(fa * (1 + ko / 100)) + '</span></div><div><span class="lbl">Net A/G</span><b class="' + (ms - fa < 0 ? "b" : "") + '">' + tl(ms - fa) + (ms > 0 ? ' <span class="small muted">' + agYuzde(ms, fa) + "</span>" : "") + '</b><span class="small muted">KDV\'li ' + tl((ms - fa) * (1 + ko / 100)) + '</span></div><div><span class="lbl">KDV oranı</span><b>%' + ko + "</b></div></div>"; }
  if (c.notlar) h += '<div class="panel small">' + esc(c.notlar) + "</div>";
  if (S.selFatCari !== id) { S.selFat = new Set(); S.selFatCari = id; }
  let selBar = "";
  if (S.canWrite && S.selFat.size) {
    const sec = S.data.faturalar.filter(f => S.selFat.has(f.id));
    selBar = '<div class="banner selbar"><span><b>' + sec.length + ' fatura seçildi</b> · net toplam ' + tl(sec.reduce((t, f) => t + calcF(f).net, 0)) + '</span><span class="actions"><button class="btn" data-act="selfat-clear">Seçimi kaldır</button><button class="btn primary" data-act="selfat-pay">' + (c.tip === "personel" ? "Seçili faturaları öde" : "Seçili faturalar için tahsilat") + "</button></span></div>";
  }
  const bos = S.data.hareketler.filter(x => x.cariId === id && bosH(x) > 0.004);
  if (S.canWrite && bos.length && bos.some(x => acikFaturalar(id, x.tur).length)) {
    const bt = r2(bos.reduce((t, x) => t + bosH(x), 0));
    selBar += '<div class="banner"><span><b>' + tl(bt) + " tutarında " + (c.tip === "personel" ? "ödeme" : "tahsilat") + ' hiçbir faturaya bağlı değil.</b> Eskiden yeniye açık faturalara otomatik eşleştirebilirsiniz.</span><button class="btn" data-act="auto-match" data-id="' + id + '">Faturalarla eşleştir</button></div>';
  }
  h += selBar + '<div class="panel"><div class="panel-head"><h2>Faturalar</h2><span class="small muted">En yeni fatura en üstte · ' + (c.tip === "personel" ? "ödeme" : "tahsilat") + ' detayı için faturaya tıklayın</span>' + (Object.keys(S.acikFat).length ? '<button class="btn ghost sm noprint" data-act="fat-kapat">Tümünü kapat</button>' : '<button class="btn ghost sm noprint" data-act="fat-ac">Tümünü aç</button>') + "</div>" + cariFaturaTable(id, c) + "</div>";
  if (c.tip === "musteri") h += teklifPanel(t => t.musteriId === id, { musteriId: id }, "Teklifler");
  h += ekPanel("cari", id);
  return h;
}

function projeOzet(p) {
  const fs = S.data.faturalar.filter(f => f.projeId === p.id), hs = S.data.hareketler.filter(x => x.projeId === p.id);
  const fat = fs.filter(f => f.tur === "kesilen").reduce((s, f) => s + calcF(f).matrah, 0), gider = fs.filter(f => f.tur === "gelen").reduce((s, f) => s + calcF(f).matrah, 0);
  // Tahsil edilen: projenin faturalarına dağıtılan tahsilatlar (ödeme kaydında proje seçilmemiş olsa da) + projeye bağlı ama faturaya dağıtılmamış tahsilatlar
  const kes = fs.filter(f => f.tur === "kesilen"), net = kes.reduce((s, f) => s + calcF(f).net, 0);
  const tah = r2(kes.reduce((s, f) => s + Math.min(odenenF(f.id), calcF(f).net), 0) + hs.filter(x => x.tur === "tahsilat").reduce((s, x) => s + bosH(x), 0));
  const fatB = fs.filter(f => f.tur === "kesilen").reduce((s, f) => s + calcF(f).brut, 0), giderB = fs.filter(f => f.tur === "gelen").reduce((s, f) => s + calcF(f).brut, 0);
  const tev = kes.reduce((s, f) => s + calcF(f).tevkif + calcF(f).stopaj, 0);
  return { fat, gider, tah, net, fatB, giderB, tev, kalan: r2(net - tah), bedel: num(p.bedel), bedelB: r2(num(p.bedel) * (1 + vKdv() / 100)) };
}
function durumChip(d) { return { devam: '<span class="chip out">Devam ediyor</span>', tamam: '<span class="chip ok">Tamamlandı</span>', teklif: '<span class="chip no">Teklif</span>', iptal: '<span class="chip mute">İptal</span>' }[d] || '<span class="chip out">Devam ediyor</span>'; }
function vProjeList() {
  const list = S.data.projeler.slice().sort((a, b) => (b.baslangic || "").localeCompare(a.baslangic || ""));
  let h = '<div class="top"><div><h1>Projeler</h1><div class="sub">Personel hizmetlerinden ayrı izlenen proje işleri</div></div><div class="actions">' + (S.canWrite ? '<button class="btn primary" data-act="new-proje">+ Proje ekle</button>' : "") + "</div></div>";
  if (!list.length) return h + '<div class="panel"><div class="empty"><strong>Henüz proje yok</strong>Proje ekleyin; projeye bağlı faturalar ve tahsilatlar proje sayfasında toplanır.</div></div>';
  h += '<div class="cards">';
  list.forEach(p => {
    const o = projeOzet(p), pct = o.bedel ? Math.min(100, o.fat / o.bedel * 100) : 0;
    h += '<button class="card" data-proje="' + p.id + '"><div style="display:flex;justify-content:space-between;gap:8px;align-items:start"><h3>' + esc(p.ad) + "</h3>" + durumChip(p.durum) + '</div><div class="small muted">' + esc(cariAd(p.musteriId)) + "</div>" +
      (o.bedel ? '<div><div class="bar"><i style="width:' + pct.toFixed(1) + '%"></i></div><div class="small muted" style="margin-top:4px">Bedelin %' + Math.round(pct) + "'i faturalandı</div></div>" : "") +
      '<dl class="kv"><dt>Proje bedeli</dt><dd>' + (o.bedel ? tl(o.bedel) + kdvli(o.bedelB) : "—") + "</dd><dt>Faturalanan</dt><dd>" + tl(o.fat) + kdvli(o.fatB) + "</dd><dt>Tahsil edilen</dt><dd>" + tl(o.tah) + "</dd><dt>Açık alacak</dt><dd>" + balHtml(o.kalan) + "</dd></dl></button>";
  });
  return h + "</div>";
}
/* Projenin faturaları tek tabloda: KDV hariç, KDV, KDV dahil, tevkifat, ödenecek/tahsil edilecek, ödenen, kalan */
function projeDokum(id) {
  const fs = S.data.faturalar.filter(f => f.projeId === id).sort((a, b) => (a.tarih || "").localeCompare(b.tarih || ""));
  if (!fs.length) return "";
  const grup = (tur, baslik, odeAd) => {
    const xs = fs.filter(f => f.tur === tur); if (!xs.length) return "";
    const T = { m: 0, k: 0, b: 0, t: 0, n: 0, o: 0 };
    let r = '<tr class="dk-baslik"><td colspan="10">' + baslik + "</td></tr>";
    xs.forEach(f => {
      const c = calcF(f), o = Math.min(odenenF(f.id), c.net), tv = r2(c.tevkif + c.stopaj);
      T.m += c.matrah; T.k += c.kdv; T.b += c.brut; T.t += tv; T.n += c.net; T.o += o;
      r += '<tr class="click" data-gitfat="' + f.id + '"><td>' + fd(f.tarih) + "</td><td>" + esc(f.no || "—") + '<div class="small muted">' + esc(cariAd(f.cariId)) + '</div></td><td class="num">' + tl(c.matrah) + '</td><td class="num">' + tl(c.kdv) + '<div class="small muted">%' + num(f.kdvOran) + '</div></td><td class="num">' + tl(c.brut) + '</td><td class="num">' + (tv ? "−" + tl(tv) + '<div class="small muted">' + (c.tevkif ? num(f.tevkifat) + "/10" : "") + (c.stopaj ? (c.tevkif ? " · " : "") + "stopaj" : "") + "</div>" : "—") + '</td><td class="num"><b>' + tl(c.net) + '</b></td><td class="num">' + (o > 0.004 ? tl(o) : "—") + '</td><td class="num">' + (c.net - o > 0.004 ? "<b>" + tl(c.net - o) + "</b>" : "—") + "</td><td>" + durumChipF(f) + "</td></tr>";
    });
    return r + '<tr class="dk-toplam"><td colspan="2">Toplam ' + xs.length + ' fatura</td><td class="num">' + tl(T.m) + '</td><td class="num">' + tl(T.k) + '</td><td class="num">' + tl(T.b) + '</td><td class="num">' + (T.t ? "−" + tl(T.t) : "—") + '</td><td class="num">' + tl(T.n) + '</td><td class="num">' + tl(T.o) + '</td><td class="num">' + tl(T.n - T.o) + "</td><td></td></tr>";
  };
  return '<div class="panel"><div class="panel-head"><h2>Fatura dökümü</h2><span class="small muted">KDV dahil − tevkifat = ödenecek / tahsil edilecek tutar; ödemeler ve kalan bu tutar üzerinden</span></div><div class="tw"><table class="dokum"><thead><tr><th>Tarih</th><th>Fatura</th><th class="num">KDV hariç</th><th class="num">KDV</th><th class="num">KDV dahil</th><th class="num">Tevkifat</th><th class="num">Tahsil / ödenecek</th><th class="num">Ödenen</th><th class="num">Kalan</th><th>Durum</th></tr></thead><tbody>' +
    grup("kesilen", "Müşteriye kesilen faturalar", "Tahsil edilen") + grup("gelen", "Personelden gelen faturalar (gider)", "Ödenen") + "</tbody></table></div></div>";
}
function vProje(id) {
  const p = proje(id); if (!p) { S.detail = null; return vProjeList(); }
  const o = projeOzet(p);
  let h = printHead("Proje · " + p.ad) + '<button class="back" data-nav="proje">← Projeler</button><div class="top"><div><h1>' + esc(p.ad) + '</h1><div class="meta"><span>' + esc(cariAd(p.musteriId)) + "</span>" + (p.baslangic ? "<span>Başlangıç " + fd(p.baslangic) + "</span>" : "") + (p.bitis ? "<span>Teslim " + fd(p.bitis) + "</span>" : "") + durumChip(p.durum) + "</div></div>" +
    '<div class="actions"><button class="btn" data-act="print">Yazdır</button>' + (S.canWrite ? '<button class="btn" data-act="edit-proje" data-id="' + id + '">Düzenle</button><button class="btn" data-act="new-hareket" data-proje="' + id + '">+ Tahsilat</button><button class="btn primary" data-act="new-fatura" data-proje="' + id + '">+ Fatura</button>' : "") + "</div></div>";
  h += '<div class="kpis">' + kpi("Proje bedeli", o.bedel ? tl(o.bedel) : "—", o.bedel ? "KDV hariç · KDV dahil " + tl(o.bedelB) + " (%" + vKdv() + ")" : "KDV hariç") + kpi("Faturalanan", tl(o.fat), "KDV hariç · KDV dahil " + tl(o.fatB) + (o.tev ? " · tevkifat −" + tl(o.tev) : "") + (o.bedel ? (o.bedel - o.fat >= -0.004 ? " · faturalanmayan " + tl(o.bedel - o.fat) : " · bedeli " + tl(o.fat - o.bedel) + " aşıyor") : "")) + kpi("Tahsil edilen", tl(o.tah), (o.tev ? "Tevkifat düşülmüş, KDV dahil" : "KDV dahil") + " · tahsil edilecek " + tl(o.net) + " · açık " + tl(o.kalan)) + kpi("Proje marjı", tl(o.fat - o.gider), "KDV hariç · faturalanan " + tl(o.fat) + " − gider " + tl(o.gider)) + "</div>";
  h += projeDokum(id);
  if (p.aciklama) h += '<div class="panel small">' + esc(p.aciklama) + "</div>";
  // Müşteri tarafı (kesilen fatura / tahsilat) ile gider tarafı (personel faturası / ödeme) ayrı tablolarda; bakiyeler birbirine karışmaz.
  const tum = movements(null, id), ayir = musteri => { let run = 0; return tum.filter(r => r.kind === "fatura" ? (r.rec.tur === "kesilen") === musteri : (r.rec.tur === "tahsilat") === musteri).map(r => { run = r2(run + r.borc - r.alacak); return Object.assign({}, r, { bakiye: run }); }); };
  const mR = ayir(true), gR = ayir(false);
  h += '<div class="panel"><div class="panel-head"><h2>Müşteri: faturalar ve tahsilatlar</h2><span class="small muted">Bakiye: müşteriden tahsil edilecek kalan</span></div>' + (mR.length ? ekstreTable(mR, true) : '<div class="empty small">Bu projeye kesilmiş fatura yok.</div>') + "</div>";
  h += teklifPanel(t => t.projeId === id, { projeId: id, musteriId: p.musteriId }, "Teklifler");
  h += ekPanel("proje", id);
  return h + '<div class="panel"><div class="panel-head"><h2>Giderler: personel faturaları ve ödemeler</h2><span class="small muted">Bakiye: personele ödenecek kalan</span></div>' + (gR.length ? ekstreTable(gR, true) : '<div class="empty small">Bu projeye bağlı gider faturası yok.</div>') + "</div>";
}

function filteredFaturalar() {
  let list = S.data.faturalar.slice();
  if (S.fTur !== "tum") list = list.filter(f => f.tur === S.fTur);
  if (S.fDonem) list = list.filter(f => f.donem === S.fDonem);
  if (S.fDurum !== "tum") list = list.filter(f => S.fDurum === "acik" ? durumF(f) !== "odendi" : durumF(f) === "odendi");
  if (S.fQ) { const q = S.fQ.toLocaleLowerCase("tr"); list = list.filter(f => (cariAd(f.cariId) + " " + (f.no || "") + " " + (f.aciklama || "") + " " + (f.projeId ? (proje(f.projeId) || {}).ad || "" : "")).toLocaleLowerCase("tr").includes(q)); }
  return list.sort((a, b) => (b.tarih || "").localeCompare(a.tarih || ""));
}
function vFatura() {
  const list = filteredFaturalar();
  let h = printHead("Faturalar" + (S.fDonem ? " · " + ymLabel(S.fDonem) : "")) + '<div class="top"><div><h1>Faturalar</h1><div class="sub">Personelden gelen ve müşterilere kesilen faturalar</div></div>' + topActions('<button class="btn" data-act="csv-fatura">Excel indir</button><button class="btn" data-act="paket">Mali müşavir paketi</button>') + "</div>";
  h += '<div class="filters"><div class="seg" role="group" aria-label="Fatura türü">' + [["tum", "Tümü"], ["gelen", "Gelen"], ["kesilen", "Kesilen"]].map(([k, l]) => '<button data-ftur="' + k + '" aria-pressed="' + (S.fTur === k) + '">' + l + "</button>").join("") + "</div>" +
    '<div class="seg" role="group" aria-label="Ödeme durumu">' + [["tum", "Hepsi"], ["acik", "Açık / kısmi"], ["odendi", "Kapanan"]].map(([k, l]) => '<button data-fdurum="' + k + '" aria-pressed="' + (S.fDurum === k) + '">' + l + "</button>").join("") + "</div>" +
    '<input type="month" id="f-donem" value="' + S.fDonem + '" aria-label="Dönem">' + (S.fDonem ? '<button class="btn ghost" data-act="clr-donem">Tüm dönemler</button>' : "") +
    '<input type="search" id="f-q" placeholder="Cari, fatura no, proje ara" value="' + esc(S.fQ) + '" style="flex:1;min-width:160px"></div>';
  if (!list.length) return h + '<div class="panel"><div class="empty"><strong>Fatura bulunamadı</strong>' + (S.data.faturalar.length ? "Filtreleri değiştirin." : "Her ay personelden gelen faturaları ve müşteriye kestiğiniz faturaları buradan girin.") + "</div></div>";
  let tm = 0, tk = 0, tn = 0, tkal = 0;
  h += '<div class="panel"><div class="tw"><table><thead><tr><th>Tarih</th><th>Tür</th><th>Cari</th><th>Fatura no</th><th>Dönem</th><th class="num">Matrah</th><th class="num">KDV</th><th class="num">Ödenecek / tahsil</th><th>Durum</th><th class="num">Kalan</th></tr></thead><tbody>';
  list.forEach(f => {
    const c = calcF(f); tm += c.matrah; tk += c.kdv; tn += c.net;
    const fp = f.projeId || f.personelId ? [] : faturaPersonelleri(f);
    const link = f.projeId ? "Proje: " + esc((proje(f.projeId) || {}).ad || "—") : f.personelId ? "Personel: " + esc(cariAd(f.personelId)) : fp.length ? "Personel: " + esc(fp.map(x => cariAd(x.pid)).join(", ")) + " (açıklamadan)" : "";
    h += '<tr class="click' + gecSinif(f) + '" data-edit="fatura:' + f.id + '"><td style="white-space:nowrap">' + fd(f.tarih) + vadeHtml(f) + '</td><td><span class="chip ' + (f.tur === "kesilen" ? "out" : "in") + '">' + (f.tur === "kesilen" ? "Kesilen" : "Gelen") + "</span></td><td class=\"cari-td\">" + esc(cariAd(f.cariId)) + (link ? '<div class="small muted">' + link + "</div>" : "") + "</td><td>" + esc(f.no || "") + " " + pdfLink(f) + kaynakChip(f) + ekChip(f) + '</td><td style="white-space:nowrap">' + ymLabel(f.donem) + '</td><td class="num">' + tl(c.matrah) + (miktarHtml(f) ? '<div class="small">' + miktarHtml(f) + "</div>" : "") + '</td><td class="num">' + tl(c.kdv) + (c.tevkif ? '<div class="small muted">Tevk. −' + tl(c.tevkif) + "</div>" : "") + '</td><td class="num">' + tl(c.net) + "</td><td>" + durumChipF(f) + '</td><td class="num">' + (kalanF(f) > 0.004 ? tl(kalanF(f)) : "—") + "</td></tr>"; tkal += Math.max(0, kalanF(f));
  });
  return h + '</tbody><tfoot><tr><td colspan="5">' + list.length + ' fatura</td><td class="num">' + tl(tm) + '</td><td class="num">' + tl(tk) + '</td><td class="num">' + tl(tn) + '</td><td></td><td class="num">' + tl(tkal) + "</td></tr></tfoot></table></div></div>";
}

function vHareket() {
  let list = S.data.hareketler.slice();
  if (S.hTur !== "tum") list = list.filter(x => x.tur === S.hTur);
  if (S.hQ) { const q = S.hQ.toLocaleLowerCase("tr"); list = list.filter(x => (cariAd(x.cariId) + " " + (x.aciklama || "") + " " + (x.yontem || "")).toLocaleLowerCase("tr").includes(q)); }
  list.sort((a, b) => (b.tarih || "").localeCompare(a.tarih || ""));
  let h = printHead("Ödeme / Tahsilat") + '<div class="top"><div><h1>Ödeme / Tahsilat</h1><div class="sub">Müşterilerden gelen ödemeler ve personele yapılan ödemeler</div></div>' + topActions('<button class="btn" data-act="csv-hareket">Excel indir</button>') + "</div>";
  h += '<div class="filters"><div class="seg" role="group" aria-label="İşlem türü">' + [["tum", "Tümü"], ["tahsilat", "Tahsilat"], ["odeme", "Ödeme"]].map(([k, l]) => '<button data-htur="' + k + '" aria-pressed="' + (S.hTur === k) + '">' + l + "</button>").join("") + '</div><input type="search" id="h-q" placeholder="Cari veya açıklama ara" value="' + esc(S.hQ) + '" style="flex:1;min-width:160px"></div>';
  if (!list.length) return h + '<div class="panel"><div class="empty"><strong>Kayıt bulunamadı</strong>' + (S.data.hareketler.length ? "Filtreleri değiştirin." : "Müşteriden ödeme geldiğinde veya personele ödeme yaptığınızda tarihiyle buraya girin.") + "</div></div>";
  let tt = 0, to = 0;
  h += '<div class="panel"><div class="tw"><table><thead><tr><th>Tarih</th><th>Tür</th><th>Cari</th><th>Yöntem</th><th>Açıklama</th><th class="num">Tahsilat</th><th class="num">Ödeme</th></tr></thead><tbody>';
  list.forEach(x => {
    const t = num(x.tutar); if (x.tur === "tahsilat") tt += t; else to += t;
    h += '<tr class="click" data-edit="hareket:' + x.id + '"><td style="white-space:nowrap">' + fd(x.tarih) + '</td><td><span class="chip ' + (x.tur === "tahsilat" ? "in" : "out") + '">' + (x.tur === "tahsilat" ? "Tahsilat" : "Ödeme") + "</span></td><td>" + esc(cariAd(x.cariId)) + "</td><td>" + esc(x.yontem || "") + "</td><td>" + esc(x.aciklama || "") + (x.projeId ? '<div class="small muted">Proje: ' + esc((proje(x.projeId) || {}).ad || "—") + "</div>" : "") + '</td><td class="num a">' + (x.tur === "tahsilat" ? tl(t) : "") + '</td><td class="num b">' + (x.tur === "odeme" ? tl(t) : "") + "</td></tr>";
  });
  return h + '</tbody><tfoot><tr><td colspan="5">' + list.length + ' işlem</td><td class="num">' + tl(tt) + '</td><td class="num">' + tl(to) + "</td></tr></tfoot></table></div></div>";
}

/* ---------- PDF arşiv yükleme ---------- */
function vArsiv() {
  let h = '<div class="top"><div><h1>PDF arşiv yükle</h1><div class="sub">Geçmiş faturaları toplu yükleyin. Fatura no, tarih, VKN ve tutarlar PDF\'in içinden okunur; kaydetmeden önce kontrol edin.</div></div></div>';
  h += '<label class="drop" id="drop" for="imp-files"><strong>Fatura PDF\'lerini veya e-Fatura zip/XML dosyalarını buraya bırakın</strong>ya da tıklayıp seçin · birden çok dosya seçebilirsiniz · dosya başına en fazla ' + S.pdfMaxMb + ' MB<br><span class="small">GİB e-Arşiv / e-Fatura portalından indirdiğiniz zip dosyaları doğrudan okunur; tutarlar ve tarihler XML\'den kesin olarak alınır.</span><input type="file" id="imp-files" accept="application/pdf,.pdf,.zip,application/zip,.xml,text/xml,application/xml" multiple hidden></label>';
  if (!S.firmaVkn) h += '<p class="small muted">İpucu: Ayarlar ekranında firmanızın VKN\'sini girerseniz, faturanın gelen mi kesilen mi olduğu daha doğru tahmin edilir.</p>';
  if (!S.imp.length) return h;
  const bekleyen = S.imp.filter(r => r.st !== "ok").length;
  h += '<div class="panel" style="margin-top:16px"><div class="panel-head"><h2>' + S.imp.length + " dosya</h2><div class=\"actions\">" + (S.imp.some(r => r.st === "ok") ? '<button class="btn" data-act="imp-clear-ok">Kaydedilenleri listeden çıkar</button>' : "") + '<button class="btn" data-act="imp-clear">Listeyi temizle</button><button class="btn primary" data-act="imp-save"' + (bekleyen && !S.impBusy ? "" : " disabled") + ">" + (S.impBusy ? "Kaydediliyor…" : bekleyen + " faturayı kaydet") + "</button></div></div>";
  h += '<div class="tw"><table class="imp"><thead><tr><th>Dosya</th><th>Tür</th><th>Cari</th><th>Fatura no</th><th>Tarih</th><th>Dönem</th><th class="num">Matrah</th><th>KDV</th><th>Tevk.</th><th>Durum</th><th></th></tr></thead><tbody>';
  S.imp.forEach((r, i) => {
    const dis = r.st === "ok" || r.st === "busy" ? " disabled" : "";
    const tip = r.tur === "gelen" ? "personel" : "musteri";
    h += '<tr data-row="' + i + '"><td class="fname"><a href="#" data-imp-view="' + i + '">' + esc(r.file.name) + '</a><div class="hint-row">' + kb(r.file.size) + (r.text != null ? ' · <a href="#" data-imp-text="' + i + '">okunan metin</a>' : "") + "</div></td>" +
      '<td><select data-f="tur"' + dis + ">" + opt("gelen", "Gelen", r.tur) + opt("kesilen", "Kesilen", r.tur) + "</select></td>" +
      '<td><select class="w-c" data-f="cariId"' + dis + ">" + cariOpts(tip, r.cariId, "— Cari seçin —") + "</select>" + (r.vknHint && !r.cariId ? '<div class="hint-row">PDF\'teki VKN: ' + esc(r.vknHint) + ' · <a href="#" data-act="imp-new-cari" data-row="' + i + '">cari olarak ekle</a></div>' : "") + "</td>" +
      '<td><input class="w-no" data-f="no" value="' + esc(r.no) + '"' + dis + "></td>" +
      '<td><input class="w-d" type="date" data-f="tarih" value="' + esc(r.tarih) + '"' + dis + "></td>" +
      '<td><input class="w-d" type="month" data-f="donem" value="' + esc(r.donem) + '"' + dis + "></td>" +
      '<td><input class="w-m num" inputmode="decimal" data-f="matrah" value="' + (r.matrah ? nf.format(r.matrah) : "") + '"' + dis + ">" + (r.odenecek ? '<div class="hint-row">Ödenecek: ' + tl(r.odenecek) + "</div>" : "") + "</td>" +
      '<td><select class="w-s" data-f="kdvOran"' + dis + ">" + kdvOpts(r.kdvOran) + "</select></td>" +
      '<td><select class="w-s" data-f="tevkifat"' + dis + ">" + [0, 2, 3, 4, 5, 7, 9, 10].map(v => opt(v, v ? v + "/10" : "Yok", r.tevkifat)).join("") + "</select></td>" +
      '<td class="small">' + ({ ok: '<span class="st-ok">Kaydedildi</span>', busy: '<span class="st-wait">Kaydediliyor…</span>', read: '<span class="st-wait">Okunuyor…</span>', err: '<span class="st-err">' + esc(r.err) + "</span>" }[r.st] || '<span class="st-wait">' + esc(r.note || "Kontrol edin") + "</span>") + "</td>" +
      "<td>" + (r.st !== "ok" && r.st !== "busy" ? '<button class="btn ghost" data-act="imp-del" data-row="' + i + '" aria-label="Listeden çıkar">✕</button>' : "") + "</td></tr>";
  });
  return h + "</tbody></table></div></div>";
}

let pdfjsP = null;
function loadPdfJs() {
  if (pdfjsP) return pdfjsP;
  pdfjsP = new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = "assets/vendor/pdf.min.js";
    s.onload = () => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = "assets/vendor/pdf.worker.min.js"; res(window.pdfjsLib); };
    s.onerror = () => { pdfjsP = null; rej(new Error("PDF okuyucu yüklenemedi")); };
    document.head.appendChild(s);
  });
  return pdfjsP;
}
let jszipP = null;
function loadJSZip() {
  if (jszipP) return jszipP;
  jszipP = new Promise((res, rej) => { const s = document.createElement("script"); s.src = "assets/vendor/jszip.min.js"; s.onload = () => res(window.JSZip); s.onerror = () => { jszipP = null; rej(new Error("Zip okuyucu yüklenemedi")); }; document.head.appendChild(s); });
  return jszipP;
}
const UBL_NS = "urn:oasis:names:specification:ubl:schema:xsd:Invoice-2";
function isPdfFile(f) { return /\.pdf$/i.test(f.name) || f.type === "application/pdf"; }
function isZipFile(f) { return /\.zip$/i.test(f.name) || /zip/.test(f.type); }
function isXmlFile(f) { return /\.xml$/i.test(f.name) || /xml/.test(f.type); }
const BIRIM = { DAY: "gün", MON: "ay", HUR: "saat", ANN: "yıl", WEE: "hafta", C62: "adet", NIU: "adet", MIN: "dakika" };
/** GİB e-Fatura / e-Arşiv UBL XML'inden fatura alanlarını okur. */
function parseUBL(xmlText) {
  const doc = new DOMParser().parseFromString(xmlText, "application/xml");
  if (doc.getElementsByTagName("parsererror").length || !doc.documentElement || doc.documentElement.localName !== "Invoice") throw new Error("Geçerli bir e-Fatura XML'i değil");
  const kids = (el, name) => el ? Array.from(el.children).filter(c => c.localName === name) : [];
  const kid = (el, name) => kids(el, name)[0] || null;
  const path = (el, ...names) => { for (const n of names) { el = kid(el, n); if (!el) return null; } return el; };
  const txt = el => el ? (el.textContent || "").trim() : "";
  const R = doc.documentElement;
  const party = side => {
    const p = path(R, side, "Party"); if (!p) return { id: "", ad: "" };
    const ids = kids(p, "PartyIdentification").map(pi => kid(pi, "ID")).filter(Boolean);
    const idEl = ids.find(i => /^(VKN|TCKN)$/i.test(i.getAttribute("schemeID") || "")) || null;
    const per = kid(p, "Person");
    const ad = txt(path(p, "PartyName", "Name")) || (per ? [txt(kid(per, "FirstName")), txt(kid(per, "MiddleName")), txt(kid(per, "FamilyName"))].filter(Boolean).join(" ") : "");
    return { id: txt(idEl).replace(/\D/g, ""), ad };
  };
  const sat = party("AccountingSupplierParty"), al = party("AccountingCustomerParty");
  const r = { no: txt(kid(R, "ID")), uuid: txt(kid(R, "UUID")), tarih: txt(kid(R, "IssueDate")).slice(0, 10), saticiVkn: sat.id, aliciVkn: al.id, saticiAd: sat.ad, aliciAd: al.ad };
  r.donem = r.tarih.slice(0, 7);
  r.vkns = [sat.id, al.id].filter(Boolean);
  const lm = kid(R, "LegalMonetaryTotal");
  r.matrah = num(txt(kid(lm, "TaxExclusiveAmount")) || txt(kid(lm, "LineExtensionAmount")));
  r.odenecek = num(txt(kid(lm, "PayableAmount")));
  kids(R, "TaxTotal").forEach(tt => kids(tt, "TaxSubtotal").forEach(st => {
    const kod = txt(path(st, "TaxCategory", "TaxScheme", "TaxTypeCode")), yuzde = num(txt(kid(st, "Percent")));
    if (kod === "0015" && r.kdvOran == null) r.kdvOran = yuzde;
    if (kod === "0003" && yuzde) r.stopajOran = yuzde;
  }));
  if (r.kdvOran == null) r.kdvOran = vKdv();
  kids(R, "WithholdingTaxTotal").forEach(tt => kids(tt, "TaxSubtotal").forEach(st => { const y = num(txt(kid(st, "Percent"))); if (y) r.tevkifat = Math.round(y / 10); }));
  const mTop = {};
  kids(R, "InvoiceLine").forEach(l => { const q = kid(l, "InvoicedQuantity"), b = BIRIM[(q && q.getAttribute("unitCode")) || ""]; if (b && BIRIMLER.includes(b)) mTop[b] = (mTop[b] || 0) + num(txt(q)); });
  const mk = Object.keys(mTop); if (mk.length === 1 && mTop[mk[0]] > 0) { r.miktar = r2(mTop[mk[0]]); r.birim = mk[0]; }
  const satirlar = kids(R, "InvoiceLine").map(l => {
    const q = kid(l, "InvoicedQuantity"), it = kid(l, "Item");
    const ad = [txt(kid(it, "Name")), txt(kid(it, "Description"))].filter(Boolean).join(" ").replace(/\s+/g, " ");
    const mik = num(txt(q)), birim = BIRIM[(q && q.getAttribute("unitCode")) || ""] || "", fiyat = num(txt(path(l, "Price", "PriceAmount"))), tutar = num(txt(kid(l, "LineExtensionAmount")));
    return ad + " · " + (mik ? nf.format(mik).replace(/,00$/, "") + (birim ? " " + birim : "") + " × " + nf.format(fiyat) + " = " : "") + nf.format(tutar) + " TL";
  });
  const notlar = kids(R, "Note").map(txt).filter(n => n && !/^Yaln[ıi]z/i.test(n) && !/^TR\d{2}[\d ]{10,}$/.test(n));
  r.aciklama = satirlar.concat(notlar.length ? ["Not: " + notlar.join(" · ")] : []).join(" | ").slice(0, 500);
  r.ozet = ["Fatura no: " + r.no, "ETTN: " + r.uuid, "Tarih: " + r.tarih, "Satıcı: " + sat.ad + " (" + sat.id + ")", "Alıcı: " + al.ad + " (" + al.id + ")", "Matrah: " + nf.format(r.matrah), "KDV: %" + r.kdvOran + (r.tevkifat ? " · tevkifat " + r.tevkifat + "/10" : "") + (r.stopajOran ? " · stopaj %" + r.stopajOran : ""), "Ödenecek: " + nf.format(r.odenecek), "", "Kalemler / notlar:", ...r.aciklama.split(" | ")].join("\n");
  return r;
}
/**
 * Bir dosyadan okunacak faturaları çıkarır: PDF → 1 kayıt (metin okunur), XML → 1 kayıt,
 * ZIP → içindeki her e-Fatura XML'i için 1 kayıt. Zip'te tek fatura varsa orijinal zip saklanır;
 * birden çok fatura varsa her biri için XML + aynı adlı HTML'den yeni bir zip hazırlanır.
 */
async function faturaDosyalari(file) {
  if (isPdfFile(file)) return [{ kind: "pdf", file }];
  if (isXmlFile(file)) { const t = await file.text(); if (!t.includes(UBL_NS)) throw new Error("e-Fatura XML'i değil"); return [{ kind: "ubl", file, ubl: parseUBL(t) }]; }
  if (isZipFile(file)) {
    const JSZip = await loadJSZip(); const z = await JSZip.loadAsync(file);
    const xmls = Object.values(z.files).filter(e => !e.dir && /\.xml$/i.test(e.name));
    const out = [];
    for (const e of xmls) {
      const t = await e.async("string"); if (!t.includes(UBL_NS)) continue;
      out.push({ entry: e, ubl: parseUBL(t), xml: t });
    }
    if (!out.length) throw new Error("Zip içinde e-Fatura XML'i yok");
    if (out.length === 1) return [{ kind: "ubl", file, ubl: out[0].ubl }];
    const res = [];
    for (const o of out) {
      const base = o.entry.name.replace(/\.xml$/i, ""), nz = new JSZip();
      nz.file(o.entry.name.split("/").pop(), o.xml);
      const html = z.file(base + ".html") || z.file(base + ".htm");
      if (html) nz.file(html.name.split("/").pop(), await html.async("string"));
      const blob = await nz.generateAsync({ type: "blob", compression: "DEFLATE" });
      res.push({ kind: "ubl", file: new File([blob], (o.ubl.no || base.split("/").pop()) + ".zip", { type: "application/zip" }), ubl: o.ubl });
    }
    return res;
  }
  throw new Error("Desteklenmeyen dosya");
}
async function pdfText(file) {
  const lib = await loadPdfJs();
  const doc = await lib.getDocument({ data: await file.arrayBuffer() }).promise;
  let out = "";
  for (let p = 1; p <= Math.min(doc.numPages, 3); p++) {
    const tc = await (await doc.getPage(p)).getTextContent();
    // Parçaları satır satır birleştir; aynı satırda birbirine değen parçaları boşluksuz yapıştır (ör. "30-09-" + "2026").
    let lastY = null, lastEnd = null, lastH = 10;
    tc.items.forEach(it => {
      if (!it.str) { if (it.hasEOL) { out += "\n"; lastY = null; } return; }
      const t = it.transform || [1, 0, 0, 1, 0, 0], x = t[4], y = t[5], h = Math.abs(t[3]) || it.height || lastH;
      let sep = "";
      if (lastY === null) sep = "";
      else if (Math.abs(y - lastY) > Math.max(2, h * 0.5)) sep = "\n";
      else if (lastEnd !== null && x - lastEnd > h * 0.25) sep = " ";
      out += sep + it.str;
      lastY = y; lastEnd = x + (it.width || 0); lastH = h;
      if (it.hasEOL) { out += "\n"; lastY = null; }
    });
    out += "\n";
  }
  return normText(out);
}
/** Yumuşak tire (U+00AD) ve farklı tire/boşluk karakterlerini sadeleştirir; e-Fatura PDF'lerinde tarihler "31\u00ad12\u00ad2025" biçiminde gelebilir. */
function normText(t) {
  return String(t).replace(/[\u00ad\u2010\u2011\u2012\u2013\u2014\u2212]/g, "-").replace(/[ \t\u00a0\u2007\u202f]+/g, " ");
}
function trNum(s) { return s ? num(s) : 0; }
const AY_RE = "(Ocak|Şubat|Subat|Mart|Nisan|Mayıs|Mayis|Haziran|Temmuz|Ağustos|Agustos|Eylül|Eylul|Ekim|Kasım|Kasim|Aralık|Aralik)";
function ayNo(ad) { const k = ad.toLocaleLowerCase("tr").replace("ş", "s").replace("ı", "i").replace("ğ", "g").replace("ü", "u"); return ["ocak", "subat", "mart", "nisan", "mayis", "haziran", "temmuz", "agustos", "eylul", "ekim", "kasim", "aralik"].indexOf(k) + 1; }
function isoDate(y, m, d) {
  y = +y; m = +m; d = +d; if (y < 100) y += 2000;
  if (!(y >= 2000 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return "";
  const dt = new Date(y, m - 1, d); if (dt.getMonth() !== m - 1) return "";
  return y + "-" + String(m).padStart(2, "0") + "-" + String(d).padStart(2, "0");
}
/** Metindeki ilk geçerli tarihi bulur: gg.aa.yyyy, gg-aa-yyyy, gg/aa/yyyy, yyyy-aa-gg, "30 Eylül 2026"; rakamların arasındaki boşluklara toleranslı. */
function findDate(T, compact) {
  const sep = "\\s*[-./]\\s*";
  let m = T.match(new RegExp("(?<!\\d)(\\d{1,2})" + sep + "(\\d{1,2})" + sep + "(20\\d{2})(?!\\d)"));
  if (m) { const d = isoDate(m[3], m[2], m[1]); if (d) return d; }
  m = T.match(new RegExp("(?<!\\d)(20\\d{2})" + sep + "(\\d{1,2})" + sep + "(\\d{1,2})(?!\\d)"));
  if (m) { const d = isoDate(m[1], m[2], m[3]); if (d) return d; }
  m = T.match(new RegExp("(?<!\\d)(\\d{1,2})\\s+" + AY_RE + "\\s+(20\\d{2})", "i"));
  if (m) { const d = isoDate(m[3], ayNo(m[2]), m[1]); if (d) return d; }
  // Ayraçsız gün-ay-yıl ("31122025"): bazı e-Fatura PDF'lerinde tire görünmez karakter olduğu için kaybolur; yalnızca etiketin hemen ardında aranır
  if (compact) { m = T.match(/^\s*:?\s*(\d{2})(\d{2})(20\d{2})(?!\d)/); if (m) { const d = isoDate(m[3], m[2], m[1]); if (d) return d; } }
  return "";
}
/* GİB e-Fatura / e-Arşiv şablonlarındaki alan adlarına göre tahmin; her alan kullanıcıya gösterilip onaylatılır. */
function parseFatura(text) {
  const r = {}; const T = normText(text);
  // Rakam arasındaki tek boşlukları kaldırılmış kopya ("3 0 . 0 9 . 2 0 2 6" gibi harf harf çıkan PDF'ler için)
  const C = T.replace(/(\d)[ ]+(?=[\d.,\-\/])/g, "$1").replace(/([.,\-\/])[ ]+(?=\d)/g, "$1");
  const fno = T.match(/\b([A-Z0-9]{3}20\d{2}\d{9})\b/) || C.match(/\b([A-Z0-9]{3}20\d{2}\d{9})\b/) || T.match(/Fatura\s*No\s*:?\s*([A-Z0-9][A-Z0-9-]{3,30})/i);
  if (fno) r.no = fno[1];
  // Tarih: önce "Fatura Tarihi / Düzenleme Tarihi / Belge Tarihi" etiketinin hemen ardından, sonra etiketten sonraki 200 karakterde, sonra metnin tamamında
  const lab = /(Fatura|D[üu]zenle(?:me|nme)|Belge)\s*Tarihi/i;
  for (const src of [T, C]) {
    if (r.tarih) break;
    const lm = src.match(lab);
    if (lm) { const after = src.slice(lm.index + lm[0].length, lm.index + lm[0].length + 200); r.tarih = findDate(after, true) || findDate(after); }
  }
  if (!r.tarih) r.tarih = findDate(T) || findDate(C);
  // Dönem: "Dönem: 09/2026", "Eylül 2026" gibi ifadeler; yoksa fatura tarihinin ayı
  let dm = C.match(/D[öo]nem[i]?\s*:?\s*(\d{1,2})\s*[./-]\s*(20\d{2})/i);
  if (dm && +dm[1] >= 1 && +dm[1] <= 12) r.donem = dm[2] + "-" + String(+dm[1]).padStart(2, "0");
  if (!r.donem) { dm = T.match(new RegExp("(?<!\\d\\s)" + AY_RE + "\\s*(20\\d{2})", "i")); if (dm) r.donem = dm[2] + "-" + String(ayNo(dm[1])).padStart(2, "0"); }
  const vkns = []; const reV = /(?:VKN|TCKN|V\.K\.N|T\.C\.K\.N|Vergi\s*(?:Kimlik\s*)?(?:No|Numaras[ıi])|TC\s*Kimlik\s*No)\s*:?\s*(\d{10,11})\b/gi; let m;
  for (const src of [T, C]) { reV.lastIndex = 0; while ((m = reV.exec(src))) if (!vkns.includes(m[1])) vkns.push(m[1]); }
  r.vkns = vkns;
  // Alıcı: "SAYIN" bloğundan sonraki ilk VKN/TCKN (GİB şablonu)
  const sy = T.search(/\bSAYIN\b/i);
  if (sy >= 0) { reV.lastIndex = sy; const am = reV.exec(T); if (am && am.index - sy < 800) r.aliciVkn = am[1]; }
  const money = "(\\d{1,3}(?:\\.\\d{3})*,\\d{2}|\\d+,\\d{2}|\\d+\\.\\d{2})";
  const pick = (...res) => { for (const re of res) for (const src of [T, C]) { const x = src.match(re); if (x) return trNum(x[x.length - 1]); } return 0; };
  r.matrah = pick(new RegExp("KDV\\s*Matrah[ıi]\\s*(?:\\(\\s*%\\s*\\d+[,.]?\\d*\\s*\\))?\\s*:?\\s*" + money, "i"), new RegExp("Vergi\\s*Hari[çc]\\s*Tutar\\s*:?\\s*" + money, "i"), new RegExp("Mal\\s*Hizmet\\s*Toplam\\s*Tutar[ıi]\\s*:?\\s*" + money, "i"), new RegExp("Ara\\s*Toplam\\s*:?\\s*" + money, "i"));
  const kdvTutar = pick(new RegExp("Hesaplanan\\s*(?:KDV|Katma\\s*De[ğg]er\\s*Vergisi)\\s*(?:\\(\\s*%\\s*\\d+[,.]?\\d*\\s*\\))?\\s*:?\\s*" + money, "i"));
  const oran = T.match(/Hesaplanan\s*(?:KDV|Katma\s*De[ğg]er\s*Vergisi)\s*\(\s*%\s*(\d+)/i) || T.match(/KDV\s*\(?\s*%\s*(\d+)/i);
  if (oran) r.kdvOran = +oran[1];
  else if (r.matrah && kdvTutar) { const o = Math.round(kdvTutar / r.matrah * 100); r.kdvOran = [20, 18, 10, 8, 1, 0].reduce((a, b) => Math.abs(b - o) < Math.abs(a - o) ? b : a); }
  const tv = T.match(/Tevkifat[^\n]{0,60}?\b(\d{1,2})\s*\/\s*10\b/i);
  if (tv && [2, 3, 4, 5, 7, 9, 10].includes(+tv[1])) r.tevkifat = +tv[1];
  r.odenecek = pick(new RegExp("[ÖO]denecek\\s*Tutar\\s*:?\\s*" + money, "i"), new RegExp("Vergiler\\s*Dahil\\s*Toplam\\s*Tutar\\s*:?\\s*" + money, "i"));
  return r;
}
function matchRow(r) {
  const own = (S.firmaVkn || "").trim();
  const others = (r.vkns || []).filter(v => v !== own);
  let c = null; for (const v of others) { c = S.data.cariler.find(x => x.vkn && x.vkn.replace(/\D/g, "") === v); if (c) break; }
  if (c) { r.cariId = c.id; r.tur = c.tip === "personel" ? "gelen" : "kesilen"; }
  else r.vknHint = others[0] || "";
  // Firmanın VKN'si biliniyorsa: alıcı firma ise gelen, değilse kesilen
  if (own && r.vkns && r.vkns.includes(own)) {
    if (r.aliciVkn) r.tur = r.aliciVkn === own ? "gelen" : "kesilen";
    else if (!c && others.length) r.tur = r.vkns.indexOf(own) < r.vkns.indexOf(others[0]) ? "kesilen" : "gelen";
    if (c && (c.tip === "personel") !== (r.tur === "gelen")) { r.cariId = ""; r.vknHint = others[0] || ""; }
  }
}
async function addImportFiles(files) {
  const max = S.pdfMaxMb * 1048576;
  const list = Array.from(files).filter(f => isPdfFile(f) || isZipFile(f) || isXmlFile(f));
  if (!list.length) { toast("PDF, e-Fatura zip veya XML dosyası seçin."); return; }
  if (list.length < files.length) toast((files.length - list.length) + " dosya atlandı (yalnızca PDF, zip, XML).");
  const bos = () => ({ st: "read", err: "", tur: "gelen", cariId: "", no: "", tarih: "", donem: "", matrah: 0, kdvOran: vKdv(), tevkifat: 0 });
  for (const f of list) {
    if (f.size > max) { S.imp.push(Object.assign(bos(), { file: f, st: "err", err: "Dosya " + S.pdfMaxMb + " MB'tan büyük" })); render(); continue; }
    let parcalar;
    try { parcalar = await faturaDosyalari(f); }
    catch (e) { S.imp.push(Object.assign(bos(), { file: f, st: "err", err: e.message || "Dosya okunamadı" })); render(); continue; }
    for (const pc of parcalar) {
      const r = Object.assign(bos(), { file: pc.file });
      S.imp.push(r); render();
      try {
        if (pc.kind === "ubl") {
          const u = pc.ubl; r.kaynak = "xml"; r.text = u.ozet; r.aciklama = u.aciklama;
          Object.assign(r, { no: u.no, tarih: u.tarih, donem: u.donem, matrah: r2(u.matrah), miktar: u.miktar || "", birim: u.birim || "", kdvOran: u.kdvOran, tevkifat: u.tevkifat || 0, stopajOran: u.stopajOran || 0, odenecek: u.odenecek, vkns: u.vkns, aliciVkn: u.aliciVkn });
          matchRow(r);
          const own = (S.firmaVkn || "").trim();
          if (!r.cariId) { const karsi = own && u.saticiVkn === own ? { id: u.aliciVkn, ad: u.aliciAd } : { id: u.saticiVkn, ad: u.saticiAd }; r.vknHint = karsi.id; r.adHint = karsi.ad; if (own) r.tur = u.saticiVkn === own ? "kesilen" : "gelen"; }
        } else {
          const txt = await pdfText(r.file); r.text = txt; r.aciklama = kalemler(txt); Object.assign(r, miktarBul(txt) || {});
          const p = parseFatura(txt);
          Object.assign(r, { no: p.no || "", tarih: p.tarih || "", donem: p.donem || (p.tarih ? p.tarih.slice(0, 7) : ""), matrah: r2(p.matrah || 0), kdvOran: p.kdvOran ?? vKdv(), tevkifat: p.tevkifat || 0, odenecek: p.odenecek || 0, vkns: p.vkns, aliciVkn: p.aliciVkn });
          matchRow(r);
          if (!txt.replace(/\s/g, "").length) r.noText = true;
        }
        const eksik = [!r.cariId && "cari", !r.no && "fatura no", !r.tarih && "tarih", !r.matrah && "matrah"].filter(Boolean);
        r.st = "ready"; r.note = eksik.length ? "Eksik: " + eksik.join(", ") : (r.kaynak === "xml" ? "e-Fatura XML'inden okundu" : "Kontrol edin");
        if (r.no && r.cariId && S.data.faturalar.some(f2 => f2.no === r.no && f2.cariId === r.cariId)) { r.st = "err"; r.err = "Bu fatura zaten kayıtlı"; }
        if (r.no && S.imp.some(o => o !== r && o.no === r.no && o.vknHint === r.vknHint && o.cariId === r.cariId)) { r.st = "err"; r.err = "Listede iki kez var"; }
      } catch (e) { r.st = "ready"; r.note = "Dosya okunamadı; bilgileri elle girin"; r.text = "Hata: " + (e && e.message || e); }
      if (r.noText) r.note = "PDF'te metin yok (taranmış belge); bilgileri elle girin";
      if (S.view === "arsiv") render();
    }
  }
}
async function saveImports() {
  if (S.impBusy) return; S.impBusy = true; render();
  let ok = 0, bad = 0;
  for (const r of S.imp) {
    if (r.st === "ok" || r.st === "read") continue;
    const miss = [!r.cariId && "cari", !r.tarih && "tarih", !(num(r.matrah) > 0) && "matrah"].filter(Boolean);
    if (miss.length) { r.st = "err"; r.err = "Eksik: " + miss.join(", "); bad++; continue; }
    r.st = "busy"; render();
    const fd_ = new FormData();
    fd_.append("pdf", r.file, r.file.name);
    fd_.append("data", JSON.stringify({ tur: r.tur, cariId: r.cariId, no: r.no, tarih: r.tarih, donem: r.donem || r.tarih.slice(0, 7), matrah: r2(num(r.matrah)), miktar: r.miktar || "", birim: r.miktar ? r.birim : "", kdvOran: +r.kdvOran, tevkifat: +r.tevkifat, stopajOran: +r.stopajOran || 0, aciklama: r.aciklama || "" }));
    try { const j = await api("import", { form: fd_ }); upsert("faturalar", j.rec); r.st = "ok"; ok++; }
    catch (e) { r.st = "err"; r.err = e.message; bad++; }
  }
  S.impBusy = false; render();
  toast(ok + " fatura kaydedildi" + (bad ? ", " + bad + " fatura kontrol bekliyor" : ""));
}

/* ---------- ayarlar ---------- */
function vAyar() {
  let h = '<div class="top"><div><h1>Ayarlar</h1><div class="sub">' + esc(S.me.ad) + " · " + (S.canWrite ? "Yönetici" : "Salt okunur") + '</div></div><div class="actions"><button class="btn" data-act="logout">Çıkış yap</button></div></div>';
  h += cihazPanel();
  h += kuruluMu() ? "" : '<div class="panel"><div class="panel-head"><h2>Telefona kur</h2></div><p class="small" style="margin:0 0 12px">Uygulamayı telefonunuzun ana ekranına ekleyin; kendi ikonuyla tam ekran açılır. Kayıtlar yine sunucuda tutulur, telefonda saklanmaz. Logo yüklediyseniz ikon olarak logonuz görünür.</p>' + kurulumYolu() + "</div>";
  if (S.canWrite) h += firmaPanel() + '<div class="panel"><div class="panel-head"><h2>Yedekleme</h2><span class="small muted">' + (S.ay.son_yedek ? "Son yedek: " + esc(S.ay.son_yedek) : "Henüz yedek alınmadı") + '</span></div><p class="small" style="margin:0 0 12px">Veritabanının tamamı (SQL) ve tüm fatura belgeleri tek zip dosyası olarak bilgisayarınıza iner. Ayda en az bir kez alıp sunucu dışında saklayın; 30 günü geçince Özet\'te hatırlatılır.</p><button class="btn primary" data-act="yedek">Tam yedeği indir</button></div>' +
    '<div class="panel"><div class="panel-head"><h2>Uygulama güncelleme</h2><span class="small muted">Kurulu sürüm ' + esc(String(window.CARI_SURUM || "")) + '</span></div><p class="small" style="margin:0 0 12px">Size gönderilen güncelleme zip dosyasını buradan yükleyin; sunucu paneline girmeniz gerekmez. Veritabanı ayarları (config.php), kayıtlarınız ve fatura belgeleri değişmez. Mevcut sürümün yedeği otomatik alınır.</p>' +
    (S.guncelleniyor ? '<span class="small">Güncelleme yükleniyor…</span>' : '<label class="btn" for="a-guncelle">Güncelleme zip\'i seç ve yükle</label>') + '<input type="file" id="a-guncelle" accept=".zip,application/zip" hidden></div>';
  h += '<div class="grid2"><div class="panel"><h2>Şifremi değiştir</h2><form id="pw-form" class="form" style="grid-template-columns:1fr"><label class="f">Mevcut şifre<input type="password" id="pw-old" autocomplete="current-password" required></label><label class="f">Yeni şifre (en az 10 karakter)<input type="password" id="pw-new" autocomplete="new-password" minlength="10" required></label><div><button class="btn primary" type="submit">Şifreyi değiştir</button></div></form></div>';
  if (S.canWrite) {
    h += '<div class="panel"><div class="panel-head"><h2>Kullanıcılar</h2><button class="btn" data-act="new-user">+ Kullanıcı ekle</button></div>';
    if (!S.users) h += '<div class="empty">Yükleniyor…</div>';
    else h += '<div class="tw"><table><thead><tr><th>Kullanıcı</th><th>Yetki</th><th>Son giriş</th></tr></thead><tbody>' + S.users.map(u => '<tr class="click" data-user="' + u.id + '"><td><b>' + esc(u.ad) + '</b><div class="small muted">' + esc(u.kullanici) + (+u.sifre_degis ? ' <span class="chip kismi">Geçici şifre</span>' : "") + "</div></td><td>" + (u.rol === "admin" ? '<span class="chip out">Yönetici</span>' : u.rol === "personel" ? '<span class="chip in">Personel</span><div class="small muted">' + esc(cariAd(String(u.cari_id || ""))) + "</div>" : '<span class="chip mute">Salt okunur</span>') + '</td><td class="small muted">' + esc(u.son_giris || "—") + "</td></tr>").join("") + "</tbody></table></div>";
    h += "</div>";
  }
  h += "</div>";
  if (S.canWrite) {
    h += '<div class="panel"><div class="panel-head"><h2>İşlem kaydı</h2><span class="small muted">Son 200 değişiklik</span></div>';
    if (!S.log) h += '<div class="empty">Yükleniyor…</div>';
    else if (!S.log.length) h += '<div class="empty">Henüz değişiklik yok.</div>';
    else { const T = { cariler: "Cari", projeler: "Proje", faturalar: "Fatura", hareketler: "Ödeme/Tahsilat", kullanicilar: "Kullanıcı", ayarlar: "Ayarlar" }, I = { ekle: "Eklendi", guncelle: "Güncellendi", sil: "Silindi", pdf: "PDF eklendi", pdf_sil: "PDF kaldırıldı", logo: "Logo yüklendi", logo_sil: "Logo kaldırıldı", yedek: "Yedek indirildi" };
      h += '<div class="tw"><table><thead><tr><th>Zaman</th><th>Kişi</th><th>Kayıt</th><th>İşlem</th></tr></thead><tbody>' + S.log.map(l => '<tr><td class="small" style="white-space:nowrap">' + esc(l.zaman) + "</td><td>" + esc(l.kullanici || "—") + "</td><td>" + esc((T[l.tablo] || l.tablo) + (l.kayit_id ? " #" + l.kayit_id : "")) + "</td><td>" + esc(I[l.islem] || l.islem) + "</td></tr>").join("") + "</tbody></table></div>"; }
    h += "</div>";
  }
  return h;
}
function firmaPanel() {
  const a = S.ay || {};
  return '<div class="panel"><div class="panel-head"><h2>Firma ve uygulama</h2><span class="small muted">Bu bilgiler kodda değil veritabanında tutulur; uygulamayı başka bir firma kullanacaksa buradan değiştirilir.</span></div>' +
    '<form id="firma-form" class="form firma-form" novalidate>' +
    '<label class="f">Firma unvanı<input id="a-firma" value="' + esc(a.firma_ad) + '" maxlength="150" placeholder="ör. Örnek Yazılım Ltd. Şti."></label>' +
    '<label class="f">Firma VKN<input id="a-vkn" inputmode="numeric" value="' + esc(a.firma_vkn) + '" maxlength="11" placeholder="10 haneli vergi no"></label>' +
    '<label class="f">Uygulama adı <span class="muted">(sekme başlığı, giriş ekranı)</span><input id="a-uyg" value="' + esc(a.uygulama_ad) + '" maxlength="60"></label>' +
    '<div class="f"><span>Logo</span><div class="logo-ayar">' + (a.logo_url ? '<img class="logo-onizleme" src="' + esc(a.logo_url) + '" alt="Logo">' : '<span class="small muted">Logo yok; firma unvanı yazı olarak gösterilir.</span>') +
      '<label class="btn" for="a-logo">' + (a.logo_url ? "Değiştir" : "Logo yükle") + '</label>' + (a.logo_url ? '<button type="button" class="btn danger" data-act="logo-sil">Kaldır</button>' : "") + '<input type="file" id="a-logo" accept="image/png,image/jpeg,image/webp,image/gif" hidden></div><span class="small muted">PNG, JPG, WEBP veya GIF · en fazla 1 MB · şeffaf arka planlı yatay logo önerilir</span></div>' +
    '<label class="f">Koyu temada logo<select id="a-logokoyu">' + opt("normal", "Olduğu gibi göster", a.logo_koyu || "normal") + opt("beyaz", "Beyaz göster (siyah / tek renk logolar için)", a.logo_koyu) + opt("ters", "Renkleri ters çevir", a.logo_koyu) + '</select><span class="small muted">Logonun arka planı değişmez; yalnızca koyu temada logonun kendi rengi ayarlanır.</span></label>' +
    '<label class="f full">Adres <span class="muted">(teklif ve mutabakat çıktılarında)</span><input id="a-adres" value="' + esc(a.firma_adres) + '" maxlength="300" placeholder="Mahalle, cadde, no, ilçe / il"></label>' +
    '<label class="f">Telefon<input id="a-tel" value="' + esc(a.firma_telefon) + '" maxlength="60" placeholder="0212 000 00 00"></label>' +
    '<label class="f">E-posta<input id="a-eposta" value="' + esc(a.firma_eposta) + '" maxlength="200" placeholder="iletisim@firma.com"></label>' +
    '<label class="f">Web adresi<input id="a-web" value="' + esc(a.firma_web) + '" maxlength="120" placeholder="www.firma.com"></label><div></div>' +
    '<label class="f full">Teklif şartları <span class="muted">(yeni tekliflere varsayılan olarak yazılır)</span><textarea id="a-sartlar" rows="3" maxlength="3000" placeholder="ör. Fiyatlara KDV dahil değildir. Ödeme: fatura tarihinden itibaren 30 gün.">' + esc(a.teklif_sartlar) + '</textarea></label>' +
    '<label class="f">KDV oranları <span class="muted">(virgülle)</span><input id="a-kdv" value="' + esc(String(a.kdv_oranlari || "").split(",").join(", ")) + '" placeholder="20, 10, 1, 0"></label>' +
    '<label class="f">Varsayılan KDV oranı<select id="a-vkdv">' + kdvListe().map(x => opt(x, "%" + x, a.varsayilan_kdv)).join("") + '</select></label>' +
    '<label class="f">Ödeme yöntemleri <span class="muted">(her satıra bir tane)</span><textarea id="a-odeme" rows="4">' + esc(a.odeme_yontemleri) + '</textarea></label>' +
    '<label class="f">A/G raporu varsayılan gün sayısı<input id="a-gun" type="number" min="0" max="31" value="' + esc(a.ag_gun) + '"></label>' +
    '<label class="f">Vade uyarısı (kaç gün önceden)<input id="a-vadeuyari" type="number" min="0" max="60" value="' + esc(a.vade_uyari_gun ?? 7) + '"><span class="small muted">Vadesine bu kadar gün kalan açık faturalar Özet\'te ve girişte uyarılır.</span></label>' +
    '<div class="full"><button class="btn primary" type="submit">Kaydet</button></div></form></div>';
}
function markaYenile() {
  const ad = (S.ay && S.ay.uygulama_ad) || "Cari Takip"; document.title = ad;
  const b = document.getElementById("brand");
  if (b) b.innerHTML = (logoSrc() ? '<img class="logo" src="' + esc(logoSrc()) + '" alt="' + esc(firmaAd()) + '">' : '<span class="logo logo-yazi">' + esc((S.ay && S.ay.firma_ad) || ad) + "</span>") + "<small>" + esc(ad) + " · sürüm " + esc(String(window.CARI_SURUM || "")) + "</small>";
  let ic = document.querySelector('link[rel="icon"]'); if (logoSrc()) { if (!ic) { ic = document.createElement("link"); ic.rel = "icon"; document.head.appendChild(ic); } ic.href = logoSrc(); } else if (ic) ic.remove();
}
function ayarUygula(a) { S.ay = a || {}; S.firmaVkn = S.ay.firma_vkn || ""; logoKoyuUygula(); markaYenile(); render(); }
async function firmaKaydet() {
  try {
    const j = await api("ayar_kaydet", { body: { firma_ad: v("a-firma"), firma_vkn: v("a-vkn"), uygulama_ad: v("a-uyg"), kdv_oranlari: v("a-kdv"), varsayilan_kdv: v("a-vkdv"), logo_koyu: v("a-logokoyu"), odeme_yontemleri: v("a-odeme"), ag_gun: v("a-gun"), vade_uyari_gun: v("a-vadeuyari"), firma_adres: v("a-adres"), firma_telefon: v("a-tel"), firma_eposta: v("a-eposta"), firma_web: v("a-web"), teklif_sartlar: v("a-sartlar") } });
    ayarUygula(j.ayarlar); toast("Ayarlar kaydedildi");
  } catch (e) { toast(e.message); }
}
async function logoYukle(file) {
  if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) return toast("Logo PNG, JPG, WEBP veya GIF olmalı.");
  if (file.size > 1048576) return toast("Logo en fazla 1 MB olabilir.");
  const f = new FormData(); f.append("logo", file, file.name);
  try { const j = await api("logo_yukle", { form: f }); ayarUygula(j.ayarlar); toast("Logo güncellendi"); } catch (e) { toast(e.message); }
}
async function loadAyar() {
  loadCihazlar();
  if (!S.canWrite) return;
  try { const [u, l] = await Promise.all([api("users"), api("log")]); S.users = u.users; S.log = l.log; } catch (e) { toast(e.message); }
  if (S.view === "ayar") render();
}

/* ---------- çizim ---------- */
function render() {
  renderNav();
  const m = document.getElementById("main");
  if (!S.loaded) return;
  const ae = document.activeElement, aid = ae && ae.id, sel = aid && ae.selectionStart;
  let h;
  if (S.sifreZorunlu) h = vSifreZorunlu();
  else if (S.personel) h = vPortal();
  else if (S.detail && S.detail.type === "cari") h = vCari(S.detail.id);
  else if (S.detail && S.detail.type === "proje") h = vProje(S.detail.id);
  else if (S.detail && S.detail.type === "teklif") h = vTeklif();
  else h = ({ ozet: vOzet, personel: () => vCariList("personel"), musteri: () => vCariList("musteri"), proje: vProjeList, teklif: vTeklifList, fatura: vFatura, hareket: vHareket, odenecek: vOdenecek, arsiv: vArsiv, rapor: vRapor, agrapor: vAgRapor, ayar: vAyar }[S.view] || vOzet)();
  m.innerHTML = firmaBar() + h;
  kartEtiket();
  if (!S.nabizBitti) { S.nabizBitti = true; document.body.classList.add("nabiz"); setTimeout(() => document.body.classList.remove("nabiz"), 2800); }
  if (aid) { const el = document.getElementById(aid); if (el && el.closest("#main") && el.type !== "file") { el.focus(); try { if (sel != null) el.setSelectionRange(sel, sel); } catch (e) {} } }
}

/* ---------- formlar ---------- */
function openModal(kind, rec, preset) {
  S.modal = { kind, rec: rec || null, preset: preset || {}, confirmDel: false, err: "", file: null, busy: false };
  if (kind === "hareket") { S.modal.dag = {}; if (rec) dagH(rec.id).forEach(d => S.modal.dag[d.faturaId] = d.tutar); else if (preset && preset.dag) S.modal.dag = Object.assign({}, preset.dag); S.modal.dagManual = !!rec || !!(preset && preset.dag); }
  renderModal();
}
function closeModal() { S.modal = null; document.getElementById("modal-root").innerHTML = ""; }
function opt(v, l, sel) { return '<option value="' + esc(v) + '"' + (String(sel ?? "") === String(v) ? " selected" : "") + ">" + esc(l) + "</option>"; }
function cariOpts(tip, sel, blank) { const l = S.data.cariler.filter(c => !tip || c.tip === tip).sort((a, b) => a.ad.localeCompare(b.ad, "tr")); return (blank ? opt("", blank, sel) : "") + l.map(c => opt(c.id, c.ad + (c.durum === "pasif" ? " (pasif)" : ""), sel)).join(""); }
function projeOpts(sel, musteriId) { return opt("", "— Yok —", sel) + S.data.projeler.filter(p => !musteriId || p.musteriId === musteriId || p.id === sel).map(p => opt(p.id, p.ad + " · " + cariAd(p.musteriId), sel)).join(""); }
const RO = () => S.canWrite ? "" : " disabled";

function renderModal() {
  const M = S.modal; if (!M) return; const r = M.rec || {}, p = M.preset; let title, body;
  if (M.kind === "cari") {
    const tip = r.tip || p.tip || "personel"; title = (M.rec ? (S.canWrite ? "Düzenle: " : "") : "Yeni ") + (tip === "personel" ? "personel" : "müşteri");
    body = '<input type="hidden" id="m-tip" value="' + tip + '"><div class="form">' +
      '<label class="f full">' + (tip === "personel" ? "Ad soyad / unvan" : "Firma unvanı") + '<input id="m-ad" required value="' + esc(r.ad || p.ad || "") + '"' + RO() + "></label>" +
      '<label class="f">VKN / TCKN<input id="m-vkn" inputmode="numeric" value="' + esc(r.vkn || p.vkn) + '"' + RO() + "></label>" +
      '<label class="f">E-posta<input id="m-eposta" type="email" autocomplete="off" value="' + esc(r.eposta) + '" placeholder="ornek@firma.com"' + RO() + "></label>" +
      '<label class="f">Telefon<input id="m-telefon" type="tel" autocomplete="off" value="' + esc(r.telefon) + '" placeholder="0532 000 00 00"' + RO() + "></label>" +
      '<label class="f">Durum<select id="m-durum"' + RO() + ">" + opt("aktif", "Aktif", r.durum || "aktif") + opt("pasif", "Pasif", r.durum) + "</select></label>" +
      '<label class="f">Vade (gün)<input id="m-vadegun" type="number" inputmode="numeric" min="0" max="365" step="1" value="' + (parseInt(r.vadeGun, 10) || "") + '" placeholder="ör. 30"' + RO() + '><span class="small muted">' + (tip === "personel" ? "Gelen faturanın ödeme vadesi" : "Kesilen faturanın tahsil vadesi") + "; fatura tarihinden itibaren. Faturada ayrıca vade girilmezse bu kullanılır.</span></label>" + "<div></div>" +
      (tip === "personel" ? '<label class="f full">Hizmet verdiği müşteri<select id="m-musteri"' + RO() + ">" + cariOpts("musteri", r.musteriId, "— Seçin —") + "</select></label>" +
        '<div class="full ag-box"><div class="ag-grid">' +
        '<label class="f">Müşteri A/G (KDV hariç)<input id="m-satis" inputmode="decimal" value="' + (r.aylikSatis ? nf.format(r.aylikSatis) : "") + '" placeholder="0,00"' + RO() + "></label>" +
        '<label class="f">Firma A/G (KDV hariç)<input id="m-alis" inputmode="decimal" value="' + (r.aylikAlis ? nf.format(r.aylikAlis) : "") + '" placeholder="0,00"' + RO() + "></label>" +
        '<label class="f">Net A/G<input id="m-net" readonly tabindex="-1" class="calc-out"></label>' +
        '<label class="f">KDV oranı (%)<input id="m-agkdv" inputmode="decimal" value="' + (r.kdvOran ?? vKdv()) + '"' + RO() + "></label>" +
        '<label class="f">Müşteri A/G KDV\'li<input id="m-satis-k" readonly tabindex="-1" class="calc-out"></label>' +
        '<label class="f">Firma A/G KDV\'li<input id="m-alis-k" readonly tabindex="-1" class="calc-out"></label>' +
        '<label class="f">Net A/G KDV\'li<input id="m-net-k" readonly tabindex="-1" class="calc-out"></label>' +
        "</div></div>" +
        '<label class="f">Başlangıç tarihi<input type="date" id="m-bas" value="' + esc(r.baslangic) + '"' + RO() + "></label><div></div>" : "") +
      '<label class="f full">Notlar<textarea id="m-not"' + RO() + ">" + esc(r.notlar) + "</textarea></label></div>";
  } else if (M.kind === "proje") {
    title = M.rec ? "Proje" : "Yeni proje";
    body = '<div class="form"><label class="f full">Proje adı<input id="m-ad" required value="' + esc(r.ad || p.ad || "") + '"' + RO() + "></label>" +
      '<label class="f full">Müşteri<select id="m-musteri"' + RO() + ">" + cariOpts("musteri", r.musteriId || p.musteriId, "— Seçin —") + "</select></label>" +
      '<label class="f">Proje bedeli (KDV hariç)<input id="m-bedel" inputmode="decimal" value="' + (r.bedel ? nf.format(r.bedel) : "") + '" placeholder="0,00"' + RO() + "></label>" +
      '<label class="f">Durum<select id="m-durum"' + RO() + ">" + opt("devam", "Devam ediyor", r.durum || "devam") + opt("teklif", "Teklif", r.durum) + opt("tamam", "Tamamlandı", r.durum) + opt("iptal", "İptal", r.durum) + "</select></label>" +
      '<label class="f">Başlangıç<input type="date" id="m-bas" value="' + esc(r.baslangic || today()) + '"' + RO() + '></label><label class="f">Teslim<input type="date" id="m-bit" value="' + esc(r.bitis) + '"' + RO() + "></label>" +
      '<label class="f full">Açıklama<textarea id="m-acik"' + RO() + ">" + esc(r.aciklama) + "</textarea></label></div>";
  } else if (M.kind === "fatura") {
    let tur = r.tur || p.tur; const pc = p.cariId && cari(p.cariId); if (!tur) tur = pc ? (pc.tip === "personel" ? "gelen" : "kesilen") : p.projeId ? "kesilen" : "gelen";
    const cariId = r.cariId || p.cariId || (p.projeId ? (proje(p.projeId) || {}).musteriId : "") || "";
    title = M.rec ? "Fatura" + (r.no ? " · " + r.no : "") : "Yeni fatura";
    let pdfBox;
    if (M.file) pdfBox = '<div class="pdfbox"><span class="name">' + esc(M.file.name) + ' <span class="muted small">' + kb(M.file.size) + ' · kaydedince yüklenecek</span></span><button type="button" class="btn ghost" data-m="pdf-unpick">Vazgeç</button></div>';
    else if (r.pdf) pdfBox = '<div class="pdfbox"><span class="name">' + esc(r.pdfAd || "Fatura belgesi") + ' <span class="muted small">' + belgeEtiket(r) + (r.pdfBoyut ? " · " + kb(r.pdfBoyut) : "") + '</span></span><a class="btn" href="' + pdfUrl(r.id) + '" target="_blank" rel="noopener">Aç / yazdır</a><a class="btn" href="' + pdfUrl(r.id, 1) + '">İndir</a>' + (S.canWrite ? '<label class="btn" for="m-pdf">Değiştir</label><button type="button" class="btn danger" data-m="pdf-del">Kaldır</button>' : "") + "</div>";
    else pdfBox = S.canWrite ? '<label class="pdfbox" for="m-pdf" style="cursor:pointer"><span class="name">Fatura belgesi ekleyin <span class="muted small">PDF veya e-Fatura zip/XML</span></span><span class="btn">Dosya seç</span></label>' : '<div class="pdfbox muted">Bu faturaya belge eklenmemiş.</div>';
    body = '<div class="form">' + (S.canWrite ? '<div class="full"><div class="seg" role="group" aria-label="Fatura türü"><button type="button" data-mtur="gelen" aria-pressed="' + (tur === "gelen") + '">Gelen fatura · personelden</button><button type="button" data-mtur="kesilen" aria-pressed="' + (tur === "kesilen") + '">Kesilen fatura · müşteriye</button></div></div>' : '<div class="full"><span class="chip ' + (tur === "kesilen" ? "out" : "in") + '">' + (tur === "kesilen" ? "Kesilen fatura" : "Gelen fatura") + "</span></div>") +
      '<input type="hidden" id="m-tur" value="' + tur + '">' + pdfBox + '<input type="file" id="m-pdf" accept="application/pdf,.pdf,.zip,application/zip,.xml,text/xml,application/xml" hidden>' +
      '<label class="f full">' + (tur === "gelen" ? "Faturayı kesen (personel / tedarikçi)" : "Fatura kesilen müşteri") + '<select id="m-cari" required' + RO() + ">" + cariOpts(tur === "gelen" ? "personel" : "musteri", cariId, "— Seçin —") + "</select></label>" +
      (tur === "kesilen" ? '<label class="f">Hizmeti veren personel<select id="m-personel"' + RO() + ">" + cariOpts("personel", r.personelId || p.personelId, "— Proje / diğer —") + "</select></label>" : "") +
      '<label class="f' + (tur === "kesilen" ? "" : " full") + '">Proje<select id="m-proje"' + RO() + ">" + projeOpts(r.projeId || p.projeId, tur === "kesilen" ? cariId : null) + "</select></label>" +
      '<label class="f">Fatura no<input id="m-no" value="' + esc(r.no) + '" placeholder="ör. SFT2026000000123"' + RO() + "></label>" +
      '<label class="f">Fatura tarihi<input type="date" id="m-tarih" value="' + esc(r.tarih || today()) + '"' + RO() + "></label>" +
      '<label class="f">Hizmet dönemi<input type="month" id="m-donem" value="' + esc(r.donem || p.donem || S.donem) + '"' + RO() + "></label>" +
      '<label class="f">Vade tarihi<input type="date" id="m-vade" value="' + esc(r.vade) + '"' + RO() + '><span class="small muted" id="m-vade-hint"></span></label>' +
      '<label class="f">Miktar<span class="miktar-gir"><input id="m-miktar" inputmode="decimal" value="' + (num(r.miktar) > 0 ? nf.format(r.miktar).replace(/,00$/, "") : "") + '" placeholder="ör. 23"' + RO() + '><select id="m-birim" aria-label="Birim"' + RO() + ">" + BIRIMLER.map(b => opt(b, b, r.birim || "gün")).join("") + '</select></span><span class="small muted" id="m-miktar-hint"></span></label>' +
      '<label class="f">Matrah (KDV hariç)<input id="m-matrah" inputmode="decimal" required value="' + (r.matrah != null ? nf.format(r.matrah) : "") + '" placeholder="0,00"' + RO() + "></label>" +
      '<label class="f">KDV oranı<select id="m-kdv"' + RO() + ">" + kdvOpts(r.kdvOran ?? vKdv()) + "</select></label>" +
      '<label class="f">KDV tevkifatı<select id="m-tev"' + RO() + ">" + [[0, "Yok"], [2, "2/10"], [3, "3/10"], [4, "4/10"], [5, "5/10"], [7, "7/10"], [9, "9/10"], [10, "Tam (10/10)"]].map(([v, l]) => opt(v, l, r.tevkifat ?? 0)).join("") + "</select></label>" +
      '<label class="f">Gelir vergisi stopajı<select id="m-stop"' + RO() + ">" + [0, 10, 15, 20].map(v => opt(v, v ? "%" + v : "Yok", r.stopajOran ?? 0)).join("") + "</select></label>" +
      '<div class="calc" id="m-calc"></div>' + (M.rec ? faturaOdemeleri(M.rec) : "") +
      '<label class="f full">Açıklama<input id="m-acik" value="' + esc(r.aciklama) + '" placeholder="ör. Eylül 2026 yazılım danışmanlık hizmeti"' + RO() + "></label></div>";
  } else {
    let tur = r.tur || p.tur; const pc = p.cariId && cari(p.cariId); if (!tur) tur = pc ? (pc.tip === "personel" ? "odeme" : "tahsilat") : "tahsilat";
    const cariId = r.cariId || p.cariId || (p.projeId ? (proje(p.projeId) || {}).musteriId : "") || "";
    title = M.rec ? (tur === "tahsilat" ? "Tahsilat" : "Ödeme") : "Yeni ödeme / tahsilat";
    body = '<div class="form">' + (S.canWrite ? '<div class="full"><div class="seg" role="group" aria-label="İşlem türü"><button type="button" data-mhtur="tahsilat" aria-pressed="' + (tur === "tahsilat") + '">Tahsilat · müşteriden</button><button type="button" data-mhtur="odeme" aria-pressed="' + (tur === "odeme") + '">Ödeme · personele</button></div></div>' : "") + '<input type="hidden" id="m-tur" value="' + tur + '">' +
      '<label class="f full">' + (tur === "tahsilat" ? "Ödeme yapan müşteri" : "Ödeme yapılan personel / tedarikçi") + '<select id="m-cari" required' + RO() + ">" + cariOpts(tur === "tahsilat" ? "musteri" : "personel", cariId, "— Seçin —") + "</select></label>" +
      '<label class="f">Tarih<input type="date" id="m-tarih" value="' + esc(r.tarih || today()) + '"' + RO() + "></label>" +
      '<label class="f">Tutar<input id="m-tutar" inputmode="decimal" required value="' + (r.tutar != null ? nf.format(r.tutar) : "") + '" placeholder="0,00"' + RO() + "></label>" +
      '<label class="f">Yöntem<select id="m-yontem"' + RO() + ">" + odemeOpts(r.yontem) + "</select></label>" +
      '<label class="f">Proje<select id="m-proje"' + RO() + ">" + projeOpts(r.projeId || p.projeId, tur === "tahsilat" ? cariId : null) + "</select></label>" +
      '<div class="full small muted" id="m-hint"></div>' + '<div class="full" id="m-dag"></div>' +
      '<label class="f full">Açıklama<input id="m-acik" value="' + esc(r.aciklama) + '" placeholder="ör. Ağustos 2026 hizmet bedeli"' + RO() + "></label></div>";
  }
  const del = M.rec && S.canWrite ? (M.confirmDel ? '<span style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><span class="small">Bu kayıt kalıcı olarak silinsin mi?</span><button type="button" class="btn danger" data-m="del-yes">Evet, sil</button><button type="button" class="btn" data-m="del-no">Vazgeç</button></span>' : '<button type="button" class="btn danger" data-m="del">Sil</button>') : "";
  document.getElementById("modal-root").innerHTML = '<div class="overlay" data-m="bg"><form class="modal" id="m-form" role="dialog" aria-modal="true" aria-label="' + esc(title) + '" novalidate><div class="modal-head"><h2>' + esc(title) + '</h2><button type="button" class="btn ghost" data-m="close" aria-label="Kapat">✕</button></div>' + body +
    (M.err ? '<div class="err">' + esc(M.err) + "</div>" : "") + '<div class="modal-foot">' + del + '<div class="r"><button type="button" class="btn" data-m="close">' + (S.canWrite ? "Vazgeç" : "Kapat") + "</button>" + (S.canWrite ? '<button type="submit" class="btn primary"' + (M.busy ? " disabled" : "") + ">" + (M.busy ? "Kaydediliyor…" : "Kaydet") + "</button>" : "") + "</div></div></form></div>";
  updCalc(); updHint(); updDag(); updAg(); updVadeHint();
  const first = document.querySelector("#m-form input:not([type=hidden]):not([type=file]),#m-form select"); if (first && !M.focused) { first.focus(); M.focused = true; }
}
function updCalc() {
  const el = document.getElementById("m-calc"); if (!el) return;
  const c = calcF({ matrah: num(v("m-matrah")), kdvOran: v("m-kdv"), tevkifat: v("m-tev"), stopajOran: v("m-stop") });
  el.innerHTML = "<div>KDV<b>" + tl(c.kdv) + "</b></div><div>Fatura toplamı<b>" + tl(c.brut) + "</b></div><div>Tevkifat + stopaj<b>" + tl(c.tevkif + c.stopaj) + '</b></div><div class="net">' + (v("m-tur") === "gelen" ? "Personele ödenecek" : "Müşteriden tahsil") + "<b>" + tl(c.net) + "</b></div>";
}
function updAg() {
  const out = document.getElementById("m-net"); if (!out) return;
  const ms = num(v("m-satis")), fa = num(v("m-alis")), ko = v("m-agkdv").trim() === "" ? vKdv() : num(v("m-agkdv")), k = 1 + ko / 100;
  out.value = tl(ms - fa) + (ms > 0 ? "  (" + agYuzde(ms, fa) + ")" : ""); out.classList.toggle("neg", ms - fa < 0);
  document.getElementById("m-satis-k").value = tl(ms * k);
  document.getElementById("m-alis-k").value = tl(fa * k);
  document.getElementById("m-net-k").value = tl((ms - fa) * k);
}
function personelAciklamadan() {
  const ps = document.getElementById("m-personel"); if (!ps || ps.value) return;
  const lst = faturaPersonelleri({ tur: "kesilen", cariId: v("m-cari"), aciklama: v("m-acik"), matrah: 0, kdvOran: 0, tevkifat: 0, stopajOran: 0 });
  if (lst.length === 1) { ps.value = lst[0].pid; toast(cariAd(lst[0].pid) + " açıklamadan seçildi"); }
}
function updHint() { const el = document.getElementById("m-hint"); if (!el) return; const id = v("m-cari"); el.innerHTML = id ? "Güncel bakiye: " + balHtml(bakiye(id)) : ""; }
function v(id) { const e = document.getElementById(id); return e ? e.value : ""; }
function snapshotForm() { const out = {}; document.querySelectorAll("#m-form [id^=m-]").forEach(e => { if ("value" in e && e.type !== "file") out[e.id] = e.value; }); return out; }
function restore(st) { Object.entries(st).forEach(([k, val]) => { const e = document.getElementById(k); if (e && k !== "m-tur" && k !== "m-tip" && !e.disabled && !e.readOnly) e.value = val; }); updCalc(); updHint(); updAg(); }
function rerenderModal(mut) { const st = snapshotForm(); if (mut) mut(S.modal); renderModal(); restore(st); }
function fail(msg) { rerenderModal(M => { M.err = msg; M.busy = false; }); }

async function saveModal() {
  const M = S.modal; if (!M || !S.canWrite || M.busy) return; let col, data;
  if (M.kind === "cari") {
    if (!v("m-ad").trim()) return fail("Ad / unvan girin."); col = "cariler";
    const ep = v("m-eposta").trim(), tel = v("m-telefon").trim();
    if (ep && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ep)) return fail("E-posta adresi geçersiz görünüyor.");
    if (tel && !/^[0-9+()\s.\-]{7,30}$/.test(tel)) return fail("Telefon numarasında yalnızca rakam, boşluk, +, ( ) ve - kullanın.");
    const vg = v("m-vadegun").trim(); if (vg && !/^\d+$/.test(vg) || +vg > 365) return fail("Vade 0 ile 365 gün arasında tam sayı olmalı.");
    data = { vadeGun: vg ? +vg : 0, tip: v("m-tip"), ad: v("m-ad").trim(), vkn: v("m-vkn").replace(/\D/g, ""), eposta: ep, telefon: tel, durum: v("m-durum"), notlar: v("m-not").trim() };
    if (data.tip === "personel") {
      const ko = v("m-agkdv").trim() === "" ? vKdv() : num(v("m-agkdv"));
      if (!(ko >= 0 && ko <= 100)) return fail("KDV oranı 0 ile 100 arasında olmalı.");
      Object.assign(data, { musteriId: v("m-musteri"), aylikAlis: r2(num(v("m-alis"))), aylikSatis: r2(num(v("m-satis"))), kdvOran: ko, baslangic: v("m-bas") });
    }
  } else if (M.kind === "proje") {
    if (!v("m-ad").trim()) return fail("Proje adını girin."); if (!v("m-musteri")) return fail("Müşteri seçin."); col = "projeler";
    data = { ad: v("m-ad").trim(), musteriId: v("m-musteri"), bedel: r2(num(v("m-bedel"))), durum: v("m-durum"), baslangic: v("m-bas"), bitis: v("m-bit"), aciklama: v("m-acik").trim() };
  } else if (M.kind === "fatura") {
    if (!v("m-cari")) return fail("Cari seçin."); const m = num(v("m-matrah")); if (!(m > 0)) return fail("Matrah 0'dan büyük olmalı. Ondalık için virgül kullanın, ör. 85.000,00"); if (!v("m-tarih")) return fail("Fatura tarihini girin."); col = "faturalar";
    data = { tur: v("m-tur"), cariId: v("m-cari"), personelId: v("m-tur") === "kesilen" ? v("m-personel") : "", projeId: v("m-proje"), no: v("m-no").trim(), tarih: v("m-tarih"), donem: v("m-donem") || v("m-tarih").slice(0, 7), vade: v("m-vade"), matrah: r2(m), miktar: num(v("m-miktar")) > 0 ? r2(num(v("m-miktar"))) : "", birim: num(v("m-miktar")) > 0 ? v("m-birim") : "", kdvOran: +v("m-kdv"), tevkifat: +v("m-tev"), stopajOran: +v("m-stop"), aciklama: v("m-acik").trim() };
  } else {
    if (!v("m-cari")) return fail("Cari seçin."); const t = num(v("m-tutar")); if (!(t > 0)) return fail("Tutar 0'dan büyük olmalı. Ondalık için virgül kullanın, ör. 12.500,00"); if (!v("m-tarih")) return fail("Tarihi girin."); col = "hareketler";
    data = { tur: v("m-tur"), cariId: v("m-cari"), tarih: v("m-tarih"), tutar: r2(t), yontem: v("m-yontem"), projeId: v("m-proje"), aciklama: v("m-acik").trim() };
    const dagErr = checkDag(t); if (dagErr) return fail(dagErr);
    data.dagitim = Object.entries(M.dag || {}).filter(([, x]) => x > 0).map(([faturaId, tutar]) => ({ faturaId, tutar: r2(tutar) }));
  }
  if (M.rec) data.id = M.rec.id;
  rerenderModal(M => { M.busy = true; M.err = ""; });
  try {
    const j = await api("save", { q: "&t=" + col, body: data });
    let rec = j.rec; upsert(col, rec); if (j.dagitim) setDagitim(rec.id, j.dagitim);
    if (col === "faturalar" && M.file) {
      const f = new FormData(); f.append("fatura_id", rec.id); f.append("pdf", M.file, M.file.name);
      try { rec = (await api("pdf_upload", { form: f })).rec; upsert(col, rec); }
      catch (e) { S.modal.rec = rec; S.modal.file = null; render(); return fail("Fatura kaydedildi ama PDF yüklenemedi: " + e.message); }
    }
    if (M.afterSave) M.afterSave();
    const wasNew = !M.rec; closeModal(); render(); toast(wasNew ? "Eklendi" : "Kaydedildi");
    if (M.kind === "cari" && S.view === "arsiv") { S.imp.forEach(r => { if (!r.cariId && r.st !== "ok") matchRow(r); }); render(); }
  } catch (e) { fail(e.message); }
}
async function deleteRec() {
  const M = S.modal; const col = { cari: "cariler", proje: "projeler", fatura: "faturalar", hareket: "hareketler" }[M.kind];
  try {
    await api("delete", { q: "&t=" + col, body: { id: M.rec.id } });
    S.data[col] = S.data[col].filter(x => x.id !== M.rec.id);
    if (col === "hareketler") setDagitim(M.rec.id, []);
    if (col === "faturalar") S.data.dagitim = S.data.dagitim.filter(d => d.faturaId !== M.rec.id);
    if (col === "cariler") S.data.cariler.forEach(c => { if (c.musteriId === M.rec.id) c.musteriId = ""; });
    if (S.detail && S.detail.id === M.rec.id) S.detail = null;
    closeModal(); toast("Silindi"); render();
  } catch (e) { rerenderModal(M => { M.err = e.message; M.confirmDel = false; }); }
}
async function pdfDelete() {
  const M = S.modal;
  try { const j = await api("pdf_delete", { body: { id: M.rec.id } }); upsert("faturalar", j.rec); rerenderModal(M => { M.rec = j.rec; M.err = ""; }); render(); toast("PDF kaldırıldı"); }
  catch (e) { fail(e.message); }
}
async function pickPdf(file) {
  const M = S.modal; if (!M) return;
  if (!isPdfFile(file) && !isZipFile(file) && !isXmlFile(file)) return fail("PDF, e-Fatura zip veya XML dosyası seçin.");
  if (file.size > S.pdfMaxMb * 1048576) return fail("Dosya " + S.pdfMaxMb + " MB'tan büyük olamaz.");
  let p = null, ac = "";
  if (!isPdfFile(file)) {
    try { const ps = await faturaDosyalari(file); if (ps.length > 1) return fail("Bu zip'te " + ps.length + " fatura var; toplu yükleme için PDF arşiv yükle ekranını kullanın."); p = ps[0].ubl; ac = p.aciklama; }
    catch (e) { return fail(e.message || "Dosya okunamadı."); }
  }
  rerenderModal(M => { M.file = file; M.err = ""; });
  // Yeni faturada boş alanları belgeden doldur
  if (M.rec) return;
  try {
    if (!p) { const txt = await pdfText(file); p = parseFatura(txt); ac = kalemler(txt); Object.assign(p, miktarBul(txt) || {}); }
    if (S.modal !== M) return;
    const set = (id, val) => { const e = document.getElementById(id); if (e && val && !e.value) { e.value = val; return true; } return false; };
    set("m-no", p.no);
    if (set("m-acik", ac)) personelAciklamadan();
    if (p.tarih) { const t = document.getElementById("m-tarih"); if (t && t.value === today()) t.value = p.tarih; }
    if (p.donem || p.tarih) { const d = document.getElementById("m-donem"); if (d) d.value = p.donem || p.tarih.slice(0, 7); }
    if (p.matrah) set("m-matrah", nf.format(p.matrah));
    { const mb = p.miktar ? p : miktarBul(ac || ""); if (mb && mb.miktar && set("m-miktar", nf.format(mb.miktar).replace(/,00$/, ""))) { const b = document.getElementById("m-birim"); if (b) b.value = mb.birim; } }
    if (p.kdvOran != null) { const k = document.getElementById("m-kdv"); if (k && [...k.options].some(o => +o.value === p.kdvOran)) k.value = p.kdvOran; }
    if (p.tevkifat) document.getElementById("m-tev").value = p.tevkifat;
    if (p.stopajOran) { const st = document.getElementById("m-stop"); if (st && [...st.options].some(o => +o.value === p.stopajOran)) st.value = p.stopajOran; }
    if (!v("m-cari")) { const r = { vkns: p.vkns, aliciVkn: p.aliciVkn }; matchRow(r); if (r.cariId && r.tur === v("m-tur")) { document.getElementById("m-cari").value = r.cariId; updHint(); } }
    updCalc(); toast("Belgedeki bilgiler boş alanlara yazıldı; kontrol edin");
  } catch (e) { /* metin okunamazsa alanlar elle doldurulur */ }
}
/** Personel kartı seçilince yeni kullanıcının ad, kullanıcı adı ve ilk şifresini karttan doldurur. */
function personelDoldur() {
  const sec = document.getElementById("u-cari"), uy = document.getElementById("u-cari-uyari");
  if (!sec || v("u-id")) return;
  const c = S.data.cariler.find(x => x.id === sec.value); if (uy) uy.hidden = true;
  if (!c) return;
  const set = (i, val) => { const el = document.getElementById(i); if (el && val) el.value = val; };
  const ep = (c.eposta || "").trim().toLocaleLowerCase("tr").replace(/ı/g, "i"), no = (c.vkn || "").replace(/\D/g, "");
  set("u-ad", c.ad); set("u-k", ep); set("u-p", no);
  const eks = [];
  if (!ep) eks.push("e-posta");
  if (no.length < 10) eks.push("TCKN / VKN");
  if (eks.length && uy) { uy.textContent = "Kartta " + eks.join(" ve ") + " yok; ilgili alanı elle doldurun ya da önce personel kartına ekleyin."; uy.className = "small warn-txt"; uy.hidden = false; }
}

function vSifreZorunlu() {
  return '<div class="sifre-zorunlu"><div class="panel"><h1>Şifrenizi belirleyin</h1><p class="muted">Hesabınız size verilen geçici şifreyle açıldı. Devam etmek için kendinize ait yeni bir şifre belirleyin.</p><form id="pw-form" class="form" style="grid-template-columns:1fr"><label class="f">Geçici şifre<input type="password" id="pw-old" autocomplete="current-password" required></label><label class="f">Yeni şifre (en az 10 karakter)<input type="password" id="pw-new" autocomplete="new-password" minlength="10" required></label><label class="f">Yeni şifre (tekrar)<input type="password" id="pw-new2" autocomplete="new-password" minlength="10" required></label><div class="r"><button class="btn" type="button" data-act="logout">Çıkış</button> <button class="btn primary" type="submit">Şifreyi kaydet ve devam et</button></div></form></div></div>';
}

function userModal(u) {
  const root = document.getElementById("modal-root"); const nu = !u; u = u || { rol: "okur" };
  root.innerHTML = '<div class="overlay" data-m="bg"><form class="modal" id="u-form" role="dialog" aria-modal="true" aria-label="Kullanıcı"><div class="modal-head"><h2>' + (nu ? "Yeni kullanıcı" : esc(u.ad)) + '</h2><button type="button" class="btn ghost" data-m="close" aria-label="Kapat">✕</button></div><div class="form">' +
    '<label class="f">Kullanıcı adı<input id="u-k" value="' + esc(u.kullanici) + '"' + (nu ? "" : " disabled") + ' autocomplete="off"></label><label class="f">Ad soyad<input id="u-ad" value="' + esc(u.ad) + '"></label>' +
    '<label class="f">Yetki<select id="u-rol">' + opt("okur", "Salt okunur (mali müşavir)", u.rol) + opt("admin", "Yönetici", u.rol) + opt("personel", "Personel (yalnız kendi faturaları)", u.rol) + '</select><span class="small warn-txt" id="u-rol-uyari"' + (u.rol === "okur" ? "" : " hidden") + '>Salt okunur kullanıcı Müşteri A/G dahil tüm kayıtları görür. Personel için "Personel" seçin.</span></label>' +
    '<label class="f" id="u-cari-alan">Personel kartı<select id="u-cari"><option value="">— Personel değil —</option>' + S.data.cariler.filter(c => c.tip === "personel").sort((a, b) => a.ad.localeCompare(b.ad, "tr")).map(c => opt(c.id, c.ad, String(u.cari_id || ""))).join("") + '</select><span class="small muted">Personel yalnızca bu karta ait faturaları ve ödemeleri görür; Müşteri A/G ve diğer kayıtları göremez.' + (nu ? " Kart seçilince ad soyad, kullanıcı adı (e-posta) ve ilk şifre (TCKN / VKN) karttan doldurulur." : "") + '</span><span class="small" id="u-cari-uyari" hidden></span></label><label class="f">' + (nu ? "Şifre" : "Yeni şifre (değiştirmeyecekseniz boş bırakın)") + '<input type="' + (nu ? "text" : "password") + '" id="u-p" autocomplete="' + (nu ? "off" : "new-password") + '" spellcheck="false"></label>' +
    (u.id == (S.me && S.me.id) ? "" : '<label class="f chk"><input type="checkbox" id="u-degis"' + (nu ? " checked" : "") + '> İlk girişte şifresini değiştirmesi zorunlu olsun</label>') + '</div><div class="err" id="u-err" hidden></div>' +
    '<div class="modal-foot">' + (nu || u.id == S.me.id ? "" : '<button type="button" class="btn danger" id="u-del" data-id="' + u.id + '">Kullanıcıyı sil</button>') + '<div class="r"><button type="button" class="btn" data-m="close">Vazgeç</button><button class="btn primary" type="submit">Kaydet</button></div></div><input type="hidden" id="u-id" value="' + (u.id || "") + '"></form></div>';
}

function textModal(r) {
  if (!r) return;
  document.getElementById("modal-root").innerHTML = '<div class="overlay" data-m="bg"><div class="modal" role="dialog" aria-modal="true" aria-label="Okunan metin"><div class="modal-head"><h2>PDF\'ten okunan metin</h2><button type="button" class="btn ghost" data-m="close" aria-label="Kapat">✕</button></div>' +
    '<p class="small muted">' + esc(r.file.name) + ' · Bir alan yanlış ya da boş geliyorsa bu metni kopyalayıp gönderin; okumayı faturalarınıza göre ayarlayalım.</p>' +
    '<textarea id="t-text" readonly style="min-height:320px;font-family:var(--f-num);font-size:12px">' + esc(r.text || "(boş)") + '</textarea>' +
    '<div class="modal-foot"><span></span><div class="r"><button type="button" class="btn" id="t-copy">Kopyala</button><button type="button" class="btn primary" data-m="close">Kapat</button></div></div></div></div>';
}

/* ---------- toplu ödeme ---------- */
function bulkModal() {
  const ids = [...S.selPer].filter(cari);
  if (!ids.length) return;
  const rows = ids.map(id => { const c = cari(id), b = bakiye(id); return '<tr><td><b>' + esc(c.ad) + '</b><div class="small muted">Bakiye ' + balHtml(b) + '</div></td><td class="num"><input class="num" style="max-width:150px" inputmode="decimal" data-b-id="' + id + '" value="' + (b < 0 ? nf.format(-b) : "") + '" placeholder="0,00" aria-label="' + esc(c.ad) + ' ödeme tutarı"></td></tr>'; }).join("");
  document.getElementById("modal-root").innerHTML = '<div class="overlay" data-m="bg"><form class="modal" id="b-form" role="dialog" aria-modal="true" aria-label="Toplu ödeme" novalidate style="max-width:720px"><div class="modal-head"><h2>Toplu ödeme · ' + ids.length + ' personel</h2><button type="button" class="btn ghost" data-m="close" aria-label="Kapat">✕</button></div>' +
    '<div class="form"><label class="f">Ödeme tarihi<input type="date" id="b-tarih" value="' + today() + '"></label><label class="f">Yöntem<select id="b-yontem">' + odemeOpts("") + '</select></label>' +
    '<label class="f full">Açıklama (her ödemeye yazılır)<input id="b-acik" value="' + esc(ymLabel(ymShift(ymNow(), -1)) + " hizmet bedeli ödemesi") + '"></label></div>' +
    '<p class="small muted" style="margin:14px 0 6px">Tutarlar personelin güncel borcuyla dolduruldu; değiştirebilirsiniz. Tutarı boş ya da 0 olan personele ödeme kaydedilmez.</p>' +
    '<div class="tw"><table><thead><tr><th>Personel</th><th class="num">Ödenen tutar</th></tr></thead><tbody>' + rows + '</tbody><tfoot><tr><td>Toplam</td><td class="num" id="b-top"></td></tr></tfoot></table></div>' +
    '<div class="err" id="b-err" hidden></div><div class="modal-foot"><span></span><div class="r"><button type="button" class="btn" data-m="close">Vazgeç</button><button type="submit" class="btn primary" id="b-save">Ödemeleri kaydet</button></div></div></form></div>';
  updBulkTotal();
}
function updBulkTotal() { const el = document.getElementById("b-top"); if (!el) return; let t = 0; document.querySelectorAll("[data-b-id]").forEach(i => t += num(i.value)); el.textContent = tl(t); }
async function saveBulk() {
  const err = document.getElementById("b-err"), btn = document.getElementById("b-save"); err.hidden = true;
  const tarih = v("b-tarih"), yontem = v("b-yontem"), acik = v("b-acik").trim();
  if (!tarih) { err.textContent = "Ödeme tarihini girin."; err.hidden = false; return; }
  const items = [...document.querySelectorAll("[data-b-id]")].map(i => ({ id: i.dataset.bId, tutar: r2(num(i.value)), el: i })).filter(x => x.tutar > 0);
  if (!items.length) { err.textContent = "En az bir personel için tutar girin."; err.hidden = false; return; }
  btn.disabled = true; btn.textContent = "Kaydediliyor…";
  let ok = 0; const bad = [];
  for (const x of items) {
    const dag = Object.entries(fifo(x.id, "odeme", x.tutar)).map(([faturaId, tutar]) => ({ faturaId, tutar }));
    try { const j = await api("save", { q: "&t=hareketler", body: { tur: "odeme", cariId: x.id, tarih, tutar: x.tutar, yontem, projeId: "", aciklama: acik, dagitim: dag } }); upsert("hareketler", j.rec); setDagitim(j.rec.id, j.dagitim); ok++; S.selPer.delete(x.id); x.el.value = ""; x.el.disabled = true; }
    catch (e) { bad.push(cariAd(x.id) + ": " + e.message); }
  }
  render();
  if (!bad.length) { closeModal(); toast(ok + " ödeme kaydedildi"); return; }
  err.textContent = ok + " ödeme kaydedildi. Kaydedilemeyenler: " + bad.join(" · "); err.hidden = false; btn.disabled = false; btn.textContent = "Kalanları tekrar dene"; updBulkTotal();
}
function payInvoices() {
  const sec = S.data.faturalar.filter(f => S.selFat.has(f.id) && kalanF(f) > 0.004).sort((a, b) => (a.tarih || "").localeCompare(b.tarih || ""));
  if (!sec.length) { toast("Seçili faturaların hepsi zaten kapanmış."); return; }
  const c = cari(sec[0].cariId), dag = {}; sec.forEach(f => dag[f.id] = kalanF(f));
  const toplam = r2(Object.values(dag).reduce((t, x) => t + x, 0));
  openModal("hareket", null, { cariId: c.id, tur: c.tip === "personel" ? "odeme" : "tahsilat", dag });
  document.getElementById("m-tutar").value = nf.format(toplam);
  document.getElementById("m-acik").value = (c.tip === "personel" ? "Ödenen faturalar: " : "Tahsil edilen faturalar: ") + sec.map(f => f.no || fd(f.tarih)).join(", ");
  updDag();
  S.modal.afterSave = () => { S.selFat = new Set(); };
}
async function autoMatch(cariId) {
  const list = S.data.hareketler.filter(x => x.cariId === cariId && bosH(x) > 0.004).sort((a, b) => (a.tarih || "").localeCompare(b.tarih || ""));
  let n = 0;
  for (const h of list) {
    const mevcut = {}; dagH(h.id).forEach(d => mevcut[d.faturaId] = d.tutar);
    const ek = fifo(cariId, h.tur, bosH(h));
    // fifo hesaplarken bu hareketin kendi dağıtımı hariç tutuldu; mevcutla birleştir
    const birlesik = Object.assign({}, mevcut); let eklendi = false;
    for (const [fid, t] of Object.entries(ek)) { const f = S.data.faturalar.find(x => x.id === fid); const yer = r2(kalanF(f) ); const ekle = Math.min(t, yer); if (ekle > 0.004) { birlesik[fid] = r2((birlesik[fid] || 0) + ekle); eklendi = true; } }
    if (!eklendi) continue;
    try {
      const j = await api("save", { q: "&t=hareketler", body: Object.assign({}, h, { dagitim: Object.entries(birlesik).map(([faturaId, tutar]) => ({ faturaId, tutar })) }) });
      upsert("hareketler", j.rec); setDagitim(j.rec.id, j.dagitim); n++;
    } catch (e) { toast(e.message); break; }
  }
  render(); toast(n ? n + " ödeme faturalarla eşleştirildi" : "Eşleştirilecek açık fatura bulunamadı");
}

/* ---------- ödeme dağıtımı (pencere içi) ---------- */
function faturaOdemeleri(f) {
  const ds = S.data.dagitim.filter(d => d.faturaId === f.id), net = calcF(f).net, od = odenenF(f.id), kal = r2(net - od);
  const g = f.tur === "gelen";
  let h = '<div class="full dagbox"><div class="dag-head"><b>' + (g ? "Ödemeler" : "Tahsilatlar") + "</b> " + durumChipF(f) + '<span class="muted small">' + (g ? "Ödenen " : "Tahsil edilen ") + tl(od) + " · kalan " + tl(Math.max(0, kal)) + "</span>" +
    (S.canWrite && kal > 0.004 ? '<button type="button" class="btn" data-act="pay-fatura" data-id="' + f.id + '">+ ' + (g ? "Ödeme ekle" : "Tahsilat ekle") + "</button>" : "") + "</div>";
  if (ds.length) h += '<table class="mini"><tbody>' + ds.map(d => { const x = S.data.hareketler.find(y => y.id === d.hareketId) || {}; return '<tr><td>' + fd(x.tarih) + "</td><td>" + esc(x.yontem || "") + '</td><td class="num">' + tl(d.tutar) + "</td></tr>"; }).join("") + "</tbody></table>";
  return h + "</div>";
}
function dagRows() {
  const M = S.modal; const cariId = v("m-cari"), tur = v("m-tur"); if (!cariId) return null;
  const haric = M.rec ? M.rec.id : null;
  const acik = acikFaturalar(cariId, tur, haric);
  Object.keys(M.dag).forEach(fid => { if (!acik.some(f => f.id === fid)) { const f = S.data.faturalar.find(x => x.id === fid); if (f && f.cariId === cariId) acik.push(f); else delete M.dag[fid]; } });
  return acik.sort((a, b) => (a.tarih || "").localeCompare(b.tarih || ""));
}
function updDag() {
  const box = document.getElementById("m-dag"); const M = S.modal; if (!box || !M || M.kind !== "hareket") return;
  const rows = dagRows();
  if (!rows) { box.innerHTML = ""; return; }
  const tutar = num(v("m-tutar")), haric = M.rec ? M.rec.id : null;
  if (!M.dagManual) M.dag = fifo(v("m-cari"), v("m-tur"), tutar, haric);
  const dagitilan = r2(Object.values(M.dag).reduce((t, x) => t + x, 0));
  const g = v("m-tur") === "odeme";
  if (!rows.length) { box.innerHTML = '<div class="dagbox small muted">Bu carinin açık ' + (g ? "gelen" : "kesilen") + " faturası yok; kayıt faturaya bağlanmadan cari hesaba işlenir.</div>"; return; }
  let h = '<div class="dagbox"><div class="dag-head"><b>Faturalara dağıt</b><span class="small muted">Dağıtılan ' + tl(dagitilan) + " / " + tl(tutar) + (tutar - dagitilan > 0.004 ? " · " + tl(tutar - dagitilan) + " faturaya bağlanmayacak" : "") + "</span>" +
    (S.canWrite ? '<button type="button" class="btn ghost" data-m="dag-auto">Eskiden yeniye dağıt</button><button type="button" class="btn ghost" data-m="dag-clear">Temizle</button>' : "") + "</div>";
  h += '<div class="tw"><table class="mini"><thead><tr><th>Fatura</th><th class="num">Tutar</th><th class="num">Kalan</th><th class="num">Bu ' + (g ? "ödemeden" : "tahsilattan") + "</th></tr></thead><tbody>";
  rows.forEach(f => { const kal = kalanF(f, haric); h += '<tr><td>' + esc(f.no || "—") + '<div class="small muted">' + fd(f.tarih) + " · " + ymLabel(f.donem) + '</div></td><td class="num">' + tl(calcF(f).net) + '</td><td class="num">' + tl(kal) + '</td><td class="num"><input class="num dag-in" inputmode="decimal" data-dag-f="' + f.id + '" data-max="' + kal + '" value="' + (M.dag[f.id] ? nf.format(M.dag[f.id]) : "") + '" placeholder="0,00"' + RO() + ' aria-label="' + esc(f.no || "Fatura") + ' için tutar"></td></tr>'; });
  box.innerHTML = h + "</tbody></table></div></div>";
}
function updDagSummary() { /* yalnızca başlıktaki toplamı yenile, girişleri yeniden çizme */
  const M = S.modal; const head = document.querySelector("#m-dag .dag-head .small"); if (!head) return;
  const tutar = num(v("m-tutar")), d = r2(Object.values(M.dag).reduce((t, x) => t + x, 0));
  head.textContent = "Dağıtılan " + tl(d) + " / " + tl(tutar) + (tutar - d > 0.004 ? " · " + tl(tutar - d) + " faturaya bağlanmayacak" : "");
}
function checkDag(tutar) {
  const M = S.modal, haric = M.rec ? M.rec.id : null; let top = 0;
  for (const [fid, t] of Object.entries(M.dag || {})) {
    if (!(t > 0)) continue; top += t;
    const f = S.data.faturalar.find(x => x.id === fid); if (!f) continue;
    const kal = kalanF(f, haric);
    if (t - kal > 0.004) return (f.no || "Fatura") + " için en fazla " + tl(kal) + " dağıtılabilir; fatura tutarı aşılamaz.";
  }
  if (top - tutar > 0.004) return "Faturalara dağıtılan toplam (" + tl(top) + ") ödeme tutarını aşıyor.";
  return "";
}

/* ---------- raporlar ---------- */
function raporData() {
  const tip = S.rTip, ft = tip === "personel" ? "gelen" : "kesilen";
  const q = S.rQ.toLocaleLowerCase("tr");
  const fats = S.data.faturalar.filter(f => f.tur === ft && (!S.rBas || f.tarih >= S.rBas) && (!S.rBit || f.tarih <= S.rBit));
  const rows = [];
  S.data.cariler.filter(c => c.tip === tip && (!q || c.ad.toLocaleLowerCase("tr").includes(q))).forEach(c => {
    const fs = fats.filter(f => f.cariId === c.id).sort((a, b) => (b.tarih || "").localeCompare(a.tarih || ""));
    if (!fs.length) return;
    const r = { c, fs, adet: fs.length, net: 0, kdv: 0, brut: 0, kesinti: 0, odenecek: 0, odenen: 0, kalan: 0, bos: 0 };
    fs.forEach(f => { const x = calcF(f), o = Math.min(odenenF(f.id), x.net); r.net += x.matrah; r.kdv += x.kdv; r.brut += x.brut; r.kesinti += x.tevkif + x.stopaj; r.odenecek += x.net; r.odenen += o; r.kalan += Math.max(0, x.net - o); });
    r.bos = r2(S.data.hareketler.filter(h => h.cariId === c.id).reduce((t, h) => t + Math.max(0, bosH(h)), 0));
    rows.push(r);
  });
  return rows.sort((a, b) => b.kalan - a.kalan || a.c.ad.localeCompare(b.c.ad, "tr"));
}
function vRapor() {
  const g = S.rTip === "personel", kdv = S.rTip === "kdv", rows = kdv ? [] : raporData();
  const yil = new Date().getFullYear(), ay = ymNow();
  const aralik = S.rBas || S.rBit ? (S.rBas ? fd(S.rBas) : "…") + " – " + (S.rBit ? fd(S.rBit) : "…") : "Tüm tarihler";
  let h = printHead((kdv ? "KDV ve tevkifat özeti" : (g ? "Personel" : "Müşteri") + " raporu") + " · " + aralik) + '<div class="top"><div><h1>Raporlar</h1><div class="sub">' + (kdv ? "Aylık hesaplanan ve indirilecek KDV, tevkifat" : g ? "Personelden gelen faturalar ve yapılan ödemeler" : "Müşterilere kesilen faturalar ve alınan tahsilatlar") + " · fatura tarihine göre · " + aralik + '</div></div><div class="actions"><button class="btn" data-act="' + (kdv ? "csv-kdv" : "csv-rapor") + '">Excel indir</button><button class="btn" data-act="print">Yazdır</button></div></div>';
  h += '<div class="filters"><div class="seg" role="group" aria-label="Rapor türü"><button data-rtip="personel" aria-pressed="' + g + '">Personel</button><button data-rtip="musteri" aria-pressed="' + (S.rTip === "musteri") + '">Müşteri</button><button data-rtip="kdv" aria-pressed="' + kdv + '">KDV özeti</button></div>' +
    '<input type="date" id="r-bas" value="' + S.rBas + '" aria-label="Başlangıç tarihi"><span class="muted">–</span><input type="date" id="r-bit" value="' + S.rBit + '" aria-label="Bitiş tarihi">' +
    '<div class="seg" role="group" aria-label="Hazır aralıklar"><button data-raralik="ay">Bu ay</button><button data-raralik="yil">' + yil + '</button><button data-raralik="gyil">' + (yil - 1) + '</button><button data-raralik="tum">Tümü</button></div>' +
    (kdv ? "" : '<input type="search" id="r-q" placeholder="' + (g ? "Personel" : "Müşteri") + ' ara" value="' + esc(S.rQ) + '" style="flex:1;min-width:140px">') + "</div>";
  if (kdv) return vKdvOzet(h);
  if (!rows.length) return h + '<div class="panel"><div class="empty"><strong>Bu aralıkta fatura yok</strong>Tarih aralığını genişletin ya da türü değiştirin.</div></div>';
  const T = { adet: 0, net: 0, kdv: 0, brut: 0, kesinti: 0, odenecek: 0, odenen: 0, kalan: 0 };
  rows.forEach(r => Object.keys(T).forEach(k => T[k] += r[k]));
  const kes = T.kesinti > 0.004;
  h += '<div class="kpis">' + kpi("Net (KDV hariç)", tl(T.net), T.adet + " fatura") + kpi("KDV dahil", tl(T.brut), "KDV " + tl(T.kdv)) + kpi(g ? "Ödenen" : "Tahsil edilen", tl(T.odenen), (g ? "Ödenecek " : "Tahsil edilecek ") + tl(T.odenecek)) + kpi("Kalan", tl(T.kalan), rows.filter(r => r.kalan > 0.004).length + (g ? " personele borç" : " müşteriden alacak")) + "</div>";
  h += '<div class="panel"><div class="tw"><table class="rapor"><thead><tr><th>' + (g ? "Personel" : "Müşteri") + ' / fatura</th><th class="num">Fatura</th><th class="num">Net (KDV hariç)</th><th class="num">KDV</th><th class="num">KDV dahil</th>' + (kes ? '<th class="num">Tevkifat + stopaj</th>' : "") + '<th class="num">' + (g ? "Ödenecek" : "Tahsil edilecek") + '</th><th class="num">' + (g ? "Ödenen" : "Tahsil edilen") + '</th><th class="num">Kalan</th></tr></thead><tbody>';
  rows.forEach(r => {
    const acik = !!S.rAcik[r.c.id];
    h += '<tr class="click grp' + (acik ? " open" : "") + '" data-racik="' + r.c.id + '"><td><span class="caret" aria-hidden="true">' + (acik ? "▾" : "▸") + "</span> <b>" + esc(r.c.ad) + "</b>" + (r.bos > 0.004 ? '<div class="small muted">Faturaya bağlanmamış ' + (g ? "ödeme" : "tahsilat") + " " + tl(r.bos) + "</div>" : "") + '</td><td class="num">' + r.adet + '</td><td class="num">' + tl(r.net) + '</td><td class="num">' + tl(r.kdv) + '</td><td class="num">' + tl(r.brut) + "</td>" + (kes ? '<td class="num">' + tl(r.kesinti) + "</td>" : "") + '<td class="num">' + tl(r.odenecek) + '</td><td class="num">' + tl(r.odenen) + '</td><td class="num"><b>' + (r.kalan > 0.004 ? tl(r.kalan) : "—") + "</b></td></tr>";
    if (acik) r.fs.forEach(f => { const x = calcF(f), o = Math.min(odenenF(f.id), x.net);
      h += '<tr class="click det" data-edit="fatura:' + f.id + '"><td><span class="small">' + fd(f.tarih) + " · " + esc(f.no || "—") + " · " + ymLabel(f.donem) + "</span> " + durumChipF(f) + " " + pdfLink(f) + '</td><td></td><td class="num">' + tl(x.matrah) + '</td><td class="num">' + tl(x.kdv) + '</td><td class="num">' + tl(x.brut) + "</td>" + (kes ? '<td class="num">' + tl(x.tevkif + x.stopaj) + "</td>" : "") + '<td class="num">' + tl(x.net) + '</td><td class="num">' + tl(o) + '</td><td class="num">' + (x.net - o > 0.004 ? tl(x.net - o) : "—") + "</td></tr>"; });
  });
  return h + '</tbody><tfoot><tr><td>Toplam · ' + rows.length + (g ? " personel" : " müşteri") + '</td><td class="num">' + T.adet + '</td><td class="num">' + tl(T.net) + '</td><td class="num">' + tl(T.kdv) + '</td><td class="num">' + tl(T.brut) + "</td>" + (kes ? '<td class="num">' + tl(T.kesinti) + "</td>" : "") + '<td class="num">' + tl(T.odenecek) + '</td><td class="num">' + tl(T.odenen) + '</td><td class="num">' + tl(T.kalan) + '</td></tr></tfoot></table></div><p class="small muted" style="margin:10px 0 0">Satıra tıklayınca faturalar açılır. ' + (g ? "Ödenen" : "Tahsil edilen") + " sütunu yalnızca bu faturalara bağlanmış " + (g ? "ödemeleri" : "tahsilatları") + " gösterir.</p></div>";
}
function raporCsv() {
  const g = S.rTip === "personel";
  const rows = [["Satır", g ? "Personel" : "Müşteri", "VKN/TCKN", "Fatura tarihi", "Fatura no", "Dönem", "Fatura sayısı", "Net (KDV hariç)", "KDV", "KDV dahil", "Tevkifat + stopaj", g ? "Ödenecek" : "Tahsil edilecek", g ? "Ödenen" : "Tahsil edilen", "Kalan", "Durum"]];
  raporData().forEach(r => {
    rows.push(["Toplam", r.c.ad, r.c.vkn, "", "", "", { g: r.adet }, csvNum(r.net), csvNum(r.kdv), csvNum(r.brut), csvNum(r.kesinti), csvNum(r.odenecek), csvNum(r.odenen), csvNum(r.kalan), ""]);
    r.fs.forEach(f => { const x = calcF(f), o = Math.min(odenenF(f.id), x.net); rows.push(["Fatura", r.c.ad, r.c.vkn, xd(f.tarih), f.no, f.donem ? ymLabel(f.donem) : "", { g: 1 }, csvNum(x.matrah), csvNum(x.kdv), csvNum(x.brut), csvNum(x.tevkif + x.stopaj), csvNum(x.net), csvNum(o), csvNum(Math.max(0, x.net - o)), { acik: "Açık", kismi: "Kısmi", odendi: g ? "Ödendi" : "Tahsil edildi" }[durumF(f)]]); });
  });
  saveCsv(rows, csvAd("rapor-") + S.rTip + (S.rBas ? "-" + S.rBas : "") + (S.rBit ? "-" + S.rBit : "") + ".csv");
}
function saveCsv(rows, name, ad) { return excelIndir([{ ad: ad || "Liste", rows }], name.replace(/\.csv$/, "") + ".xlsx"); }

/* ---------- A/G raporu (günlük ücretlerden aylık tahmin) ---------- */
function agGun() { const g = num(S.agGun); return g > 0 ? g : 0; }
function agSatirlar() {
  return S.data.cariler.filter(c => c.tip === "personel" && c.durum !== "pasif" && (num(c.aylikSatis) > 0 || num(c.aylikAlis) > 0))
    .sort((a, b) => a.ad.localeCompare(b.ad, "tr"))
    .map(c => {
      const k = (c.kdvOran ?? vKdv()) / 100, al = r2(num(c.aylikSatis)), ve = r2(num(c.aylikAlis));
      const alK = r2(al * k), veK = r2(ve * k), kal = r2(al - ve), kalK = r2(veK - alK), ay = r2(kal * agGun());
      return { c, firma: c.musteriId ? cariAd(c.musteriId) : "—", al, alK, ve, veK, kal, kalK, ay, ayK: r2(ay * (1 + k)) };
    });
}
function vAgRapor() {
  const rows = agSatirlar(), g = agGun();
  const T = { al: 0, alK: 0, ve: 0, veK: 0, kal: 0, kalK: 0, ay: 0, ayK: 0 };
  rows.forEach(r => Object.keys(T).forEach(k => T[k] = r2(T[k] + r[k])));
  const n = v => '<td class="num' + (v < 0 ? " b" : "") + '">' + tl(v) + "</td>";
  let h = printHead("A/G raporu · " + g + " gün") + '<div class="top"><div><h1>A/G Raporu</h1><div class="sub">Personel kartlarındaki günlük Müşteri A/G (alınan) ve Firma A/G (verilen) tutarlarından, girdiğiniz gün sayısına göre aylık tahmin. Tutarlar KDV hariç; KDV sütunları personelin KDV oranıyla hesaplanır.</div></div><div class="actions"><button class="btn" data-act="csv-agrapor">Excel indir</button><button class="btn" data-act="print">Yazdır</button></div></div>';
  h += '<div class="panel ag-gun"><label class="f" for="ag-gun">Gün sayısı<input id="ag-gun" type="number" inputmode="numeric" min="0" max="31" step="1" value="' + esc(String(S.agGun)) + '"></label><span class="small muted">Yalnızca bu alan değiştirilebilir; diğer tutarlar personel kartlarından okunur. Kartlarda Müşteri A/G veya Firma A/G girilmiş aktif personel listelenir.</span></div>';
  if (!rows.length) return h + '<div class="panel"><div class="empty"><strong>A/G tutarı girilmiş personel yok</strong>Personel kartında Müşteri A/G ve Firma A/G alanlarını doldurun; rapor kendiliğinden oluşur.</div></div>';
  h += '<div class="panel"><div class="tw"><table class="agr"><thead><tr><th>İsim</th><th>Firma</th><th class="num">Alınan</th><th class="num">Alınan KDV</th><th class="num">Verilen</th><th class="num">Verilen KDV</th><th class="num">Kalan</th><th class="num">Kalan KDV</th><th class="num">Aylık tahmini<br>kalan</th><th class="num">KDV\'li tahmini<br>kalan</th></tr></thead><tbody>';
  rows.forEach(r => { h += '<tr class="click" data-open="' + r.c.id + '"><td><b>' + esc(r.c.ad) + "</b></td><td>" + esc(r.firma) + "</td>" + n(r.al) + n(r.alK) + n(r.ve) + n(r.veK) + n(r.kal) + n(r.kalK) + n(r.ay) + n(r.ayK) + "</tr>"; });
  h += '</tbody><tfoot><tr><td colspan="2">Toplam günlük</td>' + n(T.al) + n(T.alK) + n(T.ve) + n(T.veK) + n(T.kal) + n(T.kalK) + n(T.ay) + n(T.ayK) + "</tr>" +
    '<tr class="ag-ay"><td colspan="2">Aylık (' + g + " gün)</td>" + n(r2(T.al * g)) + n(r2(T.alK * g)) + n(r2(T.ve * g)) + n(r2(T.veK * g)) + n(r2(T.kal * g)) + n(r2(T.kalK * g)) + "<td></td><td></td></tr></tfoot></table></div></div>";
  h += '<div class="kpis">' + kpi("Aylık alınan", tl(r2(T.al * g)), "KDV dahil " + tl(r2((T.al + T.alK) * g))) + kpi("Aylık verilen", tl(r2(T.ve * g)), "KDV dahil " + tl(r2((T.ve + T.veK) * g))) + kpi("Aylık tahmini kalan", tl(T.ay), (T.al > 0 ? agYuzde(T.al, T.ve) + " · " : "") + "KDV'li " + tl(T.ayK)) + kpi("Aylık KDV farkı", tl(r2(T.kalK * g)), "Verilen KDV − alınan KDV") + "</div>";
  return h;
}
function agRaporCsv() {
  const g = agGun(), rows = [["İsim", "Firma", "Alınan", "Alınan KDV", "Verilen", "Verilen KDV", "Kalan", "Kalan KDV", "Aylık tahmini kalan", "KDV'li tahmini kalan"]];
  const T = { al: 0, alK: 0, ve: 0, veK: 0, kal: 0, kalK: 0, ay: 0, ayK: 0 };
  agSatirlar().forEach(r => { Object.keys(T).forEach(k => T[k] = r2(T[k] + r[k])); rows.push([r.c.ad, r.firma, csvNum(r.al), csvNum(r.alK), csvNum(r.ve), csvNum(r.veK), csvNum(r.kal), csvNum(r.kalK), csvNum(r.ay), csvNum(r.ayK)]); });
  rows.push(["Toplam günlük", "", csvNum(T.al), csvNum(T.alK), csvNum(T.ve), csvNum(T.veK), csvNum(T.kal), csvNum(T.kalK), csvNum(T.ay), csvNum(T.ayK)]);
  rows.push(["Aylık (" + g + " gün)", "", csvNum(T.al * g), csvNum(T.alK * g), csvNum(T.ve * g), csvNum(T.veK * g), csvNum(T.kal * g), csvNum(T.kalK * g), "", ""]);
  saveCsv(rows, csvAd("ag-raporu-" + g + "-gun.csv"));
}

/* ---------- CSV ---------- */
function csvCell(x) { x = String(x ?? ""); return /[";\n]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; }
function csvNum(n) { return r2(n); }
function csv(kind) {
  let rows, name;
  if (kind === "fatura") {
    rows = [["Tarih", "Tür", "Cari", "VKN/TCKN", "Fatura no", "Dönem", "Personel", "Proje", "Miktar", "Matrah", "KDV %", "KDV", "Tevkifat", "Stopaj", "Net", "PDF", "Açıklama"]];
    filteredFaturalar().slice().reverse().forEach(f => { const c = calcF(f), cr = cari(f.cariId) || {}; rows.push([xd(f.tarih), f.tur === "kesilen" ? "Kesilen" : "Gelen", cr.ad, cr.vkn, f.no, f.donem ? ymLabel(f.donem) : "", f.personelId ? cariAd(f.personelId) : "", f.projeId ? (proje(f.projeId) || {}).ad : "", (x => x && !x.tahmin ? miktarYaz(x) : "")(miktarF(f)), csvNum(c.matrah), { g: f.kdvOran }, csvNum(c.kdv), csvNum(c.tevkif), csvNum(c.stopaj), csvNum(c.net), f.pdf ? "Var" : "", f.aciklama]); });
    name = csvAd("faturalar") + (S.fDonem ? "-" + S.fDonem : "") + ".csv";
  } else {
    rows = [["Tarih", "Tür", "Cari", "Tutar", "Yöntem", "Proje", "Açıklama"]];
    S.data.hareketler.slice().sort((a, b) => (a.tarih || "").localeCompare(b.tarih || "")).forEach(x => rows.push([xd(x.tarih), x.tur === "tahsilat" ? "Tahsilat" : "Ödeme", cariAd(x.cariId), csvNum(x.tutar), x.yontem, x.projeId ? (proje(x.projeId) || {}).ad : "", x.aciklama]));
    name = csvAd("odeme-tahsilat.csv");
  }
  saveCsv(rows, name, kind === "fatura" ? "Faturalar" : "Ödeme - Tahsilat");
}

/* ---------- vade ---------- */
function gunEkle(d, n) { const x = new Date(d + "T00:00:00"); x.setDate(x.getDate() + n); return x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0"); }
function gunFark(d) { return Math.round((new Date(d + "T00:00:00") - new Date(today() + "T00:00:00")) / 86400000); }
function cariVade(id) { const c = cari(id); return c ? Math.max(0, parseInt(c.vadeGun, 10) || 0) : 0; }
/** Faturanın vadesi: faturada girilmişse o, yoksa cari kartındaki vade gününe göre. */
function vadeF(f) { if (f.vade) return f.vade; const g = cariVade(f.cariId); return g > 0 && f.tarih ? gunEkle(f.tarih, g) : ""; }
function uyariGun() { const x = parseInt(S.ay && S.ay.vade_uyari_gun, 10); return isNaN(x) ? 7 : x; }
function vadeListe() {
  const ug = uyariGun(), out = [];
  S.data.faturalar.forEach(f => { const v = vadeF(f); if (!v) return; const k = kalanF(f); if (k <= 0.004) return; const g = gunFark(v); if (g <= ug) out.push({ f, vade: v, gun: g, kalan: k }); });
  return out.sort((a, b) => a.gun - b.gun);
}
function vadeEtiket(g) { return g < 0 ? -g + " gün gecikti" : g === 0 ? "vadesi bugün" : g + " gün kaldı"; }
function vadeHtml(f) {
  const v = vadeF(f); if (!v) return "";
  if (kalanF(f) <= 0.004) return '<div class="small muted">Vade ' + fd(v) + "</div>";
  const g = gunFark(v), ug = uyariGun();
  return '<div class="small vade ' + (g < 0 ? "gec" : g <= ug ? "yak" : "muted") + '">Vade ' + fd(v) + (g <= ug ? " · " + vadeEtiket(g) : "") + "</div>";
}
function updVadeHint() {
  const el = document.getElementById("m-vade-hint"); if (!el) return;
  const g = cariVade(v("m-cari")), t = v("m-tarih");
  el.textContent = v("m-vade") ? "" : g > 0 ? "Boş bırakılırsa cari kartındaki vade: " + g + " gün" + (t ? " → " + fd(gunEkle(t, g)) : "") : "Cari kartında vade yok; isterseniz tarih girin.";
}

/* ---------- personel ↔ müşteri faturası eşleşmesi ---------- */
function musteriFaturalari(pid, donem) { return S.data.faturalar.filter(f => f.tur === "kesilen" && f.donem === donem && faturaPersonelleri(f).some(x => x.pid === pid)); }
/** Personelin gelen faturası için müşteriden tahsilat durumu: tahsil / kismi / acik / kesilmedi */
function musteriDurumu(g) {
  const M = musteriFaturalari(g.cariId, g.donem);
  if (!M.length) return { d: "kesilmedi", M };
  const ds = M.map(durumF);
  return { d: ds.every(x => x === "odendi") ? "tahsil" : ds.some(x => x !== "acik") ? "kismi" : "acik", M };
}
const MD_CHIP = { tahsil: '<span class="chip odendi">Müşteri ödedi</span>', kismi: '<span class="chip kismi">Müşteri kısmi ödedi</span>', acik: '<span class="chip acik">Müşteri ödemedi</span>', kesilmedi: '<span class="chip mute">Müşteriye kesilmedi</span>' };
function odenecekler() {
  return S.data.faturalar.filter(f => f.tur === "gelen" && (cari(f.cariId) || {}).tip === "personel" && kalanF(f) > 0.004)
    .map(f => Object.assign({ f, kalan: kalanF(f) }, musteriDurumu(f)))
    .sort((a, b) => cariAd(a.f.cariId).localeCompare(cariAd(b.f.cariId), "tr") || (a.f.tarih || "").localeCompare(b.f.tarih || ""));
}

/* ---------- Özet: yapılacaklar ---------- */
function vadeAktif() { const g = yapGizli(); return vadeListe().filter(x => !g.has("vade:" + x.f.id + ":" + x.vade)); }
function yapGizli() { try { const x = JSON.parse((S.ay && S.ay.yap_gizli) || "[]"); return new Set(Array.isArray(x) ? x : []); } catch (e) { return new Set(); } }
function yapGrup(key, baslik, items, gizli) {
  items = items.filter(x => !gizli.has(x.k)); if (!items.length) return { h: "", n: 0 };
  const acik = S.yapAcik[key], gos = acik ? items : items.slice(0, 5);
  return { n: items.length, h: '<div class="yap-grup"><h3>' + baslik + ' <span class="cnt">' + items.length + "</span></h3><ul>" + gos.map(x => x.h).join("") + "</ul>" +
    (items.length > 5 ? '<button class="linkbtn" data-yap="' + key + '">' + (acik ? "Daha az göster" : "+" + (items.length - 5) + " tane daha") + "</button>" : "") + "</div>" };
}
function yapSatir(k, ana, alt, btns, cls) {
  return { k, h: '<li' + (cls ? ' class="' + cls.trim() + '"' : "") + '><div><b>' + ana + "</b>" + (alt ? '<div class="small muted">' + alt + "</div>" : "") + '</div><div class="yap-btn">' + btns +
    (S.canWrite ? '<button class="btn ghost sm yap-sil" data-yapsil="' + esc(k) + '" title="Listeden kaldır" aria-label="Listeden kaldır">✕</button>' : "") + "</div></li>" };
}
function yapilacaklar(d) {
  const per = S.data.cariler.filter(c => c.tip === "personel" && c.durum !== "pasif"), W = S.canWrite, gizli = yapGizli();
  const vl = vadeListe(), tah = vl.filter(x => x.f.tur === "kesilen"), ode = vl.filter(x => x.f.tur === "gelen");
  const vs = x => yapSatir("vade:" + x.f.id + ":" + x.vade, esc(cariAd(x.f.cariId)) + ' <span class="muted">· ' + esc(x.f.no || fd(x.f.tarih)) + "</span>", '<span class="vade ' + (x.gun < 0 ? "gec" : "yak") + '">' + vadeEtiket(x.gun) + "</span> · vade " + fd(x.vade) + " · kalan " + tl(x.kalan),
    '<button class="btn sm" data-gitfat="' + x.f.id + '">Aç</button>' + (W ? '<button class="btn sm primary" data-act="pay-fatura" data-id="' + x.f.id + '">' + (x.f.tur === "gelen" ? "Öde" : "Tahsilat gir") + "</button>" : ""), gecSinif(x.f));
  const gelmeyen = per.filter(p => !S.data.faturalar.some(f => f.tur === "gelen" && f.cariId === p.id && f.donem === d));
  const kesilmeyen = per.filter(p => p.musteriId && !musteriFaturalari(p.id, d).length);
  const hazir = odenecekler().filter(x => x.d === "tahsil");
  const G = [
    yapGrup("tah", "Vadesi geçen / yaklaşan tahsilatlar", tah.map(vs), gizli),
    yapGrup("ode", "Vadesi geçen / yaklaşan personel ödemeleri", ode.map(vs), gizli),
    yapGrup("hazir", "Müşterisi ödedi, personel ödenmedi", hazir.map(x => yapSatir("hazir:" + x.f.id, esc(cariAd(x.f.cariId)) + ' <span class="muted">· ' + esc(x.f.no || fd(x.f.tarih)) + "</span>", ymLabel(x.f.donem) + " · kalan " + tl(x.kalan), W ? '<button class="btn sm primary" data-act="pay-fatura" data-id="' + x.f.id + '">Öde</button>' : "")), gizli),
    yapGrup("gelmeyen", ymLabel(d) + " · faturası gelmeyen personel", gelmeyen.map(p => yapSatir("gel:" + p.id + ":" + d, esc(p.ad), p.musteriId ? esc(cariAd(p.musteriId)) : "", W ? '<button class="btn sm" data-act="new-fatura" data-cari="' + p.id + '" data-fdonem="' + d + '">Fatura gir</button>' : "")), gizli),
    yapGrup("kesilmeyen", ymLabel(d) + " · müşteriye fatura kesilmemiş personel", kesilmeyen.map(p => yapSatir("kes:" + p.id + ":" + d, esc(p.ad), "→ " + esc(cariAd(p.musteriId)), W ? '<button class="btn sm" data-act="new-fatura" data-cari="' + p.musteriId + '" data-personel="' + p.id + '" data-fdonem="' + d + '">Fatura kes</button>' : "")), gizli),
  ];
  if (W) {
    const sy = S.ay && S.ay.son_yedek, gun = sy ? -gunFark(sy.slice(0, 10)) : null;
    if (!sy || gun > 30) G.push(yapGrup("yedek", "Yedek", [yapSatir("yedek:" + (sy || "yok"), sy ? "Son yedek " + gun + " gün önce alındı" : "Henüz yedek alınmadı", "Veritabanı ve fatura belgelerini tek dosyada bilgisayarınıza indirin.", '<button class="btn sm primary" data-act="yedek">Yedek indir</button>')], gizli));
  }
  const n = G.reduce((t, g) => t + g.n, 0), h = G.map(g => g.h).join(""), kapali = S.yapKapali;
  return '<div class="panel yap' + (kapali ? " kapali" : "") + '"><div class="panel-head"><button class="yap-bas" data-act="yap-ac" aria-expanded="' + !kapali + '"><span class="caret" aria-hidden="true">▸</span><h2>Yapılacaklar</h2>' + (n ? '<span class="cnt uyari">' + n + "</span>" : "") + '</button><span class="small muted">' + ymLabel(d) + " dönemi · vade uyarısı " + uyariGun() + " gün önceden" +
    (W && gizli.size ? ' · <button class="linkbtn" data-act="yap-geri">Kaldırılanları geri getir (' + gizli.size + ")</button>" : "") + "</span></div>" +
    (kapali ? "" : h ? '<div class="yap-gruplar">' + h + "</div>" : '<div class="empty small">Bekleyen iş yok.</div>') + "</div>";
}
async function yapGizle(k) {
  const g = yapGizli(); if (k) g.add(k); else g.clear();
  const eski = S.ay.yap_gizli; S.ay.yap_gizli = JSON.stringify([...g].slice(-500)); render();
  try { const j = await api("yap_gizle", { body: { liste: [...g].slice(-500) } }); S.ay.yap_gizli = j.yap_gizli; }
  catch (e) { S.ay.yap_gizli = eski; render(); toast(e.message); }
}

/* ---------- Personel ödemeleri: müşteri ödedi → personeli öde ---------- */
function vOdenecek() {
  const all = odenecekler(), f = S.oFiltre || (all.some(x => x.d === "tahsil") ? "tahsil" : "tum");
  const list = f === "tahsil" ? all.filter(x => x.d === "tahsil") : f === "bekleyen" ? all.filter(x => x.d !== "tahsil") : all;
  const ids = new Set(all.map(x => x.f.id)); [...S.selOde].forEach(x => { if (!ids.has(x)) S.selOde.delete(x); });
  const top = d => r2(all.filter(x => !d || d.includes(x.d)).reduce((t, x) => t + x.kalan, 0));
  let h = printHead("Personel ödemeleri") + '<div class="top"><div><h1>Personel ödemeleri</h1><div class="sub">Personelin ödenmemiş faturaları ve aynı dönemde müşterinin o personel için kesilen faturayı ödeyip ödemediği</div></div><div class="actions"><button class="btn" data-act="print">Yazdır</button></div></div>';
  h += '<div class="kpis">' + kpi("Ödenebilir", tl(top(["tahsil"])), all.filter(x => x.d === "tahsil").length + " fatura · müşterisi ödedi") + kpi("Müşteri ödemesi bekleniyor", tl(top(["acik", "kismi"])), all.filter(x => x.d === "acik" || x.d === "kismi").length + " fatura") + kpi("Müşteriye kesilmemiş", tl(top(["kesilmedi"])), all.filter(x => x.d === "kesilmedi").length + " fatura") + kpi("Toplam personel borcu", tl(top()), all.length + " açık fatura") + "</div>";
  h += '<div class="filters"><div class="seg" role="group" aria-label="Filtre">' + [["tahsil", "Müşterisi ödeyenler"], ["bekleyen", "Müşteri ödemesi bekleyenler"], ["tum", "Tümü"]].map(([k, l]) => '<button data-ofiltre="' + k + '" aria-pressed="' + (f === k) + '">' + l + "</button>").join("") + "</div></div>";
  if (!list.length) return h + '<div class="panel"><div class="empty"><strong>' + (all.length ? "Bu filtrede fatura yok" : "Ödenmemiş personel faturası yok") + "</strong>" + (all.length ? "Diğer filtreye bakın." : "") + "</div></div>";
  const sel = S.canWrite, sec = all.filter(x => S.selOde.has(x.f.id)), secT = r2(sec.reduce((t, x) => t + x.kalan, 0));
  if (sel && sec.length) h += '<div class="banner selbar"><span><b>' + sec.length + " fatura seçildi</b> · " + new Set(sec.map(x => x.f.cariId)).size + " personel · toplam " + tl(secT) + '</span><span class="actions"><button class="btn" data-act="ode-temizle">Seçimi kaldır</button><button class="btn primary" data-act="ode-kaydet">Seçilenleri öde</button></span></div>';
  h += '<div class="panel"><div class="tw"><table><thead><tr>' + (sel ? '<th class="sel"><input type="checkbox" data-sel="ode-all" aria-label="Tümünü seç"' + (list.every(x => S.selOde.has(x.f.id)) ? " checked" : "") + "></th>" : "") + '<th>Personel</th><th>Fatura</th><th class="num">Kalan</th><th>Müşteri faturası</th><th>Durum</th></tr></thead><tbody>';
  let t = 0;
  list.forEach(x => {
    t += x.kalan; const on = S.selOde.has(x.f.id), p = cari(x.f.cariId) || {};
    const mf = x.M.map(m => { const op = fatOdemeListe(m.id), son = op.length ? op[op.length - 1].h.tarih : ""; return "<div>" + esc(m.no || fd(m.tarih)) + ' <span class="muted small">' + esc(cariAd(m.cariId)) + "</span>" + (son ? '<div class="small muted">Tahsilat ' + fd(son) + "</div>" : "") + "</div>"; }).join("");
    h += '<tr class="click' + gecSinif(x.f) + (on ? " selected" : "") + '" data-gitfat="' + x.f.id + '">' + (sel ? '<td class="sel"><input type="checkbox" data-sel="ode" value="' + x.f.id + '" aria-label="Seç"' + (on ? " checked" : "") + "></td>" : "") +
      "<td><b>" + esc(p.ad || "—") + "</b>" + (p.musteriId ? '<div class="small muted">' + esc(cariAd(p.musteriId)) + "</div>" : "") + "</td>" +
      "<td>" + esc(x.f.no || "—") + " " + pdfLink(x.f) + '<div class="small muted">' + ymLabel(x.f.donem) + " · " + fd(x.f.tarih) + "</div>" + vadeHtml(x.f) + "</td>" +
      '<td class="num"><b>' + tl(x.kalan) + "</b>" + (durumF(x.f) === "kismi" ? '<div class="small muted">fatura ' + tl(calcF(x.f).net) + "</div>" : "") + "</td><td>" + (mf || '<span class="muted">—</span>') + "</td><td>" + MD_CHIP[x.d] + "</td></tr>";
  });
  return h + '</tbody><tfoot><tr><td colspan="' + (sel ? 3 : 2) + '">' + list.length + ' fatura</td><td class="num">' + tl(t) + '</td><td colspan="2"></td></tr></tfoot></table></div></div>';
}
function odeModal() {
  const sec = odenecekler().filter(x => S.selOde.has(x.f.id)); if (!sec.length) return;
  const grup = {}; sec.forEach(x => (grup[x.f.cariId] = grup[x.f.cariId] || []).push(x));
  const rows = Object.entries(grup).map(([pid, xs]) => "<tr><td><b>" + esc(cariAd(pid)) + '</b><div class="small muted">' + xs.map(x => esc(x.f.no || fd(x.f.tarih))).join(", ") + '</div></td><td class="num">' + tl(xs.reduce((t, x) => t + x.kalan, 0)) + "</td></tr>").join("");
  document.getElementById("modal-root").innerHTML = '<div class="overlay" data-m="bg"><form class="modal" id="o-form" role="dialog" aria-modal="true" aria-label="Personel ödemesi" novalidate><div class="modal-head"><h2>Ödeme · ' + Object.keys(grup).length + ' personel</h2><button type="button" class="btn ghost" data-m="close" aria-label="Kapat">✕</button></div>' +
    '<div class="form"><label class="f">Ödeme tarihi<input type="date" id="o-tarih" value="' + today() + '"></label><label class="f">Yöntem<select id="o-yontem">' + odemeOpts("") + "</select></label></div>" +
    '<p class="small muted" style="margin:14px 0 6px">Her personel için tek ödeme kaydedilir ve seçili faturalarının kalan tutarlarına bağlanır.</p>' +
    '<div class="tw"><table><thead><tr><th>Personel</th><th class="num">Ödenecek</th></tr></thead><tbody>' + rows + '</tbody><tfoot><tr><td>Toplam</td><td class="num">' + tl(sec.reduce((t, x) => t + x.kalan, 0)) + "</td></tr></tfoot></table></div>" +
    '<div class="err" id="o-err" hidden></div><div class="modal-foot"><span></span><div class="r"><button type="button" class="btn" data-m="close">Vazgeç</button><button type="submit" class="btn primary" id="o-save">Ödemeleri kaydet</button></div></div></form></div>';
}
async function odeKaydet() {
  const err = document.getElementById("o-err"), btn = document.getElementById("o-save"); err.hidden = true;
  const tarih = v("o-tarih"), yontem = v("o-yontem"); if (!tarih) { err.textContent = "Ödeme tarihini girin."; err.hidden = false; return; }
  const sec = odenecekler().filter(x => S.selOde.has(x.f.id)), grup = {}; sec.forEach(x => (grup[x.f.cariId] = grup[x.f.cariId] || []).push(x));
  btn.disabled = true; btn.textContent = "Kaydediliyor…"; let ok = 0; const bad = [];
  for (const [pid, xs] of Object.entries(grup)) {
    const tutar = r2(xs.reduce((t, x) => t + x.kalan, 0));
    try {
      const j = await api("save", { q: "&t=hareketler", body: { tur: "odeme", cariId: pid, tarih, tutar, yontem, projeId: "", aciklama: "Ödenen faturalar: " + xs.map(x => x.f.no || fd(x.f.tarih)).join(", "), dagitim: xs.map(x => ({ faturaId: x.f.id, tutar: x.kalan })) } });
      upsert("hareketler", j.rec); setDagitim(j.rec.id, j.dagitim); xs.forEach(x => S.selOde.delete(x.f.id)); ok++;
    } catch (e) { bad.push(cariAd(pid) + ": " + e.message); }
  }
  render();
  if (!bad.length) { closeModal(); toast(ok + " personele ödeme kaydedildi"); return; }
  err.textContent = ok + " ödeme kaydedildi. Kaydedilemeyenler: " + bad.join(" · "); err.hidden = false; btn.disabled = false; btn.textContent = "Tekrar dene";
}
function gitFatura(id) {
  const f = S.data.faturalar.find(x => x.id === id); if (!f) return;
  S.detail = { type: "cari", id: f.cariId }; S.view = (cari(f.cariId) || {}).tip === "personel" ? "personel" : "musteri"; S.acikFat[f.id] = 1; render();
  const tr = document.querySelector('tr[data-fac="' + id + '"]');
  if (tr) { tr.scrollIntoView({ block: "center" }); tr.classList.add("flash"); setTimeout(() => tr.classList.remove("flash"), 1600); } else window.scrollTo(0, 0);
}

/* ---------- Excel (.xlsx) ---------- */
function xd(iso) { return iso ? { d: iso } : ""; }
function xmlEsc(s) { return String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, ""); }
function xlsxKol(i) { let s = ""; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }
/** sheets: [{ad, rows}] — ilk satır başlık. Hücre: sayı (para biçimi), {d:"YYYY-AA-GG"} tarih, {g:sayı} genel sayı, metin. */
async function xlsxBlob(sheets) {
  const JSZip = await loadJSZip(), z = new JSZip();
  const used = new Set();
  const adlar = sheets.map((s, i) => { let a = String(s.ad || "Sayfa" + (i + 1)).replace(/[\[\]:*?\/\\]/g, " ").slice(0, 31) || "Sayfa" + (i + 1); while (used.has(a)) a = a.slice(0, 28) + " " + i; used.add(a); return a; });
  z.file("[Content_Types].xml", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' + sheets.map((s, i) => '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join("") + "</Types>");
  z.file("_rels/.rels", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
  z.file("xl/workbook.xml", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + adlar.map((a, i) => '<sheet name="' + xmlEsc(a) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>').join("") + "</sheets></workbook>");
  z.file("xl/_rels/workbook.xml.rels", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + sheets.map((s, i) => '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>').join("") + '<Relationship Id="rId' + (sheets.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>');
  z.file("xl/styles.xml", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="dd.mm.yyyy"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE9EEEC"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>');
  const seri = iso => { const [y, m, d] = iso.split("-").map(Number); return (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000; };
  sheets.forEach((s, si) => {
    const gen = [];
    const rows = s.rows.map((r, ri) => "<row r=\"" + (ri + 1) + "\">" + r.map((c, ci) => {
      const ref = xlsxKol(ci) + (ri + 1); let w;
      if (c == null || c === "") return "";
      if (ri === 0) { w = String(c).length; gen[ci] = Math.max(gen[ci] || 0, w); return '<c r="' + ref + '" s="1" t="inlineStr"><is><t xml:space="preserve">' + xmlEsc(c) + "</t></is></c>"; }
      let x;
      if (typeof c === "number") { x = '<c r="' + ref + '" s="2"><v>' + r2(c) + "</v></c>"; w = 14; }
      else if (typeof c === "object" && c.d) { x = '<c r="' + ref + '" s="3"><v>' + seri(c.d) + "</v></c>"; w = 11; }
      else if (typeof c === "object" && "g" in c) { x = '<c r="' + ref + '"><v>' + (+c.g || 0) + "</v></c>"; w = 6; }
      else { const t = String(c); w = Math.min(60, t.length); x = '<c r="' + ref + '" t="inlineStr"><is><t xml:space="preserve">' + xmlEsc(t) + "</t></is></c>"; }
      gen[ci] = Math.max(gen[ci] || 0, w); return x;
    }).join("") + "</row>").join("");
    const nCol = Math.max(1, ...s.rows.map(r => r.length));
    z.file("xl/worksheets/sheet" + (si + 1) + ".xml", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>' +
      Array.from({ length: nCol }, (_, i) => '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + Math.min(62, Math.max(8, (gen[i] || 8) + 2)) + '" customWidth="1"/>').join("") + "</cols><sheetData>" + rows + "</sheetData>" +
      (s.rows.length > 1 ? '<autoFilter ref="A1:' + xlsxKol(nCol - 1) + s.rows.length + '"/>' : "") + "</worksheet>");
  });
  return z.generateAsync({ type: "blob", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
function indir(blob, name) { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500); }
async function excelIndir(sheets, name) { try { indir(await xlsxBlob(sheets), name); } catch (e) { toast("Excel oluşturulamadı: " + e.message); } }

/* ---------- Mali müşavir paketi ---------- */
function paketModal() {
  document.getElementById("modal-root").innerHTML = '<div class="overlay" data-m="bg"><form class="modal" id="p-form" role="dialog" aria-modal="true" aria-label="Mali müşavir paketi" novalidate><div class="modal-head"><h2>Mali müşavir paketi</h2><button type="button" class="btn ghost" data-m="close" aria-label="Kapat">✕</button></div>' +
    '<p class="small muted" style="margin:0 0 12px">Seçilen ayın fatura belgeleri (PDF / e-Fatura) ve Excel listesi tek zip dosyasında iner. Excel\'de kesilen, gelen faturalar ve ödeme/tahsilatlar ayrı sayfalardadır.</p>' +
    '<div class="form"><label class="f">Ay<input type="month" id="p-ay" value="' + ymShift(ymNow(), -1) + '" required></label><label class="f">Ayı neye göre seçelim<select id="p-gore"><option value="tarih">Fatura tarihine göre</option><option value="donem">Hizmet dönemine göre</option></select></label>' +
    '<label class="f full chk"><input type="checkbox" id="p-belge" checked> Fatura belgelerini (PDF / e-Fatura) ekle</label></div>' +
    '<div class="small muted" id="p-durum" style="margin-top:10px"></div><div class="err" id="p-err" hidden></div><div class="modal-foot"><span></span><div class="r"><button type="button" class="btn" data-m="close">Vazgeç</button><button type="submit" class="btn primary" id="p-save">Paketi indir</button></div></div></form></div>';
}
function dosyaAdi(s) { return String(s || "").normalize("NFC").replace(/[\\/:*?"<>|\x00-\x1F]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60).replace(/[. ]+$/, ""); }
function faturaSatirlari(list) {
  const rows = [["Tarih", "Fatura no", "Cari", "VKN/TCKN", "Dönem", "Vade", "Miktar", "Matrah", "KDV %", "KDV", "KDV dahil", "Tevkifat", "Stopaj", "Ödenecek / tahsil", "Ödenen", "Kalan", "Durum", "Açıklama"]];
  list.forEach(f => { const c = calcF(f), cr = cari(f.cariId) || {}, o = Math.min(odenenF(f.id), c.net); rows.push([xd(f.tarih), f.no, cr.ad, cr.vkn, f.donem ? ymLabel(f.donem) : "", xd(vadeF(f)), (x => x && !x.tahmin ? miktarYaz(x) : "")(miktarF(f)), c.matrah, { g: f.kdvOran }, c.kdv, c.brut, c.tevkif, c.stopaj, c.net, o, r2(c.net - o), { acik: "Açık", kismi: "Kısmi", odendi: f.tur === "gelen" ? "Ödendi" : "Tahsil edildi" }[durumF(f)], f.aciklama]); });
  if (list.length) { const T = k => r2(list.reduce((t, f) => t + calcF(f)[k], 0)); rows.push(["Toplam", list.length + " fatura", "", "", "", "", "", T("matrah"), "", T("kdv"), T("brut"), T("tevkif"), T("stopaj"), T("net"), "", "", "", ""]); }
  return rows;
}
async function paketIndir() {
  const ay = v("p-ay"), gore = v("p-gore"), belge = document.getElementById("p-belge").checked, err = document.getElementById("p-err"), dur = document.getElementById("p-durum"), btn = document.getElementById("p-save");
  err.hidden = true; if (!ay) { err.textContent = "Ay seçin."; err.hidden = false; return; }
  const fs = S.data.faturalar.filter(f => (gore === "donem" ? f.donem : (f.tarih || "").slice(0, 7)) === ay).sort((a, b) => (a.tarih || "").localeCompare(b.tarih || ""));
  const hs = S.data.hareketler.filter(x => (x.tarih || "").slice(0, 7) === ay).sort((a, b) => (a.tarih || "").localeCompare(b.tarih || ""));
  if (!fs.length && !hs.length) { err.textContent = ymLabel(ay) + " için fatura veya ödeme yok."; err.hidden = false; return; }
  btn.disabled = true;
  try {
    const JSZip = await loadJSZip(), z = new JSZip();
    const kes = fs.filter(f => f.tur === "kesilen"), gel = fs.filter(f => f.tur === "gelen");
    const hr = [["Tarih", "Tür", "Cari", "VKN/TCKN", "Tutar", "Yöntem", "Bağlı faturalar", "Açıklama"]];
    hs.forEach(x => { const cr = cari(x.cariId) || {}; hr.push([xd(x.tarih), x.tur === "tahsilat" ? "Tahsilat" : "Ödeme", cr.ad, cr.vkn, num(x.tutar), x.yontem, dagH(x.id).map(d => { const f = S.data.faturalar.find(y => y.id === d.faturaId); return f ? f.no || fd(f.tarih) : ""; }).filter(Boolean).join(", "), x.aciklama]); });
    dur.textContent = "Excel hazırlanıyor…";
    z.file(dosyaAdi(csvAd("fatura-listesi-" + ay)) + ".xlsx", await xlsxBlob([{ ad: "Kesilen faturalar", rows: faturaSatirlari(kes) }, { ad: "Gelen faturalar", rows: faturaSatirlari(gel) }, { ad: "Ödeme - Tahsilat", rows: hr }]));
    let n = 0, eksik = [];
    if (belge) {
      const bel = fs.filter(f => f.pdf);
      for (const f of bel) {
        dur.textContent = "Belgeler indiriliyor… " + (++n) + " / " + bel.length;
        try {
          const r = await fetch(pdfUrl(f.id, 1), { credentials: "same-origin" }); if (!r.ok) throw new Error("HTTP " + r.status);
          const ext = f.belgeTur || "pdf";
          z.file((f.tur === "kesilen" ? "Kesilen faturalar/" : "Gelen faturalar/") + f.tarih + "_" + dosyaAdi(f.no || "fatura-" + f.id) + "_" + dosyaAdi(cariAd(f.cariId)) + "." + ext, await r.blob());
        } catch (e) { eksik.push(f.no || fd(f.tarih)); }
      }
      const yok = fs.filter(f => !f.pdf); if (yok.length) eksik = eksik.concat(yok.map(f => (f.no || fd(f.tarih)) + " (belge eklenmemiş)"));
    }
    if (eksik.length) z.file("EKSIK-BELGELER.txt", "Bu faturaların belgesi pakette yok:\r\n" + eksik.join("\r\n"));
    dur.textContent = "Zip oluşturuluyor…";
    indir(await z.generateAsync({ type: "blob" }), csvAd("mali-musavir-" + ay) + ".zip");
    closeModal(); toast(ymLabel(ay) + " paketi indirildi · " + fs.length + " fatura, " + hs.length + " ödeme/tahsilat" + (eksik.length ? " · " + eksik.length + " belge eksik" : ""));
  } catch (e) { err.textContent = "Paket oluşturulamadı: " + e.message; err.hidden = false; btn.disabled = false; dur.textContent = ""; }
}

/* ---------- yedek ---------- */
async function yedekIndir(btn) {
  if (btn) { btn.disabled = true; btn.dataset.t = btn.textContent; btn.textContent = "Hazırlanıyor…"; }
  try {
    const r = await fetch("api.php?a=yedek", { credentials: "same-origin" });
    if (!r.ok || !/zip/.test(r.headers.get("Content-Type") || "")) { let m = "HTTP " + r.status; try { m = (await r.json()).error || m; } catch (e) {} throw new Error(m); }
    const cd = r.headers.get("Content-Disposition") || "", ad = (cd.match(/filename="([^"]+)"/) || [])[1] || "cari-yedek.zip";
    indir(await r.blob(), ad);
    const n = new Date(); S.ay.son_yedek = today() + " " + String(n.getHours()).padStart(2, "0") + ":" + String(n.getMinutes()).padStart(2, "0");
    toast("Yedek indirildi"); render();
  } catch (e) { toast("Yedek alınamadı: " + e.message); }
  if (btn && btn.isConnected) { btn.disabled = false; btn.textContent = btn.dataset.t; }
}

async function guncellemeYukle(file) {
  if (!/\.zip$/i.test(file.name)) return toast("Güncelleme dosyası .zip olmalı.");
  S.guncelleniyor = true; render();
  const f = new FormData(); f.append("paket", file, file.name);
  try {
    const j = await api("guncelle", { form: f });
    toast("Sürüm " + j.surum + " kuruldu (" + j.dosya + " dosya). Sayfa yenileniyor…");
    setTimeout(() => location.reload(), 1800);
  } catch (e) { S.guncelleniyor = false; render(); toast("Güncelleme kurulamadı: " + e.message); }
}

/* ---------- genel arama (Ctrl+K) ---------- */
function araAc() {
  let r = document.getElementById("ara-root");
  if (!r) { r = document.createElement("div"); r.id = "ara-root"; document.body.appendChild(r); }
  r.innerHTML = '<div class="overlay ara-ov" data-ara-bg="1"><div class="modal ara" role="dialog" aria-modal="true" aria-label="Ara"><div class="ara-giris">' + ic("ara") + '<input id="ara-q" type="search" autocomplete="off" placeholder="Personel, müşteri, fatura no, açıklama veya tutar yazın" aria-label="Ara"></div><div id="ara-list" class="ara-list" role="listbox"></div><div class="small muted ara-ipucu">↑ ↓ ile seçin · Enter ile açın · Esc ile kapatın</div></div></div>';
  S.ara = { q: "", sel: 0, items: [] }; araCiz(); document.getElementById("ara-q").focus();
}
function araKapat() { const r = document.getElementById("ara-root"); if (r) r.innerHTML = ""; S.ara = null; }
function araBul(q) {
  const out = [], fq = foldName(q), sayi = /\d/.test(q) ? num(q) : 0, para = /[\d.,]/.test(q) && sayi > 0;
  const tutarEs = x => para && Math.abs(r2(x) - r2(sayi)) < 0.01;
  if (!fq && !para) return out;
  S.data.cariler.forEach(c => { if ((fq && foldName([c.ad, c.vkn, c.eposta, c.telefon].join(" ")).includes(fq))) out.push({ tur: c.tip === "personel" ? "Personel" : "Müşteri", ana: c.ad, alt: [c.vkn, c.musteriId ? cariAd(c.musteriId) : "", "bakiye " + tl(Math.abs(bakiye(c.id))) + (bakiye(c.id) > 0 ? " (B)" : bakiye(c.id) < 0 ? " (A)" : "")].filter(Boolean).join(" · "), git: () => { S.detail = { type: "cari", id: c.id }; S.view = c.tip === "personel" ? "personel" : "musteri"; render(); window.scrollTo(0, 0); } }); });
  S.data.projeler.forEach(p => { if (fq && foldName(p.ad + " " + cariAd(p.musteriId)).includes(fq)) out.push({ tur: "Proje", ana: p.ad, alt: cariAd(p.musteriId), git: () => { S.detail = { type: "proje", id: p.id }; S.view = "proje"; render(); window.scrollTo(0, 0); } }); });
  const fat = S.data.faturalar.filter(f => { const c = calcF(f); return (fq && foldName([f.no, f.aciklama, cariAd(f.cariId)].join(" ")).includes(fq)) || tutarEs(c.net) || tutarEs(c.matrah) || tutarEs(c.brut); }).sort((a, b) => (b.tarih || "").localeCompare(a.tarih || ""));
  fat.slice(0, 15).forEach(f => out.push({ tur: f.tur === "kesilen" ? "Kesilen fatura" : "Gelen fatura", ana: (f.no || "Fatura") + " · " + cariAd(f.cariId), alt: fd(f.tarih) + " · " + tl(calcF(f).net) + " · " + { acik: "Açık", kismi: "Kısmi", odendi: f.tur === "gelen" ? "Ödendi" : "Tahsil edildi" }[durumF(f)], git: () => gitFatura(f.id) }));
  const har = S.data.hareketler.filter(x => (fq && foldName([x.aciklama, x.yontem, cariAd(x.cariId)].join(" ")).includes(fq) && !S.data.cariler.some(c => foldName(c.ad).includes(fq))) || tutarEs(num(x.tutar))).sort((a, b) => (b.tarih || "").localeCompare(a.tarih || ""));
  har.slice(0, 10).forEach(x => out.push({ tur: x.tur === "tahsilat" ? "Tahsilat" : "Ödeme", ana: cariAd(x.cariId) + " · " + tl(num(x.tutar)), alt: fd(x.tarih) + (x.aciklama ? " · " + x.aciklama : ""), git: () => openModal("hareket", x) }));
  return out.slice(0, 40);
}
function araCiz() {
  const A = S.ara, l = document.getElementById("ara-list"); if (!A || !l) return;
  A.items = araBul(A.q); if (A.sel >= A.items.length) A.sel = Math.max(0, A.items.length - 1);
  l.innerHTML = !A.q.trim() ? '<div class="empty small">Aramak için yazmaya başlayın. Tutar da yazabilirsiniz, ör. 86.700</div>' : !A.items.length ? '<div class="empty small">Sonuç yok.</div>' :
    A.items.map((x, i) => '<button type="button" class="ara-item' + (i === A.sel ? " on" : "") + '" data-ara-i="' + i + '" role="option" aria-selected="' + (i === A.sel) + '"><span class="chip mute">' + esc(x.tur) + "</span><span><b>" + esc(x.ana) + '</b><span class="small muted">' + esc(x.alt) + "</span></span></button>").join("");
  const on = l.querySelector(".on"); if (on) on.scrollIntoView({ block: "nearest" });
}
function araSec(i) { const x = S.ara && S.ara.items[i]; if (!x) return; araKapat(); closeModal(); x.git(); }

/* ---------- tema ---------- */
function temaSimdi() { return document.documentElement.getAttribute("data-theme") || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"); }
function temaDegistir() { const t = temaSimdi() === "dark" ? "light" : "dark"; document.documentElement.setAttribute("data-theme", t); try { localStorage.setItem("cari-tema", t); } catch (e) {} render(); }
function temaBtn() { const d = temaSimdi() === "dark"; return '<button class="btn ghost sm tema-btn" data-act="tema" title="' + (d ? "Açık temaya geç" : "Koyu temaya geç") + '" aria-label="' + (d ? "Açık temaya geç" : "Koyu temaya geç") + '">' + ic(d ? "gunes" : "ay") + "</button>"; }

/* ---------- her yere sürükle-bırak ---------- */
function dosyaSurukleniyor(e) { return (S.canWrite || S.personel) && e.dataTransfer && [...(e.dataTransfer.types || [])].includes("Files"); }
let surT;
function surukleGoster(on) { document.body.classList.toggle("surukle", on); }

/* ---------- olaylar ---------- */
document.addEventListener("click", e => {
  if (e.target.closest("[data-stop]")) return; // tablo satırındaki PDF bağlantısı
  const selCell = e.target.closest("td.sel,th.sel");
  if (selCell) { if (e.target === selCell) { const cb = selCell.querySelector("input"); if (cb) { cb.checked = !cb.checked; cb.dispatchEvent(new Event("change", { bubbles: true })); } } return; }
  const tx = e.target.closest("[data-imp-text]"); if (tx) { e.preventDefault(); textModal(S.imp[+tx.dataset.impText]); return; }
  const vw = e.target.closest("[data-imp-view]"); if (vw) { e.preventDefault(); const r = S.imp[+vw.dataset.impView]; if (r) window.open(URL.createObjectURL(r.file), "_blank"); return; }
  if (e.target.closest("[data-ara-bg]") && !e.target.closest(".ara")) { araKapat(); return; }
  const ai = e.target.closest("[data-ara-i]"); if (ai) { araSec(+ai.dataset.araI); return; }
  const t = e.target.closest("button,tr[data-open],tr[data-edit],tr[data-user],tr[data-racik],tr[data-fac],tr[data-gitfat],tr[data-tk],[data-m],a[data-act]"); if (!t) return;
  if (t.dataset.tkCikti) { const [tur, id] = t.dataset.tkCikti.split(":"); tkCikti(tur, id); return; }
  if (t.dataset.tk) { tkAc(t.dataset.tk); return; }
  if (t.dataset.tkfiltre) { S.tkFiltre = t.dataset.tkfiltre; render(); return; }
  if (t.dataset.tkKsil) { tkOku(); S.tk.kalemler.splice(+t.dataset.tkKsil, 1); S.tkDegisti = true; render(); return; }
  if (t.dataset.tkGecer) { tkOku(); const d = new Date((S.tk.tarih || today()) + "T12:00:00"); d.setDate(d.getDate() + +t.dataset.tkGecer); S.tk.gecerlilik = d.toISOString().slice(0, 10); S.tkDegisti = true; render(); return; }
  if (t.dataset.gitfat) { gitFatura(t.dataset.gitfat); return; }
  if (t.dataset.sil) { const [k, id] = t.dataset.sil.split(":"); const rec = S.data[k === "fatura" ? "faturalar" : "hareketler"].find(x => x.id === id); if (rec) { openModal(k, rec); rerenderModal(M => { M.confirmDel = true; }); } return; }
  if (t.dataset.belgeSil) { belgeSil(t.dataset.belgeSil); return; }
  if (t.dataset.notSil) { notSil(t.dataset.notSil); return; }
  if (t.dataset.cihazSil) { api("cihaz_sil", { body: { id: t.dataset.cihazSil } }).then(() => { toast("Cihaz kaldırıldı"); loadCihazlar(); }).catch(er => toast(er.message)); return; }
  if (t.dataset.pSil) { portalSil(t.dataset.pSil); return; }
  if (t.dataset.yapsil) { yapGizle(t.dataset.yapsil); return; }
  if (t.dataset.yap) { S.yapAcik[t.dataset.yap] = !S.yapAcik[t.dataset.yap]; render(); return; }
  if (t.dataset.ofiltre) { S.oFiltre = t.dataset.ofiltre; render(); return; }
  if (t.tagName === "A" && t.dataset.act) e.preventDefault();
  if (t.dataset.nav) { araKapat(); S.view = t.dataset.nav; S.detail = null; if (S.view === "ayar") loadAyar(); render(); window.scrollTo(0, 0); return; }
  if (t.dataset.open) { S.detail = { type: "cari", id: t.dataset.open }; S.view = (cari(t.dataset.open) || {}).tip === "personel" ? "personel" : "musteri"; render(); window.scrollTo(0, 0); return; }
  if (t.dataset.proje) { S.detail = { type: "proje", id: t.dataset.proje }; S.view = "proje"; render(); window.scrollTo(0, 0); return; }
  if (t.dataset.edit) { const [k, id] = t.dataset.edit.split(":"); const rec = S.data[k === "fatura" ? "faturalar" : "hareketler"].find(x => x.id === id); if (rec) openModal(k, rec); return; }
  if (t.dataset.fac) { if (S.acikFat[t.dataset.fac]) delete S.acikFat[t.dataset.fac]; else S.acikFat[t.dataset.fac] = 1; render(); return; }
  if (t.dataset.user) { userModal((S.users || []).find(u => String(u.id) === t.dataset.user)); return; }
  if (t.dataset.donem) { S.donem = ymShift(S.donem, +t.dataset.donem); render(); return; }
  if (t.dataset.ftur) { S.fTur = t.dataset.ftur; render(); return; }
  if (t.dataset.fdurum) { S.fDurum = t.dataset.fdurum; render(); return; }
  if (t.dataset.rtip) { S.rTip = t.dataset.rtip; S.rAcik = {}; render(); return; }
  if (t.dataset.racik) { S.rAcik[t.dataset.racik] = !S.rAcik[t.dataset.racik]; render(); return; }
  if (t.dataset.raralik) { const y = new Date().getFullYear(), a = t.dataset.raralik, m = ymNow();
    if (a === "ay") { S.rBas = m + "-01"; S.rBit = m + "-31"; } else if (a === "yil") { S.rBas = y + "-01-01"; S.rBit = y + "-12-31"; } else if (a === "gyil") { S.rBas = (y - 1) + "-01-01"; S.rBit = (y - 1) + "-12-31"; } else { S.rBas = ""; S.rBit = ""; }
    render(); return; }
  if (t.dataset.htur) { S.hTur = t.dataset.htur; render(); return; }
  if (t.dataset.mtur || t.dataset.mhtur) {
    const tur = t.dataset.mtur || t.dataset.mhtur, st = snapshotForm();
    S.modal.preset = Object.assign({}, S.modal.preset, { tur, cariId: "", dag: null }); if (S.modal.kind === "hareket") { S.modal.dag = {}; S.modal.dagManual = false; }
    if (S.modal.rec) S.modal.rec = Object.assign({}, S.modal.rec, { tur, cariId: "", personelId: "" });
    renderModal(); delete st["m-cari"]; delete st["m-personel"]; delete st["m-proje"]; restore(st); return;
  }
  if (t.id === "u-del") { if (t.dataset.confirm) { api("user_delete", { body: { id: t.dataset.id } }).then(() => { closeModal(); toast("Kullanıcı silindi"); loadAyar(); }).catch(er => toast(er.message)); } else { t.dataset.confirm = "1"; t.textContent = "Silmek için tekrar tıklayın"; } return; }
  if (t.id === "t-copy") { const ta = document.getElementById("t-text"); (navigator.clipboard ? navigator.clipboard.writeText(ta.value) : Promise.reject()).then(() => toast("Kopyalandı")).catch(() => { ta.select(); document.execCommand("copy"); toast("Kopyalandı"); }); return; }
  if (t.id === "logout") { api("logout", { method: "POST" }).finally(() => location.reload()); return; }
  const a = t.dataset.act;
  if (a === "new-fatura") openModal("fatura", null, { cariId: t.dataset.cari, projeId: t.dataset.proje, personelId: t.dataset.personel, donem: t.dataset.fdonem, tur: t.dataset.personel ? "kesilen" : undefined });
  else if (a === "ara") araAc();
  else if (a === "daha") dahaAc();
  else if (a === "kur" && kurIstem) { kurIstem.prompt(); kurIstem.userChoice.finally(() => { kurIstem = null; render(); }); }
  else if (a === "kur-gizle") { try { localStorage.setItem("cari-kur-gizle", "1"); } catch (e) {} render(); }
  else if (a === "yap-ac") { S.yapKapali = !S.yapKapali; try { localStorage.setItem("cari-yap-kapali", S.yapKapali ? "1" : "0"); } catch (e) {} render(); }
  else if (a === "yap-geri") yapGizle(null);
  else if (a === "tema") { araKapat(); temaDegistir(); }
  else if (a === "yedek") yedekIndir(t);
  else if (a === "paket") paketModal();
  else if (a === "ode-temizle") { S.selOde.clear(); render(); }
  else if (a === "ode-kaydet") odeModal();
  else if (a === "new-hareket") openModal("hareket", null, { cariId: t.dataset.cari, projeId: t.dataset.proje });
  else if (a === "new-cari") openModal("cari", null, { tip: t.dataset.tip });
  else if (a === "edit-cari") openModal("cari", cari(t.dataset.id));
  else if (a === "new-proje") openModal("proje");
  else if (a === "edit-proje") openModal("proje", proje(t.dataset.id));
  else if (a === "tk-yeni") { let pr = {}; try { pr = JSON.parse(t.dataset.tkPreset || "{}"); } catch (er) {} S.tkElle = false; tkAc("", pr); }
  else if (a === "tk-kaydet") tkKaydet();
  else if (a === "tk-kalem") { tkOku(); const son = S.tk.kalemler[S.tk.kalemler.length - 1] || {}; S.tk.kalemler.push({ miktar: "", birim: son.birim || "gün", aciklama: "", fiyat: son.fiyat || "" }); S.tkDegisti = true; render(); const r = document.querySelectorAll(".tk-k[data-i]"); const i = r[r.length - 1] && r[r.length - 1].querySelector("input"); if (i) i.focus(); }
  else if (a === "tk-kopya") { tkOku(); const k = JSON.parse(JSON.stringify(S.tk)); Object.assign(k, { id: "", no: "", tarih: today(), gecerlilik: "", onay: "", durum: "taslak", hazirlayan: (S.me && S.me.ad) || k.hazirlayan }); S.tk = k; S.tkDegisti = true; S.detail = { type: "teklif", id: "" }; render(); window.scrollTo(0, 0); toast("Kopya oluşturuldu; kaydedince yeni numara alır"); }
  else if (a === "tk-sil") { S.tkSilOnay = true; render(); }
  else if (a === "tk-sil-vazgec") { S.tkSilOnay = false; render(); }
  else if (a === "tk-sil-evet") { const id = S.tk.id; api("teklif_sil", { body: { id } }).then(() => { S.data.teklifler = S.data.teklifler.filter(x => x.id !== id); S.tk = null; S.detail = null; S.view = "teklif"; render(); toast("Teklif silindi"); }).catch(er => toast(er.message)); }
  else if (a === "tk-mus-elle") { tkOku(); S.tkElle = true; S.tk.musteriAd = S.tk.musteriAd || ""; S.tk.musteriId = ""; render(); const i = document.getElementById("tk-musad"); if (i) i.focus(); }
  else if (a === "tk-mus-liste") { tkOku(); S.tkElle = false; S.tk.musteriAd = ""; render(); }
  else if (a === "clr-donem") { S.fDonem = ""; render(); }
  else if (a === "csv-fatura") csv("fatura"); else if (a === "csv-hareket") csv("hareket");
  else if (a === "print") window.print();
  else if (a === "csv-rapor") raporCsv();
  else if (a === "csv-kdv") kdvExcel();
  else if (a === "cihaz-hepsi") api("cihaz_sil", { body: { id: 0 } }).then(() => { toast("Tüm hatırlanan cihazlardan çıkış yapıldı"); loadCihazlar(); }).catch(er => toast(er.message));
  else if (a === "mutabakat") mutabakatModal(t.dataset.id);
  else if (a === "p-yeni") { S.pForm = S.pForm || {}; render(); pfHesap(); window.scrollTo(0, 0); }
  else if (a === "p-iptal") { S.pForm = null; render(); }
  else if (a === "logo-sil") { api("logo_sil", { method: "POST" }).then(j => { ayarUygula(j.ayarlar); toast("Logo kaldırıldı"); }).catch(er => toast(er.message)); }
  else if (a === "csv-agrapor") agRaporCsv();
  else if (a === "acik-doldur") aciklamalariDoldur();
  else if (a === "acik-kapat") { S.acikSonuc = null; render(); }
  else if (a === "bos-toggle") { S.bosAcik = !S.bosAcik; render(); }
  else if (a === "fat-ac") { const cid = S.detail && S.detail.id; S.data.faturalar.filter(f => f.cariId === cid).forEach(f => { S.acikFat[f.id] = 1; }); render(); }
  else if (a === "fat-kapat") { S.acikFat = {}; render(); }
  else if (a === "auto-match") autoMatch(t.dataset.id);
  else if (a === "pay-fatura") { const f = S.data.faturalar.find(x => x.id === t.dataset.id); if (f) { const k = kalanF(f); openModal("hareket", null, { cariId: f.cariId, tur: f.tur === "gelen" ? "odeme" : "tahsilat", dag: { [f.id]: k } }); document.getElementById("m-tutar").value = nf.format(k); document.getElementById("m-acik").value = (f.tur === "gelen" ? "Fatura ödemesi: " : "Fatura tahsilatı: ") + (f.no || fd(f.tarih)); updDag(); } }
  else if (a === "logout") { api("logout", { method: "POST" }).finally(() => location.reload()); }
  else if (a === "sel-clear") { S.selPer.clear(); render(); }
  else if (a === "bulk-pay") bulkModal();
  else if (a === "selfat-clear") { S.selFat.clear(); render(); }
  else if (a === "selfat-pay") payInvoices();
  else if (a === "new-user") userModal(null);
  else if (a === "imp-save") saveImports();
  else if (a === "imp-clear") { if (!S.impBusy) { S.imp = []; render(); } }
  else if (a === "imp-clear-ok") { S.imp = S.imp.filter(r => r.st !== "ok"); render(); }
  else if (a === "imp-del") { S.imp.splice(+t.dataset.row, 1); render(); }
  else if (a === "imp-new-cari") { const r = S.imp[+t.dataset.row]; openModal("cari", null, { tip: r.tur === "gelen" ? "personel" : "musteri", vkn: r.vknHint, ad: r.adHint ? r.adHint.toLocaleLowerCase("tr").replace(/(^|\s)\S/g, x => x.toLocaleUpperCase("tr")) : "" }); }
  const m = t.dataset.m;
  if (m === "close" || (m === "bg" && e.target === t)) closeModal();
  else if (m === "del") rerenderModal(M => { M.confirmDel = true; });
  else if (m === "del-no") rerenderModal(M => { M.confirmDel = false; });
  else if (m === "del-yes") deleteRec();
  else if (m === "pdf-unpick") rerenderModal(M => { M.file = null; });
  else if (m === "pdf-del") pdfDelete();
  else if (m === "dag-auto") { S.modal.dagManual = false; updDag(); S.modal.dagManual = true; }
  else if (m === "dag-clear") { S.modal.dag = {}; S.modal.dagManual = true; updDag(); }
});
document.addEventListener("submit", async e => {
  e.preventDefault();
  if (e.target.classList.contains("not-form")) { const ta = e.target.querySelector("textarea"); notEkle(e.target.dataset.notSahip, ta.value); return; }
  if (e.target.id === "m-form") saveModal();
  else if (e.target.id === "firma-form") firmaKaydet();
  else if (e.target.id === "b-form") saveBulk();
  else if (e.target.id === "o-form") odeKaydet();
  else if (e.target.id === "mt-form") mutabakatAc(e.target.dataset.id);
  else if (e.target.id === "pf-form") portalGonder();
  else if (e.target.id === "tk-form" && S.canWrite) tkKaydet();
  else if (e.target.id === "p-form") paketIndir();
  else if (e.target.id === "pw-form") {
    if (document.getElementById("pw-new2") && v("pw-new") !== v("pw-new2")) { toast("Yeni şifreler aynı değil"); return; }
    try { await api("password", { body: { eski: v("pw-old"), yeni: v("pw-new") } }); e.target.reset(); toast("Şifreniz değiştirildi"); if (S.sifreZorunlu) { location.reload(); } } catch (er) { toast(er.message); }
  } else if (e.target.id === "u-form") {
    const err = document.getElementById("u-err"); err.hidden = true;
    try { await api("user_save", { body: { id: v("u-id"), kullanici: v("u-k").trim(), ad: v("u-ad").trim(), rol: v("u-rol"), cariId: v("u-rol") === "admin" ? "" : v("u-cari"), sifre: v("u-p"), sifreDegis: !!(document.getElementById("u-degis") || {}).checked } }); closeModal(); toast("Kullanıcı kaydedildi"); loadAyar(); }
    catch (er) { err.textContent = er.message; err.hidden = false; }
  }
});
document.addEventListener("keydown", e => {
  if (!S.ara && e.key === "Escape" && document.getElementById("ara-root") && document.getElementById("ara-root").innerHTML) { araKapat(); return; }
  if (S.ara) {
    const A = S.ara;
    if (e.key === "Escape") { e.preventDefault(); araKapat(); return; }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); A.sel = Math.max(0, Math.min(A.items.length - 1, A.sel + (e.key === "ArrowDown" ? 1 : -1))); araCiz(); return; }
    if (e.key === "Enter") { e.preventDefault(); araSec(A.sel); return; }
    return;
  }
  const yaz = e.target.closest && e.target.closest("input,textarea,select,[contenteditable]");
  if (S.loaded && ((e.key === "k" || e.key === "K") && (e.ctrlKey || e.metaKey) || (e.key === "/" && !yaz && !document.getElementById("modal-root").innerHTML))) { e.preventDefault(); araAc(); return; }
  if (e.key === "Escape" && document.getElementById("modal-root").innerHTML) closeModal();
});
let qT;
document.addEventListener("input", e => {
  const id = e.target.id;
  if (id === "u-rol") { const uy = document.getElementById("u-rol-uyari"), uc = document.getElementById("u-cari"); if (uc && e.target.value !== "personel") uc.value = ""; if (uy) uy.hidden = e.target.value !== "okur"; if (e.target.value === "personel") personelDoldur(); }
  if (id === "u-cari") {
    const r = document.getElementById("u-rol"), uy = document.getElementById("u-rol-uyari");
    if (e.target.value && r) { r.value = "personel"; if (uy) uy.hidden = true; }
    else if (!e.target.value && r && r.value === "personel") { r.value = "okur"; if (uy) uy.hidden = false; }
    personelDoldur();
  }
  if (id === "pf-gun" && S.pk) { const g = num(e.target.value), m = document.getElementById("pf-matrah"); if (g > 0 && m) m.value = nf.format(r2(g * num(S.pk.aylikAlis))); if (S.pForm) S.pForm.gun = e.target.value; pfHesap(); return; }
  if (id === "pf-matrah" || id === "pf-kdv") { pfHesap(); return; }
  if (id === "ara-q" && S.ara) { S.ara.q = e.target.value; S.ara.sel = 0; araCiz(); return; }
  if (["m-tarih", "m-vade"].includes(id)) updVadeHint();
  if (["m-matrah", "m-kdv", "m-tev", "m-stop"].includes(id)) updCalc();
  if (id === "m-miktar" || id === "m-birim") miktarMatrah();
  if (["m-satis", "m-alis", "m-agkdv"].includes(id)) updAg();
  if (id === "m-acik" && S.modal && S.modal.kind === "fatura") { clearTimeout(S.acikT); S.acikT = setTimeout(personelAciklamadan, 400); }
  if (e.target.dataset && e.target.dataset.bId) updBulkTotal();
  if (e.target.dataset && e.target.dataset.dagF && S.modal) { const x = num(e.target.value); if (x > 0) S.modal.dag[e.target.dataset.dagF] = r2(x); else delete S.modal.dag[e.target.dataset.dagF]; S.modal.dagManual = true; updDagSummary(); }
  if (id === "m-tutar" && S.modal && S.modal.kind === "hareket") { if (S.modal.dagManual) updDagSummary(); else updDag(); }
  if (id === "ag-gun") { S.agGun = e.target.value; try { localStorage.setItem("cari-ag-gun", e.target.value); } catch (x) {} clearTimeout(qT); qT = setTimeout(render, 150); }
  if (id === "r-q") { S.rQ = e.target.value; clearTimeout(qT); qT = setTimeout(render, 150); }
  if (id === "tk-q") { S.tkQ = e.target.value; clearTimeout(qT); qT = setTimeout(render, 150); }
  if (e.target.closest && e.target.closest("#tk-form")) { tkCanli(); return; }
  if (id === "f-q") { S.fQ = e.target.value; clearTimeout(qT); qT = setTimeout(render, 150); }
  if (id === "h-q") { S.hQ = e.target.value; clearTimeout(qT); qT = setTimeout(render, 150); }
  const row = e.target.closest && e.target.closest("tr[data-row]");
  if (row && e.target.dataset.f) { const r = S.imp[+row.dataset.row]; const f = e.target.dataset.f; r[f] = f === "matrah" ? num(e.target.value) : e.target.value; if (f === "tarih" && e.target.value && !r.donemEdited) { r.donem = e.target.value.slice(0, 7); const d = row.querySelector('[data-f="donem"]'); if (d) d.value = r.donem; } if (f === "donem") r.donemEdited = true; }
});
document.addEventListener("change", e => {
  const id = e.target.id;
  if (id === "tk-musteri") { tkOku(); const pr = proje(S.tk.projeId); if (pr && pr.musteriId !== S.tk.musteriId) S.tk.projeId = ""; S.tkDegisti = true; render(); return; }
  if (id === "tk-proje") { tkOku(); const pr = proje(S.tk.projeId); if (pr && !S.tk.musteriId && !S.tkElle) { S.tk.musteriId = pr.musteriId; render(); } return; }
  if (id === "tk-durum") { tkOku(); if (S.tk.durum === "onaylandi" && !S.tk.onay) { S.tk.onay = today(); render(); } return; }
  const sd = e.target.dataset && e.target.dataset.sel;
  if (sd) {
    if (sd === "per") e.target.checked ? S.selPer.add(e.target.value) : S.selPer.delete(e.target.value);
    else if (sd === "per-all") S.data.cariler.filter(c => c.tip === "personel").forEach(c => e.target.checked ? S.selPer.add(c.id) : S.selPer.delete(c.id));
    else if (sd === "fat") e.target.checked ? S.selFat.add(e.target.value) : S.selFat.delete(e.target.value);
    else if (sd === "ode") e.target.checked ? S.selOde.add(e.target.value) : S.selOde.delete(e.target.value);
    else if (sd === "ode-all") document.querySelectorAll('input[data-sel="ode"]').forEach(i => e.target.checked ? S.selOde.add(i.value) : S.selOde.delete(i.value));
    else if (sd === "fat-all") S.data.faturalar.filter(f => f.cariId === S.selFatCari).forEach(f => e.target.checked ? S.selFat.add(f.id) : S.selFat.delete(f.id));
    render(); return;
  }
  if (id === "donem-sec" && e.target.value) { S.donem = e.target.value; render(); }
  if (id === "f-donem") { S.fDonem = e.target.value; render(); }
  if (id === "r-bas") { S.rBas = e.target.value; render(); }
  if (id === "r-bit") { S.rBit = e.target.value; render(); }
  if (id === "a-logokoyu") document.documentElement.setAttribute("data-logo-koyu", e.target.value);
  if (e.target.classList && e.target.classList.contains("belge-in") && e.target.files.length) { belgeYukle(e.target.dataset.belgeSahip, e.target.files); e.target.value = ""; return; }
  if (id === "p-dosya" && e.target.files[0]) { const f = e.target.files[0]; e.target.value = ""; if (S.pForm) { S.pForm.no = v("pf-no") || S.pForm.no; } portalDosya(f); return; }
  if (id === "pf-kdv") { pfHesap(); return; }
  if (id === "a-guncelle" && e.target.files[0]) { guncellemeYukle(e.target.files[0]); e.target.value = ""; return; }
  if (id === "a-logo" && e.target.files[0]) { logoYukle(e.target.files[0]); e.target.value = ""; return; }
  if (id === "imp-files") { addImportFiles(e.target.files); e.target.value = ""; return; }
  if (id === "m-pdf" && e.target.files[0]) { pickPdf(e.target.files[0]); return; }
  const row = e.target.closest && e.target.closest("tr[data-row]");
  if (row && e.target.dataset.f === "tur") { const r = S.imp[+row.dataset.row]; r.tur = e.target.value; r.cariId = ""; render(); return; }
  if (["m-kdv", "m-tev", "m-stop"].includes(id)) updCalc();
  if (id === "m-cari" || id === "m-personel") miktarMatrah();
  if (id === "m-cari") {
    updHint(); updVadeHint();
    if (S.modal && S.modal.kind === "hareket") { S.modal.dag = {}; S.modal.dagManual = false; updDag(); }
    if (S.modal && S.modal.kind === "fatura" && !S.modal.rec) {
      const c = cari(e.target.value), mt = document.getElementById("m-matrah");
      if (c && c.tip === "personel" && c.kdvOran != null) { const k = document.getElementById("m-kdv"); if (k && [...k.options].some(o => +o.value === +c.kdvOran)) { k.value = c.kdvOran; updCalc(); } }
      if (c && c.tip === "musteri") { const ps = document.getElementById("m-proje"); if (ps) ps.innerHTML = projeOpts(ps.value, c.id); }
    }
    if (S.modal && S.modal.kind === "hareket") { const c = cari(e.target.value); if (c && c.tip === "musteri") { const ps = document.getElementById("m-proje"); if (ps) ps.innerHTML = projeOpts(ps.value, c.id); } }
  }
  if (id === "m-personel" && S.modal && !S.modal.rec) {
    const p = cari(e.target.value), mt = document.getElementById("m-matrah"), cs = document.getElementById("m-cari");
    if (p) { if (p.kdvOran != null) { const k = document.getElementById("m-kdv"); if (k && [...k.options].some(o => +o.value === +p.kdvOran)) { k.value = p.kdvOran; updCalc(); } } if (p.musteriId && !cs.value) { cs.value = p.musteriId; updHint(); } }
  }
});
["dragover", "dragenter"].forEach(ev => document.addEventListener(ev, e => {
  const d = e.target.closest && e.target.closest("#drop");
  if (d) { e.preventDefault(); d.classList.add("over"); surukleGoster(false); return; }
  const bp = e.target.closest && e.target.closest("[data-belge-hedef]");
  if (bp && S.canWrite) { e.preventDefault(); bp.classList.add("over"); surukleGoster(false); clearTimeout(surT); surT = setTimeout(() => bp.classList.remove("over"), 400); return; }
  if (dosyaSurukleniyor(e)) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; surukleGoster(true); clearTimeout(surT); surT = setTimeout(() => surukleGoster(false), 400); }
}));
document.addEventListener("dragleave", e => { const d = e.target.closest && e.target.closest("#drop"); if (d) d.classList.remove("over"); });
document.addEventListener("drop", e => {
  const d = e.target.closest && e.target.closest("#drop");
  if (d) { e.preventDefault(); d.classList.remove("over"); addImportFiles(e.dataTransfer.files); return; }
  const bp = e.target.closest && e.target.closest("[data-belge-hedef]");
  if (bp && S.canWrite && e.dataTransfer && e.dataTransfer.files.length) { e.preventDefault(); surukleGoster(false); bp.classList.remove("over"); belgeYukle(bp.dataset.belgeHedef, e.dataTransfer.files); return; }
  if (S.personel && e.dataTransfer && e.dataTransfer.files.length) { e.preventDefault(); surukleGoster(false); S.pForm = S.pForm || {}; portalDosya(e.dataTransfer.files[0]); return; }
  if (!dosyaSurukleniyor(e)) return;
  e.preventDefault(); surukleGoster(false);
  const files = [...e.dataTransfer.files].filter(f => isPdfFile(f) || isZipFile(f) || isXmlFile(f));
  if (!files.length) { toast("Yalnızca PDF, e-Fatura zip veya XML dosyaları okunur."); return; }
  if (S.modal && S.modal.kind === "fatura" && files.length === 1) { pickPdf(files[0]); return; }
  if (document.getElementById("modal-root").innerHTML) closeModal();
  S.view = "arsiv"; S.detail = null; render(); window.scrollTo(0, 0); addImportFiles(files);
});
window.addEventListener("beforeunload", e => { if (S.imp.some(r => r.st !== "ok") || (S.modal && S.modal.file)) { e.preventDefault(); e.returnValue = ""; } });

/* ---------- açılış ---------- */
(async () => {
  try {
    const me = await api("me");
    S.me = me.user; S.csrf = me.csrf; S.ay = me.ayarlar || {}; S.firmaVkn = S.ay.firma_vkn || ""; logoKoyuUygula(); if (S.agGun == null || S.agGun === "") S.agGun = S.ay.ag_gun || 20; S.pdfMaxMb = me.pdfMaxMb || 20; S.canWrite = me.user.rol === "admin";
    if (+me.user.sifre_degis) { S.sifreZorunlu = true; S.personel = me.user.rol === "personel"; S.loaded = true; document.body.classList.add("zorunlu"); render(); return; }
    if (me.user.rol === "personel") {
      S.personel = true; S.view = "benim";
      const b = await api("benim");
      S.pk = b.kart;
      S.data = { cariler: [Object.assign({ tip: "personel", durum: "aktif", musteriId: "" }, b.kart)], projeler: [], faturalar: b.faturalar, hareketler: b.hareketler, dagitim: b.dagitim, belgeler: [] };
      S.loaded = true; render(); loadCihazlar(); return;
    }
    const all = await api("all");
    COLS.forEach(c => S.data[c] = all.data[c] || []);
    S.data.dagitim = all.data.dagitim || [];
    S.data.belgeler = all.data.belgeler || [];
    S.data.teklifler = all.data.teklifler || [];
    S.loaded = true;
    const h = location.hash.slice(1); if (navItems().some(([k]) => k === h)) S.view = h;
    S.data.notlar = all.data.notlar || [];
    render();
    if (S.view === "ayar") loadAyar();
    const vl = vadeAktif(), gec = vl.filter(x => x.gun < 0).length, yak = vl.length - gec;
    if (vl.length) toast((gec ? gec + " faturanın vadesi geçti" : "") + (gec && yak ? ", " : "") + (yak ? yak + " faturanın vadesi yaklaşıyor" : "") + " · Özet > Yapılacaklar");
  } catch (e) {
    document.getElementById("main").innerHTML = '<div class="panel"><div class="empty"><strong>Kayıtlar yüklenemedi</strong>' + esc(e.message) + "</div></div>";
  }
})();
})();
