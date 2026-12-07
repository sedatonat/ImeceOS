# ImeceOS tasarım felsefesi (onay: 07.12.2026)

[Bulgu] araştırmaya, [Varsayım] sınanmamış yargıya dayanır.

1. **Önce saha.** Her iş akışı telefonda, şantiyede denenmeden bitmiş sayılmaz. [Bulgu: TMB 2025, merkez-saha kopukluğu]
2. **Az alanla kaydet, sonra tamamla; en çok iki katman.** [Bulgu: ağır veri girişi, NN/g iki katman. Varsayım: "üç alanla kayıt" ölçüsü]
3. **Bir kez gir, zincir boyunca kullan.** Talepten siparişe, sevkiyata, ambara, montaja ve hakedişe aynı kalem kodu; serbest metin yerine yönetilen kod listesi. [Bulgu: kod hataları ve malzeme izlenemezliği]
4. **İnternet yokluğu normaldir.** Önce birkaç saha akışı çevrimdışı çalışır; her kayıt "cihazda, gönderiliyor, sunucuda, ilgi bekliyor" durumunu gösterir; veri sessizce silinmez. [Bulgu: zayıf saha interneti. Varsayım: akış seçimi ve durum adları]
5. **Yetki veritabanında, açıklaması ekranda.** Varsayılan kapalı; "bunu neden görüyorum, göremiyorum?" sorusuna tek ekran cevap verir; kişiye özel istisnaların gerekçesi ve bitiş tarihi olur. [Bulgu: OWASP. Varsayım: ekran ve istisna tasarımı]
6. **Saat kaydın üzerinde işler, kişinin üzerinde değil.** Bekleyen iş ve gecikme görünür; kişi hız sıralaması, gizli izleme ve biyometrik mesai yoktur. [Bulgu: izleme meta-analizi, KVKK]
7. **Veri kuruluşundur.** Tam dışa aktarım, proje kapanışında okuma erişimi, dış tarafa ücretsiz ve sade portal. [Bulgu: Aconex erişim sorunu, taşeron portal yükü. Varsayım: portalın benimsemeyi artıracağı]
8. **Çekirdek küçük ve sağlam; modül kapatılabilir.** Küçük firma sade hâlini görür; her modül uçtan uca çalışmadan "hazır" denmez. [Bulgu: yarım kullanım. Varsayım: modül yapısının bunu azaltacağı]
9. **Mevzuat güncellenebilir parçadır.** E-belge entegratör bağlantısı, tarihli bordro parametreleri, testler ve adı belli sorumlu. [Bulgu: GİB şartları, parametre değişimi, AB tarihleri]
10. **Yapay zekâ önerir, insan onaylar.** Yapay zekâ ve kullanıcı ekranları aynı yetki kurallarına tabidir, başlangıçta yalnız okur; her yazma iz bırakır. [Bulgu: üretilen kodda güvenlik açıkları. Varsayım: on yıllık yön]
11. **Kurulum ve güncelleme ürünün parçasıdır.** Tek adımda kurulum, otomatik yedek, veri kaybetmeyen güncelleme. [Bulgu: kendi sunucusunda sorumluluk işletende; güncelleme şikâyetleri. Varsayım: tek adım hedefi]
12. **İki dil, alana özgü yüz.** Türkçe ve İngilizce eşit; sayı biçimi dile göre; özgünlük yazı, başlık ve durum işaretlerinde, tanıdık tablo ve form davranışı korunur; her tema kontrast testinden geçer. [Varsayım ve proje kararı; kontrast için erişilebilirlik standardı]
