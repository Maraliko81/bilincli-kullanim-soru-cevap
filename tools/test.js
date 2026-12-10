// Regresyon testleri: node tools/test.js
// Sohbette düzeltilen tüm örnek sorular ve beklenen cevap kimlikleri.
const path = require('path');
const { Engine } = require(path.join(__dirname, '..', 'app', 'web', 'engine.js'));
const kb = require(path.join(__dirname, '..', 'app', 'web', 'kb.json'));

const CASES = [
  // [soru dizisi (aynı sohbet), son sorunun beklenen cevap kimliği ya da türü]
  [['Ayna nöronlar nedir?'], 'b1'],
  [['Çocuk gelişiminin yedi yapıtaşı nelerdir?'], 'y0'],
  [['3 yaşındaki oğlum günde 3 saat tablet izliyor'], 'calc'],
  [['Sosyal medya konusunda ebeveynlere ne öneriliyor?', 'Çocuğumuz 11 yaşında; ne sıklıkla kullanabilir?'], 'k812b'],
  [['13 yaşındaki çocuğum geç yatıyor'], 'x10'],
  [['akıllı telefonları kontrol etmeli miyiz ?'], 'i7'],
  [['Çocuğuma ilk akıllı telefonu ne zaman almalıyım?', 'akıllı telefonu alma yaşını sormadım ama akıllı telefonları kontrol etmeliyiz ? diye sordum'], 'i7'],
  [['akıllı telefonları kontrol etmeli miyiz ?', 'Yaşa göre nasıl bir denge sağlamalıyız ? madde madde yaz'], 'section'],
  [['Ben cep telefonu kullanırsam çocuk beni taklit eder. Bu durumda yetişkin anne-baba ne yapmalıdır ?'], 'b2'],
  [['küçük çocuklar kaç saat uyumalı?'], 'calc'],
  [['4 yaşındaki kaç saat uyumalı?'], 'calc'],
  [['Bebeğe yemek yedirirken telefon ve tv kullanmak doğru mu ?'], 'y6b'],
  [['Yapıtaşı 4: Oyun neden önemlidir, ekran oyunun yerini alabilir mi?', 'Oyun fiziksel gelişimi arttırır mı ?'], 'sentence'],
  [['Beynin ne kadarı 3 yaşında oluşur?'], 'b4'],
  [['teknolojisiz zamanları ne şekilde değerlendirmeliyiz ?'], 'a3'],
  [['Çocuklara cihaz kullanırken nasıl alışkanlıklar kazandırmalıyız ?'], 'i8'],
  [['Daha çok oynamak için ne gibi aktiviteler yapmalıyız ?'], 'e6'],
  [['1 yaştan büyükler için hangi aktiviteler olmalı?'], 'calc'],
  [['Teknolojinin çocuklar üzerindeki olumlu etkileri nelerdir?'], 'f0'],
  [['Öfke nöbetleri normal midir ?'], 'o5'],
  [['Hangi zamanlayıcıyı kullanmam gerekir ?'], 'o6'],
  [['Mümkün olan yerlerde teknolojiyi çocuğunuzla birlikte kullanın şeklinde yazdın, peki nerelerde kullanmamalıyız?'], 'a1'],
  [['çok güzel şeyler önerdin, harıkasın !'], 'chat'],
  [['12 yaş altı çocuklar için ne önerirsin ?'], 'calc'],
  [['12 yaş ve üstü için ne önerirsin ?'], 'calc'],
  [['1-2 yaşındaki çocuklar için neler yapabiliriz ?'], 'k02'],
  [['Dijital dünyada büyüyen pek çok çocuk için teknoloji ne gibidir ?'], 'sentence'],
  [['beyin yapısında odacıkların boyutu ne olmalı ?'], 'NOTFOUND'],
  [['futbol takımı hangisi en iyi'], 'NOTFOUND'],
  [['çocuğuma ipad vermeli miyim'], 'd1'],
  [['samsung, iphone gibi telefonlar verebilir miyiz 3 yaş çocuğuna ?'], 'calc'],
  [['alexa çocuklar için zararlı mı'], 'device'],
  [['45 yaşında bir yetişkin hangi teknolojik aletleri ne kadar süre kullanmalıdır ?'], 'ad1'],
  [['Ayrıca bir yetişkin olarak biz teknolojik aletleri naısl kullanmalıyız ?'], 'ad1'],
  [['0-5 yaş arası çocuğu olan veliler için çouckların sorun çıkartacağı teknolojik durumları anlatır mısın ?'], 'k05'],
  [['Mesela kızımın adı Serli, 14 yaşında olacak 2027 Mart ayında. 14 yaşına geldiğinde ve sonrası için teknolojik olarak ne gibi sıkıntılarla karşı karşıya gelebilirim ?'], 'chal'],
  [["yöneticim Mert'in 4 aylık kızı var, o ve eşi kızı Leyla Vera ile ne gibi önlem almaları gerekir ?"], 'k02'],
];

const E = new Engine(kb);
let ok = 0;
for (const [qs, want] of CASES) {
  E.reset();
  let r;
  for (const q of qs) r = E.ask(q);
  const got = !r.found ? 'NOTFOUND' : r.entry && r.entry.id === want ? want : r.kind;
  const pass = got === want || (r.entry && r.entry.id === want);
  if (pass) ok++; else console.log('HATA:', qs[qs.length - 1], '→ beklenen', want, '| gelen', r.found ? (r.entry.id + ' / ' + r.kind) : 'NOTFOUND');
}
// Alternatif soru kalıplarının kendi cevabına gitme oranı
let altOk = 0, altTot = 0;
for (const e of kb.qa) for (const a of e.alt) { E.reset(); const r = E.ask(a); altTot++; if (r.found && (r.entry.id === e.id || ['calc', 'chat', 'age'].includes(r.kind))) altOk++; }
console.log(`Senaryo testleri: ${ok}/${CASES.length} başarılı`);
console.log(`Soru kalıpları: ${altOk}/${altTot} (%${(100 * altOk / altTot).toFixed(1)})`);
process.exit(ok === CASES.length ? 0 : 1);
