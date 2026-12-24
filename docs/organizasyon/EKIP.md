# İmece Holding ekibi

Bu dosya, ImeceOS demo verisini "gerçek bir şirket çalışıyormuş gibi" üreten kurgusal ekibin tek kaynağıdır.
Bütün isimler uydurmadır; gerçek kişi ya da firmayla ilgisi yoktur.

## Nasıl kullanılır
- Kayıt üreten her iş (günlük veri akışı, yapay zekâ yazışmaları, geçmişe dönük veri) kişiyi **pozisyon koduyla** seçer, ör. `SA-01`.
- Kod sabittir; isim değişebilir. Kod ile isim `hr_employees.position_code` alanında eşleşir (`supabase/holding/60_team.sql`).
- Yeni bir ekran eklendiğinde: o ekranın kayıtlarını hangi kodun açtığı, kimin onayladığı ve kimin sorduğu bu listeden seçilir; geçmiş veri ilk kayıt tarihine (4 Mayıs 2022) kadar geriye girilir.
- Ekranlarda kişi "Elif Turan · Satın Alma Uzmanı (SA-01)" biçiminde görünür.

## Sahiplik ve yönetim
- **Sahip:** Kocabeyli ailesi. Kurucu Nevzat Kocabeyli ve ikinci kuşaktan Selim Kocabeyli ile Defne Kocabeyli Aras.
- **Yönetim kurulu:** 5 üye (3 aile, 2 bağımsız). Ayda bir toplanır; büyük ihale, yatırım ve 25 milyon TL üstü sözleşmeler kurula gelir.
- **Genel müdür:** aile dışından profesyonel. Dört genel müdür yardımcısı ona bağlıdır.

```
Yönetim Kurulu (YK-01 … YK-05)
└── Genel Müdür (GM-01)
    ├── GMY Projeler (GMY-PRJ): Mühendislik, Planlama, Kalite, İSG, İmece İnşaat, İmece Altyapı, Makina Ekipman
    ├── GMY Ticari (GMY-TIC): Satın Alma, Lojistik, İş Geliştirme ve Teklif
    ├── GMY Mali İşler (GMY-MAL): Mali İşler, Gayrimenkul Kiralama
    └── GMY Kurumsal (GMY-KUR): İnsan Kaynakları, Bilgi Teknolojileri, Hukuk
```

## Onay sınırları (sipariş ve ödeme)
| Tutar (TL) | Onaylayan |
|---|---|
| 0 – 250.000 | Departman müdürü |
| 250.000 – 2.500.000 | İlgili genel müdür yardımcısı |
| 2.500.000 – 25.000.000 | Genel müdür |
| 25.000.000 üstü | Yönetim kurulu |

## Kadro (59 kişi)


### Yönetim (holding üst yönetimi)
| Kod | İsim | Görev | Bağlı | Not |
|---|---|---|---|---|
| `YK-01` | Nevzat Kocabeyli | Kurucu, Yönetim Kurulu Başkanı | — | Kurucu. Holdingi 2006'da kurdu; büyük ihaleler ve banka ilişkileri onda. |
| `YK-02` | Selim Kocabeyli | Yönetim Kurulu Başkan Vekili | YK-01 | İkinci kuşak (oğul). Yurt dışı şubeler ve büyük projelerin takibi. |
| `YK-03` | Defne Kocabeyli Aras | Yönetim Kurulu Üyesi, Strateji ve Dijital Dönüşüm | YK-01 | İkinci kuşak (kız). ERP, raporlama ve sürdürülebilirlik. |
| `YK-04` | Halil Erem Doğanay | Bağımsız Yönetim Kurulu Üyesi | YK-01 | Emekli inşaat mühendisliği profesörü; teknik risk komitesi başkanı. |
| `YK-05` | Sevim Arıkboğa | Bağımsız Yönetim Kurulu Üyesi, Denetim Komitesi Başkanı | YK-01 | Mali denetim kökenli; iç kontrol ve finansal raporlama. |
| `GM-01` | Tarık Sevindik | Genel Müdür | YK-01 | Aile dışından profesyonel yönetici. Bütün şirketler ona bağlı. |
| `GMY-PRJ` | Orhan Yeşiltepe | Genel Müdür Yardımcısı (Projeler) | GM-01 | Mühendislik, planlama, kalite, İSG ve şirket genel müdürleri. |
| `GMY-TIC` | Nilay Akçora | Genel Müdür Yardımcısı (Ticari) | GM-01 | Satın alma, lojistik, iş geliştirme ve teklif. |
| `GMY-MAL` | Cengiz Ulusoy | Genel Müdür Yardımcısı (Mali İşler) | GM-01 | Muhasebe, finans, bütçe, banka ve teminatlar. |
| `GMY-KUR` | Pınar Gökdere | Genel Müdür Yardımcısı (Kurumsal) | GM-01 | İnsan kaynakları, bilgi teknolojileri, hukuk. |
| `YON-01` | Melis Tanrıverdi | Yönetim Kurulu Sekreteri | YK-01 | Kurul gündemi, karar defteri, toplantı tutanakları. |

### Satın Alma
| Kod | İsim | Görev | Bağlı | Not |
|---|---|---|---|---|
| `SA-MD` | Kaan Erbakır | Satın Alma Müdürü | GMY-TIC | Teklif değerlendirme, sipariş onayı (kademe 2). |
| `SA-01` | Elif Turan | Satın Alma Uzmanı | SA-MD | Çelik, beton ve kaba inşaat malzemeleri. |
| `SA-02` | Cem Yazıcıoğlu | Satın Alma Uzmanı | SA-MD | Elektrik-mekanik malzeme ve yurt dışı alımlar. |
| `SA-03` | Merve Kalaycı | Satın Alma Uzman Yardımcısı | SA-MD | Teklif toplama, tedarikçi takibi (expediting). |

### Lojistik
| Kod | İsim | Görev | Bağlı | Not |
|---|---|---|---|---|
| `LJ-MD` | Serdar Okumuş | Lojistik Müdürü | GMY-TIC | Sevkiyat, gümrük, depo ağı. |
| `LJ-01` | Tuncay Erol | Lojistik Uzmanı | LJ-MD | Kara ve deniz sevkiyatları, araç takibi. |
| `LJ-02` | Seda Başaran | Gümrük ve Dış Ticaret Uzmanı | LJ-MD | İthalat, gümrük beyannameleri, Incoterms. |

### Mali İşler
| Kod | İsim | Görev | Bağlı | Not |
|---|---|---|---|---|
| `MI-MD` | Hülya Demirbilek | Mali İşler Müdürü | GMY-MAL | Muhasebe, vergi, ay sonu kapanışı. |
| `MI-01` | Ayten Çakıroğlu | Muhasebe Şefi | MI-MD | Fatura eşleştirme, yevmiye, e-belge. |
| `MI-02` | Gökhan Uysal | Muhasebe Uzmanı | MI-01 | Tedarikçi faturaları ve ödemeler. |
| `MI-03` | Derya Koçer | Finans ve Nakit Yönetimi Uzmanı | MI-MD | Nakit akışı, kur riski, teminat mektupları. |

### İnsan Kaynakları
| Kod | İsim | Görev | Bağlı | Not |
|---|---|---|---|---|
| `IK-MD` | Gonca Altınbaş | İnsan Kaynakları Müdürü | GMY-KUR | İşe alım, bordro, performans. |
| `IK-01` | Sibel Aktaş | İnsan Kaynakları Uzmanı (Bordro) | IK-MD | Puantaj, bordro, SGK. |
| `IK-02` | Yusuf Kandemir | İnsan Kaynakları Uzmanı (İşe Alım) | IK-MD | Saha personeli alımı, oryantasyon. |

### Mühendislik ve Tasarım
| Kod | İsim | Görev | Bağlı | Not |
|---|---|---|---|---|
| `MT-MD` | Burak Sarıoğlan | Mühendislik ve Tasarım Müdürü | GMY-PRJ | Tasarım, teknik ofis, doküman kontrol. |
| `MT-01` | Hakan Durmuşoğlu | Proje Mühendisi | MT-MD | Metraj, teknik şartname, malzeme talepleri. |
| `MT-02` | Aslı Kurtuldu | Tasarım Mühendisi | MT-MD | Çizim revizyonları, imalat resimleri. |
| `MT-03` | Taylan Ekinci | Doküman Kontrol Sorumlusu | MT-MD | Transmittal, revizyon takibi (DCC). |

### Planlama ve Maliyet Kontrol
| Kod | İsim | Görev | Bağlı | Not |
|---|---|---|---|---|
| `PL-MD` | Emre Yalvaçlı | Planlama ve Maliyet Kontrol Müdürü | GMY-PRJ | İş programı, hakediş, kazanılmış değer. |
| `PL-01` | İlker Ozansoy | Planlama Mühendisi | PL-MD | Haftalık ilerleme, gecikme analizi. |
| `PL-02` | Gizem Tatlıdil | Maliyet Kontrol Şefi | PL-MD | Bütçe-gerçekleşen, maliyet kodları; talep ve siparişte maliyet onayı. |

### Kalite
| Kod | İsim | Görev | Bağlı | Not |
|---|---|---|---|---|
| `KL-MD` | Zerrin Kutlubay | Kalite Müdürü | GMY-PRJ | QA/QC sistemi, uygunsuzluklar (NCR). |
| `KL-01` | Ramazan Pekcan | Kalite Mühendisi | KL-MD | Malzeme kabul kontrolleri, test raporları. |
| `KL-02` | Nurcan Elverir | QA/QC Kontrol Sorumlusu | KL-MD | Saha muayeneleri, kaynak kontrolleri. |

### İSG
| Kod | İsim | Görev | Bağlı | Not |
|---|---|---|---|---|
| `ISG-MD` | Volkan Ertürkmen | İSG Müdürü | GMY-PRJ | İş güvenliği, iş izinleri, olay incelemeleri. |
| `ISG-01` | Erdem Coşar | İSG Uzmanı | ISG-MD | Risk analizi, eğitimler. |
| `ISG-02` | Hatice Yörük | İSG Uzmanı (Saha) | ISG-MD | Saha denetimleri, ramak kala bildirimleri. |

### Bilgi Teknolojileri
| Kod | İsim | Görev | Bağlı | Not |
|---|---|---|---|---|
| `BT-MD` | Onur Kayacık | Bilgi Teknolojileri Müdürü | GMY-KUR | ERP (ImeceOS), altyapı, güvenlik. |
| `BT-01` | Kerem Aksungur | Sistem Yöneticisi | BT-MD | Ağ, sunucular, saha bağlantıları. |
| `BT-02` | Damla Tuncer | ERP Destek Uzmanı | BT-MD | Kullanıcı destek talepleri, yetkiler. |

### Hukuk
| Kod | İsim | Görev | Bağlı | Not |
|---|---|---|---|---|
| `HK-MD` | Leyla Sungurlu | Hukuk Müşaviri | GMY-KUR | Sözleşmeler, uyuşmazlıklar, KVKK. |
| `HK-01` | Batuhan Ilıcak | Avukat (Sözleşmeler) | HK-MD | Taşeron ve tedarik sözleşmeleri. |

### İş Geliştirme ve Teklif
| Kod | İsim | Görev | Bağlı | Not |
|---|---|---|---|---|
| `TK-MD` | Barış Celepoğlu | İş Geliştirme ve Teklif Müdürü | GMY-TIC | İhaleler, teklif stratejisi. |
| `TK-01` | Ozan Gürsoy | Teklif Mühendisi | TK-MD | Keşif, birim fiyat analizleri. |
| `TK-02` | Esra Akyürek | Tahmin ve Keşif Uzmanı | TK-MD | Maliyet tahmini, tedarikçi fiyat araştırması. |

### İmece İnşaat
| Kod | İsim | Görev | Bağlı | Not |
|---|---|---|---|---|
| `INS-GM` | Murat Akdağlı | İmece İnşaat Genel Müdürü | GMY-PRJ | Bina ve tesis projeleri; Rusya, Irak, Almanya şubeleri buraya bağlı. |
| `INS-PM1` | Serkan Topaloğlu | Proje Müdürü | INS-GM | Karma Kullanım Projesi. |
| `INS-SS1` | Mustafa Ekşioğlu | Şantiye Şefi | INS-PM1 | Saha üretimi, taşeron koordinasyonu. |
| `INS-DP1` | Recep Gündoğdu | Depo Sorumlusu | INS-SS1 | Mal kabul, ambar çıkışları. |

### İmece Altyapı
| Kod | İsim | Görev | Bağlı | Not |
|---|---|---|---|---|
| `ALT-GM` | Fikret Bozkurtlu | İmece Altyapı Genel Müdürü | GMY-PRJ | Yol, köprü, enerji altyapısı. |
| `ALT-PM1` | Cihan Özbilgin | Proje Müdürü | ALT-GM | 62 km Otoyol. |
| `ALT-SS1` | Levent Karakuş | Şantiye Şefi | ALT-PM1 | Toprak işleri, sanat yapıları. |

### İmece Makina Ekipman
| Kod | İsim | Görev | Bağlı | Not |
|---|---|---|---|---|
| `MAK-GM` | Yalçın Dikmetaş | İmece Makina Ekipman Müdürü | GMY-PRJ | Makine parkı, kiralama, bakım. |
| `MAK-01` | Ferhat Aydoğmuş | Ekipman Planlama Sorumlusu | MAK-GM | Makine atamaları, bakım planı. |

### İmece Gayrimenkul Kiralama
| Kod | İsim | Görev | Bağlı | Not |
|---|---|---|---|---|
| `GYK-GM` | Ebru Tanyolaç | İmece Gayrimenkul Kiralama Müdürü | GMY-MAL | Kiralık portföy, kiracı ilişkileri. |

### İmece Rusya Şubesi
| Kod | İsim | Görev | Bağlı | Not |
|---|---|---|---|---|
| `RU-MD` | Aleksey Voronin | Rusya Şube Müdürü | INS-GM | Kazan ve çevresi projeleri. |

### İmece Irak Şubesi
| Kod | İsim | Görev | Bağlı | Not |
|---|---|---|---|---|
| `IQ-MD` | Haydar Al-Ubeydi | Irak Şube Müdürü | INS-GM | Erbil projeleri. |

### İmece Almanya Şubesi
| Kod | İsim | Görev | Bağlı | Not |
|---|---|---|---|---|
| `DE-MD` | Matthias Kerner | Almanya Şube Müdürü | INS-GM | Almanya projeleri ve Avrupa tedarik. |

## Diğer çalışanlar
Kalan yaklaşık 3.580 çalışan olduğu gibi durur (saha ekipleri, uzmanlar). Kodları yoktur; günlük akışta ekip üyesi olarak geçerler.

## Yazışma kuralları (Mesajlar)
- Her departmanın bir kanalı var; ayrıca şirket geneli "Genel" kanalı.
- Yapay zekâ her iş günü 08:30'da, önceki günün gerçek kayıtlarına (talepler, siparişler, sevkiyatlar, uygunsuzluklar) bakarak farklı konularda kısa yazışmalar yazar. Yazanlar yalnız bu listedeki kodlu kişilerdir.
- Ton: iş yerinde gündelik Türkçe; kısa, somut, kayıt numarasıyla. Yöneticiler soru sorar, uzmanlar cevap verir; arada gündelik konular (toplantı, izin, yemek, servis) da olur.
