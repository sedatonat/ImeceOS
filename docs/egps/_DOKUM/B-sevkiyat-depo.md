# B. Sevkiyat ve depo ekranları
## B1 New Shipment
Project, Job #*, Creation Date*, Description, Remarks
## B2 New Voyage
Project, Common Projects(çoklu), Description*, Remarks, Origin Country, Origin City, Final Destination Country, Final Destination City
## B3 Shipment Search
SCN, Voyage Name, Description, Vendor, PO, PORel
## B4 Voyage Search
Project, Voyage Name, Description, Origin Country, Origin City, Final Destination Country, Final Destination City
## B5 Search Waybill
Project, Waybill #, Voyage, Means of Trn., Vhc., Notes, Ship.Agent, Shpm. Type, ETD, ATD, ETA Port, ATA Port, ETA, ATA
## B6 Invoice Search (sevkiyat masraf faturaları)
SCN, Voyage Name, Invoice Type, Invoice #, Invoice Date, Company, Issued Company, Description, Amount, Currency, Cost Code, Back Charge, Back Charge (ikinci kolon, adı kesik), Created By, Creation Date
## B7 Depo menüsü
Reserve: Search Reserve, New Reserve Item, Inventory Reorganization. Receipt: Search Receipt, New Receipt, Search Receipt Item, Search UOSD. Vendor Return: Search, New. Debit/Withdrawal: New Debit, Debit Transfer, New Withdrawal, Search, Search Item. Warehouse Return: Search Return, New Return, Search Return Item. Warehouse Transfer: Transfer, Search Items. Transfer Between Projects: New, Incoming, Outgoing. Liquid Tanks.
## B8 New Receipt
Project, SCN, Received By*, Receive Date*, Invoice Number, Delivery Note No, Truck Number, Notes
## B9 Receipt Search
Receipt #, SCN, Invoice #, Delivery Note, Truck #, Notes, Received By, Receive Date
## B10 Receipt Item Search: excel
## B11 UOSD Search
(ilk kolon adsız), UOSD, Receipt #, Status, Notes, Opened by, Opened Date
## B12 New Reserve Item  ("Create multiple reserves with excel" toplu yükleme)
Project, Description, Notes, Quantity+birim, Unit Price+döviz, Buyer, Vendor; Stock Code, Category Code, Material Type, Equipment Brand, Groups(+liste), Tag, Manufacturer, Drawing #, Supp. Part No; Info 1..4
## B13 Search Reserve: excel
## B14 Inventory Reorganization
seçim, Documents, Resrv#, Stock Code, Description, Lot #, Expr. Date, Warehouse, Location, InStock Qty, Curr. Debit Qty, UoM, Attachment Count, UpdateBy
## B15 New Withdrawal
Project, No*(otomatik WDM-…), Date*, Is Liquid Operation?, Requested By*, Issued By*; Work Order No, Equipment Code; dış sistem iş emri kodu (ECEM WO Code, liste)
## B16 New Debit (zimmet)
Project, No*(DBT-…), Date*, Requested By*, Issued By*, Work Order No, Equipment Code, ECEM WO Code
## B17 Debit Transfer (zimmet devri)
Project, From User*, Issued By*, Transfer Date*, To User*, Notes; Next (2. adım görüntüsü yok)
## B18 Withdrawal Search
Withdrawal #, Type, Date, Is Liquid Operation, Requested By, Issued By, Work Order#, Equipment Code, Ecem WO Code, UpdateBy, Update Date
## B19 Withdrawal/Debit Item Search: excel
## B20 Liquid Tanks Report
tank başına gösterge (ad bağlantılı), Min seviye, mevcut/kapasite, kırmızı-yeşil bölge, menü; 3 tank (dizel 1, dizel 2, benzin)
## B21 New Transfer (projeler arası)
From Project, To Project, Withdrawal No*, Date*, Requested By*, Issued By*
## B22 Incoming Transfer
ID, From Project, From Project Name, Requested By, Issued By, Items Count, Status, Status Change Date, UpdateBy, Update Date
## B23 Outgoing Transfer
ID, Date, To Project, To Project Name, Requested By, Issued By, Items Count, Status, Status Change Date, Withdrawal #, UpdateBy, Update Date
## B24 New Vendor Return
Project, Returned By*, Receive Date*, Invoice Number, Truck Number, Delivery Note No, Vendor, Notes
## B25 Search Vendor Returns
Project, Vendor Return #, Invoice #, Truck #, Delivery Note, Notes, Vendor Name, Returned By, Return Date
## B26 New Return (sahadan depoya iade)
Project, Return No*(RTN-…), Return Date*, Returned By*, Received By*, Notes
## B27 Search Return
Return #, Date, Returned By, Received By, Notes, UpdateBy, Update Date
## B28 Search Return Item: excel
## B29 Warehouse Transfer (2 adımlı)
Project, Is a Mass Process?*, Transfered By*, Transfer Date*, To Warehouse*, Notes
## B30 Warehouse Transfer Search
Trans.#, Transfered By, Trans.Date, Notes, From Warehouse, From Location, From Expr.Date, From Lot #, To Warehouse, To Location, To Expr.Date, To Lot #, Description, Quantity, UoM, Item Notes, Stock Code   (excel sürümünde ayrıca Project x2, In Stock, In Debit Qty.)
