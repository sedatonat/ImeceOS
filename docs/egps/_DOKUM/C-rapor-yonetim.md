# C. Raporlar ve yönetim
Rapor menüsü: Cost, MR, BA, RFQ, PO, Shipment, Warehouse, KPI (KPI görüntüsü yok). Her rapor sayfasında proje seçici.
## C1 Cost: Cost By Cost Code - All POs / Approved POs / Not Approved POs (excel)
## C2 MR: MR Approvals, MR Flow Chart, MR Item Inquiry, MR Originators Line Item, MR Without PO, Pending MR, MRs Without Approved RFQ (excel)
## C3 BA: "BA With MR": #, BA #, MR #, Description, Vendor Name, Quantity, Unit Price, Curr.  | "BA Without MR": #, BA #, Vendor Name, Description, Quantity, Unit Price, Unit, Curr., Brand, Model
## C4 RFQ listesi: Completed and ongoing RFQ (rapor tasarımcısı), RFQ Tracking (excel), Competitive RFQ Bid Analysis, E-Auction Responsible Assignment (görüntü yok), Vendor Suggest
 - Rapor tasarımcısı: hazır şablonlar (Template Label, Created By, UpdateBy, Allow Editing, Is Default), alan arama, Complex Filter Screen, Grouping, Report Preview, Save Template, Create Report
 - Bid Analysis: RFQ NO, Item #, Description, Vendor Name, Qty, Unit, Currency, Start Price, End Price
 - Vendor Suggest: parametreler Category Code, Category Code Name, City Name(NULL), Vendor Name, Country Code(NULL); kolonlar Category Code, Category Description, Vendor Name, Vendor ID, Country, City, Avg Rating; sayfa gezinme, kaydet, yazdır, bul
## C5 PO listesi: Pending MRs/POs With Total, PO Approval Pending, PO Approval, PO Line Item Payments, PO Line Items Priced, PO Line Items With Receipt Total, PO Payments, PO Short, PO S/C, PO Reserve Item Priced, PO Vendor Commitment, PO Vendor Commitment Total, PO Data for Buyout, PO Log, PO Total Commitment Summary, PO Line Item Buyout, PO Spool Tracking, PO without Receipt, PO Item Warehouse Status With UOSD, PO Main, PO Line Item Approved Last 5 Years, PO Line Item Approved Summary Last 5 Years, Pending POs by Cost Code
 - With Receipt Total: Project Code, PO Identifier, PO Item #, PO Item Description, Receipt Date, Delivery Note No, Rcpt. Qty, Rsrv. UoM, Official qty, Off. UoM
## C6 Shipment listesi: All Containers, At The Port, At The Site, At The Site Containers, On The Way, Ready To Ship, Status Report, To Be Exported Containers, Search With SCN, Shipment Ratio, Shipment Statistics, Shipment PO Priced, Shipment Total Price Summary, Shipment Custom Report #1
## C7 Warehouse listesi: Exceeded Min Stock, General Stock, General Stock Priced, Material Delivery, Min Stock, MR Item Inquiry, Quantities by Vendor and Stock Code, Slow Moving, Stock Card, Stock Report By Material Groups, Total Quantities by MaterialGroup, Uncompleted Commitments, Undelivered Material by Vendor and Stock Code, Debit Report, Debit Report For User, Expiration Dates, Shelf Life Log, Material Flow Chart, Material Stock, Location Based Stock, Location Based Priced, Location Based Priced Independent PO, Receipt Monthly Performance, Vendor Return, Withdrawals, MR Based Stock, Commodity Based Division Totals, Commodity Based Division Detail, Warehouse Transfer
 - Exceeded Min: Reserve ID, Stock Code, Project Code, Description, Rec. Qty, Qty, UoM, Withdrawn Qty, InStock Qty, Official Rec. Qty, Official Q-ty, Off. UoM, Off. Withdr. Qty, Off. InStock Qty, Min. Stock Qty, B.L.I.O.
 - General Stock Priced: Stock Code, Project Code, Description, Tot.Rec., Iss.Qty, Stck.Qty, Rsrv. UoM, Tot. Rec. Amount, Issued Amount, Stock Amount, Currency Code
 - General Stock: Stock Code, Project Code, Description, Tot.Rec.Qty, Iss.Qty, Stck.Qty, Rsrv. UoM, Off. Tot. Rec. Qty, Official Issued Qty, Official Stock Qty, Off.Rsrv.UoM, Official Unit 2 Alias
 - Stock Card: Project, Stock Code, Description, Unit, Groups, Size, Color, UpdateBy, Update Date
 - Min Stock: Reserve ID, Project Code, Stock Code, Description, Off.MinStockQty, Off. UoM, Off. InStock Qty, Phys. In Stock Qty, Phys. UoM, Warehouse, Location
 - Qty by Vendor&Stock: Vendor Name, Project Code, Stock Code, Description, PO Qty, PO Unit, PO Rec. Qty, Dir. Rec. Qty, Tot.Rec.Qty, Iss.Qty, Stck.Qty, Rsrv. UoM, Off. Tot. Rec. Qty, Official Issued Qty, Official Stock Qty, Off.Rsrv.UoM
 - Total by Material Group: Group Code, Group Name, Inventory Quantity, Inventory Unit, Rec. Qty, With. Qty, Stock Quantity
 - Undelivered by Vendor&Stock: Vendor Name, Stock Code, Description, PO Qty, PO Unit, Received Qty, Iss.Qty, Stck.Qty, Rsrv. UoM, Off. Tot. Rec. Qty, Official Issued Qty, Off. InStock Qty, Off.Rsrv.UoM
## C8 Excel rapor kolonları: excel-basliklari.txt (dosya adı = rapor)
## C9 Administration: Scheduled Mails (Mail Scheduler), Vendor Based Discount, Edit Lookup Tables, Warehouse Authorized Users, Update Pending Approvals Table
 - Mail Scheduler: tür "Scheduled Reports"; liste Report, Report Template, Period, Is Disabled?, Last Mail Send Try Date; form Report*, Report Template, Mail Subject, Content Of Mail, Period*(cron ifadesi), Is Disabled?  (alıcı alanı görünmüyor)
 - Vendor Based Discount: görüntü yanlış (Mail Scheduler ile aynı); alanlar BİLİNMİYOR
 - Warehouse Authorized Users: Warehouse Name, User
## C10 Lookup tabloları (sekme sırası): Countries & Cities, Currencies, Buyers, Cost Codes*, Cost/Profit Center Codes*, Job Numbers, Material Types, Units, Materials, Material Groups, Reference Variables, Reference Project Variables, Divisions, Category Code, Category Code Tree, Commodities, Invoice Addresses, Sections, Warehouses, Warehouse Transaction Users, Cost Types, Templates, Template Groups, Document Number Formats*, EGFS Export Configuration, MR Type, PO Type, Dynamic Form Templates   (* = görüntüsü yok)
 - Countries&Cities: Country, Country(2.; muhtemelen şehir), Code, UpdateBy, Update Date
 - Currencies: Currency Code, Name, Last Updated By, Last Update Date
 - Buyers: Buyer Name(kullanıcı), Display Name, Phone, Fax, Email, Company Title, Last Updated By, Last Update Date
 - Job Numbers: Job #, Alias, Description, Currency, Is Default?, Is For Procurement, Is For TNL?, UpdateBy, Update Date
 - Material Types (alt sekme Common / Project Base): Name, UpdateBy, Update Date
 - Units: Alias, Description, Name, UpdateBy, Update Date
 - Materials: excel şablonu indir/yükle, Add new material, Delete All Selected, Assign to Material Group(s); Stock Code, Description, Unit, Min. Stock Qty, Size, Color, Supp. Part No, Groups, UpdateBy, Update Date
 - Material Groups: Group Name, Group Code, UpdateBy, Update Date
 - Reference Variables / Reference Project Variables: Group Code, Description, UpdateBy, Update Date
 - Divisions: Code, Title, Country Code, Invoice Addresses, Authorized Roles, Logo
 - Category Code / Category Code Tree: Code, Description, Is Deleted, Transaction Allowed, UpdateBy, Update Date
 - Commodities: excel şablon/yükleme; Code, Description, Is Deleted, UpdateBy, Update Date
 - Invoice Addresses: Title, Address, Is Deleted, Last Updated By, Update Date
 - Sections: Name, Description, Job, UpdateBy, Update Date
 - Warehouses: excel şablon + Bulk Upload (depo & lokasyon); Name, Description, Include In Stock Totals, Withdrawal Allowed, UpdateBy, Update Date
 - Warehouse Transaction Users: excel; Alias, UpdateBy, Update Date
 - Cost Types: Name, Description, UpdateBy, Update Date
 - Templates: Name, Description, Document Type, Template Type, Group Code, Is Confidential, File Action
 - Template Groups: Name, Template Type Group, Template Type, Description, UpdateBy, Update Date
 - EGFS Export Configuration (muhasebe sistemine aktarım): Project Code, Project, Export Enabled, Use Division Mapping, Use PO Company
 - MR Type: MR Type, Description, Project, TypeClass, Has ECSS Integration, Is Default?, DefaultPOType, Is Deleted, UpdateBy, Update Date
 - PO Type: PO Type, Description, Project, TypeClass, Has ECSS Integration, Delivery Creation Disabled, Is Default?, Is Urgent?, Default Subject Type, In Group PO, Material Main PO, Is Deleted, UpdateBy, Update Date
 - Dynamic Form Templates: Name, Project, Document Type, MR/PO Type, Is Active, Is Deleted, UpdateBy, Update Date
