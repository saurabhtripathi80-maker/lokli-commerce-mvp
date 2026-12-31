import React,{useState,type ReactNode} from "react";
import {Link,useLocation} from "wouter";
import {Activity,BarChart3,Boxes,Building2,ClipboardList,FileText,Handshake,LayoutDashboard,Menu,PackagePlus,ReceiptText,Settings,Store,Truck,UsersRound,WalletCards,X} from "lucide-react";
import {Sheet,SheetContent,SheetTitle,SheetTrigger} from "@/components/ui/sheet";

const items=[
 {label:"Dashboard",href:"/supplier",icon:LayoutDashboard},
 {label:"Business Profile & Documents",href:"/supplier/profile",icon:Building2},
 {label:"RFQ & Quotations",href:"/supplier/rfq",icon:ClipboardList},
 {label:"Product Catalogue",href:"/supplier/catalogue",icon:PackagePlus},
 {label:"Price Lists & Pricing",href:"/supplier/price-lists",icon:ReceiptText},
 {label:"Retailer Trade Terms",href:"/supplier/trade-terms",icon:Handshake},
 {label:"Wholesale & Bulk Deals",href:"/supplier/group-buying",icon:Boxes},
 {label:"Purchase Orders & Dispatch",href:"/supplier/purchase-orders",icon:Truck},
 {label:"Warehouse & Inventory",href:"/supplier/warehouse",icon:Store},
 {label:"Quality & Compliance",href:"/supplier/quality",icon:Settings},
 {label:"Invoices & Payments",href:"/supplier/invoices",icon:WalletCards},
 {label:"Returns & Claims",href:"/supplier/returns",icon:Activity},
 {label:"Analytics & Reports",href:"/supplier/analytics",icon:BarChart3},
 {label:"Retailer Network",href:"/supplier/retailers",icon:UsersRound},
 {label:"Notifications",href:"/supplier/notifications",icon:FileText},
] as const;

export function SupplierWorkspaceShell({children,companyName,email}:{children:ReactNode;companyName:string;email:string}){
 const [path]=useLocation();const [mobileOpen,setMobileOpen]=useState(false);
 const current=items.find(x=>x.href===path)?.label??"Supplier workspace";
 const nav=<div className="flex h-full flex-col bg-white">
  <div className="border-b border-[#e4e9e1] px-5 py-5"><p className="text-[10px] font-semibold uppercase tracking-[.16em] text-[#6d836f]">LOKLI · Supplier OS</p><p className="mt-1 truncate text-lg font-semibold text-[#20382c]">{companyName||"Supplier workspace"}</p><p className="mt-1 truncate text-xs text-[#778077]">{email}</p></div>
  <nav aria-label="Supplier features" className="min-h-0 flex-1 space-y-1 overflow-y-auto px-3 py-4">{items.map(item=>{const active=item.href==="/supplier"?path==="/supplier":path===item.href;const Icon=item.icon;return <Link key={item.href} href={item.href} onClick={()=>setMobileOpen(false)} className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition ${active?"bg-[#e8f1e5] font-semibold text-[#204c36]":"text-[#526258] hover:bg-[#f2f5ef] hover:text-[#20382c]"}`}><Icon className="h-4 w-4 shrink-0"/><span>{item.label}</span></Link>;})}</nav>
  <div className="border-t border-[#e4e9e1] p-3"><Link href="/support" className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-[#526258] hover:bg-[#f2f5ef]">Help & disputes</Link></div>
 </div>;
 return <div className="min-h-screen bg-[#f4f6f1] text-[#20382c]"><aside className="fixed inset-y-0 left-0 z-30 hidden w-72 border-r border-[#e0e6dc] bg-white md:block">{nav}</aside><div className="min-w-0 md:pl-72"><header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-[#e0e6dc] bg-white/95 px-4 backdrop-blur md:px-6"><div className="flex items-center gap-3"><Sheet open={mobileOpen} onOpenChange={setMobileOpen}><SheetTrigger asChild><button type="button" aria-label="Open supplier navigation" className="grid h-9 w-9 place-items-center rounded-lg border border-[#dbe2d8] md:hidden">{mobileOpen?<X className="h-5 w-5"/>:<Menu className="h-5 w-5"/>}</button></SheetTrigger><SheetContent side="left" className="w-[min(88vw,340px)] p-0"><SheetTitle className="sr-only">Supplier features</SheetTitle>{nav}</SheetContent></Sheet><div><p className="text-sm font-semibold">{current}</p><p className="hidden text-[10px] text-[#778077] sm:block">Secure supplier workspace</p></div></div><Link href="/" className="rounded-full border border-[#dbe2d8] px-3 py-2 text-xs font-semibold text-[#526258]">Home</Link></header><main className="min-w-0 p-4 sm:p-6 lg:p-8">{children}</main></div></div>;
}
