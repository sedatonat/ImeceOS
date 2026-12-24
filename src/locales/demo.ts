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
Maliyet bütçeyi %11,8 aşabilir|The cost may run 11,8 % over the budget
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
// Equipment classes: "Dozer 3" is a fleet record.
const EQUIPMENT = new Set(('Beton pompası|Damperli kamyon|Dozer|Ekskavatör|El aleti / küçük ekipman|Greyder|Hafif ticari araç|Işık kulesi|Jeneratör|Kaynak makinesi|Kompresör|Kule vinç|Mobil vinç|'
  + 'Ölçüm cihazı (kalibrasyonlu)|Personel platformu (MEWP)|Silindir|Telehandler|Yükleyici (loader / beko)').split('|'));
const CHORE_SUBJECTS = ['Yangın pompası', 'Asansör kuyu', 'Mekanik şaft', 'Kablo tavası', 'Perde', 'Zemin etüdü', 'As-built', 'Radye temel', 'Vinç', 'Trafo odası', 'Beton', 'Cephe'];

/** Numbers, codes and dates of a text, and the text with "#" in their place. */
function shape(s: string): [string, string[]] {
  const found: string[] = [];
  const key = s.replace(/[^\s()[\]:;,"'“”]*\d(?:[^\s()[\]:;,"'“”]|[.,:](?=\d))*/g, (m) => {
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
// "İ" lower-cases to "i̇" in some of the stored sentences, so both sides are compared without the dot.
const lower = (s: string) => s.replace(/İ/g, 'i').toLowerCase().replace(/i̇/g, 'i');
const subjects = new Map([...table].map(([k, v]) => [lower(k), v]));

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
  [/^(.+) devam etti; (.+) için hazırlık yapıldı\.$/, (m, t) => both(t, m[1], m[2], (a, b) => `${a} continued; preparations were made for ${lowerFirst(b)}.`)],
  [/^Sahada (\d+) kişi çalıştı\.$/, (m) => `${m[1]} people worked on site.`],
  [/^Muayenede "(.+)" kalemi şartnameye uygun bulunmadı; ölçüm ve fotoğraflar kayda alındı\.$/, (m, t) => one(t, m[1], (a) => `At inspection the item "${a}" did not meet the specification; measurements and photos were recorded.`)],
  [/^(.+) için saha muayenesi; ilgili çizim ve form ekindedir\.$/, (m, t) => one(t, m[1], (a) => `Site inspection for ${lowerFirst(a)}; the drawing and form are attached.`)],
  [/^Sayın ilgili, (.+) konusu ekte ve aşağıda özetlenmiştir\.$/, (m) => { const x = subjects.get(lower(m[1])); return x && `Dear Sir/Madam, "${x}" is summarised in the attachment and below.`; }],
  [/^Değerlendirmenizi rica ederiz\.$/, () => 'We kindly ask for your review.'],
  [/^(.+) konusunda sorumlu birim durum bildirecek ve kanıt paylaşacak\.$/, (m, t) => one(t, m[1], (a) => `${a}: the responsible department will report status and share evidence.`)],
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
  [/^([^:"]+): ([^:]+)$/, (m, t) => both(t, m[1], m[2], (a, b) => `${a}: ${b}`)],
];
function place(s: string) {
  return s.replace(' Sınır Kapısı', ' Border Gate').replace(/ Sınır$/, ' Border').replace(/ Limanı/, ' Port').replace('Boğazı Feribotu', 'Strait Ferry').replace('Hazar Feribotu', 'Caspian Ferry');
}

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
      return hit.replace(/#/g, (mark) => values[i++] ?? mark) + stop;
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
