# A. Satınalma ekranları (kaynak programdaki alanlar)
Menü: Dashboard, BA Tasks, MR Tasks, RFQ Tasks, PO Tasks, Shipment, Warehousing, Reports, Administration, Miscellaneous, AI Assistant, Help, Privacy
Tüm liste ekranlarında ortak: kolon başına arama/filtre, yenile, filtre aç/kapat, Excel'e aktar, kolon seçici, ayar (dişli) menüsü.
## A1 New MR
Project(salt okunur), Job Number, Division, Company, Commodity Code(seç/temizle/ara), Title, Remarks, Private Notes, Type("MR - Material Request"), Originator, B.L.I.O., ROS Date; Save
## A2 Search MR
MR #, Job #, Rev., Title, Remarks, Status, Status Change Date, Urgent, B.L.I.O., Opening Date, ROS Date, Originator, Blocked
## A3 MR Line Item Search (sağ tarafta kesik; devamı görünmüyor)
MR #, #, Description, Stock Code, Buyer Name, Category Code, Category Code Name, Stock Code(2.), 3rd Party Stock Code, Material Type, Brand, Model, Quantity, Estimated (unit price), Currency, In PO (qty), UnitA(lias), ROS Date, Cost Code, Originator, Classification #1, Classification #2 ...
## A4 New RFQ
Title, Project, Purchasing Company, Job Number, Division, Commodity Code, Time Zone, Q&A Closure Date(saatli), Commercial Bid Closure(saatli), Originator, Technical Admin, Contact To, Contact CC(çoklu); Delivery: Incoterms, Country, City, Delivery Address, Latest Delivery Date, Allow Partial Delivery(onay kutusu); Instructions To Bidders(uzun metin); Payment: Payment Terms, Pricing Type("Firm & Fixed"), Price Validity(tarih), Currency, Bonds Guarantees & Warranties
## A5 Search RFQ
RFQ #, Company, Div., Job, Title, Status, Competitive RFQ, Sealed Bid, Status Change Date, Bid Due Date (UTC), Bid Due Date (Local), Time Zone, Originator, Pricing Type, Delivery Location, Incoterms, Country, City, Bid Validity
## A6 RFQ Line Item Search (kesik)
RFQ#(başlık boş), #, Description, Material Type, Cost Code, Category Code, Category Code Name, Stock Code, 3rd Party Stock Code, Brand, Model, Quantity, UnitAlias, Required Date, Payment Terms, Delivery Location, Incoterms, Country, City, Drawing Number, Manufacturer, System Code, Size, Supplier Part Number ...
## A7 New PO
Project, Job, Division, Company, Commodity Code, PO Type, PO Opening Date, Vendor, Originator, B.L.I.O., Currency, Country, City, Incoterms, Delivery Address, Delivery Date, Title, Remarks
## A8 Search PO
PO #, Vendor, Job #, PO Title, Remarks, Status, Status Change Date, B.L.I.O., Opening Date, Opened by, Is Closed
## A9 PO Line Item Search (Excel)
bkz. excel-basliklari.txt "PO Tasks/PO Line Item Search.xlsx" (40 kolon; 33,34,38 boş; iki "Stock Code", iki "MR #")
## A10 PO Awaiting Reserves
"Show All PO Awaiting Reserves" kutusu, Refresh; Resrv.#, Description, Buyer, Vendor, Quantity, Received Qty, With. Qty, Unit, Stock Code; satır seçimi + "Attach Selected Reserves to an Existing PO"
## A11 Forward Rate
Stock Code, PO, Date, From Currency, To Currency, Rate, Created By, Creation Date, Last Updated By, Update Date; Bulk Upload, Add From PO, satır ekle/kaydet/geri al, sayfalama
## A12 New Blanket Agreement (çerçeve anlaşma)
Project, Registered Projects(çoklu), Vendor, Title, Description, Commodity Code, Originator; Incoterms, Country, City, Delivery Address; BA Start Date, BA End Date, Currency, Payment Terms, Remarks
## A13 Search BA
sekmeler Authorized / Not Registered / All; "Active BA" anahtarı; BA #, Rev., Project, Title, Vendor, Status, Status Change Date, Originator, BA Start Date, BA End Date, Country, City, Delivery Location, Is Confidential, Remarks
## A14 Search BA Line Items
Authorized/Not Registered/All; Project, BA #, Item #, Description, Vendor, Quantity, Unit, Unit Price, Curr., BA Start Date, BA End Date, Category Code, Material Type, Country, City, 3rd Party Stock Code, Brand, Model, Notes
## A15 BA Registration Requests (projeler çerçeve anlaşmaya kayıt ister)
Incoming/Outgoing Requests seçimi, "Show All Statuses"; Applicant Project, BA #, Title, Originator, Applicant User, Status, Reason
## A16 AI Assistant
Pencere: yeni konuşma, büyüt, kapat, dosya ekle, soru yaz; satınalma prosedürleri, onay limitleri, yönetmelik ve şartnameler hakkında soru-cevap
## A17 Misc: CostCode - BLIO
Cost Code, Description, BLIO 1, BLIO 2, BLIO 3
## A18 Misc: Exchange Rates
Date, Currency, Rate, UpdateBy, Update Date
## A19 Notifications
liste + Dismiss All
