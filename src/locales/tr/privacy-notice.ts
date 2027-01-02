// Turkish original of the privacy (KVKK) notice; the English translation is in src/app/privacy/metin.ts.

export const TERMS_TEXT = 'Hesabımın kuruluş yöneticisinin onayıyla açılacağını, sistemde yaptığım işlemlerin denetim izine yazılacağını kabul ediyorum.';

export const PRIVACY_SECTIONS: { title: string; body: string[] }[] = [
  {
    title: '1. Veri sorumlusu',
    body: [
      'Bu metin, 6698 sayılı Kişisel Verilerin Korunması Kanunu (KVKK) md. 10 uyarınca hazırlanmıştır. Veri sorumlusu [Şirket Unvanı] ([Adres]; KEP: [KEP adresi]; e-posta: [İletişim e-postası]) olup ImeceOS bu şirketin kendi sunucusunda işlettiği iş yazılımıdır.',
    ],
  },
  {
    title: '2. İşlenen kişisel veriler',
    body: [
      'Hesap bilgileri: ad, soyad, e-posta, isteğe bağlı firma ve kayıt notu; Google ya da Apple ile girişte sağlayıcının paylaştığı ad ve e-posta.',
      'Çalışan iseniz personel kartı: sicil no, görev, birim, işe giriş ve ayrılış tarihi, iş e-postası ve telefonu, izin kayıtları, mesleki belgeler; ayrıca kapalı tutulan doğum tarihi, adres ve acil durumda aranacak kişi.',
      'Bir tedarikçi adına giriş yapıyorsanız: adınız, e-posta adresiniz ve telefonunuz, adına işlem yaptığınız firma, firmanız adına gönderdiğiniz teklifler, ihale teklifleri, mesajlar ve dosyalar ile bir talebi açtığınız ya da bir ihaleye katıldığınız zamanlar.',
      'İşlem kayıtları: oluşturduğunuz ve onayladığınız belgeler (talep, sipariş, masraf, izin vb.), bunların zamanı ve durum değişiklikleri.',
      'Hesapsız ziyaretçiler: açılan sayfalar, gelinen site, cihaz türü ve ülke, tarayıcıda tutulan rastgele bir numarayla sayılır; çerez, IP adresi ve ad saklanmaz; oturum açan personel sayılmaz.',
      'İşlenmeyenler: konum takibi, ekran ya da tuş izleme, biyometrik mesai kaydı, kişiye göre hız sıralaması yapılmaz. Sağlık verisi gibi özel nitelikli kişisel veri istenmez.',
    ],
  },
  {
    title: '3. Amaçlar ve hukuki sebepler',
    body: [
      'Hesabın açılması, yetkilendirme ve iş akışlarının yürütülmesi — sözleşmenin kurulması ve ifası (KVKK md. 5/2-c).',
      'İzin hakkı, özlük dosyası, iş sağlığı ve güvenliği belgeleri — hukuki yükümlülük (md. 5/2-ç; İş Kanunu md. 53, 56, 75).',
      'Tedarikçilerin teklif taleplerine ve ihalelere davet edilmesi, tekliflerinin alınması ve değerlendirilmesi — sözleşme öncesi adımlar ve sözleşmenin ifası (md. 5/2-c) ile meşru menfaat (md. 5/2-f).',
      'Denetim izi ve okuma kaydı ile kötüye kullanımın önlenmesi — meşru menfaat (md. 5/2-f).',
    ],
  },
  {
    title: '4. Kimler görür, kime aktarılır',
    body: [
      'Veriler kuruluş içinde yalnız görevi gereği yetkisi olan kişilere açılır; yetkiler veritabanında uygulanır. Personel kartınızın kapalı bölümünü açan kişinin adı ve zamanı kayda düşer; bu kaydı siz de personel kartınızda görürsünüz.',
      'Bir tedarikçinin kişileri yalnız firmalarının davet edildiği talepleri ve kendi firmalarının tekliflerini, mesajlarını ve sonucunu görür. Başka bir firmanın adını, fiyatını ya da mesajlarını hiçbir zaman görmez; ihalede yalnız kuralların gösterdiğini, örneğin kendi sırasını görür.',
      'Veriler üçüncü kişilere satılmaz, pazarlama için kullanılmaz. Barındırma hizmeti [Barındırma sağlayıcısı, ülke] tarafından verilir; yurt dışında barındırma varsa KVKK md. 9 şartları sağlanır. Yasal zorunlulukta yetkili kurumlara aktarılabilir.',
    ],
  },
  {
    title: '5. Toplama yöntemi ve saklama süresi',
    body: [
      'Veriler kayıt formundan, sizin ya da yetkili çalışanların uygulamaya girdiği kayıtlardan elektronik olarak toplanır.',
      'Veriler, işleme amacı ve yasal saklama süreleri boyunca tutulur (ör. özlük dosyası işten ayrılıştan sonra 10 yıl). Süre dolunca silinir ya da anonimleştirilir. Kuruluşun saklama süreleri tablosu yönetim ekranındadır.',
    ],
  },
  {
    title: '6. Haklarınız (KVKK md. 11) ve başvuru',
    body: [
      'Verilerinizin işlenip işlenmediğini öğrenme, bilgi isteme, düzeltilmesini ya da silinmesini isteme, aktarıldığı kişileri bilme, itiraz etme ve zararın giderilmesini isteme haklarınız vardır.',
      'Başvurunuzu bu sayfadaki formdan (giriş yapmışken) ya da [İletişim e-postası] adresine yazarak yapabilirsiniz. Başvurular en geç 30 gün içinde ücretsiz yanıtlanır (md. 13). Yasal saklama süresi olan işlem kayıtları silinmez, adınız çıkarılarak tutulur.',
    ],
  },
];
