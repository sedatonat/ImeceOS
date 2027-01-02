// English for the free texts of the demo records (supabase/seed_*.sql): titles, notes, descriptions, remarks.
// A value is translated only when the whole of it is recognised, so text typed by users stays as it is.
// Numbers and codes are written "#" here; in the English side "#" takes them in the same order.
// Loaded only with the English interface (dynamic import in src/lib/localize-names.ts). Turkish → English only.

const PHRASES = `
İstanbul şantiye|İstanbul site
İstanbul şantiye, TR|İstanbul site, TR
İstanbul şantiye teslim|İstanbul site delivery
Mersin yükleme|Mersin loading
İstanbul yükleme|İstanbul loading
Hamburg yükleme|Hamburg loading
Apple Find My (köprü)|Apple Find My (bridge)
İmece Makina merkez parkı (demo)|İmece Makina central yard (demo)
Bağımsız muayene kuruluşu (demo)|Independent inspection body (demo)
İş dizüstü # inç|Business laptop # inch
Mobil iş istasyonu # inç|Mobile workstation # inch
Ambar sayım ekibi|Warehouse count team
Onaylı tedarikçi|Approved vendor
Ön yeterlilik onayı|Prequalification approval
Kurgusal demo tedarikçi|Fictitious demo vendor
Kurgusal demo firması|Fictitious demo company
Kalıp ve iskele ekibi|Formwork and scaffolding crew
Operatör ve şoför ekibi|Operator and driver crew
Genel işçi ekibi|General labour crew
Taşeron kaba inşaat|Subcontractor, structural works
Taşeron mekanik|Subcontractor, mechanical
Taşeron elektrik|Subcontractor, electrical
Asansör ve cihaz teslim kontrolü ve Yangın algılama ve söndürme fonksiyon kontrolü.|Lift and device handover check and fire detection and suppression function test.
# nervürlü demir Ø#|# ribbed rebar Ø#
Nervürlü demir # Ø#|Ribbed rebar # Ø#
Nervürlü inşaat demiri # Ø#|Ribbed reinforcing steel # Ø#
İnşaat demiri Ø# #|Reinforcing steel Ø# #
KGK # kVA|KGK # kVA
Zon A|Zone A
Zon B|Zone B
Zon C|Zone C
Yeni gelen MR'lara alıcı ata; eksik bilgiyi talep sahibine sor.|Assign a buyer to new MRs; ask the requester for missing information.
Açılış sermayesi|Opening capital
Kesin hesap: işveren teminat iadesi #|Final account: client retention release #
Saha teknisyeni #|Site technician #
Saha şefi|Site chief
Şantiye sevk alıcısı #|Site delivery recipient #
Sıcaklık · nem defterindeki kayıt|Temperature · humidity log entry
UOS&D kaydı ile izlenir.|Followed through the OS&D record.
Demo Banka|Demo Bank
Kesin hesap sonrası iade edildi|Returned after the final account
Demo teminat mektubu|Demo letter of guarantee
Ortalama tüketime göre|Based on average consumption
Dönem değerlendirmesi|Period evaluation
İmece İnşaat (demo)|İmece İnşaat (demo)
# (demo)|# (demo)
# adet|# pcs
# kalem, sözleşme yedek listesine göre|# items, per the contract spare parts list
# adet hariç|except # pcs
Tüm paket|Whole package

# Ekipman siparişi|# order
Paraşüt tipi emniyet kemeri|Full body safety harness
Jet fan|Jet fan
# ahşap kalıp kirişi|# timber formwork beam
Laminat iç kapı|Laminate interior door
Asma tavan sistemi|Suspended ceiling system
# nervürlü demir #|# ribbed rebar #
XPS levha # cm|XPS board # cm
Baret|Hard hat
NYY kablo #|NYY cable #
İnvertör kaynak makinesi|Inverter welding machine
Low-e ısıcam ünitesi|Low-e insulated glazing unit
Reflektif yelek|Reflective vest
Süper akışkanlaştırıcı katkı|Superplasticiser admixture
Dikişsiz çelik boru #|Seamless steel pipe #
IP kamera|IP camera
Adresli yangın dedektörü|Addressable fire detector
Kompanzasyon panosu|Power factor correction panel
Taşyünü levha # cm|Stone wool board # cm
İç cephe boyası|Interior paint
Galvaniz hava kanalı|Galvanised air duct
Kelebek vana #|Butterfly valve #
# data kablosu|# data cable
# kVA dizel jeneratör|# kVA diesel generator
Seslendirme hoparlörü|Public address speaker
Oksijen tüpü|Oxygen cylinder
Kür malzemesi|Curing compound
# kablo #|# cable #
Su soğutma grubu # kW|Water chiller # kW
Kablo tavası # mm|Cable tray # mm
Kablo tavası # mm sıcak daldırma galvaniz|Cable tray # mm hot-dip galvanised
Örnek boru ve fitting paketi|Sample pipe and fitting package
PPR boru #|PPR pipe #
PPR boru Ø#|PPR pipe Ø#
Cephe iskelesi takımı|Facade scaffolding set
Hidrolik yağ|Hydraulic oil
Bitümlü membran # mm|Bituminous membrane # mm
Kırıcı delici|Rotary hammer
Kırıcı delici #|Rotary hammer #
Yürüyen merdiven|Escalator
OG metal mahfazalı hücre|MV metal-enclosed cubicle
Motorin|Diesel fuel
Kompozit cephe kaplaması|Composite facade cladding
Çelik burunlu bot|Steel-toe boot
# hazır beton|# ready-mix concrete
Gazbeton blok # cm|AAC block # cm
Busbar # A|Busbar # A
Çelik yangın kapısı|Steel fire door
Örnek hazır beton paketi|Sample ready-mix concrete package
Asansör kabin dekorasyonu|Lift car interior finish
Dübel ve bağlantı seti|Anchor and fixing set
Klima santrali # #|Air handling unit # #
Frekans kontrollü hidrofor|Variable speed booster set
AG dağıtım panosu|LV distribution panel
# kişilik yolcu asansörü|#-person passenger lift
Perde kalıp paneli|Wall formwork panel
Yük asansörü # kg|Goods lift # kg
Alçıpan levha # mm|Plasterboard # mm
Örnek trafo ve OG hücreleri|Sample transformer and MV cubicles
# porselen karo|# porcelain tile
Yangın söndürücü # kg|Fire extinguisher # kg
Avuç taşlama|Angle grinder
Ankraj bulonu #|Anchor bolt #
Hazır örgü harcı|Ready-mix masonry mortar
Alüminyum giydirme cephe paneli|Aluminium curtain wall panel
# kVA kuru tip trafo|# kVA dry-type transformer
Kesme diski|Cutting disc
# # # çimento|# # # cement
Çimento # #|Cement # #
# # # çimento (torba, paletli)|# # # cement (bagged, palletised)
Çimento # #R (torba, paletli)|Cement # #R (bagged, palletised)
# I # çimento|# I # cement
CEM I # R çimento|CEM I # R cement
Örnek basınçlı kap paketi|Sample pressure vessel package
Asansör kumanda panosu|Lift control panel
Şantiye konteyneri|Site container
Stabilize dolgu malzemesi|Stabilised fill material
# yapısal profil|# structural section
Teleskopik dikme|Telescopic prop
Örnek donatı çeliği paketi|Sample rebar package
# mm film kaplı plywood|# mm film-faced plywood
Film kaplı plywood # mm|Film-faced plywood # mm
Fan coil cihazı|Fan coil unit
Yangın dolabı|Fire hose cabinet
Kaynak elektrodu|Welding electrode
Örnek yangın pompası seti|Sample fire pump set
# hasır çelik|# steel mesh
Kartlı geçiş kontrol ünitesi|Card access control unit
Alüminyum pencere doğraması|Aluminium window frame
Fore kazık bentoniti|Bored pile bentonite
Frekans kontrollü ikiz sirkülasyon pompası|Variable speed twin circulator pump
Elektrikli zincirli caraskal # t|Electric chain hoist # t
Elektrikli halatlı caraskal # kg|Electric rope hoist # kg
Kapaklı iskele platformu # cm|Scaffold platform with hatch # cm
Vinç kumanda butonyeri|Crane pendant control
Kanallı split klima # BTU/h|Ducted split air conditioner # BTU/h
Hava kaynaklı ısı pompası # kW|Air source heat pump # kW
Duman egzoz fanı # m3/h|Smoke exhaust fan # m3/h
Kart okuyuculu IP zil paneli|IP door station with card reader
Otomatik transfer panosu # A|Automatic transfer switch panel # A
Reaktif güç kontrol rölesi|Power factor control relay
Su dolgulu plastik yol bariyeri|Water-filled plastic road barrier
Dikişsiz çelik boru # #|Seamless steel pipe # #
Kör flanş # Class #|Blind flange # Class #
Spiral sarımlı conta #|Spiral wound gasket #
Dizel jeneratör # kVA|Diesel generator # kVA
Basınçlı hava tankı # L|Compressed air tank # L
Dalgıç pompa # kW|Submersible pump # kW
Yağlı transformatör # kVA|Oil-filled transformer # kVA
Fark basınç transmitteri # mA|Differential pressure transmitter # mA
Boru yüzey sıcaklık sensörü # mA|Pipe surface temperature sensor # mA
Metal soyunma dolabı|Metal locker
CEM III/A # N çimento|CEM III/A # N cement
HEB # # profil|HEB # # section
Geotekstil # gr|Geotextile # g
Geotekstil # g|Geotextile # g
Kırmataş alt temel|Crushed stone sub-base
Nervürlü demir # #|Ribbed rebar # #
Hazır beton #|Ready-mix concrete #
Nervürlü inşaat demiri # #|Ribbed reinforcing steel # #
Kablo NYY # mm²|Cable NYY # mm²
Koruge drenaj borusu #|Corrugated drain pipe #
Temel ve karkas betonu ile donatı|Foundation and frame concrete with rebar
Zemin etüdü sarf ve ölçüm ekipmanı|Soil investigation consumables and measuring equipment
Geçici elektrik ve su bağlantı malzemesi|Temporary power and water connection materials
Stabilize dolgu ve geotekstil|Stabilised fill and geotextile
Şantiye kurulum konteynerleri|Site set-up containers
Sözleşme öncesi hazırlık talebi|Pre-contract preparation request
Saha talebi, iş programına göre|Site request, per the work programme
Saha programı öne çekildi|Site programme brought forward
Kritik yolda, imalat durma riski|On the critical path, risk of work stopping
Uygun|Approved
Bütçe kalemi aşıldı|Budget line exceeded
Pompa kontrol panosu|Pump control panel
Elektrikli yangın pompası seti # #|Electric fire pump set # #
Yangın pompası seti|Fire pump set
Temel ve bodrum (götürü, %)|Foundation and basement (lump sum, %)
Temiz su tesisatı (m)|Potable water piping (m)
Klima santrali montajı|Air handling unit installation
Pis su ve yağmur suyu tesisatı|Waste water and rainwater piping
Betonarme karkas (götürü, %)|Reinforced concrete frame (lump sum, %)
Hazır beton # (pompa dahil)|Ready-mix concrete # (pump included)
HVAC (götürü, %)|HVAC (lump sum, %)
Kanal imalatı ve montajı (#)|Duct fabrication and installation (#)
Hammadde temini takip ediliyor.|Raw material supply is being followed up.
Fabrika ziyareti: üretim kapasitesi yetersiz.|Factory visit: production capacity is insufficient.
Sevk tarihi için yazılı teyit istendi.|Written confirmation of the dispatch date requested.
Üretim planı teyit edildi.|Production plan confirmed.
Kısmi sevkiyat için onay verildi.|Partial shipment approved.
Termin aşıldı, yazılı kurtarma planı istendi.|Delivery date exceeded, written recovery plan requested.
Zamanında ve uygun teslim|On-time and compliant delivery
Teslim gecikti|Delivery was late
Teslim gecikmesi|Delivery delay
Tek kaynak bağımlılığı|Single source dependency
Örnek: donatı çeliği tek kaynak|Sample: rebar from a single source
Yaptırım ve sınır riski|Sanctions and border risk
Sertifika uygunluğu|Certificate compliance
Gümrük ve nakliye riski|Customs and transport risk
Tedarikçi mali durumu|Supplier financial standing
Üretim kapasitesi|Production capacity
Kalite uygunsuzluğu|Quality non-conformity
Alternatif güzergâh ve ödeme kanalı|Alternative route and payment channel
Kapasite teyidi|Capacity confirmation
Sevk öncesi muayene|Pre-shipment inspection
İkinci tedarikçiden teklif al|Get a quote from a second supplier
Alternatif tedarikçi onayı|Approve an alternative supplier
Belge ön kontrolü|Document pre-check
Teminat mektubu|Letter of guarantee
Haftalık hızlandırma|Weekly expediting
Belge denetimi|Document audit
Montaj dahil, # yıl ek garanti (demo)|Installation included, # year extra warranty (demo)
TCO değerlendirmesi|TCO evaluation
Teknik uyum kısmi (demo)|Partial technical compliance (demo)
EXW: nakliye, gümrük ve montaj bize ait (demo)|EXW: transport, customs and installation on us (demo)
Hammadde fiyat artışı|Raw material price increase
Üretici termin güncellemesi|Manufacturer delivery date update
Hammadde fiyat artışı ve termin güncellemesi|Raw material price increase and delivery date update
Sertifika ve numune sonucu bekleniyor|Waiting for certificate and sample result
Örnek: küp numune sonuçları bekleniyor (demo)|Sample: waiting for cube test results (demo)
Araç yakıtı|Vehicle fuel
Resmî harç ve kırtasiye|Official fees and stationery
Acil sarf malzemesi|Urgent consumables
Şantiye - merkez seyahati|Site - head office travel
Ekip yemeği|Team meal
Konaklama|Accommodation
Şantiye ambarı #|Site warehouse #

Ambalaj hasarı|Packaging damage
Belge uyumsuzluğu|Document discrepancy
Eksik teslim|Short delivery
Gümrükte bekleme|Held at customs
Araç gecikmesi|Vehicle delay
Donatı sevkiyatı limanda bekliyor|Rebar shipment waiting at the port
Menşe / uygunluk belgesi eksik|Certificate of origin / conformity missing
Sınır kapısında yoğunluk|Congestion at the border gate
Elleçleme hatası|Handling error
Yükleme sayım hatası|Loading count error
Gemi aktarma limanında gecikti|Vessel delayed at the transhipment port
Paket listesi farkı|Packing list difference
Belge tamamlanacak|Document to be completed
Alternatif kara taşımasını fiyatlat|Price an alternative road transport
Sigorta bildirimi|Insurance notification
Kalan miktar sevk edilecek|Remaining quantity to be shipped
Revize belge istendi|Revised document requested
Alternatif kapı planı|Alternative gate plan
Hızlandırma kaydından|From the expediting record
Örnek: santral kapasitesi yetersiz, günlük döküm sınırlı (demo)|Sample: batching plant capacity is insufficient, daily pour limited (demo)
Ambar sorumlusu|Storekeeper
Kullanılmayan malzeme iadesi|Return of unused material
İş programı imalatı|Scheduled work
Göz düzeltmesi: gözsüz girilen saha iadesi ilgili göze aktarıldı|Bin correction: site return entered without a bin moved to the right bin
Sevk irsaliyesi ile teslim alındı|Received with the delivery note
Hasarlı / reddedilen malzeme iadesi|Return of damaged / rejected material
Transfer girişi|Transfer receipt
Kısmi teslimat|Partial delivery
Saha iadesi|Return from site
Göz düzeltmesi|Bin correction
Tam teslimat|Full delivery
Döngüsel sayım|Cycle count
Teslimatta hasar / eksik tespiti|Damage / shortage found on delivery
Eksik miktar, bakiye bekleniyor|Short quantity, balance awaited
Hasarlı / şartname dışı, iade edildi|Damaged / off specification, returned
İskele elemanları ve el aletleri|Scaffolding parts and hand tools
Pompa hortumu # m|Pump hose # m
Montaj ekipmanı ve sehpalar|Installation equipment and trestles
Kaynak makinesi # ad|Welding machine # pcs
kablo makarası # ad|cable reel # pcs
İskele dikmesi # ad|Scaffold standard # pcs
platform # ad|platform # pcs
Kaynak makineleri ve kablo makaraları|Welding machines and cable reels
Yalıtım malzemesi # rulo|Insulation material # rolls
Kontrol edildi|Checked
Liste ile sayım uyuşmuyor|Count does not match the list
Sevkiyat seferi #|Shipment voyage #
TEST sefer — İzmit → Şantiye|TEST voyage — İzmit → Site
Planlı sefer|Scheduled voyage
Sevk planına göre|Per the dispatch plan
Sorunsuz|No issues
Belge eksikliği nedeniyle gümrükte bekletildi|Held at customs due to missing documents
Gümrükleme ve elleçleme|Customs clearance and handling
Navlun bedeli|Freight charge
Aylık maliyet gözden geçirme tahmini|Monthly cost review forecast
Demir fiyat artışı nedeniyle tahmin yükseltildi|Forecast raised due to the rebar price increase
Sipariş #|Order #

Gümrük belgesi tamamlama|Completing customs documents
Taşeron mobilizasyonu|Subcontractor mobilisation
Vinç kurulum izni|Crane erection permit
Şaft ölçüleri netleştirme|Confirming shaft dimensions
Çizim revizyonu talebi|Drawing revision request
Malzeme numune onayı|Material sample approval
Geçici enerji kapasite artışı|Temporary power capacity increase
Acil menhol ihtiyacı|Urgent manhole requirement
Isı yalıtımı (bodrum perdesi)|Thermal insulation (basement wall)
Tork anahtarı alımı|Torque wrench purchase
Tırmanır kalıp teklifi|Climbing formwork quote
Trafik işaretleri: numune ve sertifika|Traffic signs: sample and certificate
Cam bölme ve kapılar|Glass partitions and doors
Peyzaj drenaj kanalı siparişi|Landscape drainage channel order
Cephe paneli numune onayı|Facade panel sample approval
Disiplinler arası koordinasyon gerektiren açık konu; takip kartı.|Open item needing interdisciplinary coordination; follow-up card.
İki üreticiyle sahada toplantı yapıldı; fiyatlar bekleniyor.|Meeting held on site with two manufacturers; prices awaited.
Tasarım revizyonu bekleniyor.|Waiting for the design revision.
Sertifika ve pasaportlar kaliteye iletildi; destek çizimleri bekleniyor.|Certificates and passports sent to quality; support drawings awaited.
Avans %# + malzeme hazır olunca %#.|#% advance + #% when the material is ready.
Sözleşme taslağı birimde.|Contract draft is with the department.
Malzeme geldi, sertifika teslim edildi.|Material arrived, certificate handed over.
Teknik sorular tedarikçiye iletildi.|Technical questions sent to the supplier.
Saha # gün içinde istiyor; tek kaynak gerekçesi yazıldı.|Site needs it within # days; single source justification written.
Numuneler geldi, işveren renk seçimini yapacak.|Samples arrived, the client will choose the colour.
İşveren kararı bekleniyor.|Waiting for the client's decision.
Tasarım ofisinin revize çizimi gelene kadar; RFQ beklemede.|Until the design office's revised drawing arrives; RFQ on hold.
Konu toplantıda görüşüldü, sorumluya iletildi.|Discussed in the meeting and passed to the person responsible.
Yanıt bekleniyor; hatırlatma gönderildi.|Waiting for a reply; reminder sent.
Durum → contract|Status → contract
Durum → rfq|Status → rfq
Durum → hold|Status → hold
Durum → waiting|Status → waiting
Durum → done|Status → done
Durum → sourcing|Status → sourcing
Durum → approval|Status → approval
Durum güncellemesi istendi.|Status update requested.
Revize termin: — → # — tasarım revizyonu nedeniyle|Revised due date: — → # — due to the design revision
Gelen bilgi ekibe paylaşıldı.|Incoming information shared with the team.
Kart açıldı; ilgili birim bilgilendirildi.|Card opened; the department was informed.

Şantiye geneli|Whole site
# pano odası|# panel room
# çekirdek A|# core A
# otopark|# car park
Geçici elektrik panolarının yenilenmesi|Replacing temporary electrical panels
Saha tahliye planının güncellenmesi|Updating the site evacuation plan
Hasar gören pano kapağı|Damaged panel door
Kanal askısı altı yükseklik yetersiz|Not enough headroom under the duct support
Sprinkler başlıkları jet fana çok yakın|Sprinkler heads too close to the jet fan
Yangın tüplerinin yerleşimi|Placement of fire extinguishers
İskele korkuluklarının tamamlanması|Completing scaffold guard rails
Yükseltilmiş döşeme altında su ve nem|Water and damp under the raised floor
Cephe numunesinin yenilenmesi|Redoing the facade mock-up
Cepheden gelen su kesilmeden döşeme kapatılmış.|The floor was closed before the water from the facade was stopped.
Duman tahliye konseptinin ilgili maddelerine aykırılık (orijinal metin).|Non-compliance with the relevant clauses of the smoke extraction concept (original text).
Zemin ile kanal askısı arası # cm.|# cm between the floor and the duct support.

Asansör tedarikçisi teknik soru listesinin yanıtlanması|Answering the lift supplier's technical questions
Beton döküm programının güncellenmesi|Updating the concrete pour programme
Mekanik sistem basınç testleri için dokümantasyon hazırlanacak|Documentation to be prepared for the mechanical pressure tests
Yangın pompası siparişinin teyidi|Confirming the fire pump order
Kablo tavası güzergah çakışmasının çözülmesi|Resolving the cable tray route clash
Cephe mock-up onayının tamamlanması|Completing the facade mock-up approval
Kazan dairesi ekipman yerleşim onayının alınması|Getting approval for the boiler room equipment layout
Kullanılmayan döşeme geçiş delikleri için kapatma detayı oluşturulacak|A closing detail to be made for unused slab openings
Tork anahtarlarının kalibrasyon süreci hızlandırılacak|Torque wrench calibration to be sped up
İş programı kurtarma planının sunulması|Submitting the schedule recovery plan
Revize kalıp çizimlerinin sahaya dağıtılması|Distributing revised formwork drawings to site
Soğuk hava çalışma koşulları için ekip eğitimi|Team training for cold weather work
Uzatma kablosu yerden geçirilmiş.|Extension lead run along the floor.
Strafor levhalar önlem alınmadan açıkta.|Polystyrene boards left exposed without precautions.
Yanıcı malzeme ateşli işe yakın.|Flammable material close to hot work.
Kaçış yolu kapalı.|Escape route blocked.
Döşeme boşluğu kapatılmamış.|Floor opening not covered.
İskele etiketi güncel değil.|Scaffold tag out of date.
Moloz ve atık çalışma alanında bırakılmış.|Rubble and waste left in the work area.
Kablo makaralarında stoper yok.|No chocks on the cable reels.
Seyyar korkuluk çalışma sonrası yerine takılmamış.|Removable guard rail not put back after the work.
Atık ve malzemeler çalışma sonrası alanda bırakılmış.|Waste and materials left in the area after the work.
Malzeme istifi devrilme riski taşıyor.|Material stack at risk of toppling.
Yanıcı kimyasallar kimyasal ambar dışında istiflenmiş.|Flammable chemicals stacked outside the chemical store.
Kapak ve korkuluk takılsın.|Fit a cover and guard rail.
Atıklar konteynere taşınmalı, alan günlük temizlenmeli.|Move waste to the container and clean the area daily.
Kıvılcım almayan branda ile örtülmeli.|Cover with a spark-resistant sheet.
Malzeme uzaklaştırılsın.|Remove the material.
Askı ile taşınsın.|Carry it on hangers.
İstif yüksekliği sınırlansın.|Limit the stacking height.
Yol açılsın ve işaretlensin.|Clear and mark the route.
Makaralara stoper konulmalı.|Fit chocks to the reels.
Gün sonu temizliği zorunlu olsun.|Make end-of-day cleaning mandatory.
İskele kontrol edilsin.|Inspect the scaffold.
Korkuluk derhal yerine takılmalı; boşluk bariyerlenmeli.|Refit the guard rail at once and barrier the opening.
Kimyasal ambara teslim edilmeli.|Hand over to the chemical store.
Boyalar kimyasal ambara teslim edildi.|Paints handed over to the chemical store.
Düzeltildi, fotoğraf arşivde.|Corrected, photo archived.
Alan temizlendi, fotoğraf eklendi.|Area cleaned, photo attached.
İşveren deposu #|Client's store #
Tedarikçi deposu + merkez depo|Supplier's store + central store
Kapı yoğunluğu; vinç meşgul|Gate congestion; crane busy
evrak gelmedi (demo)|document did not arrive (demo)
araç yoktu (demo)|no vehicle (demo)
personel izinli (demo)|staff on leave (demo)
sistem yavaştı (demo)|system was slow (demo)
satinalma|procurement
genel|general
kalite|quality
lojistik|logistics
ambar|warehouse
saha|site
sozlesme|contract
Kilogram|Kilogram
Metre|Metre
aks A-D|axes A-D
Aks C-D|Axes C-D
aks #|axis #
Aks C-D / #|Axes C-D / #
Giriş yolu|Access road
çekirdek C|core C
Pompa arızası nedeniyle döküm # saat gecikti.|Pour delayed # hours due to a pump failure.
Numune alındı.|Sample taken.
Fiş saha kapısında onaylandı.|Ticket approved at the site gate.
Fiş miktarı faturayla uyuşmuyor.|Ticket quantity does not match the invoice.
boş ve dolu kantar, araç plakası|empty and full weighbridge, vehicle plate
Cephe bağlantı elemanları|Facade fixings
Yükseltilmiş döşeme panelleri ve ayakları|Raised floor panels and pedestals
# °C (boya, yapıştırıcı)|# °C (paint, adhesive)
# °C, bağıl nem en fazla %#|# °C, relative humidity max. #%
Gece ısıtıcı devreden çıkmış; termostat ayarlandı, ürünler kontrol edildi.|Heater tripped overnight; thermostat adjusted, products checked.
Havalandırma / ısıtma artırıldı.|Ventilation / heating increased.
Ölçüm normal.|Reading normal.
Cephe iskelesi (modüler)|Facade scaffolding (modular)
Ofis konteyneri|Office container
Ofis konteyneri # m|Office container # m
Sıhhi konteyner|Sanitary container
Makaslı platform # m|Scissor lift # m
Jeneratör # kVA|Generator # kVA
Galeri boşluğu|Atrium void
Kuzey cephe|North facade
Saha ofisi|Site office
Şantiye girişi|Site entrance
Tedarikçi fabrikası|Supplier's factory
Tasarım & kalite|Design & quality
Tasarım &amp; kalite|Design &amp; quality

Pompa mekanik salmastra yedek seti|Pump mechanical seal spare set
Taşyünü yalıtım şiltesi # mm|Stone wool insulation blanket # mm
LNG yükleme kolu modülü #|LNG loading arm module #
Çelik boru API #L # #" STD|Steel pipe API #L # #" STD
Çelik boru API #L # #" #|Steel pipe API #L # #" #
# # profil|# # section
# # # profil|# # # section
Basınç transmitteri # mA HART|Pressure transmitter # mA HART
Küresel vana #" ## RF (sandık)|Ball valve #" ## RF (crated)
Küresel vana #" # RF (sandık)|Ball valve #" # RF (crated)
LED projektör # W #|LED floodlight # W #
Ofis konteyneri mobilya seti|Office container furniture set
Distilasyon kolonu # alt segment|Distillation column # lower section
İnşaat demiri # #|Reinforcing steel # #
Saha IT ekipmanı (switch, kamera)|Site IT equipment (switch, camera)
Prekast beton bariyer New Jersey|Precast New Jersey concrete barrier
Termokupl K tipi # uçlu|Type K thermocouple, #-point
Paletli ekskavatör # t (kiralık, mobilizasyon)|Crawler excavator # t (rented, mobilisation)
Paletli ekskavatör # t|Crawler excavator # t
Kule vinç # t|Tower crane # t
Flanş ve fitting seti ##|Flange and fitting set ##
Flanş ve fitting seti #|Flange and fitting set #
Prekast köprü kirişi # m (I-kiriş)|Precast bridge girder # m (I-girder)
Kompresör paketi # (skid)|Compressor package # (skid)
Kamp konteyneri # m (yatakhane)|Camp container # m (dormitory)
Galvaniz ızgara # (paletli)|Galvanised grating # (palletised)
Bitümlü bağlayıcı # (#)|Bituminous binder # (#)
Reaktör # (hidrokraker)|Reactor # (hydrocracker)
Güç transformatörü # kV # MVA|Power transformer # kV # MVA
GRP boru # #|GRP pipe # #
Buhar tamburu #|Steam drum #
KKD kiti (baret, gözlük, eldiven)|PPE kit (hard hat, goggles, gloves)
Alüminyum kaplama sacı # mm (bobin)|Aluminium cladding sheet # mm (coil)
#. taraf yükü (içerik gizli)|Third-party cargo (contents confidential)
Spiral sargılı conta #"-#" (karışık)|Spiral wound gasket #"-#" (mixed)

Beton dökümü #|Concrete pour #
Boru ve fitting teslimi|Pipe and fitting delivery
Ekip ve ekipman sevki takibi|Following up crew and equipment dispatch
Kablo ve tava teslimi|Cable and tray delivery
Çekirdek perde boşluk detayları için bilgi bekleniyor|Waiting for information on core wall opening details
#. kat kolon kalıbı|Level # column formwork
İnşaat demiri teslimatı Ø#|Rebar delivery Ø#
Kalıp malzemesi teslimi|Formwork material delivery
B blok #. kat döşeme #|Block B level # slab #
Hava koşulu kaynaklı duruş|Stoppage due to weather
Nervürlü demir teslimi|Ribbed rebar delivery
Kum fırtınası|Sandstorm
Kar yağışlı|Snowy
Açık, çok sıcak|Clear, very hot
Yağmurlu|Rainy
Açık|Clear
Sağanak yağış|Heavy showers
Yoğun kar ve don|Heavy snow and frost
Açık, tozlu|Clear, dusty
Parçalı bulutlu|Partly cloudy
B blok #. kat kolon ve perde kalıbı tamamlandı; #. kat döşeme betonu döküldü (# #).|Block B level # column and wall formwork completed; level # slab concrete poured (# #).
Gecikme yok.|No delay.
Mimari revizyon bekleniyor: çekirdek perde boşlukları (RFI açık).|Waiting for the architectural revision: core wall openings (RFI open).
Aşırı sıcak: öğle saatlerinde mola uzatıldı.|Extreme heat: midday break extended.
Sağanak yağış nedeniyle dış imalatlar kısmen durdu.|External works partly stopped due to heavy showers.
Onaylı çizim revizyonu bekleniyor.|Waiting for the approved drawing revision.
Malzeme sevkiyatı gecikti.|Material shipment delayed.
Kum fırtınası nedeniyle dış imalatlar kısmen durdu.|External works partly stopped due to a sandstorm.
Yoğun kar ve don nedeniyle dış imalatlar kısmen durdu.|External works partly stopped due to heavy snow and frost.
İSG denetimi sonrası iskele yenileme|Scaffold renewal after the HSE audit
Kış koşulları, kısa gün|Winter conditions, short day
Malzeme bekleme|Waiting for material
Aşırı soğuk (-#°C), dış işler durdu|Extreme cold (-#°C), external works stopped
Aşırı soğuk (#°C), dış işler durdu|Extreme cold (#°C), external works stopped
Ramazan: kısaltılmış mesai|Ramadan: shortened hours
Güvenlik kısıtı, sahaya erişim sınırlı|Security restriction, limited site access
Kum fırtınası, saha çalışması kısıtlandı|Sandstorm, site work restricted
Yüksek sıcaklık, öğle arası uzatıldı|High temperature, lunch break extended
Teslim öncesi yoğunluk|Pre-handover rush
Gecikme telafisi için uzun mesai|Long hours to recover delay
Devamsızlık yüksek|High absenteeism
Taşeron ödeme anlaşmazlığı, iş yavaşlatma|Subcontractor payment dispute, go-slow
Açılış öncesi yoğunluk|Pre-opening rush
Sel ve yoğun yağış|Flood and heavy rain
Ekipman arızası, kısmi duruş|Equipment failure, partial stoppage
Plana uygun çalışma|Work on plan
Kolon kalıp ve donatı kontrolü|Column formwork and rebar check
Döşeme donatı kontrolü|Slab rebar check
B blok #. kat|Block B level #
B blok #. kat kenar|Block B level # edge
B blok #. kat aks #|Block B level # axis #
A blok bodrum|Block A basement
B blok cephe|Block B facade
Uygun.|Compliant.
Uygun değil; NCR açıldı.|Not compliant; NCR opened.
Küçük notlarla kabul.|Accepted with minor comments.
Türbin binası|Turbine building
Depo sahası|Storage yard
Şantiye yolu|Site road
Kazı alanı|Excavation area
KKD eksikliği: baret / gözlük.|Missing PPE: hard hat / goggles.
Kalıp panosu düşme tehlikesi atlatıldı.|Near miss: a formwork panel almost fell.
Geri manevra yapan kamyon yayaya yaklaştı.|A reversing truck came close to a pedestrian.
Göze çapak kaçtı; hastanede tedavi edildi.|Debris in the eye; treated in hospital.
Yürüyüş yolunda malzeme istifi vardı.|Material stacked on the walkway.
El / parmakta küçük kesik; revirde pansuman yapıldı.|Minor hand / finger cut; dressed at the first aid room.
İş makinesi geçici çite ve aydınlatma direğine çarptı.|Plant hit the temporary fence and a lighting pole.
Vinç yükü altından personel geçti.|A worker passed under a crane load.
Forklift yaya yolunda park edilmiş.|Forklift parked on the walkway.
Elektrik panosu kapağı açık bırakılmıştı.|Electrical panel door had been left open.
Hidrolik yağ sızıntısı toprağa döküldü.|Hydraulic oil leaked onto the soil.
Yüksekte emniyet kemeri bağlanmadan çalışma gözlendi.|Work at height seen without the harness clipped on.
Korkuluk eksik döşeme kenarında malzeme düşmesi.|Material fell from a slab edge with no guard rail.
Kazı kenarında korkuluk eksikti.|Guard rail was missing at the excavation edge.
Seyyar merdivenden düşme sonucu ayak bileği incinmesi.|Sprained ankle after a fall from a portable ladder.
Enerjili kabloya kazı sırasında yaklaşıldı.|A live cable was approached during excavation.
Eksik koruyucu önlem|Missing protective measure
Toolbox eğitimi eksikliği|Lack of toolbox talk
Gözetim yetersizliği|Inadequate supervision
Talimata uyulmaması|Instruction not followed
Yetersiz alan düzeni|Poor housekeeping
Ekip uyarıldı ve eğitim verildi.|Team warned and trained.
Alan bariyerlendi.|Area barriered off.
Korkuluk ve işaretleme tamamlandı.|Guard rails and signage completed.
Makine kontrol listesi yenilendi.|Machine checklist renewed.
Toolbox konuşması yapıldı.|Toolbox talk held.
Tesisat montaj yöntem açıklaması|Services installation method statement
#. kat kalıp planı|level # formwork plan
B blok #. kat kalıp planı|Block B level # formwork plan
İlk yayın|First issue
İnceleme yorumları işlendi|Review comments incorporated
Uygulama için yayın|Issued for construction
Kümülatif imalat yüzdesi|Cumulative progress percentage
İş programına göre|Per the work programme

Tedarikçi çıkış tarihi # olarak teyit edildi; fotoğraflar alındı.|Supplier dispatch date confirmed as #; photos received.
Laydown alanı # ayrıldı.|Laydown area # reserved.
Transit beyanname # açıldı, teminat taşıyıcıda.|Transit declaration # opened, guarantee held by the carrier.
Navlun bütçesi WPS # kaleminden; sapma yok.|Freight budget from WPS item #; no variance.
Şantiye kapısı # açık; gece varışta bekleme alanı #.|Site gate open #; waiting area # for night arrivals.
Tabii.|Sure.
Yükün içine/üstüne yerleştirildi; konumlar Find My ağı üzerinden yaklaşık gelir.|Placed in/on the cargo; locations arrive approximately via the Find My network.
Gabari eskort aracı|Oversize load escort vehicle
Eskort aracı tracker|Escort vehicle tracker
şoför uygulaması|driver app
ETA (#) ihtiyaç tarihini (#) aşıyor: tedarikçi ve taşıyıcıyla hızlandırma|ETA (#) is later than the required date (#): expedite with supplier and carrier
Gabari geçiş izni ve eskort teyidi (izin no #)|Oversize transit permit and escort confirmation (permit no. #)
Navlun faturasının WPS dağıtımı ve taşıma PO kapanışı|Allocate the freight invoice to WPS and close the transport PO
Boşaltma için # t paletli vinç ve kaldırma planı|# t crawler crane and lifting plan for unloading
Sınır geçişi için evrak seti kontrolü (fatura, paket listesi, menşe, #)|Check the border crossing documents (invoice, packing list, origin, #)
Gecikme nedeni ve bekleme ücreti (detention) değerlendirmesi|Assess the delay cause and detention fee
Varışta araç üstü muayene, Kamyon Boşaltma Protokolü ve MRR açılışı|On arrival: on-truck inspection, truck unloading protocol and MRR
Şoför sürüş/dinlenme süresi aşımı kontrolü|Check driver driving/rest time limits
Feribot sırası bekleniyor, liman sahasındayız.|Waiting for the ferry queue, we are in the port area.
Feribota yüklendik, tahmini varış # saat.|Loaded on the ferry, estimated arrival in # hours.
Zorunlu mola, # dk.|Mandatory break, # min.
Şantiye kapısına vardık, boşaltma sırası bekliyoruz.|We reached the site gate, waiting to unload.
Lastik patladı, değiştirildi, # saat kayıp.|Flat tyre, replaced, # hours lost.
Yükleme bitti, # kalem sayıldı, irsaliye imzalandı.|Loading finished, # items counted, delivery note signed.
Yükleme tamamlandı, mühür no #.|Loading completed, seal no. #.
Branda ve spanzetler kontrol edildi.|Tarpaulin and ratchet straps checked.
Günlük # saat sürüş doldu, # saat dinlenmedeyim.|Daily # hours of driving reached, resting for # hours.
Mühür fotoğrafı yüklendi.|Seal photo uploaded.
Kantar yapıldı, boşaltma alanına yönlendirildik.|Weighed, directed to the unloading area.
Kum fırtınası nedeniyle polis yolu kapattı.|Police closed the road due to a sandstorm.
Eskort araçları ile birlikte hareket ediyoruz, gece konvoyu.|Moving with escort vehicles, night convoy.
Polis eşliğinde gabari geçişi bekleniyor.|Waiting for the police-escorted oversize passage.
Köprü altı yükseklik kontrolü yapıldı, geçiş uygun.|Bridge clearance checked, passage is fine.
Yolda yol çalışması, tek şerit, # saat gecikme.|Roadworks, single lane, about # hours delay.
Yük fotoğrafı yüklendi (# adet), hasar yok.|Cargo photos uploaded (#), no damage.
Merkezden # m öne|# m forward of centre
# Şantiye ve mühendislik|# Site and engineering
Kontrol ve onay alındı|Checked and approved
Açık MR listesi|Open MR list
Yeni MR'lar|New MRs
Teslim süresi ROS ile uyumlu mu|Is the lead time compatible with ROS
Alıcı ataması|Buyer assignment
RFQ açılacaklar|RFQs to be opened
Geciken PO'lar|Late POs
Teknik değerlendirme tablosu (TBE)|Technical bid evaluation (TBE)
Expediting özeti|Expediting summary
Girdi belgeleri toplandı|Input documents collected
Ticari karşılaştırma|Commercial comparison
İşveren yanıtı bekleniyor.|Waiting for the client's reply.
Tamamlandı, çıktı dosyaya eklendi.|Completed, output added to the file.
Çalışma sürüyor, haftalık toplantıda güncellenecek.|Work in progress, will be updated at the weekly meeting.
Teklif tablosu ekte; en uygun teklif #. sırada, teslim # hafta.|Quote table attached; the best quote ranks #, delivery # weeks.
Teknik uygun.|Technically acceptable.
Aylık taşıyıcı performans değerlendirmesi|Monthly carrier performance review
Haftalık satın alma durum raporu|Weekly procurement status report
Günlük MR kontrolü (alıcı ataması)|Daily MR check (buyer assignment)
Uyarı merkezinde "RFQ'ya çıkmamış" ve "alıcısı atanmamış" listelerini aç; her kalem için RFQ aç, mevcut RFQ'ya ekle ya da gerekçesini koordinasyon kartına yaz.|Open the "not yet on RFQ" and "no buyer assigned" lists in the alert centre; for each item open an RFQ, add it to an existing RFQ or write the reason on the coordination card.
Faturalar ve 3'lü eşleşme ekranında istisnaları maliyet birimiyle kapat.|Close the exceptions on the invoices and 3-way match screen with the cost team.
Liste sıfırlandı ya da her kalemde not var.|The list is cleared or every item has a note.
İki haftalık koordinasyon toplantısı #|Fortnightly coordination meeting #
Haftalık satın alma koordinasyon|Weekly procurement coordination
İlerleme, engeller, teslim tarihleri ve riskler görüşüldü.|Progress, blockers, delivery dates and risks were discussed.

Saha: geçici aydınlatma malzemesi talebi|Site: request for temporary lighting material
Taşıyıcı sistem paketi|Structural system package
Beton çerçeve sözleşmesi call-off ##|Concrete framework agreement call-off ##
Beton çerçeve sözleşmesi call-off #|Concrete framework agreement call-off #
Temel ve altyapı paketi|Foundation and infrastructure package
Teknik değerlendirme — mekanik ofis görüşü|Technical evaluation — mechanical office opinion
Elektrik panoları VDRL kontrolü|Electrical panels VDRL check
Chiller RFQ teklif karşılaştırması|Chiller RFQ quote comparison
Gümrük beyannamesi — #|Customs declaration — #
Mekanik, elektrik ve ince işler paketi|Mechanical, electrical and finishing package
Ticari değerlendirme — fiyat farkı açıklaması|Commercial evaluation — explanation of price difference
Vinç kurulum alanı zemin etüdü eksik|Soil investigation missing for the crane erection area
Chiller PO onayı — # adet # kW|Chiller PO approval — # units # kW
Mekanik paket satın almaları — Blok A|Mechanical package procurement — Block A
Devreye alma ve teslim paketi|Commissioning and handover package
Pompa grubu ETA > ROS — tedarikçiyle görüş|Pump set ETA > ROS — talk to the supplier
Pompa grubu ETA &gt; ROS — tedarikçiyle görüş|Pump set ETA &gt; ROS — talk to the supplier
Planlama ile ROS tarihlerini teyit et|Confirm ROS dates with planning
Kablo tavası RFQ — # tedarikçi|Cable tray RFQ — # suppliers
Kablo tavası için alternatif tedarikçi araştır|Look for an alternative cable tray supplier
OOG sevkiyat güzergâh etüdü — reaktör kabı|OOG shipment route survey — reactor vessel
Kalıp iskelesi teslim tutanağı|Formwork scaffold handover record
Yangın pompası teknik şartname revizyonu|Fire pump specification revision
Etüt gelmeden kurulum yapılmaz.|No erection before the investigation report arrives.
# tedarikçi, # × # kW.|# suppliers, # × # kW.
Teknik değerlendirme tablosu ve ticari karşılaştırma ekte olacak.|Technical evaluation table and commercial comparison to be attached.
HVAC, pompalar, yangın: RFQ → PO → expediting.|HVAC, pumps, fire: RFQ → PO → expediting.
Hedef: ROS'tan # hafta önce sipariş.|Target: order # weeks before ROS.
Seçilen teklifin PO onayı.|PO approval for the selected quote.
Tahmini bedel # USD.|Estimated value # USD.
Bekleme nedeni: tasarım revizyonu (IFC Rev.C) bekleniyor.|Reason for waiting: design revision (IFC Rev.C) awaited.
Toplantı: #|Meeting: #
Sorumlu: Mekanik grup|Responsible: Mechanical group
Sorumlu: İSG|Responsible: HSE
Sorumlu: Tasarım|Responsible: Design
Sorumlu: Ambar|Responsible: Warehouse
Bekleniyor: İşveren|Waiting for: Client
Bekleniyor: Tasarım / dizayn ofisi|Waiting for: Design office
OOG: izin, eskort ve güzergâh etüdü zorunlu (#).|OOG: permit, escort and route survey required (#).
İlgili çizim, şartname ve toplantı kararı referans alınarak tamamlanacak; çıktı proje dosyasına eklenecek.|To be completed with reference to the drawing, specification and meeting decision; output goes into the project file.
Bodrum kat duşlarda yalıtım bindirmesi eksik.|Waterproofing overlap missing in the basement showers.
Fotoğraf ekte.|Photo attached.
Otomasyon: ETA # gün sonra, ROS # gün sonra (#).|Automation: ETA in # days, ROS in # days (#).
Proje iş paketi.|Project work package.
Şantiye tesisleri için # adet projektör.|# floodlights for the site facilities.
Bekleme nedeni: Tasarım ofisinin revize çizimi gelene kadar; RFQ beklemede.|Reason for waiting: until the design office's revised drawing arrives; RFQ on hold.
Düzeltici faaliyet planı alındı ve takip ediliyor.|Corrective action plan received and being followed up.
Uygunsuzluk sahada fotoğraflandı, sorumlu firmaya bildirildi.|Non-conformity photographed on site and reported to the responsible company.
Yeniden işçilik ve malzeme.|Rework labour and material.
Şantiye satın alma|Site procurement
Saha yönetimi|Site management

Beton sınıfı ve kür koşulları|Concrete grade and curing conditions
Mekanik şaft revizyonu değişiklik talebi|Change request for mechanical shaft revision
Saha erişim yolunun yeniden düzenlenmesi|Rearranging the site access road
Haftalık koordinasyon toplantısı tutanağı|Weekly coordination meeting minutes
Onay için çizim gönderimi|Drawing submission for approval
Cephe ankraj noktaları hakkında bilgi talebi|Request for information on facade anchor points
İSG ve saha çalışma saatleri duyurusu|HSE and site working hours announcement
Hakediş ve ödeme takvimi|Progress payment and payment schedule
Malzeme ve numune onay sunumu|Material and sample approval submittal
İmalata uygun (IFC) paftalar|Issued for construction (IFC) drawings
Süre uzatımı ve program güncellemesi|Extension of time and programme update
Temel donatı detayında uyumsuzluk|Discrepancy in the foundation rebar detail
İlgili yazınız incelenmiştir; görüş ve onayımız ekte sunulur.|Your letter has been reviewed; our comments and approval are attached.

Kompresör # kiralama|Compressor # rental
Aylık hakediş ile takip edilir.|Tracked through the monthly progress payment.
Şantiye parkı|Site yard
Demo filo kaydı.|Demo fleet record.
Güncel belge dosyada.|The current document is on file.
Saha iş programı gereği ekipman talebi.|Equipment request required by the site programme.
Planlama ile uygun bulundu.|Approved with planning.
Mevcut ekipman yeterli görüldü.|Existing equipment considered sufficient.
Saha › Ekipman kaydından aktarıldı|Transferred from the Site › Equipment record
Planlama onaylı görevlendirme.|Assignment approved by planning.
Arıza nedeniyle duruş.|Downtime due to breakdown.
Normal vardiya.|Normal shift.
Küçük eksikler giderilecek.|Minor defects to be fixed.
Muayene bulgusu giderilmesi|Fixing the inspection finding
Periyodik bakım # saat|Periodic maintenance # hours
Motor hararet arızası|Engine overheating
Lastik / palet hasarı|Tyre / track damage
Alternatör arızası|Alternator failure
Hidrolik hortum patlağı|Burst hydraulic hose
Şanzıman sorunu|Transmission problem
Güncel arıza: hidrolik / motor|Current fault: hydraulic / engine
Planlı onarım: aşınan parça değişimi|Planned repair: replacing worn parts
Makine sahada durdu; parça ve servis takibi yapılıyor.|Machine stopped on site; parts and service being followed up.
Atölye iş emri; yapılan işlemler ve parçalar kayıt altında.|Workshop order; work done and parts recorded.
İşlem kaydedildi.|Work recorded.
Yedek parça bekleniyor.|Waiting for spare parts.
# panosu|# board
Zon #|Zone #
Km #|Km #
Teknik bina|Technical building
Eski transmittal: #|Old transmittal: #
Hazırlayan: Proje ofisi|Prepared by: Project office
Hazırlayan: Örnek Mekanik Taahhüt|Prepared by: Örnek Mekanik Taahhüt
Yorumlar işlendi.|Comments incorporated.
Tasarım çizimi onayı|Design drawing approval
Malzeme onayı|Material approval
Disiplin ve müşavir incelemesi.|Discipline and consultant review.
Süre içinde.|Within time.
Yanıt süresi aşıldı; hatırlatma gönderildi.|Response time exceeded; reminder sent.

Teknik şartname bölüm #|Specification section #
Teslim paketi #|Handover package #
Vana etiketi yok|Valve tag missing
Aydınlatma armatürü çalışmıyor|Light fitting not working
Korkuluk montajı eksik|Guard rail installation incomplete
Menfez kapağı takılmamış|Grille cover not fitted
Şap yüzeyinde çatlak|Crack in the screed
Derz dolgusu eksik|Joint filler missing
Kablo rakoru sızdırmazlığı eksik|Cable gland not sealed
Kapı kasası boya rötuşu|Door frame paint touch-up
Teslim öncesi gezide tespit edildi; fotoğraf ve konum kayda alındı.|Found on the pre-handover walk; photo and location recorded.
mahal #|room #
İzolasyon test cihazı|Insulation tester
Beton test çekici|Concrete test hammer
Manometre # bar|Pressure gauge # bar
Tork anahtarı|Torque wrench
Nivo|Level
Yıllık kalibrasyon planında.|In the annual calibration plan.
Beton küp # gün #|Concrete cube # days #
Karakteristik dayanım ≥ # MPa|Characteristic strength ≥ # MPa
Kabul kriteri ≥ # (%)|Acceptance criterion ≥ # (%)
# küp numune alındı.|# cube samples taken.
Müşavir huzurunda yapıldı.|Done in the presence of the consultant.
İç kalite tetkiki|Internal quality audit
İşveren tetkiki|Client audit
Taşeron kalite tetkiki|Subcontractor quality audit
Tedarikçi tetkiki|Supplier audit
Saha kalite süreçleri ve kayıtları|Site quality processes and records
Planlandı.|Planned.
Süreçler genel olarak uygun; bulgular takip listesinde.|Processes generally compliant; findings are on the follow-up list.
KK mühendisi|QC engineer
Kontrol mühendisi|Supervision engineer
Genel giderden HVAC paketine aktarım|Transfer from overheads to the HVAC package
HVAC kapsam netleşmesi|HVAC scope clarification

Medikal ekipman yerleşimi revizyonu|Medical equipment layout revision
Akreditif ve ödeme kanalı değişimi ek maliyeti|Extra cost of changing the letter of credit and payment channel
Viyadük temel tipi değişikliği|Viaduct foundation type change
Yangın senaryosu revizyonu|Fire scenario revision
Kiracı talebiyle food court genişletme|Food court extension requested by the tenant
Zemin iyileştirme ilavesi|Additional ground improvement
İlave soğutma kulesi hücresi|Additional cooling tower cell
Geciken işveren ödemeleri finansman maliyeti|Financing cost of late client payments
Dicle taşkını: kazık imalatı durdu (mücbir sebep)|Tigris flood: piling stopped (force majeure)
Yangın mühendisliği ruhsat şartı|Fire engineering permit condition
Cephe malzemesi değişimi|Facade material change
Atıl ekipman ve işçilik maliyeti|Idle equipment and labour cost
Ameliyathane HVAC kapasite artışı|Operating theatre HVAC capacity increase
Kazık boyu artışı|Increased pile length
Sanat yapısı revizyonu|Engineering structure revision
Bodrum su yalıtımı tasarım değişikliği|Basement waterproofing design change
İthal türbin ekipmanı teslim gecikmesi|Late delivery of imported turbine equipment
Beton ve çelik fiyat artışı talebi|Claim for concrete and steel price increase
Kamulaştırma gecikmesi: # km kesim teslim edilemedi|Expropriation delay: # km section could not be handed over
Cephe akustik şartı|Facade acoustic requirement
Kiracı ara kat ilavesi|Tenant mezzanine addition
Gaz hattı bağlantı noktası değişikliği|Gas line tie-in point change
Soğuk hava çalışma kaybı|Lost work due to cold weather
Talep durumu ve süre etkisi kayıt altında.|Claim status and time impact are recorded.
Olay: #|Event: #
Taşeron ek işi|Subcontractor extra work
# kaynaklı|Arising from #
Paket aktarımı|Package transfer
Kesin hesap (final account)|Final account
Ek iş bedeli|Extra work value
Onay bekleyen imalat|Work awaiting approval
Faturası gelmeyen taşeron işi|Subcontractor work not yet invoiced
Örnek kalıp ve iskele gideri (demo)|Sample formwork and scaffolding cost (demo)
Örnek şantiye genel giderleri (demo)|Sample site overheads (demo)
Demo (wave #)|Demo (wave #)
Sözleşme öncesi; işe başlama #|Pre-contract; start of work #
Ambalajlı teslim|Delivered packaged
Nivo ve aksesuar kirası|Level and accessories rental
Şantiye dağıtım panosu|Site distribution panel
Ölçüm kazığı ve işaretleme seti|Survey peg and marking set
Stabilize dolgu|Stabilised fill
Metraj listesine göre|Per the quantity take-off

Kısmi sevkiyat kabul edilir; teknik föy ve sertifikalar teklife eklenmelidir.|Partial shipment is accepted; data sheets and certificates must be attached to the quote.
Teslim tarihi RFQ ile aynıdır.|The delivery date is the same as in the RFQ.
Teslim süresi ve kısmi sevkiyat kabul ediliyor mu?|Are the lead time and partial shipment accepted?
Teknik föy eki gerekli mi?|Is a data sheet attachment required?
Birim fiyat teslim dahil|Unit price includes delivery
Eşleştirme bekliyor|Awaiting matching
Miktar farkı: irsaliye ile uyuşmuyor|Quantity difference: does not match the delivery note
Üç yönlü eşleşme tamam|Three-way match complete
Mal kabul ile eşleştirildi|Matched with goods receipt
Temel ve bodrum teslimatı|Foundation and basement delivery
Program gecikmesi kesintisi|Schedule delay deduction
Kesinti yok|No deduction
Aylık hakediş|Monthly progress payment
Karkas betonarme|Reinforced concrete frame
(demo iş kalemi) Granit|(demo work item) Granite
giriş holü|entrance hall
(demo iş kalemi) Epoksi|(demo work item) Epoxy
otopark rampası|car park ramp
Sıhhi tesisat taşeronu|Plumbing subcontractor
Kuvvetli akım taşeronu|Power systems subcontractor
Şantiye genel giderleri|Site overheads
Temel betonu ve donatı|Foundation concrete and rebar
HVAC taşeronu|HVAC subcontractor
bodrum|basement
(demo iş kalemi) Yükseltilmiş döşeme|(demo work item) Raised floor
ofis katları|office floors
Şartnameye uygun|Meets the specification
Teslim süresi şartlı|Lead time conditional
#' standart (kuru yük)|#' standard (dry cargo)
#' flat rack|#' flat rack
#' tank|#' tank
#' üstü açık|#' open top
#' yüksek küp (HC)|#' high cube (HC)
#' frigorifik|#' reefer
#' yüksek küp frigorifik|#' high cube reefer
HVAC taşeronluk sözleşmesi|HVAC subcontract
Temel ve bodrum malzeme siparişi|Foundation and basement material order
Betonarme karkas taşeronluk sözleşmesi|Reinforced concrete frame subcontract
Sıhhi tesisat ve HVAC taşeron sözleşmesi|Plumbing and HVAC subcontract
Hazır beton # çerçeve|Ready-mix concrete # framework
Acil sipariş|Urgent order
Sözleşme şartlarına göre|Per the contract terms
Tek yetkili üretici / proje onaylı marka|Sole authorised manufacturer / project-approved brand

Kombine Çevrim Santrali # MW, Samara|Combined Cycle Power Plant # MW, Samara
İmece Park AVM, Kazan|İmece Park Mall, Kazan
Sosyal Konut # Daire, Gaziantep|Social Housing # Flats, Gaziantep
Sanayi tesisi EPC|Industrial plant EPC
Havalimanı terminali|Airport terminal
Üniversite kampüsü|University campus
Otoyol Kesimi # km, Konya|Motorway Section # km, Konya
Veri merkezi inşaatı|Data centre construction
Viyadük ve Kavşak İşleri, İzmir|Viaduct and Junction Works, İzmir
İmece Bahçe Konutları, İstanbul|İmece Bahçe Residences, İstanbul
İmece Meydan AVM, Erbil|İmece Meydan Mall, Erbil
Nehir Köprüsü ve Bağlantı Yolları, Musul|River Bridge and Access Roads, Mosul
Konut kentsel dönüşüm|Residential urban renewal
Liman genişletme|Port expansion
Lojistik Merkezi ve Yolları, Duisburg|Logistics Centre and Roads, Duisburg
Atık su arıtma tesisi|Waste water treatment plant
Doğalgaz Çevrim Santrali # MW, Basra|Gas-fired Combined Cycle Plant # MW, Basra
# Yataklı Hastane, Ankara|#-bed Hospital, Ankara
Metro depo sahası|Metro depot
Konut ve Ofis Kulesi, Frankfurt|Residential and Office Tower, Frankfurt
Sözleşmeye dönüştü|Converted to contract
Demo teklif|Demo quote
Finansman koşulu karşılanamadı|Financing condition could not be met
Fiyat: en düşük teklifin %# üzerinde|Price: #% above the lowest bid
Yenileme başvurusu yapılacak|Renewal application to be made
Süresi doldu, yenileme randevusu bekleniyor|Expired, waiting for a renewal appointment
Geçerli; aslı İK dosyasında|Valid; original in the HR file
Vefat|Bereavement
Yaz tatili|Summer holiday
Bayram izni|Public holiday leave
Doğum|Birth
Hafif iş kazası sonrası istirahat|Rest after a minor work accident
İş göremezlik raporu|Medical incapacity report
Evlilik|Marriage
Bel ağrısı|Back pain
Diş tedavisi|Dental treatment
Vize ve çalışma izni işlemleri|Visa and work permit formalities
Kişisel plan|Personal plans
Ailevi nedenle ücretsiz izin|Unpaid leave for family reasons
Memleket ziyareti (rotasyon)|Home visit (rotation)
Aile ziyareti|Family visit
Resmî işlem|Official errand
Grip|Flu
İş programı yoğun, tarih değiştirilmeli|Busy programme, please change the date
Uygun görüldü|Approved
İmzalı kopyanın doküman sistemine yüklenmesi|Upload the signed copy to the document system
Asılların gelmesi|Arrival of the originals
Pazarlık|Negotiation
Kredi kontrolü|Credit check
Ticari şartlar|Commercial terms
Satıcıya gönderim|Send to the seller
Sözleşme taslağı|Contract draft
Gerekli belgelerin toplanması|Collect the required documents
Firma kontrolü|Company check
Mücbir sebep|Force majeure
Değişiklik yönetimi|Change management
Kabul ölçütleri ve süreci|Acceptance criteria and process
Teslim yeri ve risk devri|Place of delivery and transfer of risk
Teslim programı ve sevkiyat partileri|Delivery schedule and shipment lots
İmza yetkisi|Signing authority
Kalite kontrol ve muayene|Quality control and inspection
Fesih|Termination
Yetkili hukuk ve uyuşmazlık çözümü|Governing law and dispute resolution
Garanti|Warranty
Gecikme cezası|Delay penalty
Fiyat ve fiyat ayarlaması|Price and price adjustment
Teminatlar|Securities
İşveren (kurgusal)|Client (fictional)
Banka havalesi|Bank transfer
Demo ödeme|Demo payment
İşveren sözleşmesi #|Client contract #

Alış faturası #|Purchase invoice #
Fatura #|Invoice #
fatura #|invoice #
Satış faturası #|Sales invoice #
Kur farkı|Exchange difference
Ödeme|Payment
Tahsilat|Receipt
Tahsilat #|Receipt #
# hakediş #|# progress payment #
Fiyat farkı|Price escalation
Teminat|Retention
Teminat iadesi|Retention release
Avans mahsubu|Advance offset
Kesinti: Program gecikmesi kesintisi|Deduction: schedule delay deduction
Doğrudan maliyet #|Direct cost #
Ters kayıt: #|Reversal: #
Diğer kesinti|Other deduction
2025 yılı kapanış fişi (6 ve 7. sınıf → 590 / 591)|Closing entry of 2025 (classes 6 and 7 → 590 / 591)
Yıl sonu kapanışı|Year-end closing
Dönem net kârı|Net profit of the period
Dönem net zararı|Net loss of the period
Amortisman geri alındı|Depreciation undone
bordro ödemesi geri alındı|payroll payment undone
adım geri alındı|step undone
Bordro #|Payroll #
Bordro # ödemesi|Payroll payment #
SGK ve işsizlik|Social security and unemployment
avans ve kesinti|advances and deductions
ödenecek|payable
Verilen çek #|Cheque given #
Verilen senet #|Promissory note given #
hesaba mahsuben|on account
Çek # geri alındı|Cheque # undone
Senet # geri alındı|Promissory note # undone
Senet # tahsil edildi|Promissory note # collected
Senet # ödendi|Promissory note # paid
Senet # ciro edildi|Promissory note # endorsed
Sayım farkı|Count difference
Boşaltma günü: #|Unloading day: #
Boşaltma günü kaldırıldı|Unloading day removed
Belge tamamlandı|Document complete
Belge eksik işaretlendi|Document marked as missing
Taşıma PO (call-off)|Transport PO (call-off)
Güzergâh etüdü|Route survey
Kaldırma planı|Lifting plan
Ticari fatura|Commercial invoice
Paket listesi|Packing list
T1 transit beyannamesi|T1 transit declaration
Gabari izin belgesi|Oversize permit
CMR / e-CMR|CMR / e-CMR
Taşeron hakedişi #|Subcontractor progress payment #
Taşeron hakedişi # hakediş #|Subcontractor progress payment # no. #
İşveren hakedişi ##|Client progress claim ##
İşveren hakedişi #|Client progress claim #
Gayrimenkul kira bedeli # (İmece Gayrimenkul)|Property rent # (İmece Gayrimenkul)
KDV matrahı düzeltmesi: avans mahsubu düşülmeden hesaplanmıştı|VAT base correction: it had been calculated without deducting the advance offset
Sözleşme avansı %#|Contract advance #%
Ek avans %#: onaylı değişiklik emri ve fiyat farkı karşılığı|Extra advance #%: against the approved change order and price escalation
Gecikmeli tahsilat|Late receipt
Hakediş #|Progress payment #
Teminat kesintisi %#|Retention #%
Avans %#|Advance #%
Aylık döküm faturaları #|Monthly pour invoices #
Teslimde|On delivery
Teslimatta %#|#% on delivery
Peşinat %#|Down payment #%
Satış faturası|Sales invoice
hesaplanan KDV|output VAT
stopaj (peşin ödenen vergi)|withholding (prepaid tax)
satış geliri|sales revenue
Banka hesabı seçilmemiş ödeme / tahsilat|Payment / receipt with no bank account selected

Uzun terminli ekipman geç sipariş edildi (#)|Long-lead equipment was ordered late (#)
Ambarda etiketsiz malzeme karıştı (#)|Unlabelled material got mixed up in the store (#)
Kış betonu önlemleri geç alındı (#)|Winter concreting measures were taken late (#)
Vinç planlaması çakıştı (#)|Crane planning clashed (#)
Taşeron kapsamında boşluk kaldı (#)|A gap was left in the subcontractor scope (#)
İşveren onayları geç geldi (#)|Client approvals came late (#)
Onaysız revizyonla imalat yapıldı (#)|Work was done to an unapproved revision (#)
Gümrükte belge eksikliği sevkiyatı bekletti (#)|Missing documents held the shipment at customs (#)
Soğutma sisteminde glikol rengi değişti, kristalleşme sıcaklığı tutmadı|Glycol in the cooling system changed colour and the crystallisation temperature was off
Acil diye getirilen malzeme sahada iki hafta bekledi|Material brought as urgent waited two weeks on site
Aciliyet gerekçesi iş programına bağlanmadı.|The urgency reason was not linked to the work programme.
Erken planlama ve koordinasyon eksikliği.|Lack of early planning and coordination.
Ürün pasaportundaki değerler ihale şartnamesiyle karşılaştırılmadan kabul edildi; siyah çelik borulu devrede korozyon önleyici katkı netleşmedi.|The product passport values were accepted without comparison with the tender specification; the corrosion inhibitor for the black steel pipe circuit was not clarified.
Kritik kalemler ihale aşamasında işaretlenmeli ve haftalık izlenmeli.|Critical items should be flagged at tender stage and tracked weekly.
Acil talepte ihtiyaç tarihi iş programındaki faaliyete bağlanmalı; "acil getirildi, bekliyor" raporu aylık gözden geçirilmeli.|For urgent requests the required date should be linked to a programme activity; review the "brought as urgent, still waiting" report monthly.
Kimyasal akışkanlarda kabul öncesi pasaport ↔ şartname karşılaştırması ve bağımsız numune; geliş öncesi renk/katkı grafiği ve sahadaki pompa organizasyonu konuşulmalı.|For chemical fluids compare passport ↔ specification and take an independent sample before acceptance; discuss the colour/additive chart and pump arrangements on site before arrival.
Kontrol listesi ve şablon güncellendi.|Checklist and template updated.
Malzeme kabulünde "kimyasal akışkan" kontrol listesi; teknik değerlendirmede katkı maddesi zorunlu satır.|A "chemical fluid" checklist at material acceptance; additive a mandatory line in the technical evaluation.
Talep formunda aciliyet için faaliyet/WPS bağlantısı (yol haritası).|Activity/WPS link for urgency on the request form (roadmap).
İşe giriş ücreti (demo)|Starting salary (demo)
Dönemsel ücret artışı (demo)|Periodic pay rise (demo)
Demo bordro|Demo payroll
puantajdaki fazla mesai dahil|including overtime from timesheets
Demo: geçmiş dönem için yaklaşık değerler, doğrulanmalı.|Demo: approximate values for a past period, to be verified.
Örnek: #.|Sample: #.
Asgari ücret, GV dilimleri, SGK tavanı (# kat varsayıldı), işveren teşviki (# puan varsayıldı) ve kıdem tavanı doğrulanmalı.|Verify the minimum wage, income tax brackets, social security ceiling (#x assumed), employer incentive (# points assumed) and severance cap.
Örnek: # ikinci yarı (kıdem tavanı değişti).|Sample: # second half (severance cap changed).
Örnek: # ilk yarı.|Sample: # first half.
Sorumlu kişi doğrulamalı.|The person responsible must verify.
Kalibrasyon etiketleri okunmuyor.|Calibration labels are illegible.
Uygunsuzluk kapanışları gecikiyor.|Non-conformity closures are late.
Güncel olmayan çizim sahada kullanılıyor.|An out-of-date drawing is in use on site.
Takip listesi ve haftalık kontrol uygulanacak.|A follow-up list and weekly check will be applied.
Kapalı alan|Confined space
Genel saha işleri|General site work
Yüksekte çalışma|Work at height
Sıcak iş|Hot work
Kazı|Excavation
Kritik kaldırma|Critical lift
Elektrik / LOTO|Electrical / LOTO
Tüm şantiye|Whole site
Kontrol önlemleri yeterli.|Control measures are adequate.
Bölüm #|Section #
Geçici kabul|Provisional acceptance
İşe başlama|Start of work
Aylık ilerleme güncellemesi|Monthly progress update
Tamamlandı; kesin hesap kapatıldı|Completed; final account closed
Programın önünde; maliyet kontrol altında|Ahead of programme; cost under control
Tamamlandı; kesin kabul yapıldı, hesap kapatıldı|Completed; final acceptance done, account closed
İthal türbin ekipmanı ve akreditif gecikmesi; maliyet aşımı riski|Imported turbine equipment and letter of credit delayed; risk of cost overrun
Çelik ve beton fiyat artışı bütçeyi zorluyor; ilerleme planın biraz gerisinde|Steel and concrete price increases strain the budget; progress slightly behind plan
Medikal tasarım ve HVAC revizyonu nedeniyle sınırlı gecikme|Limited delay due to medical design and HVAC revision
Mobilizasyon dönemi|Mobilisation period
Dicle su seviyesi ve taşkın kazık imalatını durdurdu; işveren ödemeleri gecikiyor|The Tigris water level and flooding stopped piling; client payments are late
Sağlıklı seyir; işveren kapsam ilavesi onaylandı|Healthy progress; client scope addition approved
Kamulaştırma gecikmesi: # km kesim teslim edilemedi; maliyet aşımı ve geç ödeme|Expropriation delay: # km section could not be handed over; cost overrun and late payment
Ruhsat şartları sonrası planında ilerliyor|On plan after the permit conditions

test sonucu uygunsuz|test result non-compliant
onaysız malzeme|unapproved material
tolerans dışı imalat|work out of tolerance
belge eksikliği|missing documents
eksik / hatalı uygulama|incomplete / faulty execution
Pis su borusu eğimi hatalı|Wrong fall on the waste water pipe
Kolon paspayı yetersiz|Insufficient column concrete cover
Eğim %# yerine %#.|Fall is #% instead of #%.
Paspayı # mm yerine # mm ölçüldü.|Cover measured # mm instead of # mm.
İmalat öncesi kontrol listesi uygulanmadı.|The pre-work checklist was not applied.
Disiplinler arası koordinasyon eksikti.|Interdisciplinary coordination was missing.
Ekip onaylı son çizim revizyonunu kullanmadı.|The crew did not use the latest approved drawing revision.
Hava koşulları için önlem alınmadı.|No precautions were taken for the weather.
Tedarikçi parti sertifikası kontrol edilmeden sahaya alındı.|Brought to site without checking the supplier batch certificate.
Malzeme karantinaya alındı; giriş kalite adımı zorunlu yapıldı.|Material quarantined; incoming quality step made mandatory.
Kusurlu bölüm sökülüp yeniden imal edilecek; ekip eğitimi verildi.|The defective part will be removed and redone; crew trained.
Haftalık koordinasyon toplantısında çakışma kontrolü yapılacak.|Clash check at the weekly coordination meeting.
Revizyon dağıtım listesi güncellendi, eski paftalar toplatıldı.|Revision distribution list updated, old drawings withdrawn.
Döküm ve uygulama öncesi hava kontrolü formu eklendi.|A weather check form was added before pouring and application.
Kapanış uygun.|Closure accepted.
Mühendislik değerlendirmesi: tasarım gerekleri sağlanacak şekilde düzeltme uygulanır.|Engineering assessment: correct so that design requirements are met.
Tekrar görülmedi.|Not seen again.
Tekrar görüldü; ek eğitim planlandı.|Seen again; additional training planned.
İskele üzerinde montaj|Installation on scaffolding
Genel saha çalışması|General site work
Kanal kazısı|Trench excavation
Tank içi çalışma|Work inside a tank
Ağır ekipman kaldırma|Heavy equipment lifting
Pano bağlantısı|Panel connection
Kaynak ve kesme işi|Welding and cutting
önlemler risk değerlendirmesine göre alınacaktır.|precautions per the risk assessment.
Cephe iskelesinde çalışma|Work on facade scaffolding
Boru kaynağı; yangın söndürücü ve gözcü|Pipe welding; extinguisher and fire watch
Hava koşulu nedeniyle iptal.|Cancelled due to weather.
Alan temiz bırakıldı.|Area left clean.
Şantiye # zimmeti|Issued to site #
Ömrünü tamamladı, hurdaya ayrıldı|End of life, scrapped
Serviste: anakart arızası|In service: motherboard fault
Serviste: batarya değişimi|In service: battery replacement
BT deposunda yedek|Spare in IT store
Merkez zimmeti|Issued to head office
Serviste: ekran kırığı|In service: broken screen
Mobilizasyon|Mobilisation
Fabrika kabul testi (FAT)|Factory acceptance test (FAT)
İlk kısım teslimi|First section handover
Saha teknisyeni #|Site technician #
Zimmet formu imzalandı.|Handover form signed.
Kablosuz ağ kopuyor|Wi-Fi keeps dropping
Klavye arızası|Keyboard fault
VPN bağlanmıyor|VPN does not connect
E-posta istemcisi donuyor|E-mail client freezes
Toplantı odası ekranı|Meeting room screen
Telefon hattı talebi|Phone line request
Parola sıfırlama|Password reset
İkinci monitör talebi|Second monitor request
Güncelleme hatası|Update error
Yazıcı kağıt sıkıştırıyor|Printer jams paper
Şantiye internet bağlantısı yavaş|Slow internet at site
Yeni personel hesabı|New staff account
Planlama yazılımı kurulumu|Planning software installation
Çizim programı lisansı gerekiyor|Drawing software licence needed
Dizüstü açılmıyor|Laptop does not start
Ortak klasör yetkisi|Shared folder permission
Projeksiyon arızası|Projector fault
Şantiye # (demo talep)|Site # (demo request)
Merkez İstanbul (demo talep)|Head office İstanbul (demo request)
Ayar yapıldı ve test edildi.|Configured and tested.
Parça değiştirildi.|Part replaced.
Talep sahibi vazgeçti.|Requester withdrew.
İnceleniyor.|Under investigation.
Sıraya alındı.|Queued.
Yetki tanımlandı.|Permission granted.
Sorun giderildi.|Problem solved.

# Supply gaps: shared freight, containers, orders to close, material at another site
Yeni sipariş vermeden önce soruyoruz, sizde fazla görünüyor.|We ask before we place a new order; you seem to have more than you need.
Bizde bitti, sizde fazla görünüyor.|We have run out and you seem to have more than you need.
Yeni sipariş vermeden önce soruyoruz.|We ask before we place a new order.
Önümüzdeki ay bizim işte kullanılacak.|It will be used on our job next month.
Paketleri açılmış, sevke uygun değil.|The packs are open, not fit to send.
Kalite blokajı kalkmadan veremeyiz.|We cannot give it before the quality hold is lifted.
Kalanı bizde kullanılacak.|We will use the rest here.
Sayıldı, eksiksiz teslim alındı.|Counted, received complete.
Tedarikçi kalan miktarı üretmeyeceğini yazdı|The vendor wrote that the rest will not be made
Saha artık istemiyor|The site no longer wants it
Kantar farkı, saha mutabık|Weighbridge difference, agreed with the site
Acil olduğu için yerel satıcıdan alındı|Bought from a local seller because it was urgent
Proje bitti, kesin hesap imzalandı|The project is over, the final account is signed
Kalan kalemler için yazılı teyit istendi.|Written confirmation asked for the remaining lines.
Tedarikçi arandı, kalan miktar için bu hafta tarih verecek.|The vendor was called and will give a date for the rest this week.
Satış sorumlusu değişmiş, yeni kişiye sipariş yeniden iletildi.|The sales contact has changed; the order was sent again to the new person.
Üretici stoğu bekliyor, kalanı parti halinde gönderecek.|The maker is waiting for stock and will send the rest in lots.
Bekleme ve ek durak farkı dahil|Waiting and an extra stop included
Gümrük kıymet farkı buldu, ek vergi ödendi|Customs found a value difference, extra duty was paid
Evrak ve numune masrafı|Papers and sample charges
Gümrük müşavirliği|Customs brokerage
İndirme ve elleçleme|Unloading and handling
Hattın iç terminali|Inland terminal of the line
Liman boş konteyner sahası|Empty container yard at the port
Yıllık anlaşma, 14 gün serbest|Yearly agreement, 14 days free
20 fitlik kutular için|For 20-foot boxes
Yıl sonu izni|Year-end leave
4 hakediş ödenmedi|4 payment certificates are not paid
Akaryakıt zammı makine giderini artırabilir|Fuel prices may push up machine costs
Ana sunucu uzun süre durabilir|The main server may be down for a long time
Asgari ücret artışı taşeron fiyatlarını yükseltir|The minimum wage increase will push up subcontractor prices
Basra limanında gümrük beklemesi uzayabilir|Customs waiting at Basra port may get longer
Belgeli kaynakçı bulunamayabilir|Certified welders may be hard to find
Cephe panelleri geç gelebilir|Facade panels may arrive late
Cephe sistemi için yapı onayı gecikebilir|The building approval of the facade system may be delayed
Cihaz listesi değişirse oda planları yeniden çizilir|If the equipment list changes, the room plans are drawn again
Demir fiyatı yılın ilk yarısında yükselebilir|Steel prices may rise in the first half of the year
Deneyimli iki alıcı aynı anda ayrılabilir|Two experienced buyers may leave at the same time
Dicle taşkını geçici yolu basabilir|A Tigris flood may cover the temporary road
Garanti süresinde derzlerden su sızabilir|Joints may leak during the warranty period
Kazıda zemin suyu beklenenden yüksek çıkabilir|Ground water may be higher than expected in the excavation
Kesin hesapta ilave iş bedeli kabul edilmeyebilir|The price of extra work may be refused in the final account
Komşu bina, çatlak için tazminat isteyebilir|The neighbouring building may claim damages for cracks
Kur farkı yıl başında büyüyebilir|The exchange difference may grow at the start of the year
Köprü halatı tek üreticiden geliyor|The bridge cable comes from a single maker
Maliyet bütçeyi %# aşabilir|The cost may run #% over the budget
Medikal gaz projesi bakanlıktan geç dönebilir|The ministry may return the medical gas design late
Ruble tahsilatı bankada bekleyebilir|Rouble receipts may wait at the bank
Ruhsat çıkmadan imza atılırsa süre aleyhimize işler|If we sign before the permit is out, the time runs against us
Rüzgâr kule vinci sık durdurabilir|Wind may stop the tower crane often
Soğukta dökülen beton dayanımını almayabilir|Concrete poured in the cold may not reach its strength
Türbin ilk nehir seferine yetişmeyebilir|The turbine may miss the first river voyage
Viyadük ayaklarının yeri geç teslim edilebilir|The land for the viaduct piers may be handed over late
Yaz sıcağında öğle çalışması durabilir|Midday work may stop in the summer heat
Zemin iyileştirme miktarı artabilir|The quantity of ground improvement may grow
İş, sözleşme tarihinden 120 gün sonra bitebilir|The work may end 120 days after the contract date
İşveren yıl sonu ödemesini ocağa bırakabilir|The client may leave the year-end payment to January
14 ataşmanda işveren imzası yok|14 measurement sheets lack the signature of the client
Alacağımız ruble ve lira, borcumuz avro|We are owed roubles and liras, and we owe euros
Almanya'da bu sistem ayrı bir onay istiyor|In Germany this system needs a separate approval
Aracı banka ödemeyi üç haftada gönderiyor|The bank in between takes three weeks to pass the payment on
Aynı bölgede iki büyük tesis daha kaynakçı arıyor|Two more large plants in the region are looking for welders
Ağustosta ortalama bekleme 9 günden 16 güne çıktı|In August the average wait went from 9 to 16 days
Belediye incelemesi en az altı hafta sürüyor|The review by the municipality takes at least six weeks
Benzer bir hastanede onay dört ay sürdü|At a similar hospital the approval took four months
En eskisi 128 gün gecikti|The oldest one is 128 days late
Geçen yıl aralık hakedişi 38 gün gecikti, aradaki faizi biz ödedik|Last year the December certificate was 38 days late and we paid the interest
Kazan'da kasım ile mart arasında rüzgâr sınıra yakın eser|In Kazan the wind is close to the limit from November to March
Kazı sırasında komşu iki daire sahibi başvurdu|During the excavation two neighbours filed a complaint
Kazı, nehre 300 metre uzaklıkta|The excavation is 300 metres from the river
Konya ovasında gece sıcaklık eksi 12 dereceye iniyor|Nights on the Konya plain fall to minus 12 degrees
Nehir aralıkta kapandı, ilk sefer nisan sonunda|The river closed in December; the first voyage is at the end of April
Onaylı ikinci üretici yok|There is no second approved maker
Piyasada satın alma uzmanı aranıyor|Purchasing specialists are in demand
Program 28.02.2028, sözleşme 31.10.2027 tarihinde bitiyor|The programme ends on 28.02.2028, the contract on 31.10.2027
Son aylık tahmin bunu gösteriyor|The last monthly forecast says so
Taşeron bedelinin yarıdan fazlası işçilik|More than half of the subcontract price is labour
Temmuz ve ağustosta gölgede 50 derece görülüyor|July and August reach 50 degrees in the shade
Yakıt, makine giderinin üçte biri|Fuel is a third of the machine costs
Yedek sunucu aynı binada|The backup server is in the same building
Üretici kapasitesini başka bir işe ayırdı|The maker gave its capacity to another job
Üç blokta kil tabakası projeden kalın çıktı|In three blocks the clay layer is thicker than in the design
Üç parselin bedel davası sürüyor|The price of three plots is still before the court
İki derzde yaz sıcağında açılma görüldü|Two joints opened in the summer heat
İşveren görüntüleme cihazlarını henüz seçmedi|The client has not chosen the imaging equipment yet
Şubat ile nisan arasında debi üç katına çıkıyor|From February to April the flow triples
Baraj çıkışı saniyede 2.500 m³ olursa|If the dam releases 2.500 m³ a second
Bilirkişi raporu ertelenirse|If the expert report is postponed
Gözlem kuyularında su yükselirse|If water rises in the observation wells
Limanda bekleyen gemi sayısı 20 olursa|If 20 ships are waiting at the port
Listeye yeni bir marka eklenirse|If a new make is added to the list
Çatlak ölçerde 2 mm açılma|An opening of 2 mm on the crack gauge
Altı aylık demir için fiyat sabitle|Fix the price for six months of steel
Ataşmanları işverenle ortak tutanağa bağla|Record the measurement sheets in a joint report with the client
Açık tutarın yarısını vadeli işlemle kapat|Cover half of the open amount with a forward deal
Ek pompa ve kuyu hazır tut|Keep an extra pump and well ready
Evrakı gemi kalkmadan gümrük müşavirine ver|Give the papers to the customs broker before the ship sails
Fiyat farkı maddesine yakıt endeksini ekle|Add the fuel index to the price adjustment clause
Fiyat farkı maddesini taşeronlarla konuş|Talk about the price adjustment clause with the subcontractors
Geçici seddeyi bir metre yükselt|Raise the temporary dyke by one metre
Her değişikliği ilave iş olarak bildir|Report every change as extra work
Her kategoriye ikinci bir alıcı yetiştir|Train a second buyer for every category
Isıtmalı örtü ve katkılı karışım kullan|Use heated covers and a mix with admixture
Kalan alımlarda en pahalı on kalemi yeniden pazarla|Negotiate the ten dearest items of the remaining purchases again
Kasım hakedişini aralık başında onaylat|Have the November certificate approved in early December
Kritik işler için ikinci vardiyayı hesapla|Work out a second shift for the critical work
On iki ek sondaj yaptır|Have twelve more boreholes drilled
Rüzgârlı günler için iç mekân işi hazırla|Prepare indoor work for windy days
Samara'da kaynakçı kursu aç|Open a welding course in Samara
Sigortaya bildir, çatlak ölçer tak|Tell the insurer, fit a crack gauge
Sözleşmeye ruhsat şartını koydur|Have the permit condition put into the contract
Vardiyayı geceye al|Move the shift to the night
Yedeği ikinci veri merkezine taşı|Move the backup to a second data centre
Ön incelemeyi ocakta iste|Ask for the preliminary review in January
Örnek cephe deneyini şubata al|Bring the facade sample test forward to February
İkinci bankada hesap aç|Open an account at a second bank
İkinci üreticiden 4.000 m² için teklif al|Get a quote for 4.000 m² from a second maker
İkinci üreticiyi teknik onaya gönder|Send the second maker for technical approval
İlk sefer için şimdiden yer ayırt|Book space on the first voyage now
İmalat sırasını değiştir, P10 ayağından başla|Change the order of work, start from pier P10
İşverenle ödeme takvimi yap|Agree a payment calendar with the client
Ekim zammıyla gider arttı|The October price rise pushed the cost up
Farkın yarısı fiyat farkından geri alınıyor|Half of the difference comes back through the price adjustment
Su geldi, hazır pompalarla 12 günde indirildi|The water came and was lowered in 12 days with the pumps we had ready
Yaz bitti, gece vardiyasıyla iş günü kaybı olmadı|The summer is over; with the night shift no working day was lost
Yedek ikinci merkezde çalışıyor, deneme geçti|The backup runs in the second centre, the trial passed
Altı taşeron şimdiden fark istedi|Six subcontractors have already asked for a price difference
Bir parsel teslim alındı|One plot was taken over
Değişen bir şey yok|Nothing has changed
Dokuz ataşman imzalandı, beşi kaldı|Nine measurement sheets are signed, five are left
Durum aynı, izleniyor|Same as before, we are watching it
Duruşma eylüle kaldı|The hearing was moved to September
Ek sondajlar iki blokta daha kalın kil gösterdi|The extra boreholes showed thicker clay in two blocks
Evrak artık gemiden önce varıyor|The papers now arrive before the ship
Gece vardiyası düzene girdi|The night shift runs smoothly now
Gözlem kuyusunda su 40 cm yükseldi|Water in the observation well rose by 40 cm
Karar ocak sonunda bekleniyor|The decision is expected at the end of January
Kasım hakedişi onaylandı|The November certificate was approved
Kasım ödemesi 24 gün bekledi|The November payment waited for 24 days
Kasımda vinç dört gün durdu|In November the crane stood still for four days
Kurs yeri bulundu, hoca aranıyor|A place for the course was found, we are looking for a teacher
Liste için son gün 15 Ocak olarak yazıldı|The last day for the list was set to 15 January
P10 ve P11 ayaklarında çalışma başladı|Work has begun at piers P10 and P11
Pompa fiyatı bir ayda iki kez arttı|The price at the pump rose twice in a month
Proje bitti, dosya hazırlanıyor|The design is finished, the file is being prepared
Rüzgârlı günlerde iç duvarlara geçiliyor|On windy days we move to the inner walls
Seddenin yarısı yükseltildi, dolgu malzemesi bekleniyor|Half of the dyke has been raised, fill material is awaited
Sigorta eksperi binayı gezdi|The insurance surveyor visited the building
Son 14 numunenin hepsi dayanımı tuttu|The last 14 samples all reached their strength
Son üç gemi ortalama 11 günde çıktı|The last three ships cleared in 11 days on average
Taşıma için kurul kararı çıktı|The board has decided on the move
Yağmurdan sonra bakıldı, sızıntı yok|Checked after the rain, no leak
Yeni bilgi yok|No news
Ölçümlerde yeni açılma yok|The readings show no new opening
İkinci parsel de teslim alındı, biri kaldı|The second plot was taken over too, one is left
İkinci üreticiden örnek istendi|A sample was asked from the second maker
İlk parti üç hafta kaydı|The first lot slipped by three weeks
İşveren iki tomografi cihazını değiştirmek istiyor|The client wants to change two CT scanners
Denetim Komitesi|Audit Committee
A blok|Block A
B blok|Block B
C blok|Block C
Blok #|Block #
Kat #|Floor #
Teknik hacim|Plant room
Aks C-D / #|Axes C-D / #
Yaralanma|Injury
Ankatepe Park AVM, Kazan (demo)|Ankatepe Park Shopping Mall, Kazan (demo)
Yönetim Kurulu|Board of Directors
İSG Kurulu|OHS Committee
İhale ve Risk Komitesi|Tender and Risk Committee
Merkez, büyük toplantı salonu|Head office, large meeting room
Merkez, küçük toplantı salonu|Head office, small meeting room
Şantiye ofisi|Site office
Ayın kazaları, ramak kalalar ve saha denetimi görüşüldü|The accidents, the near misses and the site inspections of the month were discussed
Açık riskler ve yaklaşan ihaleler görüşüldü|Open risks and coming tenders were discussed
Denetim bulguları tek tek ele alındı|The audit findings were gone through one by one
Şantiye raporları ve nakit durumu görüşüldü|Site reports and the cash position were discussed
Önceki kararların durumu tek tek okundu|The state of the earlier decisions was read out one by one
2026 yılı bütçesi|Budget of 2026
Asgari ücret artışına hazırlık|Preparing for the minimum wage increase
Atık su arıtma tesisi ihalesi|Waste water treatment plant tender
Banka bakiyelerinin yazılı teyidi|Written confirmation of bank balances
Baraj onarım ihalesi|Dam repair tender
Basra için ikinci gümrük müşaviri|Second customs broker for Basra
Basra projesi için işletme kredisi|Working capital loan for the Basra project
Bağımsız denetçi önerisi|Proposal of the independent auditor
Buzlu yolda kum ve zincir|Sand and chains on icy roads
Demir fiyatının sabitlenmesi|Fixing the price of steel
Dicle kıyısındaki sedde|The dyke on the Tigris bank
Duisburg işi için imza yetkisi|Signing authority for the Duisburg job
Duisburg lojistik merkezi ihalesi|Duisburg logistics centre tender
Duisburg sözleşmesinin imzası|Signing of the Duisburg contract
Eski iş avansları|Old work advances
Frankfurt cephesi için tek kaynaktan alım|Single source purchase for the Frankfurt facade
Frankfurt şube müdürünün yetkisi|Authority of the Frankfurt branch manager
Gece çalışmasında yansıtıcı yelek|Reflective vests for night work
Genel kurul çağrısı|Call for the general assembly
Gölgelik ve su noktası|Shade and water points
Hastane projesi için kredi|Loan for the hospital project
Kazan için ek teminat|Additional guarantee for Kazan
Kazı kenarı|Edge of the excavation
Kesim işlerinde toz|Dust at cutting work
Konut satış fiyatları|Sales prices of the flats
Konya'da ikinci beton santrali|Second concrete plant in Konya
Kur riski için işlem sınırı|Dealing limit for the currency risk
Kâr payı ödeme günleri|Payment days of the dividend
Köprü halatı için ikinci üretici|Second maker for the bridge cable
Liman genişletme ihalesi|Port extension tender
Merdiven başlarına korkuluk|Railings at the stair heads
Metro depo sahası ihalesi|Metro depot yard tender
Musul köprüsü için ek teminat mektubu|Additional letter of guarantee for the Mosul bridge
Nehir kenarında gece ışığı|Night lighting on the river bank
Ofis katının genişletilmesi|Extension of the office floor
Onay sınırları|Approval limits
Risk listesinin düzeni|How the risk list is kept
Samara'da gece vardiyası|Night shift in Samara
Sosyal konut ihalesi|Social housing tender
Stok sayım farkları|Stock count differences
Su üstünde can yeleği|Life jackets above water
Sıcak iş izni|Hot work permit
Tuzla'da depo arsası|Plot for a warehouse in Tuzla
Türbin nakliyesi için avans|Advance for the turbine transport
Vadesi gelen kredinin uzatılması|Extension of the loan that falls due
Veri merkezi ihalesi için ortaklık|Partnership for the data centre tender
Veri merkezinin taşınması|Moving the data centre
Vinç altında geçiş|Passing under the crane
Vinç operatörlerinin nöbeti|Shifts of the crane operators
Viyadük parselleri için erken ödeme|Early payment for the viaduct plots
Yıl sonu sayımı|Year-end count
Çıkar çatışması beyanları|Conflict of interest declarations
Üniversite kampüsü ihalesi|University campus tender
İki kule vinç alımı|Purchase of two tower cranes
İmza yetkileri|Signing authorities
İskele kontrol kartı|Scaffold check card
Şaft kapakları|Shaft covers
Şirket araçlarının yenilenmesi|Renewal of the company cars
Aralık toplantısında Irak gelirlerinin yeniden hesaplanması istendi|The December meeting asked for the Iraq income to be worked out again
Aralıkta iki kamyon yoldan kaydı|Two lorries slid off the road in December
Bugünkü deponun kirası haziranda bitiyor|The lease of the present warehouse ends in June
Kira bedeli 26 ayda satın alma bedelini geçiyor|After 26 months the rent is more than the purchase price
Nakliyeci ilk sefer için avans istiyor|The carrier asks for an advance for the first voyage
Onaylı sistemi yalnız bir üretici yapıyor|Only one maker makes the approved system
Program 75 gün geride|The programme is 75 days behind
Risklerin tek bir yerden izlenmesi istendi|The risks should be followed in one place
Son ramak kalada operatör 11 saattir çalışıyordu|In the last near miss the operator had been working for 11 hours
Taşkın dönemi şubatta başlıyor|The flood season starts in February
Tek başımıza iş deneyimi şartını karşılamıyoruz|On our own we do not meet the experience requirement
Tek müşavir hastalanınca iki gemi bekledi|Two ships waited when the only broker fell ill
Vade 31 Aralık'ta doluyor, toplantı ocakta|The loan falls due on 31 December, the meeting is in January
Yedek sunucu ana sunucuyla aynı binada|The backup server is in the same building as the main one
Yetki süresi haziranda doluyor|The authority ends in June
Ödeme öne alınırsa son parselin sahibi davadan çekiliyor|If the payment is brought forward, the owner of the last plot drops the case
İki yönetici değişti|Two managers have changed
İlk altı ayda alımlar tahsilattan önde gidiyor|In the first six months purchases run ahead of receipts
İşveren mektubu ay sonuna kadar istiyor|The client wants the letter by the end of the month
Şartname alındı, teklif için altı hafta var|The tender papers are in, there are six weeks for the bid
10 milyon avroya kadar vadeli işlem yapılabilecek|Forward deals of up to 10 million euros are allowed
15 milyon dolara kadar kredi kullanılacak|A loan of up to 15 million dollars will be used
2026 yılı bütçesi sunulan haliyle onaylandı|The budget of 2026 is approved as presented
250 milyon liralık kredi sözleşmesi onaylandı|The loan contract of 250 million liras is approved
31 Aralık bakiyeleri için bütün bankalardan yazı istenecek|All banks will be asked for a letter on the balances of 31 December
90 günü geçen iş avansları yıl sonuna kadar kapatılacak|Work advances older than 90 days will be closed by the end of the year
Altı ay için gece vardiyası açılacak|A night shift will run for six months
Açık şaftlara kilitli kapak takılacak|Open shafts will get covers that lock
Basra ve Kazan depolarındaki farkların nedeni araştırılacak|The reason for the differences in the Basra and Kazan warehouses will be looked into
Bu yıl alım yapılmayacak|Nothing will be bought this year
Konu 2027 bütçesinde ele alınacak|The topic will be taken up in the 2027 budget
Bütün alıcı ve yöneticilerden yıllık beyan alınacak|All buyers and managers will give a yearly declaration
Bütün depolarda 2 Ocak'a kadar sayım yapılacak|All warehouses will be counted by 2 January
Bütün katlarda merdiven başları korkulukla kapatılacak|Stair heads on all floors will be closed off with railings
Ek teminat mektubu verilecek|An additional letter of guarantee will be given
Gaziantep için altı aylık demir fiyatı sabitlenecek|The steel price for six months will be fixed for Gaziantep
Gaziantep sosyal konut ihalesine teklif verilecek|We will bid for the Gaziantep social housing tender
Gece vardiyasına yansıtıcı yeleksiz kimse alınmayacak|Nobody joins the night shift without a reflective vest
Genel kurul 28 Nisan'da toplanacak|The general assembly will meet on 28 April
Genel kurulun ayırdığı kâr payı haziran ve eylülde iki taksitle ödenecek|The dividend set by the general assembly will be paid in two parts, in June and September
Geçici sedde bir metre yükseltilecek|The temporary dyke will be raised by one metre
Her 200 metrede bir gölgelik ve soğuk su olacak|There will be shade and cold water every 200 metres
Her iskeleye haftalık kontrol kartı asılacak|Every scaffold will carry a weekly check card
Her projenin riskleri ayda en az bir kez gözden geçirilecek|The risks of every project will be reviewed at least once a month
Katılınmayacak|We will not take part
Teminat oranı ve süre bize uygun değil|The guarantee rate and the time do not suit us
Kazı kenarına iki metre geriden bariyer çekilecek|A barrier will stand two metres back from the edge of the excavation
Kesim yapılan yerlere toz emici konacak|Dust extractors will be placed where cutting is done
Kiralama reddedildi|The rental was turned down
Önce mevcut santralin vardiyası artırılacak|First the shifts of the present plant will be increased
Komite kuruldu, iki haftada bir toplanacak|The committee is set up and will meet every two weeks
Kredi altı ay uzatılacak|The loan will be extended by six months
Kule vincin çalıştığı alan şeritle kapatılacak|The area under the tower crane will be taped off
Nakliyeciye yüzde 20 avans verilecek|The carrier will get an advance of 20 per cent
Nehir kenarına altı ışık kulesi konacak|Six light towers will stand on the river bank
Operatörler altı saatte bir değişecek|Operators will change every six hours
Ruhsat şartı yazılmadan imza atılmayacak|We will not sign until the permit condition is written in
Satın alma onay sınırları yeniden belirlenecek|The approval limits for purchases will be set again
Satış fiyatları eylülden itibaren yüzde 6 artırılacak|Sales prices will go up by 6 per cent from September
Su üstündeki işlerde can yeleği zorunlu olacak|Life jackets will be compulsory for work above water
Taşeron sözleşmelerine fiyat farkı maddesi eklenecek|A price adjustment clause will be added to subcontracts
Tek üreticiyle pazarlık yapılmasına izin verildi|Negotiation with the single maker is allowed
Teklif hazırlanacak, keşif ocak ortasında komiteye gelecek|A bid will be prepared; the estimate comes to the committee in mid-January
Teklif verilecek|We will bid
Kâr oranı yüzde 9'un altına inmeyecek|The margin will not go below 9 per cent
Ruhsat riski fiyata eklenecek|The permit risk will be added to the price
Yedek sunucular ikinci bir merkeze taşınacak|The backup servers will move to a second centre
Yeni imza sirküleri kabul edildi|The new list of authorised signatures is accepted
Yerli bir ortakla teklif verilecek|We will bid with a local partner
Önerilen denetim firması genel kurula sunulacak|The proposed audit firm will be put to the general assembly
İki kule vincin satın alınması onaylandı|The purchase of two tower cranes is approved
İkinci bir müşavirle bir yıllık anlaşma yapılacak|A one-year agreement will be made with a second broker
İkinci bir üretici bulunup teknik onaya gönderilecek|A second maker will be found and sent for technical approval
İzin yazılmadan kaynak yapılmayacak|No welding before the permit is written
Şube müdürüne Duisburg işi için imza yetkisi verildi|The branch manager is authorised to sign for the Duisburg job
Şube müdürünün temsil yetkisi üç yıl uzatıldı|The authority of the branch manager is extended by three years
12 katta tamamlandı|Finished on 12 floors
18 nokta kuruldu|18 points set up
34 kapak takıldı|34 covers fitted
60 can yeleği dağıtıldı|60 life jackets handed out
Alan kapatıldı, işaretçi görevlendirildi|The area is closed off and a signaller is in place
Bariyer çekildi|The barrier is up
Beyanların tamamı toplandı|All declarations are in
Bütçe projelere dağıtıldı|The budget was shared out over the projects
Dört cihaz kondu, ölçüm sınırın altında|Four units are in place, readings are below the limit
Genel kurul seçti|Elected by the general assembly
Kredi kullanıldı|The loan was drawn
Liste açıldı, sorumlular belirlendi|The list is open and the owners are named
Mektup işverene teslim edildi|The letter was handed to the client
Notere onaylatıldı, ticaret siciline verildi|Certified by the notary and filed at the trade registry
Sicile işlendi|Entered in the registry
Sözleşme imzalandı, ilk dilim geldi|The contract is signed and the first part has arrived
Taşındı, deneme geçti|Moved, and the trial passed
Teklif ortakla birlikte verildi|The bid was handed in together with the partner
Teklif verildi, iş alındı|Bid handed in, job won
Teklif verildi|Bid handed in
Vardiya başladı, 140 kişi çalışıyor|The shift has started, 140 people work on it
Vinçler teslim alındı, bakım takvimine girdi|The cranes have arrived and are on the maintenance calendar
Yelekler dağıtıldı|The vests were handed out
Yeni fiyat listesi yayımlandı|The new price list is out
Yeni sınırlar uygulanıyor|The new limits are in use
Çağrı ilan edildi, ortaklara yazıldı|The call was announced and the shareholders were written to
İki depoda giriş fişleri eksikmiş, tamamlandı|Receipts were missing in two warehouses and have been completed
İkinci taksit ödendi|The second part was paid
İlk toplantı yapıldı|The first meeting was held
İzin formu bütün ekiplere anlatıldı|The permit form was explained to all crews
Arşivin toplanması|Collecting the archive
Elektrik, su ve internet abonelikleri|Electricity, water and internet contracts
Kesin hesap|Final account
Kesin kabul|Final acceptance
Proje banka hesabı|Project bank account
SGK ilişiksizlik yazısı|Clearance from the social security
Sahanın teslimi|Handing back the site
Sigorta poliçelerinin sonu|End of the insurance policies
Teminat kesintisinin tahsili|Collecting the retention
İşverenle ibra|Mutual release with the client
Asgari işçilik farkı ödendi|The minimum labour difference was paid
Beş ataşman imza bekliyor|Five measurement sheets wait for a signature
Irak'ta bu yazı aranmıyor|This letter is not needed in Iraq
Kalan primin bir kısmı iade alındı|Part of the remaining premium was paid back
Tutanak imzalı, 11 eksik yazıldı|The report is signed, 11 snags were written down
Üç klasör eksik|Three folders are missing
İşverene yazı gönderildi, ödeme bekleniyor|A letter went to the client, the payment is awaited
İşverenle mutabık kalındı|Agreed with the client
Kurucu başkanın bağlı olduğu bir yönetici yok|The founding chair has no manager
Konu kapandı, artık beklenmiyor|The matter is closed, it is no longer expected
Beklediğimiz oldu, gideri bütçeye işledik|What we expected has happened; the cost is in the budget
Tedbir uygulandı|The measure was carried out
Durum daha iyi görünüyor, olasılığı düşürdük|It looks better, we lowered the chance
Olasılık arttı, iki haftada bir bakacağız|It has become more likely, we will look every two weeks
Boya ekibi bayramdan sonra geç dönebilir|The painting crew may come back late after the holiday
Geçen yıl ekibin üçte biri bir hafta geç geldi|Last year a third of the crew came back a week late
İkinci bir ekiple ön anlaşma yap|Make a preliminary agreement with a second crew
Kazan parçaları ağır yük iznine takılabilir|The boiler parts may get stuck at the heavy load permit
Karayolu izni her sefer için ayrı isteniyor|A separate road permit is needed for every trip
İzin başvurusunu gemi kalkarken yap|Apply for the permit when the ship sails
Köprü kirişleri için vinç bulunamayabilir|There may be no crane for the bridge girders
Bu kapasitede vinçten ülkede dört tane var|There are four cranes of this capacity in the country
Vinci üç ay önceden ayırt|Book the crane three months ahead
İthal aydınlatmanın gümrük vergisi artabilir|The customs duty on imported lighting may go up
Siparişi vergi değişmeden ver|Place the order before the duty changes
Köprü altında tekne trafiği kazaya yol açabilir|Boat traffic under the bridge may lead to an accident
Nehirden günde 40 tekne geçiyor|40 boats a day pass on the river
Şamandıra ve gözcü koy|Place buoys and a lookout
Ameliyathane tavanları geç kapanabilir|The operating room ceilings may be closed late
Altı ayrı ekip aynı tavanda çalışıyor|Six crews work in the same ceiling
Tavan işleri için ortak günlük plan yap|Make a joint daily plan for the ceiling work
Kalıpçı ekip başka işe geçebilir|The formwork crew may move to another job
Ekiple iş sonuna kadar sözleşme yap|Sign with the crew until the end of the job
Kazan ruhsatı için ek deney istenebilir|An extra test may be asked for the boiler licence
Deney planını ruhsat kurumuna önceden göster|Show the test plan to the licensing body in advance
Hazır beton santrali bayramda durabilir|The ready-mix plant may stop during the holiday
İkinci santralle yedek anlaşma yap|Make a backup agreement with a second plant
Kredi faizleri yükselebilir|Loan interest may go up
Kısa vadeli krediyi uzun vadeye çevir|Turn the short-term loan into a long-term one
Süre uzatımı kabul edilmeyebilir|The extension of time may be refused
İşveren yağışlı günlerin yarısını saymıyor|The client does not count half of the rainy days
Yağış kayıtlarını ayda bir işverene imzalat|Have the rain records signed by the client once a month
Cephe detayı yangın yönetmeliğine takılabilir|The facade detail may fail the fire regulation
Detayı itfaiyeye önceden göster|Show the detail to the fire brigade in advance
Enerji fiyatları ısıtma giderini artırabilir|Energy prices may push up the heating cost
Kış için sabit fiyatlı sözleşme yap|Sign a fixed price contract for the winter
Ağaç kesim izni gecikebilir|The tree felling permit may be delayed
Kesim mart başında yasaklanıyor|Felling is forbidden from the beginning of March
Başvuruyu ocak ortasında yap|Apply in mid-January
Son parselin bedeli hemen ödenecek|The price of the last plot will be paid at once
Ödeme yapıldı, parsel teslim alındı|Paid, and the plot was taken over
Arsa için pazarlık başlatılacak|Negotiations for the plot will begin
Satıcıyla ön anlaşma imzalandı|A preliminary agreement was signed with the seller
Deneyimli bir firmayla iş ortaklığı kurulacak|A joint venture will be formed with an experienced firm
Ortaklık sözleşmesi imzalandı|The partnership agreement is signed
Şantiye yollarına her sabah kum dökülecek|Sand will be spread on the site roads every morning
Kum deposu kuruldu|A sand store is in place
Genel kurul tarihi|Date of the general assembly
Genel kurul nisan sonunda toplanacak|The general assembly will meet at the end of April
Bağımsız denetçi seçimi|Choice of the independent auditor
Geçen yılki denetçi yeniden önerilecek|Last year's auditor will be proposed again
Denetçiyle sözleşme imzalandı|The contract with the auditor is signed
Merkez giderlerinin sınırı|Limit of the head office costs
Merkez giderleri geçen yılı yüzde 10'dan fazla aşmayacak|Head office costs will not exceed last year by more than 10 per cent
Birimlere yazıldı|The units were written to
Boştaki kule vinçlerin kiraya verilmesi|Renting out the idle tower cranes
İki vinç şubattan sonra boşta kalıyor|Two cranes are idle after February
Boşta kalan vinçler kiraya verilecek|The idle cranes will be rented out
Bir vinç için sözleşme yapıldı|A contract was signed for one crane
Sağlık sigortasının yenilenmesi|Renewal of the health insurance
Poliçe gelecek ay bitiyor|The policy ends next month
Poliçe aynı firmayla yenilenecek|The policy will be renewed with the same firm
Poliçe yenilendi|The policy was renewed
Kazan şubesine ikinci imza yetkilisi|A second authorised signature for the Kazan branch
Şube müdürü izindeyken ödeme yapılamıyor|No payment can be made while the branch manager is on leave
Şube muhasebecisine ikinci imza yetkisi verildi|The branch accountant is authorised as the second signature
Boş arsaların satışı|Sale of the empty plots
Dört arsa beş yıldır kullanılmıyor|Four plots have not been used for five years
İki arsa satılacak, ikisi elde tutulacak|Two plots will be sold and two kept
Satış ilanı verildi|The sale was advertised
Yıllık ücret artışı|Yearly pay rise
Ücret artışı önerildiği gibi uygulanacak|The pay rise will be applied as proposed
Yeni ücretler bordroya işlendi|The new wages are in the payroll
Banka kredi sınırının artırılması|Raising the bank credit limit
Üç proje aynı ayda malzeme alıyor|Three projects buy material in the same month
Bankalarla yeni sınır konuşulacak|A new limit will be discussed with the banks
İki bankayla anlaşıldı|Agreed with two banks
Araçlara takip cihazı|Tracking devices for the vehicles
Bütün şirket araçlarına takip cihazı takılacak|All company vehicles will get a tracking device
Cihazlar takıldı|The devices are fitted
Üniversite kampüsü için fiyat indirimi|Price reduction for the university campus
İşveren ikinci turda yeni fiyat istedi|The client asked for a new price in the second round
En fazla yüzde 2 indirim yapılacak|The reduction will be 2 per cent at most
Yeni fiyat verildi|The new price was handed in
Atık su arıtma işinde ortaklık payı|Our share in the waste water treatment job
Payımız yüzde 60 olarak kalacak|Our share stays at 60 per cent
Ortakla mutabık kalındı|Agreed with the partner
Kentsel dönüşüm ihalesi|Urban renewal tender
Nehir taşımasında ikinci nakliyeci|Second carrier for the river transport
İlk sefer tek bir nakliyeciye bağlı|The first voyage depends on a single carrier
İkinci bir nakliyeciyle de anlaşma yapılacak|An agreement will be made with a second carrier too
Anlaşma imzalandı|The agreement is signed
Geciken hakedişler için faiz yazısı|Letter on interest for late certificates
Üç hakediş 30 günü geçti|Three certificates are more than 30 days late
İşverene faiz yazısı gönderilecek|A letter on interest will be sent to the client
Yazı gönderildi|The letter was sent
Taşeron teminatları|Guarantees of the subcontractors
İki taşeron teminatını yenilemedi|Two subcontractors have not renewed their guarantee
Teminatı biten taşerona ödeme yapılmayacak|No payment to a subcontractor whose guarantee has ended
İki taşeron da teminatını yeniledi|Both subcontractors renewed their guarantee
Soğuk günler için yedek işler|Spare work for cold days
Her şantiye soğukta yapılabilecek işleri listeleyecek|Every site will list the work that can be done in the cold
Listeler toplandı|The lists are in
Risk listesinin özeti|Summary of the risk list
Üç aylık özet yönetim kuruluna sunulacak|A quarterly summary will go to the board of directors
Özet sunuldu|The summary was presented
Habersiz kasa sayımları|Surprise cash counts
Her şantiyede ayda bir habersiz kasa sayımı yapılacak|Every site will have a surprise cash count once a month
İlk sayımlar yapıldı, fark yok|The first counts are done, no difference
Tek teklifle yapılan alımlar|Purchases made with a single quote
Tek teklifli her alımın gerekçesi yazılacak|The reason will be written for every purchase with a single quote
Kural uygulanıyor|The rule is in use
Kullanıcı yetkilerinin gözden geçirilmesi|Review of the user rights
Bütün yetkilere yılda iki kez bakılacak|All rights will be looked at twice a year
İlk inceleme bitti|The first review is finished
Acil durum tatbikatı|Emergency drill
Gündüz ve gece birer tatbikat yapılacak|One drill will be held by day and one by night
Tatbikat yapıldı, herkes altı dakikada toplandı|The drill was held, everybody gathered in six minutes
Yangın tüplerinin yeri|Places of the fire extinguishers
Her katta iki yangın tüpü bulunacak|Every floor will have two fire extinguishers
Eksik tüpler yerleştirildi|The missing extinguishers are in place
Elektrik panolarının kilidi|Locks on the electrical panels
Bütün panolar kilitli tutulacak|All panels will be kept locked
Panolar kilitlendi|The panels are locked
Yaya yolunun ayrılması|Separate way for pedestrians
Kamyonlar ve yayalar aynı kapıdan giriyor|Lorries and pedestrians use the same gate
Araç yolu ile yaya yolu bariyerle ayrılacak|A barrier will separate vehicles and pedestrians
Bariyerler kondu|The barriers are in place
Yeni gelenlerin eğitimi|Training of newcomers
Eğitim almayan kimse sahaya girmeyecek|Nobody enters the site without the training
Kapıda kontrol başladı|Checks at the gate have begun
Yüksekte çalışma kemerleri|Harnesses for work at height
Eski kemerler toplanıp yenileri dağıtılacak|Old harnesses will be collected and new ones handed out
Kemerler değiştirildi|The harnesses were changed
Gürültülü işlerde kulaklık|Ear protection at noisy work
Kırım ve kesim işlerinde kulaklık zorunlu olacak|Ear protection will be compulsory for breaking and cutting
Kulaklıklar dağıtıldı|The ear protection was handed out
İlk yardım dolabı|First aid cabinet
Dolaplar tamamlanacak ve ayda bir bakılacak|The cabinets will be filled up and checked once a month
Dolaplar tamamlandı|The cabinets are filled up
Kaldırma halatlarının kontrolü|Check of the lifting slings
Halatlar her ay kontrol edilip etiketlenecek|The slings will be checked and tagged every month
İlk kontrol yapıldı, üç halat değiştirildi|The first check is done, three slings were changed
Akşam aydınlatması|Evening lighting
Karanlık kalan geçişlere lamba konacak|Lamps will be placed in the dark passages
Lambalar takıldı|The lamps are fitted
Şimdilik onaylanmadı|Not approved for now
Konu üç ay sonra yeniden görüşülecek|The topic will be discussed again in three months
Öneri kabul edildi|The proposal is accepted
Tamamlandı|Finished
Yapıldı, belgesi dosyada|Done, the paper is in the file
Karar uygulandı|The decision was carried out
Kesinti hesaba geçti|The retention has reached the account
Arşiv tamamlandı, merkeze gönderildi|The archive is complete and was sent to head office
İbraname karşılıklı imzalandı|Both sides signed the release
Hesap kapatıldı|The account was closed
Kesin kabul tutanağı imzalandı|The final acceptance report was signed
Alım kazancının beklenmeyen giderlere aktarımı|Buying gain moved to contingency
Yedek para, genel giderden ayrı izlenecek|Reserve money, followed apart from the overheads
Yedek paraya aktarım|Moved to the reserve
# Contracts: terms, claims, instructions, papers, court cases
Ayıplı betonun kırım ve yeniden yapım bedeli|Cost of breaking out and rebuilding defective concrete
Depozito ve tadilat bedeli iadesi|Refund of the deposit and the fit-out cost
Fatura farkı için icra takibi|Debt enforcement for an invoice difference
Fazla mesai ve hafta tatili alacağı|Claim for overtime and weekly rest days
Fazla ödenen avansın geri alınması|Getting back an overpaid advance
Geç ödenen hakedişlerin faizi|Interest on progress payments paid late
Kazı sırasında duvarda çatlak, tazminat|Crack in a wall during the excavation, compensation
Kesilen geç teslim cezasının iadesi|Refund of the late delivery penalty that was deducted
Kıdem ve ihbar tazminatı|Severance and notice pay
Maddi ve manevi tazminat|Material and moral damages
# gün süre ve bedel kabul edildi.|# days and the amount were accepted.
# gün süre ve bedelin tamamı kabul edildi.|# days and the whole amount were accepted.
# gün süre verildi, bedel anlaşıldığı gibi.|# days were given, the amount as agreed.
# gün süre verildi.|# days were given.
Bedel zeyilname ile kabul edildi.|The amount was accepted with an amendment.
Gecikme kabul edildi, faiz oranında anlaşılamadı.|The delay was accepted, the interest rate was not agreed.
Mücbir sebep kabul edildi, # gün önerildi. Bedel verilmedi.|Force majeure was accepted, # days were offered. No money was given.
Müşavir # gün süreyi uygun gördü, bedel için ayrıntılı hesap istedi.|The consultant found # days reasonable and asked for a detailed calculation of the amount.
Reddedildi: ödeme kanalı riski yüklenicide sayıldı.|Refused: the risk of the payment channel was seen as the contractor's.
Yerleşim değişikliği kabul edildi, # yerine # gün önerildi.|The change of layout was accepted, # days were asked and # were offered.
Anlaşma tutarı ödendi.|The agreed amount was paid.
Banka yazıları ve gecikme tablosu verildi.|The bank letters and the table of delays were handed in.
Başvuru dosyası teslim edildi.|The application file was delivered.
Başvuru yapıldı, kurul üyeleri kabul etti.|The application was made, the board members accepted it.
Bilirkişi # milyon TL hesapladı.|The expert calculated # million TL.
Bilirkişi tadilat bedelini # bin TL buldu.|The expert put the fit-out cost at # thousand TL.
Cevap dilekçesi ve kazı öncesi fotoğraflar verildi.|The reply and the photos from before the excavation were handed in.
Cevap dilekçesi verildi, puantajlar eklendi.|The reply was handed in with the timesheets.
Cevap dilekçesi verildi.|The reply was handed in.
Cevap dilekçesi, eğitim ve KKD kayıtları verildi.|The reply and the training and safety equipment records were handed in.
Dava dilekçesi verildi.|The statement of claim was filed.
Davanın kısmen kabulüne karar verildi.|The court accepted the claim in part.
Karot sonuçları bizi doğruladı.|The core samples proved us right.
Keşif kararı alındı.|An on-site inspection was ordered.
Kurul makine saatlerinin günlük dökümünü istedi.|The board asked for a daily breakdown of the machine hours.
Kusur bilirkişisi atandı.|An expert was appointed to look at the fault.
Tanık listesi istendi.|A list of witnesses was asked for.
Ödeme emri tebliğ edildi, itiraz gelmedi.|The payment order was served, no objection came.
İki faturanın aslı istendi.|The originals of two invoices were asked for.
İlk görüşme: karşı taraf cezanın yarısını istiyor.|First meeting: the other side wants half of the penalty.
İlk rapor: kusurun yüzde #'ı bizde.|First report: # percent of the fault is ours.
Geçici kabul yapıldı, sigorta kapandı.|Provisional acceptance was given, the insurance is closed.
Akaryakıt tankı izni|Fuel tank permit
Atık su deşarj izni|Waste water discharge permit
Gece çalışma izni|Night work permit
Genel merkez kira sözleşmesi|Lease of the head office
Gümrük vekâletnamesi|Customs power of attorney
Hazır beton uygunluk belgesi|Ready-mix concrete conformity certificate
Kalite yönetim belgesi|Quality management certificate
Kamp işletme izni|Camp operating permit
Kule vinç kurulum izni|Tower crane erection permit
Meslek odası kaydı (Almanya)|Registration with the professional chamber (Germany)
Mesleki sorumluluk sigortası (tasarım)|Professional liability insurance (design)
Montaj tüm riskler sigortası|Erection all risks insurance
Mühendis lojmanı kirası|Lease of the engineers' housing
Nakliyat abonman sigortası|Open cover cargo insurance
Nehir içi çalışma izni|Permit to work in the river
Radyografi çalışma izni|Radiography work permit
Telsiz ruhsatı|Radio licence
Ticaret sicil kaydı (Almanya)|Commercial register entry (Germany)
Yapı birliği üyeliği (Rusya)|Membership of the builders' union (Russia)
Yapı izni|Construction permit
Yapı izni (kule)|Construction permit (tower)
Yapı müteahhitliği yetki belgesi (A grubu)|Contractor licence (group A)
Yapı ruhsatı|Building permit
Yüklenici ruhsatı (Irak)|Contractor licence (Iraq)
Çevre yönetim belgesi|Environmental management certificate
Üçüncü şahıs sorumluluk sigortası|Third party liability insurance
İSG yönetim belgesi|Health and safety management certificate
İhale vekâletnamesi|Tender power of attorney
İhracatçı birliği üyeliği|Membership of the exporters' association
İmza sirküleri|List of authorised signatures
İnşaat tüm riskler sigortası|Contractors' all risks insurance
İş makineleri kırılma sigortası|Machinery breakdown insurance
İşveren sorumluluk sigortası|Employer's liability insurance
Şantiye arazisi kirası|Lease of the site land
Şantiye sigortası (Kazan)|Site insurance (Kazan)
Şube temsil yetkisi (Irak)|Authority to represent the branch (Iraq)
Şube temsil yetkisi (Rusya)|Authority to represent the branch (Russia)
Talimatı geri çektiler, iş yapılmadı.|They took the instruction back, the work was not done.
Yazıyla teyit ettiler.|They confirmed it in writing.
#. kat, güney cephe|#th floor, south facade
Acil girişi|Emergency entrance
B blok, örnek daire|Block B, show flat
Boru hattı|Pipeline
Döşeme|Slab
Dış saha|Outdoor area
Giriş holü|Entrance hall
Kolon başlıkları|Column heads
Ofis bloğu|Office block
# ayağı|Pier #
Saha girişi|Site entrance
Türbin holü|Turbine hall
Yemek katı|Food court
Zemin kat, C aksı|Ground floor, axis C
Çatı|Roof
İstinat duvarı|Retaining wall
Şaft|Shaft
Bildirim yazısı, elden teslim alındı|Notice letter, received by hand
Maliyet dökümü ve faturalar|Cost breakdown and invoices
Olaydan önceki ve sonraki iş programı|Programme before and after the event
Saha toplantısı tutanağı|Minutes of the site meeting
Sahadan fotoğraflar, ortak klasör|Photos from site, shared folder
Arabuluculuk bürosu|Mediation office
Asliye hukuk mahkemesi|Civil court of first instance
Sulh hukuk mahkemesi|Civil court of peace
Ticaret mahkemesi (Kazan)|Commercial court (Kazan)
Uyuşmazlık kurulu (DAB)|Dispute board (DAB)
Vergi mahkemesi|Tax court
Yüksek fen kurulu|High technical board
İcra dairesi|Enforcement office
İş mahkemesi|Labour court
Duruşma|Hearing
Haciz talebi için son gün|Last day to ask for seizure
Kurul duruşması|Board hearing
Kurulun istediği makine saat dökümünü ver|Submit the machine hour breakdown the board asked for
Kusur raporu bekleniyor, duruşma|Waiting for the fault report, hearing
Son arabuluculuk görüşmesi|Last mediation meeting
Tanık dinlenmesi|Hearing of witnesses
İkinci bilirkişi raporuna itiraz|Objection to the second expert report
# eski işçi|# former workers
# eski şoför|# former drivers
Demir tedarikçisi|Rebar supplier
Eski kiracı|Former tenant
Komşu parsel maliki|Owner of the neighbouring plot
Vergi dairesi|Tax office
İş kazası geçiren işçinin ailesi|Family of the worker in the accident
# bin TL ödendi.|# thousand TL paid.
Bedelin tamamı kabul edildi, tahsil edildi.|The full amount was accepted and collected.
Bilirkişi raporundan sonra # milyon TL ile anlaşıldı.|Settled for # million TL after the expert report.
İtiraz üzerine takip durdu, dosya kapandı.|The enforcement stopped on objection, the file was closed.
Akreditif bankası değişti, teyit masrafı bize kaldı.|The letter of credit bank changed and the confirmation cost fell on us.
Ameliyathane sayısı arttı, klima santralı kapasitesi büyütüldü.|The number of operating theatres went up, the air handling unit was made larger.
Belediye ruhsat için ek yangın mühendisliği raporu istedi.|The municipality asked for an extra fire engineering report for the permit.
Beton ve nervürlü çelik fiyatları teklif gününe göre arttı. Sözleşme bu iki kalemde fiyat farkı tanıyor. Aylık alım faturaları ile endeks karşılaştırması ekte.|Concrete and ribbed steel prices rose compared with the bid day. The contract allows a price adjustment for these two items. A comparison of the monthly purchase invoices with the index is attached.
Bina akustiği raporu cephe camlarında ses yalıtım sınıfını yükseltti. Cam kalınlığı ve doğrama kesiti değişiyor, numune testi istendi.|The building acoustics report raised the sound insulation class of the facade glass. Glass thickness and frame profile change, a sample test was requested.
Dicle taşkınında kazık platformu su altında kaldı, imalat durdu. Su seviyesi ölçümleri ve günlük raporlar ekte.|The pile platform went under water in the Tigris flood and work stopped. Water level readings and daily reports are attached.
Dört hakediş ortalama # gün geç ödendi. Finansman maliyeti banka yazılarıyla hesaplandı.|Four progress payments were paid # days late on average. The financing cost was calculated with bank letters.
Gaz idaresi bağlantı noktasını # km doğuya aldı. Hat uzadı, iki yol geçişi eklendi. Bağlantı noktasını sağlamak işverenin işi.|The gas authority moved the connection point # km to the east. The line became longer and two road crossings were added. Providing the connection point is the client's job.
Görüntüleme merkezi yerleşimi işverence üç kez değişti. Kurşun kaplama ve zemin takviyesi yeniden yapıldı.|The client changed the layout of the imaging centre three times. Lead lining and floor strengthening were done again.
Kasım ve aralıkta hava # derecenin altına indi, dış montaj durdu. Bildirim yazısı henüz gönderilmedi.|In November and December the temperature fell below # degrees and outdoor erection stopped. The notice letter has not been sent yet.
Kiracı ara kat ekletti, çelik taşıyıcı ve merdiven ilave edildi.|The tenant had a mezzanine added; steel frame and stairs were built for it.
Kiracı istedi: yemek katı # m² büyüdü, havalandırma ve yangın hatları yenilendi.|At the tenant's request the food court grew by # m²; ventilation and fire lines were renewed.
Km # ile # arasında zemin sondajında yumuşak kil çıktı. Taş kolon imalatı ihale projesinde yoktu.|Boring between km # and # found soft clay. Stone columns were not in the tender design.
Km # ile # arasında kamulaştırma bitmediği için yer teslimi yapılmadı. Ekipler kesimlere bölündü, makine parkı bekledi.|The site between km # and # was not handed over because the expropriation was not finished. The crews were split over sections and the machines waited.
Km # menfezinin kesiti idarece değiştirildi, kalıp takımı yeniden yapılıyor.|The authority changed the cross-section of the culvert at km #; the formwork set is being made again.
Taşıyıcı tabaka zemin raporunda yazandan # m aşağıda bulundu. # kazığın boyu uzadı.|The bearing layer was found # m deeper than the soil report says. # piles became longer.
Viyadük temelleri münferit temelden kazıklı temele çevrildi.|The viaduct foundations were changed from pad footings to piled foundations.
Yer teslimi gecikmesi boyunca bekleyen makine ve ekiplerin bedeli istendi. İdare yalnız süre verileceğini, bedel ödenmeyeceğini yazdı.|Payment was claimed for the machines and crews that waited while the site was not handed over. The authority wrote that it will give time only and pay nothing.
Zemin suyu etüdü beklenenin üstünde çıktı, bodrum yalıtımı bohçalama sistemine çevrildi.|The groundwater study came out higher than expected; the basement waterproofing was changed to a full tanking system.
İtfaiye denetimi sonrası yangın senaryosu değişti, duman damperleri eklendi.|The fire scenario changed after the fire brigade inspection; smoke dampers were added.
İşveren cephede kompozit panel yerine seramik panel istedi. Yeni malzemenin temin süresi # hafta, taşıyıcı profil sıklığı değişiyor.|The client asked for ceramic panels on the facade instead of composite panels. The new material takes # weeks to arrive and the spacing of the support profiles changes.
İşveren kondenser kapasitesini büyüttü, bir soğutma kulesi hücresi eklendi.|The client enlarged the condenser capacity; one cooling tower cell was added.
İşverenin seçtiği türbin üreticisi rotoru # ay geç teslim etti. Gümrük ve taşıma kayıtları ekte.|The turbine manufacturer chosen by the client delivered the rotor # months late. Customs and transport records are attached.
Ambulans saçağını iki araçlık yapın.|Make the ambulance canopy wide enough for two vehicles.
Asma tavan yüksekliğini # cm artırın, aydınlatma buna göre değişsin.|Raise the suspended ceiling by # cm and change the lighting to suit.
Barbakan aralığını # metreye indirin.|Reduce the weep hole spacing to # metres.
Beton dökümünü geceye alın.|Move the concrete pour to the night.
Bu hafta sonu ziyaret var, gürültülü işleri durdurun.|There is a visit this weekend, stop the noisy work.
Bölme duvarını C aksından iki metre içeri alın.|Move the partition wall two metres in from grid line C.
Cephe ankrajlarını # cm içeri alın.|Move the facade anchors # cm in.
Drenaj borusunun çapını # mm yapın.|Make the drainage pipe # mm in diameter.
Etriye aralığını başlıkta # cm'ye indirin.|Reduce the stirrup spacing in the pile cap to # cm.
Grobetonu # cm kalınlaştırın.|Make the blinding concrete # cm thicker.
Kapı yönlerini dışa açılır yapın.|Make the doors open outwards.
Kaynak filmi oranını yüzde #'ye çıkarın.|Raise the share of X-rayed welds to # per cent.
Kazık başlığında ek donatı isteriz, dökümü yarına bırakın.|We want extra rebar in the pile cap, leave the pour until tomorrow.
Kiracı ünitesine ikinci bir davlumbaz hattı bırakın.|Leave a second extract hood line for the tenant unit.
Menfezin taban kotunu # cm yükseltin, kalıbı buna göre çevirin.|Raise the invert level of the culvert by # cm and turn the formwork to suit.
Mutfak tezgâhını # cm uzatın, bütün dairelerde böyle olacak.|Make the kitchen counter # cm longer, the same in all flats.
Numune paneli onaylanana kadar kuzey cephede montaj yapmayın.|Do no installation on the north facade until the sample panel is approved.
Otopark zeminini beton yerine kilit taşı yapın.|Pave the car park with interlocking blocks instead of concrete.
Pompa kaidelerini # cm yükseltin.|Raise the pump bases by # cm.
Rögar kapaklarını ağır tip yapın.|Use heavy-duty manhole covers.
Servis yolunu doğu kapısına alın, batı kapısı kapatılacak.|Move the service road to the east gate, the west gate will be closed.
Temel altına ilave # cm stabilize serin.|Lay an extra # cm of gravel under the foundation.
Yangın durdurucu harcı her katta tekrar edin.|Repeat the fire-stopping mortar on every floor.
Yağ soğutucu kaidesini doğuya döndürün.|Turn the oil cooler base to the east.
Çatıya ikinci bir çıkış kapağı ekleyin.|Add a second access hatch to the roof.
İki toplantı odasını birleştirin.|Join the two meeting rooms.
# kişi evsiz kalır|# people lose their housing
Banka talimatı ve sözleşme imzalanamaz|Bank instructions and contracts cannot be signed
Banka ve resmi işler durur|Banking and official business stop
Beton dökümü kabul edilmez|Concrete pours are not accepted
Beton pompası caddeye çıkamaz|The concrete pump may not go onto the street
Beton santralı durur|The batching plant stops
Fatura kesilemez|No invoices can be issued
Gece beton dökülemez|No concrete can be poured at night
Gümrükten mal çekilemez|No goods can be cleared through customs
Hakediş ödenmez|The progress payment is not paid
Hasarı kendimiz öderiz, banka kredisi durur|We pay for damage ourselves and the bank loan stops
Kaba inşaat durur|The structural work stops
Kaynak filmi çekilemez|No weld X-rays can be taken
Kazıya başlanamaz|Excavation cannot start
Kendi tasarımımızı işverene veremeyiz|We cannot give the client our own design
Komşu yapılardaki zararı kendimiz öderiz|We pay for damage to neighbouring buildings ourselves
Mahkemede temsil edilemeyiz|Nobody can represent us in court
# ve # ayağında iş durur|Work on piers # and # stops
Sahada yakıt depolanamaz|No fuel can be stored on site
Taş ocağı durur, dolgu malzemesi gelmez|The quarry stops and no fill material comes
Taşınma gerekir|We have to move out
Teklif verilemez|No bid can be submitted
Telsizler kapatılır|The radios are switched off
Türbin montajı yapılamaz|The turbine cannot be erected
Vinç ve ekskavatör hasarı ödenmez|Crane and excavator damage is not paid
Vinç çalışamaz|The crane may not work
Yeni iş alınamaz, vize davetiyesi çıkmaz|No new jobs can be taken and no visa invitations are issued
Yoldaki malzeme sigortasız kalır|Material on the road is not insured
Yurt dışı işlerde yeterlik düşer|Our qualification for jobs abroad drops
İhale yeterlik puanı düşer|Our tender qualification score drops
İhaleye girilemez, ruhsat alınamaz|No tenders can be entered and no permits obtained
İhracat desteği alınamaz|No export support can be received
İnşaat mühürlenir|The construction is sealed
İş kazası tazminatı bize kalır|Compensation for work accidents falls on us
İşveren sahaya girişi kapatır|The client closes access to the site
İşçiler kampta kalamaz|The workers may not stay in the camp
Şantiye taşınır|The site has to move
Şantiyede iş yapılamaz|No work can be done on site
Arazi sahibi|Land owner
Belgelendirme kuruluşu|Certification body
Bölge denetim kurumu|Regional inspection authority
Bölge yapıcılar birliği|Regional builders' association
Büyükşehir belediyesi|Metropolitan municipality
Haberleşme kurumu|Communications authority
Hava ulaştırma idaresi|Civil aviation authority
Kaymakamlık|District governor's office
Konsolosluk|Consulate
Mülk sahibi|Property owner
Noter|Notary
Planlama bakanlığı|Ministry of Planning
Radyasyon kurumu|Radiation authority
Sicil mahkemesi|Registry court
Su kaynakları idaresi|Water resources authority
Ulaşım koordinasyon merkezi|Transport coordination centre
Valilik|Governor's office
Vilayet|Province
Zanaat odası|Chamber of crafts
Çevre ve şehircilik müdürlüğü|Directorate of environment and urban planning
İhracatçılar birliği|Exporters' association
İl çevre müdürlüğü|Provincial environment directorate
İlçe belediyesi|District municipality
Şehir yapı dairesi|City building department
# kişilik kamp|Camp for # people
# daire|# flats
# el telsizi|# hand radios
Km # beton santralı|Batching plant at km #
Km # şantiye alanı|Site area at km #
Km # taş ocağı|Quarry at km #
Kuzey cephe caddesi|Street on the north side
Ankara mahkemeleri|Courts of Ankara
DAAB, sonra ICC tahkimi (Paris)|DAAB, then ICC arbitration (Paris)
DAB, sonra ICC tahkimi|DAB, then ICC arbitration
Düsseldorf mahkemeleri|Courts of Düsseldorf
Erbil mahkemeleri|Courts of Erbil
Frankfurt mahkemeleri|Courts of Frankfurt
ICC tahkimi (Cenevre)|ICC arbitration (Geneva)
Moskova ticaret tahkimi|Moscow commercial arbitration
İstanbul mahkemeleri|Courts of İstanbul
İzmir mahkemeleri|Courts of İzmir
Anahtar teslim: miktar artışı ödenmez, yalnız yazılı değişiklik ödenir|Turnkey: extra quantities are not paid, only written changes are
Performans testleri geçilmeden geçici kabul yok|No provisional acceptance before the performance tests are passed
Türbin tedarikçisini işveren seçti: gecikmesi işverene ait|The client chose the turbine supplier: its delay is the client's
Beton ve demirde fiyat farkı var, öteki kalemlerde yok|Price adjustment on concrete and rebar, none on the other items
Teslim blok blok yapılır, her blok için ayrı ceza işler|Handover goes block by block, each block has its own penalty
Örnek daire onayı olmadan seri imalata geçilmez|No series production before the sample flat is approved
Değişen işte yeni birim fiyat işe başlamadan yazılı bildirilir|For changed work the new unit price is given in writing before the work starts
Garanti süresi beş yıl: teslim tutanağı günü başlar|The warranty is five years: it starts on the day of the handover record
Cephe ve yangın için ruhsat şartları işverenin sorumluluğunda|Permit conditions for facade and fire are the client's responsibility
Geçici kabul yapıldı, kesin kabul için garanti süresi bekleniyor|Provisional acceptance is done, the warranty period runs until final acceptance
Kiracı değişiklikleri ayrı zeyilname ister|Tenant changes need a separate addendum
Ödemeler avro, kur farkı yükleniciye ait|Payments are in euro, the exchange difference is the contractor's
Kiracı ilaveleri ayrı fiyatla ödenir|Tenant additions are paid at a separate price
Medikal ekipman yerleşimini işveren verir|The client gives the layout of the medical equipment
Ameliyathane kabulü bağımsız kuruluş raporuna bağlı|Acceptance of the operating theatres depends on an independent report
Sosyal konut: daire teslimleri kura gününe bağlı|Social housing: handover of the flats depends on the day of the draw
İş artışı yüzde #'yi geçemez|Extra work may not go over # per cent
Taşkın mücbir sebep sayılır: süre verilir, bedel verilmez|A flood counts as force majeure: time is given, money is not
Geç ödemede aylık faiz istenir, faiz için ayrıca bildirim gerekmez|Monthly interest is due on late payment, no separate notice is needed
İthal ekipman gecikmesinde gümrük kaydı kanıt olarak istenir|For a delay of imported equipment the customs record is required as evidence
Kış çalışması programda var: yalnız # derecenin altı süre hakkı verir|Winter work is in the programme: only below # degrees gives a right to time
İş artışı sözleşme bedelinin yüzde #'sini geçemez|Extra work may not go over # per cent of the contract price
Süre uzatımı, sebep ortaya çıktıktan sonra # gün içinde yazıyla istenir|An extension of time is requested in writing within # days after the cause arises
Her ay fiyat farkı hesabı hakedişle birlikte verilir|The price adjustment is submitted every month with the progress payment
Alman hukuku|German law
Irak hukuku|Iraqi law
Rus hukuku|Russian law
Türk hukuku|Turkish law
İngiliz hukuku|English law
İsviçre hukuku|Swiss law
# Tenders: files, questions, price items
# günlük süreye ekip yetiştiremedik|We could not find a crew for the # day period
Almanya referansımız yeterli bulunmadı|Our references in Germany were not enough
Avanssız ve sınırsız gecikme cezalı sözleşmeyi kabul etmedik|We did not accept a contract without an advance and with unlimited delay damages
Benzer iş belgesi istenen büyüklükte değildi|Our certificate of similar work was not large enough
Fiyat: # katılımcı arasında beşinci|Price: fifth among # bidders
Fiyat: # katılımcı|Price: # bidders
Fiyat: deniz ekipmanı kiralıktı|Price: the marine equipment was rented
Fiyat: dolgu malzemesi ocağı uzaktı|Price: the quarry for the fill was far away
Fiyat: kazananın %# üzerinde|Price: #% above the winner
Fiyat: mekanik taşeronun teklifi yüksekti|Price: the offer of the mechanical subcontractor was high
Fiyat: yerel işçilik ücretleri düşük girilmişti, sonra payla dengelendi|Price: local labour rates were entered too low, then balanced with an allowance
Yerel şebeke belgesi eksikti|The certificate for the local grid was missing
Ödemenin yarısı daire ile yapılacaktı|Half of the payment was to be made in flats
İdare ihaleyi iptal etti|The client cancelled the tender
İstenen satıcı kredisini bulamadık|We could not find the supplier credit that was asked for
Altyapı bağlantı bedelleri idareye aittir.|The client pays for the utility connections.
Depo zemini # mm / # m düzgünlükte teslim edilir.|The warehouse floor is delivered with a flatness of # mm / # m.
Dolgu malzemesi # km içindeki iki ocaktan alınır.|The fill comes from two quarries within # km.
Döküm yeri # km içinde bulunur.|A dump site is available within # km.
Elektrik hatlarının taşınması idareye aittir.|The client moves the power lines.
Elektrik saha sınırına kadar idarece getirilir.|The client brings the power to the edge of the site.
Gece #’den sonra gürültülü iş yapılmaz.|No noisy work at night after #.
Gümrük ve damga vergisi muafiyeti # gün içinde verilir.|Exemption from customs duty and stamp tax is given within # days.
Kamulaştırma işe başlamadan bitmiş olacak.|Expropriation will be finished before the work starts.
Kazının %#’i kaya olmayan zemindir.|#% of the excavation is not rock.
Kule vinç için kaldırım kapatma izni süresizdir.|The permit to close the pavement for the tower crane has no end date.
Köprülü vinçler ve atölye tezgâhları.|Overhead cranes and workshop benches.
Köy geçişleri çalışma boyunca açık tutulur.|Village crossings stay open during the work.
Kış fırtınalarında ayda # gün çalışılamaz.|In winter storms # days a month cannot be worked.
Laboratuvar tezgâhları dışındaki mobilya.|The furniture other than laboratory benches.
Mayın ve patlamamış mühimmat temizliği.|Clearing mines and unexploded ordnance.
Nehir geçişi için askerî izin en geç # günde çıkar.|The military permit for the river crossing takes # days at most.
Raf sistemleri ve şarj istasyonları.|Racking and charging stations.
Ray ve makas fiyatı euroya bağlı; teklif # gün geçerli.|The price of rails and turnouts follows the euro; the offer is valid for # days.
Tarama malzemesi # deniz mili açığa dökülebilir.|Dredged material can be dumped # nautical miles offshore.
Tünel kalıp ile haftada iki kat dökülür.|Two floors a week are cast with tunnel formwork.
Yaz aylarında su kesintisi olabilir; tanker payı fiyatta yok.|The water may be cut in summer; the price has no allowance for tankers.
Yol bağlantı izni işveren tarafından alınır.|The client gets the permit for the road connection.
Çamur kurutma ünitesi.|Sludge drying unit.
İlk # daire # ayda teslim edilir.|The first # flats are delivered in # months.
İlk fakülte binası # ayda teslim edilir.|The first faculty building is delivered in # months.
İşletme personeline altı ay eğitim.|Six months of training for the operating staff.
Altı ay.|Six months.
Evet, bu işin dışında.|Yes, it is outside this job.
Evet, gündüz # arasında.|Yes, by day between #.
Hayır. Döküm yeri ve harcı yüklenicinindir.|No. The dump site and its fee are the contractor's.
Sözleşmeden sonra # gün içinde.|Within # days after the contract.
Vinçler ayrı ihale edilecek; kren yolu kirişleri kapsamdadır.|The cranes will be tendered separately; the crane runway beams are included.
Yalnız laboratuvar tezgâhları.|Only the laboratory benches.
Alttemel tabakası|Sub-base course
Alçı sıva ve boya|Gypsum plaster and paint
Anroşman # ton|Rock armour # tonnes
Araç yıkama ünitesi|Vehicle wash unit
Asansör # kg|Lift # kg
Aydınlatma ve kablo işleri|Lighting and cable works
Ağır yük beton kaplama # cm|Heavy-duty concrete pavement # cm
Aşınma tabakası, SMA|Wearing course, SMA
# nervürlü donatı hazırlanması ve yerine konması|# ribbed reinforcement, cut, bent and fixed
Bakım atölyesi çelik konstrüksiyonu|Maintenance workshop steel structure
Balast temini ve serilmesi|Supply and placing of ballast
Balastlı hat serimi, # ray|Ballasted track laying, # rail
Batimetrik ölçüm ve dalgıç taraması|Bathymetric survey and diver inspection
Beton traversli makas takımı #|Turnout on concrete sleepers #
Bitkisel toprağın sıyrılması ve depolanması|Topsoil stripping and storage
Bitümlü temel|Bituminous base
# hazır beton dökülmesi|# ready-mixed concrete, placed
# deniz suyuna dayanıklı beton|# seawater-resistant concrete
# su geçirimsiz beton|# watertight concrete
Dairesel çamur sıyırıcı Ø# m|Circular sludge scraper Ø# m
Deniz dibi taraması, kum ve kil|Dredging, sand and clay
Doğal taş cephe kaplama|Natural stone facade cladding
Drenaj ve yağmur suyu hattı|Drainage and stormwater line
Düktil font boru #|Ductile iron pipe #
Düz yüzeyli betonarme kalıbı|Smooth-face concrete formwork
Filtre tabakası|Filter layer
Fore kazık Ø# cm|Bored pile Ø# cm
Giriş pompası # l/s|Inlet pump # l/s
Giydirme cephe, ısıcamlı|Curtain wall, double glazed
Havalandırma santrali # #|Air handling unit # #
Havuz içi epoksi kaplama|Epoxy lining inside tanks
Kaba ve ince ızgara|Coarse and fine screens
Kablo kanalı, prekast|Cable trench, precast
Kalıp iskelesi|Formwork scaffolding
Kazı fazlası malzemenin taşınması|Removal of surplus excavated material
Kazı, her cins zeminde|Excavation in all types of ground
Kumlama ve epoksi boya|Blasting and epoxy paint
Kuvvetli akım kablosu # #|Power cable # #
LED yüksek tavan armatürü|LED high-bay light
Laboratuvar tezgâhları|Laboratory benches
Orta gerilim hücresi # kV|Medium-voltage cubicle # kV
Perde ve dairesel havuz kalıbı|Wall and circular tank formwork
Prekast kiriş ve döşeme montajı|Installation of precast beams and slabs
Püskürtme beton kaplama # cm|Shotcrete lining # cm
SCADA ve saha ölçü aletleri|SCADA and field instruments
Sandviç panel cephe kaplaması # mm|Sandwich panel wall cladding # mm
Sandviç panel çatı kaplaması # mm|Sandwich panel roofing # mm
Santrifüj susuzlaştırma ünitesi|Centrifuge dewatering unit
Seçme malzeme ile dolgu ve sıkıştırma|Fill with selected material, compacted
Soğutma grubu # kW|Chiller # kW
Sprinkler hattı|Sprinkler line
Sıhhi tesisat ve vitrifiye|Plumbing and sanitary ware
Tarama malzemesinin açığa dökülmesi|Offshore disposal of dredged material
Topraklama ve yıldırımdan korunma|Earthing and lightning protection
UV dezenfeksiyon hattı|UV disinfection line
Usturmaça, koni tip|Fender, cone type
Vana ve özel parçalar|Valves and fittings
Vinç rayı ve bağlantıları|Crane rail and fixings
Yangın algılama ve ihbar sistemi|Fire detection and alarm system
Yangın kapısı # dk|Fire door # min
Yangın suyu pompa istasyonu|Fire water pump station
Yatay ve düşey işaretleme|Road marking and signs
Yol, saha betonu ve peyzaj|Roads, yard paving and landscaping
Yollar, meydan ve peyzaj|Roads, square and landscaping
Zayıf akım sistemleri|Low-current systems
Zemin iyileştirme, taş kolon|Ground improvement, stone columns
Çatı ısı ve su yalıtımı|Roof insulation and waterproofing
Çelik boru kazık Ø#, temini|Steel pipe pile Ø#, supply
Çelik boru kazık çakılması, denizden|Driving of steel pipe piles from the sea
Çelik otokorkuluk|Steel guardrail
Çelik çatı ve saçaklar|Steel roof and canopies
Çevre düzeni ve peyzaj|External works and landscaping
Öngermeli prekast kiriş, temin ve montaj|Prestressed precast beam, supply and erection
Öngermeli zemin ankrajı|Prestressed ground anchor
İdare ve laboratuvar binası, anahtar teslim|Administration and laboratory building, turnkey
İnce kabarcık difüzör|Fine-bubble diffuser
İç kapı, akustik|Interior door, acoustic
İşletme eğitimi ve deneme işletmesi, # ay|Operator training and trial operation, # months
Şantiye kurulumu ve kaldırılması|Site set-up and removal
Şantiye kurulumu, deniz ekipmanı seferberliği|Site set-up, mobilisation of marine equipment
# teklifin ortası, # km|Middle of # quotes, # km
Hastane ve konut işlerinin ortası|Average of the hospital and housing jobs
Yer görme notuna göre %# kaya|#% rock according to the site visit note
Üç teklifin ortası|Middle of three quotes
İki teklif alındı|Two quotes received
Atölye ve saha işi bize uygun; ray işi taşerona verilecek.|The workshop and yard work suit us; the track work goes to a subcontractor.
Benzer iki tesis yaptık, ekip nisanda boşalıyor.|We have built two similar plants, the team is free in April.
Büyük referans olur.|It would be a big reference.
Deniz altı ekibimiz yok|We have no underwater team
Deniz ekipmanı için ortak aranıyor; ortak bulunmazsa karar yeniden açılacak.|A partner for the marine equipment is being sought; if none is found the decision will be reopened.
Erbil ekibi hazır; ödeme akreditifle.|The Erbil team is ready; payment by letter of credit.
Frankfurt ekibinden destek alınacak.|The Frankfurt team will give support.
Kalıp ve ekip iki viyadük işinde dolu|Formwork and crews are tied up on two viaduct jobs
Kule ekibimiz Frankfurt işine ayrılmıştı|Our tower team was assigned to the Frankfurt job
Köprü ekibi İzmir işinden geçecek.|The bridge team will move over from the İzmir job.
Makine parkı uygun, ocaklar yakın.|Our fleet is suitable, the quarries are close.
Sabit fiyat isteniyor, fiyat artışı yok|Fixed price required, no price escalation
Santral tecrübemiz ve yerel ekibimiz var.|We have power plant experience and a local team.
Sağlık yapılarında referans için önemli.|Important as a reference in healthcare buildings.
Tünel açma makinemiz ve ekibimiz yok|We have no tunnel boring machine and no crew for it
Tünel kalıp ekibi boşta.|The tunnel formwork crew is free.
Çevre izni belirsiz, iş başlamadan durabilir|The environmental permit is uncertain, the job may stop before it starts
Ödeme ve güvenlik riski birlikte yüksek|Payment risk and security risk are both high
İstenen kalite belgesi bir yılda alınamaz|The required quality certificate cannot be obtained within a year
İşverenin kredisi onaylanmamıştı|The client's loan had not been approved
İşverenle önceki iş ilişkimiz iyi.|We have worked well with the client before.
Almanya enerji işlerinde ön yeterlik listesi teklif hazırlığından önce istenmeli.|For energy jobs in Germany, ask for the prequalification list before preparing the bid.
Büyük EPC işlerinde banka limiti karar toplantısında sorulmalı.|For large EPC jobs, ask about the bank limit at the decision meeting.
Cephe ve bagaj sistemi fiyatın yarısıydı; ikisinde de tek teklifle girdik.|The facade and the baggage system were half of the price; we had only one quote for each.
Deniz ekipmanı olmadan liman işinde %# geride başlıyoruz.|Without marine equipment we start #% behind on port jobs.
Gece çalışması payını iki kez koymuşuz.|We had put in the night work allowance twice.
Genel gideri %# aldık; hastane işiyle ortak merkez kullanılsa %# olurdu.|We took #% overhead; with an office shared with the hospital job it would have been #%.
Hazır kalıp takımı fiyatın %# düşmesini sağladı.|Having the formwork set ready brought the price down by #%.
Küçük okul işlerinde yerel firmalarla fiyatta yarışamıyoruz.|On small school jobs we cannot compete with local firms on price.
Ocak anlaşması tekliften önce yapıldığı için fiyatı düşürebildik.|We could lower the price because the quarry agreement was made before the bid.
Ocak yeri görülmeden dolgu fiyatı verilmemeli.|Do not price fill before the quarry has been seen.
Pompa grubunun son teklifi teklif gününden sonra geldi; %# daha ucuzdu.|The last quote for the pump set came after the bid day; it was #% cheaper.
Satıcı kredisi şartı ilk gün belliydi; karar toplantısında sorulmadı.|The supplier credit condition was known from day one; nobody asked about it at the decision meeting.
Son gün indirimi için yönetime ulaşamadık; teklif günü yetkili hazır olmalı.|We could not reach management for a last-day discount; on bid day someone with authority must be available.
Taşeron tekliflerinin üçte biri son hafta geldi, risk payı bu yüzden yüksek kaldı.|A third of the subcontractor quotes came in the last week, so the risk allowance stayed high.
Yerel ortak, yeterlik sorununu tek başına çözdü.|The local partner alone solved the qualification problem.
Çelik fiyatı üç ay önceki siparişten alınmış; güncel teklif %# ucuzdu.|The steel price came from an order three months old; a current quote was #% cheaper.
İksa için tek teklif almıştık. Büyük kalemlerde en az üç teklif istenmeli.|We had only one quote for the shoring. Ask for at least three on large items.
İlk işte yerel bir ortakla girmek daha doğru.|For a first job it is better to go in with a local partner.
İzmir viyadüğündeki kalıp takımını hesaba katmamışız.|We had not counted the formwork set at the İzmir viaduct.
# günden eski olamaz|Must not be older than # days
Zemin suyu yüksek, foto # dosyada|High groundwater, photos # on file
İki firma ile görüşülüyor|In talks with two firms
İki firma süre istedi|Two firms asked for more time
Benzer iş bitirme belgesi|Completion certificate for similar work
Cephe ve asansör teklifleri|Facade and lift quotes
Deniz işleri ortağı ile ön protokol|Preliminary agreement with the marine works partner
Dosyanın ikinci kişi tarafından kontrolü|Check of the file by a second person
Fiyatın yönetimce gözden geçirilmesi|Price review by management
Geçici teminat mektubu # milyon TRY|Bid bond # million TRY
Geçici teminat mektubu # milyon USD|Bid bond # million USD
Kalite ve çevre belgeleri|Quality and environment certificates
Kazık çakma yöntem bildirimi|Method statement for pile driving
Pompa ve blower teklifleri|Pump and blower quotes
Ray ve makas teklifleri (# firma)|Rail and turnout quotes (# firms)
Teklif iş programı|Bid programme
Vergi borcu yoktur yazısı|Tax clearance letter
Yer görme|Site visit
Yer görme ve fotoğraflar|Site visit and photos
Yer görme ve zemin etüdü|Site visit and ground investigation
Yer görme, dalgıçla dip taraması|Site visit, seabed check by diver
Yetkili kişinin genel vekâletnamesi|General power of attorney of the authorised person
Yöntem bildirimi|Method statement
Çelik konstrüksiyon teklifleri (# firma)|Structural steel quotes (# firms)
Şirket tanıtımı ve liman referansları|Company profile and port references
#. Genel|#. General
#. Hazırlık|#. Preparation
#. Deniz işleri|#. Marine works
#. Kaba yapı|#. Structural works
#. Toprak işleri|#. Earthworks
#. Cephe ve çatı|#. Facade and roof
#. Rıhtım betonarmesi|#. Quay concrete works
#. Üstyapı|#. Pavement
#. Donanım|#. Fittings
#. Sanat yapıları|#. Structures
#. İnce işler|#. Finishes
#. Drenaj|#. Drainage
#. Mekanik|#. Mechanical
#. Saha|#. Yard
#. Elektrik|#. Electrical
#. Elektrik ve mekanik|#. Electrical and mechanical
#. Trafik ve elektrik|#. Traffic and electrical
#. Çevre|#. External works
A. Genel|A. General
A. Hazırlık ve toprak işleri|A. Preparation and earthworks
B. Derin temel ve iksa|B. Deep foundations and shoring
B. Toprak işleri|B. Earthworks
C. Betonarme|C. Reinforced concrete
D. Proses donanımı|D. Process equipment
D. Çelik yapı ve kaplama|D. Steel structure and cladding
E. Borular|E. Pipes
E. Hat işleri|E. Track works
F. Elektrik ve otomasyon|F. Electrical and automation
F. Mekanik ve elektrik|F. Mechanical and electrical
G. Binalar ve çevre|G. Buildings and surroundings
G. İnce işler ve çevre|G. Finishes and external works
Bakım atölyesindeki köprülü vinçler kapsamda mı?|Are the overhead cranes in the maintenance workshop included?
Fiyat farkı hangi endekse göre hesaplanacak?|Which index is used for the price adjustment?
Geçici elektrik bağlantı gücü ne kadar?|What is the capacity of the temporary power connection?
Kazı fazlası malzemenin döküm yeri idare tarafından gösterilecek mi?|Will the authority provide a dump site for surplus excavated material?
Mevcut rıhtım çalışma sırasında kullanılacak mı?|Will the existing quay stay in use during the works?
Mobilya kapsamda mı?|Is the furniture included?
Tarama malzemesinin denize dökülmesine izin var mı?|May dredged material be dumped at sea?
Vergi muafiyeti yazısı verilecek mi?|Will a tax exemption letter be given?
Çamur kurutma ünitesi ikinci kademede mi?|Is the sludge drying unit part of the second stage?
Çelik için # sınıfı belge isteniyor mu?|Is a class # certificate required for the steel?
İşletme dönemi eğitim süresi kaç ay?|How many months of operator training are required?
Altın Madeni Altyapısı, Erzincan|Gold Mine Infrastructure, Erzincan
Alışveriş Merkezi Yenileme, Ufa|Shopping Mall Renovation, Ufa
Atık Yakma Tesisi, Köln|Waste Incineration Plant, Cologne
Baraj Gövde Dolgusu, Duhok|Dam Embankment, Duhok
Demiryolu Altyapısı # km, Sivas|Railway Infrastructure # km, Sivas
Deniz Deşarj Hattı, İskenderun|Sea Outfall, İskenderun
Depo ve Antrepo, Samara|Warehouse and Bonded Store, Samara
Gübre Fabrikası, Basra|Fertiliser Plant, Basra
Güneş Santrali # MW, Necef|Solar Power Plant # MW, Najaf
Hastane Ek Binası, Samsun|Hospital Extension, Samsun
Hızlı Tren Viyadükleri, Eskişehir|High-Speed Rail Viaducts, Eskişehir
Kongre Merkezi, Bağdat|Congress Centre, Baghdad
Konut Projesi # Daire, Erbil|Housing Project # Flats, Erbil
Kule # Kat, Moskova|Tower # Floors, Moscow
Köprülü Kavşak, Bursa|Grade-Separated Interchange, Bursa
Lise Yerleşkesi, Kayseri|High School Campus, Kayseri
Lojistik Üssü, Gebze|Logistics Base, Gebze
Metro İstasyonu, Ankara|Metro Station, Ankara
Ofis Binası, Frankfurt|Office Building, Frankfurt
Okul Paketi # Okul, Hatay|School Package # Schools, Hatay
Organize Sanayi Altyapısı, Konya|Industrial Zone Infrastructure, Konya
Otel ve Marina, Muğla|Hotel and Marina, Muğla
Petrol Depolama Tankları, Kerkük|Oil Storage Tanks, Kirkuk
Rafineri Bakım Duruşu, Samara|Refinery Turnaround, Samara
Rüzgâr Santrali Altyapısı, Çanakkale|Wind Farm Infrastructure, Çanakkale
Rıhtım Onarımı, Mersin|Quay Repair, Mersin
Santral Yardımcı Yapıları, Mersin|Power Plant Auxiliary Buildings, Mersin
Soğuk Hava Deposu, Duisburg|Cold Store, Duisburg
Trafo Merkezi, Leipzig|Substation, Leipzig
Tünel Makineli Metro Hattı, Bursa|Bored Metro Line, Bursa
Veri Merkezi Kabuk İşleri, Hamburg|Data Centre Shell Works, Hamburg
Çevre Yolu #. Kesim, Adana|Ring Road Section #, Adana
Çimento Fabrikası Büyütme, Elazığ|Cement Plant Expansion, Elazığ
Üniversite Hastanesi, Bağdat|University Hospital, Baghdad
İçme Suyu Arıtma, Diyarbakır|Drinking Water Treatment, Diyarbakır
Şehir Parkı ve Yeraltı Otoparkı, Eskişehir|City Park and Underground Car Park, Eskişehir
Şehir Stadyumu, Kazan|City Stadium, Kazan
# Design: questions, interfaces, planned drawings
#. kat klima santrali yükleri ve temel delikleri|#th floor air handling unit loads and base openings
#. kat üstü kolon ölçüleri|Column sizes above the #th floor
Asma tavan aydınlatma yerleri|Positions of the lights in the suspended ceiling
Blok aks ölçüleri|Axis dimensions of the block
Boru köprüsü kolon aksları|Column axes of the pipe rack
Cephe paneli ankraj noktaları|Anchor points of the facade panels
Düşey şaft ölçüleri|Dimensions of the vertical shafts
Enstrüman besleme listesi|Power supply list of the instruments
Islak hacim armatür yerleri|Positions of the fittings in wet areas
Kat döşemesi boru geçiş delikleri|Pipe openings in the floor slab
Kazan binası boru askı yükleri|Pipe hanger loads of the boiler building
Kesintisiz güç kaynağı odası döşeme yükü|Floor load of the UPS room
Kiracı alanı su noktaları|Water points of the tenant areas
Kontrol binası kablo kanalı ölçüleri|Cable trench dimensions of the control building
Köprü # nihai zemin kotları|Final ground levels of bridge #
Köprü yaklaşım dolgusu yük sınırı|Load limit of the bridge approach fill
Mesnet yerleri ve drenaj boruları|Bearing positions and drain pipes
Pano odası kapı ölçüsü ve kablo geçiş delikleri|Door size and cable openings of the switchboard room
Pompa titreşim ölçüm noktaları|Vibration measuring points of the pumps
Sprinkler akış anahtarı kabloları|Cables of the sprinkler flow switches
Temel topraklama bağlantı yerleri|Connection points of the foundation earthing
Temiz oda bölme duvar düzeni|Partition wall layout of the clean room
Türbin temel yükleri ve ankraj yerleri|Turbine foundation loads and anchor positions
Tıbbi gaz alarm panosu besleme gücü|Supply power of the medical gas alarm panel
Yükleme rampası yükseklikleri|Heights of the loading docks
A ve B blok aynı.|Blocks A and B are the same.
Aks planı kayıtta.|The grid plan is on record.
Batarya dolapları # ton, yerleşim ekte.|Battery cabinets # tonnes, layout attached.
Her köşe kolonda bir bağlantı.|One connection at every corner column.
Kat planı kayıtta.|The floor plan is on record.
Kot tablosu gönderildi.|Level table sent.
Kuzey ayağın kotu tabloda yok.|The level of the north pier is missing from the table.
Liste gönderildi, # cihaz.|List sent, # devices.
Son düzen eklendi.|Latest layout added.
Tabliye planında gösterildi.|Shown on the deck plan.
Ölçüm ekibi nehir yükselince çalışamadı.|The survey team could not work when the river rose.
Üretici çizimi gönderildi.|Manufacturer's drawing sent.
Şaft # cm genişledi.|The shaft became # cm wider.
Ankraj yerleri belli olmadan cephe karkası sipariş edilemiyor.|The facade frame cannot be ordered until the anchor positions are known.
Beton sınıfı yükselirse birim fiyat değişir.|If the concrete class goes up, the unit price changes.
Boru güzergâhı uzuyor.|The pipe route gets longer.
Cephe iskelesi boşta bekliyor.|The facade scaffold stands idle.
Donatı farkı hesaplanıyor.|The difference in reinforcement is being calculated.
Donatı farkı yaklaşık # ton. Cevap gelmeden kalıp kapatılmıyor.|The reinforcement difference is about # tonnes. The formwork stays open until the answer comes.
Kış betonu katkısı için onay gerekiyor.|Approval is needed for the winter concrete admixture.
Numune onayı gelmeden malzeme sevk edilmiyor.|The material is not shipped before the sample is approved.
Temel # ve # bekliyor.|Foundations # and # are waiting.
Yedek malzeme var, on gün daha beklenebilir.|There is spare material, ten more days are possible.
Yeni yol için dolgu malzemesi gerekiyor.|Fill material is needed for the new road.
Yol kapalı olduğu için vinç B blok tarafına geçemiyor.|The crane cannot get to the block B side because the road is closed.
İlave şaft için bedel ve # gün süre istenecek.|Cost and # days will be claimed for the extra shaft.
Şaft genişlerse kat planları da değişir.|If the shaft gets wider, the floor plans change too.
Kazan binası|Boiler house
Kiracı alanları|Tenant areas
Kontrol binası|Control building
Köprü #|Bridge #
Soğutma|Cooling
Şalt|Switchyard
#. depo aydınlatma ve kuvvet planı|Warehouse # lighting and power plan
#. depo sprinkler ana hat planı|Warehouse # sprinkler main line plan
#. depo taşıyıcı sistem hesap raporu|Warehouse # structural calculation report
#. depo temel planı|Warehouse # foundation plan
#. depo yükleme kapıları ve rampa detayı|Warehouse # loading doors and ramp detail
#. depo zemin betonu ve derz planı|Warehouse # floor slab and joint plan
#. depo çatı ve cephe kaplama detayı|Warehouse # roof and wall cladding detail
#. depo çelik taşıyıcı sistem planı|Warehouse # steel structure plan
# kV şalt sahası topraklama planı|# kV switchyard earthing plan
#. ile #. kat arası döşeme donatı planı|Slab rebar plan, floors # to #
#. açıklık ön germe kablo planı|Span # prestressing tendon plan
# kV pano odası yerleşimi|# kV switchgear room layout
Ameliyathane temiz oda hava akış planı|Operating theatre clean room airflow plan
Ana buhar hattı askı ve destek planı|Main steam line hanger and support plan
Asansör makine dairesi kuvvet planı|Lift machine room power plan
Atrium çatı çeliği birleşim detayları|Atrium roof steel connection details
Kazan binası havalandırma planı|Boiler house ventilation plan
Kazan temeli ankraj planı|Boiler foundation anchor plan
Kazan çelik platform planı|Boiler steel platform plan
Kesintisiz güç kaynağı dağıtım planı|UPS distribution plan
Kiracı alanı su ve gider bağlantıları|Tenant area water and drain connections
Km # ile # arası drenaj planı|Drainage plan, km # to #
Km # ile # arası üstyapı kesitleri|Pavement sections, km # to #
Kontrol binası yükseltilmiş döşeme planı|Control building raised floor plan
Kontrol odası pano yerleşimi|Control room panel layout
Kule cephe paneli bağlantı detayı, #. ve #. kat|Tower facade panel connection detail, floors # and #
Köprü # kenar ayak donatı planı|Bridge # abutment rebar plan
Köprü # tabliye ön germe planı|Bridge # deck prestressing plan
Mekanik kat (#. kat) boru yerleşimi|Plant floor (floor #) pipe layout
Mekanik kat (#. kat) klima santrali yerleşimi|Plant floor (floor #) air handling unit layout
Podyum giriş holü tavan planı|Podium entrance hall ceiling plan
Podyum sprinkler branşman planı|Podium sprinkler branch plan
Podyum trafo merkezi yerleşimi|Podium substation layout
Poliklinik kapı ve yönlendirme listesi|Outpatient clinic door and signage list
Saha enstrümanları kablo tavası planı|Field instrument cable tray plan
Sosyal tesis kalıp ve donatı planı|Community building formwork and rebar plan
Sosyal tesis çatı detayı|Community building roof detail
Soğutma suyu hattı güzergâhı, # ile #|Cooling water line route, # to #
Soğutma suyu pompa istasyonu boru planı|Cooling water pump station piping plan
Türbin yağlama hattı izometrisi|Turbine lube oil line isometric
Tıbbi gaz hatları planı|Medical gas lines plan
Elektrik taşeronu (demo)|Electrical subcontractor (demo)
Kalıp ve demir ekibi, Hasan Usta (demo)|Formwork and rebar crew, Hasan Usta (demo)
Mekanik taşeronu (demo)|Mechanical subcontractor (demo)
Zayıf akım ekibi (demo)|Low-current crew (demo)
İnce işler ekibi, Yusuf Usta (demo)|Finishing crew, Yusuf Usta (demo)
#. kattan başlayarak.|Starting from floor #.
Asma tavan planı bunsuz çizilemiyor.|The suspended ceiling plan cannot be drawn without this.
Her cihaz için gerilim ve güç.|Voltage and power for each device.
Kenar ayak temeli için.|For the abutment foundation.
Müşterinin araç filosuna göre.|According to the client's vehicle fleet.
Statik hesap bu yükleri bekliyor.|The structural calculation is waiting for these loads.
İdarenin yeni ölçümü bekleniyor.|Waiting for the authority's new survey.
# Handover: tests, papers, defects of the warranty period
Yanma oluğu görüldü.|An undercut was seen.
Ana buhar ve besi suyu hatları|Main steam and feed water lines
Ana kiriş alın kaynakları|Butt welds of main girders
Berkitme köşe kaynakları|Fillet welds of stiffeners
Soğutma suyu hatları|Cooling water lines
Yakıt gazı hatları|Fuel gas lines
Yağlama hatları|Lubrication lines
Buhar üfleme bitmeden türbine bağlanmaz.|Not connected to the turbine before the steam blow is finished.
Garanti süresi #'da doldu; kalan kusurlar kapanınca işverenle gezilecek.|The warranty period ended on #; a walk with the client follows once the remaining defects are closed.
Gaz ancak dağıtım şirketinin gözetiminde verilir.|Gas is let in only under the supervision of the distribution company.
İtfaiye bu testte hazır bulunacak.|The fire brigade will attend this test.
#: Yağ numunesinde parçacık sayısı sınırın üstünde; filtre değişti, dolaşım sürüyor.|#: Particle count in the oil sample above the limit; filter changed, flushing continues.
#: B aksında iki bağlantı sızdırdı; bağlantılar yenilenip yeniden denenecek.|#: Two joints on grid line B leaked; they will be renewed and tested again.
# saat, # bar, düşüş yok.|# hours, # bar, no drop.
Kapanma süresi # saniye.|Closing time # seconds.
Asansör testi ve tescili|Lift test and registration
Azot ile havanın boşaltılması|Air purged with nitrogen
Basınç düşürme istasyonu ayarı|Setting of the pressure reducing station
Basınç testi|Pressure test
Basınç testi, #. kısım|Pressure test, section #
Basınç testi, A blok|Pressure test, block A
Basınç testi, B blok|Pressure test, block B
Basınç testi, pis su|Pressure test, waste water
Basınç testi, temiz su|Pressure test, clean water
Boru içi temizlik|Internal pipe cleaning
Boru içi temizlik ve kurutma|Internal pipe cleaning and drying
Buhar üfleme|Steam blow
Bütün odaların gezilmesi|Walk through all rooms
Bütün sistemlerle yangın senaryosu testi|Fire scenario test with all systems
Emniyet kapama vanası testi|Safety shut-off valve test
Kabloların izolasyon testi|Cable insulation test
Kabloların izolasyon testi, #. ve #. kat|Cable insulation test, floors # and #
Kabloların izolasyon testi, A blok|Cable insulation test, block A
Kabloların izolasyon testi, zemin kat|Cable insulation test, ground floor
Koruma rölesi testleri|Protection relay tests
Pompa ayarı ve dönüş yönü kontrolü|Pump alignment and rotation check
Sinyallerin nokta nokta kontrolü|Point-to-point check of signals
Sprinkler hatlarının basınç testi|Pressure test of the sprinkler lines
Topraklama direnci ölçümü|Earthing resistance measurement
Tıbbi gaz hatlarının basınç testi|Pressure test of the medical gas lines
Yangın pompası testi|Fire pump test
Yağ dolaşımı ve filtre değişimi|Oil flushing and filter change
Yağ pompalarının # saat çalıştırılması|Oil pumps run for # hours
Yük altında jeneratör ve transfer testi|Generator and transfer test under load
Yıkama ve temizlik|Flushing and cleaning
Çevrim kontrolü (loop check)|Loop check
Kurumdan istendi, yazı bekleniyor.|Requested from the authority, waiting for the letter.
İşverenin incelemesinde.|Under review by the client.
As-built çizimler|As-built drawings
Asansör tescil belgeleri|Lift registration certificates
Cihazların garanti belgeleri|Warranty certificates of the equipment
Emisyon ölçüm raporu|Emission test report
Geçici kabul başvuru dosyası|Application file for provisional acceptance
Köprü yükleme deneyi raporu|Bridge load test report
SGK borcu yoktur yazısı|Social security clearance letter
Test ve devreye alma raporları|Test and commissioning reports
Yapı kullanma izin belgesi|Occupancy permit
Yedek parça listesi ve anahtar teslimi|Spare parts list and handover of keys
İtfaiye raporu|Fire brigade report
İşletme personelinin eğitimi|Training of the operating staff
İşletme ve bakım kılavuzu|Operation and maintenance manual
# m korkuluk zımparalanıp boyandı.|# m of railing sanded and painted.
# m² yeniden boyandı.|# m² repainted.
Conta değişti.|Gasket replaced.
Darbe izi var; kullanım hatası, işverene yazıldı.|There is an impact mark; misuse, reported to the client in writing.
Dolgu yenilendi, taş kaplama yeniden döşendi.|Fill renewed, stone paving relaid.
Eğim düzeltildi, temizleme kapağı eklendi.|Slope corrected, cleaning cover added.
Fan kayışı ve ayakları değişti.|Fan belt and mounts replaced.
Kapı kolu ve menteşe ayarlandı.|Door handle and hinge adjusted.
Lastik yeniden oturtuldu, cıvatalar tork ile sıkıldı.|Rubber seal refitted, bolts tightened to torque.
Nem alan buat değişti.|Damp junction box replaced.
Silikon derzler söküldü ve yenilendi.|Silicone joints removed and renewed.
Çizgi ömrü sözleşmede bir yıl; süresi doldu.|The contract gives the markings one year; that has passed.
#. kat, kaçış merdiveni|Floor #, escape stairs
#. kat, yemek katı|Floor #, food court
Alt geçit #|Underpass #
Ana giriş|Main entrance
Atrium, kuzey köşe|Atrium, north corner
Batı cephesi, #. kat|West facade, floor #
Kavşak #|Interchange #
Km # ile #|Km # to #
Km # sağ|Km # right
Viyadük #, #. açıklık|Viaduct #, span #
Viyadük #|Viaduct #
Yükleme rampası|Loading ramp
#. kattaki yangın kapısı tam kapanmıyor|The fire door on floor # does not close fully
Alt geçitte iki armatür yanıp sönüyor|Two lights in the underpass are flickering
Atrium çatı ışıklığında yeniden sızıntı|The atrium skylight is leaking again
Atrium çatı ışıklığından yağmurda su giriyor|Water comes in through the atrium skylight when it rains
Bodrumdaki iki sprinkler başlığı damlatıyor|Two sprinkler heads in the basement are dripping
Cephe kaplamasında iki panel ses yapıyor|Two facade panels rattle
Drenaj ızgarası kırıldı|Drainage grating broken
Döner kapı sensörü çalışmıyor|The revolving door sensor does not work
Genleşme derzinin lastiği yerinden çıktı|The rubber of the expansion joint came out
Kavşakta altı direğin lambası yanmıyor|Six lamp posts at the interchange are out
Klima santrali # titreşim yapıyor|Air handling unit # vibrates
Korkuluk boyası kabarıyor|The railing paint is blistering
Mağaza # vitrin camı çatladı|The shop window of unit # cracked
Otopark aydınlatması sigorta attırıyor|The car park lighting trips the breaker
Otopark zemin boyası kalkıyor|The car park floor paint is peeling
Personel duşunda sıcak su gelmiyor|No hot water in the staff showers
Pompa odasında su birikiyor|Water collects in the pump room
Trafik sayım cihazı veri göndermiyor|The traffic counter sends no data
Yemek katı gideri tıkanıyor ve taşıyor|The food court drain blocks and overflows
Zemin kat tuvaletinde lavabo altı su kaçırıyor|A washbasin leaks underneath in the ground floor toilets
Üç kamera gece görüntü vermiyor|Three cameras give no picture at night
İstinat duvarında yatay çatlak|Horizontal crack in the retaining wall
Şerit çizgileri soldu|The lane markings have faded
Şev kaplamasında oturma var|Settlement in the slope paving
Düzeltme bitti, yeniden muayene istendi.|Correction finished, re-inspection requested.
Düzeltme yerinde görüldü, uygun.|Correction seen on site, acceptable.
AVM işletme müdürü|Shopping mall operations manager
AVM teknik ekibi|Shopping mall technical team
Güvenlik amiri|Head of security
Karayolu bakım ekibi|Road maintenance team
Kiracı|Tenant
Müşavir|Consultant
Cüruf kalıntısı|Slag inclusion
Gözenek|Porosity
Kökte nüfuziyet eksikliği|Incomplete root penetration
# Site: extra work tickets, talks before work, jobs, daily report
Acil durumda ne yapılır|What to do in an emergency
Aramıza yeni katılanlar|New people among us
Baret, ayakkabı, gözlük, eldiven|Helmet, shoes, glasses, gloves
Demir uçları ve demir bağlama|Rebar ends and tying rebar
Düzen, takılma ve kayma|Tidiness, trips and slips
El aletleri ve taşlama|Hand tools and grinding
Elle taşıma|Lifting by hand
Kalıp ve beton dökümü|Formwork and pouring concrete
Kazı ve şev|Excavations and slopes
Kimyasal, boya ve çözücü|Chemicals, paint and solvents
Makine ve insan aynı yerde|Machines and people in the same place
Merdiven ve seyyar platform|Ladders and mobile platforms
Ramak kalanı bildir|Report near misses
Rüzgârlı havada çalışma|Working in wind
Soğuk, kar ve buz|Cold, snow and ice
Sıcak iş ve yangın|Hot work and fire
Sıcakta çalışma|Working in the heat
Vinçle kaldırma|Lifting with a crane
Yukarıdan düşen malzeme|Falling objects
İskele|Scaffolding
Şantiye içi yol ve araç|Roads and vehicles on site
Beton ekibi|Concrete crew
# blok, kazı|Block #, excavation
Ambar önü|In front of the warehouse
Soğutma kulesi|Cooling tower
Çatı, batı|Roof, west
Şalt sahası|Switchyard
Bunun sözleşmede olduğunu söylüyorlar.|They say this is in the contract.
Hatanın firmanın kendisinde olduğu anlaşıldı.|It turned out that the mistake was the firm's own.
İşverenle iyi niyet olarak anlaşıldı.|Agreed with the client as a gesture of goodwill.
Armatür ve priz|Lights and sockets
Aydınlatma kablosu|Lighting cable
Beton dökümü|Concrete pour
Bordür ve kanal|Kerbs and channels
Boru montajı, plastik|Pipe installation, plastic
Boru montajı, çelik|Pipe installation, steel
Boru yalıtımı|Pipe insulation
Demir, döşeme|Rebar, slab
Demir, kazık ve başlık|Rebar, piles and pile caps
Demir, perde ve kolon|Rebar, walls and columns
Duvar örme|Wall masonry
Havalandırma kanalı|Ventilation duct
Kablo kanalı|Cable trunking
Kablo tavası|Cable tray
Kablo çekimi|Cable pulling
Kalıp, başlık ve kiriş|Formwork, pile caps and beams
Kalıp, döşeme|Formwork, slab
Kalıp, menfez|Formwork, culvert
Kalıp, merdiven ve parapet|Formwork, stairs and parapets
Kalıp, perde ve kolon|Formwork, walls and columns
Kaynak, çelik|Welding, steel
Korkuluk montajı|Railing installation
Eksik eldivenler aynı gün tamamlandı.|The missing gloves were handed out the same day.
Merdiven boşluğundaki aydınlatma soruldu, elektrik ekibine iletildi.|Lighting in the stairwell was asked about; passed on to the electrical crew.
Beton ekibi #|Concrete crew #
Güncel çizim beklendi|Waited for the current drawing
Malzeme öğleden sonra geldi|The material came in the afternoon
Vinç başka yerdeydi|The crane was elsewhere
Yağmur nedeniyle ara verildi|Stopped because of rain
Çalışma izni geç açıldı|The work permit was opened late
Önceki ekibin işi bitmedi|The previous crew's work was not finished
Araç yolu ile yaya yolu ayrıdır, kestirme yapılmaz.|Vehicle and pedestrian routes are separate, no short cuts.
Şantiyede hız en çok yirmi kilometredir.|The speed limit on site is twenty kilometres an hour.
Kamyon kasasında insan taşınmaz.|Nobody rides in the back of a truck.
Park eden araç takoz ve el freniyle bırakılır.|Parked vehicles are left with wheel chocks and the handbrake on.
Açıkta kalan demir uçlarına mantar takılır.|Exposed rebar ends get caps.
Demir üstünde tahta yoldan yürünür.|Walk on the boards when you cross rebar.
Demet askıdayken elle yön verilmez, ip kullanılır.|A hanging bundle is guided with a rope, never by hand.
Tel kırpıntıları toplanır.|Wire offcuts are picked up.
Ağır yükü iki kişi kaldırın ya da makine isteyin.|Lift heavy loads with two people or ask for a machine.
Dizden kalkın, belden değil.|Lift with your knees, not with your back.
Yükle birlikte dönmeyin, ayağınızı çevirin.|Do not twist with the load, turn your feet.
Taşıyacağınız yolu önce boşaltın.|Clear the way before you carry.
Baret ve çelik burunlu ayakkabı kapıdan girerken takılır.|Helmet and safety shoes go on at the gate.
İşe uygun eldiven seçilir, dönen makinede eldiven takılmaz.|Choose gloves that fit the job; no gloves at rotating machines.
Kırık baret ve çizik gözlük aynı gün değiştirilir.|Cracked helmets and scratched goggles are replaced the same day.
Yelek üstte görünür durur.|The vest stays visible on top.
Etiketsiz kap kullanılmaz.|No container is used without a label.
Boya ve çözücü ile kapalı yerde havalandırma açılır.|Ventilate when you use paint or solvent in a closed space.
Göze kaçarsa on beş dakika suyla yıkanır.|If it gets into the eyes, rinse with water for fifteen minutes.
Dökülen malzeme kanala verilmez, kumla toplanır.|Spills do not go down the drain, they are taken up with sand.
Kalıp, sorumlusu görmeden yüklenmez.|Formwork is not loaded before the person in charge has seen it.
Döküm sırasında kalıbın altında kimse durmaz.|Nobody stands under the formwork during a pour.
Pompa hortumunun ucunu iki kişi tutar.|Two people hold the end of the pump hose.
Beton deriye değerse hemen yıkanır.|Concrete on the skin is washed off at once.
Kaynak ve taşlamadan önce çevredeki yanıcılar kaldırılır.|Before welding or grinding, anything that can burn is moved away.
Yangın söndürücü elinizin altında durur.|Keep the fire extinguisher within reach.
İş bittikten sonra en az yarım saat bekleyip bakılır.|Stay and watch for at least half an hour after the work.
Oksijen ve gaz tüpleri dik ve bağlı durur.|Oxygen and gas cylinders stand upright and tied.
Kazıya girmeden önce şev ya da iksa kontrol edilir.|Check the slope or the shoring before you enter an excavation.
Kazı kenarına bir metreden yakın malzeme ve araç konmaz.|No material or vehicle within one metre of the edge.
Yerde kablo ya da boru olabilir, önce plan ve el kazısı.|There may be cables or pipes in the ground: first the plan, then dig by hand.
Yağmurdan sonra kazıya kontrol edilmeden inilmez.|After rain nobody goes down before the excavation is checked.
Kemer takılı değilse kenara yaklaşılmaz.|Stay away from the edge without a harness.
Kemeri nereye bağlayacağınızı çıkmadan önce gösterin.|Show where you will hook on before you go up.
Döşeme boşluklarının kapağı kaldırıldıysa iş bitince yerine konur.|If the cover of a floor opening was lifted, it goes back when the work is done.
Korkuluk söküldüyse o kata kimse çıkmaz.|If a guardrail was removed, nobody goes onto that floor.
Kenarda ve iskelede gevşek malzeme bırakılmaz.|No loose material is left at edges or on scaffolds.
Aşağıya malzeme atılmaz, indirilir.|Material is lowered, never thrown down.
El aletleri yüksekte iple bağlanır.|Hand tools are tied on when working at height.
Alt kattaki alan şeritle kapatılır.|The area below is closed off with tape.
Kimse yaralanmadıysa da anlatın, bir dahakine yaralanır.|Tell us even if nobody was hurt; next time somebody will be.
Bildiren kişi suçlanmaz.|Nobody is blamed for reporting.
Telefonla fotoğraf çekmek yeter.|A photo with the phone is enough.
Bildirilen her şeyin sonucu ertesi konuşmada anlatılır.|The outcome of every report is told at the next talk.
Merdiven yalnız çıkmak içindir, üstünde uzun iş yapılmaz.|A ladder is for climbing only, no long work on it.
Merdivenin ayağını biri tutar ya da bağlanır.|Someone holds the foot of the ladder or it is tied.
Platform üstünde adam varken itilmez.|A platform is not pushed while someone is on it.
Kırık basamaklı merdiven hemen sahadan çıkarılır.|A ladder with a broken rung leaves the site at once.
Pano, levha ve brandalar bağlanmadan bırakılmaz.|Boards, sheets and tarpaulins are never left untied.
Kule vinç rüzgâr sınırında durdurulur ve serbest bırakılır.|The tower crane is stopped at the wind limit and left free to turn.
Yüksekte levha taşınmaz.|No sheets are carried at height.
Uçabilecek her şey akşam çıkmadan toplanır.|Anything that can blow away is collected before leaving in the evening.
Panoyu yalnız elektrikçi açar.|Only an electrician opens the panel.
Çalışmadan önce enerji kesilir, kilit ve etiket takılır.|Before work the power is cut, locked and tagged.
Soyulmuş kablo bantlanmaz, değiştirilir.|Damaged cable is replaced, not taped.
Islak zeminde uzatma kablosu yerden kaldırılır.|On wet ground extension cables are lifted off the floor.
Susamadan su içilir, saatte en az iki bardak.|Drink before you are thirsty, at least two glasses an hour.
En ağır iş sabah saatlerine alınır.|The heaviest work is moved to the morning.
Baş dönmesi ya da mide bulantısında iş bırakılır, gölgeye geçilir.|If you feel dizzy or sick, stop and move into the shade.
Birbirinize bakın, önce arkadaşınız fark eder.|Watch each other, your colleague notices first.
Tank, rögar ve kuyuya ölçüm yapılmadan girilmez.|Nobody enters a tank, manhole or pit before the air is tested.
Dışarıda bir gözcü durur ve yerinden ayrılmaz.|A watchman stays outside and does not leave the spot.
İçeride biri bayılırsa arkasından girilmez, yardım çağrılır.|If someone faints inside, do not go in after them, call for help.
Hava, iş sürdükçe verilir.|Air is supplied as long as the work goes on.
Taşlama makinesinin siperi sökülmez.|The guard of the grinder is never removed.
Disk değiştirirken fiş çekilir.|Unplug before changing the disc.
Gözlük ve yüz siperi takmadan taşlama yapılmaz.|No grinding without goggles and a face shield.
Arızalı alet depoya geri verilir, başkasına bırakılmaz.|A faulty tool goes back to the store, not to the next person.
Toplanma yeri neresi, herkes göstersin.|Where is the assembly point? Let everyone point to it.
Kaza olursa önce alan güvene alınır, sonra yardım çağrılır.|After an accident first make the area safe, then call for help.
İlk yardımcıların adı ve telefonu panoda yazılıdır.|The names and numbers of the first-aiders are on the board.
Yaralı, tehlike yoksa yerinden oynatılmaz.|An injured person is not moved unless there is danger.
Yükün altından kimse geçmez.|Nobody walks under the load.
İşaretçi bir kişidir, operatör yalnız onu izler.|There is one signaller, and the operator follows only that person.
Sapan ve kanca her kaldırmadan önce gözle kontrol edilir.|Slings and hooks are checked by eye before every lift.
Rüzgâr sınırı geçilince kaldırma durur.|Lifting stops when the wind limit is passed.
Yürüme yolu gün boyu boş kalır.|Walkways stay clear all day.
Çivili tahta hemen toplanır ya da çivisi bükülür.|Boards with nails are picked up at once or the nails are bent over.
Kablo ve hortum yolun üstünden geçirilmez.|No cables or hoses across the walkway.
Herkes işini bitirince kendi yerini temizler.|Everyone cleans up their own place when the work is done.
Çalışan makinenin dönüş alanına girilmez.|Nobody enters the swing area of a working machine.
Operatörle göz göze gelmeden arkadan geçilmez.|Never pass behind before you have eye contact with the operator.
Geri manevrada mutlaka bir işaretçi olur.|There is always a signaller when a machine reverses.
Makineyi yalnız belgesi olan kullanır.|Only people with a certificate operate the machine.
İlk hafta yalnız çalışılmaz, yanında tecrübeli biri olur.|Nobody works alone in the first week, an experienced colleague is with them.
Bilmediğini sormak ayıp değildir.|Asking is nothing to be ashamed of.
Eğitimi ve sağlık raporu olmayan işe başlamaz.|Nobody starts without training and a health report.
Ustalar bugün yeni gelenleri tanıtsın.|Foremen, introduce the new people today.
İskeleye yalnız yeşil etiketi varsa çıkılır.|Go onto a scaffold only if it has a green tag.
Kalas, çapraz ya da korkuluk kendi başınıza sökülmez.|Never remove a plank, brace or guardrail on your own.
İskeleye izin verilen yükten fazlası konmaz.|Never load a scaffold above the permitted weight.
Fırtınadan sonra iskele yeniden kontrol edilir.|After a storm the scaffold is checked again.
İşe başlamadan yollar ve basamaklar tuzlanır.|Paths and steps are salted before work starts.
Kat kat giyinilir, ıslak giysi değiştirilir.|Dress in layers, change wet clothes.
Buzlu iskeleye temizlenmeden çıkılmaz.|Nobody goes onto an icy scaffold before it is cleared.
Kapalı yerde ateş ya da mangal yakılmaz.|No fire or barbecue indoors.
Ankraj|Anchor
Beton #|Concrete #
Cephe platformu|Facade platform
Donatı Ø#|Rebar Ø#
Elektrot|Electrodes
Galvaniz kanal|Galvanised duct
Gazbeton|Aerated concrete blocks
Kablo #|Cable #
Karot makinesi|Core drill
Kazıcı yükleyici|Backhoe loader
Kör flanş #|Blind flange #
Kırıcı|Breaker
Menteşe takımı|Hinge set
Sepetli platform|Boom lift
Stabilize|Gravel
Tavan paneli|Ceiling panel
Tezgâh eki|Counter extension
Tuğla|Bricks
Vinç # ton|Crane # tonnes
Altı ankraj # cm içeri alındı.|Six anchors were moved # cm in.
Ambulans saçağının eski ankrajları söküldü, iki araçlık açıklık işaretlendi.|The old anchors of the ambulance canopy were removed and a span for two vehicles was marked out.
Avize noktası # m kaydırıldı, kablo yeniden çekildi.|The chandelier point was moved # m and the cable was pulled again.
Kazık başlığına ek donatı bağlandı; döküm ertelendi, pompa ve ekip bekledi.|Extra rebar was fixed in the pile cap; the pour was put off, pump and crew waited.
Kiracı ünitesine ikinci davlumbaz hattı için döşeme delindi, # m kanal takıldı.|The slab was drilled for a second hood line to the tenant unit and # m of duct was fitted.
Menfezin taban kotu # cm yükseltildi, kalıp buna göre çevrildi.|The invert level of the culvert was raised # cm and the formwork turned to suit.
Mutfak tezgâhı söküldü, # cm uzatılıp yeniden takıldı.|The kitchen counter was taken off, made # cm longer and fitted again.
Pompa arızalanınca döküm kova ile tamamlandı.|The pump broke down and the pour was finished with a bucket.
Temel altına # cm ilave stabilize serildi ve sıkıştırıldı.|An extra # cm of gravel was laid and compacted under the foundation.
Yanlış takılan dört kelepçe söküldü ve yeniden takıldı.|Four clamps fitted wrongly were removed and fitted again.
Yanlış yere indirilen bordür taşları # m taşındı.|Kerb stones unloaded at the wrong place were carried # m.
Yağ soğutucu kaidesi sökülüp doğuya döndürüldü, ankrajlar yeniden dikildi.|The oil cooler base was taken off and turned to the east, the anchors were set again.
İşverenin jeneratörü için # m geçici kablo çekildi.|# m of temporary cable was pulled for the client's generator.
İşverenin yedek parçaları için ambar önü boşaltıldı, # palet taşındı.|The area in front of the warehouse was cleared for the client's spare parts and # pallets were moved.
İşverenin ziyareti için numune oda temizlendi, boyası yenilendi.|The sample room was cleaned and repainted for the client's visit.
# Camp and people
#: SGK tavanı asgari ücretin # katı, işveren payı %#, imalat dışı teşvik # puan (# sayılı Kanun). Kıdem tavanını ve gelir vergisi dilimlerini sorumlu kişi doğrulamalı.|#: the social security ceiling is # times the minimum wage, the employer share #%, the incentive outside manufacturing # points (Law no. #). The person in charge must confirm the severance ceiling and the income tax brackets.
Sanat yapıları ayrı bildirilecek|The structures will be declared separately
Özel bina: ruhsattaki alan ve yapı sınıfı|Private building: the area and building class of the permit
İş bitti, ilişiksiz yazısı alınacak|The job is finished, the clearance letter will be asked for
Betonarme karkas bina, bütün işler|Reinforced concrete frame building, all works
Bina içi müşterek tesisat|Common services inside buildings
Doğalgaz santrali|Natural gas power plant
Güneş enerjisi santrali|Solar power plant
Hastane onarımı|Hospital renovation
Köprü ve viyadük, betonarme|Bridges and viaducts, reinforced concrete
Köprü ve viyadük, çelik|Bridges and viaducts, steel
Makineli kazı|Machine excavation
Rüzgâr enerjisi santrali|Wind power plant
Tünel, kesiti # m² altı|Tunnel, cross-section below # m²
Tünel, kesiti # m² ve üstü|Tunnel, cross-section # m² and above
Yol inşaatı, sanat yapıları hariç|Road construction, excluding structures
Çevre düzenleme ve toplu konut altyapısı|Landscaping and housing infrastructure
Fark ekim sonunda iade faturasıyla kapandı.|The difference was settled with a credit invoice at the end of October.
Kişi sayısı az, firmaya soruldu|Few people, the firm was asked
Belgesi yok|No certificate
Tecrübesi yetersiz|Not enough experience
Teklif yazılı gönderildi, cevap bekleniyor.|Offer sent in writing, waiting for the answer.
Telefonla görüşüldü.|Talked on the phone.
Uzakta çalışmak istemiyor|Does not want to work far away
Ücrette anlaşılamadı|No agreement on pay
Kazan Kampı|Kazan Camp
Nehir Kampı|River Camp
Otoyol Kampı|Motorway Camp
Santral Kampı|Power Plant Camp
Volga Santral Kampı|Volga Power Plant Camp
AVM şantiyesinin arkası|Behind the shopping mall site
Ana sahanın # km kuzeyi|# km north of the main site
Doğu kıyısı|East bank
Santralin # km güneyi|# km south of the power plant
# bütçesinde bu kadro yok; martta yeniden bakılacak.|This position is not in the # budget; to be looked at again in March.
Yakın köyler|Nearby villages
İlçe merkezi|District centre
Şehir merkezi|City centre
Batı hattı|West line
Doğu hattı|East line
Kamp – ana saha #|Camp – main site #
Kamp – türbin sahası|Camp – turbine site
Kamp – viyadük|Camp – viaduct
Kuzey hattı|North line
Köy hattı|Village line
Merkez hattı|Town centre line
Sanayi hattı|Industrial estate line
İlçe hattı|District line
Şehir hattı|City line
Ana saha|Main site
Hastane şantiyesi|Hospital site
Türbin sahası|Turbine site
Viyadük|Viaduct
Şantiye|Site
Programı kullanmayacak|Will not use the software
# inç monitör|#-inch monitor
# port ağ anahtarı|#-port network switch
Akıllı telefon|Smartphone
Çok işlevli yazıcı|Multifunction printer
Yıllık izin|Annual leave
Kalorifer çalışmıyor|The heating does not work
Su kaçağı var, tamir bekliyor|Water leak, waiting for repair
İlaçlama yapıldı, # Aralık'ta açılıyor|Pest control done, opens on # December
Almanca şart, cephe tecrübesi.|German is a must, facade experience.
Ana buhar hattı başlıyor.|The main steam line is starting.
Argon kaynağı, # belgesi olmalı. Ana buhar hattı için.|TIG welding, # certificate required. For the main steam line.
Ayrılan arkadaşın yerine.|Replaces a colleague who left.
Devreye alma tecrübesi.|Commissioning experience.
En az B sınıfı belge.|At least a class B certificate.
Finişer ve silindir. Sezon martta başlıyor.|Paver and roller. The season starts in March.
Kablo tavası ve kablo çekimi, hastane tecrübesi tercih edilir.|Cable tray and cable pulling, hospital experience preferred.
Medikal gaz ve sıhhi tesisat.|Medical gas and plumbing.
Primavera bilen.|Knows Primavera.
Rusça bilen, basınçlı hat tecrübesi olan.|Speaks Russian, has experience with pressure lines.
Tünel kalıp ekibi. # ve #'da boşalacak ekiplere de bakılsın.|Tunnel formwork crew. Look also at the crews that become free at # and #.
Yerel ekip.|Local crew.
Yurt dışı tedarik için.|For procurement abroad.
Demo bordro sorumlusu|Demo payroll officer
Doğrulanmadı|Not verified
# Property
Asma tavanı yenilendi.|The suspended ceiling was renewed.
Mali İşler, Satın Alma, Hukuk|Finance, Purchasing, Legal
Vitrin camı değişti, boya yapıldı.|The shop window was replaced and the unit painted.
İnşaat ve Altyapı şirketleri|Construction and Infrastructure companies
Cayma süresi içinde vazgeçti|Changed their mind within the withdrawal period
Daha büyük depoya taşındı|Moved to a larger warehouse
Mağazasını kapattı|Closed the shop
İş için yurt dışına taşınıyor|Moving abroad for work
Beşinci yıl doldu, kira emsale göre yenilendi.|The fifth year is over, the rent was set again by comparison.
İki daire birlikte alındı, genel müdürlük onayıyla.|Two flats were bought together, with the approval of head office.
Eşiyle birlikte cumartesi gelecek|Will come with their spouse on Saturday
Kredi ön onayını bekliyor|Waiting for the pre-approval of the loan
Oturduğu evi satıyor|Is selling their present home
Arabasını satınca ikisini birden ödeyecek|Will pay both when the car is sold
Ay başında öder|Pays at the start of the month
Kardeşi ödeyecek|A sibling will pay
Maaşı ay sonunda yatıyor|Salary comes in at the end of the month
Muhasebe müdürü değişmiş, yeni kişi arayacak|The accounting manager has changed, the new one will call
Sözleşme bu ay bitiyor; borç kapanmadan yenilenmeyeceği söylendi|The contract ends this month; told that it will not be renewed until the debt is paid
Telefonu açmadı, mesaj bırakıldı|No answer, left a message
Yeni işe başladı, ay sonunda öder|Just started a new job, will pay at the end of the month
İki kirayı birlikte ödeyecekler|They will pay two rents together
Bahçe Konutları C–D|Garden Residences C–D
Hakediş karşılığı alınan # daire.|# flats taken in place of a progress payment.
Holding merkezi #. katlarda; diğer katlar kiralık.|The holding's head office is on floors #; the other floors are for rent.
Çek # karşılıksız çıktı: Hesapta karşılığı yok|Cheque # bounced: No funds in the account
TÜİK, # aylık ortalama TÜFE|TURKSTAT, #-month average CPI
# Trips and transport
Denizde fırtına var, feribot seferi ertelendi. Yeni varış tarihi #.|There is a storm at sea, the ferry was postponed. The new arrival date is #.
Araç yükleme rampasında, yükleme başladı.|The truck is at the loading ramp, loading has started.
Boşaltma bitti, CMR imzalandı, fotoğrafları yüklendi.|Unloading finished, CMR signed, photos uploaded.
Denizde fırtına var, feribot seferi ertelendi.|Storm at sea, the ferry has been postponed.
Gabari geçiş izninin süresi doldu, yenisi bekleniyor.|The oversize load permit has expired, waiting for a new one.
Gümrük kıymet farkı buldu, teminat ve ek belge istedi.|Customs found a value difference and asked for a guarantee and extra documents.
Kötü hava yüzünden yol ağır taşıtlara kapandı.|The road is closed to heavy vehicles because of bad weather.
Menşe şahadetnamesinin aslı bekleniyor.|Waiting for the original certificate of origin.
Paket listesi faturayla uyuşmuyor, düzeltilmiş belge istendi.|The packing list does not match the invoice, a corrected document was requested.
Sınır kapısının sistemi kapalı, işlem yapılamıyor.|The border gate's system is down, nothing can be processed.
Sınırda aracın geçiş belgesi eksik çıktı, yenisi bekleniyor.|The truck's transit permit turned out to be missing at the border, waiting for a new one.
Sınırda uzun kuyruk var, araç sırada bekliyor.|Long queue at the border, the truck is waiting in line.
Yük kırmızı hatta düştü, fiziki muayene bekleniyor.|The load was put on the red line, waiting for physical inspection.
Yükleme bitti, mühür takıldı, yola çıktım.|Loading finished, seal fitted, I am on the road.
Yükte hasar görüldü, sigorta eksperinin raporu bekleniyor.|Damage seen on the load, waiting for the insurance surveyor's report.
Çekici arızalandı, yedek parça bekleniyor.|The tractor unit broke down, waiting for a spare part.
Çekici arızalandı, yedek çekici yola çıktı.|The tractor unit broke down, a replacement is on its way.
Şantiye boşaltma gününü öteledi, araç yakındaki parkta bekliyor.|The site postponed the unloading day, the truck is waiting in a park nearby.
Şantiyeye varıldı, boşaltma sırası bekleniyor.|Arrived at the site, waiting for its turn to unload.
Şoför hastalandı, yedek şoför yönlendirildi.|The driver fell ill, a replacement driver was sent.
# nakliyat sigortası, abonman poliçe|# transport insurance, open policy
# Money: payments, cheques, journals, claims on vendors
# tarifesiyle # araç|# vehicles at the # tariff
Zarar: ödeme çıkmadı|Loss: nothing to pay
Altı kapının yönü değiştirildi: kasalar söküldü, menteşeler ve eşikler yenilendi.|The swing of six doors was changed: the frames were taken out, hinges and thresholds renewed.
Bizim elektrik ekibinin kırdığı duvar yeniden örüldü.|The wall broken by our own electrical crew was rebuilt.
Bölme duvarı söküldü, iki metre içeride yeniden yapıldı.|The partition wall was taken down and rebuilt two metres further in.
Ek röntgen için # kaynağın çevresi açıldı, seyyar iskele kuruldu.|The area around # welds was opened for extra X-rays and a mobile scaffold was put up.
Planda olmayan eski su hattı bulundu; hat açıldı ve körlendi.|An old water pipe that is on no drawing was found; it was opened and blanked off.
Pompa kaideleri kırıldı, donatı eklendi ve # cm yükseltilerek yeniden döküldü.|The pump bases were broken out, rebar was added and they were cast again # cm higher.
Sekiz ankraj söküldü, yeni yerlerine delinip takıldı.|Eight anchors were taken out, new holes were drilled and the anchors fitted.
Vinç geç geldiği için kanal montaj ekibi yarım gün bekledi.|The crane came late, so the duct crew waited half a day.
İşverenin istediği ek tapa için ana buhar hattında iki kaynak açıldı ve yeniden yapıldı.|Two welds on the main steam line were opened and made again for the extra plug the client asked for.
İşverenin ölçüm ekibi için servis yolu çamurdan temizlendi, # m stabilize serildi.|The service road was cleared of mud for the client's survey crew and # m of crushed stone was laid.
Hurda alıcısı (kurgusal)|Scrap buyer (fictitious)
Kurum geçici vergisi|Corporate advance tax
Motorlu taşıtlar vergisi, #. taksit|Motor vehicle tax, instalment #
Muhtasar ve prim hizmet beyannamesi|Withholding tax and social security return
Tevkifatlı KDV beyannamesi (KDV #)|Reverse charge VAT return (KDV #)
e-Defter beratı|e-Ledger certificate
Araç ve makine sigortaları yenileme|Renewal of vehicle and machine insurance
Merkez ofis kirası|Rent of the head office
Tuzla arsası satış kaporası|Deposit for the sale of the Tuzla land
Hesapta karşılığı yok|No funds in the account
Tarihi yanlış yazıldı, yenisi verildi|The date was written wrong, a new one was given
Şantiyeler arası nakliye, sözleşmeye göre bizde|Transport between sites is ours under the contract
Telefonda anlaşıldı, Ocak başında ödenecek|Agreed on the phone, to be paid in early January
Teminat mektubunun aslı bekleniyor|Waiting for the original letter of guarantee
Şantiye hurdası satışı #|Site scrap sale #
Hakediş ödemesi|Progress payment
Vadesinde ödeme|Payment on the due date
Banka kredisi erken geri ödeme|Early repayment of a bank loan
Banka kredisi kullanımı|Bank loan drawdown
Banka seçilmeden girilen ödemelerin hesaplara aktarılması #|Payments entered without a bank moved to the accounts #
Bordro #: vergi ve SGK payı|Payroll #: tax and social security share
Damga vergisi beyannamesi # ödemesi|Stamp tax return # payment
Dönem sonu kur değerlemesi #|Period-end currency revaluation #
Döviz alımı · # USD|Currency purchase · # USD
Döviz alımı · # EUR|Currency purchase · # EUR
Döviz satışı · # EUR|Currency sale · # EUR
Döviz satışı · # USD|Currency sale · # USD
Emlak vergisi, #. taksit # ödemesi|Property tax, instalment # of #, payment
Grup şirketine nakit aktarımı · #|Cash sent to a group company · #
KDV beyannamesi (KDV #) # ödemesi|VAT return (VAT #) # payment
Motorlu taşıtlar vergisi, #. taksit #|Motor vehicle tax, instalment # of #
Motorlu taşıtlar vergisi, #. taksit # ödemesi|Motor vehicle tax, instalment # of #, payment
Muhtasar ve prim hizmet beyannamesi # ödemesi|Withholding and social security return # payment
Ortaklardan alınan borç|Loan from shareholders
SGK primleri # ödemesi|Social security premiums # payment
Sermaye artırımı|Capital increase
Taşeron hakedişlerinin işlenmemiş iş tutarı #|Unposted work amount of subcontractor progress payments #
Tevkifatlı KDV beyannamesi (KDV #) #|Withheld VAT return (VAT #) #
Tevkifatlı KDV beyannamesi (KDV #) # ödemesi|Withheld VAT return (VAT #) # payment
Çek # ciro edildi|Cheque # endorsed
Çek # tahsil edildi|Cheque # collected
Çek # ödendi|Cheque # paid
KDV beyannamesi (KDV #) # · ödenecek|VAT return (VAT #) # · payable
Kur değerlemesi EUR|Currency revaluation EUR
Kur değerlemesi USD|Currency revaluation USD
Muhtasar ve prim hizmet beyannamesi #|Withholding and social security return #
Ahşap üretici (demo)|Timber maker (demo)
Alet üretici (demo)|Tool maker (demo)
Armatür üretici (demo)|Valve maker (demo)
Asansör üretici (demo)|Lift maker (demo)
Bağlantı üretici (demo)|Fastener maker (demo)
Boru üretici (demo)|Pipe maker (demo)
Boya üretici (demo)|Paint maker (demo)
Cam üretici (demo)|Glass maker (demo)
Cephe üretici (demo)|Facade maker (demo)
Enerji üretici (demo)|Energy equipment maker (demo)
Fan üretici (demo)|Fan maker (demo)
Gaz üretici (demo)|Gas equipment maker (demo)
Geosentetik üretici (demo)|Geosynthetics maker (demo)
Güvenlik üretici (demo)|Security equipment maker (demo)
Güç üretici (demo)|Power equipment maker (demo)
Haddehane üretici (demo)|Rolling mill (demo)
Jeneratör üretici (demo)|Generator maker (demo)
Kablo üretici (demo)|Cable maker (demo)
Kalıp üretici (demo)|Formwork maker (demo)
Kimya üretici (demo)|Chemicals maker (demo)
Klima üretici (demo)|Air conditioning maker (demo)
Metal üretici (demo)|Metal maker (demo)
Mineral üretici (demo)|Minerals maker (demo)
Pano üretici (demo)|Panel maker (demo)
Plastik üretici (demo)|Plastics maker (demo)
Pompa üretici (demo)|Pump maker (demo)
Prefabrik üretici (demo)|Precast maker (demo)
Santral üretici (demo)|Concrete plant (demo)
Sarf üretici (demo)|Consumables maker (demo)
Seramik üretici (demo)|Ceramics maker (demo)
Ses üretici (demo)|Sound system maker (demo)
Taşocağı üretici (demo)|Quarry (demo)
Trafo üretici (demo)|Transformer maker (demo)
Yalıtım üretici (demo)|Insulation maker (demo)
Yangın üretici (demo)|Fire protection maker (demo)
Yapı üretici (demo)|Building products maker (demo)
Çimento üretici (demo)|Cement maker (demo)
İSG üretici (demo)|Safety equipment maker (demo)
İskele üretici (demo)|Scaffolding maker (demo)
Şalt üretici (demo)|Switchgear maker (demo)
Sertifikalı|Certified
# Parts of composed texts
Arandı, durum aynı|Called, no change
Yeni varış tarihi #|New arrival date #
Gabari geçiş izninin süresi doldu, yenisi bekleniyor|The oversize permit has expired, a new one is awaited
Gümrük kıymet farkı buldu, teminat ve ek belge istedi|Customs found a difference in value and asked for a guarantee and more papers
Paket listesi faturayla uyuşmuyor, düzeltilmiş belge istendi|The packing list does not match the invoice, a corrected one was asked for
Sınırda aracın geçiş belgesi eksik çıktı, yenisi bekleniyor|A transit permit was missing at the border, a new one is awaited
Yük kırmızı hatta düştü, fiziki muayene bekleniyor|The load was sent to the red line, a physical inspection is awaited
Yükte hasar görüldü, sigorta eksperinin raporu bekleniyor|Damage was found on the load, the report of the insurance surveyor is awaited
Çekici arızalandı, yedek parça bekleniyor|The tractor unit broke down, a spare part is awaited
Şantiye boşaltma gününü öteledi, araç yakındaki parkta bekliyor|The site put off the unloading day, the vehicle waits in a park nearby
Denizde fırtına var, feribot seferi ertelendi|There is a storm at sea, the ferry was postponed
Kötü hava yüzünden yol ağır taşıtlara kapandı|The road is closed to heavy vehicles because of bad weather
Menşe şahadetnamesinin aslı bekleniyor|The original certificate of origin is awaited
Sınır kapısının sistemi kapalı, işlem yapılamıyor|The system of the border gate is down, nothing can be processed
Sınırda uzun kuyruk var, araç sırada bekliyor|There is a long queue at the border, the vehicle is waiting in line
Çekici arızalandı, yedek çekici yola çıktı|The tractor unit broke down, a spare one is on its way
Şoför hastalandı, yedek şoför yönlendirildi|The driver fell ill, a spare driver was sent
Araç yükleme rampasında, yükleme başladı|The vehicle is at the loading dock, loading has started
Boşaltma bitti, CMR imzalandı, fotoğrafları yüklendi|Unloading is finished, the CMR is signed and its photos are uploaded
Yükleme bitti, mühür takıldı, yola çıktım|Loading is finished, the seal is on, I am on my way
Şantiyeye varıldı, boşaltma sırası bekleniyor|Arrived at the site, waiting for our turn to unload
Menfez giriş ağzının kalıbı yeni kota göre söküldü ve yeniden kuruldu.|The formwork of the culvert inlet was taken down and set up again to the new level.
Medikal gaz hattı için asma tavan açıldı, hat çekildikten sonra kapatıldı.|The suspended ceiling was opened for the medical gas line and closed after the line was laid.
yeniden muayene|re-inspection
Çek #|Cheque #
vade #|due #
ödeme silindi|payment deleted
tahsilat iptal: Çek # karşılıksız çıktı: Hesapta karşılığı yok|receipt cancelled: Cheque # bounced: No funds in the account
Closed with what came: came by weight or measure, nothing is missing|Closed with what came: came by weight or measure, nothing is missing
Closed with what came: the rest is not needed|Closed with what came: the rest is not needed
Closed with what came: the rest was bought elsewhere|Closed with what came: the rest was bought elsewhere
Closed with what came: the supplier will not deliver the rest|Closed with what came: the supplier will not deliver the rest
cephe ve kesitler|elevations and sections
kuvvetli akım kat planı|power floor plan
normal kat kalıp ve donatı planı|typical floor formwork and rebar plan
sıhhi tesisat kat planı|plumbing floor plan
temel donatı planı|foundation rebar plan
temel kalıp planı|foundation formwork plan
yangın algılama ve söndürme planı|fire detection and fire fighting plan
zemin ve normal kat planı|ground and typical floor plan
dış cephe mantolama detayı|external wall insulation detail
interkom ve zayıf akım planı|intercom and low-current plan
kat istasyonu bağlantı detayı|floor substation connection detail
ıslak hacim seramik derz planı|wet area tile joint plan
Malzeme kabul|Material receipt
Kiracı alanı|Tenant area
# Other
Kırıcı delici SDS+|Rotary hammer drill SDS+
Çimento CEM I # R|Cement CEM I # R
# Yataklı Hastane, Ankara (demo)|#-Bed Hospital, Ankara (demo)
Ankatepe Bahçe Konutları, İstanbul (demo)|Ankatepe Garden Residences, İstanbul (demo)
Ankatepe Meydan AVM, Erbil (demo, tamamlandı)|Ankatepe Meydan Shopping Mall, Erbil (demo, completed)
Doğalgaz Çevrim Santrali # MW, Basra (demo)|Natural Gas Combined Cycle Plant # MW, Basra (demo)
Kombine Çevrim Santrali # MW, Samara (demo)|Combined Cycle Power Plant # MW, Samara (demo)
Konut ve Ofis Kulesi, Frankfurt (demo)|Residential and Office Tower, Frankfurt (demo)
Lojistik Merkezi ve Yolları, Duisburg (demo, teklif sonrası)|Logistics Centre and Roads, Duisburg (demo, after the tender)
Nehir Köprüsü ve Bağlantı Yolları, Musul (demo)|River Bridge and Approach Roads, Mosul (demo)
Sosyal Konut # Daire, Gaziantep (demo, başlıyor)|Social Housing # Flats, Gaziantep (demo, starting)
Viyadük ve Kavşak İşleri, İzmir (demo)|Viaduct and Interchange Works, İzmir (demo)
Aynı deney raporu için ikinci kez fatura kesilmiştir.|An invoice was issued twice for the same test report.
Şirketimiz sizden mal ya da hizmet almamıştır. Sipariş kaydı yoktur.|Our company has not received goods or services from you. There is no order on record.
Son revizyon onay bekliyor|The last revision waits for approval
Taşeron ekip sayısı eksik|The subcontractor has too few people
Vinç başka şantiyede, dönüş günü bekleniyor|The crane is on another site, its return day is awaited
İş izni başvurusu hazırlanıyor|The work permit application is being prepared
# Short texts of all modules: places, crews, papers, reasons
Demo ekip üyesi (giriş yapamaz)|Demo team member (cannot sign in)
Yerel ortakla girildi.|Entered with a local partner.
Tarama gemisi kira teklifi|Dredger hire quote
Asma tavan|Suspended ceiling
Baba # ton|Bollard # tonnes
Epoksi zemin kaplama|Epoxy floor coating
Gazbeton duvar # cm|Aerated concrete wall # cm
Geotekstil serilmesi # #|Geotextile laying # #
Paslanmaz proses borusu|Stainless process pipe
Kurgusal demo firma.|Fictional demo company.
Sahte sertifika tespiti|Forged certificate found
Tasfiye süreci|In liquidation
Ön yeterlik bekliyor|Waiting for prequalification
İki yıldır sipariş yok|No order for two years
Kolonlar # cm oldu.|The columns became # cm.
Ameliyathane tavan menfez yerleri|Ceiling diffuser positions in the operating theatres
Kesin nehir taban kotu|Final river bed level
Kira #|Rent #
#. kat, #|Floor #, #
Bodrum #|Basement #
Bodrum #, #|Basement #, #
Duvar #|Wall #
Kablo eki yenilendi.|Cable joint renewed.
Hatta gaz verilmesi|Gas let into the line
Kimyasal temizlik|Chemical cleaning
Panolara enerji verilmesi|Panels energised
Enerji kimlik belgesi|Energy performance certificate
Bekleme bitti, yola devam ediyorum.|The wait is over, I am on the road again.
Bitümlü bağlayıcı # (IBC)|Bituminous binder # (IBC)
HEA # # profil|HEA # # section
IPE # # profil|IPE # # section
Spiral sargılı conta #"#" (karışık)|Spiral wound gasket #"#" (mixed)
Çelik boru API # # #" #|Steel pipe API # # #" #
Çelik boru API # # #" STD|Steel pipe API # # #" STD
Çimento CEM I # (torba, paletli)|Cement CEM I # (bagged, on pallets)
#. kesim, km #|Section #, km #
Yetkili kuruluş (demo)|Authorised body (demo)
Kamp – #. kesim|Camp – section #
Kamp – santral #|Camp – power plant #
Kamp – trafo merkezi|Camp – substation
Ofis servisi|Office shuttle
Kuzey mahalleleri|Northern districts
Metro istasyonu|Metro station
Sanayi sitesi|Industrial estate
Yeni mahalle|New quarter
#. kesim|Section #
Santral|Power plant
Evinden geliyor|Comes from home
Makina Ekipman deposu|Machinery and Equipment store
Teknik şartnameye uygun, sertifikalı|To the technical specification, certified
Demir ekibi|Rebar crew
Elektrik ekibi|Electrical crew
Kaynak ekibi|Welding crew
Tesisat ekibi|Plumbing crew
#. kat|Floor #
A blok, lobi|Block A, lobby
# blok temeli|Foundation of block #
Ameliyathane #|Operating theatre #
B blok, #. kat|Block B, floor #
Kazan dairesi|Boiler room
Km # servis yolu|Km # service road
Mekanik oda|Plant room
Zemin kat|Ground floor
Drenaj borusu|Drainage pipe
Kaynak, boru|Welding, pipe
Ekip eksik geldi|The crew came short-handed
Gümrük idaresi|Customs authority
Demo operatör.|Demo operator.
Hidrolik sızıntı|Hydraulic leak
Emniyet donanımı|Safety devices
#. depo|Warehouse #
Ameliyathane|Operating theatre
C blok|Block C
D blok|Block D
E blok|Block E
F blok|Block F
Kule|Tower
Podyum|Podium
Poliklinik|Outpatient clinic
Sosyal tesis|Community building
Tabliye|Bridge deck
Elektrik ekip|Electrical team
Kalite ekibi|Quality team
Mekanik ekip|Mechanical team
Topoğrafya ekibi|Survey team
Merkez, İstanbul|Head office, İstanbul
performans|performance
proje sonu|end of project
sağlık nedeni|health reasons
sözleşme sonu|end of contract
Proje #|Project #
yerel personel|local staff
Merkez ortak kullanım|Shared, head office
Şantiye # ortak kullanım|Shared, site #
%# performans mektubunu veremedik|We could not provide the #% performance bond
Fiyat|Price
Fiyat: %# farkla ikinci|Price: second by #%
Damga vergisi beyannamesi #|Stamp tax return #
Emlak vergisi, #. taksit #|Property tax, instalment # of #
KDV beyannamesi (KDV #) #|VAT return (VAT #) #
devreden|carried over
SGK primleri #|Social security premiums #
KDV beyannamesi (KDV #) # mahsubu|VAT return (VAT #) # offset
Asfalt kaplama|Asphalt paving
Jeotermal santral|Geothermal power plant
Prefabrik bina|Prefabricated building
Termik santral|Thermal power plant
Ağır yaralanma|Serious injury
Uzuv yaralanması|Limb injury
Yanık, mal hasarı|Burns, property damage
Ölümcül yaralanma|Fatal injury
Proje müdürü (demo)|Project manager (demo)
İSG uzmanı (demo)|HSE specialist (demo)
Damga vergisi beyannamesi|Stamp tax return
Emlak vergisi, #. taksit|Property tax, instalment #
KDV beyannamesi (KDV #)|VAT return (VAT #)
Kurumlar vergisi|Corporate income tax
SGK primleri|Social security premiums
Demo Banka kredisi taksiti|Demo Bank loan instalment
İşletme sermayesi kredisi|Working capital loan
İşletme sermayesi kredisi #|Working capital loan #
Bahar dönemi kredisi|Spring loan
Üç kule vinç|Three tower cranes
Ocak maaş ve vergi kredisi|January salaries and taxes loan
Beton pompası ve mobil vinç alımı|Concrete pumps and mobile crane
Nehir Köprüsü işletme sermayesi|River Bridge working capital
Temmuz, ekim ve aralıkta alınan krediler 24 Aralık’ta tek plana bağlandı.|The loans taken in July, October and December were put into one plan on 24 December.
Vadesinden üç ay önce kapatıldı.|Closed three months before its end.
Son taksitten sonra vinçler 1 avroya devralınacak.|After the last instalment the cranes become ours for 1 euro.
İki beton pompası, bir 200 tonluk mobil vinç. Gelir dolar olduğu için kredi de dolar istendi.|Two concrete pumps and a 200 t mobile crane. The income is in dollars, so the loan was asked for in dollars as well.
İşveren 60 günde ödüyor; şubat ve martta çelik ve beton faturaları üst üste geliyor.|The client pays after 60 days; in February and March the steel and concrete invoices come at the same time.
İşlem masrafı %#|Handling fee of #%
Kâr payı oranı sabit|The profit rate is fixed
Dosya masrafı %#|File fee of #%
Komisyon ve dosya masrafı %# peşin kesiliyor|Commission and file fee of #% are kept on the first day
Masraf yok, kâr payı oranı sabit|No fee, the profit rate is fixed
Dolar seçeneği|The option in dollars
Aile kefaleti|Guarantee of the family
Aile kefaletiyle|With the guarantee of the family
Aile kefaleti, Tuzla arsası ipoteği|Guarantee of the family, mortgage on the Tuzla land
Ekipman rehni|Pledge of the equipment
Hakediş temliki|Assignment of the progress payments
Henüz mektup alınmadı|No letter taken yet
Limit yazısı her yıl şubat sonunda yenilenir.|The limit letter is renewed at the end of February every year.
Teminat mektubunda komisyonu en düşük banka.|The bank with the lowest commission on letters of guarantee.
Erken ödeme #|Paid early on #
Proforma bankada, metin tedarikçiyle konuşuluyor.|The proforma is at the bank, the wording is being agreed with the supplier.
Çeki listesindeki ağırlık konşimentodan farklıydı; tedarikçi düzeltilmişini gönderdi.|The weight on the packing list differed from the bill of lading; the supplier sent a corrected one.
Klima santrali # m3/h|Air handling unit # m3/h
Kelebek vana DN#|Butterfly valve DN#
N#XH kablo #x#|N#XH cable #x#
Kredi kullanımı|Loan drawdown
Kredi taksiti #|Loan instalment #
Leasing taksiti #|Leasing instalment #
Leasing borcunun açılışı|Opening of the leasing debt
faiz ve vergi|interest and tax
masraf|fee
Teminat mektubu komisyonu|Commission of guarantee letters
# mektup|# letters
Akreditif AKR-#-# ödemesi|Payment of letter of credit AKR-#-#
Akreditif %#|Letter of credit #%
belge karşılığı|against documents
belgelerden # gün sonra|# days after the documents
Akreditif|Letter of credit
Kredi kullanımı geri alındı|Loan drawdown taken back
taksit ödemesi geri alındı|instalment taken back
akreditif ödemesi geri alındı|payment of the letter of credit taken back
Ticari fatura, 3 asıl|Commercial invoice, 3 originals
Tam takım deniz konşimentosu|Full set of ocean bills of lading
Menşe şahadetnamesi|Certificate of origin
Çeki listesi|Packing list
Sigorta poliçesi|Insurance policy
Türk lirası|Turkish lira
Deneme projesi|Trial project
Otoyol Kesimi # km, Konya (demo)|Motorway Section # km, Konya (demo)
Genel tarife|General tariff
# KDV iadesinde reddedilen faturalar|Invoices rejected in the # VAT refund
Yer teslimi gecikmesinde bekleme bedeli|Standby cost for late site handover
# bin TL tahsil edildi.|# thousand TL collected.
Dava kabul edildi.|The claim was upheld.
Takibe itiraz edildi.|The enforcement was objected to.
Bedel kabul edildi.|The amount was accepted.
Bedel talebi reddedildi.|The claim for money was rejected.
# saat durdu|Stood still for # hours
Cephe, kuzey|Facade, north
Peyzaj|Landscaping
Genel vekâletname|General power of attorney
Patlatma izni|Blasting permit
Yol kapama izni|Road closure permit
emeklilik|retirement
istifa|resignation
Senet #|Promissory note #
# result A|# result A
# result B|# result B
# result C|# result C
Ölçüler şantiyede kontrol edilip paftaya işlenecek.|Dimensions are to be checked on site and entered on the drawing.
Malzeme listesine sınıf ve adet eklenecek.|Grade and quantity are to be added to the material list.
Kesit ölçeği düzeltilecek, imalat başlayabilir.|The section scale is to be corrected; work may start.
Referans standardın son baskısı yazılacak.|The latest edition of the reference standard is to be stated.
Diğer disiplinlerle çakışma var, güzergâh yeniden çizilecek.|Clash with other disciplines; the route is to be redrawn.
Birleşim yeri büyütülmüş kesitle gösterilecek.|The joint is to be shown in an enlarged section.
Hesap özeti eklenmemiş, ekleyip yeniden sunun.|The calculation summary is missing; add it and submit again.
Onaylı malzeme listesiyle uyuşmuyor.|Does not match the approved material list.
Asma tavan kotu ile kanal geçişi|Suspended ceiling level and duct crossing
Koridorda kanal, asma tavan kotunun altına iniyor. Hangi kot esas alınacak?|In the corridor the duct runs below the suspended ceiling level. Which level applies?
Dilatasyon derzinde yalıtım detayı|Insulation detail at the expansion joint
Paftada derz yalıtımının bitiş detayı yok. Uygulanacak detayı bildirmenizi rica ederiz.|The drawing has no end detail for the joint insulation. Please send us the detail to be used.
Kablo tavası güzergâhı|Cable tray route
Kablo tavası kirişle çakışıyor. Güzergâhı aks dışına almamız uygun mudur?|The cable tray clashes with a beam. May we move the route off the grid line?
Perde boşluğunda donatı düzeni|Reinforcement around the shear wall opening
Sonradan eklenen boşluğun çevresindeki ilave donatı paftada gösterilmemiş. Detayı bildirmenizi rica ederiz.|The extra reinforcement around the opening added later is not shown on the drawing. Please send us the detail.
Drenaj hattı bağlantı kotu|Connection level of the drainage line
Drenaj hattının bağlantı kotu iki paftada farklı. Geçerli kotu bildirmenizi rica ederiz.|The connection level of the drainage line differs between two drawings. Please tell us which one applies.
Kaynak ön ısıtma sıcaklığı|Preheating temperature for welding
Kalın saclarda ön ısıtma sıcaklığı şartnamede iki farklı değerle geçiyor. Geçerli değeri bildirmenizi rica ederiz.|The specification gives two different preheating temperatures for thick plates. Please tell us which one applies.
Beton priz geciktirici kullanımı|Use of a retarder in concrete
Uzun taşıma mesafesi nedeniyle priz geciktirici kullanmak istiyoruz. Onayınızı rica ederiz.|Because of the long haul we would like to use a retarder. Please give us your approval.
Eşdeğer boru malzemesi|Equivalent pipe material
Belirtilen boru sınıfının teslim süresi uzun. Eşdeğer malzeme önerimiz ekte sunulmuştur.|The specified pipe class has a long delivery time. Our proposal for an equivalent material is attached.
Cephe kaplama numunesi|Facade cladding sample
Cephe kaplama numunesi ve deney raporları onayınıza sunulmuştur.|The facade cladding sample and the test reports are submitted for your approval.
Yangın kapısı teknik dosyası|Technical file of the fire doors
Yangın kapılarının teknik dosyası ve sertifikaları onayınıza sunulmuştur.|The technical file and certificates of the fire doors are submitted for your approval.
Epoksi zemin kaplama ürün onayı|Product approval for epoxy flooring
Epoksi zemin kaplama ürününün teknik föyü ve referans listesi onayınıza sunulmuştur.|The data sheet and the reference list of the epoxy flooring product are submitted for your approval.
Otoparka ilave aydınlatma direkleri|Additional lighting poles for the car park
İsteğinizle eklenen aydınlatma direklerinin bedeli ve süreye etkisi ekte sunulmuştur.|The cost and time effect of the lighting poles added at your request are attached.
Zemin iyileştirme miktar artışı|Increased quantity of ground improvement
Ek zemin etüdünden sonra iyileştirme miktarı arttı. Değişiklik talebimiz ekte sunulmuştur.|After the additional soil survey the quantity of ground improvement went up. Our change request is attached.
Çalışma alanının teslimi|Handover of the working area
Kuzey bölümündeki çalışma alanı teslime hazırdır. Girişten önce birlikte tespit yapılacaktır.|The working area in the northern part is ready for handover. A joint survey will be made before you enter.
Gece çalışması kısıtı|Restriction on night work
Konutların bulunduğu tarafta saat 22.00 sonrasında gürültülü iş yapılmayacaktır. Programınızı buna göre düzenleyin.|No noisy work after 22:00 on the side of the homes. Adjust your programme accordingly.
Ziyaret günü saha düzeni|Site order on the day of the visit
Gelecek hafta sahaya resmi ziyaret yapılacaktır. Ana yol ve giriş çevresinin düzenlenmesini rica ederiz.|There will be an official visit to the site next week. Please tidy the main road and the entrance area.
Kaide ölçüleri bizim çizimle karşılaştırılıp yazılacak.|Compare the base dimensions with our drawing and state them.
Kablo girişi alttan gösterilecek.|Show the cable entry from below.
Deney raporunun tarihi eklenecek.|Add the date of the test report.
Değerler şartnameyle uyuşmuyor, düzeltip yeniden gönderin.|The values do not match the specification; correct and send again.
Standart ve sınıf bilgisi eksik.|Standard and class are missing.
Çizim okunmuyor, ölçekli hâlini gönderin.|The drawing cannot be read; send it to scale.
Genel yerleşim çizimi (GA)|General arrangement drawing (GA)
Teknik bilgi föyü|Technical data sheet
Kontrol ve deney planı (ITP)|Inspection and test plan (ITP)
İmalat programı|Manufacturing schedule
Malzeme sertifikaları (EN # #)|Material certificates (EN # #)
İmalat dosyası (MDR)|Manufacturing record book (MDR)
Onay süresi dolmadan yenileniyor.|Being renewed before the approval ends.
Eksik denetim altı ay içinde tamamlanacak; o güne kadar tek siparişte üst sınır uygulanır.|The missing audit will be done within six months; until then a limit applies to a single order.
Denetim yapılmadı, tarih istendi.|No audit yet, a date has been asked for.
Bu şantiyenin miktarı ayrı bir teklif alacak kadar büyük.|The quantity of this site is large enough for a quotation of its own.
Santral bu şantiyeye # km uzakta; beton yolda priz almaya başlar.|The plant is # km from this site; the concrete would start to set on the way.
Önce üçüncü teklif alınsın.|Get a third quotation first.
Davet edilen firmaların ikisi teklif vermedi; teslim tarihi yeni bir tur beklemeye uygun değildi.|Two of the invited companies did not quote; the delivery date left no time for another round.
Tek teklif geldi; iki firmadan cevap beklenirse montaj tarihi kaçar.|One quotation came; waiting for the other two would miss the installation date.
Bu kapasitede tek yetkili satıcı var; ikinci teklif alınamadı.|There is only one authorised dealer at this capacity; no second quotation could be had.
En ucuz teklifin teslimi dört hafta geçti; ikinci sıradaki firma seçildi.|The cheapest quotation delivered four weeks late; the second company was chosen.
Arıza yüzünden malzeme aynı gün alındı, sipariş sonradan açıldı.|Because of a breakdown the material was bought the same day; the order was opened afterwards.
Talepte fire payı unutulmuş; miktar yüzde # artırıldı.|The requisition left out the waste allowance; the quantity was raised by # percent.
Teslimler ayrı katlara olduğu için sipariş ikiye bölündü.|The order was split in two because the deliveries go to different floors.
Jeneratör ve küçük makinelere yakıt|Fuel for generators and small machines
Makine parkı|Machine park
Tank dolumu|Tank refill
Motorin tankı #|Diesel tank #
Ticaret odası|Chamber of commerce
Sosyal güvenlik kurumu|Social security institution
Sigorta şirketi|Insurance company
Hazır beton çerçeve anlaşması|Ready-mix concrete blanket agreement
Hazır beton çerçeve anlaşması, yeni dönem|Ready-mix concrete blanket agreement, new period
İnşaat demiri çerçeve anlaşması|Rebar blanket agreement
Akaryakıt ve sarf çerçeve anlaşması|Fuel and consumables blanket agreement
Kişisel koruyucu donanım çerçeve anlaşması|Personal protective equipment blanket agreement
Kalıp ve iskele çerçeve anlaşması|Formwork and scaffolding blanket agreement
Kablo ve pano çerçeve anlaşması|Cable and panel blanket agreement
El aleti çerçeve anlaşması|Hand tool blanket agreement
Duvar ve yalıtım çerçeve anlaşması|Masonry and insulation blanket agreement
Fatura tarihinden # gün sonra|# days after the invoice date
Haftalık ekstre, # gün vade|Weekly statement, # days to pay
Fiyatlar pompa hariç, şantiye teslimidir.|Prices are delivered to site, without the pump.
Biten anlaşmanın yerine geçer; miktarlar son on iki ayın alımına göredir.|Replaces the agreement that ended; the quantities follow the purchases of the last twelve months.
Fiyat, her ayın ilk iş günü demir endeksine göre güncellenir.|The price is updated on the first working day of each month by the rebar index.
Motorin fiyatı teslim günü pompa fiyatına göre belirlenir.|The diesel price is set by the pump price of the day of delivery.
Beden değişimi # gün içinde ücretsizdir.|Changing the size is free within # days.
Bakır fiyatı yüzde #’ten çok değişirse fiyatlar yeniden görüşülür.|Prices are discussed again if the copper price changes by more than # percent.
Fiyatlar son alımların üstünde; yeniden teklif istendi.|The prices are above the last purchases; a new quotation was asked for.
Şantiye teslimi|Delivered to site
Demirbaş listesinin açılışı|Opening of the fixed asset list
Trafo ve Jeneratör|Transformer and generator
Asansör ve Yürüyen Merdiven|Lift and escalator
HVAC ve Mekanik Ekipman|HVAC and mechanical equipment
Üretim gecikmiş, yeni sevk tarihi yazılı istendi.|Production is late; a new dispatch date was asked for in writing.
Kalan miktar için hafta sonuna kadar kesin tarih verecekler.|They will give a firm date for the rest by the end of the week.
Hammadde beklediklerini söylediler; satın alma müdürüne bilgi verildi.|They are waiting for raw material; the purchasing manager was told.
Kısmi sevk önerdiler, şantiye kabul etti.|They offered a partial dispatch and the site accepted.
Kalan kalemler paketleniyor, sevk bu hafta.|The remaining items are being packed; dispatch is this week.
Araç bulunamadığı için iki gün kaydı.|Moved by two days because no truck was found.
Kalite kontrolü bitince yüklenecek.|It will be loaded when the quality check is done.
Sevk irsaliyesi bekleniyor.|The dispatch note is awaited.
Üretim programa uygun, tarih değişmedi.|Production is on schedule; the date has not changed.
Sevke hazır, araç günü şantiyeyle konuşulacak.|Ready to go; the day of the truck will be agreed with the site.
Termin yazılı olarak teyit edildi.|The delivery date was confirmed in writing.
Son muayene bu hafta, ardından sevk edilecek.|The final inspection is this week, dispatch follows.
Ana kirişler, #. ve #. açıklık|Main girders, spans # and #
Türbin binası çelik yapısı|Steel structure of the turbine building
Kazan binası çelik yapısı|Steel structure of the boiler building
Su arıtma binası çelik yapısı|Steel structure of the water treatment building
Yağ ve yakıt gazı boru parçaları|Pipe spools for lube oil and fuel gas
Enstrüman havası ve servis suyu boru parçaları|Pipe spools for instrument air and service water
Üst geçit prekast kirişleri, # - #|Precast girders of the overpasses, # to #
Her bölüm ayrı araçla gelir, sınır geçişi için ağırlık belgesi gerekir.|Each segment comes on its own truck; the border asks for a weight certificate.
Atölye kasım başında bir kaynak robotunu yitirdi, iş yavaşladı.|The shop lost a welding robot at the beginning of November and has been slower since.
Şantiyedeki boru atölyesinde hazırlanıyor.|Made in the pipe shop on site.
Dişli ve galvanizli boru, kaynak yok.|Threaded, galvanised pipe without welds.
Kirişler gece taşınır, yol kapatma izni iki gün önce alınır.|The girders travel at night; the permit to close the road is requested two days before.
#. açıklık|Span #
Türbin binası, aks #|Turbine building, axes #
Kazan binası, aks A-C|Boiler building, axes A-C
Kazan binası, aks C-E|Boiler building, axes C-E
Su arıtma binası|Water treatment building
Yağ hattı|Lube oil line
Yakıt gazı hattı|Fuel gas line
Enstrüman havası hattı|Instrument air line
Servis suyu hattı|Service water line
Üst geçit #|Overpass #
Ana kiriş bölümü|Girder segment
Çapraz çerçeve|Cross frame
Vinç kirişi|Crane girder
Kat kirişi|Floor beam
Çapraz|Bracing
Kolon|Column
Boru parçası|Pipe spool
Öngermeli kiriş|Prestressed girder
Kaynak dikişinde yanma oluğu var, taşlanıp doldurulacak.|Undercut in the weld: to be ground and filled.
Delik ekseni # mm kaymış, yeniden delinecek.|The holes are # mm off: to be drilled again.
Boy # mm kısa, uç levhası değişecek.|# mm too short: the end plate is replaced.
Kaynak kalınlığı eksik, bir paso daha atılacak.|The weld is too thin: one more pass.
Alt başlıkta segregasyon var, tamir harcı yapılacak.|Honeycombing in the bottom flange: to be repaired with mortar.
Askı kancası eksenden kaçık, kontrol hesabı istendi.|A lifting hook is off its axis: a check calculation was asked for.
Yan yüzde kılcal çatlak var, epoksi enjeksiyon yapılacak.|Hairline crack in the side face: to be injected with epoxy.
Boy # mm uzun, uç kesilecek.|# mm too long: the end is cut off.
Taşımada boya çizilmiş, şantiyede rötuş yapılacak.|Paint scratched on the way: to be touched up on site.
Uç levhası taşımada eğilmiş, doğrultulacak.|End plate bent on the way: to be straightened.
Kenarı araç üstünde kırılmış, tamir edilecek.|An edge broke on the truck: to be repaired.
Düzeltildi, yeniden kontrol edildi.|Corrected and inspected again.
Yeni revizyona getirildi, ölçüldü.|Brought to the new revision and measured.
Atölyede bulundu, sonraki araçla gidecek.|Found in the shop, goes with the next truck.
Değişen ayrıntı bu parçada yok.|The detail that changed is not on this piece.
Rev. #: bağlantı delikleri değişti, yeni resme göre delinecek.|Rev. #: the connection holes changed, to be drilled to the new drawing.
Ana kiriş imalat resmi, #. ve #. açıklık|Shop drawing of the main girders, spans # and #
Enine kiriş ve çapraz imalat resmi|Shop drawing of cross beams and bracing
Türbin binası çelik yapı imalat resmi|Shop drawing, steel structure of the turbine building
Kazan binası çelik yapı imalat resmi|Shop drawing, steel structure of the boiler building
Su arıtma binası çelik yapı imalat resmi|Shop drawing, steel structure of the water treatment building
# ve # izometrileri|Isometrics of # and #
# ve # izometrileri|Isometrics of # and #
Öngermeli kiriş kalıp ve donatı planı|Formwork and rebar plan of the prestressed girders
Montaj ekibi (demo)|Erection crew (demo)
Değişen yer başka aksta, süren işe dokunmuyor.|The change is on another axis and does not touch the work in hand.
Yalnızca ölçü yazısı düzeltildi.|Only the lettering of a dimension was corrected.
Not ve antet değişti, ölçüler aynı.|A note and the title block changed, the dimensions are the same.
Yeni baskı dağıtıldı, eskisi toplanıyor.|The new print was handed out, the old one is being collected.
İmalatçıya ve şantiyeye yazıldı.|The maker and the site were told in writing.
Ekiplere yerinde gösterildi.|The crews were shown on the spot.
Tedarikçiye yeni revizyon gönderildi, teyit alındı.|The supplier got the new revision and confirmed it.
Kesit büyüdü, tedarikçi fark bildirdi.|The section grew, the supplier asks for the difference.
Yapılmış kısım değişiyor, işverene bildirilecek.|Something already built changes: the client will be told.
Yazan yük, kenardan # metre uzaktaki yüktür.|The load on the tag is the load # metre away from the edge.
İSG birimi, # # # #|Safety office, # # # #
Yapı mühendisi Orhan Demo|Structural engineer Orhan Demo
# günlük numune sonucu görüldü.|The #-day test result was seen.
Eksik giderildi, yeniden bakıldı.|Put right and looked at again.
Gece fırtınasından sonra bakıldı.|Looked at after the storm of the night.
Üçüncü kotta iki ankraj sökülmüş.|Two ties were taken out at the third level.
Kuzey ucunda bir kalas eksik.|A board is missing at the north end.
Köşede ara korkuluk çıkarılmış.|The mid rail was taken off at the corner.
Yük levhası düşmüş, yenisi asılacak.|The load sign has fallen down, a new one will be hung.
Bir tekerlek kilidi kırık.|The lock of one wheel is broken.
Yan destekler açılmamış.|The outriggers are not out.
Ara korkuluk takılmamış.|The mid rail is not fitted.
Köşedeki dikme eğilmiş.|The prop at the corner is bent.
Bir yönde çapraz eksik.|Bracing is missing in one direction.
İki pim yerine inşaat demiri kullanılmış.|Rebar was used in place of two pins.
Üzerine kalıp panosu yığılmış.|Formwork panels are stacked on it.
Yağmurdan sonra kenarda çatlak oluşmuş.|A crack opened at the edge after the rain.
Hafriyat kenara # cm mesafede yığılmış.|Spoil is heaped # cm from the edge.
Doğu kenarında çit devrilmiş.|The fence on the east edge has fallen over.
Kapı kendiliğinden kapanmıyor.|The gate does not close by itself.
Yük levhası okunmuyor.|The load sign cannot be read.
Platformda gevşek malzeme bırakılmış.|Loose material was left on the platform.
A blok kuzey cephe iskelesi|Scaffold, north face of block A
B blok güney cephe iskelesi|Scaffold, south face of block B
Otopark rampası kalıp iskelesi|Shoring of the car park ramp
Peyzaj duvarı temel kazısı|Excavation for the landscape wall
Kat 3 tavan işleri seyyar iskelesi|Mobile scaffold for the ceilings, floor 3
C blok giriş saçağı kalıp iskelesi|Shoring of the entrance canopy, block C
Türbin binası batı cephe iskelesi|Scaffold, west face of the turbine building
Kazan bakım katı yükleme platformu|Loading platform, boiler maintenance floor
Trafo temeli kazısı|Excavation for the transformer foundation
Boru köprüsü seyyar iskelesi|Mobile scaffold at the pipe rack
Türbin kaidesi kalıp iskelesi|Shoring of the turbine pedestal
Baca alt bölüm çevre iskelesi|Scaffold around the lower part of the stack
Üst geçit # orta ayak iskelesi|Scaffold at the middle pier of overpass #
Köprü # tabliye kalıp iskelesi|Shoring of the deck of bridge #
Km # menfez kazısı|Excavation for the culvert at km #
Üst geçit # başlık kirişi çalışma platformu|Working platform at the cap beam of overpass #
Km # alt geçit perde kalıp iskelesi|Shoring of the underpass walls at km #
Atrium iç cephe iskelesi|Scaffold, inner face of the atrium
Çatı çeliği yükleme platformu|Loading platform for the roof steel
Otopark giriş rampası kalıp iskelesi|Shoring of the car park entrance ramp
Mağaza koridoru seyyar iskelesi|Mobile scaffold in the shop corridor
#. ayak başlık kirişi kalıp iskelesi|Shoring of the cap beam, pier #
#. ayak çevre iskelesi|Scaffold around pier #
Kuzey kenar ayak kazısı|Excavation at the north abutment
Tabliye altı askı platformu|Suspended platform under the deck
Poliklinik doğu cephe iskelesi|Scaffold, east face of the outpatient building
Ameliyathane tavan içi seyyar iskelesi|Mobile scaffold above the ceilings of the operating theatres
Helikopter pisti kalıp iskelesi|Shoring of the helipad
Enerji merkezi çevre iskelesi|Scaffold around the energy centre
Medikal gaz tankı temel kazısı|Excavation for the medical gas tank
#. kat yükleme platformu|Loading platform, floor #
Kule çekirdeği merdiven iskelesi|Stair scaffold in the tower core
#. kat döşeme kalıp iskelesi|Shoring of the slab, floor #
Zemin kat giriş saçağı iskelesi|Scaffold at the entrance canopy, ground floor
Baca boya iskelesi|Scaffold for painting the stack
Kazan binası eksik işler iskelesi|Scaffold for the punch list, boiler building
Kablo tavası tamamlama seyyar iskelesi|Mobile scaffold for the last cable trays
Viyadük #. ayak onarım iskelesi|Scaffold for the repair of pier #, viaduct
Genleşme derzi değişim platformu|Platform for replacing the expansion joint
Kavşak köprüsü korkuluk seyyar iskelesi|Mobile scaffold at the parapet of the interchange bridge
A blok temel kazısı|Excavation, block A
B blok temel kazısı|Excavation, block B
A blok bodrum kat kalıp iskelesi|Shoring of the basement, block A
B blok bodrum kat kalıp iskelesi|Shoring of the basement, block B
Şantiye girişi koruma platformu|Protective deck at the site entrance
Kazı fazlası toprak döküm alanı|Spoil area for surplus soil
Kum ocağına giden servis yolu|Access road to the sand pit
Şantiye stok sahası|Stock yard of the site
Menfez ve drenaj ekibi|Culvert and drainage crew
Toprak işleri, #. ekip|Earthworks, crew #
Ekskavatör #, kamyon #, greyder #|Excavators #, lorries #, graders #
Borular önden seriliyor|The pipes are laid ahead
Anlaşma imzalandı, teslim günü kararlaştırıldı.|The agreement is signed and the day of the handover is fixed.
Anlaşma olmadı, bedel tespiti davası açıldı.|No agreement: the court was asked to set the price.
Arazi teslim alındı, sınır kazıkları çakıldı.|The land was taken over, the boundary pegs are in.
Bedelde anlaşma yakın, kuyunun korunmasını istiyor.|Close to a price, wants the well to be kept.
Bilirkişi keşfi yapıldı, rapor bekleniyor.|The expert has inspected the land, the report is awaited.
Duruşma bir ay ertelendi.|The hearing was put off by a month.
Evde kimse yoktu, not bırakıldı.|Nobody was at home, a note was left.
Hissedarlar birlikte görüşmek istiyor, toplantı ayarlanacak.|The co-owners want to talk together, a meeting will be arranged.
Hissedarlardan biri şehir dışında, dönüşü bekleniyor.|One of the co-owners is out of town, we wait for the return.
Komşu parsele ödenen bedeli sordu, emsal listesi gösterildi.|Asked what was paid for the parcel next door, the list of prices was shown.
Kurum ek harita istedi, gönderildi.|The authority asked for one more map, it was sent.
Kurum izni geldi, yer teslimi yapıldı.|The permit of the authority has come, the land was handed over.
Noterde imzalandı, ödeme sırasına alındı.|Signed at the notary and put in line for payment.
Rapora itiraz edildi, ek rapor istendi.|The report was contested, a second one was asked for.
Tapu ve sınırlar yerinde gösterildi, teklifi düşünecek.|Title deed and boundaries were shown on the spot, will think about the offer.
Teklif yazılı bırakıldı, bir hafta içinde cevap verecek.|The offer was left in writing, an answer is due within a week.
Teklifi az buldu, ağaçların ayrıca sayılmasını istiyor.|Finds the offer too low, wants the trees to be counted separately.
Telefonla görüşüldü, vekâletname bekleniyor.|Spoken on the phone, the power of attorney is awaited.
Ürün hasadından sonra konuşmak istedi.|Wants to talk after the harvest.
İzin dosyası verildi, kurum yerinde inceleme yapacak.|The permit file is handed in, the authority will inspect the place.
Mahkeme tescile karar verdi, araziye girilebilir.|The court ordered the registration, the land may be entered.
Ağaç bedeli ödenecek|Payment for the trees
Duvardaki çatlak onarılacak|The crack in the wall will be repaired
Girmeden bir gün önce telefonla haber verilecek|A phone call one day before entering
Kira bedelinin ikinci yarısı ödenecek|Second half of the rent
Kuyuya # metreden fazla yaklaşılmayacak|Nobody comes closer than # metres to the well
Sulama borusu yolun altından geçirilecek|The irrigation pipe will be led under the road
Tarlanın yola bakan kenarına çit çekilecek|A fence along the road side of the field
Tarlaya geçici geçiş yolu yapılacak|A temporary way to the field
Ürün bedeli ödenecek|Payment for the crop
Üst toprak geri serilecek, sınır taşları yerine konacak|Topsoil spread again, boundary stones put back
Dekont dosyaya kondu.|The receipt is in the file.
Fotoğrafı çekildi, sahibi gördü.|Photographed, the owner has seen it.
Akşam dokuzdan sonra kırıcı çalışıyor.|The breaker works after nine in the evening.
Ağır araçlar köy yolunda çukur açtı.|Heavy vehicles made potholes in the village road.
Bahçe duvarında çatlak oluştu, kazıdan sonra büyüdü.|There is a crack in the garden wall, it grew after the excavation.
Beton pompası sabah altıda başlıyor.|The concrete pump starts at six in the morning.
Garaj girişinin önüne malzeme bırakılmış.|Material was left in front of the garage entrance.
Kamyonlar geçerken toz kalkıyor, çamaşır asamıyoruz.|Dust rises when the lorries pass, we cannot hang out the washing.
Kanal tıkandı, su tarlaya dolduğu için ekemiyoruz.|The ditch is blocked, the field is under water and we cannot sow.
Mahallede su basıncı düştü.|The water pressure in our street has dropped.
Tarlaya giden yol kapatılmış, traktörle geçemiyoruz.|The way to the field is closed, the tractor cannot pass.
İş makinesi ekili alana girmiş, buğday ezilmiş.|A machine drove into the sown field and crushed the wheat.
Şantiye çıkışında yol çamur içinde.|The road at the site exit is covered with mud.
Şantiye ışıkları gece odaya vuruyor.|The site lights shine into the bedroom at night.
Karşı apartmanın yönetimi|Management of the building opposite
Muhtarlık|Village head
Arka sokak|Back street
Ekili alan|Sown field
Garaj girişi|Garage entrance
Karşı apartman|Building opposite
Kazının doğu kenarı|East edge of the excavation
Kuzey cephesinin karşısı|Opposite the north front
Köy girişi|Village entrance
Köy yolu|Village road
Menfezin yanı|Beside the culvert
Okulun karşısı|Opposite the school
Tarla yolu|Field road
Şantiye kapısının yanı|Beside the site gate
Arandı, memnun olduğunu söyledi.|Called, is content now.
Bir hafta sonra yerinde bakıldı, sorun sürmüyor.|Looked at again after a week, the trouble is over.
Duvar fotoğraflandı, çatlak ölçer takıldı, onarım sözü verildi.|The wall was photographed, a crack gauge is fitted, a repair was promised.
Döküm saati yediye alındı, komşulara liste asıldı.|The pour was moved to seven, a list was put up for the neighbours.
Geçiş aynı gün açıldı, levha asıldı.|The way was opened on the same day, a sign was put up.
Gürültülü iş saat #’dan sonra yapılmayacak, ekip uyarıldı.|No noisy work after #, the crew was told.
Kanal açıldı, daha geniş boru döşendi.|The ditch was cleared and a wider pipe was laid.
Malzeme kaldırıldı, girişin önü boyandı.|The material was removed, the front of the entrance was marked.
Süpürge aracı her akşam geçiyor, tekerlekler çıkışta yıkanıyor.|The sweeper passes every evening, wheels are washed at the exit.
Yol günde üç kez sulanıyor, çıkışa tekerlek yıkama kondu.|The road is sprayed three times a day, a wheel wash stands at the exit.
Zarar birlikte sayıldı, ödeme listesine alındı.|The damage was counted together and put on the payment list.
Çukurlar dolduruldu, yola tonaj sınırı kondu.|The potholes were filled, a weight limit was set for the road.
İki gün sonra aynı sorun yine oldu.|Two days later the same trouble was there again.
Şantiye suyu gece alınacak, depo dolduruldu.|The site takes its water at night, the tank was filled.
Işıkların yönü değiştirildi.|The lights were turned away.
Yerinde bakıldı, gereği yapıldı.|Looked at on the spot and put right.
A Blok|Block A
B Blok|Block B
C ve D Blok|Blocks C and D
Ana bina|Main building
AVM ana bina|Main building of the shopping centre
Poliklinik bloğu|Outpatient block
Asansör kabulü|Lift acceptance
Asansör kabulü ve tescili|Lift acceptance and registration
Belediyenin yerinde kontrolü|Check on site by the municipality
Doğal gaz tesisatı onayı|Approval of the gas installation
Elektrik tesisatı kabulü|Acceptance of the electrical installation
Emlak vergisi ve belediye harçları ödendi|Property tax and municipal fees paid
Su ve kanal bağlantı onayı|Approval of the water and sewage connection
Sığınak raporu|Shelter report
Telefon ve internet tesisatı onayı|Approval of the telecom installation
Uygulama sonu (as-built) çizimlerin kabulü|As-built drawings accepted
Vergi dairesi ilişik kesme yazısı|Tax office clearance
Yapı denetim iş bitirme tutanağı|Completion report of the building inspection
Yol kotu, otopark ve bahçe kontrolü|Check of road level, parking and garden
İdarenin yerinde kontrolü|Check on site by the authority
İtfaiye onayı|Fire authority approval
İtfaiye uygunluk yazısı|Fire brigade approval
Belediye|Municipality
EKB uzmanı|Certificate expert
Elektrik dağıtım şirketi|Electricity distributor
Gaz dağıtım şirketi|Gas distributor
Muayene kuruluşu|Inspection body
Muayene kuruluşu, belediye|Inspection body, municipality
SGK|Social Security Institution
Sivil savunma|Civil defence
Su idaresi|Water authority
Telekom işletmecisi|Telecom operator
Yapı denetim firması|Building inspection firm
Yapı idaresi|Building authority
İtfaiye|Fire brigade
İtfaiye idaresi|Fire authority
İşveren, tasarımcı|Employer, designer
Dilekçede ada numarası eksik.|The block number is missing in the application.
Statik projenin onaylı sureti de istendi.|They also want an approved copy of the structural design.
Ölçüm tutanağında imza eksik.|A signature is missing on the measurement record.
Araçlar ve ölçü aletleri|Vehicles and measuring instruments
Jeneratör ve kompresörler|Generators and compressors
Jeneratör, kompresör ve ölçü aletleri|Generators, compressors and measuring instruments
Kalıp panoları ve destek dikmeleri|Formwork panels and props
Kule vinç ve jeneratörler|Tower crane and generators
Vinç ve kaldırma araçları|Cranes and lifting gear
İş makineleri|Earthmoving machines
İş makineleri ve jeneratörler|Earthmoving machines and generators
İş makineleri ve vinçler|Earthmoving machines and cranes
Destek dikmesi, # adet|Props, # pieces
Kalıp panosu, # adet|Formwork panels, # pieces
Ölçüm seti|Measuring set
Gümrük ikinci kez uzatma vermedi.|Customs refused a second extension.
Vergisi ödendi, makineler ülkede kalıyor.|The duty was paid, the machines stay in the country.
İmece Dicle İş Ortaklığı|İmece Dicle Joint Venture
İmece Anka Medi İş Ortaklığı|İmece Anka Medi Joint Venture
İmece Volt Konsorsiyumu|İmece Volt Consortium
Firma yöneticileri on gün içinde görüşür, sonuç çıkmazsa hakem karar verir.|The heads of the firms meet within ten days; without a result an arbitrator decides.
Yönetim kurulu çoğunlukla karar verir, eşitlikte pilot ortağın oyu geçerlidir.|The board decides by majority; with equal votes that of the leading partner counts.
Proje müdürünün değişmesi, işverene karşı hak talebi, kredi kullanımı|Change of the project manager, a claim against the client, drawing on a loan
Taşeron değişikliği, kredi kullanımı|Change of a subcontractor, drawing on a loan
İki iş bölümünü birden etkileyen her değişiklik|Every change that touches both parts of the work
Kazıklar, ayaklar ve çelik üst yapı|Piles, piers and steel superstructure
Yaklaşım dolguları, döşeme ve bağlantı yolları|Approach embankments, deck and access roads
Kaba iş, cephe ve genel koordinasyon|Structure, facade and overall coordination
İnce işler ve kule vinçler|Finishes and tower cranes
Mekanik tesisat ve medikal gaz|Mechanical installations and medical gas
İnşaat işleri, borulama ve montaj|Civil works, piping and erection
Elektrik, kumanda ve şalt sahası|Electrical, controls and switchyard
Kuruluş: şantiye binaları, avans teminatı ve ilk alımlar|Start: site buildings, advance guarantee and first purchases
Ortak giderler: ofis, kamp ve sigorta, #|Common costs: office, camp and insurance, #
Demir, maaş ve taşeron ödemeleri, #|Rebar, wages and subcontractors, #
Beton, akaryakıt ve maaşlar, #|Concrete, fuel and wages, #
Taşeron hakedişleri ve makine kiraları, #|Subcontractor bills and machine rent, #
Kazık makinesi ve vinç kirası, #|Rent of piling rig and crane, #
Proje yönetimi ve mühendislik kadrosu, #|Project management and engineering staff, #
Teminat mektuplarının komisyonu, #|Commission of the guarantee letters, #
Dalgıç ve saha kadrosu, #|Divers and site staff, #
Nehir ocağından agrega, #|Aggregate from the river quarry, #
Proje yönetimi ve satın alma kadrosu, #|Project management and purchasing staff, #
Kule vinç ve kalıp seti kirası, #|Rent of tower crane and formwork set, #
Mekanik tasarım ekibi, #|Mechanical design team, #
Ortak şantiye ofisi ve kampın işletmesi, #|Running the shared site office and camp, #
Elektrik koordinasyon ekibi, #|Electrical coordination team, #
Nehir ayakları için ikinci kazık makinesi|Second piling rig for the river piers
Tek makineyle kazıklar bahar taşkınından önce bitmiyor.|With one rig the piles are not finished before the spring flood.
Çelik kiriş siparişinin verilmesi|Placing the order for the steel girders
Fabrikanın sırası ay sonunda doluyor, sonraki yer üç ay sonra.|The mill is booked out at the end of the month, the next slot is three months later.
MR odasının büyütülmesi|Larger room for the MRI scanner
Cihaz üreticisi daha geniş bir kapı ve ek kurşun istiyor.|The maker of the scanner asks for a wider door and more lead.
Cephe malzemesinin değişmesi|Another facade material
Onaylı malzeme sekiz ay sonra gelecek, eşdeğeri stokta var.|The approved material comes in eight months, an equal one is in stock.
Klima santrallerinin üreticisi|Maker of the air handling units
İki teklif var, ucuz olan altı hafta geç teslim ediyor.|There are two offers; the cheaper one delivers six weeks later.
Kablo kanallarının iş sınırı|Who builds the cable trenches
Kanalları kimin yapacağı iki iş bölümünde de yazmıyor.|Neither part of the work says who builds the trenches.
Ortak devreye alma ekibinin kurulması|One commissioning team for both partners
Testler için tek ekip çalışacak, masraf paylara göre bölünecek.|One team does the tests, the cost is split by the shares.
Kampın büyütülmesi|Larger camp
Elektrik montajı için yüz yirmi kişi daha geliyor.|A hundred and twenty more people come for the electrical work.
İşverenden süre uzatımı istenmesi|Asking the client for more time
Ödemeler gecikiyor, ihbar süresi işliyor.|Payments are late and the notice period is running.
Yeni kalıp taşeronu|New formwork subcontractor
Mevcut taşeron söz verdiği ekip sayısını tutturamıyor.|The present one does not bring the crews it promised.
Şantiye müdürünün değişmesi|Change of the site manager
Bugünkü müdür ay sonunda ayrılıyor.|The present manager leaves at the end of the month.
İkinci vardiyaya geçilmesi|Going to a second shift
Kaba iş üç hafta geride, gece vardiyası farkı kapatır.|The structure is three weeks behind; a night shift makes up for it.
Bankadan doksan günlük kredi|Bank loan for ninety days
İşveren ödemesi gelene kadar maaşlar için gerekli.|Needed for the wages until the client pays.
Tasarım değişikliği için ortak fiyat|Joint price for the design change
İşveren cevabı on beş gün içinde bekliyor.|The client wants the answer within fifteen days.
Fiyat yüksek, iki teklif daha alınsın.|The price is high, get two more offers.
Bu iş bizim payımıza düşmüyor.|This is not in our part of the work.
Önce işverenin yazılı onayı gelsin.|First the written approval of the client.
Firma yöneticileri görüştü, masraf paylara göre bölünecek.|The heads of the firms talked; the cost is split by the shares.
Teklif yenilenecek, konu yeniden sorulacak.|The offer will be renewed and the question asked again.
Şantiye sigortası (Berlin)|Site insurance (Berlin)
Şantiye sigortası (Volgograd)|Site insurance (Volgograd)
Şantiyedeki her hasarı kendimiz öderiz|We pay for every damage on site ourselves
Belediye şantiyeyi durdurur|The city stops the site
İşveren sahaya giriş izni vermez|The client does not let us onto the site
Banka hakediş ödemesini durdurur|The bank stops paying the progress bills
Örnek Sigorta hasar hattı, # # # #|Örnek Sigorta, claims line, # # # #
Acente: Körfez Örnek, # # # #|Agent: Körfez Örnek, # # # #
Fırat Örnek, Erbil bürosu|Fırat Örnek, Erbil office
Örnek Sigorta mühendislik hasarları, # # # #|Örnek Sigorta, engineering claims, # # # #
Volga Örnek, Kazan bürosu|Volga Örnek, Kazan office
Volga Örnek, Volgograd bürosu|Volga Örnek, Volgograd office
Körfez Örnek nakliyat hasarları, # # # #|Körfez Örnek, cargo claims, # # # #
Örnek Sigorta makine hasarları, # # # #|Örnek Sigorta, machinery claims, # # # #
Örnek Sigorta sorumluluk hasarları, # # # #|Örnek Sigorta, liability claims, # # # #
Körfez Örnek sorumluluk hasarları, # # # #|Körfez Örnek, liability claims, # # # #
Ekskavatörün bomu ayak kalıbına çarptı, iki pano ve bir dikme eğildi.|The boom of the excavator hit the pier formwork; two panels and a prop are bent.
Ayak kalıbı|Pier formwork
Rüzgârda iskele örtüsü koptu, cephe kaplamasının bir bölümü çizildi.|The wind tore the scaffold sheeting and part of the cladding is scratched.
Kuzey cephesi|North facade
Döküm sırasında kalıp açıldı, döşemenin bir gözü yeniden dökülecek.|The formwork opened during the pour; one bay of the slab has to be poured again.
# kat döşemesi|Slab of floor #
Gece yağan yağmurda kablo odasına su girdi, pano ve kablo tavaları ıslandı.|Rain got into the cable room at night; a panel and cable trays are wet.
Bodrum kat, kablo odası|Basement, cable room
Sel kazı çukurunu doldurdu, pompalar ve hazır donatı zarar gördü.|A flood filled the excavation; pumps and prepared rebar are damaged.
Kazı çukuru|Excavation pit
Açık depodan iki makara bakır kablo çalındı, kilit kırılmış.|Two reels of copper cable were stolen from the open store, the lock is broken.
Açık depo sahası|Open storage yard
Jeneratörden yakıt ve iki akü çalındı.|Fuel and two batteries were stolen from the generator.
Yükleyici geri manevrada şevden kaydı, kepçe kolu ve radyatör hasarlı.|The loader slid off the slope while reversing; bucket arm and radiator are damaged.
Mobil vincin denge ayağı zemine battı, bom başka bir vince değdi.|An outrigger of the mobile crane sank in and the boom touched another crane.
Montaj sahası|Erection area
Kaynak kıvılcımından yalıtım malzemesi tutuştu, iki oda hasar gördü.|A welding spark set insulation on fire; two rooms are damaged.
# kat|Floor #
Vinçten düşen kalıp parçası park hâlindeki bir aracın camını kırdı.|A piece of formwork fell from the crane and broke the window of a parked car.
Şantiye girişinin karşısı|Opposite the site entrance
Kazıda komşu binanın su borusu kırıldı, bodrumunu su bastı.|The excavation broke a water pipe of the next building; its basement is flooded.
Komşu parsel|Neighbouring plot
Taşıma sırasında trafo sandığı devrildi, buşinglerden biri kırık.|The transformer crate fell over during transport; one of the bushings is broken.
Gümrük sahası|Customs yard
Konteynere su girmiş, kırk rulo membran kullanılamaz durumda.|Water got into the container; forty rolls of membrane cannot be used.
Liman sahası|Port yard
İşçi kalıp iskelesinden düştü, bileği kırık, kırk gün iş göremez raporu var.|A worker fell from the formwork scaffold; broken wrist, forty days off work.
Hasarın ve çevresinin fotoğrafları|Photos of the damage and its surroundings
Sahada imzalanmış olay tutanağı|Report of the event, signed on site
Hasarlı bölümün çizimi ya da metrajı|Drawing or measurement of the damaged part
O günün şantiye defteri|Site diary of the day
Makinenin ruhsatı|Licence of the machine
Operatör belgesi|Certificate of the operator
Servis raporu|Report of the service firm
Üzerine hasar notu düşülmüş taşıma belgesi|Transport document with the remark of the damage
Taşıyıcıya yazılı ihbar|Written notice to the carrier
Fatura ve çeki listesi|Invoice and packing list
Polis tutanağı|Police report
Çalınan malın stok kaydı|Stock record of the stolen goods
O günün meteoroloji raporu|Weather report of the day
Zarar görenin yazılı talebi|Written claim of the injured party
Zarar gören malın belgeleri|Papers of the damaged property
SGK iş kazası bildirimi|Accident notice to social security
Sağlık raporu|Medical report
İşçinin maaş bordroları|Payslips of the worker
Onarım teklifi ya da faturası|Repair offer or invoice
Bu hasarı karşılayan poliçe yok, onarımı biz yapıyoruz.|No policy pays for this damage, we do the repair ourselves.
Bizim üstlendiğimiz tutardan küçük.|Smaller than what we carry ourselves.
Bakım kayıtları eksik, hasar teminat dışı sayıldı.|The maintenance records are incomplete, so the damage is not covered.
Eksperin hesabına itiraz edildi, işçilik fiyatları düzeltildi.|We objected to the calculation of the expert; the labour prices were corrected.
Bakım kayıtları tamamlandı, Sigorta Tahkim Komisyonuna başvuruldu.|The maintenance records are complete now; the Insurance Arbitration Commission has the case.
Hukuk itirazın sonuç vermeyeceğini yazdı.|Legal wrote that an objection would not succeed.
İş göremezlik ödemesi sosyal güvenlikten karşılandı.|Social security paid for the days off work.
Yalnızca ambalaj hasarlı, mal sağlam.|Only the packaging is damaged, the goods are fine.
Açık faturaların listesi ve vade günleri gönderildi.|The list of open invoices with their due dates was sent.
Bütçe onayı gecikmiş, ödeme sonraki haftaya kaldı.|Their budget approval is late, the payment slipped to next week.
Fiyat farkı tablosuna itiraz ettiler, endeks hesabını yeniden istediler.|They object to the price adjustment table and want the index calculation again.
Hakediş ödemesi onaydan geçmiş, hazineden çıkması bekleniyor.|The progress payment is approved and waits to leave the treasury.
Kira için nakit sıkışıklığı var, parça parça ödeyecekler.|They are short of cash for the rent and will pay in parts.
Net gün vermediler, onayın kimde beklediği soruldu.|They gave no day; we asked who holds the approval.
Söz verilen gün para gelmedi, yeni gün istendi.|The money did not come on the promised day; we asked for a new one.
Sözleşmenin gecikme faizi maddesi hatırlatıldı, # gün süre verildi.|Reminded them of the late interest in the contract and gave them # days.
Ödeme emri imzaya gönderilmiş.|The payment order has gone for signature.
İhtarname noterden gönderildi, dosya avukatta.|A formal notice went out through the notary; the lawyer has the file.
Ödeme geldi, dosya kapandı|The payment came, the file is closed
Bankaya soruldu, dekont bekleniyor|Asked the bank, waiting for the receipt
Bizim kayıtta iki rakam yer değiştirmiş, fark düzeltildi|Two digits had changed places in our entry, the difference was corrected
Düzeltme · # · banka tutarı farklı|Correction · # · the bank has another amount
Satıcının fazla ödeme iadesi|Refund of a supplier who was paid too much
Teminat mektubu dönem komisyonu|Commission on the letters of guarantee
Faiz stopajı|Withholding tax on interest
Havale ve EFT masrafı|Transfer charges
Hesap işletim ücreti|Account maintenance fee
Vadesiz mevduat faizi|Interest on the current account
Konteynerler ve kalıp söküldü|Cabins and formwork were taken away
Son metraj iki tarafça imzalandı|Final measurement signed by both sides
İlişiksizlik yazısı geldi|The clearance letter has arrived
Beton yüzey tamirleri|Repairs of the concrete surface
Fiyat farkı endeksinin son iki ayı|Price index of the last two months
Temel altı fazla kazı ve dolgu|Extra excavation and fill under the foundation
Çizim gecikmesi yüzünden bekleyen ekip|Crew that waited for late drawings
Ortak ölçüm yapıldı, iki taraf bu tutarda anlaştı|Measured together, both sides agreed on this amount
Kesin hesap · #|Final account · #
Teminat kesintisinin iadesi|Return of the retention
Ekstre eşleşmesi geri alındı|Match with the statement taken back
Kasa ölçüsü siparişten # cm dar|Frame # cm narrower than ordered
Fan motoru çalışmıyor|Fan motor does not run
Gövdesi çatlak geldi|Arrived with a cracked body
Contası sızdırıyor|The gasket leaks
Kaplaması kabarmış|The veneer has blistered
Dikişi açık, kullanılamaz|Open seam, cannot be used
Kapağı ezik geldi|Arrived with a dented door
Yanlış model gönderilmiş|Wrong model sent
Kırık geldi|Arrived broken
Boyası bozuk|Damaged paint
Ölçüsü siparişe uymuyor|Size differs from the order
İade edilenin yerine gelen|In place of what was sent back
Aynı modelden sekiz yenisi yolda|Eight new ones of the same model are on their way
Satış sorumlusu dekontu bu hafta kesecek|Their sales manager writes the credit note this week
Depoda yeterli var, yenisi istenmedi|Enough in the store, no new ones asked for
Nakliye payını düştüler, kabul edildi|They kept a part for the transport, accepted
Ortak alım|Bought together
Ortak alım: yangın dolabı ve vana|Bought together: fire hose cabinets and valves
Ortak alım: yangın kapısı|Bought together: fire doors
Ortak alım: enerji ve data kablosu|Bought together: power and data cable
Ortak alım: baret, yelek ve bot|Bought together: helmets, vests and boots
Ortak alım: elektrot ve kesme diski|Bought together: electrodes and cutting discs
Ortak alım: alçıpan ve boya|Bought together: plasterboard and paint
Ortak alım: yangın dedektörü|Bought together: fire detectors
Ortak alım: emniyet kemeri ve söndürücü|Bought together: safety harnesses and extinguishers
Montajı biten hava kanalı|Installed air duct
Bağlanan donatı|Fixed reinforcement
Döşenen boru|Laid pipe
Taşeronun saha şefi|the subcontractor's site manager
Birlikte sayıldı, fark hakedişinden düşülecek|Counted together, the difference comes off his payment
Ölçüm payı içinde kaldı|Within the tolerance of the measurement
Projede olmayan ek donatı bağlandı, ölçüsü tutanakta|Extra reinforcement that is not on the drawing, measured in the minutes
Döşeme kalın döküldü, mastar kontrolü eksikti|The slab was poured too thick, the level was not checked
Kalıp açıldı, kelepçeler sıklaştırıldı|The formwork opened, more clamps were set
Zemin düzgün değildi, tesviye tekrar yapıldı|The ground was uneven, it was levelled again
İade #|Return #
Alacak dekontu #|Credit note #
Alacak dekontu · iade #|Credit note · return #
Flanş cıvatalarında eksik var.|Bolts are missing at the flange.
Geçiş yolunda malzeme istifi var.|Material is stacked on the walkway.
Platform korkuluğunda gevşek bağlantı var.|A joint of the platform railing is loose.
Sonraki saha turunda tekrar bakılsın.|Look again on the next site tour.
Taşerona bildirilip fotoğrafla teyit alınsın.|Tell the subcontractor and ask for a photo as proof.
İlgili ekip tarafından bir hafta içinde giderilsin.|To be put right by the crew within a week.
Tedarikçi siparişi ve termini teyit etti.|The supplier confirmed the order and its date.
Sahamıza teslim edilen maldan %# fazla fatura edilmiş. Sipariş fiyatı geçerlidir.|#% more was invoiced than was delivered to our site. The order price applies.
# gün|# days
# People: plans of the day, papers and trainings, journeys home, man-days, documents to read (0168)
Rüzgâr # km/s üstüne çıkarsa kule vinç durur, demir ekibi yerde çalışır.|Above # km/h of wind the tower crane stops and the rebar crew works on the ground.
Sabah # kapı önünde toplanıyoruz, sonra herkes kendi yerine geçiyor.|We meet at the gate at #, then everybody goes to his place.
# ikinci yarı: yalnız kıdem tazminatı tavanı değişti, diğer değerler ilk yarıyla aynı.|Second half of #: only the ceiling of severance pay changed, the other values are those of the first half.
Sorumlu kişi doğrulamalı.|To be confirmed by the person in charge.
Öğleden sonra işveren temsilcisi sahayı gezecek, geçiş yolları açık kalsın.|The client's representative visits the site in the afternoon; keep the walkways clear.
Yük indirme ve taşıma|Unloading and hauling
Saha düzeni ve malzeme taşıma|Housekeeping and carrying material
Montaj işi|Installation work
Kapı defteriyle karşılaştırıldı, puantaj esas alındı|Compared with the gate book, the timesheet counts
Cumartesi gelen usta sayısı eksik yazılmış, yarısı kabul edildi|The craftsmen of the Saturdays were written too low, half of it was accepted
Şantiye eğitim odası|Training room on site
Meslek eğitim merkezi|Vocational training centre
Çalışma dairesi, Erbil|Labour office, Erbil
Göç idaresi, Kazan|Migration office, Kazan
Yabancılar dairesi, Frankfurt|Foreigners' office, Frankfurt
Yabancılar şubesi|Foreigners' office
Aile sebebiyle iki gün geç dönecek, haber verdi|Comes back two days late for family reasons, let us know
Ambarda çalışıyor, sahaya çıkmıyor|Works in the store, does not go on site
Şubatta emekli olacak, yerine gelen kişi belgeli|Retires in February, the successor has the certificate
İmza föyü iş başı konuşmasında toplandı|The signatures were collected at the toolbox talk
Kaldırma planı değişti: #. sayfadaki yeni yaklaşma mesafesine bakın.|The lifting plan changed: see the new safe distance on page #.
Sıcak çalışma için yangın nöbetçisi şartı eklendi.|A fire watch is now required for hot work.
Kat döşemesinde geçici destek sırası değişti.|The order of the temporary props under the slab changed.
Basınç testi öncesi kontrol listesi yenilendi.|The checklist before the pressure test was renewed.
# sonuna kadar kazanılan kıdem tazminatı|Severance earned until the end of #
Kıdem tazminatı karşılığı|Provision for severance pay
# Management: the projects in their own words, corrections that held, meters, subscriptions, the lowest price (0169)
Bitiş # gün kaydı.|The end moved by # days.
Kritik işte ilerleme yavaş; ikinci ekip gelecek hafta başlıyor.|The critical work is slow; a second crew starts next week.
Malzeme geç geldi, montaj sırası değiştirildi.|Material came late, the order of installation was changed.
Hava yüzünden dış işler durdu, iç işler öne alındı.|The weather stopped the outside work, inside work was moved forward.
Maliyet tahmini yüzde # arttı.|The cost forecast rose by # percent.
Maliyet tahmini yüzde # azaldı.|The cost forecast fell by # percent.
Artışın çoğu tek bir iş kaleminden geliyor; taşeron fiyatı yeniden görüşülüyor.|Most of it comes from one single item; the subcontractor's price is being talked over again.
Demir ve beton beklenenden pahalı bağlandı.|Rebar and concrete were bought dearer than expected.
Vinç kirası uzadı, ay sonunda yeniden bakacağız.|The crane stays on hire longer; we look at it again at the end of the month.
Bir bölümünü işverenden ek iş olarak istiyoruz.|We claim a part of it from the client as extra work.
Kalan alımlar bütçenin altında bağlandı.|The remaining purchases were closed below the budget.
İki taşeronla indirim üzerinde anlaşıldı.|Two subcontractors agreed to a discount.
Uzun kazıkları işveren onayladı, bitiş # gün kaydı.|The client approved the longer piles, the end moved by # days.
Yeni bitiş tarihi #.|The new end is #.
Sel zararı için verdiğimiz talebe hâlâ yanıt gelmedi.|Our claim for the flood damage is still unanswered.
Zemin iyileştirme ek işi onaylandı, bitiş # gün kaydı.|The extra soil improvement is approved, the end moved by # days.
Kış boyunca yalnız iyileştirme ve sanat yapıları sürecek.|Through the winter only soil improvement and structures go on.
Cephe panelleri iki hafta geç geliyor, bitiş # gün kaydı.|The façade panels come two weeks late, the end moved by # days.
İç sıvayı öne aldık, bu # günü şubatta geri alabiliriz.|We moved the inside plaster forward and can win these # days back in February.
Ameliyathane tavanlarında tasarım değişti, bitiş # gün kaydı.|The design of the operating-theatre ceilings changed, the end moved by # days.
Yeni çizimler onaylandı, sipariş verildi.|The new drawings are approved and the order is placed.
Türbin ilk nehir seferine yetişmiyor, bitiş # gün kaydı.|The turbine misses the first river voyage, the end moved by # days.
Kara yolu için teklif istedik, karar ocak ayında.|We asked for offers by road, the decision comes in January.
Program yerinde.|The programme holds.
İşverenin aralık ödemesi ocağa kalabilir.|The client's December payment may slip to January.
Maliyet tahmini # milyon TL düştü, kablo alımı bütçenin altında bağlandı.|The cost forecast fell by # million TRY, the cables were bought below the budget.
Kolon aksı tolerans dışında|Column axis out of tolerance
Kalıp, aks ölçülmeden kapatıldı.|The formwork was closed before the axis was measured.
Kolon yüzeyi düzeltildi; kalıp kapanmadan önce aks ölçümü forma eklendi.|The column face was corrected; measuring the axis before closing was added to the form.
Betonda soğuk derz oluştu|Cold joint in the concrete
Döküme ara verildi, vibrasyon yetersiz kaldı.|The pour was interrupted and vibrated too little.
Derz açılıp onarıldı; döküm ekibine vibrasyon eğitimi verildi.|The joint was opened and repaired; the pouring crew was trained in vibrating.
Duvar eski revizyona göre örüldü|Wall built to an old revision
Yeni revizyon sahaya ulaşmamış.|The new revision had not reached the site.
Duvar söküldü; sahadaki eski paftalar toplandı.|The wall was taken down; the old prints on site were collected.
Çimento torbaları nem aldı|Cement bags became damp
Malzeme açıkta istiflendi.|The material was stacked in the open.
Nem alan torbalar ayrıldı; palet ve örtü düzeni kuruldu.|The damp bags were set aside; pallets and covers are in use now.
Donatı, muayene edilmeden kapatıldı|Rebar covered before the inspection
Muayene talebi geç açıldı.|The inspection was asked for too late.
Bir yüz açılıp muayene yapıldı; kalıp kapama için imza şartı kondu.|One face was opened and inspected; closing the formwork now needs a signature.
Boru askı aralıkları projeden fazla|Pipe hangers further apart than designed
Ekip askı tablosuna bakmadan çalıştı.|The crew worked without looking at the hanger table.
Eksik askılar eklendi; ekiple talimatın üzerinden geçildi.|The missing hangers were added; the instruction was gone through with the crew.
Su yalıtımında bindirme boyu yetersiz|Overlap of the waterproofing too short
Yöntem bildirisinde bindirme ölçüsü yoktu.|The method statement did not give the overlap.
Bindirmeler yenilendi; ölçü yöntem bildirisine eklendi.|The overlaps were redone; the measure was added to the method statement.
Tork anahtarının kalibrasyon süresi geçmiş|Calibration of the torque wrench had run out
Kalibrasyon takvimi izlenmedi.|Nobody followed the calibration calendar.
Cıvatalar yeniden sıkıldı; aletin belgesine depodan çıkarken bakılıyor.|The bolts were tightened again; the papers of the tool are checked when it leaves the store.
Kabulde uygunsuz malzeme|Nonconforming material at receipt
Parti, tedarikçide kontrol edilmeden yola çıkmış.|The lot left the supplier without a check.
Reddedilen bölüm iade edildi; tedarikçi sevkten önce kontrol raporu gönderecek.|The rejected part was returned; the supplier sends an inspection report before shipping.
Ölçüm ve fotoğraflar kayda alındı.|Measurements and photos are on record.
Alan işaretlendi, devam eden imalat durduruldu.|The area was marked and the work there stopped.
Düzeltme sahada yerinde doğrulandı.|The correction was verified on site.
Aynı hata # kez daha görüldü.|The same fault was seen again (#×).
Ekip değişti, kontrol günlük yapılacak.|The crew has changed, the check becomes daily.
Tekrar eden kayıt başka bir işten; bu noktada hata görülmedi.|The later report is from other work; here the fault was not seen again.
Son # kontrolde aynı hata görülmedi.|The last # checks did not show the fault again.
Sayaca ulaşılamadı, tahmin yazıldı.|The meter could not be reached, the number is estimated.
Sayaç arızalandı, yenisi takıldı.|The meter broke and was replaced.
Sayaç kuyusu buz tuttu, tahmin yazıldı.|The meter pit was frozen, the number is estimated.
Yatakhaneler|Dormitories
Kamp|Camp
Şebeke girişi|Grid connection
Şebeke girişi, trafo #|Grid connection, transformer #
Şebeke girişi, ana kamp|Grid connection, main camp
Şebeke girişi, sağ kıyı|Grid connection, right bank
Bölge elektrik idaresi|Regional electricity board
Bölge elektrik şebekesi|Regional power grid
Bölge su idaresi|Regional water board
Belediye su idaresi|Municipal water company
Bölge gaz şebekesi|Regional gas network
Şehir elektrik şebekesi|City power grid
Yemekhane ve mutfak|Canteen and kitchen
Ofis ve saha aydınlatması|Office and site lighting
Beton santrali ve demir atölyesi|Batching plant and rebar shop
Beton santrali ve demir sahası|Batching plant and rebar yard
Ön montaj ve kaynak atölyesi|Pre-assembly and welding shop
Kablo ve pano atölyesi|Cable and panel shop
Kuyu ve depo çıkışı|Well and tank outlet
Beton santrali|Batching plant
Ön montaj sahası|Pre-assembly yard
Ofis, laboratuvar ve atölye|Office, laboratory and workshop
Boru ve mekanik atölyesi|Pipe and mechanical shop
Aydınlatma montaj sahası|Lighting assembly yard
Şehir suyu, ana kamp|City water, main camp
Şehir suyu|City water
Kaynak atölyesi|Welding shop
Cephe montaj atölyesi|Façade assembly shop
Demir atölyesi|Rebar shop
Kamp ısıtması|Heating of the camp
Isıtılan montaj holü|Heated assembly hall
Şantiye ve demir atölyesi|Site and rebar shop
Kazık ve demir sahası|Pile and rebar yard
Mekanik atölyesi|Mechanical shop
Şantiye panoları|Site distribution boards
Nehir pompası ve arıtma çıkışı|River pump and treatment outlet
Kazık ve beton sahası|Pile and concrete yard
Ofis ve depo|Office and store
Demir ve kalıp atölyesi|Rebar and formwork shop
Kalıp ve demir atölyesi|Formwork and rebar shop
Boru montaj atölyesi|Pipe assembly shop
Türbin holü ısıtması|Heating of the turbine hall
Şantiye trafosu|Site transformer
Kule vinçler|Tower cranes
Tesisat atölyesi|Plumbing shop
Kablo ve pano ekibi|Cable and panel crew
Beton kürü ve sıva|Concrete curing and plaster
Kanal ve boru atölyesi|Duct and pipe shop
Beton kürü ve harç|Concrete curing and mortar
Şantiye bağlantısı|Site connection
Kaba inşaat ekibi|Structural crew
Kuru duvar ekibi|Drywall crew
Ofis ve e-posta paketi|Office and e-mail package
E-posta, yazı, tablo ve dosya paylaşımı|E-mail, documents, sheets and shared files
Çizim programı|Drawing program
Mimari ve statik çizimler|Architectural and structural drawings
Fiyat, üç yıllık sözleşmenin ikinci yılı.|Price of the second year of a three-year contract.
Bina modelleme programı|Building modelling program
Üç boyutlu model ve çakışma kontrolü|Building model and clash detection
Planlama programı|Planning program
İş programları|Work programmes
PDF inceleme ve işaretleme|PDF review and mark-up
Çizim ve belge üzerine not|Notes on drawings and documents
Metraj ve keşif programı|Quantity and estimating program
İhale metrajı ve birim fiyat|Tender quantities and unit prices
Görüntülü toplantı|Video meetings
Şantiyelerle toplantı|Meetings with the sites
Bulut yedekleme|Cloud backup
Sunucuların ve belgelerin yedeği|Backup of servers and documents
Uzaktan destek|Remote support
Şantiyedeki bilgisayarlara uzaktan yardım|Remote help for the computers on site
Şifre kasası|Password safe
Ortak hesapların şifreleri|Passwords of shared accounts
Drone harita işleme|Drone mapping
Şantiye fotoğraflarından harita ve hacim|Maps and volumes from site photos
Kendiliğinden yenilenmiyor, yeniden satın almak gerekiyor.|It does not renew itself, it has to be bought again.
Yapı analiz programı|Structural analysis program
Statik hesaplar|Structural calculations
Bütün merkez kullanıyor.|The whole head office uses it.
Yeni başlayanlar için # lisans eklendi.|# seats were added for new people.
Hastane projesinin modeli sürüyor.|The model of the hospital project is still in work.
Kapanan iki projenin lisansları bırakıldı.|The seats of the two closed projects were given up.
Şantiyelerle haftalık toplantılar bununla yapılıyor.|The weekly meetings with the sites run on it.
Otoyol ve köprü projeleri için yeniden alındı.|Bought again for the motorway and the bridge.
Altı lisans aylardır boş duruyor.|Six seats have been empty for months.
Kullanılmayan lisanslar için ödeme yapmayalım.|Let us not pay for seats nobody uses.
Lisansların çoğu kullanılıyor.|Most of the seats are used.
Her gün kullanılıyor.|It is used every day.
Pay, iki bloğun inşaat alanına göre: #.|Share by the floor area of the two blocks: #.
Arsa projenin maliyetinde.|The land is in the project's cost.
Bitmiş bina: maliyet kesin hesaptan alındı.|Finished building: the cost comes from the final account.
Merhaba, eşdeğer marka teklif edebilir miyiz? Teknik föyünü ekleriz.|Hello, may we quote an equivalent brand? We will attach its data sheet.
Teslim yeri şantiye mi, merkez ambar mı?|Is the place of delivery the site or the central warehouse?
Kısmi sevkiyatla ilk parti üç haftada çıkar. Uygun mudur?|With partial shipments the first lot leaves in three weeks. Would that suit you?
Ödeme vadesi fatura tarihinden mi başlıyor?|Does the payment term start on the invoice date?
Fiyatlara test ve sertifika bedeli dahil mi?|Should the prices include tests and certificates?
Miktar artarsa birim fiyat aynı mı kalsın?|Should the unit price stay the same if the quantity grows?
Ambalaj deniz taşımasına uygun mu olacak?|Does the packing have to be fit for sea transport?
Teklifimizi bugün gün sonunda göndereceğiz.|We will send our quote by the end of the day.
Merhaba, edebilirsiniz. Teknik föyü ve sertifikayı teklifle birlikte gönderin lütfen.|Hello, you may. Please send the data sheet and the certificate with the quote.
Şantiye teslim. Boşaltma bize ait.|Delivered to site. We do the unloading.
Uygundur. İlk partinin tarihini teklife yazın lütfen.|That suits us. Please write the date of the first lot in the quote.
Evet, fatura tarihinden başlıyor.|Yes, it starts on the invoice date.
Dahil verin lütfen. Malzeme sertifikası da istiyoruz.|Please include them. We also need the material certificate.
Yüzde on artışa kadar aynı kalacak şekilde verin lütfen.|Please quote so that it stays the same up to ten per cent more.
Karayolu ambalajı yeterli. Yağmurdan koruyun lütfen.|Packing for road transport is enough. Please protect it from rain.
Teşekkürler, bekliyoruz.|Thank you, we look forward to it.
İhaledeki en iyi fiyat, teknik olarak uygun.|Best price of the auction, technically acceptable.
İhalede başka bir firma daha iyi fiyat verdi.|Another firm gave a better price in the auction.
Teklif birimi|Quotation desk
Fatura tarihinden # gün|# days from the invoice date
`;

const CATEGORIES: [string, string][] = [
  ['İSG Ekipman', 'HSE equipment'], ['HVAC ve Mekanik Ekipman', 'HVAC and mechanical equipment'], ['Kalıp ve İskele', 'Formwork and scaffolding'],
  ['İnce İşler', 'Finishing works'], ['Demir Çelik', 'Iron and steel'], ['Duvar ve Yalıtım', 'Masonry and insulation'], ['Trafo ve Jeneratör', 'Transformer and generator'],
  ['Kablo ve Pano', 'Cable and panel'], ['Hırdavat ve El Aleti', 'Hardware and hand tools'], ['Cephe ve Doğrama', 'Facade and joinery'],
  ['Hazır Beton ve Çimento', 'Ready-mix concrete and cement'], ['Sıhhi Tesisat', 'Plumbing'], ['Zayıf Akım', 'Low current'], ['Akaryakıt ve Sarf', 'Fuel and consumables'],
  ['Asansör ve Yürüyen Merdiven', 'Lift and escalator'], ['Hafriyat ve Zemin', 'Earthworks and ground'],
];
const CARGO: Record<string, string> = {
  'Yalıtım': 'insulation', 'Çelik Konstrüksiyon': 'steel structure', 'Enstrümantasyon': 'instrumentation', 'Döner Ekipman': 'rotating equipment', 'Borulama': 'piping',
  'Geçici Tesis ve Kamp': 'temporary facilities and camp', 'Kablo ve Tava': 'cable and tray', 'Sabit Mekanik Ekipman': 'static mechanical equipment',
  'Elektrik Dağıtım': 'electrical distribution', 'Betonarme': 'reinforced concrete', 'Yol Üstyapı': 'road pavement',
};
const AREAS: Record<string, string> = { 'A blok': 'Block A', 'B blok': 'Block B', 'Ana yapı': 'Main building', 'Teknik bina': 'Technical building', 'Açık saha': 'Outdoor area', 'Bağlantı yolu': 'Access road' };
const DISCIPLINES: Record<string, string> = { mimari: 'architectural', statik: 'structural', mekanik: 'mechanical', elektrik: 'electrical', boru: 'piping', 'enstrüman': 'instrumentation', hvac: 'HVAC', 'yangın': 'fire' };
const DOCTYPES: Record<string, string> = { 'yerleşim planı': 'layout plan', 'detay çizimi': 'detail drawing', 'yöntem açıklaması': 'method statement', 'teknik şartnamesi': 'specification', 'malzeme listesi': 'material list', 'hesap raporu': 'calculation report' };
const CHORES: Record<string, string> = {
  'teknik föyünü incele': 'Review the data sheet: fire pump', 'ölçülerini teyit et': 'Confirm the lift shaft dimensions', 'çakışmasını çöz': 'Resolve the mechanical shaft clash',
  'güzergahını güncelle': 'Update the cable tray route', 'kalıp çizimlerini onaya gönder': 'Send the wall formwork drawings for approval', 'ek sondaj talebini değerlendir': 'Assess the request for extra boreholes',
  'paftalarını derle': 'Compile the as-built drawings', 'donatı metrajını revize et': 'Revise the raft rebar take-off', 'kaldırma planını revize et': 'Revise the crane lifting plan',
  'havalandırma hesabını yap': 'Calculate the transformer room ventilation', 'döküm planını hazırla': 'Prepare the concrete pour plan', 'ankraj hesabını kontrol et': 'Check the facade anchor calculation',
};
// Who signed or gave an instruction: "Colin Marsh, baş müşavir mühendis".
const ROLES: Record<string, string> = {
  'baş müşavir mühendis': 'chief consulting engineer', 'müşavir şefi': 'chief consultant', 'saha müşaviri': 'site consultant', 'teknik müşavir': 'technical consultant',
  'mimari müşavir': 'architectural consultant', 'mekanik müşavir': 'mechanical consultant', 'kontrol amiri': 'head of supervision', 'yapı denetim şefi': 'building control manager',
  'yatırım müdürü': 'investment manager', 'işletme müdürü': 'operations manager', 'işveren temsilcisi': "client's representative", 'idare mühendisi': "authority's engineer",
  'sağlık yatırımları koordinatörü': 'health investments coordinator', 'şantiye şefi': 'site manager',
};
// Trades on extra work tickets. Job titles of people stay Turkish everywhere else, so these are not general phrases.
const TRADES: Record<string, string> = {
  'Alçıpan ustası': 'Drywall fitter', Betoncu: 'Concrete worker', 'Boru montajcısı': 'Pipe fitter', 'Boyacı': 'Painter', Demirci: 'Rebar fixer', 'Doğramacı': 'Joiner', 'Duvarcı': 'Bricklayer',
  'Düz işçi': 'Labourer', 'Elektrikçi': 'Electrician', 'Kalıpçı': 'Formwork carpenter', 'Kanal montajcısı': 'Duct fitter', 'Kaynakçı': 'Welder', 'Mobilya ustası': 'Furniture fitter',
  'Montajcı': 'Fitter', 'Tesisatçı': 'Plumber', 'Çelik montajcısı': 'Steel erector', 'İskeleci': 'Scaffolder',
};
// Equipment classes: "Dozer 3" is a fleet record.
const EQUIPMENT = new Set(('Beton pompası|Damperli kamyon|Dozer|Ekskavatör|El aleti / küçük ekipman|Greyder|Hafif ticari araç|Işık kulesi|Jeneratör|Kaynak makinesi|Kompresör|Kule vinç|Mobil vinç|'
  + 'Ölçüm cihazı (kalibrasyonlu)|Personel platformu (MEWP)|Silindir|Telehandler|Yükleyici (loader / beko)').split('|'));
const CHORE_SUBJECTS = ['Yangın pompası', 'Asansör kuyu', 'Mekanik şaft', 'Kablo tavası', 'Perde', 'Zemin etüdü', 'As-built', 'Radye temel', 'Vinç', 'Trafo odası', 'Beton', 'Cephe'];

/** Numbers, codes and dates of a text, and the text with "#" in their place. */
function shape(s: string): [string, string[]] {
  const found: string[] = [];
  const key = s.replace(/[^\s()[\]:;,"'“”’]*\d(?:[^\s()[\]:;,"'“”’]|[.,:](?=\d))*/g, (m) => {
    const end = /[.!?…]+$/.exec(m)?.[0] ?? '';
    const body = m.slice(0, m.length - end.length);
    // "%10" → "%#", "Ø25" → "Ø#", "#26" → "#": the percent and diameter signs stay in the key.
    const keep = /^[%Ø]/.exec(body)?.[0] ?? '';
    const unit = /(°C|³)$/.exec(body)?.[0] ?? '';
    found.push(body.slice(keep.length, body.length - (unit === '°C' ? 2 : 0)));
    return keep + '#' + (unit === '°C' ? unit : '') + end;
  });
  return [key, found];
}
/** A Turkish figure inside an English sentence: 11,8 → 11.8 and 2.500 → 2,500. Dates, codes and section numbers stay. */
const figure = (v: string) => (/^(\d+,\d{1,2}|[1-9]\d{0,2}(\.\d{3})+(,\d{1,2})?)$/.test(v) ? v.replace(/[.,]/g, (c) => (c === ',' ? '.' : ',')) : v);
const table = new Map<string, string>();
for (const line of PHRASES.split('\n')) {
  const at = line.indexOf('|');
  if (at > 0) table.set(shape(line.slice(0, at))[0], shape(line.slice(at + 1))[0]);
}
for (const [tr, en] of CATEGORIES) {
  table.set(`${tr} siparişi`, `${en} order`);
  table.set(`${tr} talebi`, `${en} request`);
  table.set(shape(`${tr} teklif talebi 1`)[0], `${en} quote request #`);
}

const lowerFirst = (s: string) => (/^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);
const upperFirst = (s: string) => s[0].toUpperCase() + s.slice(1);
// "İ" lower-cases to "i̇" in some of the stored sentences, so both sides are compared without the dot.
const lower = (s: string) => s.replace(/İ/g, 'i').toLowerCase().replace(/i̇/g, 'i');
const subjects = new Map([...table].map(([k, v]) => [lower(k), v]));
const role = (s: string) => { const r = ROLES[lower(s)]; return r && /^\p{Lu}/u.test(s) ? upperFirst(r) : r; };

type Tr = (s: string) => string | undefined;
const both = (t: Tr, a: string, b: string, make: (a: string, b: string) => string) => {
  const x = t(a), y = t(b);
  return x === undefined || y === undefined ? undefined : make(x, y);
};
const one = (t: Tr, a: string, make: (a: string) => string) => {
  const x = t(a);
  return x === undefined ? undefined : make(x);
};
// Rules for the composed sentences. A rule that cannot recognise a part gives nothing: no half translations.
const RULES: [RegExp, (m: RegExpExecArray, t: Tr) => string | undefined][] = [
  [/^([\p{L} .-]+), ([\p{L} ]+)$/u, (m) => { const r = role(m[2]); return r && `${m[1]}, ${r}`; }],
  // Notifications: the beginning is already English, the title of the record follows.
  [/^((?:[A-Z][A-Za-z\d ,]* )?(?:is late|is today|is due today|are late|in \d+ days|passed|expired|expiring|failed|again|now|soon|needed|found|down|out|for|from you|for you|for it|for material|to you|it|site|missing|approval|came)|Reminder|Overdue|Accepted|Interface): (.+)$/, (m, t) => one(t, m[2], (a) => `${m[1]}: ${a}`)],
  // The note on a certificate from a training: the trainer keeps his name, the place is translated.
  [/^([\p{L} .-]+) · Şantiye eğitim odası$/u, (m, t) => `${t(m[1]) ?? m[1]} · Training room on site`],
  [/^(.+) meets on (\d\d\.\d\d\.\d{4})$/, (m, t) => one(t, m[1], (a) => `${a} meets on ${m[2]}`)],
  [/^(EW-\S+) · (.+)$/, (m, t) => { const all = m[2].split(', ').map((x) => TRADES[x] ?? t(x)); return all.some((x) => !x) ? undefined : `${m[1]} · ${all.join(', ')}`; }],
  [/^([A-F]) blok (.+)$/, (m, t) => one(t, m[2], (a) => `Block ${m[1]} ${lowerFirst(a)}`)],
  [/^(.+) devam etti; (.+) için hazırlık yapıldı\.$/, (m, t) => both(t, m[1], m[2], (a, b) => `${a} continued; preparations were made for ${lowerFirst(b)}.`)],
  [/^(.+?) ve (?=\p{Lu})(.+)\.$/u, (m, t) => both(t, m[1], m[2], (a, b) => `${a} and ${lowerFirst(b)}.`)],
  [/^Sahada (\d+) kişi çalıştı\.$/, (m) => `${m[1]} people worked on site.`],
  [/^Muayenede "(.+)" kalemi şartnameye uygun bulunmadı; ölçüm ve fotoğraflar kayda alındı\.$/, (m, t) => one(t, m[1], (a) => `At inspection the item "${a}" did not meet the specification; measurements and photos were recorded.`)],
  [/^(.+) için saha muayenesi; ilgili çizim ve form ekindedir\.$/, (m, t) => one(t, m[1], (a) => `Site inspection for ${lowerFirst(a)}; the drawing and form are attached.`)],
  [/^Sayın ilgili, (.+) konusu ekte ve aşağıda özetlenmiştir\.$/, (m) => { const x = subjects.get(lower(m[1])); return x && `Dear Sir/Madam, "${x}" is summarised in the attachment and below.`; }],
  [/^Değerlendirmenizi rica ederiz\.$/, () => 'We kindly ask for your review.'],
  [/^(.+) konusunda sorumlu birim durum bildirecek ve kanıt paylaşacak\.$/, (m, t) => one(t, m[1], (a) => `${a}: the responsible department will report status and share evidence.`)],
  [/^(Tedarikçi veri paketi|Doküman iletimi): (.+)$/, (m, t) => one(t, m[2], (a) => `${m[1].startsWith('D') ? 'Document transmittal' : 'Vendor data package'}: ${a}`)],
  [/^(\S+) numaralı belge ektedir\.$/, (m) => `Document ${m[1]} is attached.`],
  [/^(Cevap|Kontrol|Kanıt|Gecikme): (.+)$/, (m, t) => one(t, m[2], (a) => `${({ Cevap: 'Re', Kontrol: 'Check', 'Kanıt': 'Evidence', Gecikme: 'Delay' } as Record<string, string>)[m[1]]}: ${a}`)],
  [/^Gecikti: (\S+)$/, (m) => `Overdue: ${m[1]}`],
  [/^Yarın termin: (\S+)$/, (m) => `Due tomorrow: ${m[1]}`],
  [/^(\d+) gündür güncellenmedi: (\S+)$/, (m) => `Not updated for ${m[1]} days: ${m[2]}`],
  [/^termin (\d{4}-\d\d-\d\d)$/, (m) => `due ${m[1]}`],
  [/^due (\d{4}-\d\d-\d\d)$/, (m) => m[0]],
  [/^(.+) incelemesi$/, (m, t) => one(t, m[1], (a) => `Review of ${a}`)],
  [/^(A blok|B blok|Ana yapı|Teknik bina|Açık saha|Bağlantı yolu) (\S+) (.+?) (\d+)$/, (m) => DISCIPLINES[m[2]] && DOCTYPES[m[3]] ? `${AREAS[m[1]]} ${DISCIPLINES[m[2]]} ${DOCTYPES[m[3]]} ${m[4]}` : undefined],
  [/^(.+) periyodik bakım$/, (m, t) => one(t, m[1], (a) => `${a} periodic maintenance`)],
  [/^(.+) yıllık genel bakım$/, (m, t) => one(t, m[1], (a) => `${a} annual overhaul`)],
  [/^(.+) (\d+) kiralama$/, (m, t) => one(t, m[1], (a) => `${a} ${m[2]} rental`)],
  [/^(.+) (\d+)$/, (m, t) => (/^[^·:]+$/.test(m[1]) && EQUIPMENT.has(m[1]) ? one(t, m[1], (a) => `${a} ${m[2]}`) : undefined)],
  [/^İş programında ilgili aktivite: (.+) montajı; ROS (\S+)\.$/, (m) => CARGO[m[1]] && `Related activity in the programme: ${CARGO[m[1]]} installation; ROS ${m[2]}.`],
  [/^Taşıyıcı (.+) ile haftalık sefer planı teyit edildi\.$/, (m) => `Weekly trip plan confirmed with carrier ${m[1].replace(/\.$/, '')}.`],
  [/^PO teslim şartı (.+); sigorta tedarikçide değil, bizim poliçede\.$/, (m) => `PO delivery term ${m[1].replace('Şantiye', 'Site')}; insurance is on our policy, not the supplier's.`],
  [/^Yakıt alındı: (\d+) L, (.+)\.$/, (m) => `Fuelled: ${m[1]} L, ${place(m[2])}.`],
  [/^Gece dinlenmesi, (.+) TIR parkı\.$/, (m) => `Night rest, ${place(m[1])} truck park.`],
  [/^Yükleme rampasındayız \((.+)\), tahmini çıkış (\S+?)\.$/, (m) => `We are at the loading ramp (${place(m[1])}), estimated departure ${m[2]}.`],
  [/^(.+ Sınır Kapısı): röntgen taramasına alındık\.$/, (m) => `${place(m[1])}: taken for X-ray scanning.`],
  [/^(.+ Sınır Kapısı) gümrüğünde evrak kontrolü sürüyor\.$/, (m) => `Document check in progress at ${place(m[1])} customs.`],
  [/^(.+ Sınır Kapısı): gümrük beyannamesi takibi$/, (m) => `${place(m[1])}: follow up the customs declaration`],
  [/^(.+) araç telematiği$/, (m) => `${m[1]} vehicle telematics`],
  [/^(.+) \(([^()]+)\)$/, (m, t) => {
    const subject = CHORE_SUBJECTS.find((s) => m[1].startsWith(s));
    const chore = subject && Object.keys(CHORES).find((c) => m[1].endsWith(c));
    const at = t(m[2]);
    return chore && at !== undefined ? `${CHORES[chore]} (${at})` : undefined;
  }],
  [/^(.+); (önlemler risk değerlendirmesine göre alınacaktır\.)$/, (m, t) => both(t, m[1], m[2], (a, b) => `${a}; ${b}`)],
  [/^(.+) risk değerlendirmesi$/, (m, t) => one(t, m[1], (a) => `${a} risk assessment`)],
  [/^([A-Z]{2,4}) panosu$/, (m) => `${m[1]} board`],
  [/^(\S+) teslim$/, (m) => `${m[1]} delivery`],
  [/^(.+ → .+)$/, (m) => (/ şantiye$|\(feribot\)/.test(m[1]) ? m[1].replace(/ şantiye$/, ' site').replace(/\(feribot\)/g, '(ferry)') : undefined)],
  [/^(.+) · şoför uygulaması$/, (m) => `${m[1]} · driver app`],
  [/^AirTag · (.+)$/, (m, t) => one(t, m[1], (a) => `AirTag · ${a}`)],
  [/^Açık MR, RFQ, PO ve geciken teslimler\. Yönetime Cuma (.+)'[ae] kadar\.$/, (m) => `Open MRs, RFQs, POs and late deliveries. To management by Friday ${m[1]}.`],
  [/^Walk-down: (.+)$/, (m) => (m[1] === 'B blok ıslak hacim su yalıtımı' ? 'Walk-down: Block B wet area waterproofing' : undefined)],
  // Written by the database when something is undone, refused or returned; what a person typed after the colon stays.
  [/^(.+) (\d{4}(?:-\d\d)?) (ödemesi geri alındı|geri alındı|ödemesi|mahsubu)$/, (m, t) => one(t, m[1], (a) => `${a} ${m[2]} ${({ 'ödemesi geri alındı': 'payment undone', 'geri alındı': 'undone', 'ödemesi': 'payment', mahsubu: 'offset' } as Record<string, string>)[m[3]]}`)],
  [/^(Çek|Senet) (\S+) (karşılıksız çıktı|iade edildi): (.+)$/, (m, t) => `${m[1] === 'Çek' ? 'Cheque' : 'Promissory note'} ${m[2]} ${m[3] === 'iade edildi' ? 'returned' : 'bounced'}: ${t(m[4]) ?? m[4]}`],
  [/^itiraz yazısı: ([^]+)$/, (m, t) => `objection letter: ${t(m[1]) ?? m[1]}`],
  [/^([^:"]+): ([^:]+)$/, (m, t) => both(t, m[1], m[2], (a, b) => `${a}: ${b}`)],
];
function place(s: string) {
  return s.replace(' Sınır Kapısı', ' Border Gate').replace(/ Sınır$/, ' Border').replace(/ Limanı/, ' Port').replace('Boğazı Feribotu', 'Strait Ferry').replace('Hazar Feribotu', 'Caspian Ferry');
}

const WIND: Record<string, string> = { Sakin: 'Calm', Hafif: 'Light', Orta: 'Moderate', Kuvvetli: 'Strong' };
/** Words that mean this only in one column: a role on a signature, a trade on an extra work ticket, the sky and the wind in a daily report. */
export const BY_COLUMN: Record<string, Tr> = {
  signer_role: role,
  what: (v) => TRADES[v],
  weather: (v) => (v === 'Kapalı' ? 'Overcast' : undefined), // elsewhere the same word means "closed"
  wind: (v) => WIND[v],
};

// Texts that are followed by a company or person name: the name is kept.
const BEFORE_NAME = /^(Alış faturası|Satış faturası|Taşeron hakedişi|Doğrudan maliyet|Ters kayıt|Fatura|fatura) |^(Ödeme|Tahsilat)$/;
const isCode = (s: string) => !/\p{L}{2}/u.test(shape(s)[0]) || /^[A-Z]{2,}[A-Z0-9 -]*$/.test(s);

/** `known` = the catalog words, so that they also work inside composed texts. Returns undefined when not fully recognised. */
export function demoTranslator(known: Map<string, string>): Tr {
  const t: Tr = (text) => {
    const s = text.trim();
    if (!s) return undefined;
    const exact = known.get(s);
    if (exact !== undefined) return exact;
    const [key, values] = shape(s);
    let hit = table.get(key), stop = '';
    if (hit === undefined && key.endsWith('.')) { hit = table.get(key.slice(0, -1)); stop = '.'; }
    if (hit !== undefined) {
      let i = 0;
      return hit.replace(/#/g, (mark) => { const v = values[i++]; return v === undefined ? mark : figure(v); }) + stop;
    }
    if (s.includes('\n')) {
      let missing = false;
      const lines = s.split('\n').map((line) => {
        if (!line.trim()) return line;
        const out = t(line);
        if (out === undefined) missing = true;
        return out;
      });
      return missing ? undefined : lines.join('\n');
    }
    if (s.includes(' · ')) {
      let named = false, any = false, whole = true;
      const parts: string[] = [];
      for (const part of s.split(' · ')) {
        const out = t(part);
        if (out !== undefined) { any = true; if (BEFORE_NAME.test(part)) named = true; parts.push(out); }
        else if (isCode(part) || named) parts.push(part);
        else { whole = false; break; }
      }
      if (whole) return any ? parts.join(' · ') : undefined;
    }
    // A few stored sentences hold "&amp;" instead of "&".
    if (s.includes('&amp;')) return t(s.replace(/&amp;/g, '&'))?.replace(/&/g, '&amp;');
    for (const [re, make] of RULES) {
      const m = re.exec(s);
      const out = m && make(m, t);
      if (out) return out;
    }
    const sentences = s.split(/(?<=[.!?]) +/);
    if (sentences.length > 1) {
      const parts = sentences.map(t);
      return parts.includes(undefined) ? undefined : parts.join(' ');
    }
    return undefined;
  };
  return t;
}
